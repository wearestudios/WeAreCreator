"""The public site's foundations: fonts, figures, colour, photographs, copy.

The site and the signed-in app share one look, and `test_app_type.py` and
`test_brand.py` hold most of it. What is here is what only the public pages
can get wrong: a request to somebody else's server, the old marketing type
scale coming back, a made-up figure.
"""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "frontend"
SRC = FRONTEND / "src"
INDEX_CSS = SRC / "index.css"
INDEX_HTML = FRONTEND / "public" / "index.html"
TAILWIND = FRONTEND / "tailwind.config.js"
MANIFEST = SRC / "content" / "photoSlots.js"
CONTENT = SRC / "content" / "marketing.js"

CSS = INDEX_CSS.read_text()


def _code(text: str) -> str:
    """Source with comments removed — block comments, and whole `//` lines.

    Not everything after `//`, which would cut a `https://` inside a string.
    """
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"\{/\*.*?\*/\}", "", text, flags=re.S)
    return "\n".join(l for l in text.splitlines() if not l.strip().startswith("//"))


def _src_files():
    for p in sorted(SRC.rglob("*")):
        if p.suffix in (".js", ".jsx") and "node_modules" not in p.parts:
            yield p


def _node(script: str) -> str:
    out = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        capture_output=True, text=True, timeout=60,
    )
    assert out.returncode == 0, out.stderr
    return out.stdout.strip()


def _module(path: Path) -> str:
    """A module's text with its `@/` imports removed, runnable in node."""
    return re.sub(r"^import .*?;\s*$", "", path.read_text(), flags=re.M)


PUBLIC_PAGES = {
    f"pages/{name}.jsx"
    for name in ("Home", "ForBrands", "ForCreators", "About", "Contact", "Legal", "NotFound",
                 "Login", "Signup", "ForgotPassword", "ResetPassword", "VerifyEmail")
}


def _public(path: Path) -> bool:
    rel = str(path.relative_to(SRC))
    return rel in PUBLIC_PAGES or rel.startswith(("components/marketing/", "components/auth/", "content/"))


def test_the_public_pages_are_all_found():
    """A renamed page would drop out of every sweep below without a word."""
    assert not [p for p in PUBLIC_PAGES if not (SRC / p).is_file()]


# ---------------------------------------------------------------------------
# Fonts and type
# ---------------------------------------------------------------------------


class TestFonts:
    def test_no_font_request_leaves_for_a_third_party(self):
        """Self-hosted: no stylesheet host, no file host, no preconnect to
        either. The old request cost two extra origins before a glyph."""
        for text in (CSS, INDEX_HTML.read_text()):
            assert "fonts.googleapis.com" not in text
            assert "fonts.gstatic.com" not in text
        assert not re.search(r"@import\s+url\(", _code(CSS))

    def test_no_weight_is_asked_for_that_is_not_loaded(self):
        """Geist is loaded at 400 to 800. A lighter or a 900 class would be a
        weight the browser made up."""
        banned = re.compile(r"\bfont-(?:thin|extralight|light|black)\b")
        offenders = [str(p.relative_to(SRC)) for p in _src_files() if banned.search(_code(p.read_text()))]
        assert not offenders, offenders

    def test_the_old_type_scale_is_gone(self):
        """The site had its own scale, its own three faces and an italic. It
        sets the app's now, and three heading steps on top: `site-h1` to
        `site-h3`."""
        old = re.compile(r"(?<![\w-])mkt-[a-z]|\btext-fluid-|\bfont-label\b|Fraunces|Inter Tight|JetBrains")
        offenders = [
            str(p.relative_to(SRC)) for p in _src_files()
            if not p.name.endswith(".test.js") and old.search(_code(p.read_text()))
        ]
        assert not offenders, offenders
        assert not old.search(_code(CSS))
        for step in ("site-h1", "site-h2", "site-h3"):
            assert f".{step}" in CSS, step

    def test_no_public_page_brings_an_animation_library(self):
        """The first thing a visitor downloads is the page."""
        offenders = [
            str(p.relative_to(SRC)) for p in _src_files()
            if _public(p) and "framer-motion" in _code(p.read_text())
        ]
        assert not offenders, offenders


# ---------------------------------------------------------------------------
# Figures
# ---------------------------------------------------------------------------

class TestNumerals:
    def test_every_figure_on_the_site_is_tabular(self):
        """Set on the document, so every rupee amount, every table cell and
        every countdown inherits it without anybody remembering to."""
        html_rule = re.search(r"\n    html \{\s*font-variant-numeric: tabular-nums;", CSS)
        assert html_rule, "the document-wide tabular-nums rule is missing"

    def test_nothing_opts_back_out(self):
        """A `proportional-nums` on a fee column is the jitter coming back."""
        offenders = [
            str(p.relative_to(SRC))
            for p in _src_files()
            if re.search(r"\bproportional-nums\b|font-variant-numeric:\s*(?:normal|proportional)",
                         _code(p.read_text()))
        ]
        assert not offenders, offenders
        assert not re.search(r"font-variant-numeric:\s*(?:normal|proportional)", _code(CSS))


# ---------------------------------------------------------------------------
# Colour
# ---------------------------------------------------------------------------

def _lum(hex_):
    hex_ = hex_.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(hex_[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4)
    r, g, b = out
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a, b):
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


BRAND_RED = "#FF2731"
INK = "#17171A"
WHITE = "#FFFFFF"


def _app_token(name):
    block = CSS[CSS.index('[data-surface="app"] {') :]
    m = re.search(rf"--{name}:\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%", block)
    return _hsl_hex(*(float(x) for x in m.groups()))


class TestColourRules:
    def test_the_measured_ratios(self):
        """The brand red clears 3:1 and fails 4.5:1 with white, and clears it
        with ink. So a red button carries dark words."""
        assert round(ratio(BRAND_RED, WHITE), 2) == 3.76
        assert 3.0 <= ratio(BRAND_RED, WHITE) < 4.5
        assert ratio(BRAND_RED, INK) >= 4.5
        assert ratio(INK, WHITE) >= 7

    def test_the_tokens_carry_those_values(self):
        assert _app_token("primary") == BRAND_RED
        assert _app_token("primary-foreground") == INK
        assert _app_token("foreground") == INK

    def test_no_state_is_ever_the_brand_red(self):
        """Rule 1: the red is a fill or a mark, never a status. Every state
        token on both surfaces resolves to something else."""
        for name, h, s, l in re.findall(r"--(state-[\w-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%", CSS):
            assert _hsl_hex(float(h), float(s), float(l)) != BRAND_RED, name

    def test_the_red_is_never_text_on_a_chip(self):
        """A state chip is a state token on its own wash. `accent` on one is
        the red pretending to be a status."""
        chip_files = [SRC / "components/admin/console/StatusTag.jsx"]
        chip_files += [p for p in _src_files() if re.search(r"\bfunction (?:Chip|StatusTag|StatePill)\b", p.read_text())]
        for p in chip_files:
            if not p.exists():
                continue
            code = _code(p.read_text())
            assert not re.search(r"\b(?:text|bg|border)-(?:accent|data|brand-red)(?![\w-])", code), p

    def test_the_red_as_a_raw_hex_never_colours_a_word(self):
        """The token rule in `test_brand.py` polices the class names; this
        closes the door around it — an arbitrary `text-[#FF2731]` or an inline
        `color: "#FF2731"` is the same failure with the name filed off."""
        pat = re.compile(r"text-\[#ff2731\]|color:\s*[\"']?#ff2731", re.I)
        offenders = [str(p.relative_to(SRC)) for p in _src_files() if pat.search(_code(p.read_text()))]
        assert not offenders, offenders


def _hsl_hex(h, s, l):
    import colorsys
    r, g, b = colorsys.hls_to_rgb(h / 360, l / 100, s / 100)
    return "#" + "".join(f"{round(c * 255):02X}" for c in (r, g, b))


# ---------------------------------------------------------------------------
# Photographs and copy
# ---------------------------------------------------------------------------


class TestContent:
    def test_a_misspelt_photo_fails_loudly(self):
        out = _node(
            _module(MANIFEST)
            + '\ntry { photoSlot("no-such-slot"); console.log("silent"); }'
            + ' catch (e) { console.log("threw"); }'
        )
        assert out == "threw"

    def test_no_public_file_says_tbc(self):
        offenders = []
        for p in _src_files():
            if not _public(p):
                continue
            if re.search(r"\bTBC\b|\bTBD\b|\bto be confirmed\b", _code(p.read_text()), re.I):
                offenders.append(str(p.relative_to(SRC)))
        assert not offenders, offenders

    def test_no_other_file_quotes_a_fee_percentage(self):
        """One fact means one place. A percentage typed into a page is the
        made-up figure this exists to prevent."""
        pat = re.compile(r"(?:fee|commission)[^\n]{0,40}\b\d{1,2}(?:\.\d)?\s?%", re.I)
        offenders = []
        for p in _src_files():
            if not _public(p) or p == CONTENT:
                continue
            for line in _code(p.read_text()).splitlines():
                if pat.search(line):
                    offenders.append(f"{p.relative_to(SRC)}: {line.strip()[:80]}")
        assert not offenders, offenders
