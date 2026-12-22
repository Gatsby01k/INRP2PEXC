"""
Cuts each Geist face down to the characters this product's pages are written in, so a page fetches about half the
bytes for the same text (fonts.css). The full file stays, and is fetched only for a character outside the cut.

    python3 -m pip install fonttools brotli
    python3 packages/ui/scripts/subset-fonts.py

Writes `fonts/<face>-Latin.woff2` next to each full file and prints, per family, the `unicode-range` the full file
keeps in fonts.css: what the font covers, less the cut. Outlines, hinting and every OpenType feature (tabular figures,
`cv11`, `ss01`) are kept, so the text is drawn exactly as before.

Anek, the window's face, has only its cut in the repository; the full variable file comes from Google Fonts:

    python3 packages/ui/scripts/subset-fonts.py "AnekLatin[wdth,wght].ttf"

writes `fonts/AnekLatin-Variable.woff2` with the characters of `ANEK`, which are its `unicode-range` in fonts.css.

    python3 packages/ui/scripts/subset-fonts.py "AnekDevanagari[wdth,wght].ttf"

writes `fonts/AnekDevanagari-Words.woff2`, which holds `WORDS` and nothing else.
"""

import io
import sys

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONTS = Path(__file__).resolve().parent.parent / "fonts"

# Basic Latin and Latin-1, the punctuation and spaces of General Punctuation, super- and subscripts, the euro and the
# rupee, the arrows, and the few math signs the copy uses (− ≈ ≠ ≤ ≥). Keep in step with the `-Latin` faces in fonts.css.
LATIN = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,"
    "U+2070-209F,U+20AC,U+20B9,U+2122,U+2190-21FF,U+2212,U+2215,U+2248,U+2260,U+2264-2265,U+FEFF,U+FFFD"
)

FAMILIES = {
    "Geist": ["Geist-Regular", "Geist-Medium", "Geist-SemiBold"],
    "Geist Mono": ["GeistMono-Regular", "GeistMono-Medium"],
}


def parse(ranges: str) -> set[int]:
    points: set[int] = set()
    for part in ranges.split(","):
        lo, _, hi = part.removeprefix("U+").partition("-")
        points.update(range(int(lo, 16), int(hi or lo, 16) + 1))
    return points


def as_ranges(points: set[int]) -> str:
    out: list[str] = []
    run: list[int] = []
    for p in sorted(points):
        if run and p != run[-1] + 1:
            out.append(span(run))
            run = []
        run.append(p)
    if run:
        out.append(span(run))
    return ", ".join(out)


def span(run: list[int]) -> str:
    return f"U+{run[0]:04X}" if len(run) == 1 else f"U+{run[0]:04X}-{run[-1]:04X}"


# What the window writes: ASCII, the marks of its prose, the rupee and Tether signs, the number sign of a desk, and
# the few math signs of the guides.
ANEK = (
    "U+0020-007E,U+00A0,U+00A9,U+00B0,U+00B7,U+00BD,U+00D7,U+00F7,U+2009-200A,U+2013-2014,U+2018-2019,U+201C-201D,"
    "U+2022,U+2026,U+20AE,U+20B9,U+2116,U+2197,U+2212,U+2248,U+2264-2265"
)

# The Hindi an English page prints: the key's name for the language, the slogan and the stamp. The whole script takes
# 219 KB; these words are asked for with the page, so the file holds only what they are drawn with. `SHAPED` are the
# joined forms these words take: another word needs its own (add its text, then compare the drawing with the whole font).
WORDS = "हिंदी चुकता दो रुपये लो।"
SHAPED = ["RamatraU.dv", "matraIthree.dv", "matraIieight.dv", "matraIBinduthree.dv", "dummy1"]


def words(source: str) -> None:
    font = TTFont(source)
    drawn = [font.getBestCmap()[ord(c)] for c in sorted(set(WORDS) - {" "})]
    options = subset.Options()
    options.layout_features = [
        "locl", "ccmp", "akhn", "rphf", "rkrf", "blwf", "half", "vatu", "cjct", "pres", "abvs", "blws", "psts", "haln",
        "calt", "kern", "dist", "abvm", "blwm", "mark", "mkmk",
    ]
    options.layout_closure = False
    # Its name stays: the page recordings tell our faces from the system's by it.
    options.name_IDs = [1, 2, 4, 6]
    options.notdef_outline = False
    options.glyph_names = False
    options.hinting = False
    options.drop_tables += ["STAT", "gasp", "DSIG", "MVAR"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(glyphs=[".notdef", *drawn, *SHAPED], text=WORDS.replace(" ", ""))
    subsetter.subset(font)
    # The whole Devanagari file is cut at this width too, so a word drawn from either is the same word.
    held = io.BytesIO()
    font.save(held)
    held.seek(0)
    font = instancer.instantiateVariableFont(TTFont(held), {"wdth": 92, "wght": (650, 800)})
    font.flavor = "woff2"
    font.save(FONTS / "AnekDevanagari-Words.woff2")


if len(sys.argv) > 1 and "Devanagari" in Path(sys.argv[1]).name:
    words(sys.argv[1])
    sys.exit(0)

if len(sys.argv) > 1:
    options = subset.Options()
    options.layout_features = ["ccmp", "kern", "liga", "locl", "tnum"]
    font = TTFont(sys.argv[1])
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=parse(ANEK))
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(FONTS / "AnekLatin-Variable.woff2")
    sys.exit(0)

latin = parse(LATIN)
for family, faces in FAMILIES.items():
    rest: set[int] = set()
    for face in faces:
        source = FONTS / f"{face}.woff2"
        options = subset.Options()
        options.layout_features = ["*"]
        options.flavor = "woff2"
        font = TTFont(source)
        rest |= set(font.getBestCmap()) - latin
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=latin)
        subsetter.subset(font)
        target = FONTS / f"{face}-Latin.woff2"
        font.flavor = "woff2"
        font.save(target)
        print(f"{target.name}: {source.stat().st_size} -> {target.stat().st_size} bytes")
    print(f"{family}, full file's unicode-range:\n  {as_ranges(rest)}\n")
