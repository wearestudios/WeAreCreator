// The console's top row: the logo, the menu, and the four things reachable
// from anywhere — search, notifications, the account, a new campaign.
//
// **Full width, always.** The console used to carry the shared navbar, which
// centres its contents at 1280px over a console that has no such limit, so
// the logo sat 24px from the edge on a small laptop, 344px in on a large
// screen and 664px in on a wide one. Here the row and the screen under it
// share one gutter, so the logo is above the first column at every width.
import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Keyboard, Menu, Plus, X } from "lucide-react";

import Logo from "@/components/brand/Logo";
import ErrorBoundary from "@/components/ErrorBoundary";
import { NotificationBell } from "@/components/NotificationBell";
import AnimatedNumber from "@/components/motion/AnimatedNumber";
import AdminAccountMenu from "@/components/admin/AdminAccountMenu";
import { CommandPalette } from "@/components/admin/CommandPalette";
import { DensityToggle } from "@/components/admin/console/density";
import { CALM, FOCUS } from "@/components/admin/console/tokens";
import { readSavedFilters } from "@/components/admin/console/useListState";
import {
    moreGroupsFor,
    sectionsFor,
    topKeyAt,
    topSectionsFor,
    waitingUnder,
} from "@/components/admin/console/sections";
import {
    ADMIN_MENU as IDS,
    ADMIN_SHELL as SHELL_IDS,
    ADMIN_SHORTCUTS,
} from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { isAllAccess } from "@/lib/consoleScope";
import { INT } from "@/lib/motion";

/** The page gutter. The header and the screen under it read the same one. */
export const GUTTER = "px-4 md:px-7";

/** A header control: search, notifications, the menu. */
export const ROUND =
    `grid h-11 w-11 flex-none place-items-center rounded-control text-foreground ${CALM} hover:bg-muted ${FOCUS}`;

/**
 * How many are waiting.
 *
 * Red with ink on it, never white: white on this red is 3.8:1, which fails at
 * this size. Over 99 it is a word rather than a number, so it prints.
 */
export function Count({ count, testid }) {
    if (!count) return null;
    return (
        <span
            data-testid={testid}
            className="grid h-5 min-w-[1.25rem] flex-none place-items-center rounded-chip bg-primary px-1.5 text-label tabular-nums text-primary-foreground"
        >
            {count > 99 ? "99+" : <AnimatedNumber value={count} format={INT} />}
        </span>
    );
}

/** Saved filter sets, kept in step with the list view that writes them. */
export function useSavedFilterSets() {
    const [saved, setSaved] = useState(() => readSavedFilters());
    useEffect(() => {
        const sync = () => setSaved(readSavedFilters());
        window.addEventListener("weare:saved-filters", sync);
        window.addEventListener("storage", sync);
        return () => {
            window.removeEventListener("weare:saved-filters", sync);
            window.removeEventListener("storage", sync);
        };
    }, []);
    return saved;
}

function TopLink({ section, counts, role, active }) {
    const { key, to, label } = section;
    return (
        <Link
            to={`/admin${to ? `/${to}` : ""}`}
            data-testid={IDS.item(key)}
            aria-current={active ? "page" : undefined}
            className={`flex h-11 flex-none items-center gap-2 rounded-sm px-3.5 text-body ${CALM} ${FOCUS} ${
                active
                    ? "bg-muted font-semibold text-foreground"
                    : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
        >
            {label}
            <Count count={waitingUnder(section, counts, role)} testid={IDS.badge(key)} />
        </Link>
    );
}

export default function TopNav({ counts, role, onShowKeys }) {
    const { user, logout } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const activeKey = topKeyAt(pathname);

    const [theme, setTheme] = useState(user?.console_theme ?? null);
    useEffect(() => {
        setTheme(user?.console_theme ?? null);
    }, [user?.console_theme]);

    const handleLogout = async () => {
        navigate("/", { replace: true });
        await logout();
    };

    return (
        <header
            data-testid={SHELL_IDS.nav}
            className={`flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border bg-card py-2.5 ${GUTTER}`}
        >
            <Link
                to="/admin"
                data-testid="nav-logo"
                className={`flex min-h-[2.75rem] flex-none items-center rounded-sm ${FOCUS}`}
            >
                <Logo variant="horizontal" height={32} />
            </Link>

            {/* On a laptop too narrow for one row the menu takes a row of its
                own rather than losing its words. */}
            <nav
                aria-label="Admin sections"
                data-testid={IDS.root}
                className="order-last hidden w-full gap-1 overflow-x-auto p-0.5 md:flex xl:order-none xl:w-auto"
            >
                {topSectionsFor(role).map((section) => (
                    <TopLink
                        key={section.key}
                        section={section}
                        counts={counts}
                        role={role}
                        active={section.key === activeKey}
                    />
                ))}
            </nav>

            <div className="ml-auto flex flex-none items-center justify-end gap-1.5">
                {/* Boxed off: a search result with an unexpected shape must
                    not take the console down with it. */}
                <ErrorBoundary
                    variant="section"
                    name="command-palette"
                    label="Search is unavailable"
                >
                    <CommandPalette triggerClassName={ROUND} />
                </ErrorBoundary>
                <NotificationBell className={ROUND} />
                <AdminAccountMenu
                    user={user}
                    theme={theme}
                    onThemeChange={setTheme}
                    onLogout={handleLogout}
                    buttonClassName={`hidden h-11 w-11 flex-none place-items-center rounded-full bg-muted text-label font-semibold text-foreground md:grid ${CALM} hover:bg-chart-quiet ${FOCUS}`}
                >
                    <DensityToggle />
                    <button
                        type="button"
                        onClick={onShowKeys}
                        data-testid={ADMIN_SHORTCUTS.open}
                        className={`flex min-h-[2.75rem] w-full items-center gap-2 text-left text-meta text-muted-foreground ${CALM} hover:text-foreground ${FOCUS}`}
                    >
                        <Keyboard className="h-4 w-4" aria-hidden />
                        Keyboard shortcuts
                    </button>
                </AdminAccountMenu>
                {isAllAccess(role) && (
                    <Link
                        to="/admin/campaigns/new"
                        data-testid={IDS.newCampaign}
                        className={`ml-1.5 hidden h-11 flex-none items-center whitespace-nowrap rounded-control bg-primary px-5 text-body font-semibold text-primary-foreground md:inline-flex ${CALM} hover:bg-primary-hover ${FOCUS}`}
                    >
                        New campaign
                    </Link>
                )}
                <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    data-testid={SHELL_IDS.mobileNavOpen}
                    aria-label="Menu"
                    className={`${ROUND} md:hidden`}
                >
                    <Menu className="h-5 w-5" />
                </button>
            </div>

            <AdminNavSheet
                open={menuOpen}
                onOpenChange={setMenuOpen}
                counts={counts}
                role={role}
                onLogout={handleLogout}
            />
        </header>
    );
}

function SheetLink({ section, counts, role, active, saved, onNavigate }) {
    const navigate = useNavigate();
    return (
        <>
            <Link
                to={`/admin${section.to ? `/${section.to}` : ""}`}
                onClick={onNavigate}
                data-testid={IDS.item(`sheet-${section.key}`)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[2.75rem] items-center justify-between gap-3 rounded-control px-4 text-body ${CALM} ${FOCUS} ${
                    active ? "bg-muted font-semibold text-foreground" : "font-medium text-foreground hover:bg-muted"
                }`}
            >
                {section.label}
                <Count count={waitingUnder(section, counts, role)} />
            </Link>
            {(saved[section.key] || []).map((set) => (
                <button
                    key={set.name}
                    type="button"
                    data-testid={IDS.savedFilter(section.key, set.name)}
                    onClick={() => {
                        navigate(`/admin/${section.to}`, { state: { savedFilter: set.state } });
                        onNavigate();
                    }}
                    className={`flex min-h-[2.75rem] w-full items-center rounded-control pl-8 pr-4 text-left text-meta text-muted-foreground ${CALM} hover:text-foreground ${FOCUS}`}
                >
                    <span className="truncate">{set.name}</span>
                </button>
            ))}
        </>
    );
}

/**
 * The menu on a phone: the same seven, then everything behind More spelled
 * out, because a sheet has the room and a second tap costs more there.
 */
export function AdminNavSheet({ open, onOpenChange, counts, role, onLogout }) {
    const saved = useSavedFilterSets();
    const { pathname } = useLocation();
    const activeKey = topKeyAt(pathname);
    const close = () => onOpenChange(false);
    // A queue that belongs to a top item is reached from that item's page;
    // "Needs you" is the one that has no list of its own to sit on.
    const queue = sectionsFor(role).find((s) => s.key === "queue");
    const shared = { counts, role, saved, onNavigate: close };

    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/50 md:hidden" />
                <Dialog.Content
                    data-testid={SHELL_IDS.mobileNav}
                    aria-describedby={undefined}
                    className="fixed inset-y-0 right-0 z-50 flex w-[88%] max-w-sm flex-col rounded-l-xl bg-card text-foreground md:hidden"
                >
                    <div className="flex items-center justify-between px-5 pb-2 pt-5">
                        <Dialog.Title className="app-title">Menu</Dialog.Title>
                        <Dialog.Close aria-label="Close" className={ROUND}>
                            <X className="h-5 w-5" />
                        </Dialog.Close>
                    </div>
                    <div className="flex-1 overflow-y-auto px-3 py-2">
                        {topSectionsFor(role)
                            .filter((s) => s.key !== "more")
                            .flatMap((s) => (s.key === "overview" && queue ? [s, queue] : [s]))
                            .map((s) => (
                                <SheetLink
                                    key={s.key}
                                    // Overview's count is the queue's, and the
                                    // queue is the next line down.
                                    section={s.key === "overview" ? { ...s, badge: undefined } : s}
                                    active={
                                        s.key === "queue"
                                            ? pathname.startsWith("/admin/queue")
                                            : s.key === activeKey &&
                                              !pathname.startsWith("/admin/queue")
                                    }
                                    {...shared}
                                />
                            ))}
                        {moreGroupsFor(role).map((group) => (
                            <div key={group.key} className="mt-5">
                                <p className="px-4 pb-1 text-label text-muted-foreground">
                                    {group.label}
                                </p>
                                {group.sections.map((s) => (
                                    <SheetLink
                                        key={s.key}
                                        section={s}
                                        active={pathname.startsWith(`/admin/${s.to}`)}
                                        {...shared}
                                    />
                                ))}
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-col gap-2 border-t border-border p-4">
                        {isAllAccess(role) && (
                            <Link
                                to="/admin/campaigns/new"
                                onClick={close}
                                className={`flex h-12 items-center justify-center gap-2 rounded-control bg-primary text-body font-semibold text-primary-foreground ${FOCUS}`}
                            >
                                <Plus className="h-4 w-4" aria-hidden />
                                New campaign
                            </Link>
                        )}
                        <button
                            type="button"
                            data-testid="admin-sheet-logout"
                            onClick={onLogout}
                            className={`h-11 rounded-control text-body font-medium text-muted-foreground ${CALM} hover:text-foreground ${FOCUS}`}
                        >
                            Log out
                        </button>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
