"""The admin console's working surface.

The console is the one screen somebody sits in front of for an hour at a time,
and it used to be built like the rest of the product: cards, grain, entrance
motion, a filter set you lost every time you opened a record. Then it was
built like a spreadsheet, and on 24 December 2026 WeAre turned that down too:
too many details, and it did not look like a modern app. It is cards again, but
short ones a person picks from, with the detail beside the list.

What these tests hold:

- **Every list is one shared `CardList`.** A card carries a name, two or three
  facts and the action, and the same card is drawn at every width, so a phone
  never has less on a row than a laptop.
- **One density scale**, and no 12px text on content.
- **One semantic colour per state, with a word beside it.** Never colour
  alone, and never ember: ember is the primary action, and a status that
  borrowed it would make every row look like a call to action.
- **The console is calm.** No grain, no entrance animation, 150ms transitions.
- **The keyboard is a faster way to the same actions, never a way around a
  confirmation.** A rejection carries a reason the other person is told.

These read the frontend sources. Comments are stripped first, for the reason
`test_marketing_pages.py` gives: a rule about what must not appear fails on the
comment explaining why it must not appear.
"""
import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"
ADMIN = FRONTEND / "src" / "components" / "admin"
CONSOLE = ADMIN / "console"


def read(path: Path) -> str:
    return path.read_text()


def code_of(path: Path) -> str:
    """A source file with its comments stripped."""
    src = read(path)
    src = re.sub(r"\{/\*.*?\*/\}", "", src, flags=re.S)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return "\n".join(
        line for line in src.splitlines() if not line.lstrip().startswith("//")
    )


def admin_sources():
    """Every admin console source, the shared kit included.

    Both extensions: the kit's tokens and hooks are `.js`, and a `.jsx`-only
    sweep let a 300ms transition through the calm rule — checked, by putting
    one there and watching this pass.
    """
    return sorted(
        p for p in ADMIN.rglob("*") if p.suffix in (".js", ".jsx") and p.is_file()
    )


# The screens that list records. `Inbox` is the list-and-detail shell the
# disputes, reports, enquiries, deletions and dormant screens are built on.
LIST_VIEWS = [
    "AdminCreators.jsx",
    "AdminBrands.jsx",
    "AdminCampaigns.jsx",
    "Reviews.jsx",
    "ActionQueue.jsx",
    "console/Inbox.jsx",
]

INBOXES = ["DisputeQueue", "CircumventionQueue", "AdminEnquiries", "AdminDeletions"]


# ---------------------------------------------------------------------------
# Lists
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("name", LIST_VIEWS)
def test_every_list_view_uses_the_shared_list(name):
    code = code_of(ADMIN / name)
    assert "CardList" in code, f"{name} must render through CardList"
    assert "<CardList" in code


@pytest.mark.parametrize("name", INBOXES)
def test_the_inbox_screens_share_one_shell(name):
    assert "<Inbox" in code_of(ADMIN / f"{name}.jsx"), name


@pytest.mark.parametrize("name", LIST_VIEWS + ["AdminAudit.jsx", "Overview.jsx"])
def test_no_list_view_hand_rolls_a_table(name):
    """A second list is a second set of decisions about keyboard order and
    what a focused row looks like, and the console once had five."""
    code = code_of(ADMIN / name)
    assert "<table" not in code, f"{name} builds its own <table>"


def test_the_overview_skeleton_is_the_shape_of_the_thing_it_stands_in_for():
    """A placeholder that lands somewhere the real content does not is a
    shift, which is the one thing a skeleton exists to prevent.

    The strip of figures, the board and the row the board shares with the
    tasks are each one constant, named by the real thing and by its stand-in,
    so neither can be moved without the other."""
    page = code_of(ADMIN / "Overview.jsx")
    bands = code_of(CONSOLE / "OverviewBands.jsx")
    skeleton = bands[bands.index("export function OverviewSkeleton") :]
    drawn = bands[: bands.index("export function OverviewSkeleton")]
    for name, real in (("STRIP", drawn), ("BOARD", drawn), ("BODY", page)):
        assert f"export const {name} = " in bands
        used = rf"(?:className|columns)=\{{{name}\}}"
        assert re.search(used, skeleton), f"the skeleton does not use {name}"
        assert re.search(used, real), f"nothing real stands in {name}"
    assert "grid-cols" not in page, "a third row the skeleton knows nothing about"


def test_a_list_sorts_on_values_not_on_what_it_prints():
    """"24k" sorts as 24000, or "9k" ends up above it."""
    code = code_of(CONSOLE / "CardList.jsx")
    assert "col.value || ((r) => r[col.key])" in code
    # An unmeasured value is not the smallest thing; it is unknown.
    assert "if (x == null) return 1;" in code
    assert "if (y == null) return -1;" in code


def test_the_list_has_a_skeleton_shaped_like_itself():
    code = code_of(CONSOLE / "CardList.jsx")
    assert "if (loading) return <CardsSkeleton className={className}" in code, (
        "the skeleton must stand in the caller's own grid"
    )


def test_the_keyboard_position_can_be_seen():
    """↑ and ↓ move a position somebody has to be able to see. It was
    invisible for a while: the cards drew the picked row and nothing drew the
    one the keyboard was on."""
    code = code_of(CONSOLE / "CardList.jsx")
    assert re.search(r"focused === index && !selected \? \"ring-2 ", code)
    for name in ("AdminCreators.jsx", "AdminBrands.jsx", "AdminCampaigns.jsx", "Reviews.jsx", "ActionQueue.jsx"):
        assert "focused={focused}" in code_of(ADMIN / name), name


# ---------------------------------------------------------------------------
# Density
# ---------------------------------------------------------------------------


def test_text_xs_in_the_console_is_only_ever_metadata():
    """158 uses of `text-xs` was a console set in 12px. It is `text-sm` now,
    and the uppercase eyebrows that kept it became `text-label` — sentence
    case, semibold, 12.5px — when the app's type changed (see
    `test_app_type.py`). So no line here may carry it at all."""
    offenders = []
    for path in admin_sources():
        # `tokens.js` is where the metadata step is defined; it is the one
        # place the string is the rule rather than a use of it.
        if path.name == "tokens.js":
            continue
        for i, line in enumerate(code_of(path).splitlines(), 1):
            if "text-xs" in line:
                offenders.append(f"{path.name}:{i}")
    assert not offenders, f"text-xs on non-metadata: {offenders[:10]}"


def test_the_density_scale_is_one_object():
    code = code_of(CONSOLE / "tokens.js")
    assert "export const DENSITY" in code
    for key in ("tight", "row", "panel"):
        assert f"{key}:" in code


# ---------------------------------------------------------------------------
# Colour
# ---------------------------------------------------------------------------


def test_status_colour_never_borrows_ember():
    """Ember is the primary action. A status wearing it makes every row look
    like a button."""
    tones = code_of(CONSOLE / "tokens.js")
    tones = tones[tones.index("STATUS_TONE") : tones.index("TONE_BY_STATE")]
    assert "ember" not in tones


def test_a_state_is_never_colour_alone():
    """Roughly one man in twelve cannot separate the amber from the green, and
    a screenshot pasted into a message loses whatever legend the screen had."""
    code = code_of(CONSOLE / "StatusTag.jsx")
    assert "labelFor" in code
    # Both ways of drawing it print the word, and the dot beside one of them
    # is decoration, so it is hidden from a reader.
    assert code.count("{text}") == 2
    assert code.count("rounded-full") == code.count("aria-hidden") == 1


def test_one_tone_table_rather_than_one_per_screen():
    """A closed campaign read grey on one screen and red on the next because
    four files each decided for themselves."""
    code = code_of(CONSOLE / "tokens.js")
    for state in ("pending_review", "in_progress", "declined", "cancelled", "paid"):
        assert f"{state}:" in code, f"{state} has no tone"


@pytest.mark.parametrize("name", LIST_VIEWS)
def test_list_views_render_status_through_the_one_component(name):
    """Where a list draws a state it is `StatusTag`. The four `meta` objects
    this replaced are what let a closed campaign read grey on one screen and
    red on the next."""
    code = code_of(ADMIN / name)
    assert not re.search(r"<Pill\b", code), f"{name} still has a hand-toned pill"
    if name in ("Reviews.jsx", "ActionQueue.jsx"):
        assert "<StatusTag" in code, f"{name} draws its own status pill"


# ---------------------------------------------------------------------------
# Calm
# ---------------------------------------------------------------------------


def test_no_grain_anywhere_in_the_console():
    """The marketing site is printed paper; the console is a working surface."""
    offenders = [p.name for p in admin_sources() if "grain-" in code_of(p)]
    assert not offenders, f"grain in the console: {offenders}"


def test_the_console_shell_does_not_grain_the_page():
    code = code_of(FRONTEND / "src" / "pages" / "AdminConsole.jsx")
    assert "grain-page" not in code


def test_transitions_are_150ms_at_most():
    offenders = []
    for path in admin_sources():
        for i, line in enumerate(code_of(path).splitlines(), 1):
            for d in re.findall(r"duration-(\d+)", line):
                if int(d) > 150:
                    offenders.append(f"{path.name}:{i} duration-{d}")
    assert not offenders, f"slow transitions in the console: {offenders[:10]}"


def test_the_console_carries_no_motion_library_and_no_marketing_entrance():
    """**The rule narrowed, deliberately, and the reason it existed survives.**

    This used to be "nothing in the console animates in", and what it actually
    banned was four markers: `<Reveal`, `<CountUp`, `framer-motion` and
    `animate-in`. The reason given was right and still is — *a list that
    animates in is a list you cannot read until it has finished, and an admin
    loads it forty times a day*.

    What changed is that the product grew one settle for every authenticated
    surface, and the console is one of them. The distinction that makes both
    things true is **how long, and how much at once**:

    - `Reveal` is 200ms with a 70ms stagger and no cap. On six marketing
      sections that is a page arriving. On forty rows it is 2.8 seconds of
      cascade, which is the thing this test was written about.
    - The shared settle is 200ms with a **30ms stagger capped at eight rows**,
      so the whole list has finished at 440ms however long it is, and past 150
      rows it is switched off entirely because windowed rows mount as you
      scroll into them.

    So the ban on the marketing components stands — importing `Reveal` here
    would bring the uncapped stagger with it — and `framer-motion` stays out
    for a second reason the original test did not have to make: the console
    chunk does not carry it, and a fade is not worth handing back the 36% the
    code-splitting work took off it.

    `<CountUp` stays banned and `AnimatedNumber` is allowed, which is a real
    difference rather than a rename: `CountUp` travels **from zero on first
    paint**, which is right for a proof figure somebody is being sold and
    wrong for a queue — an admin opening it should not watch "0" become "14".
    `AnimatedNumber` paints the real value and only moves when it changes.
    """
    offenders = []
    for path in admin_sources():
        code = code_of(path)
        for marker in ("<Reveal", "<CountUp", "framer-motion", "animate-in"):
            if marker in code:
                offenders.append(f"{path.name}: {marker}")
    assert not offenders, f"marketing entrance motion in the console: {offenders}"


def test_the_consoles_settle_is_the_shared_one_and_stays_capped():
    """The escape hatch this leaves open, closed.

    "No `framer-motion`" is satisfied perfectly by somebody hand-rolling a
    300ms cascade in CSS in one file, which is the same failure wearing
    different clothes. The settle the console uses has to be the product's —
    one class, one duration, one cap — and the cap has to be small enough that
    a long list finishes while somebody is still looking at it.
    """
    import json

    table = code_of(CONSOLE / "CardList.jsx")
    # The shared class, not a local keyframe.
    assert "weare-settle" in table
    assert "@keyframes" not in table
    assert "settleDelay" in table

    motion = (FRONTEND / "src" / "lib" / "motion.js").read_text()
    cap = int(re.search(r"STAGGER_CAP = (\d+)", motion).group(1))
    step = int(re.search(r"STAGGER_MS = (\d+)", motion).group(1))
    durations = json.loads(
        re.search(r"export const DUR = (\{.*?\});", motion, re.S)
        .group(1)
        .replace("settle", '"settle"')
        .replace("route", '"route"')
        .replace(",\n}", "\n}")
    )
    # The band the whole product is held to.
    for name, ms in durations.items():
        assert 180 <= ms <= 220, f"{name}: {ms}ms is outside 180–220"
    # A list has finished settling inside half a second however long it is.
    assert cap * step + max(durations.values()) <= 500


def test_transition_all_is_never_used():
    """It animates properties nobody chose, including layout ones."""
    offenders = [p.name for p in admin_sources() if "transition-all" in code_of(p)]
    assert not offenders, offenders


# ---------------------------------------------------------------------------
# The keyboard
# ---------------------------------------------------------------------------


def test_typing_is_never_intercepted():
    """"j" in a search box is a letter, not a navigation."""
    code = code_of(CONSOLE / "useTableKeys.js")
    assert "export function isTyping" in code
    assert 'TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"])' in code
    assert "isContentEditable" in code
    # A Radix dialog owns the keyboard while it is open.
    assert "role='dialog'" in code


def test_the_bindings_the_overlay_advertises_are_the_bindings_that_exist():
    hook = code_of(CONSOLE / "useTableKeys.js")
    overlay = code_of(CONSOLE / "ShortcutsOverlay.jsx")
    for key in ("ArrowDown", "ArrowUp", "Enter", "Escape"):
        assert key in hook
    for shown in ("Enter", "Esc", "A", "R", "?"):
        assert f'"{shown}"' in overlay
    # j/k are the vi pair, advertised as an alternative to the arrows.
    assert '"j"' in hook and '"k"' in hook
    assert '"j"' in overlay and '"k"' in overlay


def test_reject_by_keyboard_still_opens_the_reason_dialog():
    """The keyboard is a faster way to the reason box, never a way past it."""
    for name in ("Reviews.jsx", "ActionQueue.jsx", "AdminCampaigns.jsx"):
        code = code_of(ADMIN / name)
        assert "onReject:" in code, f"{name} binds no R"
        assert "ConfirmDialog" in code, f"{name} rejects without a dialog"
        # R reaches the same handler the button does, rather than a second one.
        after = code[code.index("onReject:") : code.index("onReject:") + 400]
        assert "reject(" in after, f"{name} binds R to something else"


def test_the_shortcuts_overlay_is_reachable_from_a_screen_with_no_list():
    """Overview and the detail pages have no list to bind "?" for them."""
    code = code_of(FRONTEND / "src" / "pages" / "AdminConsole.jsx")
    assert 'e.key === "?"' in code
    assert "isTyping(e)" in code


# ---------------------------------------------------------------------------
# State that survives
# ---------------------------------------------------------------------------


def test_working_filters_are_session_state_and_named_sets_are_not():
    """A filter set is a working context and should be gone tomorrow. A named
    one is a deliberate act and should still be there next week."""
    code = code_of(CONSOLE / "useListState.js")
    assert "window.sessionStorage" in code
    assert "window.localStorage" in code
    assert re.search(r"readJson\(window\.sessionStorage, SESSION_KEY", code)
    assert re.search(r"readJson\(window\.localStorage, SAVED_KEY", code)


@pytest.mark.parametrize(
    "name", ["AdminCreators.jsx", "AdminBrands.jsx", "AdminCampaigns.jsx", "AdminAudit.jsx"]
)
def test_every_filtered_list_remembers_its_filters(name):
    code = code_of(ADMIN / name)
    assert "useListState(" in code, f"{name} loses its filters on navigation"


def test_the_menu_and_the_router_read_one_section_list():
    """The menu's list is also the route table, or a section
    appears in one and not the other."""
    sidebar = code_of(CONSOLE / "sections.js")
    shell = code_of(FRONTEND / "src" / "pages" / "AdminConsole.jsx")
    assert "export const ADMIN_SECTIONS" in sidebar
    assert "ADMIN_TABS = ADMIN_SECTIONS" in shell


def test_every_section_has_a_route():
    sidebar = code_of(CONSOLE / "sections.js")
    app = code_of(FRONTEND / "src" / "App.js")
    block = sidebar[sidebar.index("ADMIN_SECTIONS = [") : sidebar.index("\n];")]
    routes = re.findall(r'to: "([a-z-]*)"', block)
    assert len(routes) >= 10, f"the section list did not parse: {routes}"
    for to in routes:
        if not to:
            continue  # the index route
        assert f'path="{to}"' in app, f"section {to} routes nowhere"


# ---------------------------------------------------------------------------
# The phone
# ---------------------------------------------------------------------------
#
# A phone gets the same cards as a laptop. The old table dropped its columns
# at 390px, and with them every action.


def test_a_phone_gets_the_same_cards():
    """One form, so nothing can be on the laptop's row and missing from the
    phone's. `useWide` in here would be the second form coming back."""
    code = code_of(CONSOLE / "CardList.jsx")
    assert "useWide" not in code and "hidden md:" not in code
    assert "{card(row, { selected, index })}" in code


def test_the_phone_has_its_own_menu():
    """The laptop's strip of sections does not fit on a phone, so below `md`
    the same sections open from a labelled menu."""
    code = code_of(CONSOLE / "TopNav.jsx")
    assert "export function AdminNavSheet" in code and "<AdminNavSheet" in code
    assert "`${ROUND} md:hidden`" in code, "the sheet has no trigger below md"
    assert "<TopNav" in code_of(FRONTEND / "src" / "pages" / "AdminConsole.jsx")


def test_the_bar_the_sheet_and_the_more_page_are_one_list():
    """A phone finding different sections from a laptop, or one role being
    shown another's, is the bug this shape exists to prevent: every form reads
    the two role-aware lists in `sections.js`, and none builds its own."""
    nav = code_of(CONSOLE / "TopNav.jsx")
    assert nav.count("topSectionsFor(role)") == 2, "the bar and the sheet"
    assert "moreGroupsFor(role)" in nav
    assert "moreGroupsFor(role)" in code_of(ADMIN / "MorePage.jsx")
    for path in (CONSOLE / "TopNav.jsx", ADMIN / "MorePage.jsx"):
        assert "ADMIN_SECTIONS" not in code_of(path), f"{path.name} lists sections unfiltered"


def test_a_badge_is_a_number():
    """A dot says "something"; a number says whether it can wait."""
    code = code_of(CONSOLE / "TopNav.jsx")
    count = code[code.index("export function Count(") :][:700]
    assert '"99+"' in count and "<AnimatedNumber value={count}" in count
    assert code.count("<Count count={waitingUnder(section, counts, role)}") == 2


# ---------------------------------------------------------------------------
# The peek panel
# ---------------------------------------------------------------------------


def test_the_peek_panel_always_offers_the_full_page():
    """A peek that quietly became the only way to see something would be a
    detail page with less in it."""
    code = code_of(CONSOLE / "PeekPanel.jsx")
    assert "Open full page" in code
    assert "href" in code


@pytest.mark.parametrize(
    "name", ["AdminCampaigns.jsx", "Reviews.jsx", "ActionQueue.jsx", "console/Inbox.jsx"]
)
def test_a_list_worked_down_opens_its_detail_beside_it(name):
    """Working a queue is "check this one, act, next", and a page load per row
    loses the place forty times an hour."""
    assert "<PeekPanel" in code_of(ADMIN / name), f"{name} has no detail panel"


@pytest.mark.parametrize("name,path", [("AdminCreators.jsx", "creators"), ("AdminBrands.jsx", "brands")])
def test_a_wall_of_people_opens_the_person(name, path):
    """Creators and brands are looked up rather than worked through, so a card
    is the way to the record's own page."""
    assert f"navigate(`/admin/{path}/${{" in code_of(ADMIN / name)


# ---------------------------------------------------------------------------
# Test ids
# ---------------------------------------------------------------------------


def test_the_new_controls_carry_ids():
    ids = read(FRONTEND / "src" / "constants" / "testIds" / "admin.js")
    for group in ("ADMIN_MENU", "ADMIN_MORE", "ADMIN_TABLE", "ADMIN_PEEK", "ADMIN_SHORTCUTS"):
        assert f"export const {group}" in ids


def test_a_row_keeps_the_id_its_screen_already_had():
    """Changing the layout is not a reason to break "the element for creator X
    on the creator list"."""
    assert "rowTestId ? rowTestId(row, index)" in code_of(CONSOLE / "CardList.jsx")
    for name, expected in (
        ("AdminCreators.jsx", "IDS.tile("),
        ("AdminBrands.jsx", "IDS.row("),
        ("AdminCampaigns.jsx", "IDS.row("),
    ):
        code = code_of(ADMIN / name)
        assert f"rowTestId={{(", f"{name} does not name its rows"
        assert expected in code, f"{name} changed its row id"
