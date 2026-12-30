"""Index local booklets for cross-checking. No images or instruction text leave the cache."""
import argparse
import hashlib
import json
from pathlib import Path
from collections import Counter, defaultdict
import re
import pymupdf

root = Path(__file__).resolve().parent
cache = root / '.cache' / 'manuals'
reference = root.parents[1] / 'docs' / 'studforge-manuals.json'


def headings(page, size):
    # Bold step labels in these editions have a different size from page numbers,
    # bag labels and inset callouts. Keep duplicates on distinct pages and resets.
    hits = set()
    for block in page.get_text('dict', flags=0)['blocks']:
        for line in block.get('lines', []):
            for s in line['spans']:
                text = s['text'].strip()
                if abs(s['size'] - size) < .25 and re.fullmatch('[1-9][0-9]{0,3}', text):
                    hits.add(int(text))
    return sorted(hits)


def quantities(page, size):
    """Use positions, not the order of text in the PDF. Some editions overprint every label."""
    tokens = set()
    for block in page.get_text('dict', flags=0)['blocks']:
        for line in block.get('lines', []):
            for span in line['spans']:
                x, y = span['origin']
                tokens.add((span['text'].strip(), round(span['size'], 1), round(x), round(y)))
    labels = [(int(t), x, y) for t, pt, x, y in tokens
              if pt == size and re.fullmatch('[1-9][0-9]{0,3}', t)]
    counts = defaultdict(list)
    for t, pt, x, y in tokens:
        if pt != 8 or not re.fullmatch('[1-9][0-9]?x', t):
            continue
        choices = [(d-y+abs(x-c)*.15, n) for n, c, d in labels if -8 <= x-c < 300 and 18 <= d-y <= 175]
        if choices:
            counts[min(choices)[1]].append(int(t[:-1]))
    return [(page.number+1, n, tuple(sorted(values))) for n, values in sorted(counts.items())]


def candidates(sid, printed, book):
    """Unique runs of 4+ matching part-quantity multisets. Never write these into a guide."""
    data = root.parents[1] / 'public' / 'studforge' / 'data'
    set_id = str(sid)+'-1'
    guide_path = data / 'guides' / (set_id+'.json')
    models = json.loads((data / 'omr' / 'index.json').read_text('utf-8'))['models']
    revision = next((m.get('guide') for m in models if m['id'] == set_id), None)
    if not revision or not guide_path.exists():
        return []
    model = json.loads((data / 'omr' / (set_id+'.json')).read_text('utf-8'))
    guide = json.loads(guide_path.read_text('utf-8'))
    if revision != guide['revision']:
        return []
    actual = []
    for s in guide['steps']:
        keys = []
        if 'add' in s and not s.get('inferred'):
            for i in s['add']:
                part, color = model['bricks'][i][:2]
                p = model['parts'][part]
                if len(p) < 4 or p[3] != 'segment':
                    keys.append((p[0], color))
        actual.append(tuple(sorted(Counter(keys).values())))
    def windows(seq):
        out = defaultdict(list)
        for i in range(len(seq)-3):
            key = tuple(seq[i:i+4])
            if all(key) and len(set(key)) >= 2:
                out[key].append(i)
        return out
    left = windows([p[2] for p in printed])
    right = windows(actual)
    result = []
    for key, offsets in left.items():
        if len(offsets) != 1 or len(right[key]) != 1:
            continue
        i, j = offsets[0], right[key][0]
        numbers = [r[1] for r in printed[i:i+4]]
        if numbers != list(range(numbers[0], numbers[0]+4)):
            continue
        for k in range(4):
            page, n, _ = printed[i+k]
            result.append((set_id, revision, book, page, n, j+k))
    return sorted(set(result))


def run(record):
    sources = json.loads(reference.read_text('utf-8')) if not record else [
        json.loads(p.read_text('utf-8')) for p in sorted(cache.glob('[0-9]*.json'))]
    if not sources:
        raise ValueError('No source records')
    index, suggestions = {}, []
    for entry in sources:
        sid = entry['id']
        for number, file in enumerate(entry['files'], 1):
            match = re.fullmatch(r'https://assets\.prod\.dbix\.i\.lego\.com/pdf/'+str(sid)+r'/([0-9]+)\.pdf', file['url'])
            if not match or not file['title'].endswith(f"({number}/{len(entry['files'])})"):
                raise ValueError(f'Check booklet order for {sid}')
            path = cache / f"{sid}-{match[1]}.pdf"
            with path.open('rb') as stream:
                if path.stat().st_size != file['bytes'] or hashlib.file_digest(stream, 'sha256').hexdigest() != file['sha256']:
                    raise ValueError(f'Edition mismatch for {path}')
            with pymupdf.open(path) as doc:
                if doc.needs_pass or doc.is_repaired or not len(doc):
                    raise ValueError(f'Unreadable edition {path}')
                size = file.get('headingPt') or max((26, 38), key=lambda s: sum(
                    len(headings(doc[i], s)) for i in range(min(60, len(doc)))))
                labels = {str(i+1): h for i, page in enumerate(doc) if (h := headings(page, size))}
                facts = dict(pages=len(doc), headingPt=size, candidatePages=len(labels))
                if not record and not facts.items() <= file.items():
                    raise ValueError(f'Index differs for {path}')
                file.update(facts)
                index[path.stem] = labels
                printed = [row for page in doc for row in quantities(page, size)]
                suggestions.extend(candidates(sid, printed, match[1]))
                print(path.stem, len(doc), size, len(labels), list(labels.items())[:2], flush=True)
    (cache / 'candidate-pages.json').write_text(json.dumps(index), 'utf-8')
    by_source = Counter((r[0], r[5]) for r in suggestions)
    by_label = Counter(r[:5] for r in suggestions)
    unique = [r for r in suggestions if by_source[r[0], r[5]] == 1 and by_label[r[:5]] == 1]
    with (cache / 'review-only.csv').open('w', encoding='utf-8') as out:
        print('set,guide_revision,edition,pdf_page,printed_step,source_index_zero_based', file=out)
        for row in unique:
            print(*row, sep=',', file=out)
    print('Unverified matches', len(unique), Counter(r[0] for r in unique))
    if record:
        reference.write_text(json.dumps(sources, indent=2, ensure_ascii=False)+'\n', 'utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--record', action='store_true', help='Register locally fetched and reviewed LEGO editions')
    run(parser.parse_args().record)
