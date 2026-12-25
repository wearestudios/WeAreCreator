"""A call that sends nothing to a route that needs a body.

"Take on" on the shared application page posted to `/accept` with no body.
The route's payload is all optional, but FastAPI still refuses a request that
carries none, so the button answered "Field required" for the brand and for an
admin alike. Every caller test passed, because the caller was there.

So this reads each `api.post`, `put` and `patch` whose only argument is a path,
or whose body is an empty object, and asks the route table whether that is
enough.
"""
import re
from pathlib import Path

import server

SRC = Path(__file__).resolve().parents[3] / "frontend" / "src"
_CALL = re.compile(
    r"""\bapi\s*\.(post|put|patch)\(\s*([`"'])([^`"']*)\2\s*(,\s*\{\s*\}\s*)?,?\s*\)""")


def _routes():
    for route in server.app.routes:
        body = getattr(route, "body_field", None)
        if body is None or not body.field_info.is_required():
            continue
        pattern = re.sub(r"\{[^}]+\}", "[^/]+", route.path.removeprefix("/api"))
        # A lone model is the body itself, so its own required fields decide
        # whether `{}` is enough.
        fields = getattr(body.field_info.annotation, "model_fields", {})
        needs = [n for n, f in fields.items() if f.is_required()]
        for method in route.methods:
            yield method.lower(), re.compile(f"^{pattern}$"), route.path, needs


def _problems(name, text, routes):
    for call in _CALL.finditer(text):
        method, _, raw, empty = call.groups()
        path = re.sub(r"\$\{[^}]*\}", "x", raw).split("?")[0]
        for verb, pattern, route, needs in routes:
            if verb == method and pattern.match(path) and (not empty or needs):
                line = text[: call.start()].count("\n") + 1
                yield f"{name}:{line} sends no body to {method.upper()} {route}"


def test_no_call_leaves_out_a_body_the_route_needs():
    routes = list(_routes())
    assert len(routes) > 100
    found = [
        problem
        for path in sorted(SRC.rglob("*.js*"))
        if "__tests__" not in path.parts
        for problem in _problems(path.name, path.read_text(), routes)
    ]
    assert not found, "\n".join(found)


def test_the_sweep_sees_the_call_that_was_broken():
    routes = list(_routes())
    bare = "api.post(`/brand/collaborations/${id}/accept`)"
    assert list(_problems("x", bare, routes))
    assert not list(_problems("x", bare[:-1] + ", {})", routes))
