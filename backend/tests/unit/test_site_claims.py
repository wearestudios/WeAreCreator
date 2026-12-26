"""Every promise the public pages make, checked against the product.

A marketing page is the one surface where a sentence can be false without a
single test noticing — nothing calls it, nothing renders it into a response,
and nobody re-reads it after a feature changes underneath it. So each claim
on home, /for-brands and /for-creators is pinned here to the code that makes
it true.

**And the claims the rewrite's brief asked for that are not true are refused
by name**, so a later copy edit cannot put them back without somebody first
building what they describe:

- "Money is held before the shoot" / "the brand funds it (held)" / "you never
  travel on a promise" — there is no escrow. A payment row is raised at
  `in_payment`, after the work is approved.
- "Reviews cannot stall forever" / "clears anyway" — refused while there was
  no timer. The timer is in the tree now; the site no longer mentions it.
  "Stall forever" is still not said: an admin can pause a window.
- "a cap on revisions (1 of 2 used)" — refused while there was no cap. The
  cap exists now (`revisions_included`); the site only says changes are
  agreed up front.
- "an exportable statement", "with a receipt" — creators have neither.
- "Counter the fee" and offer/counter history — negotiation history is in the
  same unmerged PR; on this tree a creator quotes a rate and the fee is
  agreed and recorded.
- "ID-verified" — a person reviews each profile; no ID document is collected.
- "Payouts arrive … automatically" — a payout is marked paid by a person.
- "Run it yourself vs Have us run it" as a comparison — managed-only.
- "Messaging runs here" — there is no brand-to-creator messaging.
- "ranked by whether they finish — not by follower count" — follower fit is
  weighted above delivery in the score.
- "no other brand sees your rates" — a public brief shows its budget.
- "money leaves only when you approve" — a kill fee is owed without one.
- "you only pay when a deal/collaboration is agreed" — a campaign fee can be
  set on a brief we run.
"""
from __future__ import annotations

import functools
import inspect
import json
import re
import subprocess
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"
CONTENT = FRONTEND / "src" / "content" / "marketing.js"

# Businesses the studio has really worked with. Never on a public page.
REAL_CLIENTS = ("The Brew Factory", "9889", "The Rameshwaram Cafe")


@functools.lru_cache(maxsize=1)
def content():
    """The content module as the pages read it. The one line that is a
    function (the counted city) is rendered with a stand-in place."""
    out = subprocess.run(
        ["node", "--input-type=module", "-e",
         CONTENT.read_text()
         + "\nconst say = (_k, v) => (typeof v === 'function' ? v('<city>') : v);"
         + "\nconsole.log(JSON.stringify({HOME, BRANDS, CREATORS, ABOUT, NOT_FOUND, ASK, WHATSAPP_HREF}, say));"],
        capture_output=True, text=True, timeout=60,
    )
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def _all_text(node):
    if isinstance(node, str):
        return node
    if isinstance(node, dict):
        return " ".join(_all_text(v) for v in node.values())
    if isinstance(node, list):
        return " ".join(_all_text(v) for v in node)
    return ""


def _titles(items):
    return [i["title"] for i in items]


def _everything():
    c = content()
    return " ".join(_all_text(c[k]) for k in ("HOME", "BRANDS", "CREATORS", "ABOUT", "ASK")).lower()


# ---------------------------------------------------------------------------
# Home: what the product enforces
# ---------------------------------------------------------------------------


class TestHomePromises:
    def test_home_makes_three_promises_and_all_are_kept(self):
        """The full fee (`COMMISSION_TERMS`: on top, never taken out), the fee in writing (`_issue_terms_snapshot`, below) and the payout
        window (`_CREATOR_PAYOUT_MAX`, in test_site_promises)."""
        home = content()["HOME"]
        assert [p["key"] for p in home["promises"]] == ["fee", "writing", "paid"]
        assert "on top of" in server.COMMISSION_TERMS
        # Paid, not published: the draft gate is off on a new brief by default,
        # so "nothing goes live unapproved" would not be true of most of them.
        assert "approved before anyone is paid" in home["meta"]["description"]
        order = server.COLLAB_STATE_ORDER
        assert order.index("content_approved") < order.index("in_payment")
        assert "goes live" not in _everything()

    def test_a_brand_never_gets_a_creators_number(self):
        """Every brand-facing creator view is `_brand_visible_creator`, an
        allow-list that carries no contact field; the forbidden list names
        each one and the leak tests search every brand response for them."""
        for field in ("phone", "whatsapp", "email", "full_address"):
            assert field in server.BRAND_FORBIDDEN_CREATOR_FIELDS, field
            assert field not in server._BRAND_VISIBLE_CREATOR_FIELDS, field

    def test_the_fee_is_agreed_before_anyone_shoots(self):
        """The fee step precedes booking on the ladder, and the terms are
        frozen once, at acceptance."""
        order = server.COLLAB_STATE_ORDER
        assert order.index("commercial_agreed") < order.index("slot_booked")
        assert order.index("commercial_agreed") < order.index("attended")
        snapshot = inspect.getsource(server._issue_terms_snapshot)
        assert '"terms": {"$exists": False}' in snapshot

    def test_every_creator_is_checked_before_they_apply(self):
        """Applying needs a verified profile; a creator we have not checked
        yet has their pitch held, not sent."""
        assert "verified" in inspect.getsource(server._why_you_cannot_apply)
        hold = inspect.getsource(server._may_hold_application)
        assert "submitted_for_review_at" in hold and '"pending"' in hold

    def test_both_sides_see_the_same_number(self):
        """The creator's own row and the brand's applicant board are served the
        one `agreed_amount`."""
        assert "Both sides see the same fee" in content()["HOME"]["promises"][1]["line"]
        for fn in (server._serialize_collab_row, server._serialize_applicant):
            assert "agreed_amount" in inspect.getsource(fn), fn.__name__

    def test_we_say_we_shortlist_because_we_run_every_brief(self):
        """Every brand-posted brief is run by us, and a brand sees an applicant
        only once we have finished with them (`agreed_at`)."""
        step = next(s for s in content()["HOME"]["steps"]["items"] if s["title"] == "Review the shortlist")
        assert step["line"].startswith("We verify each creator and agree the fee")
        assert server.NEW_CAMPAIGN_EXECUTION_OWNER == "weare"
        assert "agreed_at" in inspect.getsource(server._brand_sees_collab)


# ---------------------------------------------------------------------------
# /for-brands
# ---------------------------------------------------------------------------


class TestBrandPromises:
    def test_the_three_are_the_ones_that_are_true(self):
        promises = content()["BRANDS"]["promises"]
        assert [p["key"] for p in promises] == ["fee", "refund", "approve"]
        # Changes agreed up front: the rounds are on the brief and in the terms.
        assert "revisions is agreed before the shoot" in promises[2]["line"]
        assert "revisions_included" in server.PostCampaignPayload.model_fields

    def test_an_agreed_fee_is_on_no_public_page(self):
        """The share page renders no agreed amount and a case study forbids
        money in both directions."""
        assert "agreed_amount" not in inspect.getsource(server.public_campaign_page)
        assert "agreed_amount" in server.CASE_STUDY_FORBIDDEN_FIELDS

    def test_the_refund_rule_is_the_one_on_the_page(self):
        """The page's sentence is `_refund_reckoning`'s question: would taking
        everybody we shortlisted have filled it?"""
        line = next(p for p in content()["BRANDS"]["promises"] if p["key"] == "refund")["line"]
        assert "unless the creators we shortlisted would have filled the campaign" in line
        terms = server.REFUND_POLICY_TERMS.lower()
        assert "refund" in terms and "shortlist" in terms

    def test_our_fee_sits_on_top_of_the_creators(self):
        assert "on top" in server.COMMISSION_TERMS.lower()
        fee = next(p for p in content()["BRANDS"]["promises"] if p["key"] == "fee")
        assert fee["title"] == "Commission is added on top"
        assert fee["line"].startswith("The creator receives the full fee")

    def test_the_drawn_shortlist_says_it_is_an_example(self):
        """Invented people and invented numbers, labelled as such, and showing
        only what a brand's board shows: name, audience, niche and fee."""
        shortlist = content()["BRANDS"]["shortlist"]
        assert shortlist["note"] == "An example"
        assert content()["BRANDS"]["result"]["label"] == "Example campaign"
        for row in shortlist["rows"]:
            assert set(row) == {"name", "detail", "fee"}, row

    def test_the_results_shown_are_ones_we_measure(self):
        """"Never display a metric the app does not collect." The example is in
        views, and home's last step says views and shares, by creator."""
        backend = inspect.getsource(server._campaign_dashboard)
        assert '"views"' in backend and '"shares"' in backend
        assert content()["BRANDS"]["result"]["line"].startswith("views from")
        assert content()["HOME"]["steps"]["items"][-1]["line"] == "Views and shares for each creator."

    def test_we_invite_the_creators_a_brand_already_knows(self):
        """"Send us their handles and we'll invite them" — inviting is staff
        work, and the route exists for exactly the staff roles."""
        sig = inspect.signature(server.weare_invite_creators)
        guard = sig.parameters["user"].default.dependency
        assert "weare_team" in inspect.getclosurevars(guard).nonlocals["roles"]
        assert "_invite_creators" in inspect.getsource(server.weare_invite_creators)

    def test_launch_nights_are_ours(self):
        """"We run it, guest list to the night itself": a launch is weare-run
        whatever the brand picks."""
        reason = server._weare_run_reason("launch", 3, 15)
        assert reason and reason[0] == "launch"


# ---------------------------------------------------------------------------
# /for-creators
# ---------------------------------------------------------------------------


class TestCreatorPromises:
    def test_you_get_what_you_agreed(self):
        """One figure, drawn twice: the fee agreed and the fee paid."""
        money = content()["CREATORS"]["money"]
        assert set(money) == {"agreed", "get", "amount"}
        order = server.COLLAB_STATE_ORDER
        assert order.index("commercial_agreed") < order.index("content_approved") < order.index("in_payment")

    def test_seven_days_is_the_platform_default(self):
        assert server.CREATOR_PAYOUT_DAYS == 7
        for page, key in (("HOME", "promises"), ("CREATORS", "protections")):
            paid = next(i for i in content()[page][key] if i["key"] == "paid")
            assert paid["title"] == f"Payment within {server.CREATOR_PAYOUT_DAYS} days", page
            assert "approved" in paid["line"], page

    def test_creators_sign_up_with_an_email_or_whatsapp(self):
        """WhatsApp is one of the doors, so the site may not say it is the only
        one, or that there is no password."""
        assert "/api/auth/otp/request" in {r.path for r in server.app.routes}
        assert "/api/auth/register" in {r.path for r in server.app.routes}
        assert "no password" not in _everything()
        form = (FRONTEND / "src" / "components" / "OtpForm.jsx").read_text()
        assert "WhatsApp" in form

    def test_every_send_back_needs_a_reason(self):
        for fn in (server.brand_request_changes, server._request_draft_changes_decision):
            src = inspect.getsource(fn)
            assert re.search(r"if not \(payload\.(?:reason|note) or \"\"\)\.strip\(\)|if not note", src), fn.__name__

    def test_a_date_on_the_payment(self):
        assert "content_approved_at" in inspect.getsource(server._payout_due_at)

    def test_pan_and_upi_or_bank(self):
        assert "pan" in inspect.getsource(server.payout_missing).lower()
        assert set(server.PAYOUT_METHOD_FIELDS) == {"upi", "bank"}

    def test_finishing_on_time_builds_a_record(self):
        """`_reliability_for` counts finished and on-time work, and the
        shortlist score reads it."""
        assert "completed on time is added to your record" in content()["CREATORS"]["record"]["line"]
        assert "on_time" in inspect.getsource(server._reliability_for)
        assert server.CREATOR_MATCH_WEIGHTS["delivery"] > 0


# ---------------------------------------------------------------------------
# The real names, and the one WhatsApp door
# ---------------------------------------------------------------------------


class TestNames:
    def test_no_real_client_is_named(self):
        """The names we have run campaigns for are theirs to be named by. The
        pages draw invented people and name no business."""
        text = _everything()
        for real in REAL_CLIENTS:
            assert real.lower() not in text, real
        drawn = [r["name"] for r in content()["BRANDS"]["shortlist"]["rows"]]
        assert drawn == ["Tanvi", "Meera", "Dev"]

    def test_no_team_member_is_named(self):
        """The contact page names the two partners; no other page does."""
        site = (FRONTEND / "src" / "lib" / "siteNav.js").read_text()
        people = re.findall(r'name: "([^"]+)"', site[site.index("CONTACT_PEOPLE"):site.index("];", site.index("CONTACT_PEOPLE"))])
        assert people
        words = set(re.findall(r"[a-z]+", _everything()))
        for person in people:
            for part in person.lower().split():
                assert part not in words, person

    def test_the_whatsapp_door_is_a_number_on_the_contact_page(self):
        """One number, the same one the contact page lists — not a second
        spelling kept beside the first."""
        site = (FRONTEND / "src" / "lib" / "siteNav.js").read_text()
        phones = [p.lstrip("+") for p in re.findall(r'phone: "(\+\d+)"', site)]
        href = content()["WHATSAPP_HREF"]
        assert re.match(r"https://wa\.me/(\d+)\?text=", href)
        assert re.match(r"https://wa\.me/(\d+)", href).group(1) in phones
        assert content()["ASK"]["chatWhatsapp"]["href"] == href


# ---------------------------------------------------------------------------
# What the brief asked for that is not true, refused by name
# ---------------------------------------------------------------------------


class TestWhatIsNotTrueIsNotSaid:
    def test_no_money_is_held(self):
        text = _everything()
        for phrase in ("held before", "money is held", "still held", "funds it", "travel on a promise", "escrow"):
            assert phrase not in text, phrase

    def test_no_review_clock_until_one_exists(self):
        """If `_approve_draft_by_window` lands, this claim can come back."""
        if hasattr(server, "_approve_draft_by_window"):
            pytest.skip("the review timer exists in this tree")
        text = _everything()
        for phrase in ("stall", "clock on the review", "auto-approv", "approved automatically", "clears anyway"):
            assert phrase not in text, phrase

    def test_no_statement_no_receipt(self):
        text = _everything()
        for phrase in ("exportable", "statement", "receipt"):
            assert phrase not in text, phrase

    def test_no_revision_cap_until_one_exists(self):
        """The cap came back with `revisions_included`; the ban stands for any
        tree without it, like the review clock's."""
        if hasattr(server, "_revision_allowance"):
            pytest.skip("the revision cap exists in this tree")
        text = _everything()
        for phrase in ("cap on revisions", "1 of 2", "revision cap"):
            assert phrase not in text, phrase

    def test_no_counter_offers_until_negotiation_history_exists(self):
        if hasattr(server, "NEGOTIATION_KINDS"):
            pytest.skip("negotiation history exists in this tree")
        text = _everything()
        for phrase in ("counter the fee", "countered", "you offered"):
            assert phrase not in text, phrase

    def test_no_id_check_is_claimed(self):
        text = _everything()
        assert "id-verified" not in text and "id verified" not in text

    def test_no_payout_is_claimed_to_be_automatic(self):
        assert "automatically" not in _everything()

    def test_no_self_serve_and_no_messaging(self):
        text = _everything()
        for phrase in ("run it yourself", "self-serve", "messaging runs here", "approving drafts"):
            assert phrase not in text, phrase

    def test_follower_count_is_not_claimed_to_be_irrelevant(self):
        text = _everything()
        assert "not follower count" not in text
        assert "by whether they finish" not in text

    def test_rates_and_approvals_are_not_overclaimed(self):
        text = _everything()
        assert "no other brand sees your rates" not in text
        assert "money leaves only when you approve" not in text

    def test_nothing_promises_you_only_pay_per_deal(self):
        """A campaign fee can be set on a brief we run, so "you only pay when a
        deal is agreed" would be false on those briefs."""
        assert "only pay when" not in _everything()
        free = content()["BRANDS"]["free"]
        assert (free["title"], free["line"]) == ("Free to post", "No retainer.")
