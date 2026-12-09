// Merge today's upstream (12/9) data into the local pool:
//   - upstream order/ranking and works (Gundam / JOJO / FF split into their own works)
//   - add the 21 cards upstream added today
//   - keep the 339 cards upstream removed (we still want them)
//   - never resurrect the 289 artless cards we deleted ourselves
const fs = require('fs');

const ours = JSON.parse(fs.readFileSync('data/cards.json', 'utf8'));
const up = JSON.parse(fs.readFileSync('_upstream2/data_cards.json', 'utf8'));
const upSr = JSON.parse(fs.readFileSync('_upstream2/data_sr.json', 'utf8'));
const sr = JSON.parse(fs.readFileSync('data/sr.json', 'utf8'));
const packs = JSON.parse(fs.readFileSync('data/packs.json', 'utf8'));
const upPacks = JSON.parse(fs.readFileSync('_upstream2/data_packs.json', 'utf8'));

const ourIds = ours.cards.id.map(Number);
const ourSet = new Set(ourIds);
const ourRow = new Map(ourIds.map((id, i) => [id, i]));

const deleted = new Set(
  fs.readFileSync('removed-cards.txt', 'utf8').split(/\r?\n/).filter(Boolean).map((l) => Number(l.split('\t')[0])),
);

const upIds = up.cards.id.map(Number);
const upSet = new Set(upIds);
const upRow = new Map(upIds.map((id, i) => [id, i]));

// works: upstream order, then works only our extra cards use
const works = up.works.map((w) => w.slice());
const workKey = new Map(works.map((w, i) => [w[0], i]));
const titleKey = new Map();
for (const w of works) if (!titleKey.has(w[1])) titleKey.set(w[1], w[0]);

const extras = ourIds.filter((id) => !upSet.has(id));
// an extra card whose old work no longer exists: reuse the same-titled work, else append the old work row
function workIndexFor(id) {
  const oldWork = ours.works[ours.cards.work[ourRow.get(id)]];
  if (workKey.has(oldWork[0])) return workKey.get(oldWork[0]);
  if (titleKey.has(oldWork[1])) return workKey.get(titleKey.get(oldWork[1]));
  works.push(oldWork.slice());
  workKey.set(oldWork[0], works.length - 1);
  titleKey.set(oldWork[1], oldWork[0]);
  return works.length - 1;
}

const finalIds = [];
for (const id of upIds) if (!deleted.has(id)) finalIds.push(id);
for (const id of extras) if (!deleted.has(id)) finalIds.push(id);

function rowOf(id) {
  if (upSet.has(id)) {
    const i = upRow.get(id);
    return { tier: up.cards.tier[i], name: up.cards.name[i], ja: up.cards.ja[i], gender: up.cards.gender[i], work: up.cards.work[i] };
  }
  const i = ourRow.get(id);
  return { tier: ours.cards.tier[i], name: ours.cards.name[i], ja: ours.cards.ja[i], gender: ours.cards.gender[i], work: null };
}

const col = { id: [], tier: [], name: [], ja: [], gender: [], work: [] };
for (const id of finalIds) {
  const r = rowOf(id);
  col.id.push(id);
  col.tier.push(r.tier);
  col.name.push(r.name);
  col.ja.push(r.ja);
  col.gender.push(r.gender);
  col.work.push(r.work === null ? workIndexFor(id) : r.work);
}
// drop works that ended up with no cards (except keep order)
const used = new Set(col.work);
const remap = new Map();
const finalWorks = [];
for (let i = 0; i < works.length; i++) {
  if (!used.has(i)) continue;
  remap.set(i, finalWorks.length);
  finalWorks.push(works[i]);
}
col.work = col.work.map((i) => remap.get(i));

fs.writeFileSync('data/cards.json', JSON.stringify({ ...ours, cards: col, works: finalWorks }), 'utf8');

// sr rows: upstream rows + any row we had for a card upstream no longer lists
const mergedSr = { attributes: upSr.attributes, talents: upSr.talents, cards: {} };
let srFromOurs = 0;
for (const id of finalIds) {
  const key = String(id);
  if (upSr.cards[key]) mergedSr.cards[key] = upSr.cards[key];
  else if (sr.cards[key]) { mergedSr.cards[key] = sr.cards[key]; srFromOurs++; }
}
fs.writeFileSync('data/sr.json', JSON.stringify(mergedSr), 'utf8');

// warriors: union, then keep only ids that are still in the pool
const warrior = [...new Set([...(upPacks.warrior || []), ...(packs.warrior || [])])]
  .filter((id) => col.id.includes(id))
  .sort((a, b) => a - b);
fs.writeFileSync('data/packs.json', JSON.stringify({ ...packs, warrior }), 'utf8');

// art manifest: upstream's + every card we still have (pictures are local, all present)
const upManifest = new Set(JSON.parse(fs.readFileSync('_upstream2/data_art-manifest.json', 'utf8')).map(Number));
const needArt = col.id.filter((id) => !upManifest.has(id) && !fs.existsSync('assets/cards/' + id + '.webp'));
const manifest = [...new Set([...upManifest, ...col.id])].filter((id) => col.id.includes(id)).sort((a, b) => a - b);
fs.writeFileSync('data/art-manifest.json', JSON.stringify(manifest), 'utf8');

console.log('cards', ourIds.length, '->', col.id.length, '| works', ours.works.length, '->', finalWorks.length);
console.log('kept extras:', extras.length, '| deleted still absent:', deleted.size, '| sr rows from ours:', srFromOurs);
console.log('warriors:', warrior.length, '| manifest:', manifest.length);
console.log('pictures we must download:', needArt.length, needArt.slice(0, 25));
console.log('top5:', col.name.slice(0, 5).join(' / '));
fs.writeFileSync('_need-art.json', JSON.stringify(needArt));
