# Gender only: /v0/characters returns "male" / "female" strings (the first pass looked for 1/2 and missed them).
import json
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
UA = {'User-Agent': 'hvv-acgn100b/1.0 (local personal copy)'}
try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception:                                            # noqa: BLE001
    pass


def get(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))


added = [int(i) for i in json.load(open(os.path.join(ROOT, '_added-ids.json')))]
cards = json.load(open(os.path.join(ROOT, 'data', 'cards.json'), encoding='utf-8'))
col = cards['cards']
row = {int(cid): i for i, cid in enumerate(col['id'])}

found = 0
for n, cid in enumerate(added, 1):
    i = row.get(cid)
    if i is None or col['gender'][i]:
        continue
    try:
        c = get('https://api.bgm.tv/v0/characters/%d' % cid)
    except Exception:                                        # noqa: BLE001
        time.sleep(1.0)
        continue
    time.sleep(0.9)
    g = str(c.get('gender') or '').lower()
    if g.startswith('male'):
        col['gender'][i] = 'M'
    elif g.startswith('female'):
        col['gender'][i] = 'F'
    if col['gender'][i]:
        found += 1
    if n % 100 == 0:
        print('%d/%d genders %d' % (n, len(added), found), flush=True)

json.dump(cards, open(os.path.join(ROOT, 'data', 'cards.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('DONE genders %d/%d' % (found, len(added)), flush=True)
