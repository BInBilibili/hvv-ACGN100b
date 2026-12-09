const fs = require('fs');
const cards = JSON.parse(fs.readFileSync('data/cards.json', 'utf8'));
const poolIds = new Set(cards.cards.id);
const works = JSON.parse(fs.readFileSync('_crawl/new_works.json', 'utf8'));
const wname = new Map(works.map(w => [String(w.id), w.name_cn || w.name]));
const dir = '_crawl/chars';
const files = fs.readdirSync(dir).filter(f => /^\d+(_p2)?\.json$/.test(f));
const chars = new Map();
for (const f of files) {
  let arr;
  try { arr = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8')); } catch { continue; }
  if (!Array.isArray(arr)) continue;
  const wid = f.replace('_p2.json', '').replace('.json', '');
  for (const ch of arr) {
    if (!ch || ch.id == null) continue;
    if (!chars.has(ch.id)) chars.set(ch.id, { id: ch.id, name: ch.name_cn || ch.name, images: ch.images, works: new Set() });
    chars.get(ch.id).works.add(wid);
  }
}
const hasImg = c => !!(c.images && (c.images.large || c.images.medium || c.images.small));
const all = [...chars.values()];
const imgAll = all.filter(hasImg);
const imgInPool = imgAll.filter(c => poolIds.has(c.id)).length;
console.log('with image total', imgAll.length, 'in pool', imgInPool, 'new', imgAll.length - imgInPool);
const fresh = imgAll.filter(c => !poolIds.has(c.id));
const byWork = {};
for (const c of fresh) { const w = [...c.works][0]; byWork[w] = (byWork[w] || 0) + 1; }
const top = Object.entries(byWork).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w, n]) => wname.get(w) + ' ' + n);
console.log('top works', top.join(' | '));
const rows = fresh.map(c => ({ id: c.id, name: c.name, work: wname.get([...c.works][0]) || '' }));
const csv = ['id,name,work'].concat(rows.map(r => [r.id, '"' + r.name + '"', '"' + r.work + '"'].join(','))).join('\n');
fs.writeFileSync('_crawl/new_chars.csv', '\uFEFF' + csv, 'utf8');
console.log('csv rows', rows.length);
