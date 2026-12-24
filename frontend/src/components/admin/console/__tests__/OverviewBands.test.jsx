// The console's landing bands, rendered, because the two things worth pinning
// here are both invisible to a source sweep: a link whose destination depends
// on the reader, and a list that draws only the queues with something in them.
//
// The second has bitten this console before — the sidebar badge counted two of
// seven row kinds and said 0 over a queue with four rows in it, and a badge
// saying there is nothing to do is read, believed and not clicked.
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import { MoneyHero, NeedsDoing, NEEDS_DOING } from "@/components/admin/console/OverviewBands";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const PAYOUTS = {
    pending: 40000,
    pending_count: 2,
    stuck: 12000,
    stuck_count: 1,
    oldest_days: 22,
    stuck_after_days: 15,
};

const draw = (node) =>
    act(() => root.render(<MemoryRouter initialEntries={["/admin"]}>{node}</MemoryRouter>));

const q = (sel) => container.querySelector(sel);
const testid = (id) => q(`[data-testid="${id}"]`);

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

describe("the stuck figure leads somewhere its reader can go", () => {
    // `/admin/health` is `require_roles("admin")`. Pointing a scoped console
    // at it is a figure whose one next step answers 403, which the reader
    // finds out by pressing it.
    const hero = (allAccess) => (
        <MoneyHero
            allAccess={allAccess}
            period={{ days: 30, paid: 10000, previous: { paid: 8000 } }}
            series={[]}
            payouts={PAYOUTS}
        />
    );

    it("sends an admin to the health panel", () => {
        draw(hero(true));
        expect(q('a[href="/admin/health"]')).not.toBeNull();
        expect(q('a[href="/admin/queue"]')).toBeNull();
    });

    it("sends a scoped console to the action queue instead", () => {
        draw(hero(false));
        expect(q('a[href="/admin/health"]')).toBeNull();
        expect(q('a[href="/admin/queue"]')).not.toBeNull();
    });

    it("offers no link at all when nothing is stuck", () => {
        draw(
            <MoneyHero
                allAccess
                period={{ days: 30, paid: 0 }}
                series={[]}
                payouts={{ ...PAYOUTS, stuck: 0, stuck_count: 0 }}
            />,
        );
        expect(q('a[href="/admin/health"]')).toBeNull();
        expect(container.textContent).toContain("nothing past the window");
    });
});

describe("whose money this is", () => {
    it("says so on a scoped console", () => {
        draw(
            <MoneyHero
                allAccess={false}
                period={{ days: 30, paid: 1 }}
                series={[]}
                payouts={PAYOUTS}
            />,
        );
        expect(testid("admin-overview-hero-scope")).not.toBeNull();
    });

    it("leaves an admin's unsaid, because theirs is the platform", () => {
        draw(
            <MoneyHero allAccess period={{ days: 30, paid: 1 }} series={[]} payouts={PAYOUTS} />,
        );
        expect(testid("admin-overview-hero-scope")).toBeNull();
    });
});

describe("needs doing draws the queues with something in them", () => {
    const rows = () =>
        [...container.querySelectorAll('[data-testid^="admin-overview-needs-"]')].map((el) =>
            el.textContent.trim(),
        );

    it("leaves out every queue at zero", () => {
        draw(<NeedsDoing allAccess awaiting={{ disputes_open: 2, payouts_to_record: 0 }} />);
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("Disputes");
    });

    it("says so rather than vanishing when nothing waits", () => {
        draw(<NeedsDoing allAccess awaiting={{ disputes_open: 0 }} />);
        expect(rows()).toHaveLength(0);
        expect(testid("admin-overview-nothing-waiting")).not.toBeNull();
    });

    it("keeps the two creator queues off a scoped console", () => {
        // They are admin-only on the server, and the action queue does not
        // even ask for them — one 403 inside its `Promise.all` would empty a
        // list that is otherwise entirely theirs.
        const awaiting = { creators_to_review: 3, creator_edits_to_review: 1, disputes_open: 1 };
        draw(<NeedsDoing allAccess={false} awaiting={awaiting} />);
        expect(rows()).toHaveLength(1);
        draw(<NeedsDoing allAccess awaiting={awaiting} />);
        expect(rows()).toHaveLength(3);
    });

    it("orders by what it costs to leave it, not by how many there are", () => {
        const awaiting = { questions_unanswered: 99, disputes_open: 1 };
        draw(<NeedsDoing allAccess awaiting={awaiting} />);
        expect(rows()[0]).toContain("Disputes");
    });

    it("gives every row somewhere to go", () => {
        expect(NEEDS_DOING.every((r) => r.to.startsWith("/admin/"))).toBe(true);
    });
});
