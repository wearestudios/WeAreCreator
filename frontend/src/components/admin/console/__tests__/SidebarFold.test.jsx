// The console's sidebar, rendered: twenty-three sections are two groups of
// daily work plus two headings, the fold remembers what the admin chose, and
// — the rule the whole shape stands on — a fold may not hide a waiting count.
//
// Driven rather than read. Every assertion here passes on a file that imports
// the right names and renders nothing, which is why the earlier version of
// this rule (a Python sweep for `SECTION_GROUPS`) could not have caught a
// heading that swallowed Deletions' badge.
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import { AdminSidebar, SECTION_GROUPS, sectionsFor } from "@/components/admin/console/Sidebar";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const COUNTS = { queue_rest: 14, disputes_open: 1, health_issues: 3, deletions_waiting: 2 };

const render = (path = "/admin") =>
    act(() =>
        root.render(
            <MemoryRouter initialEntries={[path]}>
                <AdminSidebar counts={COUNTS} role="admin" />
            </MemoryRouter>,
        ),
    );

const links = () =>
    [...container.querySelectorAll('[data-testid^="admin-nav-"]')]
        .filter((el) => el.tagName === "A")
        .map((el) => el.textContent.trim());

const heading = (key) => container.querySelector(`[data-testid="admin-nav-group-${key}"]`);

beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

test("the daily groups are open and the rest are one heading each", () => {
    render();
    const all = sectionsFor("admin").length;
    const daily = sectionsFor("admin").filter(
        (s) => !s.group || !SECTION_GROUPS.find(([k]) => k === s.group)?.[2],
    ).length;

    // The point of the change: a shorter list, not a shorter product.
    expect(links()).toHaveLength(daily);
    expect(links().length).toBeLessThan(all);
    for (const [key, , folded] of SECTION_GROUPS) {
        expect(Boolean(heading(key))).toBe(Boolean(folded));
    }
});

test("Needs doing and Records never fold", () => {
    // The day's work and the three records every lookup starts from. If a
    // later edit folds one of these away, the console has hidden its own
    // reason for existing behind a chevron.
    const folded = SECTION_GROUPS.filter(([, , f]) => f).map(([k]) => k);
    expect(folded).toEqual(["instruments", "platform"]);
});

test("a folded heading carries what is waiting under it", () => {
    render();
    // Health is 3 and Deletions is 2, and both are in folded groups. A badge
    // nobody can see is a badge that does nothing.
    expect(heading("instruments").textContent).toContain("3");
    expect(heading("platform").textContent).toContain("2");

    act(() => heading("platform").click());
    // Open, each row says it for itself, so the heading stops repeating it.
    expect(heading("platform").textContent).not.toContain("2");
    expect(links()).toContain("Deletions2");
});

test("the choice persists", () => {
    render();
    expect(links()).not.toContain("Retention");
    act(() => heading("instruments").click());
    expect(links()).toContain("Performance");

    act(() => root.unmount());
    root = createRoot(container);
    render();
    expect(links()).toContain("Performance");
    expect(links()).not.toContain("Retention");
});

test("a fold never closes over the page being read", () => {
    render("/admin/retention");
    // Nothing was opened by hand, and Platform is folded by default — but
    // the section being read must be in the navigation, or a deep link lands
    // somebody on a screen that looks as though it was removed.
    expect(links()).toContain("Retention");
    expect(heading("platform").getAttribute("aria-expanded")).toBe("true");
});

test("every section is reachable when the rail is collapsed", () => {
    // 56px of unlabelled icons has no heading to disclose behind, so the fold
    // does not apply there — a feature behind an unlabelled hairline is worse
    // than a longer rail.
    window.localStorage.setItem("weare.admin.sidebar", "1");
    render();
    expect(links()).toHaveLength(sectionsFor("admin").length);
});
