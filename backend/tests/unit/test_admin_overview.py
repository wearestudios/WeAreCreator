"""The console's landing view, and a column that could never render.

`/admin/dashboard` builds `campaign_summary` by naming each key it wants off
the campaign document. It **sorts those rows on `created_at`** and then did
not carry the key out, which cost three things at once on the one screen an
admin opens first:

- the Created column rendered an em dash on every row;
- that column is the table's default sort, so the default order was decided by
  a value that was `null` for all of them;
- and the From/To filters compare against it, so picking any date emptied the
  table. Measured in a browser: 16 rows to 0, on a From date earlier than
  every campaign in the database.

None of that is visible in a diff and none of it raises. The second test is
the general rule it came from — the one `ManagerCampaign`'s roster is already
held to: **anything the page reads off a payload and the endpoint does not
send is silently `undefined`.**
"""
import asyncio
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend" / "src"


def no_comments(path: Path) -> str:
    """The convention here is to explain a removal where it happened, and an
    explanation necessarily quotes the thing removed."""
    src = re.sub(r"\{/\*.*?\*/\}", "", path.read_text(), flags=re.S)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return "\n".join(
        line for line in src.splitlines() if not line.lstrip().startswith("//")
    )


class World:
    async def build(self):
        self.db = AsyncMongoMockClient()["overview"]
        server.db = self.db
        now = datetime.now(timezone.utc)
        self.now = now

        self.admin, self.brand = ObjectId(), ObjectId()
        await self.db.users.insert_many(
            [
                {"_id": self.admin, "role": "admin", "name": "Admin"},
                {"_id": self.brand, "role": "brand_manager", "name": "Toit"},
            ]
        )
        await self.db.brand_profiles.insert_one(
            {"user_id": self.brand, "business_name": "Toit", "verified": True}
        )
        # Two briefs posted a fortnight apart, so an ordering and a date
        # window both have something to be true or false about.
        self.old, self.new = ObjectId(), ObjectId()
        for oid, title, created in (
            (self.old, "Tuesday quiz", now - timedelta(days=14)),
            (self.new, "Six cocktails", now - timedelta(days=1)),
        ):
            await self.db.campaigns.insert_one(
                {
                    "_id": oid,
                    "brand_id": self.brand,
                    "title": title,
                    "status": "open",
                    "campaign_type": "personal_table",
                    "creators_needed": 3,
                    "created_at": created,
                }
            )
        self.admin_user = await self.db.users.find_one({"_id": self.admin})
        return self


_LOOP = None


@pytest.fixture
def world():
    global _LOOP
    keep = server.db
    _LOOP = asyncio.new_event_loop()
    try:
        yield _LOOP.run_until_complete(World().build())
    finally:
        _LOOP.close()
        _LOOP = None
        server.db = keep


def run(coro):
    return _LOOP.run_until_complete(coro)


def summary(world):
    out = run(server.admin_dashboard(user=world.admin_user))
    return out["campaign_summary"]


class TestTheRowsCarryTheDateTheyAreSortedOn:
    def test_every_row_has_a_created_date(self, world):
        """Driven rather than read off the source: the key was *named* in the
        sort stage the whole time, which is exactly why reading the handler
        looked right."""
        rows = summary(world)
        assert len(rows) == 2
        for row in rows:
            assert row.get("created_at"), (
                "the Created column, the default sort and both date filters "
                "all read this"
            )

    def test_it_is_an_instant_the_browser_can_read(self, world):
        """`_iso` stamps a naive value as UTC. Mongo hands datetimes back
        naive, and `new Date(...)` on a string with no offset reads it as the
        *reader's* local time — five and a half hours out here."""
        for row in summary(world):
            assert re.search(r"[+-]\d\d:\d\d$|Z$", row["created_at"]), row["created_at"]

    def test_the_dates_are_the_campaigns_own_and_not_all_the_same(self, world):
        """A key present and constant would pass a bare `.get()` check and
        still leave the sort and the filters useless."""
        by_title = {r["title"]: r["created_at"] for r in summary(world)}
        assert by_title["Six cocktails"] > by_title["Tuesday quiz"]

    def test_a_from_date_before_everything_keeps_every_row(self, world):
        """The browser's own arithmetic, run here: this is the comparison
        `Overview.jsx` makes, and with the key absent `new Date(undefined)` is
        NaN, so every row failed it and the table emptied."""
        rows = summary(world)
        cutoff = (world.now - timedelta(days=30)).timestamp() * 1000
        kept = [r for r in rows if _ms(r["created_at"]) >= cutoff]
        assert len(kept) == len(rows) == 2


def _ms(iso: str) -> float:
    return datetime.fromisoformat(iso).timestamp() * 1000


class TestThePageReadsNothingTheEndpointDoesNotSend:
    def test_every_campaign_key_the_overview_reads_is_carried(self, world):
        """The rule `ManagerCampaign`'s roster is already held to, pointed at
        the screen an admin opens first. It reads the column definitions and
        the filters, which is where every key on a summary row is used."""
        sent = set(summary(world)[0])
        page = no_comments(FRONTEND / "components" / "admin" / "Overview.jsx")
        block = page.split("const rows = useMemo", 1)[1].split("const columns", 1)[0]
        block += page.split("const columns", 1)[1].split("        [],", 1)[0]
        read = set(re.findall(r"\bc\.(\w+)\b", block))
        missing = sorted(read - sent)
        assert not missing, (
            f"the Overview reads campaign_summary.{missing} and the dashboard "
            "does not send it"
        )


class TestAControlThatLooksPressableDoesSomething:
    """Six identical tiles in one row, under "Every number here is a filter.
    Tap one to see the campaigns behind it." — and three of them had no filter
    to apply. They took `aria-pressed`, lit up, and left the table exactly as
    it was, which reads as a broken filter rather than as no filter at all.

    **The split that fixed it has since been superseded and the rule has
    not.** The three totals are gone from the page altogether — they were
    lifetime readouts with no direction in them, and the money hero says more
    with four figures of four different kinds — and the three filters are a
    status strip over the table rather than a row of cards. So what is pinned
    is the rule itself, pointed at whatever the page now draws: anything
    announced as pressed has to change the list under it.
    """

    def _page(self) -> str:
        return no_comments(FRONTEND / "components" / "admin" / "Overview.jsx")

    def test_every_pressable_status_carries_a_status_to_apply(self):
        rows = self._page().split("const STATUS_FILTERS = [", 1)[1].split("\n];", 1)[0]
        keys = re.findall(r"key: \"(\w+)\"", rows)
        assert keys, "STATUS_FILTERS is empty"
        assert len(re.findall(r"status: \"\w+\"", rows)) == len(keys), (
            "a control in STATUS_FILTERS has nothing to apply, which is the "
            "state that made the page claim something it did not do"
        )

    def test_nothing_else_on_the_page_announces_itself_as_pressed(self):
        """The fault was `aria-pressed` on a control with no handler. One
        `aria-pressed` on the page, and it is the status strip's."""
        page = self._page()
        assert page.count("aria-pressed") == 1
        strip = page.split("STATUS_FILTERS.map(", 1)[1].split("</div>", 1)[0]
        assert "aria-pressed" in strip and "onClick" in strip

    def test_the_blurb_promises_only_what_the_page_does(self):
        blurb = re.search(r'blurb="([^"]+)"', self._page()).group(1)
        assert "Every number here is a filter" not in blurb
        assert "Tap a status" not in blurb, (
            "the strip is no longer the first thing on the page, so a blurb "
            "about it describes the wrong band"
        )
