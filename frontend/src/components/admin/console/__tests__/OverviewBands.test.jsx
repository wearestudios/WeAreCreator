// The console's figures, board and tasks, rendered, because what is worth
// pinning here is invisible to a source sweep: which queues are drawn, for
// whom, where each figure goes, and what is said when there is nothing in it.
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import {
    DueLine,
    NEEDS_DOING,
    OverviewStrip,
    StageBoard,
    TasksCard,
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
        draw(<TasksCard awaiting={{ brands_to_verify: 2, disputes_open: 1, creators_to_review: 0 }} />);
        expect(rows()).toEqual(["disputes_open", "brands_to_verify"]);
        expect(byId(IDS.needsRow("disputes_open")).getAttribute("href")).toBe("/admin/disputes");
        expect(byId(IDS.needsEmpty)).toBeNull();
    });

    test("nothing waiting is said, not left blank", () => {
        draw(<TasksCard awaiting={{}} />);
        expect(byId(IDS.needsEmpty).textContent).toBe("No open tasks.");
    });

    test("a scoped console is not shown a queue it cannot open", () => {
        const awaiting = { creators_to_review: 3, enquiries_unhandled: 1, brands_to_verify: 1 };
        draw(<TasksCard awaiting={awaiting} allAccess={false} />);
        expect(rows()).toEqual(["brands_to_verify"]);
        draw(<TasksCard awaiting={awaiting} allAccess />);
        expect(rows()).toHaveLength(3);
    });

    test("seven lines at most, and the link to the queue counts all of them", () => {
        const all = Object.fromEntries(NEEDS_DOING.map((r) => [r.key, 2]));
        draw(<TasksCard awaiting={all} />);
        expect(rows()).toHaveLength(7);
        const more = byId(IDS.needsMore);
        expect(more.textContent).toBe(`View all ${NEEDS_DOING.length * 2}`);
        expect(more.getAttribute("href")).toBe("/admin/queue");
    });

    test("payments says the number the payments screen lists", () => {
        draw(
            <TasksCard
                awaiting={{ payouts_to_record: 1 }}
                payments={{ due: [], totals: { due_count: 4 } }}
            />,
        );
        expect(byId(IDS.needsRow("payouts_to_record")).textContent).toContain("4");
    });

    test("the two longest-waiting payments are named, and one on hold is not", () => {
        const row = (id, extra) => ({
            id,
            collaboration_id: `c${id}`,
            creator_name: `Creator ${id}`,
            campaign_title: "Dinner",
            amount: 4000,
            days: 21,
            over: true,
            ...extra,
        });
        const due = [row(1, { frozen: true }), row(2), row(3), row(4), row(5, { over: false })];
        draw(<TasksCard awaiting={{ payouts_to_record: 5 }} payments={{ due, totals: { due_count: 5 } }} />);
        const drawn = [1, 2, 3, 4, 5].filter((id) => byId(IDS.needsPayment(id)));
        expect(drawn).toEqual([2, 3]);
        expect(byId(IDS.needsPayment(2)).getAttribute("href")).toBe("/admin/collaborations/c2");
        expect(byId(IDS.needsPayment(2)).textContent).toContain("21 days");
    });
});

describe("the figures", () => {
    const totals = { due: 148200, due_count: 3, over: 4000, over_count: 1, over_after_days: 15 };
    const strip = (props) =>
        draw(<OverviewStrip campaigns={{ live: 7 }} awaiting={{}} payments={{ totals }} shoots={0} {...props} />);
    const figure = (key) => byId(IDS.figure(key));

    test("each opens the list it counted", () => {
        strip({ operations: { seats_needed: 18, seats_filled: 11, briefs_short: 2 } });
        const doors = ["live", "places", "shoots", "due", "over", "approve"].map((k) =>
            figure(k).getAttribute("href"),
        );
        expect(doors).toEqual([
            "/admin/campaigns?status=live",
            "/admin/campaigns?status=live",
            "/admin/calendar",
            "/admin/payments",
            "/admin/payments",
            "/admin/campaign-reviews",
        ]);
        expect(figure("places").textContent).toContain("11 of 18");
        expect(figure("places").textContent).toContain("7 open");
        expect(figure("due").textContent).toContain("₹1,48,200");
    });

    test("nothing is claimed about places when nothing is live", () => {
        strip({ campaigns: { live: 0 }, operations: { seats_needed: 0 } });
        expect(figure("places").textContent).toBe("Places filled0");
    });

    test("only a late payment wears the late label", () => {
        strip({});
        expect(figure("over").querySelector(".bg-state-rejected-wash").textContent).toBe("1 payment");
        strip({ payments: { totals: { ...totals, over: 0, over_count: 0 } } });
        expect(container.querySelector(".bg-state-rejected-wash")).toBeNull();
    });
});

describe("the board", () => {
    const card = (id, extra) => ({
        id,
        title: `Campaign ${id}`,
        brand_name: "Toit",
        places: 4,
        filled: 2,
        to_review: 0,
        awaiting_review: 0,
        signed_off: 0,
        paid: 0,
        late: 0,
        ...extra,
    });
    const column = (stage, campaigns, count = campaigns.length) => ({ stage, count, campaigns });
    const board = (finding, count) =>
        draw(
            <StageBoard
                board={[
                    column("finding", finding, count),
                    column("shoot", []),
                    column("review", []),
                    column("payment", []),
                ]}
            />,
        );

    test("four columns, and an empty one says so", () => {
        board([card("a")]);
        for (const key of ["finding", "shoot", "review", "payment"]) {
            expect(byId(IDS.stage(key))).not.toBeNull();
        }
        expect(byId(IDS.stage("review")).textContent).toContain("No content to review.");
        expect(byId(IDS.card("a")).getAttribute("href")).toBe("/admin/campaigns/a");
    });

    test("what is wrong outranks what is next", () => {
        board([card("a", { to_review: 5, late: 1 }), card("b", { to_review: 5 }), card("c", { paused: true })]);
        expect(byId(IDS.card("a")).textContent).toContain("1 late payment");
        expect(byId(IDS.card("a")).textContent).not.toContain("to review");
        expect(byId(IDS.card("b")).textContent).toContain("5 to review");
        expect(byId(IDS.card("c")).textContent).toContain("Paused");
    });

    test("cards left out are counted and one press away", () => {
        board([card("a")], 6);
        const more = byId(IDS.stageMore("finding"));
        expect(more.textContent).toBe("View 5 more");
        expect(more.getAttribute("href")).toBe("/admin/campaigns?status=live");
        board([card("a")]);
        expect(byId(IDS.stageMore("finding"))).toBeNull();
    });
});

describe("when a payment has to go", () => {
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
