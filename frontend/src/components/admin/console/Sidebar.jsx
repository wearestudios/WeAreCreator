// The console's persistent left sidebar.
//
// It replaced a horizontal tab strip of nine items, which had two problems a
// working tool cannot carry. The strip scrolled sideways on anything under a
// laptop, so half the sections were off-screen and the badge counts with them
// — you could not see that six brands were waiting without scrolling the
// navigation. And nine tabs across the top spent the widest dimension of the
// screen on chrome, when the thing that actually needs width is a table.
//
// A sidebar is always visible, always the same order, and collapses to icons
// when the canvas needs the room. **Collapse persists**, because it is a
// preference about how somebody works rather than a per-visit choice.
//
// Saved filter sets appear under their section, indented. They are the one
// piece of console state that outlives the session — naming one is a
// deliberate act, so it should still be there next week.
import React, { useCallback, useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import {
    Activity,
    TrendingUp,
    BadgeCheck,
    Building2,
    ChevronDown,
    ChevronsLeft,
    ClipboardList,
    ChevronsRight,
    Inbox,
    LayoutDashboard,
    MoonStar,
    Newspaper,
    Archive,
    Scale,
    ShieldAlert,
    ScrollText,
    Sparkles,
    Stethoscope,
    Timer,
    UserCog,
    UserRoundPen,
    UserX,
    Users,
    X,
} from "lucide-react";

import { CALM, DENSITY, FOCUS, TEXT } from "@/components/admin/console/tokens";
import { readSavedFilters } from "@/components/admin/console/useListState";
import { ADMIN_SHELL as SHELL_IDS, ADMIN_SIDEBAR as IDS } from "@/constants/testIds";
import AnimatedNumber from "@/components/motion/AnimatedNumber";
import { INT } from "@/lib/motion";
import { isAllAccess } from "@/lib/consoleScope";

const COLLAPSE_KEY = "weare.admin.sidebar";
const GROUPS_KEY = "weare.admin.groups";

/**
 * The sections, in working order: what needs doing, then the records, then the
 * instruments.
 *
 * `badge` names which count from /admin/dashboard sits on the item — only the
 * sections where a number means "this many are waiting for you". A badge on
 * Creators would just be how many creators exist, which is not news.
 *
 * `to` is relative to /admin, so the sidebar and the router cannot disagree.
 *
 * `adminOnly` marks the sections that are the *platform's* rather than a
 * brand's — the global creator directory and its review queue, the
 * platform-wide instruments, and the settings that hand out scope. They are
 * admin-only on the server; this flag is what stops a team member being shown
 * a door that answers 403. Everything unmarked is scoped to the caller's
 * brands and reads correctly for both roles.
 */
export const ADMIN_SECTIONS = [
    { key: "overview", to: "", label: "Overview", Icon: LayoutDashboard, end: true },
    { key: "queue", group: "doing", to: "queue", label: "Action queue", Icon: Inbox, badge: "queue_rest" },
    {
        key: "creator-reviews", group: "doing",
        to: "creator-reviews",
        label: "Creator reviews",
        Icon: BadgeCheck,
        badge: "creators_to_review",
        adminOnly: true,
    },
    {
        key: "campaign-reviews", group: "doing",
        to: "campaign-reviews",
        label: "Campaign reviews",
        Icon: Sparkles,
        badge: "campaigns_to_review",
    },
    {
        key: "brand-reviews", group: "doing",
        to: "brand-reviews",
        label: "Brand reviews",
        Icon: Building2,
        badge: "brands_to_verify",
    },
    // **Its own section rather than a filter on the collaborations list.**
    // Every open row here is a frozen collaboration and usually a payment not
    // going out — the one queue where the cost of not looking is measured in
    // days of somebody's income.
    {
        key: "disputes", group: "doing",
        to: "disputes",
        label: "Disputes",
        Icon: Scale,
        badge: "disputes_open",
    },
    // **Admin-only, like the creator queues beside it.** A creator works
    // across every brand, so deciding whether one keeps their account is not
    // scoped work — the same line `ADMIN_ONLY_EXPORTS` draws.
    {
        key: "circumvention", group: "doing",
        to: "circumvention",
        label: "Off-platform",
        Icon: ShieldAlert,
        badge: "circumvention_open",
        adminOnly: true,
    },
    // **Admin-only for the reason the survey is.** An enquiry is attached to
    // no brand, so there is nothing for a scoped console to be scoped to —
    // narrowing it returns an empty list rather than a smaller one.
    {
        key: "enquiries", group: "doing",
        to: "enquiries",
        label: "Enquiries",
        Icon: Inbox,
        badge: "enquiries_unhandled",
        adminOnly: true,
    },
    { key: "creators", group: "records", to: "creators", label: "Creators", Icon: Users, adminOnly: true },
    { key: "campaigns", group: "records", to: "campaigns", label: "Campaigns", Icon: Sparkles },
    { key: "brands", group: "records", to: "brands", label: "Brands", Icon: Building2 },
    // **Admin-only: `/admin/intelligence` is.** It was unmarked, so a team
    // member was offered a section whose only read answered 403 and drew an
    // empty page. The flag is now checked against the server's own guard.
    {
        key: "performance", group: "instruments",
        to: "performance",
        label: "Performance",
        Icon: Activity,
        adminOnly: true,
    },
    // The four ratios the business is judged on, as opposed to Performance,
    // which is what the *content* did. Admin-only like every other
    // platform-wide instrument: a repeat rate across every brand is a fact
    // about the business, not about the brands a scoped team member works on.
    {
        key: "analytics", group: "instruments",
        to: "analytics",
        label: "Analytics",
        Icon: TrendingUp,
        adminOnly: true,
    },
    {
        key: "health", group: "instruments",
        to: "health",
        label: "Health",
        Icon: Stethoscope,
        badge: "health_issues",
        adminOnly: true,
    },
    { key: "audit", group: "platform", to: "audit", label: "Audit", Icon: ScrollText, adminOnly: true },
    { key: "team", group: "platform", to: "team", label: "Team", Icon: UserCog, adminOnly: true },
    // A right being exercised against the whole company, not scoped work.
    {
        key: "deletions", group: "platform",
        to: "deletions",
        label: "Deletions",
        Icon: UserX,
        badge: "deletions_waiting",
        adminOnly: true,
    },
    // **Finished work, turned into what sells the next campaign.** Not a
    // queue and not a record: nothing arrives here to be worked, and nothing
    // here is the system of record for anything. It is the one section whose
    // output is read by strangers, which is also why it is admin-only —
    // `weare_team` is scoped to brands, and what the platform says about
    // itself in public is not a brand-scoped decision.
    {
        key: "case-studies", group: "records",
        to: "case-studies",
        label: "Case studies",
        Icon: Newspaper,
        adminOnly: true,
    },
    // Re-engagement, which is nobody's queue — it is the work that only gets
    // done if somebody can see who to do it for.
    { key: "dormant", group: "instruments", to: "dormant", label: "Gone quiet", Icon: MoonStar },
    // Signed up and stalled — the other half of re-engagement, and the one
    // with a reminder to send. Drawn from the global roster, so admin-only.
    {
        key: "unfinished", group: "instruments",
        to: "unfinished",
        label: "Unfinished profiles",
        Icon: UserRoundPen,
        adminOnly: true,
    },
    // The anonymous research survey. Nobody in it is attached to a brand, so
    // there is nothing for a scoped console to be scoped to.
    {
        key: "survey", group: "instruments",
        to: "survey",
        label: "Creator survey",
        Icon: ClipboardList,
        adminOnly: true,
    },
    // What we keep and for how long, served rather than only documented so
    // the privacy page and the code cannot say different things.
    {
        key: "retention", group: "platform",
        to: "retention",
        label: "Retention",
        Icon: Archive,
        adminOnly: true,
    },
    // **The standard every other section is measured against**, so somebody
    // whose queue is being measured is not the one who can move the line —
    // and, since it grew the payment terms, somebody whose brand owes us
    // money is not the one who can move that either.
    {
        key: "settings", group: "platform",
        to: "settings",
        label: "Settings",
        Icon: Timer,
        adminOnly: true,
    },
];

/**
 * The sections this role may work in.
 *
 * One function, used by the rail and by the sheet, so a phone cannot find a
 * different set of sections from a laptop — the rule that shape already held,
 * now holding across roles as well.
 */
export const sectionsFor = (role) =>
    isAllAccess(role) ? ADMIN_SECTIONS : ADMIN_SECTIONS.filter((s) => !s.adminOnly);

/**
 * The headings, in the order the list above is already written in.
 *
 * The docstring on `ADMIN_SECTIONS` has described this split since the file
 * was written — "what needs doing, then the records, then the instruments" —
 * and nothing rendered it, so what an admin actually read was twenty-three
 * links in one column with Disputes, Brands and Retention adjacent and
 * indistinguishable. The order does not change; only the headings are new.
 *
 * Overview carries no group on purpose: it is the console's home rather than
 * a member of any of these, and a heading above a single link is furniture.
 *
 * **The third field is whether the group starts folded**, and it is the whole
 * answer to "twenty-three links are too many". Grouping them made the list
 * readable and did not make it shorter: at 1366x768 — the commonest laptop —
 * seven sections sat below the fold, Deletions and Audit among them, and the
 * only way to learn that was to scroll a navigation nobody expects to scroll.
 * Needs doing and Records are open because one is the day's work and the other
 * is where every lookup starts; Instruments and Platform are things somebody
 * goes to on purpose, weekly at most, so they are one line each until asked
 * for. Folded is a default, not a rule — the choice is the admin's and it
 * persists.
 */
export const SECTION_GROUPS = [
    ["doing", "Needs doing", false],
    ["records", "Records", false],
    ["instruments", "Instruments", true],
    ["platform", "Platform", true],
];

/**
 * `[{ key, label, sections }]`, skipping any group a role cannot see.
 *
 * A `weare_team` member loses every `adminOnly` section, which empties
 * Platform entirely — so the groups are built from what survives the filter
 * rather than from the list above, or that role would read a heading with
 * nothing under it.
 */
export const groupedSectionsFor = (role) => {
    const visible = sectionsFor(role);
    return SECTION_GROUPS.map(([key, label, folded]) => ({
        key,
        label,
        folded: Boolean(folded),
        sections: visible.filter((s) => s.group === key),
    })).filter((g) => g.sections.length > 0);
};

export const ungroupedSectionsFor = (role) =>
    sectionsFor(role).filter((s) => !s.group);

/**
 * The links, grouped, for both forms of the sidebar.
 *
 * One renderer rather than two, for the reason the file already gives about
 * `SectionLink`: the rail and the sheet must not be able to show a different
 * set of sections, and two copies of a `.map` is how that starts.
 *
 * **Collapsed, a heading becomes a rule.** The rail is 56px, which is not
 * enough to read "Instruments" — the same argument the badge makes about a
 * two-digit count — so the grouping survives as a hairline and the headings
 * come back the moment there is room for them.
 */
function SectionList({ role, counts, saved, collapsed, onNavigate }) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(readOpenGroups);

    const toggle = useCallback((key) => {
        setOpen((prev) => {
            const next = { ...prev, [key]: !isOpen(prev, key) };
            try {
                window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
            } catch {
                /* Preference only. */
            }
            return next;
        });
    }, []);

    return (
        <>
            {ungroupedSectionsFor(role).map((section) => (
                <SectionLink
                    key={section.key}
                    section={section}
                    counts={counts}
                    saved={saved}
                    collapsed={collapsed}
                    labelClass="truncate"
                    onNavigate={onNavigate}
                />
            ))}
            {groupedSectionsFor(role).map((group) => {
                // **A fold never closes over the page you are on.** A deep
                // link into Retention, or the back button, would otherwise
                // land somebody on a screen whose own entry is not in the
                // navigation — the section would read as having been removed.
                const here = group.sections.some((x) => isHere(pathname, x));
                // The rail is 56px of unlabelled icons with a hairline where
                // a heading would be. There is nothing there to disclose
                // behind, and a feature hidden behind an unlabelled rule is
                // worse than a longer rail, so collapsed shows everything.
                const shown = collapsed || here || !group.folded || isOpen(open, group.key);
                const waiting = group.folded
                    ? group.sections.reduce(
                          (n, x) => n + (x.badge ? counts?.[x.badge] ?? 0 : 0),
                          0,
                      )
                    : 0;
                return (
                    <div key={group.key} className="mt-3 first:mt-2">
                        {collapsed ? (
                            <div className="mx-3 mb-2 border-t border-border" aria-hidden />
                        ) : group.folded ? (
                            <button
                                type="button"
                                onClick={() => toggle(group.key)}
                                aria-expanded={shown}
                                data-testid={IDS.group(group.key)}
                                className={`mx-1 mb-1 flex h-7 w-full items-center gap-1.5 rounded ${DENSITY.row} ${TEXT.meta} text-label text-muted-foreground ${CALM} ${FOCUS} hover:bg-tint/5 hover:text-foreground`}
                            >
                                <span className="truncate">{group.label}</span>
                                <ChevronDown
                                    aria-hidden
                                    className={`h-3.5 w-3.5 shrink-0 ${CALM} ${shown ? "" : "-rotate-90"}`}
                                />
                                {/* **A fold may not hide a count.** Health
                                    and Deletions both carry one, and a badge
                                    nobody can see is a badge that does
                                    nothing — the argument the sidebar's own
                                    count already makes. Folded, the heading
                                    carries what is waiting underneath it;
                                    open, each row says it for itself. */}
                                {!shown && waiting > 0 && (
                                    <Badge count={waiting} />
                                )}
                            </button>
                        ) : (
                            <div
                                className={`mb-1 px-3 ${TEXT.meta} text-label text-muted-foreground`}
                            >
                                {group.label}
                            </div>
                        )}
                        {shown &&
                            group.sections.map((section) => (
                                <SectionLink
                                    key={section.key}
                                    section={section}
                                    counts={counts}
                                    saved={saved}
                                    collapsed={collapsed}
                                    labelClass="truncate"
                                    onNavigate={onNavigate}
                                />
                            ))}
                    </div>
                );
            })}
        </>
    );
}

/**
 * Which folded groups the admin has opened, as `{ [key]: boolean }`.
 *
 * Stored like the rail's own collapse, and for the same reason: which parts
 * of the navigation somebody keeps open is a preference rather than a
 * per-visit choice. An absent key means the group's own default stands, so a
 * group added later arrives folded or open as it was written rather than as
 * whatever an old stored object happens to say about it.
 */
function readOpenGroups() {
    try {
        const raw = JSON.parse(window.localStorage.getItem(GROUPS_KEY) || "{}");
        return raw && typeof raw === "object" ? raw : {};
    } catch {
        return {};
    }
}

const isOpen = (state, key) => state[key] === true;

/** Is this section the one being read? `to` is relative to `/admin`. */
const isHere = (pathname, section) =>
    Boolean(section.to) &&
    (pathname === `/admin/${section.to}` || pathname.startsWith(`/admin/${section.to}/`));

/**
 * How many are waiting.
 *
 * **A dot is what a number becomes when there is no room to read it** — a
 * two-digit count in a 56px rail is a smudge, but "something is waiting here"
 * is the only thing on that rail that would make anybody open it. Anywhere
 * with room says the number.
 *
 * @param {"rail"|"full"} form  `rail` is the collapsed sidebar: a dot.
 */
function Badge({ count, active, form = "full" }) {
    if (!count) return null;
    if (form === "rail") {
        return (
            <span
                aria-label={`${count} waiting`}
                className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
            />
        );
    }
    return (
        <span
            className={`ml-auto grid h-5 min-w-[1.25rem] shrink-0 place-items-center rounded px-1 ${TEXT.meta} tabular-nums ${
                active ? "bg-primary text-primary-foreground" : "bg-tint/10 text-foreground"
            }`}
        >
            {/* **It travels rather than snapping**, which is the only thing
                on the sidebar that tells an admin something arrived while
                they were reading a different section. A count replacing
                itself is a change nobody sees, because nothing moved. Over
                99 it is not a number any more — "99+" is a word, and tweening
                to a word is nonsense — so that case prints. */}
            {count > 99 ? "99+" : <AnimatedNumber value={count} format={INT} />}
        </span>
    );
}

/**
 * One section, as it appears in both forms.
 *
 * The rail and the sheet are the same list with the same badges and the same
 * saved sets — written once, because a phone finding a different set of
 * sections from a laptop is the bug this shape exists to prevent.
 */
function SectionLink({ section, counts, saved, collapsed, onNavigate, labelClass }) {
    const navigate = useNavigate();
    const { key, to, label, Icon, badge, end } = section;
    const count = badge ? counts?.[badge] ?? 0 : 0;
    const sets = saved[key] || [];
    return (
        <div>
            <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                data-testid={IDS.item(key)}
                title={label}
                // **The active item is a raised tile with a marker, not a
                // wash.** It was `bg-primary/10` on a 4px corner — a 10%
                // tint of the inverse primary on a navy ground, which is a
                // hairline's worth of difference and reads as a hover that
                // stuck. The three dashboards WeAre sent all resolve it the
                // same way, and it is the way this codebase already has the
                // tokens for: the item takes the raised ground, the rounder
                // corner, and a 2px accent edge. The ground is `bg-muted`
                // and **not** `bg-card` — measured in the browser, `--card`
                // inside `[data-surface="inverse"]` is the rail's own
                // #091426, so a `bg-card` tile was no tile at all and the
                // jest assertion for it would have passed on nothing. The accent is the brand red, which
                // is allowed here precisely because a nav marker is not a
                // status — the ban is on a *state* wearing it.
                className={({ isActive }) =>
                    `relative mx-1 flex h-9 items-center gap-2.5 rounded-md ${DENSITY.row} ${TEXT.body} ${CALM} ${FOCUS} ` +
                    (isActive
                        ? "bg-muted font-semibold text-foreground"
                        : "text-muted-foreground hover:bg-tint/5 hover:text-foreground")
                }
            >
                {({ isActive }) => (
                    <>
                        {isActive && (
                            // Inside the tile rather than a left border, so a
                            // 2px edge cannot change the row's own width and
                            // shift every label by two pixels on navigation.
                            <span
                                aria-hidden="true"
                                data-testid={IDS.activeMarker}
                                className="absolute inset-y-1.5 left-0 w-[2px] rounded-pill bg-accent"
                            />
                        )}
                        {/* The icon is deliberately not tinted. The edge,
                            the raised ground and the weight are three signals
                            already, and the brand red at 16px is what
                            `test_brand.py` refuses — correctly, because a
                            glyph that small is read like small text. */}
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className={labelClass}>{label}</span>}
                        {count > 0 && (
                            <span data-testid={IDS.badge(key)} className="ml-auto flex items-center">
                                <Badge
                                    count={count}
                                    active={isActive}
                                    form={collapsed ? "rail" : "full"}
                                />
                            </span>
                        )}
                    </>
                )}
            </NavLink>

            {/* Saved filter sets, under the section they filter. */}
            {!collapsed &&
                sets.map((set) => (
                    <button
                        key={set.name}
                        type="button"
                        data-testid={IDS.savedFilter(key, set.name)}
                        onClick={() => {
                            navigate(`/admin/${to}`, { state: { savedFilter: set.state } });
                            onNavigate?.();
                        }}
                        className={`mx-1 h-8 w-[calc(100%-0.5rem)] items-center gap-2 rounded pl-9 pr-2 text-left ${labelClass ? "flex" : "hidden"} ${TEXT.meta} ${CALM} text-muted-foreground hover:bg-tint/5 hover:text-foreground ${FOCUS}`}
                    >
                        <span className="truncate">{set.name}</span>
                    </button>
                ))}
        </div>
    );
}

/**
 * The sections on a phone: a sheet, opened from the console's own header.
 *
 * **Not the icon rail.** 56px of a 390px screen is 14% of the width spent on
 * nine unlabelled glyphs, and a touch screen has no hover to explain them —
 * the `title` that carries the rail on a laptop is invisible on a phone. A
 * sheet costs nothing until it is opened, says the words, and gives the list
 * underneath the whole width.
 */
export function AdminNavSheet({ open, onOpenChange, counts, role }) {
    const [saved, setSaved] = useState(() => readSavedFilters());

    useEffect(() => {
        const sync = () => setSaved(readSavedFilters());
        window.addEventListener("weare:saved-filters", sync);
        return () => window.removeEventListener("weare:saved-filters", sync);
    }, []);

    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/50 md:hidden" />
                <Dialog.Content
                    data-testid={SHELL_IDS.mobileNav}
                    aria-describedby={undefined}
                    // Inverse chrome, like the rail it stands in for.
                    data-surface="inverse"
                    className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-card text-foreground md:hidden"
                >
                    <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                        <Dialog.Title className={`text-label text-muted-foreground`}>
                            Sections
                        </Dialog.Title>
                        <Dialog.Close
                            aria-label="Close"
                            className={`grid h-8 w-8 place-items-center rounded ${CALM} text-muted-foreground hover:bg-tint/5 hover:text-foreground ${FOCUS}`}
                        >
                            <X className="h-4 w-4" />
                        </Dialog.Close>
                    </div>
                    <div className="flex-1 overflow-y-auto py-2">
                        <SectionList
                            role={role}
                            counts={counts}
                            saved={saved}
                            collapsed={false}
                            onNavigate={() => onOpenChange(false)}
                        />
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

export function AdminSidebar({ counts, role }) {
    const [collapsed, setCollapsed] = useState(() => {
        try {
            return window.localStorage.getItem(COLLAPSE_KEY) === "1";
        } catch {
            return false;
        }
    });
    const [saved, setSaved] = useState(() => readSavedFilters());

    // The list view writes saved sets and fires this; without it the sidebar
    // would only pick a new one up on a full reload, which is exactly when
    // somebody has just named it and is looking for it.
    useEffect(() => {
        const sync = () => setSaved(readSavedFilters());
        window.addEventListener("weare:saved-filters", sync);
        window.addEventListener("storage", sync);
        return () => {
            window.removeEventListener("weare:saved-filters", sync);
            window.removeEventListener("storage", sync);
        };
    }, []);

    const toggle = useCallback(() => {
        setCollapsed((c) => {
            try {
                window.localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
            } catch {
                /* Preference only. */
            }
            return !c;
        });
    }, []);

    return (
        <nav
            data-testid={IDS.root}
            data-collapsed={collapsed ? "true" : "false"}
            aria-label="Admin sections"
            // **Inverse chrome: navy inverts rather than retiring.** The
            // attribute redefines the semantic tokens for everything inside,
            // so the links below still say `bg-card text-muted-foreground`
            // and get navy and light ink. Opaque, not `bg-card/40`: a
            // translucent navy over the light ground is a grey nobody chose.
            data-surface="inverse"
            // **`hidden md:flex`.** Below that the sections are a sheet, not a
            // rail: see `AdminNavSheet`. A 56px column of unlabelled icons is
            // navigation you have to already know.
            className={`sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col border-r border-border bg-card text-foreground md:flex ${CALM} ${
                collapsed ? "w-14" : "w-56"
            }`}
        >
            <div className="flex-1 overflow-y-auto py-2">
                <SectionList
                    role={role}
                    counts={counts}
                    saved={saved}
                    collapsed={collapsed}
                />
            </div>

            <button
                type="button"
                onClick={toggle}
                data-testid={IDS.collapse}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                className={`m-1 flex h-9 items-center gap-2.5 rounded ${DENSITY.row} ${TEXT.meta} ${CALM} text-muted-foreground hover:bg-tint/5 hover:text-foreground ${FOCUS}`}
            >
                {collapsed ? (
                    <ChevronsRight className="h-4 w-4" />
                ) : (
                    <>
                        <ChevronsLeft className="h-4 w-4" />
                        <span className="hidden md:inline">Collapse</span>
                    </>
                )}
            </button>
        </nav>
    );
}

export default AdminSidebar;
