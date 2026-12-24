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
    def test_a_scoped_console_is_offered_no_door_that_refuses_it(self):
        """A team member's tile must never lead to a screen that answers 403.
        Each row of "Needs you" that lands on an admin-only screen says so,
        and is left out for them; every other destination is one they have."""
        import re

        sections = (FRONTEND / "components/admin/console/sections.js").read_text()
        closed = {
            re.search(r'to: "([a-z-]*)"', chunk).group(1)
            for chunk in sections.split("key: ")[1:]
            if "adminOnly: true" in chunk and re.search(r'to: "([a-z-]*)"', chunk)
        }
        assert {"creators", "health", "deletions"} <= closed
        src = BANDS.read_text()
        table = src.split("NEEDS_DOING = [", 1)[1].split("\n];", 1)[0]
        rows = [r for r in table.split("{")[1:] if "to:" in r]
        assert len(rows) >= 8
        for row in rows:
            tail = re.search(r'to: "/admin/([a-z-]*)', row).group(1)
            assert (tail in closed) == ("adminOnly: true" in row), row.strip()[:120]
        for dest in re.findall(r'to="/admin/([a-z-]*)', src):
            assert dest not in closed, dest
