"""Mock exam questions: questions/<level>.txt + <level>.en.txt -> data/mock-exam.json
  python3 scripts/mock_exam/build.py           write the file
  python3 scripts/mock_exam/build.py --check   fail when a source is invalid or the file is out of date (CI)

All sentences are original, never copied from past JLPT papers. Sections [read] [write] [context] [para];
the first option is always the answer, the app shuffles.
  <level>.txt     read / write : target | sentence | options | translation (zh)
                  context/para : target | sentence | options | option meanings (zh) | translation (zh)
  <level>.en.txt  read / write : target | translation (en)
                  context/para : target | translation (en) | option meanings (en), separated by ;
A target may be "kanji:kana" when the bank has the same spelling twice. Every target must be a word of
that level in data/<level>-words.json. The app reads data/mock-exam.json from main, so merging = live.
Read review/LESSONS.md before writing; run review/pipeline.py on new questions before merging them."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '../../data')
OUT = os.path.join(DATA, 'mock-exam.json')
LEVELS = ('N5', 'N4', 'N3')
TYPES = ('read', 'write', 'context', 'para')
# Two tests in a row must not repeat a question: keep in step with PLAN in utils/mockExam.ts
PLAN = {'N5': (10, 7, 9, 4), 'N4': (8, 7, 10, 5), 'N3': (8, 6, 11, 5)}


def sections(path):
    typ = None
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if line.startswith('['):
            typ = line[1:-1]
            assert typ in TYPES, line
        elif line:
            yield typ, line.split('|')


def four(cell, sep, line):
    o = [x.strip() for x in cell.split(sep)]
    assert len(o) == 4 and all(o), f'needs 4 options: {line}'
    return o


def level_items(level):
    bank = {}
    for w in json.load(open(f'{DATA}/{level.lower()}-words.json', encoding='utf-8')):
        if w['level'] == level:
            bank[w['kanji']] = bank[w['kanji'] + ':' + w['kana']] = w
    en = {}
    for typ, f in sections(f'{HERE}/questions/{level}.en.txt'):
        assert (typ, f[0]) not in en, f'twice in {level}.en.txt: {typ} {f[0]}'
        en[typ, f[0]] = f[1:]
    out, ids = [], set()
    for typ, f in sections(f'{HERE}/questions/{level}.txt'):
        meanings = typ in ('context', 'para')
        assert len(f) == (5 if meanings else 4), f
        assert f[1].count('（　　）') == (typ == 'context') and f[1].count('【') == f[1].count('】') == (typ != 'context'), f
        options = four(f[2], '/', f)
        assert len(set(options)) == 4, f
        assert f[0] in bank, f'{f[0]} is not an {level} word in our bank'
        w = bank[f[0]]
        e = en.pop((typ, f[0].split(':')[0]), None) or en.pop((typ, f[0]), None)
        assert e and len(e) == (2 if meanings else 1) and e[0], f'English missing or malformed: {level} {typ} {f[0]}'
        q = dict(id=f"{typ}_{w['id']}", type=typ, sentence=f[1], options=options, zh=f[-1], en=e[0],
                 word={k: w[k] for k in ('id', 'kanji', 'kana', 'meaning_zh', 'meaning_en', 'category', 'category_en')})
        assert q['id'] not in ids and len(q['id']) <= 40, q['id']
        ids.add(q['id'])
        if meanings:
            q['options_zh'], q['options_en'] = four(f[3], '/', f), four(e[1], ';', f)
        out.append(q)
    assert not en, f'{level}.en.txt has extra rows: {list(en)}'
    for typ, n in zip(TYPES, PLAN[level]):
        have = sum(q['type'] == typ for q in out)
        assert have >= 2 * n, f'{level} {typ}: {have} questions, two tests need {2 * n}'
    words = [q['word']['id'] for q in out]
    twice = {q['word']['kanji'] for q in out if words.count(q['word']['id']) > 1}
    if twice:
        print(f'note: {level} tests these words twice: {twice}')
    return out


if __name__ == '__main__':
    data = {lv: level_items(lv) for lv in LEVELS}
    text = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    if '--check' in sys.argv:
        if open(OUT, encoding='utf-8').read() != text:
            sys.exit('data/mock-exam.json is out of date: run python3 scripts/mock_exam/build.py')
    else:
        open(OUT, 'w', encoding='utf-8').write(text)
    print('mock exam OK', {lv: len(q) for lv, q in data.items()})
