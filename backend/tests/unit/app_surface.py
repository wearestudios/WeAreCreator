"""Which frontend files a route renders, walked from the router.

Not a test module: `test_app_type.py` imports it.

There is one look now, public pages included, so every route is swept by the
same rules. The answer is read off `App.js` rather than guessed from folder
names:

* every component a route mounts is resolved through App.js's imports: the
  `load(() => import(...))` pages, the `adminRoute("...")` sections and the
  static imports;
* everything those components import, transitively, is swept with them;
* App.js's own static imports are the shell around every route.

`APP_ONLY` is what the routes reach and the shell does not, `SHARED` is both.
"""
from __future__ import annotations

import re
from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[3] / "frontend"
SRC = FRONTEND / "src"

def code_of(text: str) -> str:
    """Source with block comments, JSX comments and whole `//` lines removed."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(l for l in text.splitlines() if not l.strip().startswith("//"))


def _resolve(base: Path):
    for cand in (base, base.with_suffix(".jsx"), base.with_suffix(".js"),
                 base / "index.js", base / "index.jsx"):
        if cand.is_file():
            return cand
    return None


def imports(path: Path):
    """Files under `src/` this one imports, statically or lazily."""
    text = re.sub(r"/\*.*?\*/", "", path.read_text(), flags=re.S)
    text = "\n".join(l for l in text.splitlines() if not l.strip().startswith("//"))
    for spec in re.findall(r"""(?:from|import\()\s*["']([^"']+)["']""", text):
        if spec.startswith("@/"):
            base = SRC / spec[2:]
        elif spec.startswith("."):
            base = (path.parent / spec).resolve()
        else:
            continue
        found = _resolve(base)
        if found:
            yield found


def _walk(files):
    seen, queue = set(), list(files)
    while queue:
        f = queue.pop()
        if f in seen:
            continue
        seen.add(f)
        queue.extend(imports(f))
    return seen


def _route_components():
    app = (SRC / "App.js").read_text()
    names: dict[str, str] = {}
    for name, spec in re.findall(
        r"const (\w+) = load\(\(\)\s*=>\s*import\(\s*(?:/\*[^*]*\*/\s*)?\"(@/[^\"]+)\"", app, flags=re.S
    ):
        names[name] = spec
    admin_spec = re.search(r"const adminRoute = .*?import\(\s*(?:/\*[^*]*\*/\s*)?\"(@/[^\"]+)\"", app, flags=re.S)
    if admin_spec:
        for name in re.findall(r"const (\w+) = adminRoute\(", app):
            names[name] = admin_spec.group(1)
    for group, spec in re.findall(r'import \{([^}]+)\} from "(@/[^"]+)"', app):
        for n in re.split(r"[,\s]+", group):
            if n:
                names.setdefault(n.split(" as ")[-1], spec)
    for name, spec in re.findall(r'import (\w+) from "(@/[^"]+)"', app):
        names.setdefault(name, spec)

    body = app[app.index("<Routes>"):]
    routed = set()
    for block in re.split(r"\n {24}<Route\b", body)[1:]:
        comps = set(re.findall(r"<([A-Z]\w+)", block)) - {"Route", "ProtectedRoute", "Navigate", "Suspense"}
        routed.update(comps)

    def files(comps):
        out = set()
        for c in comps:
            spec = names.get(c)
            if spec and (f := _resolve(SRC / spec[2:])):
                out.add(f)
        return out

    shell = set()
    for spec in re.findall(r'^import [^;]*? from "(@/[^"]+)";', app, flags=re.M):
        if f := _resolve(SRC / spec[2:]):
            shell.add(f)
    return files(routed), shell


_APP_ROOTS, _SHELL_ROOTS = _route_components()
_APP = _walk(_APP_ROOTS)
_SHELL = _walk(_SHELL_ROOTS)

APP_ONLY = sorted(f for f in _APP - _SHELL if "__tests__" not in f.parts and ".test." not in f.name)
SHARED = sorted(f for f in _APP & _SHELL if "__tests__" not in f.parts and ".test." not in f.name)
