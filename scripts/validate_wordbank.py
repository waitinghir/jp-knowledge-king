#!/usr/bin/env python3
"""
Word bank validator — checks BOTH the zh and en versions of every entry.

Usage:
  python3 scripts/validate_wordbank.py            # errors + warning summary
  python3 scripts/validate_wordbank.py -v         # also list every warning
  python3 scripts/validate_wordbank.py data/n2-words.json   # specific files

Exit code 1 if any ERROR is found (used by the pre-commit hook).

ERRORS (must fix):
  - missing / empty fields, wrong number of distractors
  - duplicate ids across files
  - a distractor equals the correct answer, or equals one of its parts
    (e.g. answer "補助、援助", distractor "援助")
  - duplicate distractors
  - zh: Japanese kana or Japanese-only kanji (shinjitai), or Latin letters
  - en: CJK characters or kana
  - kanji field cannot be read as the kana (e.g. 口罩 / マスク): catches Chinese
    written into the Japanese field. Uses the jōyō + jinmeiyō readings in
    scripts/kanji_readings.json (KANJIDIC2, © EDRDG, CC BY-SA 4.0); special
    readings such as 真面目 / まじめ go in READING_EXCEPTIONS

WARNINGS (review by hand — scripts cannot judge meaning):
  - zh distractor shares a character with the answer
  - en distractor shares a content word with the answer

Also checks data/kana.json (hiragana / katakana modes, built by
scripts/build_kana.py): 3 distractors per kana, each one a kana of the same
script in the bank, and no two options with the same romaji.

Passing this script does NOT mean the options are good. Every change must
still be read entry by entry, in both languages: "would a learner see two
or more correct options?"
"""
import functools
import glob
import json
import os
import re
import sys

REQUIRED = ['id', 'kanji', 'kana', 'meaning_zh', 'meaning_en',
            'category', 'category_en', 'level', 'distractors', 'distractors_en']

KANA = re.compile(r'[぀-ヿ]')
CJK = re.compile(r'[㐀-鿿]')
LATIN = re.compile(r'[A-Za-z]')

# Japanese-only kanji forms (shinjitai) whose Traditional Chinese form differs.
# Characters also in normal Taiwanese use (e.g. 台) are deliberately excluded.
SHINJITAI = set(
    '対区点仮黒独当説権変広済経験関続帰図応価発単実売読様歴労戦伝転辺数歳総断駅鉄営栄'
    '塩桜薬隠圧囲医縁奥横穏絵拡覚楽勧巻歓観陥気戯犠旧拠挙峡狭暁駆勲径茎恵掲渓継蛍軽鶏'
    '倹剣圏検献険顕厳効鉱国砕斎剤雑参惨桟蚕賛残歯児辞湿写釈寿収従渋獣縦粛処叙奨将焼称'
    '証乗剰壌嬢条浄畳譲醸触嘱寝尽粋酔随髄枢静斉摂窃専浅潜繊践銭禅壮荘捜挿巣装騒増臓蔵'
    '属堕帯滞滝択沢担胆団弾遅昼鋳庁徴聴灯党盗稲闘徳届縄弐悩脳覇廃麦髪抜蛮浜払仏弁舗歩'
    '穂宝豊没毎黙訳予誉揺謡来頼乱覧竜両猟緑涙塁励礼隷霊齢恋炉楼録湾'
)

STOPWORDS = {'to', 'be', 'the', 'a', 'an', 'of', 'and', 'or', 'in', 'on', 'at',
             'for', 'with', 'one', 'get', 'have', 'make', 'do', 'something',
             'someone', 'sth', 'sb', 'up', 'out', 'off', 'into', 'about'}

# kanji/kana pairs that are correct but cannot be split per character:
# whole-word readings (jukujikun) and kanji outside jōyō + jinmeiyō.
READING_EXCEPTIONS = {('景色', 'けしき'), ('お土産', 'おみやげ'), ('真面目', 'まじめ'),
                      ('躊躇', 'ちゅうちょ'), ('お母さん', 'おかあさん'), ('お父さん', 'おとうさん'),
                      ('お兄さん', 'おにいさん'), ('お姉さん', 'おねえさん'), ('大人', 'おとな'),
                      ('部屋', 'へや'), ('時計', 'とけい'), ('眼鏡', 'めがね'), ('石鹸', 'せっけん'),
                      ('切手', 'きって'), ('果物', 'くだもの'), ('不味い', 'まずい'), ('八百屋', 'やおや'),
                      ('切符', 'きっぷ'), ('下手', 'へた'), ('温い', 'ぬるい'), ('明日', 'あした'),
                      ('今日', 'きょう'), ('今朝', 'けさ'), ('今年', 'ことし')}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kanji_readings.json'),
          encoding='utf-8') as _f:
    KANJI_READINGS = json.load(_f)

DAKUTEN = dict(zip('かきくけこさしすせそたちつてとはひふへほ', 'がぎぐげござじずぜぞだぢづでどばびぶべぼ'))
HANDAKUTEN = dict(zip('はひふへほ', 'ぱぴぷぺぽ'))

# N4 / N3 backfill (2026-11): whole-word readings and 連濁 the splitter misses
READING_EXCEPTIONS |= {('小包', 'こづつみ'), ('田舎', 'いなか'), ('嘘', 'うそ')}
# 2026-11 N3/N4 additions: special readings (土産, 迷子, 微笑む, 息子) and kanji
# missing from kanji_readings.json (噛, 髭)
READING_EXCEPTIONS |= {('土産', 'みやげ'), ('迷子', 'まいご'), ('微笑む', 'ほほえむ'), ('息子', 'むすこ'),
                       ('噛む', 'かむ'), ('髭', 'ひげ')}
# 2026-12 N5 expansion: special readings (風邪, 昨日) and 飴 (missing from kanji_readings.json)
READING_EXCEPTIONS |= {('風邪', 'かぜ'), ('昨日', 'きのう'), ('飴', 'あめ')}
READING_EXCEPTIONS |= {('揉む', 'もむ'), ('火傷', 'やけど'), ('浴衣', 'ゆかた'), ('茹でる', 'ゆでる'), ('真っ青', 'まっさお'), ('真似る', 'まねる'), ('眩しい', 'まぶしい'), ('吹雪', 'ふぶき'), ('踏切', 'ふみきり'), ('覗く', 'のぞく'), ('呑気', 'のんき'), ('梯子', 'はしご'), ('流行る', 'はやる'), ('卑怯', 'ひきょう'), ('睨む', 'にらむ'), ('吊る', 'つる'), ('天皇', 'てんのう'), ('蕎麦', 'そば'), ('剃る', 'そる'), ('足袋', 'たび'), ('騙す', 'だます'), ('相撲', 'すもう'), ('洒落', 'しゃれ'), ('絨毯', 'じゅうたん'), ('白髪', 'しらが'), ('素人', 'しろうと'), ('囁く', 'ささやく'), ('錆びる', 'さびる'), ('胡椒', 'こしょう'), ('飢饉', 'ききん'), ('書留', 'かきとめ'), ('掻く', 'かく'), ('可愛がる', 'かわいがる'), ('為替', 'かわせ'), ('各々', 'おのおの'), ('扇ぐ', 'あおぐ'), ('呆れる', 'あきれる'), ('植木', 'うえき'), ('頬', 'ほお'), ('真っ赤', 'まっか'), ('真似', 'まね'), ('文字', 'もじ'), ('物語', 'ものがたり'), ('轢く', 'ひく'), ('吠える', 'ほえる'), ('埃', 'ほこり'), ('日本', 'にほん'), ('年中', 'ねんじゅう'), ('博士', 'はかせ'), ('梅雨', 'つゆ'), ('贅沢', 'ぜいたく'), ('咳', 'せき'), ('芝生', 'しばふ'), ('木綿', 'もめん'), ('明日', 'あす'), ('二十歳', 'はたち'), ('二十日', 'はつか'), ('二日', 'ふつか'), ('昨夜', 'ゆうべ')}


def hira(s):
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)


@functools.lru_cache(None)
def reading_variants(c):
    """Readings of one kanji, plus sound changes inside compounds (連濁, 促音便)."""
    out = set()
    for r in KANJI_READINGS.get(c, []):
        out.add(r)
        if r[0] in DAKUTEN:
            out.add(DAKUTEN[r[0]] + r[1:])
        if r[0] in HANDAKUTEN:
            out.add(HANDAKUTEN[r[0]] + r[1:])
        if len(r) >= 2 and r[-1] in 'つちくき':
            out.add(r[:-1] + 'っ')
    return out


def kanji_matches_kana(kanji, kana):
    kanji, kana = hira(kanji), hira(kana)

    @functools.lru_cache(None)
    def go(i, j):
        if i == len(kanji):
            return j == len(kana)
        c = kanji[i]
        if not CJK.search(c) and c != '々':
            return kana.startswith(c, j) and go(i + 1, j + 1)
        rs = reading_variants(kanji[i - 1] if c == '々' and i else c)
        return any(kana.startswith(r, j) and go(i + 1, j + len(r)) for r in rs)

    return go(0, 0)


def zh_parts(s):
    return {p.strip() for p in re.split(r'[、/／,，;；]', s) if p.strip()}


def en_parts(s):
    return {p.strip().lower() for p in re.split(r'[/,;]', s) if p.strip()}


def en_words(s):
    return {w for w in re.split(r'[^a-z]+', s.lower()) if w and w not in STOPWORDS}


def check_entry(w, errors, warnings):
    wid = w.get('id', '?')
    for k in REQUIRED:
        if k not in w or w[k] in ('', None, []):
            errors.append(f'{wid}: missing field "{k}"')
    if errors and errors[-1].startswith(f'{wid}: missing'):
        return

    if (w['kanji'], w['kana']) not in READING_EXCEPTIONS and not kanji_matches_kana(w['kanji'], w['kana']):
        errors.append(f'{wid}: kanji "{w["kanji"]}" cannot be read as "{w["kana"]}" '
                      '(Chinese in the Japanese field? special reading -> READING_EXCEPTIONS)')

    for lang, ans_key, ds_key in (('zh', 'meaning_zh', 'distractors'),
                                  ('en', 'meaning_en', 'distractors_en')):
        ans = w[ans_key]
        ds = w[ds_key]
        if not isinstance(ds, list) or len(ds) != 3:
            errors.append(f'{wid} [{lang}]: needs exactly 3 distractors, got {ds!r}')
            continue

        norm = (lambda s: s.strip()) if lang == 'zh' else (lambda s: s.strip().lower())
        parts = zh_parts if lang == 'zh' else en_parts
        ans_parts = parts(ans)

        if len({norm(d) for d in ds}) < 3:
            errors.append(f'{wid} [{lang}]: duplicate distractors {ds}')

        for d in ds:
            if not d.strip():
                errors.append(f'{wid} [{lang}]: empty distractor')
                continue
            if norm(d) == norm(ans) or parts(d) & ans_parts:
                errors.append(f'{wid} [{lang}]: distractor "{d}" matches answer "{ans}"')

            if lang == 'zh':
                if KANA.search(d):
                    errors.append(f'{wid} [zh]: kana in distractor "{d}"')
                bad = sorted(set(d) & SHINJITAI)
                if bad:
                    errors.append(f'{wid} [zh]: Japanese kanji {"".join(bad)} in "{d}"')
                if LATIN.search(d):
                    errors.append(f'{wid} [zh]: Latin letters in "{d}"')
                shared = sorted(set(d) & set(re.sub(r'[、/（）()]', '', ans)))
                if shared:
                    warnings.append(f'{wid} [zh]: "{d}" shares {"".join(shared)} with "{ans}"')
            else:
                if CJK.search(d) or KANA.search(d):
                    errors.append(f'{wid} [en]: CJK/kana in distractor "{d}"')
                shared = sorted(en_words(d) & en_words(ans))
                if shared:
                    warnings.append(f'{wid} [en]: "{d}" shares "{", ".join(shared)}" with "{ans}"')

        # The correct answer itself must also be in the right script.
        if lang == 'zh' and (KANA.search(ans) or set(ans) & SHINJITAI):
            errors.append(f'{wid} [zh]: answer "{ans}" contains Japanese characters')
        if lang == 'en' and (CJK.search(ans) or KANA.search(ans)):
            errors.append(f'{wid} [en]: answer "{ans}" contains CJK/kana')


def check_kana(path, errors):
    try:
        data = json.load(open(path, encoding='utf-8'))
    except Exception as e:  # noqa: BLE001
        errors.append(f'{path}: invalid JSON ({e})')
        return
    ids = set()
    romaji = {(e.get('script'), e.get('kana')): e.get('romaji') for e in data}
    for e in data:
        eid = e.get('id', '?')
        for k in ('id', 'kana', 'romaji', 'script', 'group', 'distractors'):
            if not e.get(k):
                errors.append(f'{eid}: missing field "{k}"')
        if eid in ids:
            errors.append(f'{eid}: duplicate id')
        ids.add(eid)
        if e.get('script') not in ('hiragana', 'katakana'):
            errors.append(f'{eid}: script must be hiragana or katakana')
        ds = e.get('distractors') or []
        if len(ds) != 3 or len(set(ds)) != 3:
            errors.append(f'{eid}: needs 3 different distractors, got {ds}')
        options = [e.get('romaji')]
        for d in ds:
            r = romaji.get((e.get('script'), d))
            if r is None:
                errors.append(f'{eid}: distractor "{d}" is not a {e.get("script")} kana in the bank')
            options.append(r)
        if len(set(options)) != len(options):
            errors.append(f'{eid}: two options share a romaji {options}')
    print(f'checked {path}: {len(data)} entries')


def check_themes(path, words, errors, warnings):
    """data/themes.json: daily themes built from word bank categories."""
    try:
        themes = json.load(open(path, encoding='utf-8'))['themes']
    except Exception as e:  # noqa: BLE001
        errors.append(f'{path}: invalid ({e})')
        return
    cats = {w.get('category') for w in words}
    keys = set()
    for t in themes:
        k = t.get('key', '?')
        for f in ('key', 'name_zh', 'name_en', 'categories'):
            if not t.get(f):
                errors.append(f'theme {k}: missing "{f}"')
        if k in keys:
            errors.append(f'theme {k}: duplicate key')
        keys.add(k)
        tc = set(t.get('categories') or [])
        for c in tc - cats:
            warnings.append(f'theme {k}: category "{c}" has no words in the bank')
        pool = [w for w in words if w.get('category') in tc]
        easy = [w for w in pool if w.get('level') in ('N5', 'N4')]
        if len(pool) < 5:
            errors.append(f'theme {k}: only {len(pool)} words, a battle needs 5')
        elif len(easy) < 15:
            warnings.append(f'theme {k}: only {len(easy)} N5/N4 words, beginners will see repeats')
    print(f'checked {path}: {len(themes)} themes')


PUSH_KINDS = ('streak', 'review', 'theme', 'fix', 'days')
PUSH_VARS = {'{n}', '{theme}', '{days}', '{streak}'}


def check_push_copy(path, errors):
    """data/push-copy.json: daily reminder lines."""
    try:
        copy = json.load(open(path, encoding='utf-8'))
    except Exception as e:  # noqa: BLE001
        errors.append(f'{path}: invalid JSON ({e})')
        return
    ids = set()
    n = 0
    for kind in PUSH_KINDS:
        lines = copy.get(kind)
        if not isinstance(lines, list) or not lines:
            errors.append(f'push {kind}: needs at least one line')
            continue
        for ln in lines:
            n += 1
            lid = ln.get('id', '?')
            if lid in ids:
                errors.append(f'push {lid}: duplicate id')
            ids.add(lid)
            zh, en = ln.get('zh') or '', ln.get('en') or ''
            if not zh or not en:
                errors.append(f'push {lid}: needs both zh and en')
            vz, ve = set(re.findall(r'\{\w+\}', zh)), set(re.findall(r'\{\w+\}', en))
            for v in (vz | ve) - PUSH_VARS:
                errors.append(f'push {lid}: unknown placeholder {v}')
            if vz != ve:
                errors.append(f'push {lid}: zh and en use different placeholders {sorted(vz)} vs {sorted(ve)}')
            if '!' in zh + en or '！' in zh:
                errors.append(f'push {lid}: no exclamation marks in reminders')
    print(f'checked {path}: {n} lines')


def main(argv):
    verbose = '-v' in argv
    files = [a for a in argv if not a.startswith('-')] or sorted(glob.glob('data/*-words.json'))
    errors, warnings, seen = [], [], {}
    all_words = []
    for f in files:
        try:
            data = json.load(open(f, encoding='utf-8'))
        except Exception as e:  # noqa: BLE001
            errors.append(f'{f}: invalid JSON ({e})')
            continue
        if not isinstance(data, list) or not data:
            errors.append(f'{f}: must be a non-empty JSON array')
            continue
        for w in data:
            wid = w.get('id')
            if wid in seen:
                errors.append(f'{wid}: duplicate id (in {seen[wid]} and {f})')
            seen[wid] = f
            check_entry(w, errors, warnings)
            all_words.append(w)
        print(f'checked {f}: {len(data)} entries')

    kana_path = 'data/kana.json'
    if not [a for a in argv if not a.startswith('-')] and os.path.exists(kana_path):
        check_kana(kana_path, errors)
    if not [a for a in argv if not a.startswith('-')]:
        if os.path.exists('data/themes.json'):
            check_themes('data/themes.json', all_words, errors, warnings)
        if os.path.exists('data/push-copy.json'):
            check_push_copy('data/push-copy.json', errors)

    for e in errors:
        print('ERROR  ', e)
    if verbose:
        for w in warnings:
            print('warn   ', w)
    print(f'\n{len(errors)} error(s), {len(warnings)} warning(s)'
          + ('' if verbose else ' (use -v to list warnings)'))
    print('Reminder: also read every changed entry by hand, in BOTH zh and en.')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
