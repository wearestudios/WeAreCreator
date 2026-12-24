// Every screen in the console, and which door each one is behind.
//
// **The daily work is seven words across the top; everything else is one tap
// away on More.** The console used to list all twenty-three screens in a rail
// down the left, which put disputes, brands and data retention side by side
// as if they were equally likely to be wanted this morning. Now the top menu
// is what somebody opens the console for, `parent` says which of those a
// screen belongs under, and the ones with `parent: "more"` are listed in full
// on the More page. Nothing is hidden: a screen in this list with no door
// fails `test_admin_console.py`.
import {
    Activity,
    Archive,
    BadgeCheck,
    Building2,
    CalendarDays,
    ClipboardList,
    Download,
    Inbox,
    LayoutDashboard,
    LayoutGrid,
    MoonStar,
    Newspaper,
    Scale,
    ScrollText,
    ShieldAlert,
    Sparkles,
    Stethoscope,
    Timer,
    TrendingUp,
    UserCog,
    UserRoundPen,
    UserX,
    Users,
    Wallet,
} from "lucide-react";

import { isAllAccess } from "@/lib/consoleScope";

/**
 * The sections.
 *
 * `to` is relative to /admin, so the menu and the router cannot disagree.
 * `badge` names which count from /admin/dashboard sits on the item: only
 * where a number means "this many are waiting for you". In the top menu only
 * Overview and More carry one: everything waiting is listed on Overview, and
 * a red number on every word is a menu nobody reads.
 * `adminOnly` marks the screens that are the *platform's* rather than a
 * brand's. They are admin-only on the server; the flag is what stops a team
 * member being shown a door that answers 403.
 * `parent` is the top-menu item a screen belongs to, and `group` its heading
 * on More.
 */
export const ADMIN_SECTIONS = [
    { key: "overview", to: "", label: "Overview", Icon: LayoutDashboard, end: true, top: true, badge: "queue_rest" },
    { key: "queue", parent: "overview", to: "queue", label: "Needs you", Icon: Inbox, badge: "queue_rest" },
    { key: "campaigns", to: "campaigns", label: "Campaigns", Icon: Sparkles, top: true },
    {
        key: "campaign-reviews", parent: "campaigns",
        to: "campaign-reviews",
        label: "Campaigns to approve",
        Icon: Sparkles,
        badge: "campaigns_to_review",
    },
    { key: "payments", to: "payments", label: "Payments", Icon: Wallet, top: true },
    { key: "creators", to: "creators", label: "Creators", Icon: Users, top: true, adminOnly: true },
    {
        key: "creator-reviews", parent: "creators",
        to: "creator-reviews",
        label: "Creators to verify",
        Icon: BadgeCheck,
        badge: "creators_to_review",
        adminOnly: true,
    },
    { key: "brands", to: "brands", label: "Brands", Icon: Building2, top: true },
    {
        key: "brand-reviews", parent: "brands",
        to: "brand-reviews",
        label: "Brands to verify",
        Icon: Building2,
        badge: "brands_to_verify",
    },
    { key: "calendar", to: "calendar", label: "Calendar", Icon: CalendarDays, top: true },
    { key: "more", to: "more", label: "More", Icon: LayoutGrid, top: true },

    // Every open row here is a frozen collaboration and usually a payment not
    // going out, so the cost of not looking is measured in days of somebody's
    // income.
    { key: "disputes", parent: "more", group: "sort", to: "disputes", label: "Disputes", Icon: Scale, badge: "disputes_open" },
    // A creator works across every brand, so deciding whether one keeps their
    // account is not scoped work.
    {
        key: "circumvention", parent: "more", group: "sort",
        to: "circumvention",
        label: "Off-platform reports",
        Icon: ShieldAlert,
        badge: "circumvention_open",
        adminOnly: true,
    },
    // Attached to no brand, so there is nothing for a scoped console to be
    // scoped to.
    {
        key: "enquiries", parent: "more", group: "sort",
        to: "enquiries",
        label: "Website enquiries",
        Icon: Inbox,
        badge: "enquiries_unhandled",
        adminOnly: true,
    },
    // A right being exercised against the whole company, not scoped work.
    {
        key: "deletions", parent: "more", group: "sort",
        to: "deletions",
        label: "Delete my account requests",
        Icon: UserX,
        badge: "deletions_waiting",
        adminOnly: true,
    },

    { key: "performance", parent: "more", group: "doing", to: "performance", label: "Campaign activity", Icon: Activity, adminOnly: true },
    { key: "analytics", parent: "more", group: "doing", to: "analytics", label: "Business numbers", Icon: TrendingUp, adminOnly: true },
    { key: "health", parent: "more", group: "doing", to: "health", label: "Health check", Icon: Stethoscope, badge: "health_issues", adminOnly: true },
    { key: "dormant", parent: "more", group: "doing", to: "dormant", label: "Brands and creators gone quiet", Icon: MoonStar },
    { key: "unfinished", parent: "more", group: "doing", to: "unfinished", label: "Unfinished profiles", Icon: UserRoundPen, adminOnly: true },
    { key: "survey", parent: "more", group: "doing", to: "survey", label: "Creator survey", Icon: ClipboardList, adminOnly: true },

    { key: "team", parent: "more", group: "setup", to: "team", label: "Team and managers", Icon: UserCog, adminOnly: true },
    // Read by strangers, which is why a scoped role does not get it.
    { key: "case-studies", parent: "more", group: "setup", to: "case-studies", label: "Case studies on the website", Icon: Newspaper, adminOnly: true },
    // Somebody whose queue is being measured is not the one who can move the
    // line.
    { key: "settings", parent: "more", group: "setup", to: "settings", label: "Rates, limits and deadlines", Icon: Timer, adminOnly: true },
    { key: "audit", parent: "more", group: "setup", to: "audit", label: "Activity log", Icon: ScrollText, adminOnly: true },
    { key: "retention", parent: "more", group: "setup", to: "retention", label: "How long we keep data", Icon: Archive, adminOnly: true },
    { key: "downloads", parent: "more", group: "setup", to: "downloads", label: "Downloads", Icon: Download },
];

/** The sections this role may work in. One function for every form of the
 *  menu, so a phone cannot find a different set from a laptop. */
export const sectionsFor = (role) =>
    isAllAccess(role) ? ADMIN_SECTIONS : ADMIN_SECTIONS.filter((s) => !s.adminOnly);

/** The top menu, in order. */
export const topSectionsFor = (role) => sectionsFor(role).filter((s) => s.top);

export const MORE_GROUPS = [
    ["sort", "Sort out"],
    ["doing", "How we are doing"],
    ["setup", "Set up"],
];

/** `[{ key, label, sections }]` for More, skipping a group this role cannot
 *  see any of. */
export const moreGroupsFor = (role) => {
    const visible = sectionsFor(role).filter((s) => s.parent === "more");
    return MORE_GROUPS.map(([key, label]) => ({
        key,
        label,
        sections: visible.filter((s) => s.group === key),
    })).filter((g) => g.sections.length > 0);
};

/**
 * What is waiting behind More, summed onto it.
 *
 * **A menu may not hide a count.** A dispute sitting under More with nothing
 * on the word would be a badge nobody can see, which is a badge that does
 * nothing.
 */
export const waitingUnder = (section, counts, role) => {
    if (section.key !== "more") return section.badge ? counts?.[section.badge] || 0 : 0;
    return sectionsFor(role)
        .filter((s) => s.parent === "more" && s.badge)
        .reduce((n, s) => n + (counts?.[s.badge] || 0), 0);
};

/** The section a path belongs to, detail pages included. */
export function sectionAt(pathname) {
    const segment = String(pathname || "").replace(/^\/admin\/?/, "").split("/")[0];
    // One application or collaboration is a page about a campaign.
    const key = { collaborations: "campaigns", applications: "campaigns" }[segment] || segment;
    return ADMIN_SECTIONS.find((s) => s.to === key) || ADMIN_SECTIONS[0];
}

/** Which top-menu item is lit for a path. */
export function topKeyAt(pathname) {
    const section = sectionAt(pathname);
    return section.parent || section.key;
}
