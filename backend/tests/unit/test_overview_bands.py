"""The console's landing bands, and the keys they must not quietly drop.

`/admin/dashboard` answers an `awaiting` dict of eleven queues. The Overview's
"Needs doing" band is the one screen that lists them, so a key added to the
server and not to the band is a queue nobody is told about — the same failure
as the Created column, pointed the other way: there the page read a key the
endpoint did not send, here the endpoint sends a key the page does not read.

The second half pins what the band is *for*. A list of eleven rows that are
mostly zero is a list nobody reads, so only the queues with something in them
are drawn — and a page that holds its own idea of what "too long" means is the
fault `isStale` already cost this console, so the figures and their thresholds
all arrive decided.
"""
import re
from pathlib import Path

import pytest

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend" / "src"
BANDS = FRONTEND / "components" / "admin" / "console" / "OverviewBands.jsx"
OVERVIEW = FRONTEND / "components" / "admin" / "Overview.jsx"


def source(path: Path) -> str:
    return path.read_text()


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


class TestTheBandHoldsNoThresholdsOfItsOwn:
    def test_the_stuck_bar_is_read_rather_than_written(self):
        """`stuck_after_days` travels with the figure. A `15` typed into the
        component is a second definition of the thing the server decided."""
        src = source(BANDS)
        assert "stuck_after_days" in src
        assert not re.search(r"\b(?:days|DAYS)\s*[=:]\s*\d+", src), src

    def test_it_computes_no_ageing(self):
        """Dates are the server's. A `Date.now()` here would be the browser
        deciding how old an approval is."""
        src = source(BANDS)
        for banned in ("Date.now(", "new Date(", "getTime("):
            assert banned not in src, banned


class TestTheConsolesMotionRulesHold:
    def test_no_marketing_entrance_on_the_landing_page(self):
        """A list that animates in is a list you cannot read until it has
        finished, and an admin loads this forty times a day."""
        for path in (BANDS, OVERVIEW):
            src = source(path)
            for banned in ("framer-motion", "<Reveal", "CountUp", "animate-in"):
                assert banned not in src, f"{path.name}: {banned}"

    def test_the_figures_travel_rather_than_snap(self):
        """`AnimatedNumber` is allowed where `CountUp` is not, and the
        difference is real: `CountUp` starts at zero on first paint, so an
        admin opening this page would watch ₹0 become the month's payout."""
        assert "AnimatedNumber" in source(BANDS)


class TestTheTilesThatWentAndTheOneThatStayed:
    def test_the_lifetime_totals_are_gone_from_the_page(self):
        """GMV and lifetime payout were readouts with no direction in them.
        The hero says more with four figures of four different kinds."""
        src = source(OVERVIEW)
        assert "STAT_TOTALS" not in src
        assert "total_paid_out" not in src

    def test_the_status_filters_survived_and_still_filter(self):
        src = source(OVERVIEW)
        assert "STATUS_FILTERS" in src
        for status in ("open", "upcoming", "pending_review"):
            assert f'status: "{status}"' in src

    def test_the_page_still_makes_one_request(self):
        """Five requests used to fill this screen, which meant five spinners
        and five chances for one slow query to make it look broken."""
        assert source(OVERVIEW).count("api.get(\"/admin/dashboard\"") == 1


class TestTheHeroReadsWhatTheServerSends:
    @pytest.mark.parametrize(
        "key", ["period", "paid_series", "payouts"]
    )
    def test_each_new_block_is_read(self, key):
        assert key in source(OVERVIEW), key

    def test_the_delta_does_not_divide_by_an_empty_window(self):
        """`(now - 0) / 0` is Infinity, and a confident "+∞%" is worse than
        the sentence it replaces."""
        src = source(BANDS)
        assert "if (!before)" in src


class TestTheBandAboutWhatIsRunning:
    """WeAre: *"overview need better metrics like live campaigns"*.

    The money hero answers what the operation earned, which is a question
    about the past. This answers what it is carrying, which is the one
    somebody acts on today.
    """

    def test_every_figure_it_draws_is_a_key_the_server_sends(self):
        code = source(BANDS)
        band = code.split("export function Operating(")[1].split("export function")[0]
        sent = {
            "seats_needed",
            "seats_filled",
            "briefs_short",
            "creators_working",
            "shoots_ahead",
            "shoot_horizon_days",
        }
        read = set(re.findall(r"\bo\.([a-z_]+)", band))
        assert read <= sent, f"the band reads keys the endpoint does not send: {read - sent}"
        # Live and upcoming come off the campaigns block, which already had
        # them and which the screen was throwing away.
        assert set(re.findall(r"\bc\.([a-z_]+)", band)) <= {"live", "upcoming"}

    def test_the_server_sends_every_one_of_them(self):
        body = source(Path(server.__file__))
        block = body.split('"operations": {')[1].split("},")[0]
        for key in (
            "seats_needed",
            "seats_filled",
            "briefs_short",
            "creators_working",
            "shoots_ahead",
            "shoot_horizon_days",
        ):
            assert f'"{key}"' in block, key

    def test_it_states_the_shortfall_rather_than_working_it_out(self):
        """A page that computes "nearly full" for itself is a second
        definition of it — the lesson `isStale` taught the console. The count
        of short briefs is sent; the band prints it."""
        code = source(BANDS)
        band = code.split("export function Operating(")[1].split("export function")[0]
        assert "briefs_short" in band
        assert "/ needed" not in band and "* 100" not in band

    def test_seats_read_as_a_fraction_and_never_as_a_percentage(self):
        """At these sizes "11 of 18" says how many people are still to be
        found; "61%" has to be converted back before it means anything."""
        code = source(BANDS)
        band = code.split("export function Operating(")[1].split("export function")[0]
        assert "of ${INT(needed)}" in band
        # **Comments are stripped first**, the cut `_literals` makes for the
        # copy budget and for the same reason: the convention here is to
        # explain a removal where it happened, so the comment saying why this
        # is not a percentage necessarily contains one.
        drawn = re.sub(r"\{?/\*.*?\*/\}?", "", band, flags=re.S)
        assert "%" not in drawn

    def test_the_horizon_comes_from_the_server(self):
        """A form that hardcodes a number is a form arguing with the route it
        reads the day somebody changes it."""
        code = source(BANDS)
        band = code.split("export function Operating(")[1].split("export function")[0]
        assert "shoot_horizon_days" in band
        assert "next 7 days" not in band
