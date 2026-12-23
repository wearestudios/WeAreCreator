"""One category label map, and no database value on a person's screen.

`lib/categories.js` opens by saying why it exists: "fnb" is a database value,
"F&B" is what a person reads, and the mapping between them is not something a
formatter should be guessing at. Then five more maps were written anyway — on
the brief feed, the brief page, the brand's applicant board, the brand
dashboard and the creator's shared module — and **two of the five held four of
the eight categories**. So a fashion, travel, wellness or real-estate brief
printed `real_estate` on the two screens a creator actually reads, and every
map fell back to the raw value rather than saying so.

The server had the same leak in its own words: `"You cover fnb"` on every
suggested brief, and the brand's printable campaign report.

This file holds both halves — one map in the frontend, and no raw category in
a sentence on the server.
"""

from __future__ import annotations

import re
from pathlib import Path

SRC = Path(__file__).resolve().parents[3] / "frontend" / "src"
HOME = "lib/categories.js"


def _app_files():
    for path in sorted(SRC.rglob("*")):
        if path.suffix not in (".js", ".jsx") or "node_modules" in path.parts:
            continue
        yield path.relative_to(SRC).as_posix(), path.read_text(encoding="utf-8")


def _code(text: str) -> str:
    """Comment lines out, so explaining a removed pattern does not trip it."""
    return "\n".join(
        line for line in text.splitlines()
        if not line.lstrip().startswith(("//", "*", "/*", "{/*"))
    )


def test_there_is_one_category_label_map():
    definition = re.compile(
        r"\b(?:const|let|var)\s+(?:CAT_LABEL|CATEGORY_LABELS?)\b|"
        r"\b(?:const|let|var)\s+CATEGORY_OPTIONS\b"
    )
    found = [rel for rel, text in _app_files() if definition.search(_code(text))]
    assert found == [HOME], (
        f"a category label map is declared in {found}. Import `categoryLabel` "
        f"from {HOME} — the last time there were five of these, two of them "
        "were missing half the categories."
    )


def test_no_screen_falls_back_to_the_raw_category():
    """`categoryLabel` already falls back to the stored value. A second
    `|| c.category` beside it reads as if the label might be blank, and is how
    a raw value gets printed on purpose."""
    offenders = []
    pattern = re.compile(r"categoryLabel\(([^)]+)\)\s*\|\|\s*\1")
    for rel, text in _app_files():
        if rel == HOME:
            continue
        for m in pattern.finditer(_code(text)):
            offenders.append(f"{rel}: {m.group(0)[:70]}")
    assert not offenders, "raw category printed as a fallback:\n" + "\n".join(offenders)


def test_every_category_the_server_accepts_has_a_frontend_label():
    import server

    src = (SRC / HOME).read_text(encoding="utf-8")
    for value in server.CATEGORY_LITERAL.__args__:
        assert f'"{value}"' in src, f"{value} would print as a database value"


def test_the_suggestion_reason_is_written_for_a_person():
    """`"You cover fnb"` was on every suggested brief."""
    import inspect
    import server

    source = inspect.getsource(server._suggested_campaigns)
    assert "You cover" in source, "the suggestion reason is gone"
    assert "doc['category']" not in source and 'doc["category"]' not in source, (
        "the reason interpolates the raw category again"
    )
    assert "CATEGORY_LABELS" in source


def test_the_printable_report_names_the_category_in_words():
    """It goes to a brand, and it printed `fnb`."""
    import inspect
    import server

    source = inspect.getsource(server._report_html)
    assert "CATEGORY_LABELS" in source
