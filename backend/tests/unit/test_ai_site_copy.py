"""What the public site may say about AI.

The redrawn pages say what the product does and leave the word out, so today
nothing here says "AI". These are the rules for a sentence that brings it
back:

- it sits under an item with an `aiKey`, so it goes when the switch does
  (`test_ai_switches.py` holds the switch to its backend);
- the AI is never said to do pricing, approval or payment, because people do;
- no h1 says "AI".
"""
from __future__ import annotations

import re
import shutil
from pathlib import Path

import pytest

import server
from test_site_claims import content

SRC = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
AI_WORD = re.compile(r"\bAI\b")
PAGES = ("HOME", "BRANDS", "CREATORS", "ABOUT")

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")


def _unswitched(node, under_switch=False):
    """Every string that says "AI" with no `aiKey` on it or above it."""
    if isinstance(node, dict):
        under_switch = under_switch or bool(node.get("aiKey"))
        for value in node.values():
            yield from _unswitched(value, under_switch)
    elif isinstance(node, list):
        for value in node:
            yield from _unswitched(value, under_switch)
    elif isinstance(node, str) and AI_WORD.search(node) and not under_switch:
        yield node


def _strings(node):
    if isinstance(node, dict):
        node = list(node.values())
    if isinstance(node, list):
        for value in node:
            yield from _strings(value)
    elif isinstance(node, str):
        yield node


def test_every_ai_sentence_sits_behind_a_switch():
    for page in PAGES:
        assert not list(_unswitched(content()[page])), page
    # The sweep can fail.
    assert list(_unswitched({"promises": [{"title": "AI finds them"}]}))
    assert not list(_unswitched({"aiKey": "nicheMatching", "title": "AI finds them"}))


FORBIDDEN = re.compile(
    r"\bAI(?:-powered)?\s+(?:pric\w*|approv\w*|pays?|payments?|payouts?|negotiat\w*|sets?\s+(?:the\s+)?fees?|"
    r"agrees?|decides?|invoic\w*)\b"
    r"|\b(?:pric\w*|approv\w*|payments?|payouts?|fees?)\s+(?:are|is)\s+(?:set|decided|handled|done)\s+by\s+(?:the\s+)?AI\b",
    re.I,
)


def test_the_ai_is_never_said_to_price_approve_or_pay():
    for page in PAGES:
        for text in _strings(content()[page]):
            assert not FORBIDDEN.search(text), (page, text)
    for bad in ("AI pricing", "AI approves the content", "AI pays creators", "fees are set by AI"):
        assert FORBIDDEN.search(bad), bad


def test_no_h1_says_ai():
    for page in PAGES:
        assert not AI_WORD.search(content()[page]["hero"]["title"]), page
    for path in (SRC / "pages").glob("*.jsx"):
        for h1 in re.findall(r"<h1[^>]*>(.*?)</h1>", path.read_text(), re.S):
            assert not AI_WORD.search(re.sub(r"\{[^}]*\}", "", h1)), path.name
