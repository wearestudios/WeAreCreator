"""What the brand's home and the manager's lists are told by the server.

The screens draw what they are given and drop a card that is `None`, so a wrong
answer here is a wrong sentence on somebody's front page. Driven and read back.
"""
import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server

NOW = datetime.now(timezone.utc)


def run(go):
    server.db = AsyncMongoMockClient()["brandhome"]
    return asyncio.run(go(server.db))


async def campaign(db, brand, **fields):
    doc = {"_id": ObjectId(), "brand_id": brand, "title": "Brunch", "status": "open",
           "campaign_type": "personal_table", "creators_needed": 4, "created_at": NOW, **fields}
    await db.campaigns.insert_one(doc)
    return doc


async def collab(db, doc, **fields):
    row = {"_id": ObjectId(), "campaign_id": doc["_id"], "creator_id": ObjectId(),
           "state": "slot_booked", "agreed_at": NOW, **fields}
    await db.collaborations.insert_one(row)
    return row


class TestTheBrandsHome:
    def test_a_new_brand_has_no_cards_rather_than_noughts(self):
        async def go(db):
            return await server._brand_home([], {})

        assert set(run(go).values()) == {None}

    def test_the_shortlist_names_the_campaign_with_the_most_waiting(self):
        async def go(db):
            brand = ObjectId()
            a = await campaign(db, brand, title="A")
            b = await campaign(db, brand, title="B")
            return b, await server._brand_home([a, b], {a["_id"]: 1, b["_id"]: 3})

        b, home = run(go)
        assert home["shortlist"] == {
            "campaign_id": str(b["_id"]), "title": "B", "count": 3, "campaigns": 2, "creators": []}

    @pytest.mark.parametrize("allowed", [True, False])
    def test_the_waiting_creators_are_named_only_past_the_boards_own_gate(self, allowed):
        async def go(db):
            c = await campaign(db, ObjectId())
            who = ObjectId()
            await db.creator_profiles.insert_one(
                {"_id": ObjectId(), "user_id": who, "name": "Asha", "follower_count": 4200,
                 "phone": "+919900000077", "full_address": "12 Leak Street"})
            await collab(db, c, creator_id=who, state="verified", quoted_rate=9000)
            await collab(db, c, state="applied")
            return await server._brand_home([c], {c["_id"]: 1}, may_see_creators=allowed)

        shortlist = run(go)["shortlist"]
        assert shortlist["count"] == 1
        assert [r["creator"]["name"] for r in shortlist["creators"]] == (["Asha"] if allowed else [])
        assert "9900000077" not in str(shortlist) and "Leak" not in str(shortlist)

    def test_the_next_shoot_skips_the_past_and_the_ones_who_left(self):
        async def go(db):
            c = await campaign(db, ObjectId())
            await collab(db, c, scheduled_at=NOW - timedelta(days=3))
            await collab(db, c, scheduled_at=NOW + timedelta(days=1), state="cancelled")
            coming = NOW + timedelta(days=2)
            await collab(db, c, scheduled_at=coming)
            return coming, await server._brand_home([c], {})

        coming, home = run(go)
        shoot = home["next_shoot"]
        assert shoot["starts_at"][:16] == coming.isoformat()[:16]

    def test_somebody_not_shortlisted_yet_is_not_the_brands_to_know(self):
        """On a campaign we run, a booking without `agreed_at` stays ours."""

        async def go(db):
            c = await campaign(db, ObjectId(), execution_owner="weare")
            await collab(db, c, agreed_at=None, scheduled_at=NOW + timedelta(days=1))
            return await server._brand_home([c], {})

        assert run(go)["next_shoot"] is None

    def test_views_nobody_read_are_unknown_not_nought(self):
        async def go(db):
            c = await campaign(db, ObjectId(), status="completed")
            await db.post_performance.insert_one({"campaign_id": c["_id"], "reach": 900})
            return await server._brand_home([c], {})

        last = run(go)["results"][0]
        assert (last["posts"], last["reach"], last["views"]) == (1, 900, None)

    def test_only_an_issued_invoice_is_owed(self):
        async def go(db):
            c = await campaign(db, ObjectId())
            for state, amount in (("sent", 1000), ("settled", 5000), ("pending", 7000)):
                row = await collab(db, c)
                await db.payments.insert_one({
                    "collaboration_id": row["_id"], "brand_invoice_state": state,
                    "agreed_amount": amount, "gross_amount": amount, "amount": amount,
                    "invoice_sent_at": NOW, "invoice_due_at": NOW + timedelta(days=5)})
            return await server._brand_home([c], {})

        invoice = run(go)["next_invoice"]
        assert invoice["count"] == 1 and invoice["overdue"] is False


class TestTheManagersScreens:
    def test_a_card_carries_the_first_sitting_from_today(self):
        async def go(db):
            manager = {"_id": ObjectId(), "role": "campaign_manager"}
            c = await campaign(db, ObjectId(), manager_id=manager["_id"],
                               cover_image_url="/uploads/covers/x.webp")
            today = server._ist_day_start(NOW)
            for at in (today - timedelta(hours=3), today + timedelta(hours=9),
                       today + timedelta(days=2)):
                await db.campaign_slots.insert_one({
                    "campaign_id": c["_id"], "starts_at": at, "ends_at": at + timedelta(hours=1),
                    "capacity": 2, "booked_count": 0})
            out = await server.list_managed_campaigns(user=manager)
            return today, (out["campaigns"] if isinstance(out, dict) else out)[0]

        today, card = run(go)
        assert card["next_slot_at"][:16] == (today + timedelta(hours=9)).astimezone(
            timezone.utc).isoformat()[:16]
        assert card["cover_image_url"] == "/uploads/covers/x.webp"

    @pytest.mark.parametrize("reveal", [True, False])
    def test_the_roster_carries_the_face_at_the_door(self, reveal):
        async def go(db):
            c = await campaign(db, ObjectId())
            row = await collab(db, c)
            await db.users.insert_one({"_id": row["creator_id"], "name": "Ana", "role": "creator"})
            await db.creator_profiles.insert_one({
                "user_id": row["creator_id"], "profile_image_url": "/uploads/a.webp"})
            return await server._roster_rows(c, reveal_contact=reveal)

        assert run(go)[0]["profile_image_url"] == "/uploads/a.webp"


class TestPostingABrief:
    FORM = (Path(server.__file__).parents[1] / "frontend/src/pages/PostCampaign.jsx").read_text()

    def test_a_barter_brief_can_be_posted(self):
        """The route requires `budget_per_creator` and the form left it out of a
        barter brief, so a brand could never post one."""
        assert server.PostCampaignPayload.model_fields["budget_per_creator"].is_required()
        assert ": { budget_per_creator: 0 }" in self.FORM

    def test_a_time_typed_on_the_form_is_ist(self):
        """`new Date("…T19:00")` is the reader's own zone, so a brief posted from
        outside India moved by hours."""
        assert "fromLocalInput(`${eventDate}T${eventTime}`)" in self.FORM
        assert "fromLocalInput(`${eventDate}T${r.time}`)" in self.FORM
        assert "new Date(`${eventDate}T" not in self.FORM
