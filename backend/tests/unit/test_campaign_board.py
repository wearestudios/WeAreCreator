"""The Overview's board: which stage every running campaign stands in.

The stage is derived on the server and read by two screens, the board and the
campaign's own page, so they cannot give two answers. `_board_stage` is pure
and covered case by case; the board and the page are driven against a database
because what goes wrong there is a count reaching the wrong campaign.
"""
from datetime import timedelta
from pathlib import Path

import pytest
from bson import ObjectId

import server
from test_dashboard_scope import TwoBrands  # noqa: F401
from test_dashboard_scope import run, two  # noqa: F401

SRC = Path(server.__file__).resolve().parents[1] / "frontend" / "src"


def stage(status="open", needed=2, filled=0, **counts):
    return server._board_stage(
        {"status": status, "creators_needed": needed}, counts, filled
    )


class TestTheStage:
    @pytest.mark.parametrize(
        "expected, kwargs",
        [
            ("finding", {}),
            ("finding", {"filled": 1, "slot_booked": 1}),
            # Somebody has already been paid, and it is still short of people.
            ("finding", {"filled": 1, "closed": 1}),
            ("shoot", {"filled": 2, "slot_booked": 2}),
            # The slowest creator decides.
            ("shoot", {"filled": 2, "slot_booked": 1, "content_submitted": 1}),
            ("shoot", {"filled": 2, "dispatched": 2}),
            ("review", {"filled": 2, "draft_submitted": 1, "in_payment": 1}),
            ("review", {"filled": 2, "attended": 2}),
            ("payment", {"filled": 2, "content_approved": 2}),
            ("payment", {"filled": 2, "closed": 1, "in_payment": 1}),
            # Under way with a place open is not looking for people any more.
            ("shoot", {"status": "in_progress", "filled": 1, "slot_booked": 1}),
            ("finding", {"status": "paused"}),
        ],
    )
    def test_a_running_campaign_stands_in_one_column(self, expected, kwargs):
        assert stage(**kwargs) == expected

    def test_a_finished_one_stays_only_while_somebody_is_owed(self):
        assert stage(status="closed", filled=2, closed=2) is None
        assert stage(status="closed", filled=2, content_approved=1, closed=1) == "payment"

    def test_a_draft_is_on_no_board(self):
        assert stage(status="draft") is None
        assert stage(status="pending_review") is None

    def test_every_state_a_creator_can_hold_is_on_a_column(self):
        """A state in none of the three lists would send a full campaign back
        to "finding creators"."""
        placed = {
            *server._BOARD_BEFORE_SHOOT,
            *server._BOARD_IN_REVIEW,
            *server._AWAITING_PAYOUT_STATES,
            "closed",
        }
        assert set(server._COMMITTED_COLLAB_STATES) <= placed


def columns(who, **kwargs):
    board = run(server.admin_dashboard(user=who, **kwargs))["board"]
    assert tuple(c["stage"] for c in board) == server.BOARD_STAGES
    return {c["stage"]: c for c in board}


async def book(world, whose, state, n=1):
    for _ in range(n):
        await world.db.collaborations.insert_one(
            {
                "_id": ObjectId(),
                "campaign_id": world.campaigns[whose],
                "creator_id": ObjectId(),
                "state": state,
            }
        )


class TestTheBoard:
    def test_each_campaign_is_counted_by_its_own_creators(self, two):  # noqa: F811
        run(book(two, "mine", "slot_booked", 3))
        run(book(two, "theirs", "applied", 2))
        cols = columns(two.admin_user)
        assert [c["title"] for c in cols["shoot"]["campaigns"]] == ["Brief (mine)"]
        card = cols["finding"]["campaigns"][0]
        assert card["title"] == "Brief (theirs)" and card["brand_name"] == "Copper"
        assert (card["filled"], card["places"], card["to_review"]) == (0, 3, 2)

    def test_a_scoped_console_sees_its_own_brands_only(self, two):  # noqa: F811
        cols = columns(two.member_user)
        titles = [c["title"] for col in cols.values() for c in col["campaigns"]]
        assert titles == ["Brief (mine)"]

    def test_the_filters_narrow_it(self, two):  # noqa: F811
        cols = columns(two.admin_user, brand_id=str(two.theirs))
        assert sum(c["count"] for c in cols.values()) == 1

    def test_a_late_payment_is_on_the_campaign_it_is_late_for(self, two):  # noqa: F811
        run(two.owed("mine", 4000, approved_days_ago=30))
        run(two.db.campaigns.update_many({}, {"$set": {"creators_needed": 1}}))
        card = columns(two.admin_user)["payment"]["campaigns"][0]
        assert card["title"] == "Brief (mine)" and card["late"] == 1

    def test_the_count_is_of_all_of_them_and_the_cards_are_capped(self, two):  # noqa: F811
        base = run(two.db.campaigns.find_one({"_id": two.campaigns["mine"]}))
        extra = [
            {**base, "_id": ObjectId(), "title": f"Extra {i}"}
            for i in range(server.BOARD_STAGE_CARDS + 1)
        ]
        run(two.db.campaigns.insert_many(extra))
        col = columns(two.admin_user)["finding"]
        assert col["count"] == len(extra) + 2
        assert len(col["campaigns"]) == server.BOARD_STAGE_CARDS

    def test_the_shoot_is_the_one_the_calendar_shows(self, two):  # noqa: F811
        """The strip reads the calendar and the card reads the board, on one
        screen. They named different times for the same shoot once."""
        cancelled, soon, later = (two.now + timedelta(days=n) for n in (1, 3, 5))
        run(
            two.db.collaborations.insert_many(
                [
                    {
                        "campaign_id": two.campaigns["mine"],
                        "creator_id": ObjectId(),
                        "state": state,
                        "scheduled_at": at,
                    }
                    for state, at in (
                        ("slot_booked", later),
                        ("slot_booked", soon),
                        ("cancelled", cancelled),
                    )
                ]
            )
        )
        cards = columns(two.admin_user)["finding"]["campaigns"]
        shoot = next(c for c in cards if c["title"] == "Brief (mine)")["shoot_at"]
        entries = run(
            server.shoot_calendar(
                start=None, end=None, campaign=None, brand=None, user=two.admin_user
            )
        )["entries"]
        assert shoot == entries[0]["starts_at"]
        assert shoot.startswith(soon.strftime("%Y-%m-%dT%H:%M"))

    def test_the_campaigns_own_page_gives_the_same_answer(self, two):  # noqa: F811
        run(book(two, "mine", "content_submitted", 3))
        cid = str(two.campaigns["mine"])
        page = run(server.get_admin_campaign_detail(cid, user=two.admin_user))
        assert page["campaign"]["stage"] == "review"
        assert columns(two.admin_user)["review"]["count"] == 1


def test_no_control_is_a_pill():
    """Buttons are 10px and labels 6px. `rounded-full` is for circles."""
    for path in SRC.rglob("*.js*"):
        assert "rounded-pill" not in path.read_text(), path.relative_to(SRC)
