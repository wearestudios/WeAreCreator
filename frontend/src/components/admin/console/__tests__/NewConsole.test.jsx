// The redesigned console, rendered and driven.
//
// Each of these is a rule somebody would only find broken by using the screen:
// the row that opens is the row that was tapped, one press is one opening, a
// list comes back where it was left, and an unknown is not drawn as nought.
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import NewCampaign from "@/components/admin/NewCampaign";
import Results from "@/components/admin/Results";
import CardList, { sortRows } from "@/components/admin/console/CardList";
import Inbox from "@/components/admin/console/Inbox";
import Stepper from "@/components/admin/console/Stepper";
import TopNav from "@/components/admin/console/TopNav";
import { useListState } from "@/components/admin/console/useListState";
import { useTableKeys } from "@/components/admin/console/useTableKeys";
import { ADMIN_CREATE, ADMIN_MENU, ADMIN_RESULTS } from "@/constants/testIds";

jest.mock("@/lib/api", () => ({
    api: { get: jest.fn(), post: jest.fn() },
    API_BASE: "",
    formatApiError: (_, fallback) => fallback || "error",
    downloadCsv: jest.fn(),
}));
jest.mock("@/context/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/NotificationBell", () => ({ NotificationBell: () => null }));
jest.mock("@/components/admin/CommandPalette", () => ({ CommandPalette: () => null }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let wide;

const byId = (id) => document.querySelector(`[data-testid="${id}"]`);
const draw = (node, at = "/admin") =>
    act(async () => root.render(<MemoryRouter initialEntries={[at]}>{node}</MemoryRouter>));
const press = (el, key) =>
    act(async () => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
const tap = (el) => act(async () => el.click());
const type = (el, value) =>
    act(async () => {
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement;
        Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
    });

beforeEach(() => {
    wide = true;
    window.matchMedia = (query) => ({
        matches: wide,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
    });
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.scrollTo = jest.fn();
    Element.prototype.scrollIntoView = jest.fn();
    useAuth.mockReturnValue({ user: { name: "Asha", role: "admin" }, logout: jest.fn() });
    api.get.mockReset().mockResolvedValue({ data: [] });
    api.post.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const ROWS = [
    { id: "a", name: "Asha", followers: 9000 },
    { id: "b", name: "Bala", followers: null },
    { id: "c", name: "Chitra", followers: 24000 },
];

describe("CardList", () => {
    test("sorts on the value, with an unknown last both ways", () => {
        const sorts = [{ key: "followers", value: (r) => r.followers }];
        const order = (dir) => sortRows(ROWS, sorts, { key: "followers", dir }).map((r) => r.id);
        expect(order("asc")).toEqual(["a", "c", "b"]);
        expect(order("desc")).toEqual(["c", "a", "b"]);
    });

    function Keyed({ onOpen, inner }) {
        const [focused, setFocused] = useState(-1);
        useTableKeys({ count: ROWS.length, focused, setFocused, onOpen: () => onOpen(focused) });
        return (
            <CardList
                rows={ROWS}
                rowTestId={(r) => r.id}
                focused={focused}
                onFocus={setFocused}
                onOpen={onOpen}
                card={(r) => <button data-testid={`in-${r.id}`} onKeyDown={inner}>{r.name}</button>}
            />
        );
    }

    test("the arrows move a ring that can be seen", async () => {
        await draw(<Keyed onOpen={() => {}} />);
        await press(document.body, "ArrowDown");
        await press(document.body, "ArrowDown");
        expect(byId("b").className).toMatch(/(^| )ring-ring/);
        expect(byId("a").className).not.toMatch(/(^| )ring-ring/);
    });

    test("one press of Enter is one opening", async () => {
        const onOpen = jest.fn();
        await draw(<Keyed onOpen={onOpen} />);
        await press(document.body, "ArrowDown");
        await press(byId("a"), "Enter");
        expect(onOpen.mock.calls).toEqual([[0]]);
    });
});

describe("Inbox", () => {
    const inbox = (
        <Inbox
            testid="inbox"
            title="Disputes"
            rows={ROWS}
            rowTestId={(id) => `row-${id}`}
            row={(r) => ({ kind: "dispute", title: r.name, sub: "Dinner" })}
            detail={(r) => ({ title: r.name, stats: [] })}
            detailTestId={(id) => `detail-${id}`}
            foot={(r) => <textarea data-testid={`note-${r.id}`} />}
            empty={{ title: "None" }}
        />
    );

    test("the row that opens is the row that was tapped", async () => {
        await draw(inbox);
        // With room beside the list, the first is already open.
        expect(byId("detail-a")).not.toBeNull();
        await tap(byId("row-c"));
        expect(byId("detail-c")).not.toBeNull();
        expect(byId("detail-a")).toBeNull();
        expect(byId("row-c").getAttribute("aria-current")).toBe("true");
    });

    test("a half-typed answer does not follow somebody to the next row", async () => {
        await draw(inbox);
        await type(byId("note-a"), "Pay in full");
        await tap(byId("row-b"));
        expect(byId("note-b").value).toBe("");
    });

    test("with no room beside it, nothing opens until something is tapped", async () => {
        wide = false;
        await draw(inbox);
        expect(byId("detail-a")).toBeNull();
        await tap(byId("row-b"));
        expect(byId("detail-b")).not.toBeNull();
    });
});

describe("Stepper", () => {
    test("lands on the step's own marks and stops at both ends", async () => {
        const onChange = jest.fn();
        const at = (value) =>
            draw(<Stepper label="Hours" value={value} onChange={onChange} min={1} max={336} step={12} />);
        const [lower, raise] = ["Lower", "Raise"].map(
            (w) => () => document.querySelector(`[aria-label="${w}: Hours"]`),
        );
        await at("50");
        await tap(raise());
        await tap(lower());
        expect(onChange.mock.calls.flat()).toEqual(["60", "48"]);
        await at("1");
        expect(lower().disabled).toBe(true);
        await at("336");
        expect(raise().disabled).toBe(true);
        // An emptied box is not a number to count from.
        await at("abc");
        expect(raise().disabled && lower().disabled).toBe(true);
    });
});

describe("coming back to a list", () => {
    function List() {
        const { listRef } = useListState("creators", {});
        return <CardList rows={ROWS} listRef={listRef} card={(r) => r.name} />;
    }
    const seedScroll = () =>
        window.sessionStorage.setItem("weare.admin.list.scroll", JSON.stringify({ creators: 900 }));
    const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r())));
    let go;
    function Shell() {
        go = require("react-router-dom").useNavigate();
        return (
            <Routes>
                <Route path="/admin" element={<List />} />
                <Route path="/admin/creators/a" element={<p>Asha</p>} />
            </Routes>
        );
    }

    test("back puts it where it was", async () => {
        await draw(<Shell />, "/admin/creators/a");
        seedScroll();
        await act(async () => go("/admin"));
        await frame();
        // Pressed on the menu: a fresh look starts at the top.
        expect(window.scrollTo).not.toHaveBeenCalled();
        await act(async () => go("/admin/creators/a"));
        seedScroll();
        await act(async () => go(-1));
        await frame();
        expect(window.scrollTo).toHaveBeenCalledWith(0, 900);
    });
});

describe("TopNav", () => {
    const nav = (at, role = "admin") => {
        useAuth.mockReturnValue({ user: { name: "Asha", role }, logout: jest.fn() });
        return draw(<TopNav counts={{}} role={role} onShowKeys={() => {}} />, at);
    };

    test("a record lights the list it came from, and only that", async () => {
        await nav("/admin/creators/123");
        const lit = [...byId(ADMIN_MENU.root).querySelectorAll('[aria-current="page"]')];
        expect(lit.map((a) => a.dataset.testid)).toEqual([ADMIN_MENU.item("creators")]);
    });

    test("a team member is not offered the pages only an admin can open", async () => {
        const items = () => [...byId(ADMIN_MENU.root).querySelectorAll("a")].map((a) => a.dataset.testid);
        await nav("/admin");
        const admin = items();
        await nav("/admin", "weare_team");
        expect(admin).toContain(ADMIN_MENU.item("creators"));
        expect(items()).not.toContain(ADMIN_MENU.item("creators"));
        expect(items()).toContain(ADMIN_MENU.item("campaigns"));
    });
});

describe("Results", () => {
    test("nothing measured is said as unknown, never as nought", async () => {
        api.get.mockImplementation((url) =>
            Promise.resolve({
                data: url.includes("results")
                    ? { days: 90, views: null, shares: null, cost_per_thousand_views: null, campaigns: 0, best: [], finished_by_month: [] }
                    : [],
            }),
        );
        await draw(<Results />);
        for (const id of [ADMIN_RESULTS.views, ADMIN_RESULTS.shares, ADMIN_RESULTS.cost]) {
            expect(byId(id).textContent).toContain("—");
            expect(byId(id).textContent).not.toMatch(/\b0\b/);
        }
    });
});

describe("a filter changed before the last answer came", () => {
    test("the slower, older answer is dropped", async () => {
        const { useLatest } = require("@/lib/useLatest");
        const answers = {};
        function List({ tab }) {
            const [said, setSaid] = useState("");
            const ask = useLatest();
            React.useEffect(() => {
                const current = ask();
                new Promise((r) => (answers[tab] = r)).then(() => current() && setSaid(tab));
            }, [tab, ask]);
            return <p data-testid="said">{said}</p>;
        }
        await draw(<List tab="live" />);
        await draw(<List tab="draft" />);
        await act(async () => answers.draft());
        await act(async () => answers.live());
        expect(byId("said").textContent).toBe("draft");
    });
});

describe("NewCampaign", () => {
    let where;
    function Where() {
        where = useLocation().pathname;
        return null;
    }

    test("an unfinished one says what is missing and sends nothing", async () => {
        await draw(<><NewCampaign /><Where /></>, "/admin/campaigns/new");
        await tap(byId(ADMIN_CREATE.submit));
        expect(byId(ADMIN_CREATE.campaignPage).textContent).toContain("Still needed:");
        expect(api.post).not.toHaveBeenCalled();
        expect(where).toBe("/admin/campaigns/new");
    });

    test("a filled line lands in the form and posts nothing by itself", async () => {
        api.get.mockImplementation((url) =>
            Promise.resolve({
                data: url.includes("brief-writer") ? { available: true, limit: 10, remaining: 9 } : [],
            }),
        );
        api.post.mockResolvedValue({ data: { fields: { title: "Diwali dinner" }, remaining: 8 } });
        await draw(<NewCampaign />);
        await type(byId(ADMIN_CREATE.campaignLine), "A Diwali dinner for six creators");
        await tap(byId(ADMIN_CREATE.campaignFill));
        expect(byId(ADMIN_CREATE.campaignTitle).value).toBe("Diwali dinner");
        expect(api.post.mock.calls.map((c) => c[0])).toEqual(["/admin/campaigns/brief-writer"]);
    });
});
