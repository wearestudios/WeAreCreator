"""The public site, held to what a stranger can actually read and tap.

Three rules, each written after measuring the pages in a browser at 390 and
1280 rather than reading them:

1.  **Nothing on a public page sits below WCAG AA.** One thing did — the
    process spine's active step number, white on the brand red at 12px — and
    it was the only failure on any of the five pages.
2.  **A section's label names the section; its heading makes the point.** Two
    of twenty-three printed the same words twice in a row.
3.  **Four built proof features are mounted by nobody.** Recorded as a
    ratchet, not asserted as correct: mounting one means deleting its line.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"
SRC = FRONTEND / "src"
MKT = SRC / "components" / "marketing"


def _code(path: Path) -> str:
    """Source with comments stripped — the explanations here quote the thing
    they replaced, so a rule about a page must not fail on its own reasoning.
    Same cut `test_site_restoration._code` makes, and for the same reason."""
    src = path.read_text()
    src = re.sub(r"\{/\*.*?\*/\}", "", src, flags=re.S)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return "\n".join(l for l in src.splitlines() if not l.lstrip().startswith("//"))


# ---------------------------------------------------------------------------
# 1 · Contrast
# ---------------------------------------------------------------------------

_HEX = {
    "brand-red": "#FF2731",
    "brand-navy": "#091426",
    "brand-white": "#FFFFFF",
    "accent-ink": "#C41E27",
}


def _ratio(a: str, b: str) -> float:
    def lum(h: str) -> float:
        parts = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        f = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in parts]
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]

    x, y = sorted((lum(_HEX[a]), lum(_HEX[b])))
    return (y + 0.05) / (x + 0.05)


def test_the_brand_red_cannot_carry_white_at_label_size():
    """The arithmetic the rule below rests on, so the rule is not a belief.

    `mkt-label` is 12px, which needs 4.5:1. White on the brand red is 3.76 and
    navy on it is 4.9 — so the ground stays the exact brand red and only the
    ink moves. Darkening the disc to `--accent-ink` would pass too (5.90 with
    white) and would change the colour of the one marker that says where the
    reader is; that is why it is not the fix."""
    assert round(_ratio("brand-white", "brand-red"), 2) == 3.76
    assert round(_ratio("brand-navy", "brand-red"), 2) == 4.90
    assert round(_ratio("brand-white", "accent-ink"), 2) == 5.90


def test_the_active_step_number_is_navy_on_the_red():
    """Measured in a browser: this was the only sub-AA text on `/`,
    `/for-brands`, `/for-creators`, `/contact`, `/about` and `/login`."""
    code = _code(MKT / "ProcessSpine.jsx")
    active = re.search(r'\?\s*"(border-brand-red[^"]*)"', code)
    assert active, "the active step's classes moved — re-measure before editing this"
    assert "bg-brand-red" in active.group(1), active.group(1)
    assert "text-brand-navy" in active.group(1), active.group(1)
    assert "text-brand-white" not in active.group(1), active.group(1)


def test_no_small_white_text_sits_on_the_brand_red():
    """The second of the two, and the reason this is a sweep and not two
    assertions: a drawn Approve button in the spine's mockups was white on the
    brand red at 12px as well, and it hid behind the step number in the first
    browser sweep because both share a colour pair and a size — a sweep that
    reports one row per distinct pairing reports one row for two faults. The
    rule is on the pairing, so neither can come back alone."""
    for f in sorted(MKT.rglob("*.jsx")):
        for cls in re.findall(r'class[Nn]ame=(?:\{`|")([^"`]*)', _code(f)):
            if "bg-brand-red" not in cls or "/" in cls.split("bg-brand-red")[1][:1]:
                continue
            big = re.search(r"text-(?:h1|h2|h3|fluid-|mkt-(?:display|h1|h2|h3))", cls)
            assert "text-brand-white" not in cls or big, (
                f"{f.relative_to(SRC)}: white on the brand red below 24px — {cls}"
            )


def test_the_step_label_is_still_the_mono_label_at_12px():
    """The fix is the ink, not the size. If the number ever grows past 24px
    the ratio it needs drops to 3:1 and white would pass — but `mkt-label` is
    the site's one 12px mono face and the spine node is one of its two allowed
    uses, so growing it is a different change with its own tests."""
    code = _code(MKT / "ProcessSpine.jsx")
    assert "mkt-label" in code
    assert ".mkt-label" in (SRC / "index.css").read_text()


# ---------------------------------------------------------------------------
# 2 · A label is not the heading again
# ---------------------------------------------------------------------------

_LABEL_TITLE = re.compile(r'label:\s*"([^"]+)"[\s\S]{0,400}?title:\s*"([^"]+)"')


def _label_title_pairs() -> list[tuple[str, str]]:
    code = _code(SRC / "content" / "marketing.js")
    return [(m.group(1), m.group(2)) for m in _LABEL_TITLE.finditer(code)]


def test_there_are_sections_to_check():
    """A regex that stopped matching would make the rule below vacuous."""
    assert len(_label_title_pairs()) >= 20


@pytest.mark.parametrize("label,title", _label_title_pairs())
def test_no_section_label_repeats_its_own_heading(label, title):
    """Every section opens on a labelled rule and then its heading, so a label
    equal to the title prints the same words twice, one line apart.

    Two did. `/for-brands` was the worse of them: its label read "Two ways to
    run it", and a reader meeting that phrase as a section's *name* expects to
    be offered the choice — which this product does not have, every
    brand-posted brief being WeAre-run, and "run it yourself" being banned on
    that page for exactly that reason. The table is DMs and a spreadsheet
    against us, and the label says so now."""
    assert label.strip().lower() != title.strip().lower(), (
        f"section label {label!r} repeats its own heading"
    )


# ---------------------------------------------------------------------------
# 3 · Built, documented, and on no page
# ---------------------------------------------------------------------------

# **A ratchet, not an endorsement.** Each of these is a whole feature — a
# public endpoint, a cached ordering, a floor below which it is absent, and
# for two of them a consent flow and an admin approval — rendered by no page
# in the app. `test_router_callers.py` makes "a backend flow with no UI is not
# shipped" mechanical for routes; this is the same rule for the components at
# the other end, and the four below are the standing debt. Mounting one is a
# composition decision about the home page, which was deliberately cut to two
# sections and measured at 5,019px for it — so it is not a decision a test
# should make. When one is mounted, delete its line.
UNMOUNTED = {
    "ProofStrip": "counted cities, verified creators, briefs open now",
    "BrandWall": "logos of brands that finished a campaign here",
    "CaseStudyStrip": "three published write-ups",
    "CreatorLeaderboard": "a row of creators who opted in",
    # The one that is not a section: a render prop whose job is to put the
    # *counted* deepest-supply city into a sentence instead of a typed
    # literal. `/why-weare` held one of its two usages and `/for-brands` the
    # other; folding that page in took both, so the mechanism still runs
    # server-side and no page asks it anything.
    "CountedGeography": "the deepest-supply city, counted at request time",
}


@pytest.mark.parametrize("name", sorted(UNMOUNTED))
def test_the_unmounted_proof_components_are_still_unmounted(name):
    """Fails when one is mounted, which is the point: delete its line then."""
    own = MKT / f"{name}.jsx"
    assert own.exists(), f"{name} was deleted — take it out of UNMOUNTED too"
    users = [
        p
        for p in SRC.rglob("*.jsx")
        if p != own and re.search(rf"<{name}[\s/>]", _code(p))
    ]
    assert not users, (
        f"{name} is mounted now by {[str(p.relative_to(SRC)) for p in users]} — "
        "delete its line from UNMOUNTED"
    )


# Two more marketing components render nowhere, and both say so at the top of
# their own file — a different category from the four above, which are
# documented as being on the home page and are not. `FloatingCards` came off
# the hero because three layers competed for one area, and is kept because
# `CreatorLeaderboard` imports its `CARD_SHADOW` rather than writing the
# site's one box-shadow exception twice. `Marquee` is kept for later, beside
# the client names it would carry.
KEPT_UNUSED = {
    "FloatingCards": "kept for CARD_SHADOW; came off the hero deliberately",
    "Marquee": "kept in place, unused, for later",
}


def test_the_kept_components_still_say_why_they_are_kept(request=None):
    """A file that stops explaining its own absence is a file somebody deletes
    or re-mounts without knowing which."""
    for name in KEPT_UNUSED:
        head = (MKT / f"{name}.jsx").read_text()[:1400]
        assert "UNMOUNTED" in head or "unused" in head or "for later" in head, name


def test_no_further_component_joins_them_unnoticed():
    """The two lists above are the whole of it, so a new marketing component
    that nothing mounts has to be either wired up or added here on purpose."""
    unmounted = set()
    for own in sorted(MKT.glob("*.jsx")):
        name = own.stem
        if not name[0].isupper():
            continue
        if not re.search(rf"export (default )?(function|const) {name}\b", own.read_text()):
            continue
        if any(
            p != own and re.search(rf"<{name}[\s/>]", _code(p)) for p in SRC.rglob("*.jsx")
        ):
            continue
        unmounted.add(name)
    assert unmounted == set(UNMOUNTED) | set(KEPT_UNUSED), sorted(unmounted)
