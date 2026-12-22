"""The forwarder that puts the backend behind this site's own origin.

`test_marketing_pages.py` already checks that every server-rendered path has a
rewrite and that each sits above the catch-all. Both of those passed for years
while the destinations were `/index.html` — which is what the catch-all does
anyway, so the rewrites were inert and the shared links were broken. The file
could not tell the two apart, and that is the specific failure this file
exists to make impossible: **the destination is asserted, not just the
source.**

The other half is the address itself. It is deliberately not in this
repository — `vercel.json` is parsed at deploy time and cannot read
`process.env`, so a working rewrite destination would have to be a committed
hostname. The function reads it at runtime instead, and a literal creeping
back into either file is what the last tests here look for.
"""
import json
import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"
PROXY = FRONTEND / "api" / "[...path].js"
VERCEL = FRONTEND / "vercel.json"

# The paths the backend renders itself. Spelled here rather than imported so a
# path quietly dropped from the other list still fails something.
SERVER_RENDERED = [
    "/c/:id",
    "/brands/:id",
    "/sitemap.xml",
    "/work",
    "/work/:slug",
    "/influencer-marketing/:slug",
    "/survey",
]


def proxy_source() -> str:
    return PROXY.read_text()


def rewrites() -> list:
    return json.loads(VERCEL.read_text())["rewrites"]


def test_the_forwarder_exists():
    """A structural test against a missing file passes for free otherwise."""
    assert PROXY.is_file(), f"{PROXY} is missing"


@pytest.mark.parametrize("path", SERVER_RENDERED)
def test_every_server_rendered_path_is_forwarded_rather_than_swallowed(path):
    """**The one that would have caught the inert rewrites.**

    A destination of `/index.html` is the catch-all's behaviour written out
    longhand: the SPA loads, has no route for `/c/{id}`, and a creator opening
    the link we sent them gets "page not found".
    """
    by_source = {r["source"]: r["destination"] for r in rewrites()}
    assert path in by_source, f"{path} has no rewrite at all"
    destination = by_source[path]
    assert destination != "/index.html", (
        f"{path} is rewritten to the SPA, which is what the catch-all already "
        "does — this is the inert shape, not a working one."
    )
    assert destination.startswith("/api/__public/"), destination


@pytest.mark.parametrize("path", SERVER_RENDERED)
def test_a_forwarded_path_keeps_its_own_parameters(path):
    """`/work/:slug` must not arrive at the backend as `/work`.

    Vercel substitutes a named parameter into the destination; leaving it out
    silently forwards every case study to the shelf.
    """
    by_source = {r["source"]: r["destination"] for r in rewrites()}
    for param in re.findall(r":(\w+)", path):
        assert f":{param}" in by_source[path], (
            f"{path} drops :{param} on the way to {by_source[path]}"
        )


def test_the_prefix_the_function_strips_is_the_prefix_the_rewrites_use():
    """Two halves of one decision, in two files and two languages.

    If they drift, every public page 404s at the backend — which looks like a
    backend fault and is a config one.
    """
    match = re.search(r'PUBLIC_PREFIX\s*=\s*"([^"]+)"', proxy_source())
    assert match, "the function does not declare a PUBLIC_PREFIX"
    prefix = match.group(1)
    for rule in rewrites():
        if rule["destination"].startswith("/api/__public/"):
            assert rule["destination"].startswith(f"/api/{prefix}/"), rule


def test_the_catch_all_still_lets_api_through():
    """`/api/*` has to reach the function rather than the SPA.

    The negative lookahead in the catch-all is the only thing arranging that,
    and it reads as a typo to anybody tidying this file.
    """
    sources = [r["source"] for r in rewrites()]
    assert "/((?!api/).*)" in sources, sources


def test_the_backend_address_is_read_from_the_environment():
    """Set in the Vercel dashboard, so it is in neither the repo nor the page."""
    assert "process.env.BACKEND_ORIGIN" in proxy_source()


def test_no_hostname_is_committed_in_either_file():
    """**The masking promise, checked rather than described.**

    An absolute URL in the function or in a rewrite destination is the
    address back in the repository, which is the thing this arrangement was
    chosen to avoid. The schema URL in `vercel.json` is Vercel's own and is
    not an origin we route to.
    """
    for text in (proxy_source(), VERCEL.read_text()):
        urls = [
            u for u in re.findall(r"https?://[^\s\"'`)]+", text)
            if "openapi.vercel.sh" not in u
        ]
        assert not urls, f"a literal URL is committed: {urls}"


def test_the_body_is_forwarded_unparsed():
    """Parsing it turns every upload into a JSON error, and re-encoding a
    multipart form is how a byte boundary stops matching."""
    assert "bodyParser: false" in proxy_source()


def test_set_cookie_is_forwarded_as_a_list():
    """**The header the whole arrangement is for.**

    `Set-Cookie` is the one response header that legitimately repeats, and the
    ordinary iteration joins repeats with a comma — which sets no cookie at
    all. Forwarding it that way would leave sign-in broken in exactly the way
    this change exists to fix, on every browser rather than just Safari.
    """
    source = proxy_source()
    assert "getSetCookie" in source
    # And it is excluded from the loop that copies the rest, or it would be
    # written twice, the second time in the broken shape.
    assert 'name === "set-cookie"' in source


def test_the_host_header_is_not_passed_through():
    """Sending this origin's host upstream makes the backend build absolute
    links against the wrong name. `x-forwarded-host` is how it is told."""
    source = proxy_source()
    assert '"host"' in source
    assert "x-forwarded-host" in source


def test_uploads_stay_under_the_platform_limit():
    """A Vercel function refuses a request body over 4.5 MB, at the edge,
    before the backend sees it. `MAX_UPLOAD_MB` has to sit below that or a
    brand uploading a large scan gets a 413 nothing in this codebase raised.

    Asserted against the default the app actually reads, because the
    documented number and the one in the code are two different things.
    """
    assert server.max_upload_bytes() <= 4.5 * 1024 * 1024, (
        "the upload ceiling is above Vercel's 4.5 MB request body limit"
    )
