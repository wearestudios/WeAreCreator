// The brand's home and the manager's check-in, rendered and driven.
import { attentionFor, isToday } from "@/components/manager/shared";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import { api } from "@/lib/api";
import DayOfMode from "@/components/manager/DayOfMode";
import { MANAGER_DAY_OF as DOOR } from "@/constants/testIds";
import { leadFor } from "@/pages/BrandDashboardView";

jest.mock("@/lib/api", () => ({
    api: { get: jest.fn(), post: jest.fn() },
    API_BASE: "",
    mediaUrl: (u) => u,
    formatApiError: (_, fallback) => fallback || "error",
}));
jest.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
jest.mock("@/components/NotificationBell", () => ({ NotificationBell: () => null }));
jest.mock("@/components/manager/CheckInQr", () => ({
    __esModule: true,
    default: ({ slotId }) => <p data-testid="qr">{slotId}</p>,
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("the one thing on the brand's home", () => {
    const live = { id: "c1", title: "Brunch", status: "open", creators_needed: 4, filled_slots: 1 };

    it("puts people waiting for a yes before everything else", () => {
        const lead = leadFor({
            campaigns: [live],
            home: { shortlist: { campaign_id: "c9", title: "Tasting", count: 3, campaigns: 1 } },
        });
        expect(lead.to).toBe("/brand/campaigns/c9/applicants");
        expect(lead.title).toBe("3 creators ready for your approval");
    });

    it("then the campaign being filled, then the brief being read, then the draft", () => {
        const review = { id: "c2", title: "Launch", status: "pending_review" };
        const draft = { id: "c3", title: "Tour", status: "draft" };
        expect(leadFor({ campaigns: [draft, review, live] }).title).toBe("1 of 4 creators confirmed");
        expect(leadFor({ campaigns: [draft, review] }).to).toBe("/brand/campaigns");
        expect(leadFor({ campaigns: [draft] }).to).toBe("/campaigns/c3/edit");
        expect(leadFor({ campaigns: [] }).to).toBe("/campaigns/new");
    });
});

describe("the door", () => {
    let container;
    let root;
    const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
    const tap = (el) => act(async () => el.click());
    const today = new Date().toISOString();
    const row = (id, more) => ({
        collaboration_id: id,
        name: id,
        slot_id: `s-${id}`,
        slot_time: today,
        state: "slot_booked",
        attendance: "expected",
        ...more,
    });
    const draw = (roster) =>
        act(async () =>
            root.render(
                <MemoryRouter>
                    <DayOfMode roster={roster} slots={[]} loading={false} onChanged={() => {}} />
                </MemoryRouter>,
            ),
        );

    beforeEach(() => {
        localStorage.clear();
        jest.clearAllMocks();
        api.post.mockResolvedValue({ data: {} });
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("offers Here only to somebody the server will take", async () => {
        await draw([row("ana"), row("bo", { state: "accepted" })]);
        expect(byId(DOOR.checkIn("ana"))).not.toBeNull();
        expect(byId(DOOR.checkIn("bo"))).toBeNull();
    });

    it("checks in the person whose button was pressed", async () => {
        // The page reloads its roster after a check-in; until then the row holds.
        let answer;
        api.post.mockReturnValue(new Promise((done) => (answer = done)));
        await draw([row("ana"), row("bo")]);
        await tap(byId(DOOR.checkIn("bo")));
        expect(api.post).toHaveBeenCalledTimes(1);
        expect(api.post.mock.calls[0][0]).toContain("/bo/");
        expect(byId(DOOR.done("bo"))).not.toBeNull();
        expect(byId(DOOR.checkIn("ana"))).not.toBeNull();
        await act(async () => answer({ data: {} }));
    });

    it("keeps other days off the list, and one tap away", async () => {
        const later = new Date(Date.now() + 3 * 86400000).toISOString();
        await draw([row("ana"), row("cal", { slot_time: later })]);
        expect(byId(DOOR.row("cal"))).toBeNull();
        await tap(byId(DOOR.others));
        expect(byId(DOOR.row("cal"))).not.toBeNull();
    });

    it("shows a code for today's sitting, never another day's", async () => {
        const later = new Date(Date.now() + 3 * 86400000).toISOString();
        await draw([
            row("ana"),
            row("cal", { slot_id: "busy", slot_time: later }),
            row("dev", { slot_id: "busy", slot_time: later }),
        ]);
        await tap(byId(DOOR.showCode));
        expect(byId("qr").textContent).toBe("s-ana");
    });
});

test("a delivery is never short of times, and is never today's shoot", () => {
    const now = new Date("2026-12-24T06:00:00Z");
    const window = { start_date: "2026-12-20T00:00:00Z", end_date: "2026-12-30T00:00:00Z", slot_count: 0 };
    expect(attentionFor({ ...window, campaign_type: "delivery" }, now)).toEqual([]);
    expect(isToday({ ...window, campaign_type: "delivery" }, now)).toBe(false);
    expect(attentionFor({ ...window, campaign_type: "personal_table" }, now)[0].key).toBe("no-slots");
});
