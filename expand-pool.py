# Expand the pool with works the mirror does not have yet, on a byte budget.
#   1. search Bangumi for the most popular anime subjects (type=2), skip the ones already in data/cards.json
#   2. for each new work take up to MAX_PER_WORK characters that have a picture and are not in the pool
#   3. download each picture, convert to webp (assets/cards/{id}.webp), stop once BYTE_BUDGET is used
#   4. merge the new works/cards into data/cards.json, art-manifest.json and packs.json (warriors)
import io
import json
import os
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

# the console here is cp936; a title with 〜 or ・ would kill the run on print()
try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception:                                            # noqa: BLE001
    pass

ROOT = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(ROOT, 'assets', 'cards')
UA = {'User-Agent': 'hvv-acgn100b/1.0 (local personal copy)', 'Content-Type': 'application/json'}

MAX_WORKS = int(os.environ.get('MAX_WORKS', '120'))
MAX_PER_WORK = int(os.environ.get('MAX_PER_WORK', '20'))
BYTE_BUDGET = int(float(os.environ.get('BYTE_BUDGET_MB', '200')) * 1024 * 1024)
PAGE = 50
WARRIOR = re.compile('战斗|剑|骑士|军|兵|忍者|武士|战士|魔法少女')


def api(url, payload=None, timeout=25):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))


def fetch(url, timeout=30):
    req = urllib.request.Request(url, headers={'User-Agent': UA['User-Agent']})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def save_webp(card_id, url):
    blob = fetch(url)
    img = Image.open(io.BytesIO(blob))
    img.seek(0)
    if img.mode not in ('RGB', 'RGBA'):
        img = img.convert('RGB')
    out = os.path.join(ART, '%s.webp' % card_id)
    img.save(out, 'WEBP', quality=82, method=4)
    return os.path.getsize(out)


def main():
    cards = json.load(open(os.path.join(ROOT, 'data', 'cards.json'), encoding='utf-8'))
    col = cards['cards']
    works = cards['works']
    have = {int(i) for i in col['id']}
    known_subjects = {int(w[0]) for w in works}
    print('pool: %d cards, %d works' % (len(col['id']), len(works)), flush=True)

    # 1. candidate subjects, ranked by popularity
    picked = []
    offset = 0
    while len(picked) < MAX_WORKS and offset < 800:
        try:
            page = api('https://api.bgm.tv/v0/search/subjects?limit=%d&offset=%d' % (PAGE, offset),
                       {'keyword': '', 'sort': 'rank', 'filter': {'type': [2]}})
        except Exception as e:                                  # noqa: BLE001
            print('search fail at offset', offset, e, flush=True)
            break
        rows = (page or {}).get('data') or []
        if not rows:
            break
        for s in rows:
            sid = int(s['id'])
            if sid in known_subjects:
                continue
            known_subjects.add(sid)
            picked.append(s)
            if len(picked) >= MAX_WORKS:
                break
        offset += PAGE
        time.sleep(0.8)
    print('new works picked:', len(picked), flush=True)

    # 2/3. characters per work, pictures until the budget runs out
    used = 0
    added_cards = []
    added_works = []
    for s in picked:
        sid, title = int(s['id']), s.get('name_cn') or s.get('name') or str(s['id'])
        date = str(s.get('date') or '')
        year = int(date[:4]) if date[:4].isdigit() else None
        year = year if year else None
        try:
            chars = api('https://api.bgm.tv/v0/subjects/%d/characters' % sid)
        except Exception as e:                                  # noqa: BLE001
            print('  chars fail', title, e, flush=True)
            continue
        time.sleep(1.0)
        fresh = []
        for c in chars:
            cid = int(c['id'])
            url = (c.get('images') or {}).get('large') or (c.get('images') or {}).get('medium')
            if cid in have or not url:
                continue
            fresh.append((cid, c.get('name') or '', c.get('name_cn') or c.get('name') or '', url))
        if not fresh:
            print('  skip %s: no new characters with pictures' % title, flush=True)
            continue
        work_index = len(works) + len(added_works)
        work_cards = []
        for cid, name, cn, url in fresh[:MAX_PER_WORK]:
            if used >= BYTE_BUDGET:
                break
            try:
                size = save_webp(cid, url)
            except Exception as e:                              # noqa: BLE001
                continue
            used += size
            have.add(cid)
            tier = 1 if (cid * 2654435761) % 100 < 20 else 0     # 20% R, rest N
            work_cards.append((cid, tier, cn, name, '', work_index))
        if not work_cards:
            print('  skip %s: pictures failed' % title, flush=True)
            continue
        added_works.append([sid, title, 2, year])
        added_cards.extend(work_cards)
        print('  %s: +%d cards, %.0f MB used' % (title, len(work_cards), used / 1048576), flush=True)
        if used >= BYTE_BUDGET:
            print('byte budget reached', flush=True)
            break

    if not added_cards:
        print('nothing to add')
        return
    if os.environ.get('DRY'):
        print('DRY RUN: would add %d cards to %d works, %.1f MB of pictures'
              % (len(added_cards), len(added_works), used / 1048576))
        for w in added_works[:5]:
            print('  work', w)
        print('  sample cards', added_cards[:5])
        return

    # 4. merge
    for cid, tier, cn, name, gender, work_index in added_cards:
        col['id'].append(cid)
        col['tier'].append(tier)
        col['name'].append(cn)
        col['ja'].append(name)
        col['gender'].append(gender)
        col['work'].append(work_index)
    works.extend(added_works)
    json.dump(cards, open(os.path.join(ROOT, 'data', 'cards.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    manifest = json.load(open(os.path.join(ROOT, 'data', 'art-manifest.json'), encoding='utf-8'))
    manifest = sorted(set(int(i) for i in manifest) | {c[0] for c in added_cards})
    json.dump(manifest, open(os.path.join(ROOT, 'data', 'art-manifest.json'), 'w', encoding='utf-8'))

    packs = json.load(open(os.path.join(ROOT, 'data', 'packs.json'), encoding='utf-8'))
    extra = [c[0] for c in added_cards if WARRIOR.search(c[2] or '') or WARRIOR.search(c[3] or '')]
    packs['warrior'] = sorted(set(packs.get('warrior') or []) | set(extra))
    json.dump(packs, open(os.path.join(ROOT, 'data', 'packs.json'), 'w', encoding='utf-8'))

    print('DONE cards +%d, works +%d, %.1f MB of pictures, warriors +%d'
          % (len(added_cards), len(added_works), used / 1048576, len(extra)))
    json.dump([c[0] for c in added_cards], open(os.path.join(ROOT, '_added-ids.json'), 'w'))


if __name__ == '__main__':
    main()
