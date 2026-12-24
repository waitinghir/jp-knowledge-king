#!/usr/bin/env python3
"""Build the app's two rounded font files from Chiron GoRound TC (SIL OFL 1.1).

The full font is 51 MB, so keep only the characters the app can show:
  - everything in data/, app/, components/ and utils/
  - Big5 level 1 (common Traditional Chinese) and JIS level 1 (common kanji), so that
    words added later through the online word bank are covered too
Anything else falls back to the system font on the phone.

Usage:  pip install fonttools
        download https://github.com/google/fonts/tree/main/ofl/chirongoroundtc
        python3 scripts/build_fonts.py "ChironGoRoundTC[wght].ttf"
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'fonts'
WEIGHTS = {'Bold': 700, 'Black': 900}


def used_in_app():
    chars = set()
    for folder in ('data', 'app', 'components', 'utils'):
        for f in (ROOT / folder).rglob('*'):
            if f.suffix in ('.json', '.ts', '.tsx'):
                chars |= set(f.read_text(encoding='utf-8'))
    return chars


def decoded(codec, highs, lows):
    out = set()
    for hi in highs:
        for lo in lows:
            try:
                out |= set(bytes([hi, lo]).decode(codec))
            except UnicodeDecodeError:
                pass
    return out


def charset():
    chars = used_in_app()
    big5_low = list(range(0x40, 0x7F)) + list(range(0xA1, 0xFF))
    chars |= decoded('big5', range(0xA1, 0xC7), big5_low)            # symbols + level 1
    chars |= decoded('euc_jp', range(0xA1, 0xD0), range(0xA1, 0xFF))  # symbols, kana + level 1
    chars |= {chr(c) for c in list(range(0x20, 0x7F)) + list(range(0xA0, 0x180))}
    return {ord(c) for c in chars if ord(c) >= 0x20}


def build(job):
    src, name, weight, cps = job
    font = TTFont(src)
    opts = subset.Options()
    opts.layout_features = ['ccmp', 'locl', 'liga', 'calt', 'kern', 'mark', 'mkmk']
    opts.name_IDs = ['*']
    opts.hinting = False
    opts.notdef_outline = True
    s = subset.Subsetter(opts)
    s.populate(unicodes=cps)
    s.subset(font)  # subset first: instancing the full font is slow
    instancer.instantiateVariableFont(font, {'wght': weight}, inplace=True)
    family = f'ChironGoRound-{name}'
    for rec in list(font['name'].names):
        if rec.nameID in (1, 3, 4, 6, 16):
            rec.string = family
        elif rec.nameID in (2, 17):
            rec.string = 'Regular'
    font['OS/2'].usWeightClass = weight
    out = OUT / f'{family}.ttf'
    font.save(out)
    return f'{out.name}: {len(font.getBestCmap())} characters, {out.stat().st_size / 1e6:.1f} MB'


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    cps = charset()
    have = set(TTFont(sys.argv[1], lazy=True).getBestCmap())
    missing = {chr(c) for c in cps - have} & used_in_app()
    print('used in the app but not in the font (system font is used):', ''.join(sorted(missing)))
    with ProcessPoolExecutor() as ex:
        for line in ex.map(build, [(sys.argv[1], n, w, cps) for n, w in WEIGHTS.items()]):
            print(line)
