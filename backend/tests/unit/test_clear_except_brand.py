"""The one script that deletes real records, run for real and read back.

There is no undo behind it, so what matters is what it refuses, and that what
stays is untouched.
"""

from __future__ import annotations

import asyncio
import re
from pathlib import Path

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import clear_except_brand as clearing
import server

KEEP, KEEP_CAMPAIGN = ObjectId(), ObjectId()
OTHER, OTHER_CAMPAIGN = ObjectId(), ObjectId()
CREATOR, TEAM, ADMIN = ObjectId(), ObjectId(), ObjectId()
OTHER_COLLAB = ObjectId()


def world(body, *, applied=False):
    """One kept brand, one other brand with work on it, one creator, staff."""
    async def go():
        db = AsyncMongoMockClient()["clearing"]
        await db.users.insert_many([
            {"_id": ADMIN, "role": "admin", "name": "Admin"},
            {"_id": TEAM, "role": "weare_team", "name": "Team", "assigned_brand_ids": [KEEP, OTHER]},
            {"_id": KEEP, "role": "brand_manager", "name": "Kept person", "brand_id": KEEP,
             "phone": "+919900000001", "email": "kept@seed.local"},
            {"_id": OTHER, "role": "brand_manager", "name": "Other person", "brand_id": OTHER,
             "phone": "+919900000002", "email": "other@seed.local"},
            {"_id": CREATOR, "role": "creator", "name": "Asha", "phone": "+919900000003",
             "email": "asha@seed.local"},
        ])
        await db.brand_profiles.insert_many([
            {"user_id": KEEP, "business_name": "Kept Sweets"},
            {"user_id": OTHER, "business_name": "Other Cafe", "logo_url": "/uploads/logo-x.png"},
        ])
        await db.creator_profiles.insert_one({"user_id": CREATOR, "name": "Asha"})
        await db.campaigns.insert_many([
            {"_id": KEEP_CAMPAIGN, "brand_id": KEEP, "title": "New menu", "status": "open"},
            {"_id": OTHER_CAMPAIGN, "brand_id": OTHER, "title": "Old one", "status": "open"},
        ])
        await db.campaign_slots.insert_many([
            {"campaign_id": KEEP_CAMPAIGN, "booked_count": 0},
            {"campaign_id": OTHER_CAMPAIGN, "booked_count": 1},
        ])
        await db.collaborations.insert_one({
            "_id": OTHER_COLLAB, "campaign_id": OTHER_CAMPAIGN, "creator_id": CREATOR,
            "state": "closed", "content_proofs": [{"stored_name": "proof-1.png"}],
        })
        await db.payments.insert_one({"collaboration_id": OTHER_COLLAB, "amount": 1})
        await db.audit_log.insert_one({"action": "before"})
        await db.contact_enquiries.insert_one({"name": "Somebody"})
        await db.platform_settings.insert_one({"_id": "sla"})
        await db.leaderboard_cache.insert_one({"_id": "current"})
        if applied:
            await db.collaborations.insert_one(
                {"campaign_id": KEEP_CAMPAIGN, "creator_id": CREATOR, "state": "applied"}
            )
        original, server.db = server.db, db
        try:
            return await body(db)
        finally:
            server.db = original

    return asyncio.run(go())


def test_the_first_run_deletes_nothing_and_prints_no_contact_detail(capsys):
    async def body(db):
        assert await clearing.main(["--keep", "Kept Sweets"]) == 0
        return await db.users.count_documents({}), await db.campaigns.count_documents({})

    assert world(body) == (5, 2)
    out = capsys.readouterr().out
    assert "Other Cafe" in out and "Asha" in out and "New menu" in out
    assert "@" not in out and "+91" not in out


def test_applying_keeps_the_brand_its_campaign_the_staff_and_the_records(monkeypatch):
    private, public = [], []
    monkeypatch.setattr(server, "_delete_private_upload", private.append)
    monkeypatch.setattr(server, "_delete_upload", public.append)

    async def body(db):
        plan = await clearing.build_plan(db, ["kept sweets "])
        assert await clearing.main(["--keep", "Kept Sweets", "--apply", plan["code"]]) == 0
        assert {u["_id"] async for u in db.users.find()} == {ADMIN, TEAM, KEEP}
        assert (await db.users.find_one({"_id": TEAM}))["assigned_brand_ids"] == [KEEP]
        assert [c["_id"] async for c in db.campaigns.find()] == [KEEP_CAMPAIGN]
        assert [p["user_id"] async for p in db.brand_profiles.find()] == [KEEP]
        assert [s["campaign_id"] async for s in db.campaign_slots.find()] == [KEEP_CAMPAIGN]
        for gone in ("collaborations", "payments", "creator_profiles", "leaderboard_cache"):
            assert await db[gone].count_documents({}) == 0, gone
        for left in ("contact_enquiries", "platform_settings"):
            assert await db[left].count_documents({}) == 1, left
        assert [a["action"] async for a in db.audit_log.find()] == ["before", "platform.cleared"]
        # A second listing finds nothing more to do.
        assert not any((await clearing.build_plan(db, ["Kept Sweets"]))["rows"].values())

    world(body)
    assert private == ["proof-1.png"] and public == ["/uploads/logo-x.png"]


def test_a_sign_up_between_the_two_runs_stops_the_second():
    async def body(db):
        plan = await clearing.build_plan(db, ["Kept Sweets"])
        await db.users.insert_one({"role": "creator", "name": "New today"})
        assert await clearing.main(["--keep", "Kept Sweets", "--apply", plan["code"]]) == 1
        return await db.users.count_documents({})

    assert world(body) == 6


def test_an_applicant_on_the_kept_campaign_stops_it_until_that_is_said():
    async def body(db):
        plan = await clearing.build_plan(db, ["Kept Sweets"])
        command = ["--keep", "Kept Sweets", "--apply", plan["code"]]
        assert await clearing.main(command) == 1
        assert await db.users.count_documents({}) == 5
        assert await clearing.main([*command, "--with-applicants"]) == 0
        return await db.collaborations.count_documents({})

    assert world(body, applied=True) == 0


@pytest.mark.parametrize("name", ["Kept Sweet", "", "Nobody"])
def test_a_name_that_is_not_exactly_one_brand_stops_it(name):
    async def body(db):
        return await clearing.main(["--keep", name, "--apply", "x"])

    assert world(body) == 1


def test_a_named_creator_stays_and_their_work_on_a_cleared_campaign_goes():
    async def body(db):
        plan = await clearing.build_plan(db, ["Kept Sweets"], ["asha"])
        assert plan["creators"] == [] and plan["kept_creators"] == ["Asha"]
        assert await clearing.main(
            ["--keep", "Kept Sweets", "--keep-creator", "Asha", "--apply", plan["code"]]
        ) == 0
        assert await db.creator_profiles.count_documents({}) == 1
        assert await db.users.find_one({"_id": CREATOR})
        assert await db.collaborations.count_documents({}) == 0
        return await clearing.main(["--keep", "Kept Sweets", "--keep-creator", "Ash"])

    assert world(body) == 1


def test_every_collection_the_server_uses_has_been_decided_about():
    source = Path(server.__file__).read_text()
    used = set(re.findall(r"\bdb\.([a-z_]+)\.", source)) - {"client"}
    decided = {*clearing.OWNED, *clearing.CACHES, *clearing.LEFT_ALONE, *clearing.CORE}
    assert used <= decided, used - decided
