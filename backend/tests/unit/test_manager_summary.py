"""The campaign manager's own landing figures.

`/manager` opened on a list of cards and nothing else, so the two questions a
manager actually arrives with — how many people are turning up today, and what
is sitting on my desk — were answered by reading every card and doing the
arithmetic standing up. `attentionFor` raises the per-campaign signals on the
row, which is right for "this brief is in trouble" and no use at all for
"three drafts are waiting on me", because no row carries a draft.

Driven against a seeded world and read back, not swept: every figure here is a
join across three collections and the ways to get one wrong are all arithmetic.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server


class Day:
    async def build(self):
        self.db = AsyncMongoMockClient()["mgr"]
        server.db = self.db
        self.now = datetime.now(timezone.utc)
        # Noon IST today, so "today" is unambiguous however this runs.
        self.day = server._ist_day_start(self.now)

        self.manager, self.other, self.brand, self.creator = (
            ObjectId(), ObjectId(), ObjectId(), ObjectId(),
        )
        await self.db.users.insert_many(
            [
                {"_id": self.manager, "role": "campaign_manager", "name": "Rahul"},
                {"_id": self.other, "role": "campaign_manager", "name": "Tanvi"},
                {"_id": self.brand, "role": "brand_manager", "name": "Toit"},
                {"_id": self.creator, "role": "creator", "name": "Ana"},
            ]
        )
        self.manager_user = await self.db.users.find_one({"_id": self.manager})
        self.campaigns = {}
        return self

    async def campaign(self, key, *, mine=True, status="open", campaign_type="personal_table"):
        oid = ObjectId()
        self.campaigns[key] = oid
        await self.db.campaigns.insert_one(
            {
                "_id": oid,
                "brand_id": self.brand,
                "title": key,
                "status": status,
                "campaign_type": campaign_type,
                "manager_id": self.manager if mine else self.other,
                "created_at": self.now,
            }
        )
        return oid

    async def slot(self, key, *, hours_from_day_start=12.0, days=0):
        oid = ObjectId()
        await self.db.campaign_slots.insert_one(
            {
                "_id": oid,
                "campaign_id": self.campaigns[key],
                "starts_at": self.day + timedelta(days=days, hours=hours_from_day_start),
                "ends_at": self.day + timedelta(days=days, hours=hours_from_day_start + 2),
                "capacity": 4,
                "booked_count": 0,
            }
        )
        return oid

    async def booking(self, key, slot_id, *, state="slot_booked", checked_in=False,
                      no_show=False, confirmed=True):
        row = {
            "_id": ObjectId(),
            "campaign_id": self.campaigns[key],
            "creator_id": ObjectId(),
            "slot_id": slot_id,
            "state": state,
            "slot_booked_at": self.now,
            "slot_confirmed_at": self.now if confirmed else None,
        }
        if checked_in:
            row["checked_in_at"] = self.now
        if no_show:
            row["no_show_reported"] = True
        await self.db.collaborations.insert_one(row)
        return row["_id"]


_LOOP = None


@pytest.fixture
def day():
    global _LOOP
    keep = server.db
    _LOOP = asyncio.new_event_loop()
    try:
        yield _LOOP.run_until_complete(Day().build())
    finally:
        _LOOP.close()
        _LOOP = None
        server.db = keep


def run(coro):
    return _LOOP.run_until_complete(coro)


def summary(day):
    return run(server.manager_summary(user=day.manager_user))


class TestTheDay:
    def test_a_manager_with_nothing_gets_a_shape_rather_than_an_error(self, day):
        out = summary(day)
        assert out["today"]["shoots"] == 0
        assert out["today"]["next_shoot_at"] is None
        assert out["campaigns"] == {"live": 0, "total": 0}

    def test_it_counts_the_people_expected_today_and_who_has_arrived(self, day):
        run(day.campaign("mine"))
        slot = run(day.slot("mine"))
        run(day.booking("mine", slot))
        run(day.booking("mine", slot, state="attended", checked_in=True))
        out = summary(day)["today"]
        assert out["shoots"] == 1
        assert out["expected"] == 2
        assert out["checked_in"] == 1

    def test_a_no_show_is_not_somebody_who_is_expected(self, day):
        run(day.campaign("mine"))
        slot = run(day.slot("mine"))
        run(day.booking("mine", slot, no_show=True))
        assert summary(day)["today"]["expected"] == 0

    def test_checked_in_reads_the_stamp_and_not_the_state(self, day):
        """`attended` is reachable without anybody being at the door — the
        on-behalf route and the admin's advance both write it."""
        run(day.campaign("mine"))
        slot = run(day.slot("mine"))
        run(day.booking("mine", slot, state="attended"))
        out = summary(day)["today"]
        assert out["expected"] == 1
        assert out["checked_in"] == 0

    def test_an_evening_sitting_belongs_to_the_indian_day_it_is_in(self, day):
        """19:00 in Bengaluru is 13:30 UTC, so a day read off the stored
        value puts every evening shoot on tomorrow for everybody."""
        run(day.campaign("mine"))
        run(day.slot("mine", hours_from_day_start=19))
        assert summary(day)["today"]["shoots"] == 1

    def test_tomorrow_is_the_next_shoot_rather_than_today(self, day):
        run(day.campaign("mine"))
        run(day.slot("mine", days=3, hours_from_day_start=10))
        out = summary(day)["today"]
        assert out["shoots"] == 0
        assert out["next_shoot_at"] is not None


class TestWhatIsWaitingOnThisManager:
    def test_a_booking_nobody_answered_is_counted(self, day):
        run(day.campaign("mine"))
        slot = run(day.slot("mine"))
        run(day.booking("mine", slot, confirmed=False))
        assert summary(day)["awaiting"]["slots_to_answer"] == 1

    def test_a_draft_waiting_on_review_is_counted_and_a_frozen_one_is_not(self, day):
        """A disputed row is frozen — nobody may move it — so putting it on a
        list headed "waiting on you" is asking for work that will be refused."""
        run(day.campaign("mine"))
        run(day.db.collaborations.insert_many([
            {"campaign_id": day.campaigns["mine"], "state": "draft_submitted"},
            {
                "campaign_id": day.campaigns["mine"],
                "state": "draft_submitted",
                "dispute": {"state": "open"},
            },
        ]))
        assert summary(day)["awaiting"]["drafts_to_review"] == 1

    def test_only_live_briefs_count_as_having_no_slots(self, day):
        """A draft brief with no slots yet is one nobody has finished writing,
        not a shoot nobody can be checked in to."""
        run(day.campaign("live"))
        run(day.campaign("draft", status="draft"))
        assert summary(day)["awaiting"]["campaigns_without_slots"] == 1

    def test_a_delivery_is_never_short_of_times(self, day):
        """Nobody books a time on a delivery, so having none is not a job."""
        run(day.campaign("live", campaign_type="delivery"))
        assert summary(day)["awaiting"]["campaigns_without_slots"] == 0

    def test_overdue_content_is_counted(self, day):
        run(day.campaign("mine"))
        run(day.db.collaborations.insert_one({
            "campaign_id": day.campaigns["mine"],
            "state": "attended",
            "content_overdue": True,
        }))
        assert summary(day)["awaiting"]["content_overdue"] == 1


class TestItIsThisManagersWork:
    def test_another_managers_campaign_is_invisible(self, day):
        run(day.campaign("theirs", mine=False))
        slot = run(day.slot("theirs"))
        run(day.booking("theirs", slot, confirmed=False))
        out = summary(day)
        assert out["campaigns"]["total"] == 0
        assert out["today"]["expected"] == 0
        assert out["awaiting"]["slots_to_answer"] == 0

    def test_the_summary_and_the_list_answer_about_the_same_briefs(self, day):
        """One scope, not two. A summary over a wider set than the list under
        it is a figure nobody can reconcile with the cards."""
        run(day.campaign("mine"))
        run(day.campaign("theirs", mine=False))
        rows = run(server.list_managed_campaigns(user=day.manager_user))
        assert len(rows) == summary(day)["campaigns"]["total"] == 1

    def test_it_carries_no_money(self, day):
        """A campaign manager does not pay anybody and cannot reach a payout.
        The admin's hero leads with what is owed because that is the admin's
        job; copying it here would be figures about somebody else's work."""
        import json

        text = json.dumps(summary(day))
        for word in ("paid", "payout", "owed", "stuck", "fee", "budget"):
            assert word not in text, word


class TestEachRowNamesTheBriefsBehindIt:
    """WeAre: *"when manager from my team login he see things based on where
    he is campaign manager"*. Every row of "waiting on you" linked to
    `/manager` — the page it is drawn on — so the one control a manager had
    on the thing they had just been told about did nothing, which is the
    health panel's dead-link fault in another file. The count is now also a
    list of campaign ids, and the page narrows to them.
    """

    def test_a_waiting_row_carries_the_campaign_it_falls_on(self, day):
        run(day.campaign("mine"))
        slot = run(day.slot("mine"))
        run(day.booking("mine", slot, confirmed=False))
        out = summary(day)
        assert out["awaiting"]["slots_to_answer"] == 1
        assert out["awaiting_campaigns"]["slots_to_answer"] == [
            str(day.campaigns["mine"])
        ]

    def test_the_ids_are_exactly_what_the_count_counted(self, day):
        """Two briefs, one of them waiting. A row naming both would narrow
        the page to a brief that is not waiting on anything, which is the
        filter telling the reader something the figure did not."""
        run(day.campaign("waiting"))
        run(day.campaign("quiet"))
        run(day.db.collaborations.insert_one({
            "campaign_id": day.campaigns["waiting"],
            "state": "draft_submitted",
        }))
        out = summary(day)
        assert out["awaiting"]["drafts_to_review"] == 1
        assert out["awaiting_campaigns"]["drafts_to_review"] == [
            str(day.campaigns["waiting"])
        ]

    def test_two_rows_on_one_brief_name_it_once(self, day):
        """The count is rows and the list is briefs, deliberately: the page
        filters by campaign, so a repeated id would be the same card twice."""
        run(day.campaign("mine"))
        run(day.db.collaborations.insert_many([
            {"campaign_id": day.campaigns["mine"], "state": "draft_submitted"},
            {"campaign_id": day.campaigns["mine"], "state": "draft_submitted"},
        ]))
        out = summary(day)
        assert out["awaiting"]["drafts_to_review"] == 2
        assert out["awaiting_campaigns"]["drafts_to_review"] == [
            str(day.campaigns["mine"])
        ]

    def test_every_count_has_a_list_beside_it_even_at_nought(self, day):
        """An absent key and an empty one read the same to a screen, and only
        one of them is a promise it can rely on. A manager with nothing
        assigned takes the same early return as everybody else."""
        empty = summary(day)
        run(day.campaign("mine"))
        run(day.db.collaborations.insert_one({
            "campaign_id": day.campaigns["mine"],
            "state": "draft_submitted",
        }))
        for out in (empty, summary(day)):
            assert set(out["awaiting_campaigns"]) == set(out["awaiting"])
            for key, ids in out["awaiting_campaigns"].items():
                assert isinstance(ids, list)
                assert len(ids) <= out["awaiting"][key]

    def test_a_brief_outside_this_manager_is_named_to_nobody(self, day):
        run(day.campaign("theirs", mine=False))
        run(day.db.collaborations.insert_one({
            "campaign_id": day.campaigns["theirs"],
            "state": "draft_submitted",
        }))
        assert summary(day)["awaiting_campaigns"]["drafts_to_review"] == []
