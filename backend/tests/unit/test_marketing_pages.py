"""The public site: home, /for-brands, /for-creators, /about, /contact, the 404.

Home is two doors, one for each side; /for-brands and /for-creators each argue
to one reader. The words live in `frontend/src/content/marketing.js`, not in
the pages, and these tests read that module evaluated in node, so the strings
are the ones the page renders.

**What we are against is disorganisation, not agencies.** WeAre Studios is
one and running campaigns for people is the offer, so "without an agency"
would be a page arguing against our own product.

**Every claim is one the product keeps.** `test_site_claims.py` pins the words
to the code that makes them true and `test_site_promises.py` works the other
way round.
"""
import asyncio
import functools
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server
from spa_catch_all import catch_all_index, source_shape

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"


def read(*parts):
    return FRONTEND.joinpath(*parts).read_text()


def copy_of(*parts):
    """A source file with its comments stripped and its whitespace folded.

    Every rule below is about what a reader sees. The comments explaining why a
    claim was removed necessarily quote the claim, so leaving them in makes each
    of these tests fail on its own justification. JSX comments are `{/* … */}`
    blocks spanning lines, so a line-prefix filter is not enough.
    """
    src = read(*parts)
    src = re.sub(r"\{/\*.*?\*/\}", "", src, flags=re.S)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    src = "\n".join(
        line for line in src.splitlines() if not line.lstrip().startswith("//")
    )
    src = re.sub(r'"\s*\+\s*\n\s*"', "", src)
    return re.sub(r"\s+", " ", src)


PAGES = {
    "contact": ("src", "pages", "Contact.jsx"),
    "brands": ("src", "pages", "ForBrands.jsx"),
    "creators": ("src", "pages", "ForCreators.jsx"),
    "home": ("src", "pages", "Home.jsx"),
    "about": ("src", "pages", "About.jsx"),
}

CONTENT = ("src", "content", "marketing.js")

# Which export in the content module holds each page's words.
CONTENT_EXPORT = {"home": "HOME", "brands": "BRANDS", "creators": "CREATORS", "about": "ABOUT"}

# The two that argue to one reader. Home is both-sides with brands first; the
# contact page argues for nothing.
ARGUING = ["brands", "creators"]
AUDIENCE = ["brands", "creators"]

# Businesses the studio has worked with. None of them is named on the site.
REAL_CLIENTS = ("The Brew Factory", "9889", "The Rameshwaram Cafe")


@functools.lru_cache(maxsize=1)
def content():
    """The content module, evaluated. It imports nothing, so node can run it
    as it stands.

    A function value is rendered copy too, and `JSON.stringify` would drop it:
    the counted city's line is called with a stand-in, so every sweep and the
    word budget see what a reader sees."""
    script = read(*CONTENT) + (
        "\nconsole.log(JSON.stringify({HOME, BRANDS, CREATORS, ABOUT, ASK, WHATSAPP_HREF},"
        '\n  (k, v) => (typeof v === "function" ? v("city") : v)));'
    )
    out = subprocess.run(
        ["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=60
    )
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def _walk(node, path=()):
    """Every string under `node`, with the key path that leads to it."""
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from _walk(v, path + (k,))
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from _walk(v, path + (i,))


def _page_strings(name, *, meta=True):
    block = content()[CONTENT_EXPORT[name]]
    return [
        text
        for path, text in _walk(block)
        if meta or "meta" not in path
    ]


def page_text(name):
    """Everything a reader of the page can see, as one string: its content
    block, the asks it makes, and the page source with comments stripped."""
    if name not in CONTENT_EXPORT:
        return copy_of(*PAGES[name])
    c = content()
    parts = list(_page_strings(name))
    src = copy_of(*PAGES[name])
    for key in set(re.findall(r"ASK\.(\w+)", src)):
        parts += [c["ASK"][key]["label"], c["ASK"][key].get("to") or c["ASK"][key].get("href")]
    return " ".join(parts) + " " + src


# --- The positioning ----------------------------------------------------------


@pytest.mark.parametrize("name", list(PAGES))
def test_no_page_positions_us_against_agencies(name):
    """WeAre Studios *is* an agency and the managed service is a real
    offering. "Without an agency" would be a page arguing against our own
    product — and it is exactly the phrase a well-meaning copy edit reaches
    for."""
    text = page_text(name).lower()
    for phrase in server._FORBIDDEN_MARKETING_PHRASES:
        assert phrase not in text, f"{name}: {phrase!r}"


# --- Geography -----------------------------------------------------------------
#
# **A geographic claim is rendered from `_platform_proof` or it is not made.**
# Home names the city most of our creators are in, through `CountedGeography`,
# under the counted figures and only while there are any.

_CITIES_COPY_MUST_NOT_NAME = ("bengaluru", "bangalore", "mumbai", "delhi", "blr")


@pytest.mark.parametrize("name", list(PAGES))
def test_no_page_names_a_city_in_its_copy(name):
    """A city in the copy is a geographic claim nobody re-checks. There are no
    exemptions any more: the FAQ question and the studio's record that had one
    each are both off the site."""
    strings = _page_strings(name) if name in CONTENT_EXPORT else [copy_of(*PAGES[name])]
    for text in strings:
        low = text.lower()
        for city in _CITIES_COPY_MUST_NOT_NAME:
            assert city not in low, f"{name}: {city!r} typed in copy: {text!r}"


@pytest.mark.parametrize("name", list(PAGES))
def test_no_page_names_a_city_in_its_title_or_description(name):
    """The meta description is the longest-lived copy on the site: written
    once and read by strangers for years."""
    if name in CONTENT_EXPORT:
        meta = content()[CONTENT_EXPORT[name]]["meta"]
        found = [meta["title"], meta["description"]]
    else:
        src = copy_of(*PAGES[name])
        found = re.findall(r'(?:title|description)=\{?"((?:[^"\\]|\\.)*)"', src)
    for text in found:
        for city in _CITIES_COPY_MUST_NOT_NAME:
            assert city not in text.lower(), f"{name}: {city!r} in page meta — {text!r}"


def test_no_page_makes_an_uncounted_depth_claim():
    """Where our creators mostly are is an honest thing to say as long as the
    city is counted. So a page may say it only through `CountedGeography`, and
    the copy is a function of the city rather than a sentence with a place in
    it. A typed city is caught twice, here and by the sweep above."""
    home = copy_of(*PAGES["home"])
    assert "<CountedGeography> {(city) => " in home and "proof.deepest(city)" in home
    assert "deepest: (city) => `" in read(*CONTENT)
    for name in ("brands", "creators", "about", "contact"):
        assert "deepest" not in page_text(name).lower(), name
        assert "than anywhere else" not in page_text(name).lower(), name


# --- The managed offer, and the money ------------------------------------------


def test_the_managed_offer_is_stated_rather_than_offered_as_a_choice():
    """**The product is managed-only, so there is no choice to describe.** A
    brand cannot invite creators or reach a raw application, so the page says
    what we do and never offers a version where the brand does it."""
    text = page_text("brands").lower()
    for gone in ("run it yourself", "self-serve", "hand it over", "you choose per campaign",
                 "have us run it"):
        assert gone not in text, gone
    assert "no retainer" in text
    assert "we find the creators, agree the fees and manage the campaign" in text


def test_the_brand_page_states_the_two_commercial_terms():
    """Where our margin sits, and the refund with the one thing that
    forfeits it."""
    text = page_text("brands").lower()
    assert "commission is added on top" in text and "the creator receives the full fee" in text
    assert "the campaign fee is refunded, unless" in text


def test_the_pages_use_the_marketing_chrome_not_the_shared_chrome():
    """The shared `Navbar` and `Footer` are on nineteen authenticated
    surfaces. Marketing got variants rather than edits."""
    shell = read("src", "components", "marketing", "Sections.jsx")
    assert "MarketingNavbar" in shell and "MarketingFooter" in shell
    assert 'from "@/components/Navbar"' not in shell
    assert 'from "@/components/Footer"' not in shell
    for name in CONTENT_EXPORT:
        src = read(*PAGES[name])
        assert "<MarketingPage" in src, name
        assert 'from "@/components/Navbar"' not in src, name
        assert 'from "@/components/Footer"' not in src, name


def test_the_enemy_named_is_disorganisation_not_a_competitor():
    """What we are against is campaigns with nobody checked and no fee in
    writing. Every page that argues has to be answering it."""
    for name in ("home", *ARGUING):
        low = page_text(name).lower()
        assert "in writing" in low or "before you shoot" in low, name
        assert "verified" in low or "checked" in low, name


def test_the_headline_direction_is_carried():
    """The h1 says what the product takes off a brand's hands, and the
    category term the business needs to rank for is in home's title."""
    home = content()["HOME"]
    assert home["hero"]["title"] == "Creator campaigns for brands, managed end to end"
    assert "influencer marketing" in home["meta"]["title"].lower()


# --- What each audience has to come away knowing ------------------------------


def test_the_creator_page_says_the_six_things_a_creator_needs():
    """Looks for the idea rather than the sentence it sits in. That joining is
    free is on the button."""
    text = page_text("creators").lower()
    assert "paid campaigns" in text                     # real work
    assert "agreed before you shoot" in text           # the fee, first
    assert "you agreed" in text and "you receive" in text # and they keep all of it
    assert "you keep 100%" in text
    assert "payment within 7 days" in text               # paid on approval
    assert "verified brands" in text                   # brands are checked
    assert "apply as a creator" in text                       # and it is free


def test_the_creator_page_does_not_imply_a_cut_of_their_rate():
    """Anything that reads as a deduction, even a stray "commission", undoes
    the promise. The page draws the agreed fee and what they get as one
    number, from one value."""
    text = page_text("creators").lower()
    for wrong in ("commission", "our cut", "we take a", "minus our"):
        assert wrong not in text, wrong
    assert set(content()["CREATORS"]["money"]) == {"agreed", "get", "amount"}
    assert copy_of(*PAGES["creators"]).count("money.amount") >= 1


def test_the_brand_page_says_the_six_things_a_brand_needs():
    text = page_text("brands").lower()
    assert "verified creators" in text                 # somebody checked them
    assert "your shortlist" in text                    # the managed offer
    assert "agree the fees" in text                    # the fee, settled first
    assert "free to post" in text and "no retainer" in text
    assert "you approve the work" in text              # the yes stays theirs
    assert "results for every campaign" in text                # proof at the end
    # Not true of a brief we run, where a brand's yes comes on delivered work.
    assert "nothing goes live until you say yes" not in text


# --- One ask per page ---------------------------------------------------------


@pytest.mark.parametrize(
    "name,ask,label",
    [("brands", "postBrief", "Create campaign"), ("creators", "joinFree", "Apply as a creator")],
)
def test_each_audience_page_asks_for_one_thing_in_the_same_words(name, ask, label):
    """Every button on the page spreads one constant, which is what makes "the
    same words" structural rather than remembered."""
    src = read(*PAGES[name])
    assert content()["ASK"][ask]["label"] == label
    assert set(re.findall(r"ask=\{ASK\.(\w+)\}", src)) == {ask}
    assert "testid={IDS.ctaBottom}" in src


def test_the_audience_pages_do_not_ask_for_the_other_audience():
    """A creator reading the brand page is in the wrong place, and a second
    CTA offering to send them elsewhere is how a page stops asking once."""
    assert "ASK.joinFree" not in read(*PAGES["brands"])
    assert "role=creator" not in page_text("brands")
    assert "ASK.postBrief" not in read(*PAGES["creators"])
    assert "role=brand" not in page_text("creators")


def test_home_asks_each_side_once_with_the_brand_first():
    """Both audiences land here, so the headline carries one button each: the
    brand's first and red, the creator's outlined. Home asks nothing else."""
    src = read(*PAGES["home"])
    assert re.findall(r"ask=\{ASK\.(\w+)\}", src) == ["postBrief", "joinFree"]
    assert '<Cta ask={ASK.postBrief} testid=' in src
    assert '<Cta ask={ASK.joinFree} look="line"' in src


# --- Previews and routing -----------------------------------------------------


@pytest.mark.parametrize("name", list(CONTENT_EXPORT))
def test_each_page_sets_its_own_title_description_and_path(name):
    """`PageMeta`, through `MarketingPage`, writes the title, the description,
    the canonical and the Open Graph tags. The three rebuilt pages take their
    title and description from the content module and name their own path."""
    src = read(*PAGES[name])
    meta = content()[CONTENT_EXPORT[name]]["meta"]
    assert len(meta["title"]) >= 8 and len(meta["description"]) >= 20
    assert re.search(rf"const \{{ meta[^}}]*\}} = {CONTENT_EXPORT[name]};", src), name
    assert "title={meta.title}" in src and "description={meta.description}" in src
    path = {"home": "/", "brands": "/for-brands", "creators": "/for-creators", "about": "/about"}[name]
    assert f'path="{path}"' in src


def test_the_contact_page_sets_its_own_title_description_and_path():
    """/contact was left as it is and still writes its own literals. It used
    to be a case of the parametrised test above, which now reads the content
    module the three rebuilt pages take their meta from."""
    src = read(*PAGES["contact"])
    assert "MarketingPage" in src or "PageMeta" in src
    assert re.search(r'title="[^"]{8,}"', src)
    assert re.search(r'description="[^"]{20,}"', src)
    assert 'path="/contact"' in src


def test_no_two_pages_share_a_preview_title():
    """One title for two pages makes two links preview identically in a chat."""
    titles = [content()[e]["meta"]["title"] for e in CONTENT_EXPORT.values()]
    m = re.search(r'\btitle="([^"]+)"', read(*PAGES["contact"]))
    assert m
    titles.append(m.group(1))
    assert len(set(titles)) == len(titles), titles


def test_about_is_reached_from_the_footer_only():
    """/about is the studio's story rather than the product's argument, so it
    is linked from the footer — and mirrored there by the server, which builds
    the sitemap from both lists — and **not** from the navbar, where it would
    send somebody weighing up the product away from it."""
    nav = read("src", "lib", "siteNav.js")
    cols = nav[nav.index("export const FOOTER_COLUMNS") : nav.index("export const MARKETING_LINKS")]
    links = nav[nav.index("export const MARKETING_LINKS") : nav.index("export const MARKETING_PATHS")]
    assert '{ label: "About", to: "/about" }' in cols
    assert "/about" not in links
    assert ("About", server.ABOUT_PATH) in dict(server.FOOTER_COLUMNS)["Company"]
    assert server.ABOUT_PATH == "/about" and "/about" in server.MARKETING_PATHS
    assert '"/about"' in nav[nav.index("export const MARKETING_PATHS") :].split("\n")[0]
    for rel in (("src", "components", "marketing", "MarketingNavbar.jsx"), ("src", "components", "Navbar.jsx")):
        assert '"/about"' not in read(*rel), rel


def test_about_names_no_team_member_and_no_client():
    """The page is about the studio, and names neither its people nor its
    clients: the partners' names live on /contact, where somebody is choosing
    whom to ring, and a client's name on a public page reads as an
    endorsement nobody gave."""
    nav = read("src", "lib", "siteNav.js")
    people = re.findall(r'name: "([^"]+)"', nav[nav.index("export const CONTACT_PEOPLE") :])
    assert people, "the partners' names could not be read"
    text = page_text("about")
    for person in people:
        for part in person.split():
            assert part not in text, part
    for real in REAL_CLIENTS:
        assert real not in text, real
    about = copy_of(*PAGES["about"])
    assert "if (!STUDIO_URL) return STUDIO_NAME;" in about
    assert about.count("<Cta ask=") == 1 and "<Cta ask={ASK.chatWhatsapp}" in about


@pytest.mark.parametrize("path,element", [
    ("/", "<Home />"), ("/for-brands", "<ForBrands />"), ("/for-creators", "<ForCreators />"),
    ("/contact", "<Contact />"), ("/about", "<About />"),
])
def test_every_marketing_page_is_a_registered_route(path, element):
    app = read("src", "App.js")
    assert f'<Route path="{path}" element={{{element}}} />' in app, path


# `/how-it-works` lands on the homepage's "How it works" section, which shows
# the four steps from both sides as the old page did; `/why-weare` stays on
# /for-brands.
RETIRED = {
    "/how-it-works": "/#how-it-works",
    "/why-weare": "/for-brands",
}


def test_every_retired_path_redirects_in_all_three_places():
    """The old paths are in the footers of WhatsApp forwards and in search
    indexes. **Three lists, one answer**: the SPA's `<Navigate replace>` for a
    click inside the app, Vercel's **301** for everybody else (a real 301,
    `statusCode`, not `permanent`, which Vercel answers with a 308), and the
    server's mirror that keeps them out of the sitemap."""
    site = read("src", "lib", "siteNav.js")
    block = site[site.index("export const RETIRED_MARKETING_PATHS") :]
    block = block[: block.index("];")]
    assert dict(re.findall(r'\["([^"]+)", "([^"]+)"\]', block)) == RETIRED
    app = read("src", "App.js")
    assert "RETIRED_MARKETING_PATHS.map" in app
    assert "<Navigate to={to} replace />" in app
    redirects = json.loads(read("vercel.json"))["redirects"]
    assert {r["source"]: r["destination"] for r in redirects} == RETIRED
    assert all(r.get("statusCode") == 301 and "permanent" not in r for r in redirects)
    assert dict(server.RETIRED_MARKETING_PATHS) == RETIRED
    for old in RETIRED:
        assert f'path="{old}"' not in app, f"{old} still renders a page"
    # The anchor the redirect names exists, and the page scrolls to it: a
    # client-side redirect renders after the browser has looked for a hash.
    home = copy_of(*PAGES["home"])
    assert 'id="how-it-works"' in home
    assert "scrollIntoView" in home


def test_the_retired_pages_are_gone_rather_than_unrouted():
    """Deleted, not left in the tree with nothing pointing at them. The two
    audience pages are rewritten in place, at the paths they always had."""
    pages = FRONTEND / "src" / "pages"
    for gone in ("Landing.jsx", "HowItWorks.jsx", "WhyWeAre.jsx", "Brands.jsx", "Creators.jsx"):
        assert not (pages / gone).exists(), gone
    for kept in ("Home.jsx", "ForBrands.jsx", "ForCreators.jsx"):
        assert (pages / kept).exists(), kept


def test_the_marketing_links_are_router_links_not_anchors():
    """An anchor to a route the SPA owns is a full page load. The only `<a>`s
    the public parts write are an in-page anchor and the WhatsApp link."""
    nav = read("src", "components", "Navbar.jsx")
    for path in ("/for-brands", "/for-creators"):
        assert f'to: "{path}"' in nav, path
        assert f'href: "{path}"' not in nav, path
    parts = copy_of("src", "components", "marketing", "PublicParts.jsx")
    assert "<Link" in parts and '<a href="/' not in parts
    for name in CONTENT_EXPORT:
        assert '<a href="/' not in copy_of(*PAGES[name]), name


def test_the_navbar_offers_the_pages_and_both_auth_actions():
    """The logged-out menu and the mobile sheet that has to match it — the
    sheet is the only navigation below md. Two pages and a person, now that
    How it works and Why WeAre Creators are sections of home and /for-brands."""
    nav = read("src", "components", "Navbar.jsx")
    for label in ("For brands", "For creators", "Contact"):
        assert f'label: "{label}"' in nav, label
    for gone in ("How it works", "Why WeAre Creators"):
        assert f'label: "{gone}"' not in nav, gone
    assert 'data-testid="nav-login-link"' in nav
    assert 'data-testid="nav-signup-link"' in nav
    assert 'data-testid="nav-login-link-mobile"' in nav
    assert 'data-testid="nav-signup-link-mobile"' in nav
    assert nav.count("MARKETING_LINKS") >= 3
    assert "MARKETING_LINKS).map" in nav
    assert "MARKETING_LINKS.map" in nav


# --- The design system --------------------------------------------------------


@pytest.mark.parametrize("name", list(PAGES))
def test_no_heading_uses_a_flat_text_size(name):
    """A heading on a public page is one of the site's three sizes, or a
    card's name. A bare `text-*` size on one is a fourth."""
    for rel in (PAGES[name], ("src", "components", "marketing", "PublicParts.jsx")):
        for m in re.finditer(r"<h[123][^>]*className=\{?[`\"]([^`\"]+)[`\"]", read(*rel)):
            classes = m.group(1)
            assert re.search(r"\bsite-h[123]\b|\bapp-name\b", classes), f"{rel[-1]}: {classes}"


@pytest.mark.parametrize("name", list(PAGES))
def test_every_page_has_one_h1(name):
    src = copy_of(*PAGES[name])
    assert src.count("<h1") + src.count("<PageHead") == 1, name


@pytest.mark.parametrize("name", [*PAGES, "notfound"])
def test_every_page_carries_the_footer(name):
    parts = PAGES.get(name, ("src", "pages", "NotFound.jsx"))
    assert "MarketingPage" in read(*parts), name


# --- Photographs --------------------------------------------------------------


@pytest.mark.parametrize("name", list(PAGES))
def test_no_image_path_is_written_in_a_page(name):
    """A photograph is a file drop and one line in `content/photoSlots.js`. A
    path in JSX is a second place it has to be changed."""
    for rel in (PAGES[name], ("src", "components", "marketing", "PublicParts.jsx")):
        code = copy_of(*rel)
        assert not re.search(r"\.(?:png|jpe?g|webp|avif|svg)\b|/img/", code), rel


# --- The numbers --------------------------------------------------------------


@pytest.mark.parametrize("name", list(PAGES))
def test_no_page_writes_a_proof_figure_into_its_copy(name):
    """A hardcoded "500+ creators" is a claim that was true on the day
    somebody typed it."""
    text = page_text(name)
    text = re.sub(r'className="[^"]*"', "", text)
    text = re.sub(r"\b(24 hours|100%|one|two|three|four|six)\b", "", text)
    for claim in re.findall(r"\b\d[\d,]*\+", text):
        pytest.fail(f"{name}: hardcoded figure {claim!r}")


@pytest.mark.parametrize("word", ["vets", "vetted", "vetting"])
def test_no_page_reintroduces_the_old_vocabulary(word):
    for name in PAGES:
        assert word not in page_text(name).lower(), f"{name}: {word}"


def test_home_names_only_real_campaign_categories():
    text = page_text("home").lower()
    for absent in ("tech & gadgets", "gadgets", "automotive", "gaming"):
        assert absent not in text, absent


def test_home_does_not_promise_that_every_brief_pays_money():
    """Barter briefs are real."""
    assert "no free product" not in page_text("home").lower()


# --- Home ---------------------------------------------------------------------


def test_home_is_the_headline_the_board_the_steps_and_the_evidence_in_order():
    """The headline and its two buttons, one example campaign at each stage,
    how it works beside what a creator is promised, then what we can count. The evidence is last because a section that finds
    nothing to show closes up, and above the steps it moved the page under
    somebody already reading them (0.115 CLS on a laptop).

    **The counted sections are each absent below their own floor**, so on a
    deployment with nothing to show this is a short page rather than one with
    thin rows in it. They are one lazy chunk asked for at idle, so the first
    paint does not wait for them."""
    src = copy_of(*PAGES["home"])
    body = src[src.index("export default function Home") :]
    assert re.findall(r"<([A-Z]\w+)", body[body.index("<MarketingPage") :]) == [
        "MarketingPage", "PageHead", "Cta", "Cta", "Board",
        "RowTitle", "Panel", "RowTitle",
        "Suspense", "ProofStrip", "CountedGeography", "BrandWall", "CaseStudyStrip",
        "CreatorLeaderboard",
    ]
    assert body.index('id="how-it-works"') < body.index("IDS.promises") < body.index("<ProofStrip")
    assert 'webpackChunkName: "proof"' in read(*PAGES["home"])


def test_how_it_works_is_five_steps():
    """Numbered because they are steps somebody follows in order; nothing else
    on the page carries a number."""
    steps = content()["HOME"]["steps"]["items"]
    assert [s["title"] for s in steps] == [
        "Create the campaign", "Review the shortlist", "Host the shoot", "Content is reviewed",
        "See the results",
    ]
    assert "<ol" in copy_of(*PAGES["home"])


def test_how_it_works_lands_on_the_homepage_section():
    assert dict(server.RETIRED_MARKETING_PATHS)["/how-it-works"] == "/#how-it-works"
    assert dict(server.RETIRED_MARKETING_PATHS)["/why-weare"] == "/for-brands"
    assert 'id="how-it-works"' in copy_of(*PAGES["home"])


@pytest.mark.parametrize("name", list(CONTENT_EXPORT))
def test_no_page_types_a_real_business(name):
    """A client's name on a public page is an endorsement. The only logos are
    the brand wall's, which are counted, consented to and approved."""
    text = page_text(name)
    for real in REAL_CLIENTS:
        assert real not in text, f"{name}: {real}"


# --- The payout promise -------------------------------------------------------


def test_our_payout_window_is_the_platform_default_and_said_as_one():
    """"Within 7 days" is a public promise and the platform default
    (`creator_payout_days`), so every place that says it says the same
    number."""
    assert server._CREATOR_PAYOUT_SETTINGS_ID == "creator_payout_days"
    said = []
    for name in CONTENT_EXPORT:
        text = " ".join(_page_strings(name)).lower()
        said += re.findall(r"within (\d+) days", text)
        assert "automatically" not in text, "a payout is made by a person"
    assert said and set(said) == {str(server.CREATOR_PAYOUT_DAYS)}


# --- The copy budget ----------------------------------------------------------
#
# WeAre's verdict on the old site was "too many details", so each page is held
# to about what it says now. A section that wants to say more has to argue
# with a number, or take something out. The words of the counted sections are
# their own and are not in this count. Home's example board is a picture made
# of labels, so it has a budget of its own rather than a share of the page's.
BOARD_WORDS = 50
BUDGET = {
    "home": 145,
    "about": 50,
    "brands": 118,
    "creators": 92,
    "contact": 70,
}

HEADLINE_WORDS = 9
LINE_WORDS = 20

_HEADLINE_KEYS = {"title", "label"}
_LINE_KEYS = {"line", "lead"}


def _block_strings(src, marker):
    """Every string literal inside one top-level object literal."""
    start = src.index(marker)
    depth, i = 0, start
    while i < len(src):
        if src[i] == "{":
            depth += 1
        elif src[i] == "}":
            depth -= 1
            if depth == 0:
                break
        i += 1
    return _literals(src[start : i + 1])


def _literals(block):
    """Double-quoted strings and template literals, comment lines dropped
    first — a backticked identifier in a comment is not page copy."""
    block = "\n".join(
        line for line in block.splitlines() if not line.lstrip().startswith("//")
    )
    out = re.findall(r'"((?:[^"\\]|\\.)*)"', block)
    out += [
        re.sub(r"\$\{[^}]*\}", "city", t)
        for t in re.findall(r"`((?:[^`\\]|\\.)*)`", block)
    ]
    return out


def _board_strings():
    return [text for _, text in _walk(content()["HOME"]["board"])]


def test_the_example_board_stays_a_picture():
    """Four stages, a name, a chip and a count each, and a line saying they are
    examples. Longer than that and it is a paragraph in four columns."""
    board = content()["HOME"]["board"]
    assert [s["stage"] for s in board["stages"]] == [
        "Finding creators", "Shoot", "Content review", "Payment",
    ]
    assert "example" in board["note"].lower()
    assert sum(len(_words(t)) for t in _board_strings()) <= BOARD_WORDS


def _copy_strings(name):
    if name in CONTENT_EXPORT:
        board = set(_board_strings()) if name == "home" else set()
        return [s for s in _page_strings(name, meta=False) if s not in board]
    return _block_strings(read(*PAGES[name]), "const COPY = {")


def _words(text):
    return [w for w in re.split(r"\s+", text.strip()) if re.search(r"[A-Za-z0-9]", w)]


@pytest.mark.parametrize("name", list(BUDGET))
def test_every_page_stays_inside_its_word_budget(name):
    total = sum(len(_words(t)) for t in _copy_strings(name))
    assert total <= BUDGET[name], f"{name}: {total} words, budget {BUDGET[name]}"


def _keyed(name, keys):
    for path, text in _walk(content()[CONTENT_EXPORT[name]]):
        named = [p for p in path if isinstance(p, str)]
        if named and named[-1] in keys and "meta" not in named:
            yield text


@pytest.mark.parametrize("name", list(CONTENT_EXPORT))
def test_no_headline_runs_past_the_headline_cap(name):
    heads = list(_keyed(name, _HEADLINE_KEYS))
    assert heads
    for text in heads:
        n = len(_words(text))
        assert n <= HEADLINE_WORDS, f"{name}: {n} words: {text!r}"


@pytest.mark.parametrize("name", list(CONTENT_EXPORT))
def test_no_supporting_line_runs_past_the_line_cap(name):
    lines = list(_keyed(name, _LINE_KEYS))
    assert lines
    for text in lines:
        n = len(_words(text))
        assert n <= LINE_WORDS, f"{name}: {n} words: {text!r}"


def test_the_contact_page_keeps_its_own_caps():
    """/contact was left as it is; its `COPY` block is still held to the same
    two caps."""
    src = read(*PAGES["contact"])
    block = src[src.index("const COPY = {") :]
    for m in re.finditer(r'(\w*[Tt]itle|label):\s*"((?:[^"\\]|\\.)*)"', block):
        assert len(_words(m.group(2))) <= HEADLINE_WORDS, m.group(2)
    for m in re.finditer(r'\b(line|\w+Line|footnote):\s*"((?:[^"\\]|\\.)*)"', block):
        assert len(_words(m.group(2))) <= LINE_WORDS, m.group(2)


def _code(*parts):
    """Source with comments removed."""
    src = read(*parts)
    src = re.sub(r"\{/\*.*?\*/\}", "", src, flags=re.S)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return "\n".join(
        l for l in src.splitlines() if not l.lstrip().startswith("//")
    )


# --- The footer, and the sitemap ----------------------------------------------


def test_the_footer_links_every_marketing_page():
    """Three pages and a person, and no link to a retired path."""
    site = read("src", "lib", "siteNav.js")
    cols = site[site.index("export const FOOTER_COLUMNS") : site.index("export const MARKETING_LINKS")]
    for path in ("/for-brands", "/for-creators", "/contact", "/about"):
        assert f'"{path}"' in cols, path
    for old in RETIRED:
        assert f'"{old}"' not in cols, old


def test_the_sitemap_lists_every_marketing_page():
    """Built from `MARKETING_PATHS`, so adding a page cannot quietly leave it
    out — and the retired paths are out of it, because a sitemap listing a
    redirect asks a crawler to index a page that does not exist."""
    import inspect as _inspect

    src = _inspect.getsource(server.public_sitemap)
    assert "MARKETING_PATHS" in src
    assert set(server.MARKETING_PATHS) == {"/", "/for-brands", "/for-creators", "/contact", "/about"}
    assert not set(server.MARKETING_PATHS) & set(RETIRED)


# --- Kept as they were: the server's proof figures, routing, motion, chrome -----


def test_the_counted_geography_component_says_nothing_without_a_city():
    """Absent and in-flight are drawn the same way, and neither invents copy.

    The component returns `null` unless there is a city, so a page below the
    proof floor has no geography section rather than one with a hole in it.
    """
    src = read("src", "components", "marketing", "CountedGeography.jsx")
    assert "if (!city) return null;" in src
    # Three states, not two: `undefined` in flight is not `null` resolved.
    assert "useState(undefined)" in src


def test_page_meta_writes_the_open_graph_tags_a_preview_needs():
    meta = read("src", "components", "marketing", "PageMeta.jsx")
    for tag in ("og:title", "og:description", "og:url", "og:type", "twitter:card"):
        assert tag in meta, tag
    assert 'link("canonical"' in meta


def test_the_limit_of_runtime_meta_is_written_down_rather_than_glossed():
    """Google renders JavaScript; WhatsApp does not. Moving these pages into
    the SPA traded the chat preview for pages that are reachable, linkable and
    able to exist at all — a real trade, and one somebody will need explained
    the first time a pasted link previews as the site card."""
    meta = read("src", "components", "marketing", "PageMeta.jsx")
    flat = re.sub(r"\s+", " ", meta.replace("//", " ").replace("*", " "))
    assert "WhatsApp does not" in flat
    assert "prerender" in meta


def test_the_catch_all_renders_a_404_rather_than_redirecting_home():
    """A mistyped URL, a link from an old post and a brief that has since
    closed all used to land silently on the front page, which is
    indistinguishable from the link having worked."""
    app = read("src", "App.js")
    assert '<Route path="*" element={<NotFound />} />' in app
    assert '<Route path="*" element={<Navigate to="/" replace />} />' not in app


def test_signed_in_users_keep_their_role_navigation():
    """The marketing strip renders only when nobody is signed in. A brand
    clearing its applicant board does not need "Why WeAre"."""
    nav = read("src", "components", "Navbar.jsx")
    assert "checking || signedIn ? [] : MARKETING_LINKS" in nav
    assert "linksFor(user.role)" in nav


def test_the_marketing_shell_mounts_both_marketing_bars():
    sections = read("src", "components", "marketing", "Sections.jsx")
    assert "<MarketingNavbar />" in sections
    assert "<MarketingFooter />" in sections


def test_nothing_on_the_site_fetches_a_third_party_image():
    """The hero hotlinked four stock photographs and the two auth screens one
    each — somebody else's pictures of nowhere in particular, from a CDN we do
    not control, on the pages arguing that the work is real and local."""
    for path in FRONTEND.joinpath("src").rglob("*.js*"):
        text = path.read_text()
        assert "images.unsplash.com" not in text, path
        assert "pexels.com" not in text, path


def test_the_proof_strip_reads_counted_figures_from_the_server():
    strip = read("src", "components", "marketing", "ProofStrip.jsx")
    assert '"/public/proof"' in strip
    assert "creators" in strip and "campaigns" in strip and "cities" in strip


def test_the_proof_strip_shows_nothing_rather_than_an_unconvincing_number():
    """A strip reading "3 creators" is not proof, it is a reason to close the
    tab, and the honest move at that size is silence rather than rounding up.
    The floors are on the server so every surface agrees."""
    strip = read("src", "components", "marketing", "ProofStrip.jsx")
    assert "if (!keys.length) return null;" in strip
    # A failed request resolves to no figures, so it says nothing at all
    # rather than holding an empty box open.
    assert "setStats({})" in strip


def test_the_floors_are_a_table_rather_than_three_inline_comparisons():
    """One table, so the strip's rule can be read rather than reconstructed
    from three `if`s — and so a fourth figure cannot be added without a floor
    for it."""
    assert set(server.PROOF_FLOORS) == {"cities", "creators", "campaigns"}
    assert all(v >= 1 for v in server.PROOF_FLOORS.values())


def _proof_db(*, creators=0, campaigns=0, cities=(), campaign_status="open"):
    db = AsyncMongoMockClient()["proof"]

    async def build():
        for i in range(creators):
            await db.creator_profiles.insert_one(
                {
                    "user_id": ObjectId(),
                    "verification_status": "verified",
                    "city": list(cities)[i % len(cities)] if cities else "Bengaluru",
                }
            )
        for _ in range(campaigns):
            await db.campaigns.insert_one(
                {"status": campaign_status, "visibility": "public"}
            )

    asyncio.get_event_loop().run_until_complete(build())
    return db


def _proof(db, monkeypatch):
    monkeypatch.setattr(server, "db", db)
    return asyncio.get_event_loop().run_until_complete(server._platform_proof())


def test_nothing_at_all_below_the_floors(monkeypatch):
    assert _proof(_proof_db(creators=4, campaigns=2), monkeypatch) == {}


def test_all_three_appear_once_every_one_of_them_clears(monkeypatch):
    out = _proof(
        _proof_db(creators=12, campaigns=7, cities=("Bengaluru", "Mumbai", "Pune")),
        monkeypatch,
    )
    # `deepest_city` rides along so the marketing pages can render a
    # geographic claim instead of typing one. Twelve creators over three
    # cities is four each, a three-way tie, which `_id`-ascending breaks
    # deterministically — a figure that flipped between requests would make
    # the sentence it feeds flicker.
    assert out == {
        "cities": 3,
        "creators": 12,
        "campaigns": 7,
        "deepest_city": "Bengaluru",
    }


def _deepest(monkeypatch, by_city, campaigns=7):
    """Seed an explicit creator count per city and read the deepest back."""
    db = AsyncMongoMockClient()["proof"]

    async def build():
        for city, n in by_city.items():
            for _ in range(n):
                await db.creator_profiles.insert_one(
                    {
                        "user_id": ObjectId(),
                        "verification_status": "verified",
                        "city": city,
                    }
                )
        for _ in range(campaigns):
            await db.campaigns.insert_one({"status": "open", "visibility": "public"})

    asyncio.get_event_loop().run_until_complete(build())
    return _proof(db, monkeypatch)


def test_the_deepest_city_is_the_one_with_the_most_verified_creators(monkeypatch):
    """**Counted, so the sentence survives the operation moving.**

    The pages said "deepest in Bengaluru" as a literal. It was true when it
    was written, which is exactly the property that makes it dangerous — the
    copy outlives the fact. Here Mumbai is deepest and the page has to say
    so without anybody editing it.
    """
    out = _deepest(monkeypatch, {"Bengaluru": 5, "Mumbai": 9, "Pune": 4})
    assert out["deepest_city"] == "Mumbai"
    assert out["cities"] == 3


def test_an_unverified_crowd_does_not_make_a_city_deepest(monkeypatch):
    """Supply means creators a brand can actually book.

    A city full of half-finished signups is not depth, and the geography
    claim is the one place that difference is load-bearing: we would be
    telling brands to post there.
    """
    db = AsyncMongoMockClient()["proof"]

    async def build():
        for _ in range(30):
            await db.creator_profiles.insert_one(
                {"user_id": ObjectId(), "verification_status": "pending",
                 "city": "Jaipur"}
            )
        for city, n in {"Bengaluru": 7, "Mumbai": 5}.items():
            for _ in range(n):
                await db.creator_profiles.insert_one(
                    {"user_id": ObjectId(), "verification_status": "verified",
                     "city": city}
                )
        # A third verified city so the `cities` floor of 3 is cleared.
        await db.creator_profiles.insert_one(
            {"user_id": ObjectId(), "verification_status": "verified", "city": "Pune"}
        )
        for _ in range(7):
            await db.campaigns.insert_one({"status": "open", "visibility": "public"})

    asyncio.get_event_loop().run_until_complete(build())
    out = _proof(db, monkeypatch)
    assert out["deepest_city"] == "Bengaluru"


def test_below_the_floor_there_is_no_city_either(monkeypatch):
    """**The city is inside the same gate as the figures, deliberately.**

    `_platform_proof` returns `{}` as a set, so a page cannot name a city
    while the counts that would give that name a denominator are absent. "We
    are deepest in Kochi" with nothing beside it is a smaller claim than
    silence, not a bigger one — and `CountedGeography` renders nothing without
    a city, so the section disappears rather than losing its noun.
    """
    out = _deepest(monkeypatch, {"Kochi": 2}, campaigns=1)
    assert out == {}
    assert "deepest_city" not in out


def test_a_creator_with_no_city_is_not_a_city(monkeypatch):
    """City is optional on a profile that is built over several sittings, so
    blank is the ordinary state of a half-finished one. Grouping on it would
    make the empty string the deepest "city" on the platform."""
    db = AsyncMongoMockClient()["proof"]

    async def build():
        for blank in ("", None):
            for _ in range(20):
                await db.creator_profiles.insert_one(
                    {"user_id": ObjectId(), "verification_status": "verified",
                     "city": blank}
                )
        for city, n in {"Bengaluru": 3, "Mumbai": 2, "Pune": 2}.items():
            for _ in range(n):
                await db.creator_profiles.insert_one(
                    {"user_id": ObjectId(), "verification_status": "verified",
                     "city": city}
                )
        for _ in range(7):
            await db.campaigns.insert_one({"status": "open", "visibility": "public"})

    asyncio.get_event_loop().run_until_complete(build())
    out = _proof(db, monkeypatch)
    assert out["deepest_city"] == "Bengaluru"
    # And the blanks are not counted as a city in the figure either.
    assert out["cities"] == 3


@pytest.mark.parametrize(
    "short,kwargs",
    [
        ("creators", dict(creators=9, campaigns=7,
                          cities=("Bengaluru", "Mumbai", "Pune"))),
        ("campaigns", dict(creators=12, campaigns=4,
                           cities=("Bengaluru", "Mumbai", "Pune"))),
        ("cities", dict(creators=12, campaigns=7, cities=("Bengaluru", "Mumbai"))),
    ],
)
def test_one_figure_short_takes_the_whole_strip_with_it(short, kwargs, monkeypatch):
    """**All three or none**, which is the change. The old rule returned
    whichever figures passed their own floor, so real data rendered "7 cities"
    alone — a single number with no denominator, which reads as the one
    statistic we could find. A visitor draws the obvious conclusion about the
    missing ones and is right to.

    Parametrised over which figure is short, because a gate that only checks
    the first one is the version somebody writes by accident.
    """
    assert _proof(_proof_db(**kwargs), monkeypatch) == {}, short


def test_a_draft_nobody_ever_published_is_not_an_open_brief(monkeypatch):
    """The figure is briefs somebody could apply to today. Counting drafts
    would count everything anybody abandoned."""
    db = _proof_db(
        creators=12, campaigns=20, cities=("Bengaluru", "Mumbai", "Pune"),
        campaign_status="draft",
    )
    assert _proof(db, monkeypatch) == {}


def test_a_finished_campaign_is_not_an_open_brief(monkeypatch):
    """It counts what is live, not a lifetime total — so a page that says
    "open briefs" is describing something a visitor can go and look at."""
    db = _proof_db(
        creators=12, campaigns=20, cities=("Bengaluru", "Mumbai", "Pune"),
        campaign_status="completed",
    )
    assert _proof(db, monkeypatch) == {}


def test_an_invite_only_brief_is_not_counted_in_a_public_figure(monkeypatch):
    """A private brief's page 404s to a stranger. Counting it in the number we
    ask them to believe would be a figure they cannot check."""
    db = AsyncMongoMockClient()["proof"]

    async def build():
        for i, city in enumerate(["Bengaluru", "Mumbai", "Pune"] * 4):
            await db.creator_profiles.insert_one(
                {"user_id": ObjectId(), "verification_status": "verified",
                 "city": city}
            )
        for _ in range(20):
            await db.campaigns.insert_one({"status": "open", "visibility": "private"})

    asyncio.get_event_loop().run_until_complete(build())
    assert _proof(db, monkeypatch) == {}


def test_the_footer_columns_match_the_react_one():
    """Two renderers with two copies of the link list is how a footer ends up
    advertising a page that moved. The backend's copy builds the sitemap."""
    site = read("src", "lib", "siteNav.js")

    def points_at(to):
        """Whether the React list carries this destination.

        Three spellings are allowed, and the third is the interesting one: a
        path can be written inline, interpolated into a template, **or named
        by a constant defined in the same file**. `/work` is the last —
        `WORK_PATH`, because the footer and both proof strips link to it and a
        path written out three times is a path that moves twice. Resolving the
        constant here keeps the drift check honest rather than forcing the
        source to inline a value it deliberately names once.
        """
        if f'to: "{to}"' in site or f"to: `{to}" in site:
            return True
        for name in re.findall(r'to: ([A-Z_][A-Z0-9_]*)', site):
            if f'export const {name} = "{to}";' in site:
                return True
        return False

    for heading, links in server.FOOTER_COLUMNS:
        assert f'heading: "{heading}"' in site, heading
        for label, to in links:
            assert f'label: "{label}"' in site, label
            if to.startswith("mailto:"):
                assert to.split(":", 1)[1] in site
            else:
                assert points_at(to), to


def test_the_copyright_names_the_studio_and_links_to_it():
    """The entity in a copyright line belongs to the owner, and the owner
    asked for WeAre Studios. It is where the studio is credited, once, rather
    than beside every logo."""
    src = read("src", "components", "marketing", "MarketingFooter.jsx")
    assert "WeAre Monk" not in src
    assert "STUDIO_NAME" in src
    # The href specifically: `STUDIO_URL` also appears in the guard that
    # renders plain text when it is unset.
    assert "{STUDIO_URL ? (" in src and "href={STUDIO_URL}" in src
    assert "copyrightYear()" in src


# **Five now.** `/work` and `/work/:slug` joined the list when case studies
# shipped, for both of the reasons `/c/:id` is on it: they are links we send a
# brand directly, so the preview is the pitch, *and* they are the one part of
# this site written to be **found** rather than sent — which needs a page that
# exists without JavaScript. A rewrite that never reaches the backend is the
# failure `/for-brands` and `/for-creators` already had, and it is silent:
# the catch-all answers with the SPA and the page looks like it works.
SERVER_RENDERED_PATHS = (
    "/c/:id",
    "/brands/:id",
    "/sitemap.xml",
    "/work",
    "/work/:slug",
    # The landing page matrix — four shapes off one route, generated from
    # live supply. See `LANDING_PATH` in server.py for why a slug that parses
    # can still 404.
    "/influencer-marketing/:slug",
    # The anonymous creator research survey. Server-rendered because it has to
    # work with no JavaScript — the form posts back to the same path.
    "/survey",
)


def _rewrites():
    return json.loads(read("vercel.json"))["rewrites"]


def test_vercel_has_a_rewrite_for_every_server_rendered_path():
    """Three now, not five: /for-brands and /for-creators are React routes, so
    a rewrite pointing them at the backend would shadow the pages."""
    sources = [source_shape(r["source"]) for r in _rewrites()]
    for path in SERVER_RENDERED_PATHS:
        assert source_shape(path) in sources, path
    assert "/for-brands" not in sources
    assert "/for-creators" not in sources


def test_every_server_rendered_rewrite_sits_above_the_catch_all():
    """Vercel takes the first match. Below the catch-all a rewrite is dead
    config that looks live."""
    sources = [source_shape(r["source"]) for r in _rewrites()]
    catch_all = catch_all_index(_rewrites())
    for path in SERVER_RENDERED_PATHS:
        assert sources.index(source_shape(path)) < catch_all, path


def test_no_rewrite_carries_a_comment_key():
    """`vercel.json` is JSON, which has no comments, and Vercel rejects
    unknown properties on a rewrite object — a `"//"` key explaining the entry
    fails validation and the whole deploy with it."""
    for rule in _rewrites():
        assert set(rule) <= {"source", "destination", "has", "missing", "statusCode"}, rule


def test_the_dev_server_proxies_the_same_paths_vercel_does():
    """`src/setupProxy.js` is the dev server's half of the rewrites. Without
    it webpack-dev-server answers them with `index.html` and the SPA takes
    over, so a shared brief link opens the app rather than the page it
    names."""
    proxy = read("src", "setupProxy.js")
    for path in SERVER_RENDERED_PATHS:
        stem = path.split("/:")[0].replace(".", r"\.")
        assert stem in proxy, path
    # And not the pages the SPA now owns.
    assert "/^\\/for-brands" not in proxy


def test_the_proxy_decision_is_written_down_and_is_no_longer_pending():
    """**Inverted twice, and the record of both is the point.**

    First it required the words "pending decision": the rewrites pointed at
    `/index.html`, which is what the catch-all does anyway, so they were
    placeholders — and an inert rewrite is indistinguishable from a working
    one by reading the file. Then it pinned `PUBLIC_SHARE_BASE_URL` as the
    arrangement chosen.

    That was reversed in December 2026 and the forwarder is the arrangement
    now, so what is asserted here is the *current* decision plus the reasoning
    that survived it: Vercel still parses `vercel.json` at deploy time, which
    is exactly why the address is read by a function rather than written into
    a destination. The two costs that drove the reversal are named, because a
    reversal with no stated reason is one somebody reverses back.
    """
    preview = (FRONTEND.parent / "PREVIEW.md").read_text()
    low = preview.lower()
    # Which way it went now, and the variable an operator has to set.
    assert "backend_origin" in low
    assert "api/[...path].js" in low
    # The reasoning that outlived the old decision.
    assert "deploy time" in low
    # Both costs of the old arrangement, named rather than glossed.
    assert "samesite=none" in low
    assert "safari" in low
    # And the cost of the new one, which is a hard platform limit.
    assert "4.5 mb" in low
    # The fallback is still documented rather than deleted.
    assert "public_share_base_url" in low
    # The static file nothing can template, named where somebody will read it.
    assert "robots.txt" in low
    # And every server-rendered path still appears, the half worth keeping.
    for path in SERVER_RENDERED_PATHS:
        assert path in preview, path


def test_robots_txt_names_the_site_origin_for_the_sitemap():
    """**Inverted with the decision above.**

    Under `PUBLIC_SHARE_BASE_URL` the sitemap was served by the API host, so a
    `Sitemap:` line pointing at the site origin sent a crawler to the SPA's
    catch-all — 200, HTML, nothing visibly broken. The site origin forwards
    `/sitemap.xml` now, so naming it here is correct and naming the API host
    would be the broken one.

    The file is static either way, so no environment variable can set it, and
    the comment above the line has to say so — that is what makes the next
    domain change a thing somebody does rather than discovers.
    """
    robots = (FRONTEND.parent / "frontend" / "public" / "robots.txt").read_text()
    line = [x for x in robots.splitlines() if x.startswith("Sitemap:")]
    assert len(line) == 1, line
    assert line[0].endswith("/sitemap.xml"), line
    # Not the API host, which is the shape this used to require.
    assert "BACKEND_ORIGIN" not in line[0]
    assert "static file" in robots


def test_the_marketing_navbar_carries_the_pages_and_both_actions():
    """One link list feeds both the bar and the phone's sheet, because the
    sheet is the only navigation below md and anything missing there is
    unreachable on a phone."""
    nav = _code("src", "components", "marketing", "MarketingNavbar.jsx")
    assert "Sign in" in nav
    # The button asks what the page being read asks, on the bar and the sheet.
    assert 'pathname === "/for-creators" ? ASK.joinFree : ASK.postBrief' in nav
    assert nav.count("{ask.label}") == 2 and nav.count("to={ask.to}") == 2
    assert "MARKETING_LINKS.map" in nav and "...MARKETING_LINKS" in nav


def test_the_marketing_navbar_does_not_reach_for_the_session():
    """It has one audience. A second mode is how a variant drifts back into
    being the shared component it was created to avoid editing."""
    nav = _code("src", "components", "marketing", "MarketingNavbar.jsx")
    assert "useAuth" not in nav


def test_the_shared_navbar_is_untouched_by_marketing():
    """The strict version of "do not modify an authenticated surface": the
    shared bar is on nineteen of them, so marketing got variants instead."""
    shared_nav = read("src", "components", "Navbar.jsx")
    assert "useAuth" in shared_nav          # still the session-aware one
    assert "NotificationBell" in shared_nav
    # The creator's half of it is its own file now: four places and the menu.
    assert "<CreatorNav" in shared_nav
    creator_nav = read("src", "components", "CreatorNav.jsx")
    assert "<PlacesBar" in creator_nav
    assert "CreatorAvatarMenu" in creator_nav
    # One bar for the creator, the brand and the manager, bell included.
    assert "<NotificationBell" in read("src", "components", "PlacesBar.jsx")
    for theirs in ("BrandNav", "ManagerNav"):
        assert f"<{theirs}" in shared_nav, theirs
        assert "<PlacesBar" in read("src", "components", f"{theirs}.jsx")


def test_the_two_link_lists_agree():
    """`lib/siteNav.js` holds the marketing menu and the shared navbar keeps
    its own copy, because editing the shared one was out of scope. Two copies
    is exactly how one of them ends up pointing at a page that moved."""
    site = read("src", "lib", "siteNav.js")
    nav = read("src", "components", "Navbar.jsx")
    block = site[site.index("export const MARKETING_LINKS") :]
    block = block[: block.index("];")]
    for to, label in re.findall(r'to: "([^"]+)", label: "([^"]+)"', block):
        assert f'to: "{to}"' in nav, to
        assert f'label: "{label}"' in nav, label


def test_the_marketing_footer_names_terms_privacy_and_a_human():
    footer = read("src", "components", "marketing", "MarketingFooter.jsx")
    assert "CONTACT_EMAIL" in footer and "WHATSAPP_HREF" in footer
    assert "FOOTER_COLUMNS" in footer
    site = read("src", "lib", "siteNav.js")
    assert '"/terms"' in site and '"/privacy"' in site


def test_no_public_page_writes_its_own_shadow():
    """The one soft shadow is `.app-card`'s. A `shadow-*` at a call site is a
    second one."""
    marketing = FRONTEND.joinpath("src", "components", "marketing")
    for path in list(marketing.glob("*.js*")) + [FRONTEND.joinpath(*p) for p in PAGES.values()]:
        text = re.sub(r"//.*", "", path.read_text())
        found = re.findall(r"shadow-\[[^\]]+\]|\bshadow-(?:sm|md|lg|xl|2xl)\b", text)
        assert not found, f"{path.name}: {found}"


def test_the_proof_strip_reserves_its_height_while_loading():
    """It used to render nothing until the figures landed and then appear,
    pushing every section below it down — measured at 0.0798 CLS on home, the
    entire layout-shift budget of the page in one event. Reserved, it is
    0.0002."""
    src = read("src", "components", "marketing", "ProofStrip.jsx")
    assert "const RESERVED" in src
    assert "if (stats === null)" in src
    # Both widths, because the figures wrap below `md` and a single value was
    # wrong by 52px on a phone.
    assert "md:min-h-" in src

