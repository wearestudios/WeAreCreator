"""The console's landing bands, and the keys they must not quietly drop.

`/admin/dashboard` answers an `awaiting` dict of eleven queues. The Overview's
"Needs doing" band is the one screen that lists them, so a key added to the
server and not to the band is a queue nobody is told about — the same failure
as the Created column, pointed the other way: there the page read a key the
endpoint did not send, here the endpoint sends a key the page does not read.

The second half pins what the page is *for*. It is six tiles, each a link to the
list behind it, and only the queues with something in them are named. A page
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


TILES = ("LiveTile", "PaidTile", "MonthTile", "NeedsTile", "DueTile", "NextShootTile")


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
        assert "payments.totals.over_after_days" in src
        assert not re.search(r"\b(?:days|DAYS)\s*[=:]\s*\d+", src)

    def test_it_computes_no_ageing(self):
        """How late a payment is comes from the server. The calendar has to
        make dates to draw a month; nothing else here may."""
        src = source(BANDS)
        assert "Date.now(" not in src and "getTime(" not in src
        for name in ("DueLine", "DueTile", "NeedsTile", "LiveTile", "PaidTile"):
            assert "new Date(" not in part(name), name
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


class TestThePageIsSixTiles:
    """WeAre: *"overview should be clickable tiles"*, and later that the page
    had "too many details"."""

    @pytest.mark.parametrize("name", TILES)
    def test_every_tile_is_on_the_page_and_goes_somewhere(self, name):
        assert source(OVERVIEW).count(f"<{name}") == 1
        body = part(name)
        assert re.search(r"<Link\b[^>]*to=[\"{]`?[\"]?/admin/", body, re.S), name

    def test_there_is_nothing_else_on_it(self):
        """The table, the status strip and the lifetime totals each have a
        screen of their own now."""
        src = source(OVERVIEW)
        for gone in ("STAT_TOTALS", "total_paid_out", "CardList", "campaign_summary", "aria-pressed"):
            assert gone not in src, gone

    def test_live_opens_the_list_it_counted(self):
        assert 'to="/admin/campaigns?status=live"' in part("LiveTile")
        assert re.search(r'key: "live"', source(BANDS.parents[1] / "AdminCampaigns.jsx"))

    def test_each_request_is_made_once(self):
        src = source(OVERVIEW)
        calls = re.findall(r'\.get\("([^"]+)"', src)
        assert sorted(calls) == ["/admin/dashboard", "/admin/payments", "/calendar"]


class TestTheTilesReadWhatTheServerSends:
    @pytest.mark.parametrize("key", ["period", "paid_series", "campaigns", "operations", "awaiting"])
    def test_each_block_is_read_and_sent(self, key):
        assert f"data.dash.{key}" in source(OVERVIEW), key
        body = source(Path(server.__file__)).split("async def admin_dashboard(")[1]
        assert f'"{key}":' in body[:40000], key

    def test_the_live_tile_reads_keys_the_server_sends(self):
        body = source(Path(server.__file__))
        block = body.split('"operations": {')[1].split("},")[0]
        read = set(re.findall(r"operations\??\.([a-z_]+)", part("LiveTile")))
        assert read == {"seats_needed", "seats_filled"}
        for key in read:
            assert f'"{key}"' in block, key

    def test_seats_read_as_a_fraction_and_never_as_a_percentage(self):
        """At these sizes "11 of 18" says how many people are still to be
        found; "61%" has to be converted back before it means anything."""
        body = part("LiveTile")
        assert "of {needed}" in body
        assert "%" not in body and "* 100" not in body
