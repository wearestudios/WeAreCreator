"""Searching rendered output for a planted value, without the false positives.

`test_brand_wall.py` and `test_leaderboard.py` both plant recognisable values
on the documents a public card is built from, run the real reader, and search
`repr()` of what comes back. That is the right instrument — source-reading
catches the mistake somebody makes on purpose; running it catches the one
where a value arrives through a `**spread` from a document nobody remembered
had one — and the search was a plain substring test.

**Several of the planted values are bare numbers**, and the payload carries
two kinds of digits nobody planted. Each needs its own answer, because one
rule does not cover both:

- **The timestamp the reader stamps on its own answer** (`computed_at`, and
  the same shape wherever else one appears). A total budget of `275000`
  matched inside `…T13:39:35.275000+00:00`, with a `.` in front of it and a
  `+` behind, so no amount of boundary-matching helps: the digits really do
  stand alone. A timestamp we generated is not a place a fee can leak to, so
  it is not searched at all.
- **The hex of every ObjectId the fixture minted.** `9100` sits inside
  `6b2688c9100f73af02fffcf3` perfectly legitimately. Here the digits are part
  of a longer token, so a number counts as present only where it is not
  inside a longer run of letters or digits.

Between them these produced a failure reading "budget_per_creator leaked onto
a public card" on a run where nothing had leaked, at roughly one run in
eighty — red CI on a green commit every few pushes, and a privacy test people
learn to re-run rather than read.

Nothing else is loosened. Every key, string, number, nested document and list
item is searched as before; a leak renders the value as its own token —
`'budget_per_creator': 9100`, `9100.0`, `"9100"` — and all three still match.
Strings are a plain substring test, unchanged, because none of them collides
with anything and loosening a phone number is not worth the symmetry.
"""

import re

# A timestamp this code generated: ISO-8601, as `_iso()` emits it and as
# `repr()` of a datetime renders it. Anchored on the date so it cannot eat a
# bare number sitting next to one.
_GENERATED_TIMESTAMP = re.compile(
    r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[+-]\d{2}:?\d{2}|Z)?"
    r"|datetime\.datetime\([^)]*\)"
)


def render_for_search(payload) -> str:
    """The payload as text to search, with generated timestamps taken out."""
    return _GENERATED_TIMESTAMP.sub("<timestamp>", repr(payload))


def leaked(value, rendered: str) -> bool:
    """Is `value` in `rendered` as a value, rather than as a coincidence?

    A string is a plain substring test. A number has to stand on its own, so
    `9100` is not found inside an ObjectId's hex or inside a longer figure.
    """
    text = str(value)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return text in rendered
    return re.search(
        rf"(?<![0-9A-Za-z]){re.escape(text)}(?![0-9A-Za-z])", rendered
    ) is not None
