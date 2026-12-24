// The console's six tiles, rendered, because what is worth pinning here is
// invisible to a source sweep: which queues are drawn, for whom, where each
// tile goes, and what a tile says when there is nothing in it.
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import {
    DueLine,
    DueTile,
    LiveTile,
    MonthTile,
    NEEDS_DOING,
    NeedsTile,
    NextShootTile,
    PaidTile,
} from "@/components/admin/console/OverviewBands";
import { ADMIN_OVERVIEW as IDS } from "@/constants/testIds";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const draw = (node) =>
    act(() => root.render(<MemoryRouter initialEntries={["/admin"]}>{node}</MemoryRouter>));
const byId = (id) => container.querySelector(`[data-testid="${id}"]`);
const rows = () =>
    NEEDS_DOING.filter((r) => byId(IDS.needsRow(r.key))).map((r) => r.key);

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

describe("what needs somebody", () => {
    test("only the queues with something in them, the costliest first", () => {
        draw(<NeedsTile awaiting={{ brands_to_verify: 2, disputes_open: 1, creators_to_review: 0 }} />);
        expect(rows()).toEqual(["disputes_open", "brands_to_verify"]);
        expect(byId(IDS.needsRow("disputes_open")).getAttribute("href")).toBe("/admin/disputes");
        expect(byId(IDS.needsEmpty)).toBeNull();
    });

    test("nothing waiting is said, not left blank", () => {
        draw(<NeedsTile awaiting={{}} />);
        expect(byId(IDS.needsEmpty).textContent).toBe("Nothing waiting.");
    });

    test("a scoped console is not shown a queue it cannot open", () => {
        const awaiting = { creators_to_review: 3, enquiries_unhandled: 1, brands_to_verify: 1 };
        draw(<NeedsTile awaiting={awaiting} allAccess={false} />);
        expect(rows()).toEqual(["brands_to_verify"]);
        draw(<NeedsTile awaiting={awaiting} allAccess />);
        expect(rows()).toHaveLength(3);
    });

    test("five fit; past that the rest fold into one line with their sum", () => {
        const all = Object.fromEntries(NEEDS_DOING.map((r) => [r.key, 2]));
        const five = Object.fromEntries(NEEDS_DOING.slice(0, 5).map((r) => [r.key, 2]));
        draw(<NeedsTile awaiting={five} />);
        expect(rows()).toHaveLength(5);
        expect(byId(IDS.needsMore)).toBeNull();
        draw(<NeedsTile awaiting={all} />);
        expect(rows()).toHaveLength(4);
        expect(byId(IDS.needsMore).textContent).toBe(`${(NEEDS_DOING.length - 4) * 2}Everything else`);
    });

    test("payments says the number the payments screen lists", () => {
        draw(<NeedsTile awaiting={{ payouts_to_record: 1 }} due={4} />);
        expect(byId(IDS.needsRow("payouts_to_record")).textContent).toContain("4");
    });
});

describe("the live tile", () => {
    test("counts, says the seats as people, and opens the live list", () => {
        draw(<LiveTile campaigns={{ live: 7 }} operations={{ seats_needed: 18, seats_filled: 11 }} />);
        expect(byId(IDS.liveCount).textContent).toBe("7");
        expect(byId(IDS.liveSeats).textContent).toContain("11 of 18");
        expect(byId(IDS.live).getAttribute("href")).toBe("/admin/campaigns?status=live");
    });

    test("with nothing live it makes no claim about seats", () => {
        draw(<LiveTile campaigns={{ live: 0 }} operations={{ seats_needed: 0 }} />);
        expect(byId(IDS.liveCount).textContent).toBe("0");
        expect(byId(IDS.liveSeats)).toBeNull();
    });
});

describe("the money tiles", () => {
    const week = (paid, i) => ({ from: `2026-10-${String(i + 1).padStart(2, "0")}T00:00:00+00:00`, paid });

    test("the chart says its best week in words", () => {
        draw(<PaidTile period={{ days: 30, paid: 148200 }} series={[0, 9000, 21000].map(week)} />);
        expect(byId(IDS.paidTotal).textContent).toBe("₹1,48,200");
        expect(byId(IDS.paidChart).getAttribute("aria-label")).toContain("The most was ₹21,000");
    });

    test("twelve empty weeks are not a best week", () => {
        draw(<PaidTile period={{ days: 30, paid: 0 }} series={[0, 0].map(week)} />);
        expect(byId(IDS.paidChart).getAttribute("aria-label")).toBe(
            "No payments in the last twelve weeks.",
        );
    });

    test("nobody owed is good news and says so", () => {
        draw(<DueTile payments={{ due: [], totals: { due: 0 } }} />);
        expect(byId(IDS.due).textContent).toContain("Everyone is paid.");
    });

    test.each([
        [{ frozen: true, over: true }, "On hold, in dispute"],
        [{ over: true, days_left: -20 }, "Unpaid over 15 days"],
        [{ days_left: -1 }, "1 day late"],
        [{ days_left: 0 }, "Due today"],
        [{ days_left: 3 }, "3 days left"],
        // Nobody has said when: not "due today", which is what a zero reads as.
        [{ days_left: null }, "Waiting"],
    ])("%o reads %s", (row, text) => {
        draw(<DueLine row={row} overAfter={15} />);
        expect(container.textContent).toBe(text);
    });
});

describe("the shoots", () => {
    test("an empty calendar is a month with nothing marked", () => {
        draw(<MonthTile shoots={[]} />);
        expect(byId(IDS.month).textContent).toContain("0 shoots left");
        expect(container.querySelector(".bg-primary")).toBeNull();
    });

    test("the next one opens its own campaign, and none opens the calendar", () => {
        draw(<NextShootTile />);
        expect(byId(IDS.nextShoot).getAttribute("href")).toBe("/admin/calendar");
        expect(container.textContent).toContain("Nothing booked yet.");
        const starts_at = new Date(Date.now() + 1000).toISOString();
        draw(<NextShootTile shoot={{ campaign_id: "abc", campaign_title: "Dinner", starts_at }} />);
        expect(byId(IDS.nextShoot).getAttribute("href")).toBe("/admin/campaigns/abc");
    });
});
