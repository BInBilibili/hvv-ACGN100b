/* Anime gacha economy: the odds by level, the pity counters, 星辰 for duplicates, the ten-pull rule, the 星辰 shop
   (prices, buying a card, no exp for what 星辰 buys) and when a parked pack is drawn again.
   Pure logic, no DOM: the page gets `window.AnimeEconomy`; node gets `module.exports`. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AnimeEconomy=api;
})(typeof self!=='undefined'?self:this,function(){
'use strict';

// The odds rise with the level like the original game's: fast early, slower later, towards a limit they never reach.
// In percent, per tier: start + (limit - start) * (1 - e^(-k * (level - 1))) for SR / SSR / UR; R stays 30, N is the
// rest. Level 1: N 51 / R 30 / SR 14 / SSR 4 / UR 1; limit: N 39 / R 30 / SR 20 / SSR 8 / UR 3.
// (This replaced round 2's fixed plan A, N 55.1 / R 30 / SR 12 / SSR 2.5 / UR 0.4, by the owner's choice.)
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
// Pity: an SR or better within 10 draws, an SSR or better within 50, a UR within 50 before the first one and 80 after
// (the UR pity was 100 / 150 in round 2; the owner shortened it for more frequent hits).
const PITY=Object.freeze({sr:10,ssr:50,urFirst:50,ur:80});
// A card the player already has turns into 星辰.
const STARDUST=Object.freeze([1,2,5,20,100]);
const TEN_PULL_COST=100;
const TEN=10;
// The 星辰 shop: random and rotating work ten-pulls at 100, a work of the player's choice at 150, and a card the player
// does not have yet bought outright (SR 150 / SSR 400 / UR 1,200; N and R are not for sale).
const SHOP=Object.freeze({random:TEN_PULL_COST,shelfWork:TEN_PULL_COST,pickWork:150,card:Object.freeze([0,0,150,400,1200])});
const cardPrice=tier=>SHOP.card[tier]||0;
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
// ten-pull rule, lowered first by packFloor to what the pack has): the forced tiers split by the level odds over the
// ones this pack has. Only a pack with none of its kind's tiers keeps its kind's weights (the draw then gives the pack's
// highest tier). `odds` are levelOdds(the player's level).
function packWeights(kindWeights,present,floor=0,odds=levelOdds(1)){
  const own=odds.map((p,t)=>kindWeights[t]>0?p:0);
  if(!present)return own;
  const there=own.map((w,t)=>present[t]?w:0);
  return there.some((w,t)=>w>0&&t>=floor)?there:own;
}
// A forced tier a pack does not have becomes the pack's highest tier: a pity or the ten-pull rule never hands out a card
// from another work. The pity stays owed, because the counters only reset on the tier that actually came
// (advancePity), so it fires again on the next draw from any pack. `present` as for packWeights.
function packFloor(floor,present){
  if(!floor||!present)return floor;
  const top=present.findLastIndex(Boolean);
  return top<0?floor:Math.min(floor,top);
}
const newPity=()=>({sr:0,ssr:0,ur:0,urSeen:false});
const count=v=>Number.isSafeInteger(v)&&v>=0?v:0;
// Pity counters from a save. A save from before them starts every counter at 0; `ownsUr` marks a player who already
// pulled a UR, so the 150-draw UR pity applies.
function readPity(raw,ownsUr=false){
  const p=raw&&typeof raw==='object'?raw:{};
  return {sr:Math.min(count(p.sr),PITY.sr-1),ssr:Math.min(count(p.ssr),PITY.ssr-1),ur:Math.min(count(p.ur),PITY.ur-1),urSeen:p.urSeen===true||!!ownsUr};
}
// The lowest tier the next draw must reach (0 when no pity is due). The ten-pull rule raises the floor to SSR for the
// last card of a ten-card pack that has no SSR or better yet (it was SR in round 2).
function pityFloor(p,tenPull=null){
  if(p.ur+1>=(p.urSeen?PITY.ur:PITY.urFirst))return 4;
  if(p.ssr+1>=PITY.ssr)return 3;
  if(tenPull&&tenPull.index===TEN-1&&tenPull.best<3)return 3;
  if(p.sr+1>=PITY.sr)return 2;
  return 0;
}
// Roll a tier at or above `floor`. Below the floor nothing counts; the tiers above keep their weights, so a forced
// SSR-or-better splits between SSR and UR by their odds. When the pack has no weight at or above the floor, `odds`
// (the level odds) do.
function rollTier(weights,floor=0,rng=Math.random,odds=levelOdds(1)){
  if(floor>=4)return 4;
  let w=weights.map((x,t)=>t>=floor?x:0);
  if(!w.some(x=>x>0))w=odds.map((x,t)=>t>=floor?x:0);
  return weighted(w,rng);
}
// Count one card into the pity counters; a tier resets its own counter and every one below it.
function advancePity(p,tier){
  p.sr=tier>=2?0:p.sr+1;
  p.ssr=tier>=3?0:p.ssr+1;
  if(tier>=4){p.ur=0;p.urSeen=true;}else p.ur++;
  return p;
}
// How many draws are left until each pity fires (1 = the next draw).
function pityLeft(p){
  return {sr:PITY.sr-p.sr,ssr:PITY.ssr-p.ssr,ur:(p.urSeen?PITY.ur:PITY.urFirst)-p.ur};
}
const stardustFor=tier=>STARDUST[tier]??0;
// Collecting one card into a player's state ({keys, dupes, stardust, gacha}): a new card joins the collection, one
// already owned turns into 星辰. A draw moves the pity counters; a card bought outright (`draw: false`) does not.
// Returns the 星辰 it gave (0 for a new card).
function collect(state,key,tier,{draw=true}={}){
  if(draw)advancePity(state.gacha,tier);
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
// Whether a parked, pre-drawn pack keeps its cards when the player comes back to it. `drawnAt` is the pity counters it
// was drawn against, `now` the counters today, `tiers` its cards in order. Unchanged counters keep it. Otherwise it is
// kept unless a pity is involved: one of its cards was forced by a pity due when it was drawn (that pity has been paid
// or moved since, so five parked packs with the UR pity due give one UR, not five), or, counted from today's counters,
// a pity would fall due inside it on a card below that pity's tier. Only then is it drawn again: half-tearing packs to
// see their glow and opening the better one does not reroll the others.
function keepParked(drawnAt,now,tiers){
  if(!drawnAt)return false;
  const same=drawnAt.sr===now.sr&&drawnAt.ssr===now.ssr&&drawnAt.ur===now.ur&&drawnAt.urSeen===now.urSeen;
  if(same)return true;
  const then={...drawnAt},today={...now};
  for(const tier of tiers){
    if(pityFloor(then)>0||pityFloor(today)>tier)return false;
    advancePity(then,tier);advancePity(today,tier);
  }
  return true;
}

return {ODDS_START,ODDS_LIMIT,ODDS_K,levelOdds,NAME_PACK_WEIGHTS,PITY,STARDUST,TEN_PULL_COST,TEN,SHOP,weighted,packWeights,packFloor,newPity,readPity,pityFloor,rollTier,advancePity,pityLeft,stardustFor,
  cardPrice,isStardustPack,packGivesExp,collect,cardDeal,keepParked};
});
