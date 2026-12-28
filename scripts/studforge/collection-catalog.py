"""Build StudForge's physical inventory snapshot from Rebrickable bulk CSVs.

python scripts/studforge/collection-catalog.py .cache/studforge-inventory YYYY-MM-DD
Only numeric retail sets with direct, reconciled inventories are published.
No images, prices, model geometry or customer data are read.
"""
import csv
import datetime
import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

source = Path(sys.argv[1])
stamp = datetime.date.fromisoformat(sys.argv[2]).isoformat()
dest = Path(__file__).resolve().parents[2] / 'public/studforge/data/collection'
dest.mkdir(exist_ok=True)


def rows(name):
    with gzip.open(source / (name + '.csv.gz'), 'rt', encoding='utf-8-sig', newline='') as f:
        yield from csv.DictReader(f, strict=True)


def packed(data):
    return json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode()


def publish(name, data):
    path = dest / (name + '.json.gz')
    with path.open('wb') as f, gzip.GzipFile(filename='', mode='wb', fileobj=f, mtime=0, compresslevel=7) as out:
        out.write(packed(data))
    print(path.name, path.stat().st_size, 'bytes')


sets = {r['set_num']: r for r in rows('sets') if re.fullmatch(r'[0-9]{2,7}-[0-9]{1,2}', r['set_num'])}
bundles = {r['inventory_id'] for r in rows('inventory_sets')}
inventories = {r['id']: r for r in rows('inventories') if r['set_num'] in sets and r['id'] not in bundles}
figs = {r['fig_num']: r for r in rows('minifigs')}
parts = {r['part_num']: r['name'] for r in rows('parts')}
colors = {r['id']: [r['name'], '#' + r['rgb']] for r in rows('colors')}
lines = defaultdict(Counter)
counts = Counter()
spares = Counter()
invalid = set()
for kind in ['parts', 'minifigs']:
    for row in rows('inventory_' + kind):
        rid = row['inventory_id']
        if rid not in inventories:
            continue
        q = int(row['quantity'])
        if q < 1:
            invalid.add(rid)
            continue
        if kind == 'parts':
            if row['is_spare'] == 'True':
                spares[rid] += q
                continue
            p, c = row['part_num'], row['color_id']
            if (row['is_spare'] != 'False' or p not in parts or c not in colors or c == '-1'
                    or not re.fullmatch(r'[\w.-]+', p, re.ASCII)):
                invalid.add(rid)
                continue
            key = 'p:' + p + ':' + c
            counts[rid] += q
        else:
            f = row['fig_num']
            if f not in figs or int(figs[f]['num_parts']) < 1:
                invalid.add(rid)
                continue
            key = 'f:' + f
            counts[rid] += q * int(figs[f]['num_parts'])
        lines[rid][key] += q

# Figure components contribute to source reconciliation only. Inventory and
# matching treat each whole figure as one unit, never also as loose pieces.
models = json.loads((dest.parent / 'omr/index.json').read_text('utf8'))['models']
references = {m['id'] for m in models}
valid = {i for i in lines if i not in invalid and counts[i] == int(sets[inventories[i]['set_num']]['num_parts'])}
keys = sorted({k for i in valid for k in lines[i]})
codes = {k: i for i, k in enumerate(keys)}
names = {}
for key in keys:
    kind, number, *_ = key.split(':')
    names[kind + ':' + number] = parts[number] if kind == 'p' else figs[number]['name']

catalog = {}
manifests = {}
for rid in sorted(valid, key=int):
    row = inventories[rid]
    number = row['set_num']
    original = sets[number]
    entries = sorted(lines[rid].items())
    fingerprint = hashlib.sha256(packed(entries)).hexdigest()[:24]
    record = catalog.setdefault(number, [original['name'], int(original['year']), []])
    record[2].append(dict(id=rid, version=int(row['version']), fingerprint=fingerprint,
                          units=sum(lines[rid].values()), spares=spares[rid]))
    manifests[rid] = [v for key, q in entries for v in (codes[key], q)]
for _, _, versions in catalog.values():
    versions.sort(key=lambda x: -x['version'])
# Detect mixed cached assets as well as mismatched inventory revisions.
revision = hashlib.sha256(packed([keys, catalog])).hexdigest()[:24]
publish('catalog', dict(format=1, source='https://rebrickable.com/downloads/', date=stamp, revision=revision,
                        sets=catalog, keys=keys, names=names, colors=colors))
publish('manifests', dict(revision=revision, manifests=manifests))
print(len(catalog), 'sets,', len(manifests), 'inventories,', len(keys), 'unique items,',
      len(lines) - len(valid), 'unreconciled versions excluded')
print('3D IDs without exact inventory', sorted(references - set(catalog)))
