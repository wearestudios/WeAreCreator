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
  no timer. **The timer is in the tree now**, and the clock is claimed again
  in its own terms (a draft nobody answers is approved when its window ends);
  `test_site_promises.py` holds that claim to the code. "Stall forever" is
  still not said: an admin can pause a window.
- "a cap on revisions (1 of 2 used)" — refused while there was no cap. **The
  cap exists now** (`revisions_included`), and the claim is back.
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


@functools.lru_cache(maxsize=1)
def content():
    out = subprocess.run(
        ["node", "--input-type=module", "-e",
         CONTENT.read_text() + "\nconsole.log(JSON.stringify({HOME, BRANDS, CREATORS, ASK, FACTS, WHATSAPP_HREF}));"],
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


def _titles(section):
    return [i["title"] for i in section["items"]]


def _everything():
    c = content()
    return " ".join(_all_text(c[k]) for k in ("HOME", "BRANDS", "CREATORS", "ASK")).lower()


# ---------------------------------------------------------------------------
# Home: the three things the product enforces
# ---------------------------------------------------------------------------


class TestHomePromises:
    def test_home_promises_only_what_its_slides_and_spine_carry(self):
        """Home's navy promise band went when the page was cut to two
        sections; its three claims are still made, in the hero slider and the
        spine, and each is still held by the code below: the contact rule
        ("never a phone or email" on the spine's shortlist step), the fee
        agreed first (slide C's chip, the deal's frozen terms) and the review
        clock (on /for-creators and in the brands FAQ). The promise band stays
        on the audience pages that use it."""
        home = content()["HOME"]
        assert "promises" not in home
        assert home["slides"]["onLocation"]["card"]["chip"] == "Fee agreed before the shoot"
        assert home["card"]["terms"] == "Frozen at acceptance"
        shortlist = next(s for s in home["processSpine"]["steps"]["brands"] if s["key"] == "shortlist")
        assert "never a phone or email" in shortlist["line"]
        assert _titles(content()["BRANDS"]["promises"])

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

    def test_the_hero_card_shows_the_history_this_product_keeps(self):
        """The brief's budget, the creator's quote and the fee agreed — three
        things a collaboration here records — with the brief's own figures.
        The separate "Both accepted · terms frozen" row and the duplicated
        ₹12,500 went in the calm pass: the agreed row *is* the agreement, and
        the line under the card says it is written down for both sides."""
        card = content()["HOME"]["card"]
        rows = card["rows"]
        assert [r["who"] for r in rows] == ["Your budget", "Kiran quoted", "Agreed"]
        assert [r["amount"] for r in rows] == ["₹11,000", "₹14,000", "₹12,500"]
        assert [r.get("final", False) for r in rows] == [False, False, True]
        assert card["note"] == "Written on the deal. Both sides see the same numbers."
        # Both sides read the same agreed figure: the creator's own row and
        # the brand's applicant board are served the one `agreed_amount`.
        assert "agreed_amount" in inspect.getsource(server._serialize_collab_row)

    def test_the_spine_says_we_shortlist_because_we_run_every_brief(self):
        """Replaces "you only touch two", which went with the old section.
        The brand's second step is the shortlist *we* make: every brand-posted
        brief is run by us, and a brand sees an applicant only once we have
        finished with them (`agreed_at`)."""
        shortlist = next(
            s for s in content()["HOME"]["processSpine"]["steps"]["brands"] if s["key"] == "shortlist"
        )
        assert shortlist["title"] == "Get a shortlist"
        assert "we shortlist" in shortlist["line"]
        assert server.NEW_CAMPAIGN_EXECUTION_OWNER == "weare"
        assert "agreed_at" in inspect.getsource(server._brand_sees_collab)


# ---------------------------------------------------------------------------
# /for-brands
# ---------------------------------------------------------------------------


class TestBrandPromises:
    def test_the_three_are_the_ones_that_are_true(self):
        assert _titles(content()["BRANDS"]["promises"]) == [
            "Creators are checked before they apply",
            "The fee you agree is never published",
            "The campaign fee comes back if we can't fill it",
        ]

    def test_an_agreed_fee_is_on_no_public_page(self):
        """The share page renders no agreed amount and a case study forbids
        money in both directions."""
        assert "agreed_amount" not in inspect.getsource(server.public_campaign_page)
        assert "agreed_amount" in server.CASE_STUDY_FORBIDDEN_FIELDS

    def test_the_refund_rule_is_the_one_on_the_page(self):
        terms = server.REFUND_POLICY_TERMS.lower()
        assert "refund" in terms and "shortlist" in terms
        text = _all_text(content()["BRANDS"]).lower()
        assert "unless you turned down everyone we shortlisted" in text

    def test_our_fee_sits_on_top_of_the_creators(self):
        assert "on top" in server.COMMISSION_TERMS.lower()
        assert "creators keep 100% of their fee — ours is separate" in _all_text(content()["BRANDS"]).lower()

    def test_the_shortlist_is_scored_with_its_reasons(self):
        """The drawn shortlist shows a match out of 100 and the reasons — what
        the suggestions panel ships: a score from a table that sums to 100,
        and the components with it."""
        assert sum(server.CREATOR_MATCH_WEIGHTS.values()) == 100
        for row in content()["BRANDS"]["shortlist"]["card"]["rows"]:
            assert re.fullmatch(r"\d{1,2}%", row["match"]), row
            assert row["reasons"], row

    def test_the_report_shows_only_what_is_measured(self):
        """"Never display a metric the app does not collect": the example
        report mirrors the real dashboard, so every label on it is a label
        the dashboard prints, backed by a key `_campaign_dashboard` returns.
        Cost per thousand and engagement counts came off the card when the
        dashboard became the report — the dashboard does not print them."""
        card = content()["BRANDS"]["report"]["card"]
        labels = [card["hero"]["label"]] + [t["label"] for t in card["totals"]]
        dashboard_label_to_key = {
            "Total views": '"views"',
            "Creators": '"posted"',
            "Accounts reached": '"reach_sum"',
            "Likes": '"likes"',
            "Shares": '"shares"',
            "Saves": '"saves"',
            "Comments": '"comments"',
        }
        assert labels == list(dashboard_label_to_key), labels
        backend = inspect.getsource(server._campaign_dashboard)
        screen = (FRONTEND / "src/components/dashboard/CampaignDashboard.jsx").read_text()
        for label, key in dashboard_label_to_key.items():
            assert key in backend, f"{label}: {key} is not in the dashboard block"
            # The dashboard says two of them in plainer words.
            said = {
                "Total views": "Views since going live",
                "Accounts reached": "People reached",
                "Creators": '"creators"',
            }.get(label, label)
            assert said in screen, f"{label} is not printed by the dashboard"
        assert "added across posts" in card["totals"][1]["sub"]
        assert set(server.ENGAGEMENT_METRICS) == {"likes", "comments", "shares", "saves"}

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
    def test_the_money_states_are_the_ones_the_record_moves_through(self):
        states = [s["title"] for s in content()["CREATORS"]["money"]["states"]]
        assert states == ["Agreed", "Delivered", "Paid"]
        order = server.COLLAB_STATE_ORDER
        assert order.index("commercial_agreed") < order.index("content_approved") < order.index("in_payment")

    def test_seven_days_is_the_platform_default(self):
        """"Paid within 7 days of approval" is now a public promise. It is the
        platform default. (A brief can carry its own window — see the PR's
        payout finding — so the copy promises the default.)"""
        assert server.CREATOR_PAYOUT_DAYS == 7
        assert f"Paid within {server.CREATOR_PAYOUT_DAYS} days of approval" in content()["CREATORS"]["hero"]["chips"]
        # On home the promise is the creator's last step on the process spine.
        paid = next(i for i in content()["HOME"]["processSpine"]["steps"]["creators"] if i["key"] == "paid")
        assert f"within {server.CREATOR_PAYOUT_DAYS} days of approval" in paid["line"]

    def test_creators_sign_up_with_an_email_or_whatsapp(self):
        """"Sign in with WhatsApp" / "a code sent to your WhatsApp": creators
        can, and the OTP form says WhatsApp. It is one of two doors now, so the
        site may not say it is the only one, or that there is no password."""
        assert "/api/auth/otp/request" in {r.path for r in server.app.routes}
        assert "/api/auth/register" in {r.path for r in server.app.routes}
        words = json.dumps(content()).lower()
        assert "no password" not in words
        form = (FRONTEND / "src" / "components" / "OtpForm.jsx").read_text()
        assert "WhatsApp" in form
        assert "Sign up by email" in content()["CREATORS"]["hero"]["chips"]

    def test_every_send_back_needs_a_reason(self):
        for fn in (server.brand_request_changes, server._request_draft_changes_decision):
            src = inspect.getsource(fn)
            assert re.search(r"if not \(payload\.(?:reason|note) or \"\"\)\.strip\(\)|if not note", src), fn.__name__

    def test_a_date_on_the_payment(self):
        assert "content_approved_at" in inspect.getsource(server._payout_due_at)

    def test_pan_and_upi_or_bank(self):
        assert "pan" in inspect.getsource(server.payout_missing).lower()
        assert set(server.PAYOUT_METHOD_FIELDS) == {"upi", "bank"}

    def test_finishing_is_scored_but_follower_count_is_too(self):
        """The record section says finishing counts "not only your follower
        count" — both halves are weights in the shortlist score."""
        w = server.CREATOR_MATCH_WEIGHTS
        assert w["delivery"] > 0 and w["reach_fit"] > 0
        assert "not only your follower count" in content()["CREATORS"]["record"]["lead"].lower()

    def test_the_record_band_is_the_one_a_brand_would_see(self):
        """19 of 20 finished is the top band, and the card prints its label."""
        assert "Consistently delivers" in [b[2] for b in server.RELIABILITY_BANDS]
        assert content()["CREATORS"]["record"]["card"]["band"] == "Consistently delivers"


# ---------------------------------------------------------------------------
# The real names, and the one WhatsApp door
# ---------------------------------------------------------------------------


class TestNames:
    def test_drawn_ui_uses_invented_names_only(self):
        """Real client names belong in "who built it" and nowhere else."""
        drawn = _all_text(content()["HOME"]["card"]) + _all_text(content()["HOME"]["swap"])
        drawn += _all_text(content()["BRANDS"]["shortlist"]) + _all_text(content()["CREATORS"]["briefs"])
        for real in content()["FACTS"]["confirmedClients"]:
            assert real not in drawn, real
        for invented in ("Kiran", "Priya", "Rahul", "Tanvi"):
            assert invented in drawn, invented

    def test_no_team_member_is_named(self):
        """The contact page names the two partners; the three rebuilt pages
        and their copy name nobody from WeAre Studios."""
        site = (FRONTEND / "src" / "lib" / "siteNav.js").read_text()
        people = re.findall(r'name: "([^"]+)"', site[site.index("CONTACT_PEOPLE"):site.index("];", site.index("CONTACT_PEOPLE"))])
        assert people
        text = _everything()
        for person in people:
            for part in person.lower().split():
                assert part not in text.split(), person

    def test_the_whatsapp_door_is_a_number_on_the_contact_page(self):
        """One number, the same one the contact page lists — not a second
        spelling kept beside the first."""
        site = (FRONTEND / "src" / "lib" / "siteNav.js").read_text()
        phones = [p.lstrip("+") for p in re.findall(r'phone: "(\+\d+)"', site)]
        href = content()["WHATSAPP_HREF"]
        assert re.match(r"https://wa\.me/(\d+)\?text=", href)
        assert re.match(r"https://wa\.me/(\d+)", href).group(1) in phones
        assert content()["ASK"]["talkWhatsapp"]["href"] == href


# ---------------------------------------------------------------------------
# What the brief asked for that is not true, refused by name
# ---------------------------------------------------------------------------


class TestWhatIsNotTrueIsNotSaid:
    def test_no_money_is_held(self):
        """Escrow appears once: the brand's own question, answered "No, and
        there isn't any"."""
        text = _everything()
        for phrase in ("held before", "money is held", "still held", "funds it", "travel on a promise"):
            assert phrase not in text, phrase
        faq = [i for i in content()["BRANDS"]["faq"]["items"] if "escrow" in i["q"].lower()]
        assert len(faq) == 1 and faq[0]["a"].startswith("No, and there isn't any")
        assert text.count("escrow") == 1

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

    def test_no_self_serve_column_and_no_messaging(self):
        """"Have us run it" survives as the label of a WhatsApp button on
        home; as a column against "Run it yourself" it does not."""
        text = _everything()
        for phrase in ("run it yourself", "self-serve", "messaging runs here", "approving drafts"):
            assert phrase not in text, phrase
        assert content()["BRANDS"]["compare"]["columns"][1] == "Over DMs and a spreadsheet"

    def test_follower_count_is_not_claimed_to_be_irrelevant(self):
        text = _everything()
        assert "not follower count" not in text
        assert "by whether they finish" not in text

    def test_rates_and_approvals_are_not_overclaimed(self):
        text = _everything()
        assert "no other brand sees your rates" not in text
        assert "money leaves only when you approve" not in text

    def test_nothing_promises_you_only_pay_per_deal(self):
        """A campaign fee can be set on a brief we run, so "you only pay when
        a deal is agreed" would be false on those briefs."""
        text = _everything()
        assert "only pay when" not in text
        assert "close" not in content()["HOME"], "home has no close; the hero's note says it"
        assert content()["HOME"]["hero"]["note"] == "Free to post. No retainer."
