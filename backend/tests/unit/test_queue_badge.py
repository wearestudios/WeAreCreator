"""The Action queue badge and the Action queue page count the same work.

The badge said `9` above a page that then said "13 of 13". It summed
`collaborations_to_move + payouts_to_record` — documented as "what the action
queue holds that the review sections don't", on the reasoning that a row with
its own section badge would otherwise be counted twice. That reasoning is about
double counting and the badge's own label is about the queue: it sits on the
item called "Action queue", so it has to say how many rows are in there.

So this pins the two halves against each other — every kind the page fetches is
a kind the badge adds, and the one kind that cannot be expressed as a filter
(an unanswered thread is the last message in it being the creator's) is
computed by the same function the page's rows come from, rather than by a
cheaper query that would answer a slightly different question.
"""

import inspect
import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(__file__).resolve().parents[3] / "frontend" / "src"
CONSOLE = FRONTEND / "pages" / "AdminConsole.jsx"
QUEUE = FRONTEND / "components" / "admin" / "ActionQueue.jsx"

# Each row kind the queue draws, as (the endpoint it comes from, the
# `awaiting` key the badge adds for it). Kept as a table rather than derived,
# because the mapping is the claim.
KINDS = [
    ("/admin/brands/pending", "brands_to_verify"),
    ("/admin/campaigns/pending", "campaigns_to_review"),
    ("/admin/creators/pending", "creators_to_review"),
    ("/admin/creators/changed", "creator_edits_to_review"),
    ("/admin/collaborations", "collaborations_to_move"),
    ("/questions/unanswered", "questions_unanswered"),
]


def _badge_expression() -> str:
    src = CONSOLE.read_text()
    start = src.index("queue_rest:")
    return src[start : src.index("\n            });", start)]


@pytest.mark.parametrize("endpoint,key", KINDS)
def test_every_kind_the_queue_fetches_is_counted_by_the_badge(endpoint, key):
    queue = QUEUE.read_text()
    assert endpoint in queue, f"{endpoint} is no longer fetched by the queue"
    assert key in _badge_expression(), (
        f"The queue draws rows from {endpoint} and the badge does not count "
        f"them: `{key}` is missing from queue_rest."
    )


def test_the_payouts_the_queue_records_are_counted_too():
    # Payments arrive on the collaborations call rather than one of their own,
    # so they have no endpoint of their own to name above.
    assert "payouts_to_record" in _badge_expression()


def test_the_server_sends_every_key_the_badge_reads():
    """A key the badge adds and the payload never carries is a silent zero."""
    dashboard = inspect.getsource(server.admin_dashboard)
    for _endpoint, key in KINDS:
        assert f'"{key}"' in dashboard, f"/admin/dashboard does not send {key}"
    assert '"payouts_to_record"' in dashboard


def test_the_creator_queues_are_counted_only_for_an_admin():
    """The queue does not fetch them for a team member, so nor may the badge.

    `ActionQueue` guards both creator calls on `allAccess` — one 403 inside its
    `Promise.all` would empty the whole list — and a badge counting rows that
    page will not draw is the same disagreement in the other direction.
    """
    badge = _badge_expression()
    for key in ("creators_to_review", "creator_edits_to_review"):
        assert re.search(rf"allAccess \? awaiting\.{key}", badge), (
            f"{key} is counted unconditionally; the queue only fetches it for "
            "an admin."
        )


def test_unanswered_is_one_definition_with_two_readers():
    """Counted by the function the rows come from, not by a second filter."""
    assert hasattr(server, "_unanswered_question_threads")
    route = inspect.getsource(server.unanswered_questions)
    assert "_unanswered_question_threads" in route
    dashboard = inspect.getsource(server.admin_dashboard)
    assert "_unanswered_question_threads" in dashboard, (
        "The badge counts unanswered threads some other way; a thread is "
        "unanswered when its last message is the creator's, which a "
        "count_documents filter cannot express."
    )


def test_the_reduction_keeps_its_tiebreak():
    """A question and its answer can land in the same clock tick."""
    helper = inspect.getsource(server._unanswered_question_threads)
    assert '("created_at", -1), ("_id", -1)' in helper
    assert 'from_creator' in helper
