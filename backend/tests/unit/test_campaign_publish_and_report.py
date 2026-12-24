"""An admin publishes the draft they wrote, and downloads who posted where.

A draft posted from the console had no way out: approve takes only a brief a
brand submitted, and a client with no account cannot submit one. So its share
link could never open. Driven through the handlers, rows read back."""

import csv
import io
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from fastapi import HTTPException

import server
import test_lifecycle_harness as harness
from test_posting_for_a_client import ADMIN, Req, post

SRC = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
TEAM = {"_id": ObjectId(), "role": "weare_team", "assigned_brand_ids": []}


async def publish(out, user=ADMIN):
    return await server.admin_publish_campaign(out["id"], user)


async def refused(out, user=ADMIN):
    with pytest.raises(HTTPException) as exc:
        await publish(out, user)
    return exc.value


class TestPublishingADraftWeWrote:
    def test_it_goes_live_and_the_share_link_opens(self):
        async def body(db):
            out = await post(status="draft")
            oid = ObjectId(out["id"])
            code = (await db.campaigns.find_one({"_id": oid}))["reference"]
            with pytest.raises(HTTPException) as before:
                await server.public_campaign_page(code, Req())
            result = await publish(out)
            row = await db.campaigns.find_one({"_id": oid})
            after = (await server.public_campaign_page(code, Req())).status_code
            audits = await db.audit_log.count_documents({"action": "campaign.publish"})
            return before.value.status_code, result, row, after, audits

        before, result, row, after, audits = harness.run(body)
        assert before == 404 and after == 200
        assert result["status"] == row["status"] == "open"
        assert row["reviewed_at"] and row["state_since"]
        assert audits == 1

    def test_a_start_date_ahead_makes_it_upcoming(self):
        async def body(db):
            now = datetime.now(timezone.utc)
            out = await post(status="draft", start_date=now + timedelta(days=3))
            return await publish(out)

        assert harness.run(body)["status"] == "upcoming"

    def test_a_duplicate_needs_dates_first(self):
        async def body(db):
            out = await post()
            copy = await server.admin_duplicate_campaign(out["id"], None, ADMIN)
            exc = await refused(copy)
            row = await db.campaigns.find_one({"_id": ObjectId(copy["id"])})
            return exc, row

        exc, row = harness.run(body)
        assert exc.status_code == 422 and "dates" in exc.detail
        assert row["status"] == "draft" and row["posted_by_weare"]

    def test_dates_that_have_passed_are_refused(self):
        async def body(db):
            out = await post(status="draft")
            past = datetime.now(timezone.utc) - timedelta(days=3)
            await db.campaigns.update_one(
                {"_id": ObjectId(out["id"])}, {"$set": {"end_date": past}}
            )
            return await refused(out)

        assert harness.run(body).status_code == 422

    @pytest.mark.parametrize("sent_back", [False, True])
    def test_a_brands_own_draft_is_theirs_to_send(self, sent_back):
        async def body(db):
            out = await post(status="draft")
            oid = ObjectId(out["id"])
            row = await db.campaigns.find_one({"_id": oid})
            await db.brand_profiles.update_one(
                {"user_id": row["brand_id"]}, {"$unset": {"managed_by_weare": ""}}
            )
            unset = {"posted_by_weare": ""}
            if sent_back:
                await db.campaigns.update_one(
                    {"_id": oid}, {"$set": {"reviewed_at": datetime.now(timezone.utc)}}
                )
            else:
                unset["reviewed_by"] = ""
            await db.campaigns.update_one({"_id": oid}, {"$unset": unset})
            exc = await refused(out)
            listed = await server.list_all_campaigns(user=ADMIN)
            return exc, await db.campaigns.find_one({"_id": oid}), listed["campaigns"][0]

        exc, row, listed = harness.run(body)
        assert exc.status_code == 409 and row["status"] == "draft"
        assert listed["staff_can_publish"] is False

    def test_only_a_draft(self):
        async def body(db):
            return await refused(await post())

        assert harness.run(body).status_code == 409

    def test_a_team_member_off_the_brand_gets_a_404(self):
        async def body(db):
            out = await post(status="draft")
            exc = await refused(out, TEAM)
            return exc, await db.campaigns.find_one({"_id": ObjectId(out["id"])})

        exc, row = harness.run(body)
        assert exc.status_code == 404 and row["status"] == "draft"

    def test_the_screens_are_told(self):
        async def body(db):
            out = await post(status="draft")
            listed = await server.list_all_campaigns(user=ADMIN)
            page = await server.get_admin_campaign_detail(out["id"], ADMIN)
            return listed["campaigns"][0], page

        row, page = harness.run(body)
        assert row["staff_can_publish"] and row["posted_by_weare"]
        assert page["campaign"]["staff_can_publish"] and page["totals"]["posts_in"] == 0


class TestTheReportOfPosts:
    def test_a_row_for_every_post(self):
        async def body(db):
            out = await post()
            cid = ObjectId(out["id"])
            people = [
                ("Tanvi", "tanvi", "closed", ["https://instagram.com/p/1", "https://instagram.com/p/2"]),
                ("=cmd()", "@kiran", "content_submitted", ["https://instagram.com/p/3"]),
                ("Rahul", None, "content_approved", []),
                ("Priya", "priya", "accepted", []),
            ]
            for name, handle, state, urls in people:
                uid = ObjectId()
                await db.users.insert_one({"_id": uid, "role": "creator", "phone": "+919900000099"})
                await db.creator_profiles.insert_one(
                    {"user_id": uid, "name": name, "instagram_handle": handle,
                     "email": "leak@example.com", "phone": "+919900000099"}
                )
                await db.collaborations.insert_one(
                    {"campaign_id": cid, "creator_id": uid, "state": state,
                     "content_urls": urls, "created_at": datetime.now(timezone.utc)}
                )
            response = await server.campaign_report(out["id"], format="posts", user=ADMIN)
            page = await server.get_admin_campaign_detail(out["id"], ADMIN)
            return response, page["totals"]["posts_in"]

        response, posts_in = harness.run(body)
        text = response.body.decode()
        rows = list(csv.reader(io.StringIO(text)))
        assert rows == [
            ["Influencer", "Instagram", "Post link"],
            ["'=cmd()", "@kiran", "https://instagram.com/p/3"],
            ["Rahul", "", ""],
            ["Tanvi", "@tanvi", "https://instagram.com/p/1"],
            ["Tanvi", "@tanvi", "https://instagram.com/p/2"],
        ]
        assert posts_in == 3
        assert "9900000099" not in text and "leak@" not in text
        assert response.headers["cache-control"] == "no-store"
        assert "attachment" in response.headers["content-disposition"]


def test_the_status_bar_knows_every_status():
    js = (SRC / "lib" / "campaignStage.js").read_text()
    for name in ("STAGE_OF", "NOTES"):
        block = re.search(rf"const {name} = \{{(.*?)\n\}};", js, re.S)[1]
        known = set(re.findall(r"^\s+(\w+):", block, re.M)) | {"paused"}
        assert known == set(server.CampaignStatus.__args__), name


def test_the_list_and_the_server_agree_on_whose_post_is_in():
    js = (SRC / "components" / "admin" / "AdminCampaigns.jsx").read_text()
    block = re.search(r"const DELIVERED_STATES = \[(.*?)\]", js, re.S)[1]
    assert tuple(re.findall(r'"(\w+)"', block)) == server.DELIVERED_COLLAB_STATES
