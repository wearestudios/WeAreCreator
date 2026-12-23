"""An admin posts a campaign for a client who has no account here, a brief that
pays only a travel allowance, and the campaign ID in the share link.

Driven through the real handlers, and the rows read back."""

import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from fastapi import HTTPException
from pydantic import ValidationError

import test_lifecycle_harness as harness
import server

SRC = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
ADMIN = {"_id": ObjectId(), "role": "admin", "name": "Admin"}


class Req:
    base_url = "https://api.example/"


def brief(**over):
    now = datetime.now(timezone.utc)
    body = {
        "brand_name": "Third Wave", "title": "Tasting", "brief": "Shoot the menu.",
        "deliverable_items": [{"type": "reel", "quantity": 1}],
        "budget_per_creator": 5000, "category": "fnb", "area": "Indiranagar",
        "creators_needed": 2, "campaign_type": "personal_table",
        "start_date": now - timedelta(days=1), "end_date": now + timedelta(days=14),
    }
    body.update(over)
    return server.AdminCreateCampaignPayload(**{k: v for k, v in body.items() if v is not None})


async def post(**over):
    return await server.admin_create_campaign(brief(**over), ADMIN)


class TestABrandIsJustAName:
    def test_a_name_is_enough_to_go_live(self):
        async def body(db):
            out = await post()
            campaign = await db.campaigns.find_one({"_id": ObjectId(out["id"])})
            profile = await db.brand_profiles.find_one({"user_id": campaign["brand_id"]})
            account = await db.users.find_one({"_id": campaign["brand_id"]})
            return out, campaign, profile, account

        out, campaign, profile, account = harness.run(body)
        assert out["status"] == "open"
        assert server._execution_owner(campaign) == "weare"
        assert profile["business_name"] == "Third Wave"
        assert re.fullmatch(r"BR\d{8}", profile["reference"])
        # No door: nothing to sign in with.
        assert account["password_hash"] is None
        assert not account.get("phone") and not account.get("email")

    def test_the_same_name_is_the_same_brand(self):
        async def body(db):
            await post()
            await post(brand_name="  third   WAVE ")
            return await db.brand_profiles.count_documents({}), await db.campaigns.distinct("brand_id")

        profiles, brands = harness.run(body)
        assert profiles == 1 and len(brands) == 1

    def test_a_name_with_an_account_is_refused_rather_than_borrowed(self):
        async def body(db):
            await db.brand_profiles.insert_one(
                {"user_id": ObjectId(), "business_name": "Third Wave", "verified": True}
            )
            with pytest.raises(HTTPException) as exc:
                await post()
            return exc.value, await db.campaigns.count_documents({})

        exc, campaigns = harness.run(body)
        assert exc.status_code == 409 and exc.detail["code"] == "brand_has_account"
        assert campaigns == 0

    @pytest.mark.parametrize("over", [
        {"brand_name": None}, {"brand_name": "  "}, {"brand_id": str(ObjectId())},
    ])
    def test_exactly_one_of_the_two(self, over):
        with pytest.raises(ValidationError):
            brief(**over)

    def test_nobody_is_messaged_and_no_page_is_public(self):
        async def body(db):
            out = await post()
            campaign = await db.campaigns.find_one({"_id": ObjectId(out["id"])})
            manager = await server._brand_manager_user(campaign["brand_id"])
            with pytest.raises(HTTPException) as exc:
                await server.public_brand_page(str(campaign["brand_id"]), Req())
            page = (await server.public_campaign_page(out["id"], Req())).body.decode()
            brands = await server._load_brand_map([campaign["brand_id"]])
            shape = server._serialize_campaign(
                campaign, brands[campaign["brand_id"]], payout_default=7
            )
            return manager, exc.value.status_code, page, shape

        manager, status, page, shape = harness.run(body)
        assert manager is None and status == 404
        assert "Third Wave" in page and "/brands/" not in page
        # `BrandName` links on this id, so there is none to link on.
        assert shape["brand_id"] is None and shape["brand_name"] == "Third Wave"

    def test_the_check_on_it_never_lapses(self):
        async def body(db):
            await post()
            return await server._brand_publish_block(await db.brand_profiles.find_one({}))

        assert harness.run(body) is None


class TestTravelAllowance:
    def test_it_needs_an_amount(self):
        async def body(db):
            with pytest.raises(HTTPException) as exc:
                await post(compensation_type="travel", budget_per_creator=0)
            return exc.value

        exc = harness.run(body)
        assert exc.status_code == 422 and exc.detail == server.TRAVEL_NEEDS_AN_AMOUNT

    def test_the_share_page_never_calls_it_a_fee(self):
        async def body(db):
            out = await post(compensation_type="travel", budget_per_creator=800)
            return (await server.public_campaign_page(out["id"], Req())).body.decode()

        page = harness.run(body)
        assert "₹800 travel allowance" in page
        assert "Paid brief" not in page

    def test_the_amount_is_the_briefs_and_is_locked(self):
        campaign = {"compensation_type": "travel", "budget_per_creator": 800}
        assert server._resolve_agreed_amount(campaign, None) == 800
        with pytest.raises(HTTPException):
            server._resolve_agreed_amount(campaign, 900)

    def test_it_is_still_paid(self):
        """Unlike barter there is money to send, so the payment rung stays."""
        ladder = server._collab_ladder({"compensation_type": "travel"})
        assert "in_payment" in ladder

    def test_it_is_out_of_the_feed_until_a_creator_asks(self):
        async def body(db):
            await post(compensation_type="travel", budget_per_creator=800)
            uid = ObjectId()
            user = {"_id": uid, "role": "creator"}
            await db.creator_profiles.insert_one({"user_id": uid, "verification_status": "verified"})
            hidden = await server.list_campaigns(user=user)
            await db.creator_profiles.update_one(
                {"user_id": uid}, {"$set": {"show_barter_briefs": True}}
            )
            return hidden, await server.list_campaigns(user=user)

        def titles(rows):
            import json
            rows = json.loads(rows.body) if hasattr(rows, "body") else rows
            return [r["title"] for r in rows]

        hidden, shown = harness.run(body)
        assert titles(hidden) == [] and titles(shown) == ["Tasting"]

    def test_the_two_lists_of_kinds_agree(self):
        source = (SRC / "lib" / "compensation.js").read_text()
        for kind in server.CompensationType.__args__:
            assert f'"{kind}"' in source


class TestTheLinkCarriesTheCampaignId:
    def test_the_id_opens_the_page_and_so_does_an_old_link(self):
        async def body(db):
            out = await post()
            campaign = await db.campaigns.find_one({"_id": ObjectId(out["id"])})
            ref = campaign["reference"]
            pages = [
                (await server.public_campaign_page(code, Req())).body.decode()
                for code in (ref, ref.lower(), out["id"])
            ]
            return ref, out, pages

        ref, out, pages = harness.run(body)
        assert re.fullmatch(r"CM\d{8}", ref) and out["share_code"] == ref
        for page in pages:
            assert "Tasting" in page
            assert re.search(rf'rel="canonical" href="[^"]*/c/{ref}"', page)
            assert f"<dt>Campaign ID</dt><dd>{ref}</dd>" in page

    @pytest.mark.parametrize("code", ["CM99999999", "BR10984738", "CMP-0001", "nope"])
    def test_anything_else_is_a_404(self, code):
        async def body(db):
            await post()
            with pytest.raises(HTTPException) as exc:
                await server.public_campaign_page(code, Req())
            return exc.value.status_code

        assert harness.run(body) == 404

    @pytest.mark.parametrize("over", [{"status": "draft"}, {"visibility": "private"}])
    def test_the_id_stays_ours_while_there_is_nothing_to_share(self, over):
        campaign = {"_id": ObjectId(), "status": "open", "reference": "CM10984738", **over}
        assert server._share_code(campaign) is None

    def test_a_private_brief_is_a_404_by_its_id_too(self):
        async def body(db):
            out = await post(visibility="private")
            ref = (await db.campaigns.find_one({"_id": ObjectId(out["id"])}))["reference"]
            with pytest.raises(HTTPException) as exc:
                await server.public_campaign_page(ref, Req())
            return exc.value.status_code

        assert harness.run(body) == 404

    def test_every_share_control_uses_it(self):
        for path in SRC.rglob("*.jsx"):
            text = path.read_text()
            for use in re.findall(r"<ShareButton\n(.*?)/>", text, re.S):
                assert "code={shareCode(" in use, path.name
