# Fetch the Bangumi picture of every UR card, through the local proxy (direct connections to lain.bgm.tv keep failing
# here). Threaded, resumable: files already in _ur-bgm/ are skipped.
import io
import json
import os
import sys
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception:                                            # noqa: BLE001
    pass

UA = {'User-Agent': 'hvv-acgn100b/1.0'}
OUT = '_ur-bgm'
os.makedirs(OUT, exist_ok=True)
PROXY = 'http://127.0.0.1:7890'
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({'http': PROXY, 'https': PROXY}))
LOCK = threading.Lock()
DONE = {'saved': 0, 'failed': 0, 'skipped': 0}


def get(url, tries=6, timeout=25):
    last = None
    for i in range(tries):
        try:
            with OPENER.open(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:                               # noqa: BLE001
            last = e
            time.sleep(0.8 * (i + 1))
    raise last


cards = json.load(open('data/cards.json', encoding='utf-8'))
ids = cards['cards']['id']
tiers = cards['cards']['tier']
names = cards['cards']['name']
ur = [(int(ids[i]), names[i]) for i, t in enumerate(tiers) if t == 4]
print('UR cards:', len(ur), '| already on disk:', len([f for f in os.listdir(OUT) if f.endswith(('.jpg', '.png', '.webp'))]), flush=True)

manifest = []
manifest_path = os.path.join(OUT, 'manifest.json')
if os.path.exists(manifest_path):
    manifest = json.load(open(manifest_path, encoding='utf-8'))
have = {m['id'] for m in manifest if m.get('file')}


def work(item):
    cid, name = item
    if any(os.path.exists(os.path.join(OUT, str(cid) + ext)) for ext in ('.jpg', '.png', '.webp')):
        with LOCK:
            DONE['skipped'] += 1
        return None
    try:
        info = json.loads(get('https://api.bgm.tv/v0/characters/%d' % cid).decode())
    except Exception as e:                                   # noqa: BLE001
        with LOCK:
            DONE['failed'] += 1
        return {'id': cid, 'name': name, 'error': 'api: %s' % e}
    images = info.get('images') or {}
    url = images.get('large') or images.get('medium') or images.get('common')
    if not url:
        with LOCK:
            DONE['failed'] += 1
        return {'id': cid, 'name': name, 'error': 'no image'}
    try:
        blob = get(url)
    except Exception as e:                                   # noqa: BLE001
        with LOCK:
            DONE['failed'] += 1
        return {'id': cid, 'name': name, 'error': 'image: %s' % e}
    try:
        im = Image.open(io.BytesIO(blob))
        w, h, fmt = im.width, im.height, (im.format or 'jpg').lower()
    except Exception:                                        # noqa: BLE001
        w = h = None
        fmt = 'jpg'
    ext = '.png' if fmt == 'png' else '.webp' if fmt == 'webp' else '.jpg'
    final = os.path.join(OUT, str(cid) + ext)
    with open(final, 'wb') as fh:
        fh.write(blob)
    with LOCK:
        DONE['saved'] += 1
        if DONE['saved'] % 10 == 0:
            print('saved %d / failed %d' % (DONE['saved'], DONE['failed']), flush=True)
    return {'id': cid, 'name': name, 'url': url, 'file': os.path.basename(final),
            'bytes': len(blob), 'width': w, 'height': h, 'format': fmt}


with ThreadPoolExecutor(max_workers=3) as pool:
    for res in pool.map(work, ur):
        if res:
            manifest.append(res)

json.dump(manifest, open(manifest_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
ok = [m for m in manifest if m.get('file')]
total = sum(m.get('bytes', 0) for m in ok)
print('DONE files %d, errors %d, total %.1f MB' % (len(ok), len(manifest) - len(ok), total / 1048576), flush=True)
