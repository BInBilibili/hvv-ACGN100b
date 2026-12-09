const fs = require('fs');
const path = require('path');
const all = JSON.parse(fs.readFileSync('_crawl/works_merged.json', 'utf8'));
const c = require(path.join(__dirname, '..', 'data', 'cards.json'));
const poolIds = new Set(c.works.map(w => w[0]));
const n = new Array(c.works.length).fill(0);
c.cards.work.forEach(w => n[w]++);
const poolChars = new Map();
c.works.forEach((w, i) => poolChars.set(w[0], n[i]));

function report(label, rows) {
  const sorted = [...rows].sort((a, b) => (b.collect ?? 0) - (a.collect ?? 0));
  const top = sorted.slice(0, 3000);
  const byType = {};
  for (const x of top) byType[x.type] = (byType[x.type] || 0) + 1;
  let ov = 0, ch = 0;
  for (const x of top) if (poolIds.has(x.id)) { ov++; ch += poolChars.get(x.id); }
  console.log(label, 'rows', rows.length, 'cut', top[top.length - 1].collect, 'types', JSON.stringify(byType), 'poolOverlap', ov, 'poolChars', ch);
}

report('ALL', all);
report('1234', all.filter(x => x.type !== 3 && x.type !== 6));

const sorted = [...all].sort((a, b) => (b.collect ?? 0) - (a.collect ?? 0));
const csv = ['rank,id,type,name,collect,doing,wish,score']
  .concat(sorted.slice(0, 3000).map((x, i) => [i + 1, x.id, x.type, '"' + (x.name_cn || x.name) + '"', x.collect, x.doing, x.wish, x.score].join(',')))
  .join('\n');
fs.writeFileSync('_crawl/top3000.csv', '\uFEFF' + csv, 'utf8');
console.log('csv written', fs.statSync('_crawl/top3000.csv').size);
