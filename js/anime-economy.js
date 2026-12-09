/* Anime gacha economy: the odds by level, 星辰 for duplicates, the 星辰 shop (prices, buying a card, no exp for what 星辰
   buys) and which tiers a pack can give.
   Pure logic, no DOM: the page gets `window.AnimeEconomy`; node gets `module.exports`. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AnimeEconomy=api;
})(typeof self!=='undefined'?self:this,function(){
'use strict';

// The odds rise with the level: fast early, slower later, towards a limit they never reach.
// In percent, per tier: start + (limit - start) * (1 - e^(-k * (level - 1))) for SR / SSR / UR; R stays 30, N is the
// rest. Level 1: N 51 / R 30 / SR 14 / SSR 4 / UR 1; limit: N 39 / R 30 / SR 20 / SSR 8 / UR 3.
// k = 0.0246: half of the climb by level ~28, 90% by level ~95, 99% by ~188 (k = 0.008 needed ~289 for 90%).
// START and LIMIT must each sum to 100: the odds panel divides by the sum.
const ODDS_START=Object.freeze([51,30,14,4,1]);
const ODDS_LIMIT=Object.freeze([39,30,20,8,3]);
const ODDS_K=0.0246;
function levelOdds(lv){
  const level=Number.isFinite(lv)&&lv>1?lv:1,f=-Math.expm1(-ODDS_K*(level-1));
  const odds=ODDS_START.map((start,t)=>t<2?start:start+(ODDS_LIMIT[t]-start)*f);
  odds[0]=100-odds[1]-odds[2]-odds[3]-odds[4];
  return odds;
}
// Name packs keep the weights they had (two thirds N, the rest in old plan A's proportions) at every level, as in the
// original, where name packs never followed the level: a name still leads to the same past life.
const NAME_PACK_WEIGHTS=Object.freeze([898,300,120,25,4]);
// A card the player already has turns into 星辰.
const STARDUST=Object.freeze([1,2,5,20,100]);
const stardustFor=tier=>STARDUST[tier]??0;
const TEN_PULL_COST=100;
const TEN=10;
// The 星辰 shop: random and rotating work ten-pulls at 100, a work of the player's choice at 150, and a card the player
// does not have yet bought outright (SR 150 / SSR 400 / UR 1,200; N and R are not for sale).
const SHOP=Object.freeze({random:TEN_PULL_COST,shelfWork:TEN_PULL_COST,pickWork:150,pickWorkPlain:30,namePack:30,card:Object.freeze([20,50,150,400,1200])});
const cardPrice=tier=>SHOP.card[tier]||0;
// 自选作品十连：有 SR 以上的作品 150，只有 N、R 的作品 30（上游同价）
const pickWorkPrice=present=>{
  // present = the work's card count per tier [N,R,SR,SSR,UR]: any SR or better pays the full price
  const list=Array.isArray(present)?present:[0,0,present?1:0,0,0];
  const base=(list[2]||list[3]||list[4])?SHOP.pickWork:SHOP.pickWorkPlain;
  return base;
};
// The packs the shop sells: `base:10` (random) and `work:10:<work>`. Nothing else gives these keys.
const isStardustPack=key=>key==='base:10'||String(key).startsWith('work:10:');
// Cards bought with 星辰 give no exp (so no level and no chest): otherwise buying a small work's ten-pull over and over
// would return more 星辰 than it costs. They still count as duplicates, into the collection and the trophies.
const packGivesExp=key=>!isStardustPack(key);

function weighted(weights,rng){
  const total=weights.reduce((a,b)=>a+b,0);
  let value=rng()*total;
  for(let t=0;t<weights.length;t++){if(weights[t]>0&&(value-=weights[t])<0)return t;}
  return weights.findLastIndex(w=>w>0);
}
// A pack's tier weights. `kindWeights` are the pack's original weights: a 0 there drops the tier (a rare pack has no N).
// `present` says which tiers the pack's cards have; tiers it lacks are dropped too, so the rest keep the level odds'
// proportions and a work pack only gives that work's characters. `floor` is a forced lowest tier (a pity or the
// ten-pull rule): when the pack has a tier at or above it, the odds below it drop out. `odds` are levelOdds(level).
function packWeights(kindWeights,present,floor=0,odds=levelOdds(1)){
  const own=odds.map((p,t)=>kindWeights[t]>0?p:0);
  if(!present)return own;
  const there=own.map((w,t)=>present[t]?w:0);
  return there.some((w,t)=>w>0&&t>=floor)?there:own;
}
// A forced tier the pack does not have becomes the pack's highest tier below it (the ten-pull rule then pays with the
// pack's own best card instead of a rarer one), or the floor itself when the pack has nothing below.
function packFloor(floor,present){
  if(!floor||!present||present[floor])return floor;
  const below=present.slice(0,floor).findLastIndex(Boolean);
  return below<0?floor:below;
}
// Roll a tier at or above `floor`; the tiers above keep their weights (a forced SSR splits between SSR and UR).
function rollTier(weights,floor=0,rng=Math.random,odds=levelOdds(1)){
  if(floor>=4)return 4;
  let w=weights.map((x,t)=>t>=floor?x:0);
  if(!w.some(x=>x>0))w=odds.map((x,t)=>t>=floor?x:0);
  return weighted(w,rng);
}
/* 保底: an SR or better within 10 draws, an SSR or better within 50, a UR within 50 before the first one and 80 after
   (the UR pity was 100 / 150 earlier; it is shortened here). The counters live in the save (`gacha`). */
// 全开：第一次免费，之后每包 1 星辰，一次最多收 ALL_OPEN_CAP；一次最多开 ALL_OPEN_MAX 包（同上游）
const ALL_OPEN_CAP=20,ALL_OPEN_MAX=500;
function allOpenPlan(n,balance,free=false){
  const packs=Math.min(n,ALL_OPEN_MAX);
  if(free)return {packs,cost:0};
  if(balance>=Math.min(packs,ALL_OPEN_CAP))return {packs,cost:Math.min(packs,ALL_OPEN_CAP)};
  return {packs:Math.max(0,balance),cost:Math.max(0,balance)};
}
const PITY=Object.freeze({sr:10,ssr:50,urFirst:50,ur:80});
const newPity=()=>({sr:0,ssr:0,ur:0,urSeen:false});
const count=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const urLimit=p=>p.urSeen?PITY.ur:PITY.urFirst;
// Pity counters from a save. A save from before them starts every counter at 0; `ownsUr` marks a player who already
// pulled a UR, so the later UR pity applies. A counter never passes its pity (it waits one short of it).
function readPity(raw,ownsUr=false){
  const p=raw&&typeof raw==='object'?raw:{},urSeen=p.urSeen===true||!!ownsUr;
  return {sr:Math.min(count(p.sr),PITY.sr-1),ssr:Math.min(count(p.ssr),PITY.ssr-1),ur:Math.min(count(p.ur),urLimit({urSeen})-1),urSeen};
}
// The lowest tier the next draw must reach (0 when none is due). A pity fires only in a pack that holds its tier or a
// better one (`present` = the tiers the pack has, null = all): otherwise it waits, one draw short, and fires on the
// first draw from a pack that can pay it. The ten-pull rule raises the floor to SSR for the last card of a ten-pull
// that has no SSR yet.
function pityFloor(p,tenPull=null,present=null){
  const has=t=>!present||present[t];
  if(p.ur+1>=urLimit(p)&&(!present||present[4]))return 4;
  if(p.ssr+1>=PITY.ssr&&has(3))return 3;
  if(tenPull&&tenPull.index===TEN-1&&tenPull.best<3)return 3;
  if(p.sr+1>=PITY.sr&&has(2))return 2;
  return 0;
}
// Count one card into the pity counters; a tier resets its own counter and every one below it.
function advancePity(p,tier){
  p.sr=tier>=2?0:Math.min(p.sr+1,PITY.sr-1);
  p.ssr=tier>=3?0:Math.min(p.ssr+1,PITY.ssr-1);
  if(tier>=4){p.ur=0;p.urSeen=true;}else p.ur=Math.min(p.ur+1,urLimit(p)-1);
  return p;
}
// How many draws are left until each pity fires (1 = the next draw).
const pityLeft=p=>({sr:Math.max(1,PITY.sr-p.sr),ssr:Math.max(1,PITY.ssr-p.ssr),ur:Math.max(1,urLimit(p)-p.ur)});
// Collecting one card into a player's state ({keys, dupes, stardust}): a new card joins the collection, one already
// owned turns into 星辰. Returns the 星辰 it gave (0 for a new card).
function collect(state,key,tier){
  if(!state.keys.includes(key)){state.keys.push(key);return 0;}
  const gain=stardustFor(tier);
  state.dupes[key]=(state.dupes[key]??0)+1;
  state.stardust+=gain;
  return gain;
}
// Buying one card outright: only a card the player does not have, of a tier on sale, with 星辰 enough.
// Returns the price, or the reason it cannot be bought ('owned', 'tier', 'short').
function cardDeal({tier,owned,balance}){
  const cost=cardPrice(tier);
  if(!cost)return {ok:false,reason:'tier',cost:0};
  if(owned)return {ok:false,reason:'owned',cost};
  if(balance<cost)return {ok:false,reason:'short',cost};
  return {ok:true,cost};
}

return {pickWorkPrice,ODDS_START,ODDS_LIMIT,ODDS_K,levelOdds,NAME_PACK_WEIGHTS,STARDUST,ALL_OPEN_CAP,ALL_OPEN_MAX,allOpenPlan,TEN_PULL_COST,TEN,SHOP,weighted,packWeights,packFloor,rollTier,PITY,newPity,readPity,pityFloor,advancePity,pityLeft,
  stardustFor,cardPrice,isStardustPack,packGivesExp,collect,cardDeal};
});
