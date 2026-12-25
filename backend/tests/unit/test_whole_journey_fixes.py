"""What running one campaign from sign-up to payment turned up.

Each of these was right in the database and wrong on somebody's screen.
"""

import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from bson import ObjectId

import server

mongomock_motor = pytest.importorskip("mongomock_motor")

ADMIN = {"_id": str(ObjectId()), "role": "admin", "name": "Asha"}


def run(body):
    async def go():
        db = mongomock_motor.AsyncMongoMockClient()["journey"]
        was, server.db = server.db, db
        try:
            return await body(db)
        finally:
            server.db = was

    return asyncio.run(go())


async def _booked(db, *, opens, closes, picked=None):
    """One creator booked on a window, at the hour they picked."""
    creator, campaign, slot, collab = (ObjectId() for _ in range(4))
    now = datetime.now(timezone.utc)
    await db.users.insert_one({"_id": creator, "role": "creator", "name": "Priya"})
    await db.creator_profiles.insert_one({"user_id": creator, "name": "Priya"})
    await db.campaigns.insert_one(
        {"_id": campaign, "title": "Tasting", "status": "in_progress",
         "campaign_type": "personal_table", "brand_id": ObjectId(),
         "start_date": opens - timedelta(days=2), "end_date": opens + timedelta(days=5),
         "created_at": now}
    )
    await db.campaign_slots.insert_one(
        {"_id": slot, "campaign_id": campaign, "starts_at": opens, "ends_at": closes,
         "capacity": 2, "booked_count": 1}
    )
    await db.collaborations.insert_one(
        {"_id": collab, "campaign_id": campaign, "creator_id": creator,
         "state": "slot_booked", "slot_id": slot, "scheduled_at": picked or opens,
         "preferred_time": picked, "slot_booked_at": now, "slot_confirmed_at": now,
         "created_at": now}
    )
    return campaign, slot, collab


# A window tomorrow, 6:30 pm to 11 pm in Bengaluru, and a creator booked at 8.
OPENS = (datetime.now(timezone.utc) + timedelta(days=1)).replace(
    hour=13, minute=0, second=0, microsecond=0
)
CLOSES = OPENS + timedelta(hours=4, minutes=30)
PICKED = OPENS + timedelta(hours=1, minutes=30)


class TestTheDoorExpectsTheTimeTheCreatorPicked:
    def test_the_roster_shows_their_hour_and_not_when_the_window_opens(self):
        async def body(db):
            campaign, _, _ = await _booked(db, opens=OPENS, closes=CLOSES, picked=PICKED)
            return await server._roster_rows(await db.campaigns.find_one({"_id": campaign}))

        rows = run(body)
        assert [r["slot_time"] for r in rows] == [server._iso(PICKED)]

    def _move(self, starts, picked):
        async def body(db):
            _, slot, collab = await _booked(db, opens=OPENS, closes=CLOSES, picked=picked)
            await server.update_slot(
                str(slot), server.UpdateSlotPayload(starts_at=starts, ends_at=CLOSES), ADMIN
            )
            return server._as_utc(
                (await db.collaborations.find_one({"_id": collab}))["scheduled_at"]
            )

        return run(body)

    def test_moving_the_window_keeps_a_time_it_still_holds(self):
        assert self._move(OPENS + timedelta(minutes=30), PICKED) == PICKED

    def test_and_moves_one_it_no_longer_holds(self):
        later = PICKED + timedelta(minutes=30)
        assert self._move(later, PICKED) == later

    def test_a_booking_with_no_time_of_its_own_moves_with_the_slot(self):
        later = OPENS + timedelta(minutes=30)
        assert self._move(later, None) == later


class TestSavingAProfileSaysHowCompleteItIs:
    def test_the_answer_carries_it_so_the_last_question_unlocks_submit(self):
        async def body(db):
            creator = ObjectId()
            await db.users.insert_one({"_id": creator, "role": "creator", "name": "Priya"})
            await db.creator_profiles.insert_one(
                {"user_id": creator, "verification_status": "pending"}
            )
            user = {"_id": str(creator), "role": "creator", "name": "Priya"}
            answer = await server.update_creator_profile(
                server.CreatorProfileUpdate(about="Coffee and small plates."), user
            )
            return answer, await db.creator_profiles.find_one({"user_id": creator})

        answer, stored = run(body)
        assert answer["profile_completeness"] == server._profile_completeness(stored)
        assert answer["profile_completeness"]["percent"] < 100


class TestACampaignPageKnowsItsBrand:
    def test_a_checked_brand_reads_as_checked(self):
        async def body(db):
            brand, campaign = ObjectId(), ObjectId()
            await db.users.insert_one({"_id": brand, "role": "brand_manager", "name": "Meera"})
            await db.brand_profiles.insert_one(
                {"user_id": brand, "business_name": "Cafe Kora", "verified": True,
                 "verification_state": "verified", "contact_person_name": "Meera Rao"}
            )
            await db.campaigns.insert_one(
                {"_id": campaign, "brand_id": brand, "title": "Tasting", "status": "open",
                 "creators_needed": 1, "created_at": datetime.now(timezone.utc)}
            )
            return await server.get_admin_campaign_detail(str(campaign), ADMIN)

        brand = run(body)["brand"]
        assert brand["verification_state"] == "verified"
        assert brand["contact_person_name"] == "Meera Rao"
