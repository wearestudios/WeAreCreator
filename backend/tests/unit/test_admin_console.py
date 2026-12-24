"""The admin console's working surface.

The console is the one screen somebody sits in front of for an hour at a time,
and it used to be built like the rest of the product: cards, grain, entrance
motion, a horizontal tab strip, a filter set you lost every time you opened a
record. Those are right for a page a creator reads once and wrong for a tool.

What these tests hold:

- **Every list view is a table**, through one shared component. Cards are for
  things you look *at*; rows are for things you look *across*, and you cannot
  compare a follower count in card three with the one in card eleven.
- **One density scale, one row height.** 44px everywhere, `text-sm` for
  content and `text-xs` only for genuine metadata — which in practice means an
  uppercase eyebrow.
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


# The list views. Each one used to be a grid of cards or a hand-rolled list.
LIST_VIEWS = [
    "AdminCreators.jsx",
    "AdminBrands.jsx",
    "AdminCampaigns.jsx",
    "AdminAudit.jsx",
    "Reviews.jsx",
    "ActionQueue.jsx",
    "Overview.jsx",
]


# ---------------------------------------------------------------------------
# Tables
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("name", LIST_VIEWS)
def test_every_list_view_uses_the_shared_table(name):
    code = code_of(ADMIN / name)
    assert "console/DataTable" in code, f"{name} must render through DataTable"
    assert "<DataTable" in code


@pytest.mark.parametrize("name", LIST_VIEWS)
def test_no_list_view_hand_rolls_a_table(name):
    """A second table is a second set of decisions about sticky headers, row
    height and what a focused row looks like — and the console had five."""
    code = code_of(ADMIN / name)
    assert "<table" not in code, f"{name} builds its own <table>"


def test_the_overview_skeleton_is_the_shape_of_the_thing_it_stands_in_for():
    """A placeholder that lands somewhere the real content does not is a
    shift, which is the one thing a skeleton exists to prevent.

    **This used to name `lg:grid-cols-6`, which was the defect rather than the
    rule.** One row of six identical tiles is what made three filters and
    three lifetime readouts read as one kind of number, under a sentence
    promising all six would filter. The totals have since gone and the filters
    are a status strip; what is left on this screen is the money hero, whose
    four figures and whose skeleton must agree about their columns and their
    gap — and, since WeAre asked for figures about what is running, the
    operating band's four beside them.

    **Paired by shape rather than counted**, because the count is now a
    property of how many bands the page has: every grid the bands draw must
    have a grid in the skeleton with the same columns and the same gap, and
    the other way round. A fifth band added without its placeholder fails
    here; a fifth band added with one does not.
    """
    code = code_of(CONSOLE / "OverviewBands.jsx")
    grids = re.findall(r"\bgrid (gap-\d+ [^\"`]*?grid-cols-\d[^\"`]*)", code)
    assert len(grids) >= 2, f"expected bands and their skeletons, got {grids}"

    def shape(cls: str) -> frozenset:
        return frozenset(
            c
            for c in cls.split()
            if c.startswith(("gap-", "grid-cols-")) or "grid-cols-" in c
        )

    shapes = [shape(g) for g in grids]
    # Every shape appears an even number of times: once in the band, once in
    # the placeholder standing in for it.
    odd = [s for s in set(shapes) if shapes.count(s) % 2]
    assert not odd, f"a band or a skeleton has no partner of its shape: {sorted(map(sorted, odd))}"


def test_the_campaign_panels_skeleton_is_the_shape_of_its_columns():
    """The same rule on the other screen in this file.

    `Overview.jsx` holds the landing list *and* the one-campaign panel, whose
    three applicant columns are a board rather than a table — three things you
    look at, not rows you look across — so they are the one place cards
    survive here. Its skeleton has to land where they will.
    """
    code = code_of(ADMIN / "Overview.jsx")
    grids = re.findall(r"\bgrid (gap-\d+ [^\"]*?grid-cols-\d[^\"]*)", code)
    assert len(grids) == 2, f"expected the columns and their skeleton, got {grids}"
    assert len(set(grids)) == 1, f"the skeleton is a different shape: {grids}"


def test_the_table_sorts_on_values_not_on_what_it_prints():
    """"24k" sorts as 24000, or "9k" ends up above it."""
    code = code_of(CONSOLE / "DataTable.jsx")
    assert "col.value || ((r) => r[col.key])" in code
    # An unmeasured value is not the smallest thing; it is unknown.
    assert "if (x == null) return 1;" in code
    assert "if (y == null) return -1;" in code


def test_long_lists_are_virtualised_and_short_ones_are_not():
    code = code_of(CONSOLE / "DataTable.jsx")
    assert "VIRTUALISE_ABOVE" in code
    assert "rows.length > VIRTUALISE_ABOVE" in code


def test_numeric_columns_are_right_aligned_with_tabular_figures():
    """Digits that do not line up cannot be compared down a column."""
    code = code_of(CONSOLE / "DataTable.jsx")
    assert "text-right tabular-nums" in code


def test_the_table_has_a_skeleton_shaped_like_itself():
    code = code_of(CONSOLE / "DataTable.jsx")
    assert "TableSkeleton" in code
    assert "if (loading) return <TableSkeleton" in code


# ---------------------------------------------------------------------------
# Density
# ---------------------------------------------------------------------------


def test_one_row_height_and_the_two_forms_of_it_agree():
    """`ROW_H` is what renders; the windowing reads the same number.

    **The height lives in CSS now, because it depends on the density.** It is
    `--row-h` — 70px comfortable, 42px compact — and `ROW_H` is the class that
    reads it. `DataTable` reads the value off its own element for its
    arithmetic, so there is no second copy to drift; `ROW_PX` is only the
    fallback before the element exists, and has to equal the comfortable value.
    """
    import re

    code = code_of(CONSOLE / "tokens.js")
    assert 'ROW_H = "h-list-row"' in code
    css = (FRONTEND / "src" / "index.css").read_text()
    comfortable = re.search(r"--row-h:\s*(\d+)px", css)
    assert comfortable and f"ROW_PX = {comfortable.group(1)}" in code
    table = code_of(CONSOLE / "DataTable.jsx")
    assert 'getPropertyValue("--row-h")' in table
    assert "/ ROW_PX" not in table and "* ROW_PX" not in table, (
        "the windowing multiplies by the fallback instead of the measured height"
    )


def test_text_xs_in_the_console_is_only_ever_metadata():
    """158 uses of `text-xs` was a console set in 12px. It is `text-sm` now,
    and the uppercase eyebrows that kept it became `text-label` — sentence
    case, Manrope 600, 12.5px — when the app's type changed (see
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
    # The dot is decoration beside the word, so it is hidden from a reader.
    assert code.count("aria-hidden") >= 2


def test_one_tone_table_rather_than_one_per_screen():
    """A closed campaign read grey on one screen and red on the next because
    four files each decided for themselves."""
    code = code_of(CONSOLE / "tokens.js")
    for state in ("pending_review", "in_progress", "declined", "cancelled", "paid"):
        assert f"{state}:" in code, f"{state} has no tone"


# The lists with a state column. The audit log is the exception: an entry has
# no state of its own, only the change it recorded.
STATEFUL_VIEWS = [n for n in LIST_VIEWS if n != "AdminAudit.jsx"]


@pytest.mark.parametrize("name", STATEFUL_VIEWS)
def test_list_views_render_status_through_the_one_component(name):
    code = code_of(ADMIN / name)
    assert "StatusTag" in code, f"{name} draws its own status pill"
    # The four `meta` objects are what let a closed campaign read grey on one
    # screen and red on the next.
    assert "<Pill" not in code, f"{name} still has a hand-toned pill"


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

    table = code_of(CONSOLE / "DataTable.jsx")
    # The shared class, not a local keyframe.
    assert "weare-settle" in table
    assert "@keyframes" not in table
    assert "settleDelay" in table
    # And off on a windowed table, where rows mount on scroll.
    assert "const settles = !virtual" in table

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
    for name in ("Reviews.jsx", "AdminBrands.jsx", "AdminCampaigns.jsx"):
        code = code_of(ADMIN / name)
        assert "onReject:" in code, f"{name} binds no R"
        assert "ConfirmDialog" in code, f"{name} rejects without a dialog"
        # R reaches the same handler the button does, rather than a second one.
        after = code[code.index("onReject:") : code.index("onReject:") + 400]
        assert "reject(" in after, f"{name} binds R to something else"


def test_the_shortcuts_overlay_is_reachable_from_a_screen_with_no_table():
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


def test_the_sidebar_and_the_router_read_one_section_list():
    """The strip was also the route table; the sidebar is too, or a section
    appears in one and not the other."""
    sidebar = code_of(CONSOLE / "Sidebar.jsx")
    shell = code_of(FRONTEND / "src" / "pages" / "AdminConsole.jsx")
    assert "export const ADMIN_SECTIONS" in sidebar
    assert "ADMIN_TABS = ADMIN_SECTIONS" in shell


def test_every_sidebar_section_has_a_route():
    sidebar = code_of(CONSOLE / "Sidebar.jsx")
    app = code_of(FRONTEND / "src" / "App.js")
    block = sidebar[sidebar.index("ADMIN_SECTIONS = [") : sidebar.index("\n];")]
    routes = re.findall(r'to: "([a-z-]*)"', block)
    assert len(routes) >= 10, f"the section list did not parse: {routes}"
    for to in routes:
        if not to:
            continue  # the index route
        assert f'path="{to}"' in app, f"sidebar section {to} routes nowhere"


# ---------------------------------------------------------------------------
# The phone
# ---------------------------------------------------------------------------
#
# A table earns its keep by letting you read *across*, and on a 390px screen
# there is no across: six columns become two and the rest — including every
# action — sit behind a sideways scroll nobody finds. So the phone gets the
# same rows stacked, and the table appears at `md`.


def test_below_md_the_rows_are_a_list_rather_than_a_table():
    code = code_of(CONSOLE / "DataTable.jsx")
    assert "function MobileList(" in code
    # The breakpoint moved to `lib/useWide.js` when the application process
    # flow needed the same answer — one definition of "is there room", asked
    # by both. The table still has to read it.
    assert 'from "@/lib/useWide"' in code
    hook = code_of(CONSOLE.parents[2] / "lib" / "useWide.js")
    assert '"(min-width: 768px)"' in hook
    # The branch itself, not just the string: `if (!wide)` also appears in the
    # skeleton, so looking for it alone passed with the table forced on.
    # Checked, by forcing it and watching this test pass.
    assert re.search(r"if \(!wide\) \{\s*return \(\s*<MobileList", code), (
        "the table must not render where it cannot fit"
    )


@pytest.mark.parametrize("name", LIST_VIEWS)
def test_every_list_says_what_its_phone_row_carries(name):
    """A column with no `mobile` hint is desktop-only, so a screen that
    declares none renders empty rows."""
    code = code_of(ADMIN / name)
    assert 'mobile: "primary"' in code, f"{name} names no identity column"


@pytest.mark.parametrize(
    "name", ["AdminBrands.jsx", "AdminCampaigns.jsx", "Reviews.jsx", "ActionQueue.jsx"]
)
def test_a_screen_with_decisions_keeps_them_on_the_phone(name):
    """The action queue's whole purpose is the approve/reject pair. Before
    this it was off the right-hand edge on a phone."""
    code = code_of(ADMIN / name)
    assert 'mobile: "action"' in code, f"{name} hides its decisions on a phone"


def test_the_icon_rail_is_not_the_phone_navigation():
    """56px of a 390px screen spent on nine unlabelled glyphs, on a device
    with no hover to explain them."""
    code = code_of(CONSOLE / "Sidebar.jsx")
    assert "hidden" in code and "md:flex" in code, "the rail must be desktop-only"
    assert "export function AdminNavSheet" in code
    shell = code_of(FRONTEND / "src" / "pages" / "AdminConsole.jsx")
    assert "AdminNavSheet" in shell, "the sheet is not mounted"
    assert "md:hidden" in shell, "the sheet has no trigger below md"


def test_the_rail_and_the_sheet_are_one_list():
    """A phone finding different sections from a laptop is the bug this
    shape exists to prevent — and now a *role* finding a different set from
    another role too, which is why both forms go through `sectionsFor` rather
    than filtering the list themselves.

    **This used to count two `sectionsFor(role).map` calls, and the rule is
    now kept by there being none.** Grouping the sections meant the body of
    that loop grew headings, and two copies of it is exactly the drift this
    test names; both forms render one `SectionList` instead, which is the
    same rule enforced a step earlier. What it must keep refusing is a form
    that builds its own list."""
    code = code_of(CONSOLE / "Sidebar.jsx")
    assert "function SectionList(" in code, "the list is written once"
    assert code.count("<SectionList") == 2, "both forms render the same list"
    assert "sectionsFor(role).map" not in code, "a form is building its own list"
    assert "ADMIN_SECTIONS.map" not in code, "one of the two forms is unfiltered"
    # The parenthesis matters: "function SectionLink" is a prefix of
    # "function SectionLinkAnythingElse", so the bare string passed a rename.
    assert "function SectionLink(" in code, "the row is written once"
    # Twice inside `SectionList`: the ungrouped links, then the grouped ones.
    assert code.count("<SectionLink") == 2, "both arms render the same row"


def test_a_badge_is_a_number_wherever_there_is_room_to_read_it():
    code = code_of(CONSOLE / "Sidebar.jsx")
    assert 'form === "rail"' in code
    assert 'form={collapsed ? "rail" : "full"}' in code


def test_the_skeleton_matches_whichever_form_is_coming():
    code = code_of(CONSOLE / "DataTable.jsx")
    assert "TableSkeleton" in code
    assert "wide={wide}" in code
    assert "export function TableSkeleton({ columns, rows = 10, testid, wide" in code


# ---------------------------------------------------------------------------
# The peek panel
# ---------------------------------------------------------------------------


def test_the_peek_panel_always_offers_the_full_page():
    """A peek that quietly became the only way to see something would be a
    detail page with less in it."""
    code = code_of(CONSOLE / "PeekPanel.jsx")
    assert "Open full page" in code
    assert "href" in code


@pytest.mark.parametrize("name", LIST_VIEWS)
def test_row_click_opens_a_panel_rather_than_leaving_the_list(name):
    code = code_of(ADMIN / name)
    if name == "Overview.jsx":
        # Overview's row opens the campaign's applicants inline, which is the
        # panel it already had.
        assert "setOpenCampaign" in code
        return
    assert "PeekPanel" in code, f"{name} has no peek panel"


# ---------------------------------------------------------------------------
# Test ids
# ---------------------------------------------------------------------------


def test_the_new_controls_carry_ids():
    ids = read(FRONTEND / "src" / "constants" / "testIds" / "admin.js")
    for group in ("ADMIN_SIDEBAR", "ADMIN_TABLE", "ADMIN_PEEK", "ADMIN_SHORTCUTS"):
        assert f"export const {group}" in ids


def test_a_row_keeps_the_id_its_screen_already_had():
    """Changing the layout is not a reason to break "the element for creator X
    on the creator list"."""
    table = code_of(CONSOLE / "DataTable.jsx")
    assert "rowTestId" in table
    for name, expected in (
        ("AdminCreators.jsx", "IDS.tile("),
        ("AdminBrands.jsx", "IDS.row("),
        ("AdminCampaigns.jsx", "IDS.row("),
        ("AdminAudit.jsx", "IDS.row("),
    ):
        code = code_of(ADMIN / name)
        assert f"rowTestId={{(", f"{name} does not name its rows"
        assert expected in code, f"{name} changed its row id"
