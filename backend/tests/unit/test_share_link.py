"""The public campaign page carries the whole brief, and whoever runs the
campaign can copy its link. Pages are rendered through the real handler."""

import asyncio
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient

import server

SRC = Path(server.__file__).resolve().parents[1] / "frontend" / "src"


class Req:
    base_url = "https://api.example/"


# Midnight on 5 January in Bengaluru, which is still the 4th in UTC.
IST_MIDNIGHT = datetime(2027, 1, 4, 18, 30, tzinfo=timezone.utc)

FULL = {
    "title": "Winter menu", "brief": "Shoot the new menu.", "status": "open",
    "campaign_type": "personal_table", "category": "fnb", "city": "Bengaluru",
    "area": "Indiranagar", "creators_needed": 3, "compensation_type": "fixed",
    "budget_per_creator": 8000, "deliverables": "1 reel · 3 stories",
    "start_date": IST_MIDNIGHT, "end_date": IST_MIDNIGHT + timedelta(days=10),
    "shoot_windows": [{"key": "evening", "start": "18:00", "end": "21:00"}],
    "restricted_days": [0], "travel_allowance": True, "travel_allowance_amount": 500,
    "requires_draft_approval": True, "draft_review_days": 3, "revisions_included": 2,
    "usage_rights": "paid_usage", "usage_duration_days": 30,
    "brief_dos": ["Show the dosa"], "brief_donts": ["No <b>queue</b>"],
    "mandatory_hashtags": ["#winter"], "mandatory_mentions": ["@cafe"],
    "caption_guidance": "Mention the season",
    "brand_assets": [{"label": "Logo pack", "url": "https://files.example/secret-folder"}],
    # What an applicant is not shown in the app either.
    "venue_address": "PLANTED-ADDRESS", "venue_instructions": "PLANTED-DOOR",
    "on_site_contact": "PLANTED-CONTACT", "total_budget": 777777,
    "campaign_fee": 555555, "manager_phone": "+919900000001",
}


def render(slots=(), **changes):
    server.db = AsyncMongoMockClient()["t"]

    async def go():
        brand = ObjectId()
        await server.db.brand_profiles.insert_one(
            {"user_id": brand, "business_name": "Cafe", "tagline": "All day dosa",
             "verified": True, "contact_phone": "+919900000002"}
        )
        oid = (
            await server.db.campaigns.insert_one({**FULL, "brand_id": brand, **changes})
        ).inserted_id
        for at in slots:
            await server.db.campaign_slots.insert_one(
                {"campaign_id": oid, "starts_at": at, "capacity": 4, "booked_count": 1}
            )
        resp = await server.public_campaign_page(str(oid), Req())
        return resp.body.decode(), str(oid)

    return asyncio.run(go())


@pytest.mark.parametrize("shown", [
    "Shoot the new menu.", "₹8,000 per creator", "1 reel · 3 stories", "All day dosa",
    "Food &amp; drink", "6:00 pm to 9:00 pm", "Not on Monday", "Travel covered up to ₹500.",
    "Show the dosa", "#winter", "@cafe", "Mention the season", "within 3 days",
    "Up to 2 rounds", "(30 days)", "Paid partnership",
])
def test_the_page_carries_the_whole_brief(shown):
    assert shown.lower() in render()[0].lower()


def test_dates_are_the_ones_in_bengaluru():
    page, _ = render()
    assert "5 Jan 2027 to 15 Jan 2027" in page
    assert "4 Jan 2027" not in page


def test_a_launch_says_its_hour_and_a_group_event_its_sittings():
    seven_pm = datetime(2027, 1, 5, 13, 30, tzinfo=timezone.utc)
    dates = {"start_date": None, "end_date": None, "event_date": seven_pm}
    assert "5 Jan 2027, 7:00 pm" in render(campaign_type="launch", **dates)[0]
    page = render(
        [seven_pm + timedelta(hours=2), seven_pm], campaign_type="group_event", **dates
    )[0]
    assert "5 Jan 2027 (sittings at 7:00 pm, 9:00 pm)" in page


def test_what_stays_off_the_page():
    page, _ = render()
    for private in ("PLANTED", "777777", "777,777", "555555", "555,555", "99000000",
                    "secret-folder"):
        assert private not in page
    assert "once you sign in" in page, "it still says the files exist"


@pytest.mark.parametrize("owner", ["weare", "brand"])
def test_who_runs_it_is_never_said(owner):
    page = render(execution_owner=owner)[0].lower()
    assert "run by" not in page


def test_everything_typed_is_escaped():
    page, _ = render()
    assert "<b>queue</b>" not in page and "No &lt;b&gt;queue" in page


def test_a_barter_brief_says_what_it_offers_and_promises_no_payment():
    page, _ = render(compensation_type="barter", barter_description="Dinner for two")
    assert "Dinner for two" in page and "<b>Barter</b>" in page
    for wrong in ("Paid brief", "₹8,000", "When you're paid"):
        assert wrong not in page


def test_an_unstated_field_has_no_row():
    page, _ = render(travel_allowance=None, shoot_windows=None, restricted_days=None,
                     **{f: None for f in server.BRIEF_DETAIL_FIELDS})
    for heading in (">Travel<", ">Shoot hours<", "What to get right"):
        assert heading not in page


def test_applying_goes_through_creator_sign_up_and_comes_back():
    page, oid = render()
    assert page.count(f"/signup?role=creator&amp;next=%2Fcampaigns%2F{oid}") == 1


@pytest.mark.parametrize("status", ["draft", "pending_review", "paused", "in_progress", "closed"])
def test_a_link_is_offered_exactly_when_the_page_answers(status):
    js = (SRC / "lib" / "shareLink.js").read_text()
    offered = re.findall(r'"(\w+)"', re.search(r"SHAREABLE_STATUSES = \[(.*?)\]", js)[1])
    assert set(offered) == set(server.LIVE_CAMPAIGN_STATUSES)
    assert "!isPrivate(campaign)" in js
    with pytest.raises(HTTPException) as refused:
        render(status=status)
    assert refused.value.status_code == 404


@pytest.mark.parametrize("path,component", [
    ("components/admin/CampaignDetailPage.jsx", "<ShareLink campaign={campaign}"),
    ("pages/BrandCampaignApplicants.jsx", "<ShareLink campaign={campaign}"),
    ("components/admin/AdminCampaigns.jsx", "{canShare(peek) && ("),
    ("pages/BrandCampaigns.jsx", "{canShare(c) && ("),
])
def test_the_people_who_run_it_can_copy_the_link(path, component):
    assert component in (SRC / path).read_text()


def test_the_brands_board_knows_a_private_brief():
    """Without the key, `isPrivate` reads the brief as public and the board
    would offer a dead link."""
    server.db = AsyncMongoMockClient()["t"]

    async def go():
        brand = ObjectId()
        await server.db.brand_profiles.insert_one(
            {"user_id": brand, "business_name": "Cafe", "verified": True,
             "verified_at": datetime.now(timezone.utc)}
        )
        oid = (await server.db.campaigns.insert_one(
            {**FULL, "brand_id": brand, "visibility": "private"})).inserted_id
        user = {"_id": str(brand), "brand_id": brand, "role": "brand_manager"}
        return await getattr(server, BOARD)(str(oid), user=user)

    assert asyncio.run(go())["campaign"]["visibility"] == "private"


BOARD = next(
    r.endpoint.__name__ for r in server.brand_router.routes
    if r.path.endswith("/campaigns/{campaign_id}/applicants") and "GET" in r.methods
)
