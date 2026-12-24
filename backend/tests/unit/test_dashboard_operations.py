"""What is actually running, as against what it earned.

WeAre, looking at the reworked Overview: *"overview need better metrics like
live campaigns"*. Three of the figures were already in the payload and thrown
away by the screen. Fill and the week ahead are new, and they are the two a
person staffs against — a live brief four seats short with a shoot on Friday
is the thing that goes wrong, and nothing on this page could say it.

Driven and read back. Every figure is a join across three collections, and
every way to get one wrong is arithmetic.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server


class World:
    async def build(self):
        self.db = AsyncMongoMockClient()["ops"]
        server.db = self.db
        self.now = datetime.now(timezone.utc)
        self.admin_id, self.brand = ObjectId(), ObjectId()
        await self.db.users.insert_one(
            {"_id": self.admin_id, "role": "admin", "name": "Admin"}
        )
        self.admin = await self.db.users.find_one({"_id": self.admin_id})
        return self

    async def brief(self, *, needed=3, status="open"):
        oid = ObjectId()
        await self.db.campaigns.insert_one(
            {
                "_id": oid,
                "brand_id": self.brand,
                "title": "Brief",
                "status": status,
                "creators_needed": needed,
                "created_at": self.now,
            }
        )
        return oid

    async def taken(self, campaign, n, *, state="accepted"):
        for _ in range(n):
            await self.db.collaborations.insert_one(
                {
                    "_id": ObjectId(),
                    "campaign_id": campaign,
                    "creator_id": ObjectId(),
                    "state": state,
                }
            )

    async def sitting(self, campaign, *, days):
        await self.db.campaign_slots.insert_one(
            {
                "_id": ObjectId(),
                "campaign_id": campaign,
                "starts_at": server._ist_day_start(self.now)
                + timedelta(days=days, hours=19),
                "capacity": 4,
                "booked_count": 0,
            }
        )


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


def ops(world):
    out = _LOOP.run_until_complete(server.admin_dashboard(user=world.admin))
    return out["operations"]


class TestFillIsDerivedRatherThanRead:
    def test_an_empty_console_answers_zero_rather_than_dividing(self, world):
        o = ops(world)
        assert o["seats_needed"] == 0
        assert o["seats_filled"] == 0
        assert o["briefs_short"] == 0

    def test_seats_are_counted_against_what_each_brief_asked_for(self, world):
        a = _LOOP.run_until_complete(world.brief(needed=3))
        b = _LOOP.run_until_complete(world.brief(needed=5))
        _LOOP.run_until_complete(world.taken(a, 2))
        o = ops(world)
        assert o["seats_needed"] == 8
        assert o["seats_filled"] == 2
        assert o["briefs_short"] == 2

    def test_a_brief_with_no_headcount_asks_for_one_not_none(self, world):
        """`_sync_campaign_fill` reads an absent `creators_needed` as 1.
        Reading it as zero would make an unanswered brief look full."""
        oid = ObjectId()
        _LOOP.run_until_complete(
            world.db.campaigns.insert_one(
                {"_id": oid, "brand_id": world.brand, "status": "open",
                 "created_at": world.now}
            )
        )
        o = ops(world)
        assert o["seats_needed"] == 1
        assert o["briefs_short"] == 1

    def test_over_filling_cannot_push_the_figure_past_the_ask(self, world):
        """Six people on a three-seat brief is a miscount, not 200% filled —
        and a filled figure above the needed one reads as a bug on screen."""
        a = _LOOP.run_until_complete(world.brief(needed=3))
        _LOOP.run_until_complete(world.taken(a, 6))
        o = ops(world)
        assert o["seats_filled"] == 3
        assert o["briefs_short"] == 0

    def test_a_closed_brief_is_not_a_seat_anybody_can_still_fill(self, world):
        _LOOP.run_until_complete(world.brief(needed=4, status="closed"))
        assert ops(world)["seats_needed"] == 0


class TestWorkingNowIsNarrowerThanActive:
    def test_somebody_mid_campaign_counts(self, world):
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.taken(a, 2, state="attended"))
        assert ops(world)["creators_working"] == 2

    def test_finished_work_is_not_work_in_flight(self, world):
        """`active_creators` counts anyone with work in flight *or behind
        them*, which answers "how big is the roster" and not "how many people
        are mid-campaign today" — the figure somebody staffs against."""
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.taken(a, 3, state="closed"))
        out = _LOOP.run_until_complete(server.admin_dashboard(user=world.admin))
        assert out["operations"]["creators_working"] == 0
        assert out["totals"]["active_creators"] == 3

    def test_a_pitch_nobody_answered_is_not_somebody_working(self, world):
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.taken(a, 2, state="applied"))
        assert ops(world)["creators_working"] == 0


class TestTheWeekAhead:
    def test_it_counts_the_sittings_inside_the_horizon(self, world):
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.sitting(a, days=0))
        _LOOP.run_until_complete(world.sitting(a, days=6))
        o = ops(world)
        assert o["shoots_ahead"] == 2
        assert o["shoot_horizon_days"] == server.DASHBOARD_SHOOT_HORIZON_DAYS

    def test_a_sitting_past_the_horizon_is_a_planning_question(self, world):
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.sitting(a, days=9))
        assert ops(world)["shoots_ahead"] == 0

    def test_a_sitting_that_has_been_and_gone_is_not_ahead(self, world):
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.sitting(a, days=-2))
        assert ops(world)["shoots_ahead"] == 0

    def test_an_evening_sitting_today_is_still_today(self, world):
        """19:00 in Bengaluru is 13:30 UTC, so a window read off UTC moves
        every evening sitting by one date — `dayKey`'s trap, server-side."""
        a = _LOOP.run_until_complete(world.brief())
        _LOOP.run_until_complete(world.sitting(a, days=0))
        assert ops(world)["shoots_ahead"] == 1


class TestTheScreenIsNotLeftToDivide:
    def test_the_count_of_short_briefs_is_named_rather_than_derivable(self, world):
        """A page that works out "nearly full" for itself is a second
        definition of it — the lesson `isStale` taught the console."""
        assert "briefs_short" in ops(world)
