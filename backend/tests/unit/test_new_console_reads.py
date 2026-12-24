"""The reads the redesigned console is built on, driven against a database.

The December 2026 redesign gave Payments and Campaign results a screen each,
put counts on the campaign tabs, a photograph and a balance on each brand's
card, and names on the activity log. Each of those is a number or a name that
somebody acts on, so these seed rows, call the handler and read the answer
back, rather than checking that the handler mentions a word.
"""
import asyncio
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from bson import ObjectId
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient

import ai
import server

NOW = datetime.now(timezone.utc)
UPI, ACCOUNT, PAN = "aditi.secret@okaxis", "998877665544", "ABCDE1234F"


def days_ago(n):
    return NOW - timedelta(days=n)


@pytest.fixture
def world():
    """Two brands. The team member is on the first only."""
    loop = asyncio.new_event_loop()
    keep, server.db = server.db, AsyncMongoMockClient()["console_reads"]
    w = SimpleNamespace(db=server.db, run=loop.run_until_complete)
    w.mine, w.theirs, w.aditi, w.rhea = (ObjectId() for _ in range(4))
    w.admin = {"_id": ObjectId(), "role": "admin", "name": "Admin"}
    w.team = {"_id": ObjectId(), "role": "weare_team", "name": "Team", "assigned_brand_ids": [w.mine]}

    async def seed():
        await w.db.users.insert_many(
            [
                {"_id": w.mine, "role": "brand_manager", "name": "Nisha"},
                {"_id": w.theirs, "role": "brand_manager", "name": "Omar"},
                {"_id": w.aditi, "role": "creator", "name": "Aditi"},
                {"_id": w.rhea, "role": "creator", "name": "Rhea"},
                w.admin,
                w.team,
            ]
        )
        await w.db.brand_profiles.insert_many(
            [
                {"user_id": w.mine, "business_name": "Oak Table", "verified": True, "verified_at": NOW},
                {"user_id": w.theirs, "business_name": "Blue Door", "verified": True, "verified_at": NOW},
            ]
        )
        await w.db.creator_profiles.insert_many(
            [
                {
                    "user_id": w.aditi, "payout_method": "bank", "payout_upi": UPI,
                    "payout_account_name": "Aditi", "payout_account_number": ACCOUNT,
                    "payout_ifsc": "HDFC0001234", "pan": PAN,
                },
                {"user_id": w.rhea},
            ]
        )

    async def campaign(brand=None, **kw):
        doc = {
            "_id": ObjectId(), "brand_id": brand or w.mine, "title": "Dinner", "status": "open",
            "compensation_type": "fixed", "budget_per_creator": 8000, "creators_needed": 2,
            "created_at": days_ago(40), **kw,
        }
        await w.db.campaigns.insert_one(doc)
        return doc["_id"]

    async def collab(campaign_id, creator=None, **kw):
        doc = {
            "_id": ObjectId(), "campaign_id": campaign_id, "creator_id": creator or w.aditi,
            "state": "applied", "created_at": days_ago(40), "state_since": days_ago(1), **kw,
        }
        await w.db.collaborations.insert_one(doc)
        return doc["_id"]

    async def payment(collab_id, **kw):
        doc = {
            "_id": ObjectId(), "collaboration_id": collab_id, "state": "pending",
            "creator_payout": 8000, "platform_fee": 1200, "brand_invoice_amount": 9200,
            "brand_invoice_state": "pending", "created_at": days_ago(1), **kw,
        }
        await w.db.payments.insert_one(doc)
        return doc["_id"]

    w.campaign, w.collab, w.payment = campaign, collab, payment
    w.run(seed())
    try:
        yield w
    finally:
        loop.close()
        server.db = keep


def refused(world, coro):
    with pytest.raises(HTTPException) as e:
        world.run(coro)
    return e.value.status_code


def admits(fn, role) -> bool:
    """Runs the route's own role guard; calling a handler directly skips it."""
    import inspect

    guard = inspect.signature(fn).parameters["user"].default.dependency
    loop = asyncio.new_event_loop()
    try:
        loop.run_until_complete(guard(user={"_id": ObjectId(), "role": role}))
        return True
    except HTTPException:
        return False
    finally:
        loop.close()


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------


class TestPayments:
    def approved(self, w, days, campaign=None, **kw):
        cid = campaign or w.run(w.campaign())
        return w.run(
            w.collab(cid, state="in_payment", agreed_amount=8000, content_approved_at=days_ago(days), **kw)
        )

    def test_the_wait_is_counted_from_the_approval_and_the_longest_is_first(self, world):
        """WeAre's bar: *"pending over 15 days after content approval"*."""
        for days in (14, 15, 3):
            world.run(world.payment(self.approved(world, days)))
        out = world.run(server.list_admin_payments(user=world.admin))
        assert [r["days"] for r in out["due"]] == [15, 14, 3]
        assert [r["over"] for r in out["due"]] == [True, False, False]
        assert out["totals"]["over_count"] == 1 and out["totals"]["over"] == 8000
        assert out["totals"]["due_count"] == 3 and out["totals"]["due"] == 24000

    def test_approved_work_nobody_has_raised_a_payment_for_is_owed(self, world):
        """It has no row in `payments`, so a list built from that collection
        alone would leave out exactly the ones that were forgotten."""
        self.approved(world, 5)
        row = world.run(server.list_admin_payments(user=world.admin))["due"][0]
        assert row["to_raise"] is True and row["payment_id"] is None and row["amount"] == 8000

    def test_a_kill_fee_is_owed_from_the_day_it_was_raised(self, world):
        cid = world.run(world.collab(world.run(world.campaign()), state="cancelled"))
        world.run(world.payment(cid, is_kill_fee=True, creator_payout=2000, created_at=days_ago(16)))
        row = world.run(server.list_admin_payments(user=world.admin))["due"][0]
        assert row["kill_fee"] and row["amount"] == 2000 and row["days"] == 16 and row["over"]

    def test_a_disputed_one_is_listed_and_marked(self, world):
        cid = self.approved(world, 20, dispute={"state": "open"})
        world.run(world.payment(cid, frozen=True))
        assert world.run(server.list_admin_payments(user=world.admin))["due"][0]["frozen"] is True

    def test_paid_and_refunded_are_not_due(self, world):
        world.run(world.payment(self.approved(world, 9), state="paid", paid_at=days_ago(2)))
        world.run(world.payment(self.approved(world, 9), state="paid", paid_at=days_ago(300)))
        gone = world.run(world.collab(world.run(world.campaign()), state="cancelled"))
        world.run(world.payment(gone, state="refunded", brand_invoice_state="void"))
        out = world.run(server.list_admin_payments(user=world.admin))
        assert out["due"] == []
        # Every paid one is listed; the total is the window it names.
        assert len(out["paid"]) == 2
        assert out["totals"]["paid"] == 8000 and out["totals"]["paid_count"] == 1

    def test_no_account_number_or_pan_leaves_whole(self, world):
        world.run(world.payment(self.approved(world, 2)))
        body = str(world.run(server.list_admin_payments(user=world.admin)))
        for secret in (UPI, ACCOUNT, PAN):
            assert secret not in body
        assert ACCOUNT[-4:] in body, "the last four are how somebody checks the account"

    def test_a_team_member_sees_their_brands_and_no_others(self, world):
        world.run(world.payment(self.approved(world, 2)))
        world.run(world.payment(self.approved(world, 2, world.run(world.campaign(world.theirs)))))
        everything = world.run(server.list_admin_payments(user=world.admin))
        mine = world.run(server.list_admin_payments(user=world.team))
        assert everything["totals"]["due_count"] == 2
        assert {r["brand_name"] for r in mine["due"]} == {"Oak Table"}
        assert mine["totals"]["due_count"] == mine["totals"]["from_brands_count"] == 1
        asked = world.run(server.list_admin_payments(brand_id=str(world.theirs), user=world.team))
        assert asked["due"] == [] and asked["totals"]["from_brands"] == 0

    def test_somebody_on_no_brand_yet_sees_nothing(self, world):
        world.run(world.payment(self.approved(world, 2)))
        out = world.run(
            server.list_admin_payments(user={**world.team, "assigned_brand_ids": []})
        )
        assert out["due"] == [] and out["totals"]["from_brands_count"] == 0

    def test_who_may_open_it(self):
        assert [admits(server.list_admin_payments, r) for r in ("admin", "weare_team")] == [True, True]
        for role in ("creator", "brand_manager", "campaign_manager"):
            assert not admits(server.list_admin_payments, role), role


# ---------------------------------------------------------------------------
# Campaign results
# ---------------------------------------------------------------------------


class TestResults:
    def reading(self, w, campaign, live=10, captured=1, paid=None, **metrics):
        cid = w.run(w.collab(campaign, state="closed", content_submitted_at=days_ago(live)))
        w.run(
            w.db.content_performance.insert_one(
                {"collaboration_id": cid, "campaign_id": campaign, "captured_at": days_ago(captured), **metrics}
            )
        )
        if paid:
            w.run(w.payment(cid, state="paid", creator_payout=paid, paid_at=days_ago(1)))

    def test_nothing_measured_is_unknown_and_not_zero(self, world):
        self.reading(world, world.run(world.campaign()), views=None)
        out = world.run(server.admin_campaign_results(user=world.admin))
        assert out["views"] is None and out["shares"] is None
        assert out["cost_per_thousand_views"] is None
        assert out["best"] == [] and out["campaigns"] == 0

    def test_the_window_is_when_it_went_live_not_when_it_was_read(self, world):
        """A post from last year read again this morning is last year's work."""
        cid = world.run(world.campaign())
        self.reading(world, cid, live=200, captured=0, views=50000)
        self.reading(world, cid, live=20, captured=0, views=1000)
        assert world.run(server.admin_campaign_results(days=30, user=world.admin))["views"] == 1000
        assert world.run(server.admin_campaign_results(days=365, user=world.admin))["views"] == 51000

    def test_the_cost_counts_paid_work_on_both_sides(self, world):
        """Views we got for a dinner would otherwise lower the cost of the
        ones we paid for, and report a price nobody was charged."""
        cid = world.run(world.campaign())
        self.reading(world, cid, views=20000, paid=8000)
        barter = world.run(world.campaign(compensation_type="barter", title="Supper"))
        self.reading(world, barter, views=80000)
        out = world.run(server.admin_campaign_results(user=world.admin))
        assert out["views"] == 100000
        assert out["cost_per_thousand_views"] == 400

    def test_the_best_are_by_views_with_their_brand(self, world):
        self.reading(world, world.run(world.campaign(title="Small")), views=10)
        self.reading(world, world.run(world.campaign(world.theirs, title="Big")), views=99)
        out = world.run(server.admin_campaign_results(user=world.admin))
        assert [(b["title"], b["brand_name"]) for b in out["best"]] == [
            ("Big", "Blue Door"), ("Small", "Oak Table"),
        ]
        one = world.run(server.admin_campaign_results(brand_id=str(world.mine), user=world.admin))
        assert [b["title"] for b in one["best"]] == ["Small"] and one["views"] == 10

    def test_months_are_months_here(self, world):
        """Finished at 1am on the 1st in Bengaluru is still the last evening
        of the month before in UTC."""
        today = server._ist(NOW)
        first = today.replace(day=1, hour=1, minute=0, second=0, microsecond=0)
        if first > today:
            pytest.skip("the first hour of a month")
        world.run(world.campaign(status="closed", state_since=first.astimezone(timezone.utc)))
        world.run(world.campaign(status="open", state_since=first.astimezone(timezone.utc)))
        months = world.run(server.admin_campaign_results(user=world.admin))["finished_by_month"]
        assert len(months) == server.RESULTS_MONTHS
        assert months[-1] == {"month": today.strftime("%Y-%m"), "campaigns": 1}
        assert [m["month"] for m in months] == sorted(m["month"] for m in months)

    def test_what_it_refuses(self, world):
        assert refused(world, server.admin_campaign_results(days=45, user=world.admin)) == 422
        assert refused(world, server.admin_campaign_results(brand_id="x", user=world.admin)) == 422
        assert admits(server.admin_campaign_results, "admin")
        assert not admits(server.admin_campaign_results, "weare_team")


# ---------------------------------------------------------------------------
# The lists
# ---------------------------------------------------------------------------


class TestCampaignTabs:
    def test_a_tab_is_a_stage_and_its_number_is_its_list(self, world):
        for status in ("open", "upcoming", "in_progress", "completed", "closed", "draft"):
            world.run(world.campaign(status=status))
        world.run(world.campaign(world.theirs, status="open"))
        for tab, expected in (("live", 4), ("finished", 2), ("draft", 1)):
            out = world.run(server.list_all_campaigns(status=tab, user=world.admin))
            assert out["total"] == len(out["campaigns"]) == out["counts"][tab] == expected, tab

    def test_the_other_filters_move_the_numbers_and_the_tab_does_not(self, world):
        world.run(world.campaign(status="open"))
        world.run(world.campaign(status="draft"))
        world.run(world.campaign(world.theirs, status="open"))
        out = world.run(
            server.list_all_campaigns(status="draft", brand_id=str(world.mine), user=world.admin)
        )
        assert out["counts"]["live"] == 1 and out["counts"]["draft"] == 1
        assert world.run(server.list_all_campaigns(user=world.team))["counts"]["live"] == 1

    def test_the_card_says_why_a_brief_was_sent_back(self, world):
        world.run(world.campaign(status="draft", review_reason="Name the dish"))
        out = world.run(server.list_all_campaigns(user=world.admin))
        assert out["campaigns"][0]["review_reason"] == "Name the dish"

    def test_a_word_that_is_neither_is_refused(self, world):
        assert refused(world, server.list_all_campaigns(status="running", user=world.admin)) == 422


class TestBrandCards:
    def card(self, w, brand):
        out = w.run(server.list_brands_for_review(user=w.admin))
        rows = out["brands"] if isinstance(out, dict) else out
        return next(r for r in rows if r["user_id"] == str(brand))

    def test_the_picture_is_their_newest_campaign_that_has_one(self, world):
        world.run(world.campaign(cover_image_url="/uploads/old.webp", created_at=days_ago(30)))
        world.run(world.campaign(cover_image_url="/uploads/new.webp", created_at=days_ago(5)))
        world.run(world.campaign(created_at=days_ago(1)))
        assert self.card(world, world.mine)["cover_image_url"] == "/uploads/new.webp"
        assert self.card(world, world.theirs)["cover_image_url"] is None

    def test_quiet_is_the_dormant_screens_own_rule(self, world):
        world.run(world.campaign(created_at=days_ago(server.DORMANT_AFTER_DAYS - 1)))
        world.run(world.campaign(world.theirs, created_at=days_ago(server.DORMANT_AFTER_DAYS + 1)))
        assert self.card(world, world.mine)["quiet"] is False
        assert self.card(world, world.theirs)["quiet"] is True

    def test_to_collect_leaves_out_what_is_settled_or_undone(self, world):
        camp = world.run(world.campaign())
        for kw in (
            {"brand_invoice_state": "pending"},
            {"brand_invoice_state": server.INVOICE_ISSUED, "state": "paid"},
            {"brand_invoice_state": "settled", "state": "paid"},
            {"brand_invoice_state": "void", "state": "refunded"},
            {"brand_invoice_state": "pending", "state": "cancelled"},
        ):
            world.run(world.payment(world.run(world.collab(camp)), **kw))
        assert self.card(world, world.mine)["to_collect"] == 2 * 9200


class TestCalendar:
    def shoots(self, w, user, **kw):
        return {e["campaign_title"] for e in w.run(server.shoot_calendar(user=user, **kw))["entries"]}

    def test_a_team_members_calendar_ends_where_their_console_does(self, world):
        soon = NOW + timedelta(days=2)
        for brand, title in ((world.mine, "Ours"), (world.theirs, "Theirs")):
            world.run(world.collab(world.run(world.campaign(brand, title=title)), state="slot_booked", scheduled_at=soon))
        assert self.shoots(world, world.admin) == {"Ours", "Theirs"}
        assert self.shoots(world, world.admin, brand=str(world.theirs)) == {"Theirs"}
        assert self.shoots(world, world.team) == {"Ours"}
        # Naming somebody else's brand narrows to nothing; it does not widen.
        assert self.shoots(world, world.team, brand=str(world.theirs)) == set()
        nobody = {**world.team, "assigned_brand_ids": []}
        assert self.shoots(world, nobody) == set()


# ---------------------------------------------------------------------------
# The activity log
# ---------------------------------------------------------------------------


class TestTheLogNamesPeople:
    def line(self, w, kind, oid):
        w.run(
            w.db.audit_log.insert_one(
                {"actor_name": "Admin", "action": f"{kind}.x", "subject_type": kind,
                 "subject_id": str(oid), "created_at": NOW}
            )
        )

    def entries(self, w):
        out = w.run(server.list_audit_log(user=w.admin))
        return {r["subject_type"]: r for r in (out["entries"] if isinstance(out, dict) else out)}

    def test_each_kind_is_named_and_opens_its_own_page(self, world):
        camp = world.run(world.campaign(title="Brunch"))
        collab = world.run(world.collab(camp))
        pay = world.run(world.payment(collab))
        for kind, oid in (("campaign", camp), ("collaboration", collab), ("payment", pay), ("brand", world.mine)):
            self.line(world, kind, oid)
        got = {k: (r["subject_name"], r["href"]) for k, r in self.entries(world).items()}
        assert got == {
            "campaign": ("Brunch", f"/admin/campaigns/{camp}"),
            "collaboration": ("Aditi", f"/admin/collaborations/{collab}"),
            "payment": ("Aditi", f"/admin/collaborations/{collab}"),
            "brand": ("Oak Table", f"/admin/brands/{world.mine}"),
        }

    def test_an_erased_person_is_not_named_by_the_log(self, world):
        """The name is looked up, never stored on the line, so the log keeps
        the line and loses the person."""
        self.line(world, "user", world.aditi)
        assert self.entries(world)["user"]["subject_name"] == "Aditi"
        account = world.run(world.db.users.find_one({"_id": world.aditi}))
        world.run(server._erase_personal_data(account))
        assert "Aditi" not in str(self.entries(world)["user"]["subject_name"])

    def test_a_record_that_is_gone_has_no_link(self, world):
        self.line(world, "campaign", ObjectId())
        row = self.entries(world)["campaign"]
        assert row["subject_name"] is None and row["href"] is None


# ---------------------------------------------------------------------------
# Decisions
# ---------------------------------------------------------------------------


class TestSayingNo:
    @pytest.mark.parametrize(
        "state,admin", [("applied", True), ("verified", True), ("accepted", False)]
    )
    def test_the_button_is_offered_exactly_where_the_route_allows_it(self, world, state, admin):
        """After somebody is taken on, staff call it off, which is a different
        thing with a different message. The button used to stay up and answer
        a refusal."""
        cid = world.run(world.collab(world.run(world.campaign()), state=state))
        page = world.run(server.get_application(str(cid), user=world.admin))
        assert page["actions"]["can_decline"] is admin
        call = server.decline_applicant(
            str(cid), server.ReasonPayload(reason="Not this one"), user=world.admin
        )
        if admin:
            world.run(call)
            assert world.run(world.db.collaborations.find_one({"_id": cid}))["state"] == "declined"
        else:
            assert refused(world, call) == 409


class TestTheAdminsBriefWriter:
    def test_off_says_so_and_nothing_else(self, world, monkeypatch):
        monkeypatch.setattr(ai, "ai_configured", lambda: False)
        assert world.run(server.admin_brief_writer_status(user=world.admin)) == {"available": False}

    def test_it_is_not_read_as_a_campaign_id(self):
        paths = [
            r.path for r in server.app.routes
            if r.path.startswith("/api/admin/campaigns/") and "GET" in getattr(r, "methods", ())
        ]
        assert paths.index("/api/admin/campaigns/brief-writer") < paths.index(
            "/api/admin/campaigns/{campaign_id}"
        )

    def test_the_admins_ten_are_their_own(self, world, monkeypatch):
        """A draft for a client must not use up the drafts that client's own
        login has left today."""
        monkeypatch.setattr(ai, "ai_configured", lambda: True)
        limit = server.brief_writer.DRAFTS_PER_DAY
        world.run(
            world.db.brief_writer_uses.insert_one(
                {"brand_id": world.mine, "day": server.brief_writer.day_key(), "count": limit}
            )
        )
        assert world.run(server.admin_brief_writer_status(user=world.admin))["remaining"] == limit

    def test_only_an_admin_may_use_it(self):
        for fn in (server.admin_brief_writer_status, server.admin_draft_brief):
            assert admits(fn, "admin")
            assert not admits(fn, "weare_team") and not admits(fn, "brand_manager")
