/* Anime card pool: the pure logic behind every draw.
   Loads the Bangumi card pool, indexes it by tier and by pack, picks cards (duplicates allowed), generates
   the attributes of N/R cards and gives every card its banded score. No DOM access: the page and `node --test` both use this file.
   The page gets `window.AnimePool`; node gets `module.exports`. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AnimePool=api;
})(typeof self!=='undefined'?self:this,function(){
'use strict';

const TIER_COUNT=5;
// The original six attribute slots (体质 智力 幸福 名气 相貌 运气) carry these anime attributes.
const SLOT_NAMES=['战力','智力','羁绊','人气','魅力','幸运'];
// sr.json lists [战力,智力,魅力,羁绊,幸运]; these are their slots on the card.
const SR_TO_SLOT=[0,1,4,2,5];
const FAME_SLOT=3;
const FAMOUS_TOP=3000; // a "famous" character is in the top 3,000 by popularity
const MIN_WORK_CARDS=20; // the shelf/chest bar: a work pack is offered when the work has this many cards and an SR+ (the 自选作品十连 lists every work, see workCandidates)
const HOT_WORKS=100; // 热门作品包: the 100 most popular works
const ATTR_PACK_MIN=85;
const WARRIOR_RE=/战斗|剑|骑士|军|兵|忍者|武士|战士|魔法少女/;

// Original pack keys and the anime pack that takes each one's place.
const MEDIA_PACKS={asia:[2,'动画包'],europe:[4,'游戏包'],americas:[1,'书籍包'],africa:[3,'音乐包'],oceania:[6,'三次元包']};
const FAMOUS_PACKS={asiaFamous:[2,'动画名人包'],europeFamous:[4,'游戏名人包'],americasFamous:[1,'书籍名人包'],famous:[null,'名人包'],goldFamous:[null,'黄金名人包']};
// The original country packs, in the original order. Round 2 gave each one a popular work; work packs now cover every
// work big enough, and a save's old country packs turn into the work packs that held their place (cards.json legacy).
const COUNTRY_KEYS=['cn','jp','kr','in','pk','vn','th','ph','id','tr','ir','ar','eg','ng','et','ke','gb','fr','de','it','es','gr','ru','us','mx','br','pe','au'];
// Era packs: [from, to) by the year of the work.
const ERA_PACKS={ancient:[null,1990,'1989年及以前包'],antiquity:[1990,2000,'90年代包'],medieval:[2000,2010,'00年代包'],earlymodern:[2010,2020,'10年代包'],modern:[2020,null,'20年代包']};
const ATTR_PACKS={genius:[1,'智力包'],beauty:[4,'魅力包'],lucky:[5,'幸运包'],strong:[0,'战力包'],happy:[2,'羁绊包']};
const THEME_PACKS={women:['F','女性包'],men:['M','男性包']};
const AGE_PACKS={kid:'新番包',youth:'热门作品包',elder:'经典老番包'};
const WHOLE_POOL=new Set(['base','rare','superRare','gold','mega']);
const NAME_PACK_KEYS=new Set(['past','namesake']);
const WORK_KINDS=new Set(['work','workRare']);
// Card score bands per tier (N R SR SSR UR).
const SCORE_BANDS=[[1,39],[20,59],[40,79],[60,94],[80,100]];

// Small deterministic generator (mulberry32) seeded from a number and a salt.
function seeded(seed,salt=0){
  let a=(Math.imul(seed>>>0^0x9e3779b9,0x85ebca6b)^Math.imul(salt>>>0,0xc2b2ae35)^Math.floor(seed/4294967296))>>>0;
  return ()=>{
    a=a+0x6d2b79f5>>>0;
    let t=a;
    t=Math.imul(t^t>>>15,t|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
function hashText(text){
  let h=0x811c9dc5;
  for(const ch of String(text).normalize('NFKC')){h=Math.imul(h^ch.codePointAt(0),0x01000193)>>>0;}
  return h;
}
const hanChars=text=>new Set([...String(text)].filter(ch=>/\p{Script=Han}/u.test(ch)));
// A work title short enough for a pack's name plate: the first part that has Chinese in it (subtitles and
// romanised halves dropped), at most PACK_TITLE_MAX characters.
const PACK_TITLE_MAX=10;
function shortTitle(title){
  title=String(title).trim();
  const parts=title.split(/[～〜~：:\s]+/).filter(Boolean);
  let out=parts.find(part=>/\p{Script=Han}/u.test(part)&&[...part].length>=2)??title;
  const chars=[...out];
  if(chars.length>PACK_TITLE_MAX)out=chars.slice(0,PACK_TITLE_MAX-1).join('')+'…';
  return out;
}

function createPool(data,options={}){
  const {cards,sr}=data,col=cards.cards;
  const N=col.id.length;
  const ids=Int32Array.from(col.id),tiers=Uint8Array.from(col.tier),works=Int32Array.from(col.work);
  // the ids that carry the special UR illustration (settings: 「UR 专属卡面」)
  const urIds=[];
  for(let i=0;i<N;i++)if(tiers[i]===4)urIds.push(ids[i]);
  // 「严格人气决定稀有度」: rank decides the tier. The band sizes stay the ones the data has, so the pool still holds
  // 120 UR / 750 SSR / 3000 SR / the rest R and N — only who sits in each band changes (rank 1..120 become UR).
  if(options.strictTiers){
    const size=[0,0,0,0,0];
    for(let i=0;i<N;i++)size[tiers[i]]++;
    const cut=[];
    let acc=0;
    for(let t=4;t>=0;t--){acc+=size[t];cut[t]=acc;}
    for(let i=0;i<N;i++){
      let t=0;
      for(let k=4;k>=0;k--)if(i<cut[k]){t=k;break;}
      tiers[i]=t;
    }
  }
  const index=new Map();
  for(let i=0;i<N;i++)index.set(ids[i],i);
  const workInfo=cards.works.map(([ip,title,media,year])=>({ip,title,media,mediaName:cards.media[media]??'',year}));
  // works are listed in order of their most popular card; count cards, SR+ and each card's place inside its work
  const workCards=new Int32Array(workInfo.length),workRare=new Int32Array(workInfo.length),workRank=new Int32Array(N);
  for(let i=0;i<N;i++){const w=works[i];workRank[i]=++workCards[w];if(tiers[i]>=2)workRare[w]++;}
  const srCards=sr.cards;

  // Attributes in the original slot order. SR+ come from sr.json; N/R are generated from the card id,
  // uniform over 0–98 like an ordinary person's percentile in the original. Fame comes from the popularity rank.
  // Fame from the popularity rank on a log scale: rank 1 is 100 and the last card 0. A linear rank put the top 211
  // cards (every UR) at 100; squaring the log share spreads the top: UR 72–100, SSR about 60–90, N mostly under 15.
  const logN=Math.log(Math.max(2,N)),fame=rank=>Math.round(100*(1-(Math.log(rank)/logN)**2));
  const attrs=new Uint8Array(N*6);
  for(let i=0;i<N;i++){
    const row=srCards[ids[i]],o=i*6;
    if(row)row[0].forEach((value,k)=>{attrs[o+SR_TO_SLOT[k]]=value;});
    else{const rng=seeded(ids[i],0x5eed);for(const slot of [0,1,2,4,5])attrs[o+slot]=Math.floor(rng()*99);}
    attrs[o+FAME_SLOT]=fame(i+1);
  }

  const warrior=new Set(data.packs?.warrior??[]);
  const year=i=>workInfo[works[i]].year;
  const media=i=>workInfo[works[i]].media;
  // `bigWorks`: works with enough cards and an SR+ to make a varied pack — what the shelves, the chests and the three
  // rotating 作品十连 offer. `allWorks`: every work that has at least one card — what the 自选作品十连 lists, so a small
  // work can be chosen too (its ten-pull just draws from the tiers it has).
  const bigWorks=[],allWorks=[];
  for(let w=0;w<workInfo.length;w++){
    if(workCards[w]>0)allWorks.push(w);
    if(workCards[w]>=MIN_WORK_CARDS&&workRare[w]>0)bigWorks.push(w);
  }
  const bigWorkSet=new Set(bigWorks),allWorkSet=new Set(allWorks);
  // How a save from the previous pool maps onto this one: old work index -> new (-1: gone), old country key -> work.
  const legacy=cards.legacy&&Array.isArray(cards.legacy.works)?{works:cards.legacy.works,countries:cards.legacy.countries??{}}:{works:[],countries:{}};

  // A filter on a card index for every original pack key (a rare twin shares its pack's filter).
  function filterFor(kind){
    if(WHOLE_POOL.has(kind))return null;
    if(MEDIA_PACKS[kind]){const m=MEDIA_PACKS[kind][0];return i=>media(i)===m;}
    if(Object.hasOwn(FAMOUS_PACKS,kind)){const m=FAMOUS_PACKS[kind][0];return m===null?i=>i<FAMOUS_TOP:i=>i<FAMOUS_TOP&&media(i)===m;}
    if(ERA_PACKS[kind]){const [from,to]=ERA_PACKS[kind];return i=>{const y=year(i);return y!=null&&(from===null||y>=from)&&(to===null||y<to);};}
    if(ATTR_PACKS[kind]){const slot=ATTR_PACKS[kind][0];return i=>attrs[i*6+slot]>=ATTR_PACK_MIN;}
    if(THEME_PACKS[kind]){const g=THEME_PACKS[kind][0];return i=>col.gender[i]===g;}
    if(kind==='warrior')return i=>warrior.has(ids[i]);
    if(kind==='kid')return i=>year(i)>=2020;
    if(kind==='youth')return i=>works[i]<HOT_WORKS;
    if(kind==='elder')return i=>year(i)!=null&&year(i)<=2000;
    return null; // unknown kinds draw from the whole pool
  }
  function buildPack(test){
    const byTier=Array.from({length:TIER_COUNT},()=>[]);
    for(let i=0;i<N;i++)if(!test||test(i))byTier[tiers[i]].push(i);
    return {byTier,size:byTier.reduce((s,list)=>s+list.length,0),has:test?i=>test(i):()=>true};
  }
  const packCache=new Map();
  // A pack key is `kind:cards`; a work pack is `work:<cards>:<work index>` (its rare twin `workRare:3:<work index>`,
  // the 星辰 shop's 作品十连 `work:10:<work index>`).
  const workOfKey=key=>{const [kind,,extra]=String(key).split(':');return WORK_KINDS.has(kind)?Number(extra):null;};
  function pack(key){
    const kind=String(key).split(':')[0],w=workOfKey(key);
    const cacheKey=w===null?kind:'work#'+w;
    if(!packCache.has(cacheKey))packCache.set(cacheKey,buildPack(w===null?filterFor(kind):i=>works[i]===w));
    return packCache.get(cacheKey);
  }
  const whole=()=>pack('base');
  // namesake: every card whose name shares a Chinese character with the typed name (the last name is kept)
  let namesakeLast=null;
  function namesakePack(name){
    if(namesakeLast?.name===name)return namesakeLast.pack;
    const want=hanChars(name);
    const p=buildPack(want.size?i=>[...String(col.name[i])].some(ch=>want.has(ch)):()=>false);
    namesakeLast={name,pack:p};
    return p;
  }

  // Any card of a tier from a list (duplicates are allowed: a card already owned turns into 星辰).
  const pickFrom=(list,rng)=>list.length?list[Math.floor(rng()*list.length)]:-1;
  // Any card of a tier from a pack's tier lists; a pack with no card of that tier gives one of its highest tier instead,
  // so a pack never hands out a card from outside it. Only a pack with no cards at all falls back to the whole pool.
  // Returns a card index.
  function pickIn(byTier,tier,rng){
    let i=pickFrom(byTier[tier],rng);
    if(i<0){const top=byTier.findLastIndex(list=>list.length>0);if(top>=0)i=pickFrom(byTier[top],rng);}
    return i<0?pickFrom(whole().byTier[tier],rng):i;
  }
  // Draw one card of a tier from a pack. Returns a card id.
  const draw=(key,tier,rng=Math.random)=>ids[pickIn(pack(key).byTier,tier,rng)];
  // Which tiers a pack has cards in.
  const tiersIn=key=>pack(key).byTier.map(list=>list.length>0);
  // How many cards of each tier a pack has.
  const tierCounts=key=>pack(key).byTier.map(list=>list.length);
  // Famous packs: UR or one of the regular tiers like the original, then any card of that part, uniformly.
  function drawFamous(key,odds,rng=Math.random){
    const p=pack(key),part=list=>list.flatMap(t=>p.byTier[t]);
    const ur=part([4]),regular=part(odds.regularTiers);
    const first=rng()<odds.urChance?[ur,regular]:[regular,ur];
    for(const list of first){const i=pickFrom(list,rng);if(i>=0)return ids[i];}
    return draw(key,odds.regularTiers.at(-1),rng);
  }
  // Past-life pack: the name fixes the character of each tier, so the same name always meets the same characters.
  function drawPast(name,tier){
    const list=whole().byTier[tier],rng=seeded(hashText(name),0x9a57^tier);
    return ids[list[Math.floor(rng()*list.length)]];
  }
  const drawNamesake=(name,tier,rng=Math.random)=>ids[pickIn(namesakePack(name).byTier,tier,rng)];
  // Which tiers the namesake pack of a name has cards in.
  const namesakeTiers=name=>namesakePack(name).byTier.map(list=>list.length>0);
  // Whether a card's name shares a Chinese character with the typed name.
  const sharesName=(id,name)=>{const i=index.get(Number(id)),want=hanChars(name);return i!==undefined&&[...String(col.name[i])].some(ch=>want.has(ch));};

  function card(id){
    const i=index.get(Number(id));if(i===undefined)return null;
    const w=workInfo[works[i]],row=srCards[ids[i]];
    const title=String(w.title).replace(/[\s：:～〜~、，,]+$/u,'')||w.title; // a few titles end in a dangling separator
    return {
      id:ids[i],tier:tiers[i],name:col.name[i],ja:col.ja[i],gender:col.gender[i],
      work:title,workIndex:works[i],ip:w.ip,media:w.media,mediaName:w.mediaName,year:w.year,
      rank:i+1,workRank:workRank[i],workSize:workCards[works[i]],
      attributes:Array.from(attrs.subarray(i*6,i*6+6)),
      talents:row?row[1].map(k=>sr.talents[k]):[],wish:row?row[2]:null,
    };
  }
  const packNames={};
  for(const [k,[,name]] of Object.entries(MEDIA_PACKS))packNames[k]=name;
  for(const [k,[,name]] of Object.entries(FAMOUS_PACKS))packNames[k]=name;
  for(const [k,v] of Object.entries(ERA_PACKS))packNames[k]=v[2];
  for(const [k,[,name]] of Object.entries(ATTR_PACKS))packNames[k]=name;
  for(const [k,[,name]] of Object.entries(THEME_PACKS))packNames[k]=name;
  Object.assign(packNames,AGE_PACKS,{warrior:'战斗包'});
  const packBadges={};

  // Card score, banded by rarity: inside its band a card's place follows the mean of its six attributes among the
  // cards of its own tier (ties share a score), so the same card always has the same score.
  const scores=new Uint8Array(N);
  for(let t=0;t<TIER_COUNT;t++){
    const list=[];
    for(let i=0;i<N;i++)if(tiers[i]===t){let sum=0;for(let k=0;k<6;k++)sum+=attrs[i*6+k];list.push([sum,i]);}
    list.sort((a,b)=>a[0]-b[0]);
    const [lo,hi]=SCORE_BANDS[t],n=list.length;
    for(let a=0;a<n;){
      let b=a;while(b+1<n&&list[b+1][0]===list[a][0])b++;
      const place=n>1?(a+b)/2/(n-1):1; // mid-rank of the tie group, 0..1
      for(let k=a;k<=b;k++)scores[list[k][1]]=Math.round(lo+place*(hi-lo));
      a=b+1;
    }
  }
  const score=id=>{const i=index.get(Number(id));return i===undefined?0:scores[i];};

  // Where a value sits among all cards, for the attribute dialog: 1 + how many cards are above it.
  const slotSorted=new Map();
  function attrPlace(slot,value){
    if(!slotSorted.has(slot)){const list=new Uint8Array(N);for(let i=0;i<N;i++)list[i]=attrs[i*6+slot];list.sort();slotSorted.set(slot,list);}
    const list=slotSorted.get(slot);
    let lo=0,hi=N;while(lo<hi){const mid=lo+hi>>1;if(list[mid]<=value)lo=mid+1;else hi=mid;}
    return {rank:1+N-lo,total:N};
  }
  // The most popular card of the work behind a work pack (its rare twin or a 作品十连 too), for the cover.
  const workTop=new Map();
  function workTopCard(key){
    const w=workOfKey(key);
    if(!Number.isInteger(w))return null;
    if(!workTop.size)for(let i=N-1;i>=0;i--)workTop.set(works[i],ids[i]); // cards are in popularity order
    return workTop.get(w)??null;
  }
  // The binder's 按作品 view: every work's cards (highest tier first, then most popular) and its card count per tier,
  // built on first use.
  let byWork=null;
  function workLists(){
    if(byWork)return byWork;
    const W=workInfo.length,start=new Int32Array(W+1);
    for(let w=0;w<W;w++)start[w+1]=start[w]+workCards[w];
    const fill=start.slice(0,W),order=new Int32Array(N),totals=new Int32Array(W*TIER_COUNT),withCards=[];
    for(let t=TIER_COUNT-1;t>=0;t--)for(let i=0;i<N;i++)if(tiers[i]===t){const w=works[i];order[fill[w]++]=i;totals[w*TIER_COUNT+t]++;}
    for(let w=0;w<W;w++)if(workCards[w]>0)withCards.push(w);
    return byWork={start,order,totals,withCards};
  }
  const workTierTotals=w=>{const t=workLists().totals;return Array.from(t.subarray(w*TIER_COUNT,(w+1)*TIER_COUNT));};
  const workCardIds=w=>{const {start,order}=workLists();return Array.from(order.subarray(start[w],start[w+1]),i=>ids[i]);};
  // What a player owns per work: work index -> {tiers: owned per tier, owned: total, best: the id of the best card
  // (highest tier, then most popular)}. Unknown ids and repeats are skipped.
  function ownedByWork(keys){
    const out=new Map(),seen=new Set();
    for(const key of keys){
      const i=index.get(Number(key));
      if(i===undefined||seen.has(i))continue;
      seen.add(i);
      const w=works[i];let row=out.get(w);
      if(!row){row={tiers:new Array(TIER_COUNT).fill(0),owned:0,best:-1};out.set(w,row);}
      row.tiers[tiers[i]]++;row.owned++;
      if(row.best<0||tiers[i]>tiers[row.best]||tiers[i]===tiers[row.best]&&i<row.best)row.best=i;
    }
    for(const row of out.values())row.best=ids[row.best];
    return out;
  }
  // Media that have cards, for the binder filter.
  const mediaUsed=[...new Set(Array.from(works,w=>workInfo[w].media))].filter(m=>cards.media[m]).sort((a,b)=>a-b).map(m=>[m,cards.media[m]]);

  return {
    size:N,has:id=>index.has(Number(id)),card,score,draw,drawFamous,drawPast,drawNamesake,namesakeTiers,sharesName,hasHan:name=>hanChars(name).size>0,tiersIn,tierCounts,
    pack,packNames,
    // Every work with cards (the 自选作品十连 list), the smaller set the shelves offer, and membership tests for both.
    workCandidates:()=>allWorks.slice(),workShelfList:()=>bigWorks.slice(),
    isWorkCandidate:w=>allWorkSet.has(Number(w)),isWorkShelf:w=>bigWorkSet.has(Number(w)),
    // a work's title, media, year and card count (for the 自选作品十连 list)
    workInfo:w=>workInfo[w]?{index:Number(w),title:String(workInfo[w].title).replace(/[\s：:～〜~、，,]+$/u,'')||workInfo[w].title,media:workInfo[w].media,mediaName:workInfo[w].mediaName,year:workInfo[w].year,size:workCards[w]}:null,
    // every card id of some tiers, most popular first (the 指定兑换 list)
    idsOfTiers:list=>{const want=new Set(list),out=[];for(let i=0;i<N;i++)if(want.has(tiers[i]))out.push(ids[i]);return out;},
    workPackName:w=>workInfo[w]?shortTitle(workInfo[w].title)+'包':'作品包',workBadge:w=>workInfo[w]?[...shortTitle(workInfo[w].title)][0]:null,
    // the pool's version and the map from the previous one (an old save's work indices and country packs)
    poolTag:cards.pool??null,legacyWork:w=>{const v=legacy.works[w];return Number.isInteger(v)&&v>=0?v:null;},
    legacyCountry:key=>{const v=legacy.countries[key];return Number.isInteger(v)&&v>=0?v:null;},
    tierSize:t=>whole().byTier[t].length,isNamePack:key=>NAME_PACK_KEYS.has(String(key).split(':')[0]),
    packBadge:key=>{const w=workOfKey(key);return w!==null?(bigWorkSet.has(w)?[...shortTitle(workInfo[w].title)][0]:null):packBadges[String(key).split(':')[0].replace(/Rare$/,'')]??null;},
    // the binder's 按作品 view: works that have cards (most popular first), a work's cards and tier totals, owned per work
    worksWithCards:()=>workLists().withCards.slice(),workCardIds,workTierTotals,ownedByWork,
    workTopCard,attrPlace,mediaUsed,idAt:i=>ids[i],attributesAt:i=>Array.from(attrs.subarray(i*6,i*6+6)),
    // ids that own the special UR illustration (unchanged by 「严格人气决定稀有度」)
    urIds:()=>urIds.slice(),
  };
}

return {createPool,SCORE_BANDS,SLOT_NAMES,WARRIOR_RE,COUNTRY_KEYS,WORK_KINDS,MIN_WORK_CARDS,FAMOUS_TOP,ERA_PACKS,seeded,hashText,shortTitle};
});
