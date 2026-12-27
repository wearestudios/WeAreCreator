"""The console's landing bands, and the keys they must not quietly drop.

`/admin/dashboard` answers an `awaiting` dict of eleven queues. The Overview's
"Needs doing" band is the one screen that lists them, so a key added to the
server and not to the band is a queue nobody is told about — the same failure
as the Created column, pointed the other way: there the page read a key the
endpoint did not send, here the endpoint sends a key the page does not read.

The second half pins what the page is *for*: six figures that each open the
list they counted, a board of every running campaign in the stage it is waiting
in, and the queues with something in them. A page
that holds its own idea of what "too long" means is the fault `isStale` already
cost this console, so every figure and threshold arrives decided.
"""
import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
BANDS = FRONTEND / "components" / "admin" / "console" / "OverviewBands.jsx"
OVERVIEW = FRONTEND / "components" / "admin" / "Overview.jsx"


BANDS_ON_THE_PAGE = ("OverviewStrip", "StageBoard", "TasksCard")


def source(path: Path) -> str:
    return path.read_text()


def part(name: str) -> str:
    """One exported component, without its comments."""
    body = source(BANDS).split(f"export function {name}(")[1].split("\nexport ")[0]
    return re.sub(r"\{?/\*.*?\*/\}?", "", body, flags=re.S)


def awaiting_keys() -> set:
    """Every key the handler puts in `awaiting`, read off the literal.

    **Anchored on the handler, because there are two `awaiting` dicts.**
    `admin_metrics` has one too — admin-only, and not what the sidebar or this
    band reads. Searching the file from the top finds that one and sweeps up
    forty keys from two functions, which passes while governing nothing.
    """
    body = source(Path(server.__file__))
    handler = body.index("async def admin_dashboard(")
    start = body.index("    awaiting = {", handler)
    end = body.index("    # --- the per-campaign summary", start)
    return set(re.findall(r'^\s{8}"([a-z_]+)":', body[start:end], re.M))


class TestEveryQueueIsOnTheBand:
    def test_the_band_names_every_key_the_server_sends(self):
        missing = awaiting_keys() - set(re.findall(r'key: "([a-z_]+)"', source(BANDS)))
        assert not missing, f"queues the Overview would never mention: {sorted(missing)}"

    def test_every_row_links_somewhere(self):
        """A count that tells you there is a problem and then makes you go and
        find it is the health panel's old fault."""
        rows = re.findall(r'\{\s*key: "[a-z_]+",[^}]*\}', source(BANDS), re.S)
        assert len(rows) >= len(awaiting_keys())
        for row in rows:
            assert 'to: "/admin/' in row, row

    def test_the_two_creator_queues_are_marked_admin_only(self):
        """A `weare_team` console never draws them — the action queue does not
        even ask for them, because one 403 inside its `Promise.all` would empty
        a list that is otherwise entirely theirs."""
        src = source(BANDS)
        for key in ("creators_to_review", "creator_edits_to_review"):
            row = re.search(r'\{\s*key: "%s",.*?\}' % key, src, re.S).group(0)
            assert "adminOnly: true" in row, key


class TestThePageHoldsNoThresholdsOfItsOwn:
    def test_the_late_bar_is_read_rather_than_written(self):
        """`over_after_days` travels with the payments. A `15` typed into the
        component is a second definition of the thing the server decided."""
        src = source(BANDS)
        assert "totals.over_after_days" in src
        assert "payments?.totals" in part("OverviewStrip")
        assert not re.search(r"\b(?:days|DAYS)\s*[=:]\s*\d+", src)

    def test_it_computes_no_ageing(self):
        """How late a payment is, and which stage a campaign stands in, come
        from the server."""
        src = source(BANDS)
        for clock in ("Date.now(", "getTime(", "new Date("):
            assert clock not in src, clock
        line = part("DueLine")
        for key in ("row.frozen", "row.over", "row.days_left"):
            assert key in line, key


class TestTheConsolesMotionRulesHold:
    def test_no_marketing_entrance_on_the_landing_page(self):
        """An admin loads this forty times a day, and `CountUp` would have
        them watch zero become the month's payments every time."""
        for path in (BANDS, OVERVIEW):
            src = source(path)
            for banned in ("framer-motion", "<Reveal", "CountUp", "animate-in"):
                assert banned not in src, f"{path.name}: {banned}"


class TestThePageIsFiguresABoardAndTasks:
    """WeAre: *"overview should be clickable tiles"*, and later that the page
    had "too many details"."""

    @pytest.mark.parametrize("name", BANDS_ON_THE_PAGE)
    def test_every_band_is_on_the_page_once_and_leads_somewhere(self, name):
        assert source(OVERVIEW).count(f"<{name}\n") + source(OVERVIEW).count(f"<{name} ") == 1
        assert re.search(r"\bto=(?:\"|\{`?)/admin/", part(name)), name

    def test_there_is_nothing_else_on_it(self):
        """The table, the status strip and the lifetime totals each have a
        screen of their own now."""
        src = source(OVERVIEW)
        for gone in ("STAT_TOTALS", "total_paid_out", "CardList", "campaign_summary", "aria-pressed"):
            assert gone not in src, gone

    def test_live_opens_the_list_it_counted(self):
        live = part("OverviewStrip").split('IDS.figure("live")')[1].split("/>")[0]
        assert 'to="/admin/campaigns?status=live"' in live
        assert re.search(r'key: "live"', source(BANDS.parents[1] / "AdminCampaigns.jsx"))

    def test_each_request_is_made_once(self):
        src = source(OVERVIEW)
        calls = re.findall(r'\.get\("([^"]+)"', src)
        assert sorted(calls) == ["/admin/dashboard", "/admin/payments", "/calendar"]


class TestTheBandsReadWhatTheServerSends:
    @pytest.mark.parametrize("key", ["campaigns", "operations", "awaiting", "board"])
    def test_each_block_is_read_and_sent(self, key):
        assert f"data.dash.{key}" in source(OVERVIEW), key
        body = source(Path(server.__file__)).split("async def admin_dashboard(")[1]
        assert f'"{key}":' in body[:40000], key

    def test_the_strip_reads_keys_the_server_sends(self):
        body = source(Path(server.__file__))
        block = body.split('"operations": {')[1].split("},")[0]
        read = set(re.findall(r"operations\??\.([a-z_]+)", part("OverviewStrip")))
        assert read == {"seats_needed", "seats_filled", "briefs_short"}
        for key in read:
            assert f'"{key}"' in block, key

    def test_places_read_as_a_fraction_and_never_as_a_percentage(self):
        """At these sizes "11 of 18" says how many people are still to be
        found; "61%" has to be converted back before it means anything."""
        body = part("OverviewStrip")
        assert "${filled} of ${needed}" in body
        assert "%" not in body and "* 100" not in body

    def test_the_board_names_every_stage_and_reads_only_what_a_card_carries(self):
        bands = source(BANDS)
        stages = bands.split("const STAGES = {")[1].split("\n};")[0]
        assert tuple(re.findall(r"^    ([a-z]+): \{", stages, re.M)) == server.BOARD_STAGES
        read = set(re.findall(r"\bc\.([a-z_]+)", stages + part("StageBoard")))
        chips = bands.split("const chipOf = ")[1].split("\n};")[0]
        read |= set(re.findall(r"\bcampaign\.([a-z_]+)", chips))
        card = source(Path(server.__file__)).split("def _card(d: dict)")[1].split("\n    board = []")[0]
        sent = set(re.findall(r'^\s{12}"([a-z_]+)":', card, re.M))
        assert read == sent, read ^ sent
