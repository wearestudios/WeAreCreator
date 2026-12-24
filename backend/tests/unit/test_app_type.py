"""The type: Geist for every word, Bricolage Grotesque for titles and figures.

WeAre picked the pair on 24 December 2026. It dressed the signed-in app first
and every page since the public site joined it, so there is one look and
nothing decides which pages wear it: `data-surface="app"` is written on
`<html>` in the document itself.

What is held here:

* **Every family token is one of the two**, and no rule or component names a
  family outside the tokens.
* **The rules a file can break** (`font-serif`, tracked uppercase labels,
  mono, sub-12px and sub-400 type) are swept over every file a route renders,
  walked from the router (`app_surface.py`).
* **One title per screen**: `.app-title`, at 28px or more, lives on a page's
  own heading, and the files allowed to carry it are named below with a reason
  each. The public pages have their own larger steps, `.site-h1` to
  `.site-h3`, in the same face.

The computed half, walking every element of a rendered screen, is measured in
a browser; jsdom computes no stylesheet.
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

from app_surface import APP_ONLY, SHARED, SRC, code_of

FRONTEND = SRC.parent
CSS = (SRC / "index.css").read_text()
INDEX_HTML = (FRONTEND / "public" / "index.html").read_text()
FONTS = FRONTEND / "public" / "fonts"


#: The type half of the scope. The colours are `html[data-surface="app"]`, a
#: separate block, because they have to outrank the theme attribute.
APP_SCOPE = '\n    [data-surface="app"]'


def _block(selector: str) -> str:
    """The body of the first rule whose selector list is exactly `selector`."""
    m = re.search(re.escape(selector) + r"\s*\{([^}]*)\}", CSS)
    assert m, f"no rule for {selector}"
    return m.group(1)


def _faces():
    out = {}
    for body in re.findall(r"@font-face\s*\{(.*?)\}", CSS, flags=re.S):
        fam = re.search(r'font-family:\s*"([^"]+)"', body).group(1)
        out[fam] = body
    return out


def _px(value: str) -> float:
    value = value.strip()
    if value.endswith("px"):
        return float(value[:-2])
    if value.endswith("rem"):
        return float(value[:-3]) * 16
    raise AssertionError(f"unreadable size {value}")


# ---------------------------------------------------------------------------
# The font
# ---------------------------------------------------------------------------


#: family -> (file stem, axes in the file, the CSS weight range, fallback stem)
APP_FACES = {
    "Geist": ("geist", {"wght": (400, 800)}, "400 800", "Geist Fallback"),
    "Bricolage Grotesque": (
        "bricolage-grotesque", {"opsz": (12, 96), "wght": (500, 800)}, "500 800", "Bricolage Fallback",
    ),
}


@pytest.mark.parametrize("family", APP_FACES)
class TestTheTwoFaces:
    def test_it_is_self_hosted_with_its_own_rupee(self, family):
        """The latin subset stops short of U+20B9, so the rupee sign is a small
        file of its own. Without it every fee is drawn in a fallback face."""
        stem, _, weights, _ = APP_FACES[family]
        bodies = [b for b in re.findall(r"@font-face\s*\{(.*?)\}", CSS, flags=re.S)
                  if f'font-family: "{family}"' in b]
        assert len(bodies) == 2, family
        for name, unicode_range in ((f"{stem}-latin", "U+0000-00FF,"), (f"{stem}-rupee", "U+20B9;")):
            face = next(b for b in bodies if f"{name}.woff2" in b)
            assert f'url("/fonts/{name}.woff2") format("woff2")' in face
            assert f"font-weight: {weights};" in face
            assert "font-display: swap;" in face
            assert f"unicode-range: {unicode_range}" in face
            assert (FONTS / f"{name}.woff2").is_file()
        assert "fonts.googleapis.com" not in CSS and "fonts.gstatic.com" not in INDEX_HTML

    def test_the_files_carry_exactly_those_axes_and_the_rupee(self, family):
        ttlib = pytest.importorskip("fontTools.ttLib")
        stem, axes, _, _ = APP_FACES[family]
        for part in ("latin", "rupee"):
            font = ttlib.TTFont(FONTS / f"{stem}-{part}.woff2")
            found = {a.axisTag: (a.minValue, a.maxValue) for a in font["fvar"].axes}
            assert found == axes, (part, found)
        assert 0x20B9 in ttlib.TTFont(FONTS / f"{stem}-rupee.woff2").getBestCmap()

    def test_it_has_metric_matched_fallbacks_for_desktop_and_android(self, family):
        faces, base = _faces(), APP_FACES[family][3]
        for name, local in ((base, 'local("Arial")'), (f"{base} Android", 'local("Roboto")')):
            face = faces[name]
            assert local in face and "url(" not in face, name
            for d in ("size-adjust", "ascent-override", "descent-override", "line-gap-override"):
                assert re.search(rf"{d}:\s*[\d.]+%;", face), (name, d)
        assert "Liberation Sans" in faces[base]

    def test_the_build_script_and_readme_carry_it(self, family):
        stem, _, weights, base = APP_FACES[family]
        lo, hi = weights.split()
        script = (FRONTEND.parent / "scripts" / "build-fonts.py").read_text()
        for part in ("latin", "rupee"):
            assert f'"{stem}-{part}.woff2", ({lo}, {hi})' in script
        assert f'"{base}"' in script and f'"{base} Android"' in script
        readme = (FONTS / "README.md").read_text()
        assert f"{stem}-latin.woff2" in readme and f"wght {lo}–{hi}" in readme


class TestTheStacks:
    def test_each_stack_names_its_fallbacks(self):
        stack = re.search(r"--font-sans:\s*([^;]+);", CSS).group(1)
        assert stack.startswith('"Geist", "Geist Fallback", "Geist Fallback Android"')
        title = re.search(r"--font-title:\s*([^;]+);", CSS).group(1)
        assert title.startswith('"Bricolage Grotesque", "Bricolage Fallback", "Bricolage Fallback Android"')

    def test_both_faces_are_preloaded_on_every_page_and_nothing_else_is(self):
        preloads = re.findall(r'<link\s+rel="preload"[^>]*href="([^"]+)"[^>]*>', INDEX_HTML)
        assert sorted(p.rsplit("/", 1)[1] for p in preloads) == [
            "bricolage-grotesque-latin.woff2", "geist-latin.woff2"]


# ---------------------------------------------------------------------------
# The scope
# ---------------------------------------------------------------------------


class TestTheScope:
    def test_it_is_on_the_document_and_nothing_can_take_it_off(self):
        """Written in the markup, so no script has to run for a page to be the
        right one, and no route can miss it."""
        assert re.search(r'<html[^>]*data-surface="app"', INDEX_HTML)
        for p in SRC.rglob("*.js*"):
            if "__tests__" in p.parts:
                continue
            assert not re.search(r'(?:set|remove)Attribute\("data-surface"', p.read_text()), p

    def test_the_serif_token_is_the_sans(self):
        """`font-serif` is still in the odd shared primitive. It must not be a
        way back to a second text face."""
        assert "--font-serif: var(--font-sans);" in CSS
        for gone in ("--font-display", "--font-label", "--font-app", "--mkt-"):
            assert gone not in CSS, gone

    def test_nothing_names_a_family_outside_the_tokens(self):
        """The guarantee above holds only while no rule reaches past the
        tokens to a family by name."""
        no_faces = re.sub(r"@font-face\s*\{.*?\}", "", CSS, flags=re.S)
        for decl in re.findall(r"font-family:\s*([^;]+);", no_faces):
            assert decl.strip().startswith("var(--font-"), decl
        for p in list(APP_ONLY) + list(SHARED):
            code = code_of(p.read_text())
            assert not re.search(r"Fraunces|Inter Tight|JetBrains|fontFamily", code), p.relative_to(SRC)

    def test_the_sizes_inside_it(self):
        """Body 15px, meta 13–13.5px, labels 12.5px — and nothing below 12px,
        compact density included."""
        body = _block(APP_SCOPE)
        sizes = dict(re.findall(r"(--text-[\w-]+):\s*([^;]+);", body))
        assert _px(sizes["--text-body"]) == 15
        assert 13 <= _px(sizes["--text-meta"]) <= 13.5
        assert _px(sizes["--text-eyebrow"]) >= 12
        assert "--tracking-eyebrow: 0em;" in body
        label = re.search(r"--text-label:\s*([^;]+);", CSS).group(1)
        assert _px(label) >= 12
        compact = _block('[data-density="compact"]')
        for v in re.findall(r"--text-[\w-]+:\s*([^;]+);", compact):
            assert _px(v) >= 12, v
        tw = (FRONTEND / "tailwind.config.js").read_text()
        assert 'label: ["var(--text-label)", { lineHeight: "1.4", fontWeight: "600" }]' in tw

    def test_a_heading_inside_it_is_geist_semibold_and_yields_to_a_class(self):
        body = _block('[data-surface="app"] :where(h1, h2, h3, h4, h5)')
        assert "font-weight: 600;" in body
        assert ":where(" in '[data-surface="app"] :where(h1, h2, h3, h4, h5)'

    def test_a_shared_eyebrow_reads_as_a_label_inside_it(self):
        body = _block('[data-surface="app"] .text-eyebrow')
        assert "text-transform: none;" in body and "font-weight: 600;" in body


# ---------------------------------------------------------------------------
# The rules a file can break
# ---------------------------------------------------------------------------


def _offenders(files, pattern, allow=lambda line: False):
    out = []
    for p in files:
        for i, line in enumerate(code_of(p.read_text()).splitlines(), 1):
            if re.search(pattern, line) and not allow(line):
                out.append(f"{p.relative_to(SRC)}:{i}: {line.strip()[:100]}")
    return out


class TestTheAppsOwnFiles:
    def test_the_walk_found_the_app(self):
        names = {p.relative_to(SRC).as_posix() for p in APP_ONLY}
        for must in ("pages/Dashboard.jsx", "pages/BrandDashboardView.jsx", "pages/AdminConsole.jsx",
                     "components/admin/console/CardList.jsx", "pages/ManagerHome.jsx",
                     "pages/CreatorHome.jsx"):
            assert must in names, must
        assert len(APP_ONLY) >= 120

    def test_no_font_serif_by_class(self):
        """`font-serif` points at Geist inside the scope anyway; in a file
        that only renders there it is a word that says the opposite of what
        happens. The way to the display face is `.app-title` and
        `.app-figure`."""
        assert not _offenders(APP_ONLY, r"\bfont-serif\b")

    def test_labels_are_sentence_case_and_untracked(self):
        """No tracked uppercase label, no eyebrow. The three inputs that
        upper-case what somebody types (IFSC, PAN) are not labels, and
        `first-letter:uppercase` is sentence case rather than capitals."""
        assert not _offenders(APP_ONLY, r"\btext-eyebrow\b|\btracking-(?:eyebrow|wide|wider|widest|\[0?\.\d+em\])",
                              allow=lambda l: "generated ?" in l or "select-all" in l
                              # A six-digit code is typed into spaced boxes, and a badge is a number.
                              or l.strip().startswith(('className="tracking-[0.35em]"', 'className="absolute right-0.5')))
        assert not _offenders(APP_ONLY, r"(?<!first-letter:)\buppercase\b", allow=lambda l: 'inputClass + " uppercase"' in l)

    def test_no_monospace_except_a_credential_shown_once(self):
        """The one-time password on the team screen is read aloud down a
        phone, character by character; that is what a monospace face is for.
        Nothing else in the app is."""
        offenders = _offenders(APP_ONLY, r"\bfont-mono\b|\bmkt-label\b|var\(--font-label\)")
        assert all(o.startswith("components/admin/AdminTeam.jsx") for o in offenders), offenders

    def test_nothing_below_12px(self):
        small = r"\btext-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|\btext-\[0\.(?:[0-6]\d*|7[0-4]\d*)rem\]"
        assert not _offenders(list(APP_ONLY) + list(SHARED), small)

    def test_nothing_lighter_than_400_and_nothing_unloaded(self):
        assert not _offenders(list(APP_ONLY) + list(SHARED),
                              r"\bfont-(?:thin|extralight|light|black)\b|\bfont-\[[1-3]00\]")

    def test_figures_are_tabular_and_heavy(self):
        """Every figure is tabular already (set once on the document); a stat
        is Bricolage Grotesque 700 at -0.035em through `.app-figure`."""
        m = re.search(r"\.app-figure\s*\{([^}]*)\}", CSS)
        assert m, "no .app-figure"
        for d in ("font-family: var(--font-title);", "font-weight: 700;", "letter-spacing: -0.035em;", "font-variant-numeric: tabular-nums;"):
            assert d in m.group(1), d
        html = re.search(r"html\s*\{\s*font-variant-numeric:\s*tabular-nums;", CSS)
        assert html, "the document-wide tabular rule moved"
        assert 'font-variant-numeric' not in _block(APP_SCOPE)


# ---------------------------------------------------------------------------
# One title per screen
# ---------------------------------------------------------------------------

#: The files allowed to carry `.app-title`, each with how many and why. A
#: file with more than one renders them in mutually exclusive branches — one
#: screen never shows two. Adding a file here is a decision about which
#: heading is a screen's title, which is why it is a list somebody reviews.
TITLE_OWNERS = {
    "components/admin/DetailPage.jsx": (1, "every admin detail page's title, through DetailShell"),
    "components/admin/shared.jsx": (1, "every console section's header"),
    "components/admin/MorePage.jsx": (1, "the page behind the More tab"),
    "components/admin/console/ListDetail.jsx": (
        2, "a record page's opening card, and the name at the top of an open row's detail"),
    "components/admin/console/TopNav.jsx": (1, "the phone's menu, a sheet over the page"),
    "pages/CreatorHome.jsx": (1, "what is next, on the creator's home"),
    "pages/CreatorPayments.jsx": (1, "the creator's money"),
    "pages/CreatorWork.jsx": (1, "the creator's work, in three lists"),
    "components/dashboard/CampaignDashboard.jsx": (1, "the campaign on its results page"),
    "pages/BrandCampaignApplicants.jsx": (1, "the campaign on its applicant board"),
    "pages/BrandCampaigns.jsx": (1, "the brand's campaigns"),
    "pages/BrandDashboardView.jsx": (1, "the brand's home"),
    "pages/BrandOnboarding.jsx": (1, "onboarding"),
    "pages/BrandResults.jsx": (1, "the brand's results"),
    "pages/BrandShortlist.jsx": (1, "the people waiting for the brand's yes"),
    "pages/CampaignDetail.jsx": (2, "the brief, and 'Campaign not found' — one at a time"),
    "pages/Campaigns.jsx": (1, "the brief feed"),
    "pages/CreatorOnboarding.jsx": (1, "the profile builder"),
    "pages/CreatorProfile.jsx": (2, "the creator's name, or the page opened under it"),
    "pages/InstagramCallback.jsx": (3, "connecting, connected and failed — one at a time"),
    "pages/ManagerCampaign.jsx": (3, "the campaign, its check-in, or that it did not load"),
    "pages/ManagerCampaigns.jsx": (1, "the manager's campaigns"),
    "pages/ManagerHome.jsx": (2, "today's shoots, or that there are none"),
    "pages/PostCampaign.jsx": (1, "posting or editing a brief"),
    "pages/SelfCheckIn.jsx": (3, "checking, checked in and refused — one at a time"),
    "pages/ShootCalendar.jsx": (1, "the calendar"),
}


def _titles(path: Path):
    code = code_of(path.read_text())
    return [m.start() for m in re.finditer(r"\bapp-title\b", code)], code


class TestOneTitle:
    def test_the_class_is_bricolage_700_and_never_below_28px(self):
        body = re.search(r"\.app-title\s*\{([^}]*)\}", CSS).group(1)
        assert "font-family: var(--font-title);" in body
        assert "font-weight: 700;" in body
        lo = re.search(r"font-size:\s*clamp\(([^,]+),", body).group(1)
        assert _px(lo) >= 28, lo

    def test_only_the_named_files_carry_it_and_no_more_than_named(self):
        found = {}
        for p in SRC.rglob("*.js*"):
            if "node_modules" in p.parts or "__tests__" in p.parts or ".test." in p.name:
                continue
            spots, _ = _titles(p)
            if spots:
                found[p.relative_to(SRC).as_posix()] = len(spots)
        assert set(found) == set(TITLE_OWNERS), set(found) ^ set(TITLE_OWNERS)
        for f, n in found.items():
            assert n <= TITLE_OWNERS[f][0], (f, n)

    def test_it_sits_on_a_heading_and_brings_no_size_of_its_own(self):
        """The size is the class's, so the 28px floor is structural: an
        element carrying it carries no `text-*` size, weight, tracking or
        leading of its own."""
        for rel in TITLE_OWNERS:
            spots, code = _titles(SRC / rel)
            for at in spots:
                tag_start = code.rfind("<", 0, at)
                tag = code[tag_start:code.find(">", at)]
                assert re.match(r"<(h1|h2|Dialog\.Title|Name)\b", tag), (rel, tag[:60])
                cls = re.search(r'"([^"]*app-title[^"]*)"', tag).group(1)
                # A record page's opening card sets its name larger still. It
                # starts at the class's own ceiling, so the floor holds.
                cls = re.sub(r"md:!text-\[clamp\(2\.625rem,[^\]]*\]", "", cls)
                for bad in (r"\btext-(?:xs|sm|base|lg|xl|\dxl|h\d|body|meta|label|fluid|\[)",
                            r"\bfont-(?:normal|medium|semibold|bold|extrabold)\b",
                            r"\btracking-", r"\bleading-"):
                    assert not re.search(bad, cls), (rel, cls)

    def test_the_rule_can_fail(self):
        tag = '<p className="app-title text-h1">'
        assert not re.match(r"<(h1|h2)\b", tag)
        assert re.search(r"\btext-(?:xs|sm|base|lg|xl|\dxl|h\d|body|meta|label|fluid|\[)", "app-title text-h1")
