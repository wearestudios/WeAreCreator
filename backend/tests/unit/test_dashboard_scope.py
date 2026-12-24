"""A scoped console's money, and the figure that could not be followed.

`weare_team` reaches `/admin` filtered to assigned brands, and the three
blocks the money hero reads — `period`, `paid_series`, `payouts` — were added
on top of the handler's existing `payment_match` and `collab_scope`, which is
to say the scoping is inherited rather than written. Inherited scoping is
exactly the kind that passes review and leaks: nothing in the diff says the
filter is applied, so these seed two brands and read a team member's figures
back.

The second half is the surface. `/admin/health` is `require_roles("admin")`,
so the stuck figure's link is a door one of its two readers cannot open —
which they find out by pressing it.
"""
import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
BANDS = FRONTEND / "components" / "admin" / "console" / "OverviewBands.jsx"


class TwoBrands:
    """One brand the team member is on, one they are not."""

    async def build(self):
        self.db = AsyncMongoMockClient()["scope"]
        server.db = self.db
        self.now = datetime.now(timezone.utc)

        self.admin, self.member, self.creator = ObjectId(), ObjectId(), ObjectId()
        self.mine, self.theirs = ObjectId(), ObjectId()
        await self.db.users.insert_many(
            [
                {"_id": self.admin, "role": "admin", "name": "Admin"},
                {
                    "_id": self.member,
                    "role": "weare_team",
                    "name": "Priya",
                    "assigned_brand_ids": [self.mine],
                },
                {"_id": self.mine, "role": "brand_manager", "name": "Toit"},
                {"_id": self.theirs, "role": "brand_manager", "name": "Copper"},
                {"_id": self.creator, "role": "creator", "name": "Ana"},
            ]
        )
        await self.db.brand_profiles.insert_many(
            [
                {"user_id": self.mine, "business_name": "Toit", "verified": True},
                {"user_id": self.theirs, "business_name": "Copper", "verified": True},
            ]
        )
        self.campaigns = {}
        for key, brand in (("mine", self.mine), ("theirs", self.theirs)):
            oid = ObjectId()
            self.campaigns[key] = oid
            await self.db.campaigns.insert_one(
                {
                    "_id": oid,
                    "brand_id": brand,
                    "title": f"Brief ({key})",
                    "status": "open",
                    "campaign_type": "personal_table",
                    "compensation_type": "fixed",
                    "creators_needed": 3,
                    "created_at": self.now - timedelta(days=40),
                }
            )
        self.admin_user = await self.db.users.find_one({"_id": self.admin})
        self.member_user = await self.db.users.find_one({"_id": self.member})
        return self

    async def paid(self, whose: str, amount: float, days_ago: float):
        collab = ObjectId()
        await self.db.collaborations.insert_one(
            {
                "_id": collab,
                "campaign_id": self.campaigns[whose],
                "creator_id": self.creator,
                "state": "closed",
            }
        )
        await self.db.payments.insert_one(
            {
                "collaboration_id": collab,
                "state": "paid",
                "creator_payout": amount,
                "platform_fee": 0.0,
                "paid_at": self.now - timedelta(days=days_ago),
            }
        )

    async def owed(self, whose: str, amount: float, approved_days_ago: float):
        collab = ObjectId()
        await self.db.collaborations.insert_one(
            {
                "_id": collab,
                "campaign_id": self.campaigns[whose],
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


def dash(two, who):
    return run(server.admin_dashboard(user=who))


class TestTheMoneyIsTheirBrandsMoney:
    def test_the_window_leaves_out_another_brands_payouts(self, two):
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=5))
        assert dash(two, two.member_user)["period"]["paid"] == 10000
        assert dash(two, two.admin_user)["period"]["paid"] == 100000

    def test_the_previous_window_is_scoped_too(self, two):
        """The comparison is what makes the headline a direction rather than
        a number, so a scoped figure against an unscoped baseline would read
        as a collapse every time."""
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=40))
        out = dash(two, two.member_user)["period"]
        assert out["paid"] == 10000
        assert out["previous"]["paid"] == 0

    def test_the_chart_is_scoped(self, two):
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=5))
        mine = sum(b["paid"] for b in dash(two, two.member_user)["paid_series"])
        assert mine == 10000

    def test_what_is_owed_and_what_is_stuck_are_scoped(self, two):
        run(two.owed("mine", 4000, approved_days_ago=20))
        run(two.owed("theirs", 80000, approved_days_ago=30))
        out = dash(two, two.member_user)["payouts"]
        assert out["pending"] == 4000
        assert out["pending_count"] == 1
        assert out["stuck"] == 4000
        assert out["oldest_days"] == 20
        every = dash(two, two.admin_user)["payouts"]
        assert every["pending"] == 84000
        assert every["oldest_days"] == 30

    def test_an_admin_sees_the_platform(self, two):
        """The control. Without it a scoping test passes on a handler that
        returns nothing to anybody."""
        run(two.paid("mine", 10000, days_ago=5))
        run(two.paid("theirs", 90000, days_ago=5))
        assert dash(two, two.admin_user)["paid_series"]
        assert sum(b["paid"] for b in dash(two, two.admin_user)["paid_series"]) == 100000


class TestTheFigureLeadsSomewhereBothReadersCanGo:
    def test_the_stuck_link_is_not_health_for_a_scoped_console(self):
        """`admin_health` is `require_roles("admin")`, so the figure WeAre
        asked this page to lead with would have had, for a team member, one
        next step that answers 403."""
        src = BANDS.read_text()
        # The queue destination carries its own filter now ("₹2.4L owed across
        # 9 approvals" is a count of exactly those rows), so this matches the
        # path rather than an exact literal — and
        # `test_dashboard_interactive.py` drives both hrefs in a browser.
        assert '"/admin/health"' in src and "/admin/queue?kind=payment" in src
        assert "allAccess" in src

    def test_health_is_still_admin_only(self):
        """If this ever changes, the fork above is the thing to delete —
        not a second reason to keep it."""
        guard = server.admin_health.__wrapped__ if hasattr(server.admin_health, "__wrapped__") else server.admin_health
        import inspect

        dep = inspect.signature(guard).parameters["user"].default.dependency
        assert dep.__closure__ is not None
        roles = next(
            c.cell_contents
            for c in dep.__closure__
            if isinstance(c.cell_contents, tuple)
        )
        assert roles == ("admin",), roles
