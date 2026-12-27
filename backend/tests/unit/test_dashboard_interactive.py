"""A dashboard somebody narrows, and the figures that lead somewhere.

WeAre asked for two things on the same morning: *"overview should be
clickable tiles as a admin i would see all live campaigns all pending
payments all payments which has crossed threshold"* and *"i should have
filters to filter by brand filter by campaign etc interactive dashboard it
should be"*. The first is a surface rule — every figure is a link to the
list behind it, or it is a number with nowhere to go — and the second is a
backend one, because narrowing the table alone would leave the money above
it describing a different set of briefs from the rows below.

The risk this file is written against is exactly that disagreement. The
handler used to compute its campaign filter and its collaboration filter in
two places about 110 lines apart, and they were duplicates — so adding
`brand_id` to one of them and not the other is a change that looks complete
in a diff and reads as a dashboard whose halves contradict each other. The
scope is resolved once and read twice now, and the first class drives both
halves against the same narrowing rather than trusting that.
"""
import asyncio
import re
from pathlib import Path

import pytest
from bson import ObjectId

import server
from test_dashboard_scope import TwoBrands

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
CONSOLE = FRONTEND / "components" / "admin" / "console"
BANDS = CONSOLE / "OverviewBands.jsx"
SIDEBAR = CONSOLE / "sections.js"
QUEUE = FRONTEND / "components" / "admin" / "ActionQueue.jsx"
APP = FRONTEND / "App.js"

_LOOP = None


@pytest.fixture
def two():
    global _LOOP
    keep = server.db
    _LOOP = asyncio.new_event_loop()
    try:
        yield _LOOP.run_until_complete(TwoBrands().build())
    finally:
        _LOOP.close()
        _LOOP = None
        server.db = keep


def run(coro):
    return _LOOP.run_until_complete(coro)


def dash(who, **narrow):
    return run(server.admin_dashboard(user=who, **narrow))


class TestNarrowingMovesEveryHalfOfThePage:
    """Both readings of the scope, driven, rather than one of them assumed."""

    def test_the_money_follows_the_brand_picker(self, two):
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=5))
        out = dash(two.admin_user, brand_id=str(two.mine))
        assert out["period"]["paid"] == 10000
        assert sum(b["paid"] for b in out["paid_series"]) == 10000

    def test_the_counts_follow_it_too(self, two):
        """The half a diff would miss. `campaign_match` governs the table and
        `collab_match` governs the money, and they were separate expressions —
        so this asserts the narrowing reached the one that is not above."""
        rows = dash(two.admin_user, brand_id=str(two.mine))["campaign_summary"]
        assert [r["id"] for r in rows] == [str(two.campaigns["mine"])]

    def test_what_is_owed_and_what_is_stuck_follow_it(self, two):
        run(two.owed("mine", 4000, approved_days_ago=20))
        run(two.owed("theirs", 80000, approved_days_ago=30))
        out = dash(two.admin_user, brand_id=str(two.mine))["payouts"]
        assert out["pending"] == 4000
        assert out["stuck"] == 4000
        assert out["oldest_days"] == 20

    def test_without_a_picker_an_admin_still_sees_the_platform(self, two):
        """The control. Without it every assertion above passes on a handler
        that answers nothing to anybody once a `brand_id` arrives."""
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=5))
        assert dash(two.admin_user)["period"]["paid"] == 100000
        assert len(dash(two.admin_user)["campaign_summary"]) == 2


class TestTheNarrowerPickerWins:
    def test_a_campaign_beats_the_brand_it_belongs_to(self, two):
        """A campaign belongs to exactly one brand, so answering with the
        intersection would need a second rule nobody asked for — and the two
        pickers are stacked on screen, the campaign under the brand."""
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=5))
        out = dash(
            two.admin_user,
            brand_id=str(two.theirs),
            campaign_id=str(two.campaigns["mine"]),
        )
        assert out["period"]["paid"] == 10000
        assert [r["id"] for r in out["campaign_summary"]] == [
            str(two.campaigns["mine"])
        ]


class TestAPickerCannotBeUsedToReadPastAScope:
    def test_a_brand_a_team_member_is_not_on_answers_the_empty_set(self, two):
        """**The empty set rather than a refusal**, the rule
        `list_all_campaigns` already holds: answering "no such brand for you"
        and "no campaigns match" differently is a way to enumerate the brands
        somebody is not assigned to, one id at a time."""
        run(two.paid("theirs", 90000, days_ago=5))
        out = dash(two.member_user, brand_id=str(two.theirs))
        assert out["period"]["paid"] == 0
        assert out["campaign_summary"] == []
        assert out["payouts"]["pending"] == 0

    def test_their_own_brand_still_answers(self, two):
        """The control for the one above — without it the empty answer could
        be a scoped console that reads nothing whatever it asks for."""
        run(two.paid("mine", 10000, days_ago=5))
        out = dash(two.member_user, brand_id=str(two.mine))
        assert out["period"]["paid"] == 10000
        assert [r["id"] for r in out["campaign_summary"]] == [
            str(two.campaigns["mine"])
        ]

    def test_an_unreadable_id_is_refused_rather_than_ignored(self, two):
        """A malformed id silently dropped is a page that reads as the whole
        platform while its picker says one brand — which is the one wrong
        answer a scoped console must not be given."""
        with pytest.raises(server.HTTPException) as caught:
            dash(two.admin_user, brand_id="not-an-id")
        assert caught.value.status_code == 422


class TestEveryFigureLeadsToTheListBehindIt:
    """WeAre's "clickable tiles", held to the health panel's lesson: a row
    that names a problem and lands somewhere approximate is worse than one
    that lands nowhere, because the reader believes the list."""

    def _destinations(self):
        src = BANDS.read_text()
        src = re.sub(r"^\s*//.*$", "", src, flags=re.M)
        return re.findall(r'to[:=]\s*"(/[^"]*)"', src)

    def test_the_bands_offer_some(self, two):
        assert len(self._destinations()) >= 8

    def test_every_destination_is_a_route_this_app_declares(self):
        """The `?panel=suggested` fault: three health rows carried a query
        string the campaign page never read, so every "way out" landed on a
        screen doing nothing. A path is checked against the router here, not
        against somebody's memory of it."""
        routes = set(re.findall(r'path="([^"]+)"', APP.read_text()))
        # A section declares its own path as `to:` — the index is `""`,
        # which is why the empty string is a legitimate member here.
        sections = set(re.findall(r'to:\s*"([a-z-]*)"', SIDEBAR.read_text()))
        for dest in self._destinations():
            path = dest.split("?")[0]
            if path.startswith("/admin"):
                tail = path[len("/admin") :].lstrip("/")
                assert tail in sections, f"{dest} is in no console section"
            else:
                assert path in routes, f"{dest} is not a route"

    def test_every_queue_filter_offered_is_one_the_queue_accepts(self):
        """`?kind=` is read against an allow-list, so a value outside it is
        dropped and the reader lands on the unnarrowed queue with no sign
        that the narrowing was refused."""
        kinds = re.search(r"const KINDS = \[([^\]]*)\]", QUEUE.read_text())
        allowed = set(re.findall(r'"([a-z]+)"', kinds.group(1)))
        offered = re.findall(r"/admin/queue\?kind=([a-z]+)", BANDS.read_text())
        assert offered, "no queue figure offers its own kind"
        assert set(offered) <= allowed, set(offered) - allowed

    def test_the_filter_is_applied_once_and_cleared_with_the_list(self):
        """Read on every render it would pin the filter on for good, and left
        in the address bar after a Clear it comes back on the next reload."""
        src = QUEUE.read_text()
        assert "useArrivingFilter" in src and "useClearArrivingFilter" in src
        hook = (FRONTEND / "lib" / "arrivingFilter.js").read_text()
        assert "useRef" in hook and "replace: true" in hook

    def test_every_figure_is_one_door_and_never_two(self):
        """A figure is a link to the list it counted. A figure no list in this
        console holds (creators working) is not on the page as a door, and a
        figure that is a link holds no second one inside it."""
        src = BANDS.read_text()
        assert "Creators working" not in src
        strip = src.split("export function OverviewStrip", 1)[1].split("\nconst STAGES", 1)[0]
        figures = strip.split("<Figure\n")[1:]
        assert len(figures) == 6
        for figure in figures:
            assert figure.count('to="/admin/') == 1, figure
        assert "<Link" not in strip
