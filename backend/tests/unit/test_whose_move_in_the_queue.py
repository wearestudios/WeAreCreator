"""On a campaign WeAre runs, the brand's decisions are ours, and the queue says so.

Found walking a real campaign on the live site: with somebody waiting to be
taken on, and again with content waiting to be approved, the application page
said the next step was ours while the action queue said "Nothing needs you".
"""

import asyncio
from datetime import datetime, timezone

import pytest
from bson import ObjectId

import server

mongomock_motor = pytest.importorskip("mongomock_motor")

ADMIN = {"_id": str(ObjectId()), "role": "admin", "name": "Asha"}
OURS = {"execution_owner": "weare", "campaign_type": "personal_table"}
THEIRS = {**OURS, "execution_owner": "brand"}


def run(body):
    async def go():
        db = mongomock_motor.AsyncMongoMockClient()["queue"]
        was, server.db = server.db, db
        try:
            return await body(db)
        finally:
            server.db = was

    return asyncio.run(go())


async def _seed(db, states, *, compensation="fixed", agreed=None):
    """One collaboration at each state, on a campaign we run and one we don't."""
    brand = ObjectId()
    await db.users.insert_one({"_id": brand, "role": "brand_manager", "name": "Meera"})
    await db.brand_profiles.insert_one(
        {"user_id": brand, "business_name": "Cafe Kora", "verified": True}
    )
    now = datetime.now(timezone.utc)
    ids = {}
    for owner in ("weare", "brand"):
        campaign = ObjectId()
        await db.campaigns.insert_one(
            {
                "_id": campaign,
                "brand_id": brand,
                "title": f"Run by {owner}",
                "status": "in_progress",
                "campaign_type": "personal_table",
                "execution_owner": owner,
                "compensation_type": compensation,
                "budget_per_creator": 100,
                "creators_needed": 3,
                "created_at": now,
            }
        )
        for state in states:
            creator, collab = ObjectId(), ObjectId()
            await db.users.insert_one({"_id": creator, "role": "creator", "name": "Dev"})
            await db.creator_profiles.insert_one({"user_id": creator, "name": "Dev"})
            await db.collaborations.insert_one(
                {
                    "_id": collab,
                    "campaign_id": campaign,
                    "creator_id": creator,
                    "state": state,
                    "agreed_amount": agreed,
                    "created_at": now,
                    "updated_at": now,
                }
            )
            ids[(owner, state)] = str(collab)
    return ids


@pytest.mark.parametrize("state", ["verified", "content_submitted"])
def test_the_brands_decision_is_ours_on_a_campaign_we_run(state):
    ours = server._console_next_step(state, OURS)
    theirs = server._console_next_step(state, THEIRS)
    assert (ours["next_owner"], theirs["next_owner"]) == ("admin", "brand")
    # Still made on the page: Advance refuses both, whoever runs it.
    assert not ours["can_advance"] and not theirs["can_advance"]


def test_waiting_on_a_post_is_the_creators():
    assert server._console_next_step("attended", OURS)["next_owner"] == "creator"
    assert not server._is_ours_to_move("attended", OURS, ADMIN)


def test_the_queue_and_its_badge_hold_the_same_rows():
    states = [s for s in server.COLLAB_STATE_ORDER] + ["declined", "cancelled"]

    async def body(db):
        ids = await _seed(db, states)
        listed = await server.list_all_collaborations(user=ADMIN)
        rows = {
            row["id"]
            for group in listed["by_state"].values()
            for row in group
            if row["ours_to_move"]
        }
        return ids, rows, await server._count_ours_to_move({}, ADMIN)

    ids, rows, badge = run(body)
    assert ids[("weare", "verified")] in rows
    assert ids[("weare", "content_submitted")] in rows
    assert ids[("brand", "verified")] not in rows
    assert ids[("brand", "content_submitted")] not in rows
    assert ids[("weare", "in_payment")] not in rows
    assert badge == len(rows) > 0


def test_a_team_member_is_not_sent_to_a_decision_they_cannot_make():
    team = {**ADMIN, "role": "weare_team"}
    assert not server._is_ours_to_move("verified", OURS, team)
    assert not server._is_ours_to_move("content_submitted", OURS, team)
    assert server._is_ours_to_move("applied", OURS, team)


def test_the_frozen_terms_carry_the_brands_name():
    async def body(db):
        ids = await _seed(db, ["accepted"])
        collab = await db.collaborations.find_one(
            {"_id": ObjectId(ids[("weare", "accepted")])}
        )
        campaign = await db.campaigns.find_one({"_id": collab["campaign_id"]})
        await server._issue_terms_snapshot(collab, campaign)
        return await db.collaborations.find_one({"_id": collab["_id"]})

    assert run(body)["terms"]["brand_name"] == "Cafe Kora"


@pytest.mark.parametrize(
    "compensation, state, agreed, offered",
    [
        ("fixed", "accepted", 100.0, True),
        ("fixed", "commercial_agreed", 100.0, False),
        # The brief's fee was edited after this one was agreed.
        ("fixed", "commercial_agreed", 80.0, True),
        ("negotiated", "commercial_agreed", 100.0, True),
        ("barter", "commercial_agreed", None, False),
    ],
)
def test_the_fee_box_shows_only_while_it_can_do_something(
    compensation, state, agreed, offered
):
    async def body(db):
        ids = await _seed(db, [state], compensation=compensation, agreed=agreed)
        return await server.get_application(ids[("weare", state)], ADMIN)

    actions = run(body)["actions"]
    assert actions["can_agree_commercial"] is offered
    assert actions["fee_is_correction"] is (state == "commercial_agreed")
