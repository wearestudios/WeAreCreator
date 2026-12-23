"""The console's landing figures, and the two things they could never say.

Every number `/admin/dashboard` returned was a lifetime total. ₹4.2L paid out
is a fact with no direction in it — nobody can tell from it whether this is a
good month or a quiet one — and there was nothing in the payload to compare
it against, so no delta on the page could have been honest.

The second gap is sharper. The payload counted pending payments and said
nothing about how long they had been pending, so money approved three weeks
ago and money approved this morning were one number. WeAre asked the page to
lead with the first kind: pending past `PAYOUT_STUCK_DAYS` since the content
was approved.

These drive the real handler against a seeded world and read the figures
back, rather than reading the source for the keys — the arrangement
`test_admin_overview.py` settled on, and for its reason: the keys were all
*present* in the sort stage while the column rendered an em dash.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server


class World:
    async def build(self):
        self.db = AsyncMongoMockClient()["window"]
        server.db = self.db
        now = datetime.now(timezone.utc)
        self.now = now

        self.admin, self.brand, self.creator = ObjectId(), ObjectId(), ObjectId()
        await self.db.users.insert_many(
            [
                {"_id": self.admin, "role": "admin", "name": "Admin"},
                {"_id": self.brand, "role": "brand_manager", "name": "Toit"},
                {"_id": self.creator, "role": "creator", "name": "Ana"},
            ]
        )
        await self.db.brand_profiles.insert_one(
            {"user_id": self.brand, "business_name": "Toit", "verified": True}
        )
        self.campaign = ObjectId()
        await self.db.campaigns.insert_one(
            {
                "_id": self.campaign,
                "brand_id": self.brand,
                "title": "Six cocktails",
                "status": "open",
                "campaign_type": "personal_table",
                "compensation_type": "fixed",
                "creators_needed": 3,
                "created_at": now - timedelta(days=40),
            }
        )
        self.admin_user = await self.db.users.find_one({"_id": self.admin})
        return self

    async def paid(self, amount: float, fee: float, days_ago: float):
        """A settled payment, dated so a window has something to include or
        leave out."""
        collab = ObjectId()
        await self.db.collaborations.insert_one(
            {
                "_id": collab,
                "campaign_id": self.campaign,
                "creator_id": self.creator,
                "state": "closed",
            }
        )
        await self.db.payments.insert_one(
            {
                "collaboration_id": collab,
                "state": "paid",
                "creator_payout": amount,
                "platform_fee": fee,
                "paid_at": self.now - timedelta(days=days_ago),
            }
        )

    async def owed(self, amount: float, approved_days_ago: float, *, barter=False):
        """An approval waiting on its money, aged from `content_approved_at`."""
        collab = ObjectId()
        campaign = self.campaign
        if barter:
            campaign = ObjectId()
            await self.db.campaigns.insert_one(
                {
                    "_id": campaign,
                    "brand_id": self.brand,
                    "title": "Dinner",
                    "status": "open",
                    "compensation_type": "barter",
                }
            )
        await self.db.collaborations.insert_one(
            {
                "_id": collab,
                "campaign_id": campaign,
                "creator_id": self.creator,
                "state": "content_approved",
                "content_approved_at": self.now - timedelta(days=approved_days_ago),
            }
        )
        await self.db.payments.insert_one(
            {
                "collaboration_id": collab,
                "state": "pending",
                "creator_payout": amount,
                "platform_fee": 0.0,
            }
        )
        return collab


_LOOP = None


@pytest.fixture
def world():
    global _LOOP
    keep = server.db
    _LOOP = asyncio.new_event_loop()
    try:
        yield _LOOP.run_until_complete(World().build())
    finally:
        _LOOP.close()
        _LOOP = None
        server.db = keep


def run(coro):
    return _LOOP.run_until_complete(coro)


def dash(world, **kw):
    return run(server.admin_dashboard(user=world.admin_user, **kw))


class TestTheWindowAndTheOneBeforeIt:
    def test_the_window_counts_only_what_landed_inside_it(self, world):
        run(world.paid(10000, 1500, days_ago=5))
        run(world.paid(4000, 600, days_ago=200))
        out = dash(world)["period"]
        assert out["paid"] == 10000
        assert out["payments"] == 1
        assert out["platform_revenue"] == 1500
        assert out["gmv"] == 11500

    def test_the_previous_window_is_the_same_length_and_ends_where_this_one_starts(
        self, world
    ):
        """A delta against a longer window reads as a collapse every time
        somebody narrows the view."""
        run(world.paid(10000, 0, days_ago=5))  # this window
        run(world.paid(7000, 0, days_ago=40))  # the one before it
        run(world.paid(3000, 0, days_ago=90))  # older than both
        out = dash(world, window_days=30)["period"]
        assert out["paid"] == 10000
        assert out["previous"]["paid"] == 7000

    def test_narrowing_the_window_moves_both_halves(self, world):
        run(world.paid(10000, 0, days_ago=3))
        run(world.paid(7000, 0, days_ago=10))
        week = dash(world, window_days=7)["period"]
        assert week["paid"] == 10000
        assert week["previous"]["paid"] == 7000

    def test_an_empty_previous_window_is_zero_and_not_missing(self, world):
        """The page divides by this. Absent would be `undefined` in the
        browser and the delta would render as NaN."""
        run(world.paid(10000, 0, days_ago=2))
        out = dash(world)["period"]["previous"]
        assert out["paid"] == 0 and out["payments"] == 0

    def test_the_window_is_clamped_rather_than_trusted(self, world):
        assert dash(world, window_days=0)["period"]["days"] == 7
        assert dash(world, window_days=9999)["period"]["days"] == 365


class TestTheShapeUnderTheFigure:
    def test_it_is_always_twelve_weeks_whatever_the_window(self, world):
        for days in (7, 30, 365):
            series = dash(world, window_days=days)["paid_series"]
            assert len(series) == server.DASHBOARD_SERIES_WEEKS

    def test_a_quiet_week_is_a_zero_rather_than_a_missing_bucket(self, world):
        """A chart that closes the gap draws a quiet fortnight as continuous
        work."""
        run(world.paid(5000, 0, days_ago=3))
        series = dash(world)["paid_series"]
        assert series[-1]["paid"] == 5000
        assert [b["paid"] for b in series[:-1]] == [0.0] * (
            server.DASHBOARD_SERIES_WEEKS - 1
        )

    def test_the_buckets_run_oldest_first_and_end_now(self, world):
        series = dash(world)["paid_series"]
        assert series[0]["from"] < series[-1]["from"]
        for a, b in zip(series, series[1:]):
            assert a["to"] == b["from"]

    def test_money_older_than_the_chart_is_not_folded_into_the_first_bar(self, world):
        run(world.paid(9000, 0, days_ago=200))
        assert sum(b["paid"] for b in dash(world)["paid_series"]) == 0


class TestWhatIsOwedAndForHowLong:
    def test_pending_is_counted_with_its_age(self, world):
        run(world.owed(8000, approved_days_ago=2))
        out = dash(world)["payouts"]
        assert out["pending"] == 8000 and out["pending_count"] == 1
        assert out["oldest_days"] == 2

    def test_stuck_is_pending_past_the_bar_and_nothing_else(self, world):
        run(world.owed(8000, approved_days_ago=2))
        run(world.owed(5000, approved_days_ago=server.PAYOUT_STUCK_DAYS + 3))
        out = dash(world)["payouts"]
        assert out["pending"] == 13000
        assert out["stuck"] == 5000 and out["stuck_count"] == 1

    def test_the_bar_is_inclusive_at_its_own_number(self, world):
        """Off by one here moves every payout at exactly the threshold out of
        the figure the page leads with."""
        run(world.owed(5000, approved_days_ago=server.PAYOUT_STUCK_DAYS))
        assert dash(world)["payouts"]["stuck_count"] == 1

    def test_barter_is_excluded_rather_than_counted_at_zero(self, world):
        """Barter pays nothing on purpose, so counting it would put a row in
        the denominator of "how much is outstanding" that was never going to
        spend any of it."""
        run(world.owed(0, approved_days_ago=30, barter=True))
        out = dash(world)["payouts"]
        assert out["pending_count"] == 0 and out["oldest_days"] is None

    def test_money_already_paid_is_not_owed(self, world):
        run(world.paid(10000, 0, days_ago=1))
        assert dash(world)["payouts"]["pending_count"] == 0

    def test_the_bar_travels_with_the_figure(self, world):
        """The page may not hold its own idea of how long is too long — the
        lesson `isStale` taught the console."""
        assert dash(world)["payouts"]["stuck_after_days"] == server.PAYOUT_STUCK_DAYS


class TestTheBarIsNotThePromise:
    def test_stuck_is_longer_than_the_window_any_brief_may_promise(self):
        """`PAYOUT_STUCK_DAYS` is the console's headline bar, not the promise.
        The promise is each brief's own window, capped at
        `_CREATOR_PAYOUT_MAX`, and `PAYOUT_ALERT_DAYS` is when a person is put
        on it. If this ever dropped below either, the page would be calling
        money stuck while the brief it came from was still inside its word."""
        assert server.PAYOUT_STUCK_DAYS > server._CREATOR_PAYOUT_MAX
        assert server.PAYOUT_STUCK_DAYS > server.PAYOUT_ALERT_DAYS
