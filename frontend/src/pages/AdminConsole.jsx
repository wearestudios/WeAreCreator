// The admin console shell.
//
// A layout, not a page: it owns the chrome every admin screen shares (the top
// menu, the badge counts, ⌘K, the shortcuts overlay) and renders whichever
// route matched into the <Outlet>. The URL is the state; a section's `to` is
// its path segment, so the section list is also the route table.
//
// **A top menu rather than a rail.** Seven words across the top for the daily
// work, everything else one tap away on More, and the full width of the
// screen for the work itself. See `console/sections.js`.
//
// **The console is calm.** No grain, no marketing entrance motion, 150ms
// transitions on colour only: an admin loads a list forty times a day, and a
// list that animates in is one you cannot read until it has finished.
//
// Every rejection anywhere in here still opens a dialog and requires a reason,
// because the person on the other end is told what it said, including when it
// is reached with the R key. Approvals are still optimistic.
import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigationType, useOutletContext } from "react-router-dom";

import Settle from "@/components/motion/Settle";
import { ArrowLeft } from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { isAllAccess } from "@/lib/consoleScope";
import { rememberTheme } from "@/lib/surfaceTheme";
import ErrorBoundary from "@/components/ErrorBoundary";
import { api } from "@/lib/api";
import { ADMIN_MENU, ADMIN_SHELL as SHELL_IDS } from "@/constants/testIds";
import TopNav, { GUTTER } from "@/components/admin/console/TopNav";
import { ADMIN_SECTIONS, sectionAt } from "@/components/admin/console/sections";
import ShortcutsOverlay from "@/components/admin/console/ShortcutsOverlay";
import { isTyping } from "@/components/admin/console/useTableKeys";
import { CALM, FOCUS } from "@/components/admin/console/tokens";
import { DensityProvider } from "@/components/admin/console/density";

// Kept exported under its old name: `components/admin/routes.jsx` and the
// router build their table from it, and renaming it would be a refactor of
// the routing for no gain.
export const ADMIN_TABS = ADMIN_SECTIONS;

/**
 * What the shell hands every screen under it: a way to refresh the badge
 * counts after an action, the platform fee the payment screens quote, and
 * whether the caller is an admin or a team member working inside a scope.
 *
 * `allAccess` is for **drawing**, never for allowing. Every scoped endpoint
 * filters in its own query and every admin-only one answers 403 whoever asks;
 * this only decides whether a panel that would come back empty is offered at
 * all.
 *
 * Read with `useAdminConsole()` rather than `useOutletContext()` directly, so a
 * screen rendered outside the shell fails with a clear message instead of
 * destructuring undefined.
 */
export function useAdminConsole() {
    const ctx = useOutletContext();
    if (!ctx) {
        throw new Error("This screen must be rendered inside the /admin layout.");
    }
    return ctx;
}

export default function AdminConsole() {
    const { user } = useAuth();
    const role = user?.role;
    const allAccess = isAllAccess(role);
    const [counts, setCounts] = useState(null);
    const [feePercent, setFeePercent] = useState(null);
    const [showKeys, setShowKeys] = useState(false);
    const { pathname } = useLocation();

    // The page scrolls, so a record opened from half way down a list would
    // open half way down itself. Going back is the list's own to restore.
    const travel = useNavigationType();
    useLayoutEffect(() => {
        if (travel !== "POP") window.scrollTo(0, 0);
        // The path is the trigger; how it was reached only decides.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    // **The theme is applied here and cleared on the way out, and that is the
    // whole of the scoping.** `data-theme` has to sit on `<html>` rather than
    // on a wrapper, because Radix portals every dialog, sheet, popover, the
    // command palette and every toast into `document.body` — a wrapper-scoped
    // theme would leave all of them dark on a light console. Setting it only
    // while this layout is mounted is what keeps the marketing site, the
    // creator app, the brand app and the manager screens exactly as they were.
    //
    // The pre-paint script in `public/index.html` has already done this on a
    // hard load; this is what handles a *soft* navigation into the console,
    // and what carries the account's choice once `/auth/me` has answered.
    // **`SurfaceGuard` applies it; this only caches it.** The guard in
    // `App.js` is the single writer of the attribute now that the whole
    // product is on the light surface — an unmount handler here clearing it
    // would race the guard on the way out of the console and show a navy
    // dashboard for a frame. What this still owns is the local cache, which
    // is what lets the pre-paint script know the answer on the next hard load
    // before any request has been made.
    const accountTheme = user?.console_theme ?? null;
    useEffect(() => {
        rememberTheme(accountTheme);
    }, [accountTheme]);

    // One dashboard call feeds every badge, refreshed after any action so a
    // badge always matches what is actually left in its section.
    const loadCounts = useCallback(async () => {
        try {
            // `/admin/metrics` is the platform's own numbers and stays
            // admin-only, so a team member is not asked for it — the alternative
            // is one 403 taking the whole `Promise.all` down and every badge
            // with it. The fee it carries is only quoted on payment screens,
            // which are an admin's.
            const [{ data }, metrics] = await Promise.all([
                api.get("/admin/dashboard", { params: { limit: 1 } }),
                allAccess ? api.get("/admin/metrics") : Promise.resolve(null),
            ]);
            const awaiting = data.awaiting || {};
            setCounts({
                ...awaiting,
                // **The badge says what the page will show.** It was
                // `collaborations_to_move + payouts_to_record` — "what the
                // action queue holds that the review sections don't" — on the
                // reasoning that a row counted under Creator reviews as well
                // would be counted twice. But the badge sits on the item
                // labelled "Action queue", and a badge on an item means "this
                // many are waiting in here": a console with nine moves and
                // four brands to verify read `9` over a page that then said
                // "13 of 13", which is the one way a badge can be read as
                // broken. The queue is deliberately every decision in one
                // list, so a row appearing under two numbers is the same work
                // reachable two ways, which is what somebody expects.
                //
                // The kinds are exactly what `ActionQueue` fetches, in the
                // same order; `questions_unanswered` is the last and is a
                // reduction rather than a filter, which is why the server
                // computes it through the same function the queue's own rows
                // come from.
                queue_rest:
                    (awaiting.brands_to_verify || 0) +
                    (awaiting.campaigns_to_review || 0) +
                    // The queue does not ask for the two creator queues
                    // unless the console is an admin's — one 403 inside its
                    // `Promise.all` would empty a list that is otherwise
                    // entirely a team member's — so the badge must not count
                    // rows that page will not draw.
                    (allAccess ? awaiting.creators_to_review || 0 : 0) +
                    (allAccess ? awaiting.creator_edits_to_review || 0 : 0) +
                    (awaiting.collaborations_to_move || 0) +
                    (awaiting.payouts_to_record || 0) +
                    (awaiting.questions_unanswered || 0),
            });
            if (metrics) setFeePercent(metrics.data.platform_fee_percent);
        } catch {
            // Badges are a convenience; the sections work without them.
            setCounts({});
        }
    }, [allAccess]);

    useEffect(() => {
        loadCounts();
    }, [loadCounts]);

    // "?" from anywhere in the console. The list views bind it too, through
    // `useTableKeys`; this is the fallback for screens with no table on them,
    // so the overlay is reachable from Overview and from a detail page.
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "?" && !isTyping(e) && !e.metaKey && !e.ctrlKey) {
                e.preventDefault();
                setShowKeys(true);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    // A screen that hangs off another gets the way back to it. Detail pages
    // draw their own crumbs.
    const section = sectionAt(pathname);
    const parent =
        section.parent && pathname.replace(/\/$/, "") === `/admin/${section.to}`
            ? ADMIN_SECTIONS.find((s) => s.key === section.parent)
            : null;

    return (
        // The provider holds the admin's density; it writes nothing on its
        // own. Only `DensityScope`, inside the routes allowed to be compact,
        // puts the attribute on the page.
        <DensityProvider user={user}>
        {/* No `grain-page`: the console is a working surface, not a printed one. */}
        <div data-testid={SHELL_IDS.page} className="min-h-screen bg-background">
            <TopNav counts={counts} role={role} onShowKeys={() => setShowKeys(true)} />

            {/* The console's own screen, boxed off from its chrome.
                Forty endpoints sit behind these routes and any of them
                can return a shape nobody expected; when one does, the
                menu and the badge counts stay up and the admin can
                click somewhere else. `resetOn` is the path, so doing
                that clears the fallback rather than carrying it to the
                next screen. */}
            <main className={`min-w-0 pb-10 pt-5 md:pt-6 ${GUTTER}`}>
                <ErrorBoundary
                    variant="section"
                    name="admin-screen"
                    label="This screen couldn't load"
                    resetOn={pathname}
                >
                {/* The console's half of the route settle: it fades
                    what changed and never the menu under the
                    cursor. */}
                <Settle settleKey={pathname}>
                    {parent && (
                        <Link
                            to={`/admin${parent.to ? `/${parent.to}` : ""}`}
                            data-testid={ADMIN_MENU.backToMore}
                            className={`mb-3 inline-flex min-h-[2.75rem] items-center gap-2 text-body font-medium text-muted-foreground ${CALM} hover:text-foreground md:min-h-0 ${FOCUS}`}
                        >
                            <ArrowLeft className="h-4 w-4" aria-hidden />
                            {parent.label}
                        </Link>
                    )}
                    <Outlet
                        context={{
                            reloadCounts: loadCounts,
                            counts,
                            feePercent,
                            role,
                            allAccess,
                        }}
                    />
                </Settle>
                </ErrorBoundary>
            </main>

            <ShortcutsOverlay open={showKeys} onOpenChange={setShowKeys} />
        </div>
        </DensityProvider>
    );
}
