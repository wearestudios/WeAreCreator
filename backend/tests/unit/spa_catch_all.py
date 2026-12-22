"""Where the SPA catch-all sits in `frontend/vercel.json`.

Four tests used to spell the catch-all's source out, so changing its negative
lookahead — which had to change, because `(?!api/)` does not exclude a bare
`/api` and so matched the forwarder's own destination — failed three of them
on the spelling rather than on anything they are about. It is found by what it
does instead: the rule that sends everything else to the SPA's one HTML file.

`source_shape` is the same lesson one layer on. Four files name the forwarded
sources, and three of them are about *which paths reach the backend* rather
than about what the capture in each is called — so renaming every capture to
`:__path`, which it had to be because Vercel appends a capture's name to the
forwarded query, failed them on the spelling too. Compared as shapes, a rename
cannot reach them. `test_vercel_proxy.py` is the one file that does own the
spelling, and it still pins it literally.
"""

import json
import re
from pathlib import Path


def source_shape(source: str) -> str:
    """A rewrite source with its capture names normalised away.

    `/c/:id` and `/c/:__path` are one route under two names; `/work` and
    `/work/:slug` stay different, because the parameter is the difference.
    """
    return re.sub(r":\w+", ":param", source)


def catch_all_index(rewrites: list) -> int:
    for i, rule in enumerate(rewrites):
        if rule["destination"] == "/index.html":
            return i
    raise AssertionError("no rewrite sends anything to the SPA any more")


def rewrites_of(frontend: Path) -> list:
    return json.loads((frontend / "vercel.json").read_text())["rewrites"]
