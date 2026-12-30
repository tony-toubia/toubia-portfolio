"""Index local booklets for cross-checking. No images or instruction text leave the cache."""
import argparse
import hashlib
import json
from pathlib import Path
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


def run(record):
    sources = json.loads(reference.read_text('utf-8')) if not record else [
        json.loads(p.read_text('utf-8')) for p in sorted(cache.glob('[0-9]*.json'))]
    if not sources:
        raise ValueError('No source records')
    index = {}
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
                print(path.stem, len(doc), size, len(labels), list(labels.items())[:2], flush=True)
    (cache / 'candidate-pages.json').write_text(json.dumps(index), 'utf-8')
    if record:
        reference.write_text(json.dumps(sources, indent=2, ensure_ascii=False)+'\n', 'utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--record', action='store_true', help='Register locally fetched and reviewed LEGO editions')
    run(parser.parse_args().record)
