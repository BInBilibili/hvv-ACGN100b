const fs = require('fs');
const path = require('path');
const all = JSON.parse(fs.readFileSync('_crawl/works_merged.json', 'utf8'));
const c = require(path.join(__dirname, '..', 'data', 'cards.json'));
const norm = s => String(s || '').toLowerCase().replace(/[\s:：·・!！?？~～\-—,，.。()（）\[\]【】]/g, '');
const poolIds = new Set(c.works.map(w => w[0]));
const poolNames = new Set(c.works.map(w => norm(w[1])));
const top = [...all]
  .filter(x => x.type === 1 || x.type === 2 || x.type === 4)
  .sort((a, b) => (b.collect ?? 0) - (a.collect ?? 0))
  .slice(0, 3000);
const fresh = top.filter(x => !poolIds.has(x.id) && !poolNames.has(norm(x.name_cn || x.name)));
fs.writeFileSync('_crawl/new_works.json', JSON.stringify(fresh));
console.log('top', top.length, 'fresh', fresh.length);
const byType = {};
for (const x of fresh) byType[x.type] = (byType[x.type] || 0) + 1;
console.log('fresh by type', JSON.stringify(byType));
console.log('first 5', fresh.slice(0, 5).map(x => x.id + ':' + (x.name_cn || x.name)));
