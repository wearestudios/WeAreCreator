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

// --- the active item, which a source sweep cannot see -----------------------
//
// It was `bg-primary/10` on a 4px corner: a 10% tint of the inverse primary on
// a navy ground, which is a hairline's worth of difference and reads as a
// hover that stuck. The three dashboards WeAre sent all resolve it the same
// way, and the tokens for it already exist here.

// `AdminSidebar` is rendered here without the `/admin` layout route above it,
// so its relative `to="creators"` resolves against `/`. The paths below are
// therefore `/creators`, not `/admin/creators` — what is under test is which
// item NavLink marks, not where the console mounts.
const active = () =>
    [...container.querySelectorAll('[data-testid^="admin-nav-"]')].find(
        (el) => el.tagName === "A" && el.getAttribute("aria-current") === "page",
    );

test("the section being read is the one marked, and only it", () => {
    render("/creators");
    const marked = [...container.querySelectorAll('[data-testid^="admin-nav-"]')].filter(
        (el) => el.tagName === "A" && el.getAttribute("aria-current") === "page",
    );
    expect(marked).toHaveLength(1);
    expect(marked[0].getAttribute("data-testid")).toBe("admin-nav-creators");
});

test("the active item is a raised tile, not a wash of the primary", () => {
    render("/creators");
    const cls = active().className;
    expect(cls).toContain("bg-muted");
    expect(cls).not.toContain("bg-primary/10");
    // Not `bg-card`: measured in a browser, `--card` inside the inverse scope
    // is the rail's own ground, so that tile would be invisible and this
    // assertion would have passed on nothing.
    expect(cls).not.toContain("bg-card");
    // The rounder corner is half the difference: a 4px radius on a 36px row
    // reads as a rectangle whatever colour it is.
    expect(cls).toContain("rounded-md");
});

test("the accent edge is drawn inside the tile, so nothing shifts", () => {
    // A 2px left *border* changes the row's own width, so every label in the
    // sidebar moves two pixels sideways on navigation. Measured by comparing
    // the marker's parent against an inactive sibling: both carry the same
    // horizontal padding class, and the marker is positioned out of flow.
    render("/creators");
    const marker = active().querySelector('[data-testid="admin-nav-active-marker"]');
    expect(marker).not.toBeNull();
    expect(marker.className).toContain("absolute");
    expect(active().className).toContain("relative");
    expect(active().className).not.toContain("border-l");

    const quiet = container.querySelector('[data-testid="admin-nav-campaigns"]');
    expect(quiet.querySelector('[data-testid="admin-nav-active-marker"]')).toBeNull();
});

test("a waiting count is still legible on the item being read", () => {
    // The badge takes an `active` prop so it can pick a ground that works on
    // the tile. The tile's ground changed, so this is the rule most at risk
    // from it — and a badge nobody can read is a queue nobody works.
    render("/queue");
    const badge = active().querySelector('[data-testid="admin-nav-badge-queue"]');
    expect(badge).not.toBeNull();
    expect(badge.textContent.trim()).toBe("14");
});
