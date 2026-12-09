const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cards = JSON.parse(fs.readFileSync(path.join(root, 'data', 'cards.json'), 'utf8'));
const poolIds = new Set(cards.cards.id);
const works = JSON.parse(fs.readFileSync(path.join(__dirname, 'new_works.json'), 'utf8'));
const workType = new Map(works.map(w => [String(w.id), w.type]));
const dir = path.join(__dirname, 'chars');
const files = fs.readdirSync(dir).filter(f => /^\d+(_p2)?\.json$/.test(f));
const chars = new Map();
let bad = 0, emptyWorks = 0;
const seenWork = new Set();
for (const f of files) {
  let arr;
  try { arr = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { bad++; continue; }
  if (!Array.isArray(arr)) { bad++; continue; }
  const wid = f.replace('_p2.json', '').replace('.json', '');
  if (!f.includes('_p2')) { seenWork.add(wid); if (arr.length === 0) emptyWorks++; }
  for (const ch of arr) {
    if (!ch || ch.id == null) continue;
    if (!chars.has(ch.id)) chars.set(ch.id, { id: ch.id, name: ch.name_cn || ch.name, images: ch.images, works: new Set() });
    chars.get(ch.id).works.add(wid);
  }
}
const hasImg = c => !!(c.images && (c.images.large || c.images.medium || c.images.small));
const all = [...chars.values()];
const withImg = all.filter(hasImg);
const fresh = all.filter(c => !poolIds.has(c.id));
const freshWithImg = fresh.filter(hasImg);
console.log('files', files.length, 'bad', bad, 'works seen', seenWork.size, 'empty works', emptyWorks);
console.log('distinct characters', all.length);
console.log('with image', withImg.length, 'without', all.length - withImg.length);
console.log('already in pool', all.length - fresh.length);
console.log('NEW (not in pool)', fresh.length);
console.log('NEW with image', freshWithImg.length);
console.log('NEW without image', fresh.length - freshWithImg.length);
const byType = {};
for (const c of freshWithImg) {
  const t = [...c.works].map(w => workType.get(w)).find(Boolean) || '?';
  byType[t] = (byType[t] || 0) + 1;
}
console.log('NEW with image by work type', JSON.stringify(byType));
console.log('sample', freshWithImg.slice(0, 8).map(c => c.id + ':' + c.name).join(', '));
fs.writeFileSync(path.join(__dirname, 'new_chars.json'), JSON.stringify(freshWithImg.map(c => ({ id: c.id, name: c.name })), null, 0));
