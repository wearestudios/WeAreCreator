"""Where the SPA catch-all sits in `frontend/vercel.json`.

Four tests used to spell the catch-all's source out, so changing its negative
lookahead — which had to change, because `(?!api/)` does not exclude a bare
`/api` and so matched the forwarder's own destination — failed three of them
on the spelling rather than on anything they are about. It is found by what it
does instead: the rule that sends everything else to the SPA's one HTML file.
"""

import json
from pathlib import Path


def catch_all_index(rewrites: list) -> int:
    for i, rule in enumerate(rewrites):
        if rule["destination"] == "/index.html":
            return i
    raise AssertionError("no rewrite sends anything to the SPA any more")


def rewrites_of(frontend: Path) -> list:
    return json.loads((frontend / "vercel.json").read_text())["rewrites"]
