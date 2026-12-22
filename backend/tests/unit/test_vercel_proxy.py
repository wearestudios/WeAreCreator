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
import shutil
import subprocess
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"
PROXY = FRONTEND / "api" / "index.js"
VERCEL = FRONTEND / "vercel.json"

# The paths the backend renders itself. Spelled here rather than imported so a
# path quietly dropped from the other list still fails something.
SERVER_RENDERED = [
    "/c/:__path",
    "/brands/:__path",
    "/sitemap.xml",
    "/work",
    "/work/:__path",
    "/influencer-marketing/:__path",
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
    assert destination.startswith("/api?"), (
        f"{path} does not reach the function: {destination}"
    )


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


def test_the_marker_the_function_reads_is_the_marker_the_rewrites_write():
    """Two halves of one decision, in two files and two languages.

    If they drift, every forwarded path arrives at the backend as a bare
    `/api` — which looks like a backend fault and is a config one.
    """
    match = re.search(r'PATH_PARAM\s*=\s*"([^"]+)"', proxy_source())
    assert match, "the function does not declare a PATH_PARAM"
    marker = match.group(1)
    for rule in rewrites():
        if rule["destination"].startswith("/api?"):
            assert rule["destination"].startswith(f"/api?{marker}="), rule


def test_the_function_carries_no_dynamic_filename_segment():
    """**The failure that cost a preview, written down as a rule.**

    `api/[...path].js` reads as a Next.js catch-all and is not one here:
    outside Next.js, Vercel generates a route for it that matches a single
    segment, so a rewrite into a deeper `/api/...` path answers with Vercel's
    own `404 NOT_FOUND` before any code runs. Measured on the PR 69 preview.
    Every route in is an explicit rewrite now, so the filename must stay flat.
    """
    names = sorted(p.name for p in (FRONTEND / "api").iterdir())
    assert names == ["index.js"], names


def test_every_path_the_function_serves_has_a_rewrite_naming_it():
    """Nothing is left to Vercel's own routing conventions.

    The API rule is the one that matters most: it is every call the app makes,
    and it is also the one the old shape silently truncated.
    """
    sources = [r["source"] for r in rewrites()]
    assert "/api/:__path+" in sources, sources
    by_source = {r["source"]: r["destination"] for r in rewrites()}
    assert by_source["/api/:__path+"].endswith("=/api/:__path"), (
        by_source["/api/:__path+"]
    )


def test_every_capture_is_named_after_the_marker():
    """**Vercel appends a source's captures to the destination's query.**

    So with the captures named `:id`, `:slug` and `:path`, every forwarded
    request carried a parameter nobody sent — `/api/health?path=health`, read
    off `x-weare-forwarded-path` on the live site. Deleting it by name is not
    a fix on its own: `id` and `path` are ordinary parameters a real caller
    may send, and dropping those would be a second bug. Naming every capture
    after the marker means one `delete` takes both, and the only parameter it
    can swallow is one literally called `__path`.
    """
    match = re.search(r'PATH_PARAM\s*=\s*"([^"]+)"', proxy_source())
    assert match, "the function does not declare a PATH_PARAM"
    marker = match.group(1)
    for rule in rewrites():
        if not rule["destination"].startswith("/api?"):
            continue
        for name in re.findall(r":(\w+)", rule["source"]):
            assert name == marker, (
                f"{rule['source']} captures :{name}, which Vercel appends to "
                f"the forwarded query as a parameter nobody sent — name it "
                f":{marker} so one delete takes it with the marker"
            )


def _source_regex(source: str) -> "re.Pattern":
    """Vercel's rewrite source, as a regex, for the shapes this file uses.

    Built from path-to-regexp 6's rules, which is what Vercel matches with:
    `:name` is one segment, `:name*` is zero or more, `:name+` is one or more,
    and a bare group is passed through. The difference between `*` and `+` is
    the whole of the bug below, and it is invisible by eye.
    """
    if source.startswith("/((?!"):  # the catch-all, already a regex
        return re.compile(f"^{source}$")
    pattern = ""
    for part in source.strip("/").split("/"):
        if part.startswith(":") and part.endswith("*"):
            pattern += "(?:/[^/]+)*"
        elif part.startswith(":") and part.endswith("+"):
            pattern += "(?:/[^/]+)+"
        elif part.startswith(":"):
            pattern += "/[^/]+"
        else:
            pattern += "/" + re.escape(part)
    return re.compile(f"^{pattern}$")


def test_no_rewrite_destination_is_itself_rewritten():
    """**The bug this file exists for, in its second form.**

    Every destination here is `/api` with a query. The API source was
    `/api/:path*`, and `*` allows zero segments — so `/api` matched it, each
    forwarded request was rewritten again, the marker was rebuilt with an empty
    path, and the backend was asked for `/api` whatever the browser wanted. One
    generic `{"detail":"Not Found"}` for `/api/health`, `GET /api/auth/login`
    (which should be a 405) and `/c/{id}` alike: it reads as a backend fault
    and is a routing one.

    Measured against path-to-regexp 6 before this was written: `/api/:path*`
    matches `/api`, `/api/:path+` does not. The structural tests above all
    passed throughout, because the file was well-formed the whole time.
    """
    rules = rewrites()
    for rule in rules:
        landing = rule["destination"].split("?", 1)[0]
        if not landing.startswith("/api"):
            continue  # the SPA catch-all lands on a file, not on a route
        for other in rules:
            assert not _source_regex(other["source"]).match(landing), (
                f"{rule['source']} lands on {landing}, which {other['source']} "
                "matches — so it is rewritten a second time and the path is lost"
            )


def test_the_function_is_declared_rather_than_detected():
    """A committed function that is silently not built answers with Vercel's
    own 404 and says nothing about why — which is how this shipped broken the
    first time. A pattern matching nothing fails the build instead."""
    functions = json.loads(VERCEL.read_text()).get("functions", {})
    assert "api/index.js" in functions, functions


def test_the_catch_all_still_lets_api_through():
    """`/api/*` has to reach the function rather than the SPA.

    The negative lookahead in the catch-all is the only thing arranging that,
    and it reads as a typo to anybody tidying this file.

    **It excludes `api` and not `api/`, and the missing slash is load-bearing.**
    Every rewrite here lands on `/api`, and `(?!api/)` does not exclude that —
    so on a second pass the catch-all matched the destination and the React app
    was served in place of the forwarded call. The test below is the general
    form of that; this one pins the spelling, which looks like the typo.
    """
    sources = [r["source"] for r in rewrites()]
    assert "/((?!api).*)" in sources, sources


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
            # A template whose host is an interpolation is not an address:
            # `https://${value}` is how a dashboard value with no scheme of
            # its own is given one. Exempted by shape, so a literal host
            # beside it is still caught.
            and not u.startswith("https://${")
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


# --- Driven, not read ------------------------------------------------------
#
# Everything above reads the two files. That is the right instrument for a
# rewrite quietly going inert, and it is blind to the failure that actually
# shipped: the function asked the backend for the wrong URL. So the path
# builder is run, in node, against the shapes that broke it.

CASES = [
    # (request url as the function receives it, path the backend must be asked)
    ("/api?__path=/api/health", "/api/health"),
    # Deep, which the old single-segment route never delivered at all.
    ("/api?__path=/api/auth/otp/request", "/api/auth/otp/request"),
    ("/api?__path=/api/admin/brands/65f/documents/12", "/api/admin/brands/65f/documents/12"),
    # A server-rendered page, with its parameter substituted by Vercel.
    ("/api?__path=/c/65f1a2b3c4d5e6f708091a2b", "/c/65f1a2b3c4d5e6f708091a2b"),
    ("/api?__path=/sitemap.xml", "/sitemap.xml"),
    # Vercel merges the request's own query with the destination's, so the
    # marker has to come off and the rest has to survive. A filter dropped
    # here is a brief feed that ignores every filter a creator picks.
    ("/api?__path=/api/campaigns&city=bengaluru&page=2", "/api/campaigns?city=bengaluru&page=2"),
    ("/api?city=bengaluru&__path=/api/campaigns", "/api/campaigns?city=bengaluru"),
    # Vercel also appends the source's own capture, under the same name now,
    # so one delete takes both — and which of the two is the path is decided
    # by its leading slash rather than by the order Vercel wrote them in.
    ("/api?__path=/api/health&__path=health", "/api/health"),
    ("/api?__path=health&__path=/api/health", "/api/health"),
    ("/api?__path=/c/65f&__path=65f&utm=x", "/c/65f?utm=x"),
    # Nothing rewrote it: the URL is the path, and it is still forwarded.
    ("/api/health", "/api/health"),
]


def test_the_path_the_backend_is_asked_for(tmp_path):
    """Run `targetPath` rather than reading it.

    The first version read `req.query.path`, which Vercel does not populate
    outside Next.js — so `/api/health` forwarded as `/api/` and came back as
    the backend's generic `Not Found`. Every assertion in this file passed
    while that was true, because the shape was right and the value was wrong.
    """
    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")

    # Imported as ESM: the file is `.js` with no `type: module` beside it, so
    # node reads it as CommonJS unless the extension says otherwise.
    module = tmp_path / "proxy.mjs"
    module.write_text(proxy_source())
    script = tmp_path / "run.mjs"
    script.write_text(
        "import { targetPath } from './proxy.mjs';\n"
        f"const cases = {json.dumps([c[0] for c in CASES])};\n"
        "console.log(JSON.stringify(cases.map((url) => targetPath({ url }))));\n"
    )

    out = subprocess.run(
        [node, str(script)], capture_output=True, text=True, cwd=tmp_path, timeout=60
    )
    assert out.returncode == 0, out.stderr
    got = json.loads(out.stdout.strip().splitlines()[-1])

    for (url, expected), actual in zip(CASES, got):
        assert actual == expected, f"{url} -> {actual}, expected {expected}"


ORIGINS = [
    # (what the dashboard field holds, what the backend is asked)
    ("https://backend.example.app", "https://backend.example.app"),
    # The two spellings a person actually types. Both were appended to a path
    # that already carried it, so the backend was asked for `/api/api/health`
    # and answered with its own generic 404 — the forwarder looked broken and
    # the value looked right.
    ("https://backend.example.app/", "https://backend.example.app"),
    ("https://backend.example.app/api", "https://backend.example.app"),
    ("https://backend.example.app/api/", "https://backend.example.app"),
    # Pasted with its quotes, and with the spaces a paste brings along.
    ('  "https://backend.example.app/api"  ', "https://backend.example.app"),
    # No scheme is the only other shape a host field attracts, and https is
    # the only scheme this can be.
    ("backend.example.app", "https://backend.example.app"),
    # A port is part of the origin and must survive.
    ("https://backend.example.app:8001/api", "https://backend.example.app:8001"),
    # Unusable: empty, so the function's own refusal says the variable is not
    # set rather than forwarding somewhere unintended.
    ("", ""),
    ("not a url at all", ""),
]


def test_only_the_scheme_and_host_of_the_variable_are_used(tmp_path):
    """**A path on the end of `BACKEND_ORIGIN` is the quiet failure.**

    `https://host/api` is what somebody writes reasoning that the API lives
    under `/api`, and it is appended to a path that already carries it: the
    backend is asked for `/api/api/health`, which it answers with the same
    generic 404 it answers any unknown path with. Nothing distinguishes that
    from the wrong host, from a backend that is down, or from a routing fault
    — two deploys were spent on exactly that confusion. Measured against the
    real backend: `/api/health` is 200 and `/api/api/health` is the 404.

    Driven rather than read, because every structural assertion in this file
    passed while the value was wrong.
    """
    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")

    module = tmp_path / "proxy.mjs"
    module.write_text(proxy_source())
    script = tmp_path / "origins.mjs"
    script.write_text(
        "import { backendOrigin } from './proxy.mjs';\n"
        f"const cases = {json.dumps([c[0] for c in ORIGINS])};\n"
        "console.log(JSON.stringify(cases.map(backendOrigin)));\n"
    )

    out = subprocess.run(
        [node, str(script)], capture_output=True, text=True, cwd=tmp_path, timeout=60
    )
    assert out.returncode == 0, out.stderr
    got = json.loads(out.stdout.strip().splitlines()[-1])

    for (raw, expected), actual in zip(ORIGINS, got):
        assert actual == expected, f"{raw!r} -> {actual!r}, expected {expected!r}"


def test_the_path_is_not_read_off_vercels_own_route_parameters():
    """`req.query.path` is the thing that was not there.

    Field reports disagree about whether the key is `path` or `...path`, which
    is reason enough for this function never to ask for either.
    """
    # Whole comment lines come out first: the reasoning above necessarily
    # names the thing it stopped using, the cut `copy_of` already makes.
    code = "\n".join(
        line for line in proxy_source().splitlines()
        if not line.lstrip().startswith("//")
    )
    assert "req.query" not in code, (
        "the forwarder is reading Vercel's route parameters again"
    )


def test_the_path_asked_for_is_reported_on_every_response():
    """A forwarder that reaches the right host and asks the wrong path is
    answered by the real backend, with the real backend's own 404, and nothing
    says which path it asked for. Two deploys were spent guessing at that.

    Set before the BACKEND_ORIGIN check, so a preview without the address still
    reports the path — otherwise the only place to look is production.
    """
    code = proxy_source()
    assert 'x-weare-forwarded-path' in code, "no header names the forwarded path"
    header_at = code.index("res.setHeader(PATH_HEADER")
    origin_at = code.index("if (!ORIGIN)")
    assert header_at < origin_at, "the header is set after the refusal, so a preview cannot report the path"
    assert "BACKEND_ORIGIN" not in code[header_at:header_at + 200], "the header must carry the path, never the address"


def test_the_modifier_belongs_to_the_source_and_not_to_the_destination():
    """**A `+` in the destination is a literal `+`, and that is a space.**

    The source says how much to match (`:path+`, one segment or more); the
    destination says which capture to substitute, by name. Spelling the
    modifier in the destination too — `__path=/api/:path+` — substituted the
    capture and then left the `+` standing in a query value, where form
    decoding reads it as a space: the backend was asked for `/api/health `,
    with a trailing space, which is a route it has never had. Measured on the
    live site from `x-weare-forwarded-path`, which is the only reason it was
    visible at all.
    """
    for rule in rewrites():
        destination = rule["destination"]
        if "?" not in destination:
            continue
        query = destination.split("?", 1)[1]
        assert "+" not in query, (
            f"{rule['source']} puts a literal + in its destination query "
            f"({destination}) — it decodes to a space in the path"
        )
