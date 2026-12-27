"""The creator's home, My work and Payments, after the redesign.

Home answers one question: what is next. One card carries the one button that
moves it, two tiles say what is being paid and what there is to pitch for, and
below them only what is waiting on this creator. The work itself, the pitches
and the ledger each have a screen of their own, one tap away.

These are source pins on the frontend, the same way the design-foundation
tests work: they hold the decisions. The rendered behaviour was checked by
driving the built pages in a browser at 390 and 1440.
"""
import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
PAGES = ("CreatorHome.jsx", "CreatorWork.jsx", "CreatorPayments.jsx")


def read(*parts):
    return FRONTEND.joinpath(*parts).read_text()


def home():
    src = read("pages", "CreatorHome.jsx")
    return src[src.index("export default function CreatorHome"):]


# --- Home --------------------------------------------------------------------


def test_home_leads_with_the_situation_then_what_is_next():
    """A blocked account is not a section, it is the situation, so the banners
    come before the card. Everything else comes after it."""
    src = home()
    order = [src.index(tag) for tag in (
        "<StatusBanners", "<Focus ", "<Tile", "IDS.needs", "<Completeness")]
    assert order == sorted(order)


def test_there_is_one_card_with_one_button():
    src = read("pages", "CreatorHome.jsx")
    assert home().count("<Focus ") == 1
    # The second is what the times fall back to when there are none to show:
    # one or the other is drawn, never both.
    assert src.count("<FocusAction ") == 2
    assert "fallback={<FocusAction focus={focus} />}" in src


def test_a_time_can_be_booked_on_the_home_card():
    """Through the picker's own list and its own request, so the card can never
    offer a time the picker would not, and the button says what it books."""
    quick = read("components", "creator", "QuickTimes.jsx")
    assert 'import { bookTime, timesFrom } from "@/components/creator/SlotPicker"' in quick
    assert "api.post" not in quick
    assert "disabled={!picked || busy}" in quick
    assert "`Book ${dayOf(picked.at)}, ${formatTime(picked.at)}`" in quick


def test_home_holds_no_drawers():
    src = read("pages", "CreatorHome.jsx")
    for gone in ("<Tabs", "<ActiveCampaigns", "<Applications", "<Earnings"):
        assert gone not in src, gone


def test_the_two_figures_link_to_what_they_counted():
    src = home()
    tiles = re.findall(r"<Tile(.*?)/>", src, re.S)
    assert len(tiles) == 2
    assert 'to="/dashboard/payments"' in tiles[0] and "pending_earnings" in tiles[0]
    assert 'to="/campaigns"' in tiles[1] and "suggested_campaigns" in tiles[1]


def test_everything_running_or_waiting_is_reachable_from_home():
    """Home shows one thing at full size; nothing else may go quiet."""
    src = read("pages", "CreatorHome.jsx")
    needs = src[src.index("const needsFor"):src.index("export default function CreatorHome")]
    for source in ("groups.active", "groups.applied", "data.invitations",
                   "data.held_applications", "can_respond_takedown"):
        assert source in needs, source


def test_each_part_of_home_has_its_own_error_boundary():
    src = home()
    for name in ("banners", "focus", "needs", "revalidate", "completeness"):
        assert f'<SafeSection name="{name}"' in src, name


def test_the_skeleton_is_the_shape_of_the_page():
    """The card and the two tiles, at the heights the page itself uses."""
    shared = read("components", "creator", "shared.jsx")
    skeleton = shared[shared.index("export const HomeSkeleton"):]
    page = read("pages", "CreatorHome.jsx")
    for cls in ("min-h-[26rem]", "lg:min-h-[32rem]",
                "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"):
        assert cls in skeleton and cls in page, cls
    assert "min-h-[6.5rem]" in skeleton
    assert "min-h-[6.5rem]" in read("components", "app", "AppPage.jsx")


# --- My work -----------------------------------------------------------------


def test_my_work_is_three_lists_with_running_work_first():
    src = read("pages", "CreatorWork.jsx")
    order = [src.index(f'<TabsContent value="{t}"') for t in ("now", "waiting", "finished")]
    assert order == sorted(order)
    assert ': "now";' in src, "running work is no longer what opens"


def test_each_list_keeps_its_own_error_boundary():
    src = read("pages", "CreatorWork.jsx")
    for name in ("active", "invitations", "held", "applications", "finished"):
        assert f'<SafeSection name="{name}"' in src, name


def test_the_tab_strip_scrolls_rather_than_wraps():
    assert "overflow-x-auto" in read("pages", "CreatorWork.jsx")


def test_every_list_has_an_empty_state():
    for name in ("ActiveCampaigns.jsx", "Applications.jsx", "Finished.jsx"):
        assert "<EmptyState" in read("components", "creator", name), name


def test_the_card_carries_the_cover_and_the_brand():
    src = read("components", "creator", "ActiveCampaigns.jsx")
    assert "<CampaignCover" in src
    assert "<BrandAvatar" in src


def test_the_card_draws_the_shared_process_flow_rather_than_its_own_bar():
    """The brand, the admin and the creator look at one picture of where a
    job has got to, fed by the server."""
    src = read("components", "creator", "ActiveCampaigns.jsx")

    assert "<ProcessFlow" in src
    assert "scaleX" not in src, "the old animated rail is gone"
    assert "lifecycleFor" not in src


def test_the_next_action_is_one_button():
    """Each active card resolves its next step to a single primary control —
    IDS.primary — never a row of options."""
    src = read("components", "creator", "ActiveCampaigns.jsx")

    assert src.count("IDS.primary(collab.id)") >= 3, "the action variants share one slot"
    assert "waiting_on" in src, "and the card says whose move it is"


# --- Motion ------------------------------------------------------------------


def test_entrances_are_the_shared_settle():
    """Staggered by position, and reduced motion answered once in `index.css`,
    where the fallback is the end state rather than a faster animation."""
    shared = read("components", "creator", "shared.jsx")
    reveal = shared[shared.index("export const Reveal"):shared.index("export const SectionHead")]
    assert "index={index}" in reveal and "<Settle" in reveal
    assert "settleDelay" in read("components", "motion", "Settle.jsx")
    css = (FRONTEND / "index.css").read_text()
    block = css[css.index("@media (prefers-reduced-motion: reduce) {\n    *,"):]
    assert "animation: none !important" in block


@pytest.mark.parametrize("page", PAGES)
def test_the_creators_pages_carry_no_animation_library_and_nothing_loops(page):
    sources = [read("pages", page), read("components", "creator", "shared.jsx"),
               read("components", "creator", "ActiveCampaigns.jsx")]
    for src in sources:
        assert 'from "framer-motion"' not in src
        assert "Infinity" not in src
