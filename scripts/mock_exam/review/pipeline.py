"""AI review of sentence questions.
  pipeline.py make  OUTDIR N5 N4 context_n3_012 ... [--planted] [--calib]   levels and/or single item ids; writes the papers (ROLES.md says who reads which)
                                         or @FILE with one item id per line (split big batches: 130-150 items per paper)
  pipeline.py score OUTDIR               combine results/*.tsv into a verdict per question
Planted questions have known defects: they measure whether the reviewers catch bad items."""
import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '../../../data')


def load(p):
    return json.load(open(p, encoding='utf-8'))


def rows(path):
    lines = (x.rstrip('\n').split('\t') for x in open(path, encoding='utf-8'))
    return {r[0]: r[1:] + ['-'] * 3 for r in lines if r[0].startswith('q')}


LEVELS = ['N5', 'N4', 'N3', 'N2']


def mechanical(q, words):
    """Checks that need no judgement."""
    out, sent, own = [], q['sentence'], LEVELS.index(q['level'])
    known = [w[1] for lv in LEVELS[:own + 1] for w in words[lv]]
    for lv, ws in words.items():
        for _, kanji, kana, _, _ in ws:
            if LEVELS.index(lv) > own and len(kanji) > 1 and kanji in sent and not any(kanji in k for k in known):
                out.append(f'句子含 {lv} 字 {kanji}')
            if q['type'] == 'read' and f'【{kanji}】' in sent and kana in q['options'][1:]:
                out.append(f'另一個正確讀音 {kana}')
    if q['type'] == 'context' and q['options'][0] in sent:
        out.append('答案出現在句子裡')
    if q['type'] == 'write':
        kana = sent.split('【')[1].split('】')[0]
        same = {w[1] for ws in words.values() for w in ws if w[2] == kana} & set(q['options'][1:])
        out += [f'同音字也是選項 {x}（要靠句意區分）' for x in same]
    return out


def make(out, picks, planted, calib):
    rnd = random.Random(7)
    picks = [y for x in picks for y in (open(x[1:], encoding='utf-8').read().split() if x[0] == '@' else [x])]
    qs = [dict(q, src=q['id'], level=lv) for lv, items in load(f'{DATA}/mock-exam.json').items() for q in items if lv in picks or q['id'] in picks]
    if planted:
        bad = [dict(q, level=q.get('level', 'N3')) for f in ('planted', 'planted_n5n4') for q in load(f'{HERE}/{f}.json')]
        here = {q['level'] for q in qs}
        qs += [dict(q, src=f'planted_{i:02}') for i, q in enumerate(bad, 1) if q['level'] in here]
    if calib:
        qs += [dict(q, src=f'calib_{i:02}', level='N3') for i, q in enumerate(load(f'{HERE}/calibration.json'), 1)]
    rnd.shuffle(qs)
    os.makedirs(f'{out}/results', exist_ok=True)
    words, key = {lv: [(w['id'], w['kanji'], w['kana'], '', '') for w in load(f'{DATA}/{lv.lower()}-words.json') if w['level'] == lv] for lv in LEVELS}, {}
    blind, guess, teacher, level = [], [], [], []
    for n, q in enumerate(qs, 1):
        k = list(range(4))
        rnd.shuffle(k)
        qid, ans = f'q{n:03}', k.index(0) + 1
        opts = [f"{i + 1}:{q['options'][j]}" for i, j in enumerate(k)]
        oz = ' '.join(f"{i + 1}:{q['options_zh'][j]}" for i, j in enumerate(k)) if q.get('options_zh') else '-'
        key[qid] = dict(src=q['src'], level=q['level'], type=q['type'], answer=ans, defect=q.get('defect'), sentence=q['sentence'],
                        options=opts, mech=mechanical(q, words))
        blind.append([qid, q['type'], q['sentence'], *opts])
        if q['type'] in ('context', 'para'):
            guess.append([qid, *opts])
        teacher.append([qid, q['level'], q['type'], q['sentence'], *opts, f'KEY={ans}', q['zh'], oz])
        level.append([qid, q['type'], q['sentence'], *opts, f'KEY={ans}'])
    for name, data in (('blind', blind), ('options_only', guess), ('teacher', teacher), ('level', level)):
        with open(f'{out}/{name}.tsv', 'w', encoding='utf-8') as f:
            f.write('\n'.join('\t'.join(r) for r in data) + '\n')
    with open(out.rstrip('/') + '_key.json', 'w', encoding='utf-8') as f:
        json.dump(key, f, ensure_ascii=False, indent=1)
    print(len(qs), 'questions,', len(guess), 'in options_only')


def score(out):
    key = load(out.rstrip('/') + '_key.json')
    R = {f[:-4]: rows(f'{out}/results/{f}') for f in os.listdir(f'{out}/results') if f.endswith('.tsv')}
    for n, r in R.items():
        want = {k for k, q in key.items() if n != 'guess' or q['type'] in ('context', 'para')}
        if set(r) != want:
            print('!! incomplete', n, 'missing', sorted(want - set(r)), 'extra', sorted(set(r) - want))
    verdict = {}
    for qid, q in key.items():
        a, bad, note = q['answer'], [], []
        for n in [x for x in ('native1', 'native2') if x in R]:
            r = R[n][qid]
            s = [int(x) for x in r[:4]]
            if s[a - 1] < 2:
                bad.append(f'{n}: 答案不成立 {r[5]}')
            other = [i + 1 for i, x in enumerate(s) if x and i != a - 1]
            if other:
                bad.append(f'{n}: 選項{other}也可能對 {r[5]}')
            if r[4] != 'OK':
                bad.append(f'{n}: 句子不自然 {r[5]}')
        t = R['teacher'][qid] if 'teacher' in R else ['PASS']
        if t[0] != 'PASS':
            (bad if t[0] == 'REJECT' else note).append(f'teacher {t[0]}: {t[1]} {t[2]}')
        # difficulty: t5 / t4 / t3 = teachers who write that level's exam
        L = int(q['level'][1])
        if f't{L}' in R:
            own, below = R[f't{L}'][qid], R.get(f't{L + 1}', {}).get(qid)
            if own[0] == 'HARD':
                bad.append(f'太難 {own[2]}')
            if own[0] == 'EASY' or (below and below[0] != 'HARD'):
                (bad if below and own[0] == 'EASY' and below[0] != 'HARD' else note).append(f'太簡單？ N{L} 老師 {own[0]}、下一級老師 {below and below[0]} {own[2]}')
        if qid in R.get('guess', {}) and int(R['guess'][qid][0]) == a:
            (bad if R['guess'][qid][1] == 'sure' else note).append('不看句子就猜對')
        verdict[qid] = dict(bad=bad, note=note + q['mech'])
    real = [k for k in key if not key[k]['defect']]
    print(f"real: {len(real)}  pass {sum(not verdict[k]['bad'] for k in real)}")
    for lv, typ in [(lv, t) for lv in LEVELS for t in ('read', 'write', 'context', 'para')]:
        ks = [k for k in real if key[k]['type'] == typ and key[k]['level'] == lv]
        if not ks:
            continue
        line = [lv, typ, len(ks), 'pass', sum(not verdict[k]['bad'] for k in ks)]
        if typ in ('context', 'para') and 'guess' in R:
            line += ['options-only correct', sum(int(R['guess'][k][0]) == key[k]['answer'] for k in ks)]
        print(*line)
    for title, ks in (('PLANTED', [k for k in key if key[k]['defect']]),
                      ('REAL FLAGGED', [k for k in real if verdict[k]['bad'] or verdict[k]['note']])):
        print(f'\n== {title}')
        for k in ks:
            q = key[k]
            print(k, q['src'], q['defect'] or '', '|', q['sentence'], *q['options'], 'ans', q['answer'])
            for b in verdict[k]['bad']:
                print('    BAD ', b)
            for b in verdict[k]['note']:
                print('    note', b)


if __name__ == '__main__':
    make(sys.argv[2], sys.argv[3:], '--planted' in sys.argv, '--calib' in sys.argv) if sys.argv[1] == 'make' else score(sys.argv[2])
