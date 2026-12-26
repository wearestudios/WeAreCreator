#!/usr/bin/env python3
"""Build the self-hosted fonts and print their fallback metrics.

Inputs are the latin woff2 files this repository serves, as fetched once from
their upstreams (see `frontend/public/fonts/README.md` for the exact URLs):

  Instrument Sans  @fontsource-variable/instrument-sans (wght): every word and
             every figure

**Instrument Sans has no rupee sign in any of its files.** So the family gets a
one-glyph file cut from Geist (latin-ext), whose rupee is the same height and
weight as Instrument's figures, declared as Instrument Sans under
`unicode-range: U+20B9`. Without it the sign is drawn in whatever the device
has, which is a different one on every phone.

Two jobs:

1. **Hold the weight axis to 400-700**, which is all of Instrument Sans and the
   part of Geist's the rupee sign needs.

2. **Print `@font-face` descriptors for a metric-matched fallback**, so the
   swap from the local face to the webfont moves nothing. The arithmetic is
   next/font's: `size-adjust` is the ratio of average advance over a sample,
   and the vertical overrides are the webfont's own ascent, descent and line
   gap divided by that ratio, because the browser applies them to the
   already-adjusted face.

    python3 scripts/build-fonts.py <src-dir> <out-dir>
"""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools.subset import Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SAMPLE = (
    "The quick brown fox jumps over the lazy dog. Creators, brands, briefs and "
    "payments agreed in writing before anyone shoots, in one place."
)

# Each fallback is measured against a file with the same metrics as the font
# the visitor's device actually has. Liberation Sans is metric-compatible with
# Arial by design (desktop and iOS); Roboto is what Android has, measured from
# its fontsource build. A `local()` face that is not installed is skipped by
# the browser, so the stack tries the desktop face, then the Android one.
FALLBACKS = {
    "sans": "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "sans-android": "roboto-latin-400-normal.woff2",
}

BUILDS = [
    # (source, output, weight range or None)
    ("instrument-sans-latin-wght-normal.woff2", "instrument-sans-latin.woff2", (400, 700)),
]

# (source, output, weight range): the rupee sign and nothing else.
RUPEE = [
    ("geist-latin-ext-wght-normal.woff2", "instrument-sans-rupee.woff2", (400, 700)),
]


def avg_advance(font: TTFont, text: str) -> float:
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    widths = [hmtx[cmap[ord(c)]][0] for c in text if ord(c) in cmap]
    return sum(widths) / len(widths) / font["head"].unitsPerEm


def vertical(font: TTFont) -> tuple[float, float, float]:
    upm = font["head"].unitsPerEm
    hhea = font["hhea"]
    return hhea.ascent / upm, abs(hhea.descent) / upm, hhea.lineGap / upm


def static_at(path: Path, coords: dict) -> TTFont:
    font = TTFont(path)
    if "fvar" in font:
        axes = {a.axisTag for a in font["fvar"].axes}
        font = instancer.instantiateVariableFont(font, {k: v for k, v in coords.items() if k in axes})
    return font


def descriptors(web: TTFont, fallback: TTFont, sample: str) -> dict:
    size_adjust = avg_advance(web, sample) / avg_advance(fallback, sample)
    ascent, descent, gap = vertical(web)
    return {
        "size-adjust": f"{size_adjust * 100:.2f}%",
        "ascent-override": f"{ascent / size_adjust * 100:.2f}%",
        "descent-override": f"{descent / size_adjust * 100:.2f}%",
        "line-gap-override": f"{gap / size_adjust * 100:.2f}%",
    }


def main(src: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for name, target, wght in BUILDS:
        font = TTFont(src / name)
        before = (src / name).stat().st_size
        if wght:
            font = instancer.instantiateVariableFont(font, {"wght": wght})
        font.flavor = "woff2"
        font.save(out / target)
        print(f"{target}: {before} -> {(out / target).stat().st_size} bytes")

    for name, target, wght in RUPEE:
        font = instancer.instantiateVariableFont(TTFont(src / name), {"wght": wght})
        subsetter = Subsetter()
        subsetter.populate(unicodes=[0x20B9])
        subsetter.subset(font)
        font.flavor = "woff2"
        font.save(out / target)
        print(f"{target}: {(out / target).stat().st_size} bytes")

    fb = {k: TTFont(v if v.startswith("/") else src / v) for k, v in FALLBACKS.items()}
    # Matched at the weight most words are set in.
    sans = static_at(out / "instrument-sans-latin.woff2", {"wght": 400})
    rows = {
        "Instrument Sans Fallback": descriptors(sans, fb["sans"], SAMPLE),
        "Instrument Sans Fallback Android": descriptors(sans, fb["sans-android"], SAMPLE),
    }
    for family, d in rows.items():
        print(family, " ".join(f"{k}: {v};" for k, v in d.items()))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
