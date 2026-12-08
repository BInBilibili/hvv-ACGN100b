# The subject/characters listing has no Chinese name and no gender, so every card added by expand-pool.py is
# Japanese-only. Fetch each character's own entry and fill data/cards.json in:
#   name   <- infobox 简体中文名 (kept as the Japanese name when Bangumi has none)
#   gender <- 'M' / 'F'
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


def main():
    added = [int(i) for i in json.load(open(os.path.join(ROOT, '_added-ids.json')))]
    cards = json.load(open(os.path.join(ROOT, 'data', 'cards.json'), encoding='utf-8'))
    col = cards['cards']
    row = {int(cid): i for i, cid in enumerate(col['id'])}

    names = genders = 0
    for n, cid in enumerate(added, 1):
        i = row.get(cid)
        if i is None:
            continue
        try:
            c = get('https://api.bgm.tv/v0/characters/%d' % cid)
        except Exception as e:                               # noqa: BLE001
            print('  fail', cid, e, flush=True)
            time.sleep(1.0)
            continue
        time.sleep(1.0)
        cn = ''
        for item in c.get('infobox') or []:
            if item.get('key') in ('简体中文名', '中文名'):
                cn = str(item.get('value') or '').strip()
                break
        if cn:
            col['name'][i] = cn
            names += 1
        g = c.get('gender')
        if g == 1:
            col['gender'][i] = 'M'
            genders += 1
        elif g == 2:
            col['gender'][i] = 'F'
            genders += 1
        if n % 100 == 0:
            print('%d/%d done, chinese names %d, genders %d' % (n, len(added), names, genders), flush=True)

    json.dump(cards, open(os.path.join(ROOT, 'data', 'cards.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('DONE chinese names %d/%d, genders %d/%d' % (names, len(added), genders, len(added)), flush=True)


if __name__ == '__main__':
    main()
