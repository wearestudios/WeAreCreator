"""The public site's photographs, and what they have to keep true.

`PHOTOS` in `content/photoSlots.js` names five of them and `PhotoCard` draws
every one.

What is pinned, and why each is mechanical rather than remembered:

  - **Every wired file exists, at both widths, and the descriptors are true.**
    `srcSet` says `2400w`; the browser believes it, so a file that is really
    1850px wide is a phone sent the wrong picture. The widths are read out of
    the WebP header, not the filename.
  - **The byte budgets hold** — 140 KB for the small export, 350 KB for the
    large one — over every file in `public/img/photos/`, so a re-export that
    forgot the budget fails here rather than on somebody's mobile data.
  - **Nothing rides along.** No EXIF, XMP or ICC chunk: a generated image's
    provenance block and a phone's GPS tag go the same way.
  - **The export is the ratio the script says**, so `focal` only ever trims
    the edges it was set to trim.
  - **The alt text is one plain sentence that names nobody** — no capital
    after the first word, and none of the names this repo knows are real.
  - **The originals are never committed**: no `_incoming/`, and nothing in
    the folder that the manifest does not serve.
  - **The script's crop never covers the corner mark** and is exactly the
    ratio, for every slot, on originals of every shape.
"""

import json
import re
import struct
import subprocess
from pathlib import Path

import pytest

from test_site_claims import REAL_CLIENTS

ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "frontend"
SRC = FRONTEND / "src"
PUBLIC = FRONTEND / "public"
PHOTOS = PUBLIC / "img" / "photos"
MANIFEST = SRC / "content" / "photoSlots.js"
SCRIPT = FRONTEND / "scripts" / "prepare-photos.mjs"

# What each was cut to: two wide cards, two tall asides, and the 404.
RATIOS = {
    "brands-full-room": (2, 1),
    "creators-on-shoot": (2, 1),
    "auth-login": (3, 4),
    "auth-signup": (3, 4),
    "not-found": (4, 3),
}

BUDGET = {"small": 140 * 1024, "large": 350 * 1024}
# The two widths each orientation is exported at, small then large.
WIDTHS = {"landscape": (1200, 2400), "portrait": (900, 1800)}


def _node(script: str) -> str:
    out = subprocess.run(
        ["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=60
    )
    assert out.returncode == 0, out.stderr
    return out.stdout.strip()


def _manifest():
    """`PHOTOS`, evaluated as the page gets it."""
    return json.loads(_node(MANIFEST.read_text() + "\nconsole.log(JSON.stringify(PHOTOS));"))


def _wired():
    """Every photograph the site serves: (name, entry)."""
    return list(_manifest().items())


def _webp(path: Path):
    """(width, height, chunk names) read from a WebP's RIFF header."""
    data = path.read_bytes()
    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", path
    chunks = []
    off = 12
    size = None
    while off + 8 <= len(data):
        tag = data[off : off + 4].decode("latin-1")
        n = struct.unpack("<I", data[off + 4 : off + 8])[0]
        body = data[off + 8 : off + 8 + n]
        chunks.append(tag)
        if tag == "VP8 " and size is None:
            w, h = struct.unpack("<HH", body[6:10])
            size = (w & 0x3FFF, h & 0x3FFF)
        elif tag == "VP8L" and size is None:
            bits = struct.unpack("<I", body[1:5])[0]
            size = ((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1)
        elif tag == "VP8X":
            w = int.from_bytes(body[4:7], "little") + 1
            h = int.from_bytes(body[7:10], "little") + 1
            size = (w, h)
        off += 8 + n + (n & 1)
    assert size, path
    return size[0], size[1], chunks


def _candidates(src_set: str):
    """`srcSet` as [(path, width)]."""
    out = []
    for part in src_set.split(","):
        url, desc = part.strip().split()
        assert desc.endswith("w"), part
        out.append((url, int(desc[:-1])))
    return out


def test_the_five_photographs():
    assert set(_manifest()) == set(RATIOS)


@pytest.mark.parametrize("sid,slot", _wired(), ids=lambda v: v if isinstance(v, str) else "")
def test_every_wired_photograph_exists_at_both_widths(sid, slot):
    cands = _candidates(slot["srcSet"])
    assert len(cands) == 2, sid
    (small_url, small_w), (large_url, large_w) = sorted(cands, key=lambda c: c[1])
    assert (small_w, large_w) in WIDTHS.values(), sid
    # `src` is the large file: the one a browser with no srcset support gets.
    assert slot["src"] == large_url, sid
    for url, w in cands:
        assert url.startswith("/img/photos/") and url.endswith(f"-{w}.webp"), url
        assert url == f"/img/photos/{sid}-{w}.webp", url
        path = PUBLIC / url.lstrip("/")
        assert path.is_file(), url
        actual_w, _, _ = _webp(path)
        # The descriptor is what the browser chooses on; it has to be true.
        assert actual_w == w, (url, actual_w)
    assert re.fullmatch(r"\d+% \d+%", slot["focal"]), sid


@pytest.mark.parametrize("sid,slot", _wired(), ids=lambda v: v if isinstance(v, str) else "")
def test_the_export_is_the_photograph_s_ratio(sid, slot):
    for url, _ in _candidates(slot["srcSet"]):
        w, h, _ = _webp(PUBLIC / url.lstrip("/"))
        want = RATIOS[sid]
        assert w * want[1] == h * want[0], (url, w, h)


def test_every_file_is_inside_its_budget():
    files = sorted(PHOTOS.glob("*.webp"))
    assert files, "no photographs exported"
    for path in files:
        m = re.fullmatch(r"([a-z-]+)-(\d+)\.webp", path.name)
        assert m, path.name
        width = int(m.group(2))
        kind = "small" if width in (WIDTHS["landscape"][0], WIDTHS["portrait"][0]) else "large"
        assert width in WIDTHS["landscape"] + WIDTHS["portrait"], path.name
        size = path.stat().st_size
        assert size <= BUDGET[kind], f"{path.name} is {size / 1024:.1f} KB, over {BUDGET[kind] // 1024} KB"


def test_no_metadata_rides_along():
    """sharp writes none unless asked; this is what holds the asking out."""
    for path in sorted(PHOTOS.glob("*.webp")):
        _, _, chunks = _webp(path)
        assert not {"EXIF", "XMP ", "ICCP"} & set(chunks), (path.name, chunks)
    assert ".withMetadata(" not in SCRIPT.read_text()


def test_only_what_is_served_is_committed():
    """No originals, and no export the manifest does not point at — an orphan
    is a picture nobody can see that every clone downloads."""
    assert not (PHOTOS / "_incoming").exists()
    served = set()
    for _, slot in _wired():
        served |= {url.split("/")[-1] for url, _ in _candidates(slot["srcSet"])}
    present = {p.name for p in PHOTOS.iterdir()}
    assert present == served, present ^ served
    gitignore = (ROOT / ".gitignore").read_text()
    assert "frontend/public/img/photos/_incoming/" in gitignore


def _real_names():
    """Every name this repo knows belongs to a real business or person."""
    names = set(REAL_CLIENTS)
    nav = (SRC / "lib" / "siteNav.js").read_text()
    names |= set(re.findall(r'name: "([^"]+)"', nav[nav.index("export const CONTACT_PEOPLE") :]))
    seed = (ROOT / "backend" / "seed_demo.py").read_text()
    names |= set(re.findall(r'"business": "([^"]+)"', seed))
    names |= {"Toit", "Thirdwave", "Third Wave", "Starbucks", "Zomato", "Swiggy", "Blue Tokai",
              "Chai Point", "WeAre", "Gemini"}
    return {n for n in names if n}


@pytest.mark.parametrize("sid,slot", _wired(), ids=lambda v: v if isinstance(v, str) else "")
def test_the_alt_is_one_plain_sentence_naming_nobody(sid, slot):
    alt = slot["alt"]
    assert len(alt) > 30, sid
    # One sentence: a capital, one full stop at the end and none before it.
    assert alt[0].isupper() and alt.endswith(".") and alt.count(".") == 1, alt
    assert not re.search(r"[!?;]", alt), alt
    # No proper noun: nothing capitalised after the first word.
    assert not re.search(r"\s[A-Z]", alt), alt
    for name in _real_names():
        assert name.lower() not in alt.lower(), (sid, name)
    # And it describes the photograph rather than restating the copy.
    assert "brief" not in alt.lower() and "weare" not in alt.lower()


def test_no_photograph_is_fetched_from_anybody_else():
    """The rule `test_marketing_pages` sweeps for stock hosts, stated for the
    manifest directly: every source is a path on our own origin."""
    for sid, slot in _wired():
        for url, _ in _candidates(slot["srcSet"]):
            assert url.startswith("/") and "//" not in url, (sid, url)


# --- The callers say how wide they draw it -----------------------------------


def _read(*parts):
    return (SRC.joinpath(*parts)).read_text()


def test_each_caller_names_its_drawn_width():
    """`sizes` is how a phone gets the small file, and only the caller knows
    the frame it draws. `PhotoHero` has the one default, for the laptop card
    beside two doors."""
    parts = _read("components", "marketing", "PublicParts.jsx")
    assert 'sizes = "(min-width: 1024px) 66vw, 100vw"' in parts
    callers = 0
    for path in [*(SRC / "pages").glob("*.jsx"), *(SRC / "components").rglob("*.jsx")]:
        for tag in re.findall(r"<PhotoCard\b(.*?)>\n", path.read_text(), re.S):
            callers += 1
            assert re.search(r"\bsizes=", tag), path.name
    assert callers >= 4


def test_the_sign_in_photograph_is_not_fetched_on_a_phone():
    """The frame is `hidden` below `md`, and an eager image inside
    `display: none` is still downloaded, so it is eager only where it shows."""
    src = _read("components", "auth", "AuthFrame.jsx")
    assert "const wide = useWide();" in src and "eager={wide}" in src
    assert re.search(r'className="hidden [^"]*md:flex', src)


def test_one_component_draws_every_photograph():
    """`PhotoCard` is the only `<img>` over the manifest, so the ratio, the
    crop and the loading rule are one decision."""
    card = _read("components", "marketing", "PublicParts.jsx")
    for piece in ("src={src}", "srcSet={srcSet}", "sizes={sizes}", "alt={alt}",
                  'loading={eager ? "eager" : "lazy"}', "objectPosition: focal"):
        assert piece in card, piece
    readers = [
        str(p.relative_to(SRC)) for p in SRC.rglob("*.jsx")
        if "content/photoSlots" in p.read_text()
    ]
    assert readers == ["components/marketing/PublicParts.jsx"]


def test_words_on_a_photograph_have_a_shade_under_them():
    """White on a photograph is only as readable as what is behind it.
    `PhotoCard` shades its foot unless told not to, and the one that says no
    draws the heavier shade itself."""
    parts = _read("components", "marketing", "PublicParts.jsx")
    assert "shade = true" in parts and "site-shade" in parts
    for path in [*(SRC / "pages").glob("*.jsx"), *(SRC / "components").rglob("*.jsx")]:
        text = path.read_text()
        # A self-closing card carries no words, so it needs no shade.
        for tag, end in re.findall(r"<PhotoCard\b(.*?)(/?>)\n", text, re.S):
            if "shade={false}" in tag and end == ">":
                assert "shoot-shade" in text, path.name


# --- The script ---------------------------------------------------------------


def _crop(width, height, ratio, anchor):
    text = SCRIPT.read_text().replace('import sharp from "sharp";', "const sharp = null;")
    script = text + f"\nconsole.log(JSON.stringify(cropWindow({width}, {height}, {list(ratio)}, {list(anchor)})));"
    return json.loads(_node(script))


@pytest.mark.parametrize("ratio", [(2, 1), (3, 2), (4, 3), (3, 4)])
@pytest.mark.parametrize("size", [(2000, 989), (2000, 1493), (1493, 2000), (4032, 3024), (3024, 4032), (1600, 1600)])
@pytest.mark.parametrize("anchor", [(0.5, 0.5), (1.0, 1.0), (0.0, 0.0)])
def test_the_crop_is_exact_and_never_covers_the_mark(ratio, size, anchor):
    w, h = size
    c = _crop(w, h, ratio, anchor)
    # Exactly the ratio, so the export is too.
    assert c["width"] * ratio[1] == c["height"] * ratio[0], c
    # Inside the original.
    assert c["left"] >= 0 and c["top"] >= 0
    assert c["left"] + c["width"] <= w and c["top"] + c["height"] <= h
    # Clear of the bottom-right mark box on at least one axis.
    b = c["mark"]
    assert b == max(150, round(0.12 * min(w, h)))
    assert c["left"] + c["width"] <= w - b or c["top"] + c["height"] <= h - b, c
    # And not needlessly small: at least 80% of the original's extent on the
    # axis the ratio binds.
    assert c["width"] >= 0.8 * min(w, h * ratio[0] / ratio[1]) - ratio[0], c


def test_the_script_exports_the_widths_and_budgets_this_file_checks():
    text = SCRIPT.read_text()
    assert "export const BUDGET = { small: 140 * 1024, large: 350 * 1024 };" in text
    assert "const LANDSCAPE = { small: 1200, large: 2400 };" in text
    assert "const PORTRAIT = { small: 900, large: 1800 };" in text
    assert "const START_QUALITY = 78;" in text
    # Every slot the site has is one the script knows how to cut.
    slots = set(re.findall(r'^    "([a-z-]+)": \{ ratio:', text, flags=re.M))
    assert slots == set(_manifest())
    # And it runs from frontend/ as an npm script, with sharp pinned.
    pkg = json.loads((FRONTEND / "package.json").read_text())
    assert pkg["scripts"]["photos"] == "node scripts/prepare-photos.mjs"
    assert re.fullmatch(r"\d+\.\d+\.\d+", pkg["devDependencies"]["sharp"])
