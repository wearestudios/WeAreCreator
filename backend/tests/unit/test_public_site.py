"""The public site, held to what a stranger can actually read and tap.

1.  **Nothing on a public page sits below WCAG AA.** The one pairing that
    has broken it twice is white on the brand red.
2.  **A built component is on a page, or listed here on purpose.** Five
    finished proof features once rendered nowhere.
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
    """
    src = path.read_text()
    src = re.sub(r"\{/\*.*?\*/\}", "", src, flags=re.S)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return "\n".join(l for l in src.splitlines() if not l.lstrip().startswith("//"))


# ---------------------------------------------------------------------------
# 1 · Contrast
# ---------------------------------------------------------------------------

_HEX = {
    "brand-red": "#FF2731",
    "brand-white": "#FFFFFF",
    "ink": "#17171A",
}


def _ratio(a: str, b: str) -> float:
    def lum(h: str) -> float:
        parts = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        f = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in parts]
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]

    x, y = sorted((lum(_HEX[a]), lum(_HEX[b])))
    return (y + 0.05) / (x + 0.05)


def test_the_brand_red_cannot_carry_small_white_text():
    """The arithmetic the rule below rests on, so the rule is not a belief.

    Small text needs 4.5:1. White on the brand red is 3.76 and ink on it is
    4.76, so the red stays the logo's own and the words on it are dark."""
    assert round(_ratio("brand-white", "brand-red"), 2) == 3.76
    assert _ratio("ink", "brand-red") >= 4.5


def test_no_small_white_text_sits_on_the_brand_red():
    """A sweep over the pairing rather than a check on one element: a browser
    sweep that prints one row per distinct pair of colours printed one row for
    two faults, and the second was found only by fixing the first."""
    small_white = re.compile(r"text-(?:brand-)?white\b")
    seen = 0
    for f in sorted([*MKT.rglob("*.jsx"), *(SRC / "pages").glob("*.jsx")]):
        for cls in re.findall(r'class[Nn]ame=(?:\{`|")([^"`]*)', _code(f)):
            if not re.search(r"\bbg-(?:brand-red|primary|accent)(?![\w/-])", cls):
                continue
            seen += 1
            big = re.search(r"\bsite-h[12]\b", cls)
            assert not small_white.search(cls) or big, (
                f"{f.relative_to(SRC)}: white on the brand red below 24px: {cls}"
            )
    assert seen, "nothing on the public site is red any more? the pattern has gone stale"


# ---------------------------------------------------------------------------
# 2 · Built, documented, and on no page
# ---------------------------------------------------------------------------

# **The ratchet is empty, and that is what emptying it means.** Each of these
# was a whole feature — a public endpoint, a cached ordering, a floor below
# which it is absent, and for two of them a consent flow and an admin approval
# — rendered by no page in the app, standing debt recorded here rather than
# endorsed. `test_router_callers.py` makes "a backend flow with no UI is not
# shipped" mechanical for routes; this was the same rule for the components at
# the other end. All five are on the home page now, so the list is empty and
# stays a list: the next component built ahead of its page is recorded here,
# and the test below still fails the day one of these comes off a page without
# its line coming back.
UNMOUNTED = {}


@pytest.mark.parametrize("name", sorted(UNMOUNTED))
def test_the_unmounted_components_are_still_unmounted(name):
    """Fails when one is mounted, which is the point: delete its line then.
    Parametrised over an empty list today, so it collects nothing — the rule
    it carries is in `test_no_further_component_joins_them_unnoticed`, which
    is what fails when something new goes unmounted."""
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


# A component kept on purpose while nothing renders it, with the reason. The
# last two went when the site was redrawn.
KEPT_UNUSED = {}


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
