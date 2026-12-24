// Pieces shared by the admin console sections. Extracted so the roster, the
// campaign oversight view and the collaborations board render a state pill or a
// rupee figure the same way rather than three ways.
import React from "react";
import { CalendarDays } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { mediaUrl } from "@/lib/api";
import { IST } from "@/lib/time";

import { feeFigure, formatRupees } from "@/lib/compensation";
export const STATE_ORDER = [
    "applied",
    "verified",
    "accepted",
    "commercial_agreed",
    "slot_booked",
    "attended",
    // The delivery half sits where the venue half does: one or the other is
    // on any given campaign's ladder, never both.
    "address_confirmed",
    "dispatched",
    "received",
    "draft_submitted",
    "draft_approved",
    "content_submitted",
    "content_approved",
    "in_payment",
    "closed",
    "declined",
    "cancelled",
    "withdrawn",
    "expired",
];

export const STATE_META = {
    // Not a collaboration state — there is no collaboration yet. It is what an
    // applicant board calls somebody we asked and who has not answered, and it
    // is here because that row sits in the same list as the real ones.
    invited: { label: "Invited", tone: "bg-state-progress-wash text-state-progress border-state-progress/30" },
    applied: { label: "Applied", tone: "bg-state-pending-wash text-state-pending border-state-pending/30" },
    verified: { label: "Verified", tone: "bg-state-progress-wash text-state-progress border-state-progress/30" },
    accepted: { label: "Accepted", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    commercial_agreed: { label: "Commercial agreed", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    slot_booked: { label: "Slot booked", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    attended: { label: "Attended", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    // The delivery half. Same tones as the venue rungs they stand beside:
    // confirmed is agreed, in transit is in progress, arrived is done.
    address_confirmed: { label: "Address confirmed", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    dispatched: { label: "Dispatched", tone: "bg-state-progress-wash text-state-progress border-state-progress/30" },
    received: { label: "Delivered", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    draft_submitted: { label: "Draft in review", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    draft_approved: { label: "Draft approved", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    content_submitted: { label: "Content submitted", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    content_approved: { label: "Content approved", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    in_payment: { label: "In payment", tone: "bg-primary/15 text-primary-ink border-primary/30" },
    closed: { label: "Closed", tone: "bg-muted text-muted-foreground border-border" },
    declined: { label: "Declined", tone: "bg-muted text-muted-foreground border-border" },
    cancelled: { label: "Cancelled", tone: "bg-state-rejected-wash text-state-rejected border-state-rejected/25" },
    // The creator's own exit, and nobody's. Neither is a rejection, so neither
    // wears the red a decline does — a withdrawal happens before anybody is
    // committed, and an expiry is a decision that never got made.
    withdrawn: { label: "Withdrawn", tone: "bg-muted text-muted-foreground border-border" },
    expired: { label: "No answer", tone: "bg-muted text-muted-foreground border-border" },
};

/**
 * The button that takes a collaboration *into* a state, as a verb. Keyed by
 * the next state the server sends — `next_state` is the campaign's own ladder,
 * so a barter row's next is `closed` and a delivery row's is a delivery rung.
 * The pill label ("Closed") was used as the button for years, which made the
 * barter close read as a state rather than an action; one table for the queue
 * and the detail page, so the two say the same thing.
 */
export const ADVANCE_VERB = {
    verified: "Verify creator",
    accepted: "Accept",
    commercial_agreed: "Agree fee",
    slot_booked: "Book slot",
    attended: "Mark attended",
    address_confirmed: "Confirm address",
    dispatched: "Record dispatch",
    received: "Confirm arrival",
    draft_submitted: "Submit draft",
    draft_approved: "Approve draft",
    content_submitted: "Record content",
    content_approved: "Approve content",
    in_payment: "Start payment",
    // Barter's last step: nothing to pay, so the work is closed out.
    closed: "Close it out",
};

export const CAMPAIGN_STATUS_META = {
    draft: { label: "Draft", tone: "bg-muted text-muted-foreground border-border" },
    pending_review: {
        label: "In review",
        tone: "bg-state-pending-wash text-state-pending border-state-pending/30",
    },
    rejected: { label: "Sent back", tone: "bg-muted text-foreground border-border" },
    upcoming: { label: "Upcoming", tone: "bg-state-progress-wash text-state-progress border-state-progress/30" },
    open: { label: "Open", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    in_progress: { label: "In progress", tone: "bg-primary/15 text-primary-ink border-primary/30" },
    paused: {
        label: "Paused",
        tone: "bg-state-pending-wash text-state-pending border-state-pending/30",
    },
    completed: { label: "Completed", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    closed: { label: "Closed", tone: "bg-muted text-muted-foreground border-border" },
};

export const VERIFICATION_META = {
    verified: { label: "Verified", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    pending: { label: "Pending", tone: "bg-state-pending-wash text-state-pending border-state-pending/30" },
    rejected: { label: "Rejected", tone: "bg-state-rejected-wash text-state-rejected border-state-rejected/25" },
};

// Campaigns you can still invite someone to. Mirrors INVITABLE_CAMPAIGN_STATUSES
// on the server, which is what actually enforces it. Drafts, briefs in review
// and paused ones are out — the creator could not open what they were sent.
export const INVITABLE_STATUSES = ["upcoming", "open", "in_progress"];

// The one rupee formatter lives in `lib/compensation.js`; re-exported so the
// console's imports keep working.
export { feeFigure, formatRupees };

export const formatDate = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: IST,
        });
    } catch {
        return iso;
    }
};

export const formatDateTime = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: IST,
        });
    } catch {
        return iso;
    }
};

// `isStale` and its flat 48 hours lived here, and it was a second definition
// of "too long" — one that disagreed with every real target the moment there
// were nine of them. It called a payment overdue on day three of seven and a
// campaign review fine on day two of one.
//
// **The server decides now**, against SLA targets an admin can edit, and sends
// the verdict on the record as its `ageing` block. `components/AgeBadge.jsx`
// draws it. Do not reintroduce a threshold here: a copy of a policy in the
// browser is a copy that drifts, and this one had already drifted before it
// was noticed.

export const formatCompact = (n) => {
    if (typeof n !== "number") return "—";
    if (n >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
    if (n >= 100000) return `${(n / 100000).toFixed(1)}L`;
    if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
    return String(n);
};

export const Pill = ({ meta, value, testid }) => {
    const m = meta[value] || {
        label: value || "—",
        tone: "bg-muted text-muted-foreground border-border",
    };
    return (
        <span
            data-testid={testid}
            className={
                "inline-flex items-center rounded-full border px-2.5 py-1 text-label " +
                m.tone
            }
        >
            {m.label}
        </span>
    );
};

export const StatePill = ({ state }) => (
    <Pill meta={STATE_META} value={state} testid={`admin-state-pill-${state}`} />
);

/**
 * A creator's photo, falling back to their initial. The fallback is a real
 * element rather than a broken image, and carries its own testid so a test can
 * tell "no photo uploaded" from "photo failed to load".
 */
export const CreatorAvatar = ({ creator, size = "h-12 w-12", testids = {} }) => {
    const [broken, setBroken] = React.useState(false);
    const src = creator?.profile_image_url ? mediaUrl(creator.profile_image_url) : null;
    const monogram = (creator?.name || creator?.instagram_handle || "?")
        .trim()
        .charAt(0)
        .toUpperCase();

    if (src && !broken) {
        return (
            <img
                src={src}
                alt=""
                loading="lazy"
                data-testid={testids.photo}
                onError={() => setBroken(true)}
                className={`${size} aspect-square flex-none rounded-full object-cover`}
            />
        );
    }
    return (
        <span
            aria-hidden="true"
            data-testid={testids.monogram}
            className={`${size} grid flex-none place-items-center rounded-full bg-muted font-semibold text-body-lg text-foreground`}
        >
            {monogram}
        </span>
    );
};

/**
 * The top of a screen: its name on the left, what narrows it on the right.
 *
 * One line. The kicker and the paragraph every screen used to open with said
 * what the title and the content already say, so neither is a prop here.
 */
export const PageHead = ({ title, children, testid }) => (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-4">
        <h1 data-testid={testid} className="app-title">
            {title}
        </h1>
        {children && <div className="grid w-full grid-cols-2 gap-2 empty:hidden [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">{children}</div>}
    </div>
);

/** A row of tabs drawn as pills; the one that is on is black. */
export const PillTabs = ({ tabs, value, onChange, testid, label }) => (
    <div role="tablist" aria-label={label} className="col-span-full flex max-w-full gap-2 overflow-x-auto">
        {tabs.map((t) => (
            <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={value === t.key}
                data-testid={testid?.(t.key)}
                onClick={() => onChange(t.key)}
                className={
                    "h-11 flex-none rounded-pill border px-[1.125rem] text-body font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
                    (value === t.key
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-foreground hover:bg-muted")
                }
            >
                {t.label}
                {t.count != null && <span className="ml-1.5 tabular-nums">{t.count}</span>}
            </button>
        ))}
    </div>
);

// Raw <select> is out per the design brief, so every filter is the shadcn one.
// "All" is a sentinel rather than an empty value because Radix reserves "".
export const ALL = "__all__";

// `dense` is the console's list toolbars: one 32px row of controls beside the
// search box, matching the table's own rhythm. The taller default stays for
// the detail pages and the manager screens, where a filter is a form field
// somebody taps on a phone rather than one of six controls in a bar.
export const FilterSelect = ({ label, value, onChange, options, testid, dense = false, className = "" }) => (
    <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
        <SelectTrigger
            data-testid={testid}
            aria-label={label}
            className={
                "w-full gap-2 rounded-pill border-border bg-card font-medium focus:ring-ring sm:w-auto sm:max-w-[15rem] " +
                (dense ? "h-11 px-4 text-meta md:h-10 " : "h-11 px-[1.125rem] text-body md:text-body ") +
                className
            }
        >
            <SelectValue placeholder={label} />
        </SelectTrigger>
        {/* No grain: this menu opens over the console, which is a working
            surface rather than a printed one. */}
        <SelectContent className="max-h-72 rounded-md border-border bg-card">
            <SelectItem value={ALL} className="text-meta">
                {label}
            </SelectItem>
            {options.map((o) => (
                <SelectItem key={o.value} value={o.value} className="text-meta first-letter:uppercase">
                    {o.label}
                </SelectItem>
            ))}
        </SelectContent>
    </Select>
);

/** What order a list of cards is in. The first entry of `sorts` is the default. */
export const SortSelect = ({ sorts, value, onChange, testid }) => {
    const [first, ...rest] = sorts;
    const pick = (key) => {
        const s = sorts.find((x) => x.key === key) || first;
        onChange({ key: s.key, dir: s.dir || "asc" });
    };
    return (
        <FilterSelect
            dense
            label={`By ${first.header.toLowerCase()}`}
            value={!value?.key || value.key === first.key ? "" : value.key}
            onChange={pick}
            options={rest.map((o) => ({
                value: o.key,
                label: `By ${o.header === "ID" ? "ID" : o.header.toLowerCase()}`,
            }))}
            testid={testid}
        />
    );
};

/** Skeletons. One shape per section, so a loading console reads like the loaded one. */
export const TileSkeleton = () => (
    <div className="rounded-md border border-border bg-card p-6">
        <div className="flex items-start gap-4">
            <Skeleton className="h-12 w-12 flex-none rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
            </div>
        </div>
        <div className="mt-6 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-1/4" />
        </div>
    </div>
);

export const RowSkeleton = () => (
    <div className="flex items-center gap-6 px-6 py-6">
        <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
        </div>
        <Skeleton className="h-6 w-24 flex-none rounded-full" />
    </div>
);

export const ListSkeleton = ({ rows = 4, testid }) => (
    <div data-testid={testid} className="divide-y divide-divider">
        {Array.from({ length: rows }).map((_, i) => (
            <RowSkeleton key={i} />
        ))}
    </div>
);

// Dates go through the shadcn calendar — the design brief rules out raw date
// inputs. Value is a Date or null.
export const DateFilter = ({ value, onChange, label, testid, dense = false }) => {
    const [open, setOpen] = React.useState(false);
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid={testid}
                    className={
                        (dense
                            ? "inline-flex h-8 items-center gap-2 rounded border border-border bg-transparent px-2 text-meta transition-colors duration-150 hover:border-tint/25 "
                            : "inline-flex h-11 items-center gap-2 rounded-pill border border-border bg-card px-4 text-body font-medium transition-colors duration-150 hover:bg-muted ") +
                        (value ? "text-foreground" : "text-muted-foreground")
                    }
                >
                    <CalendarDays className={dense ? "h-3.5 w-3.5" : "h-4 w-4"} />
                    {value ? formatDate(value.toISOString()) : label}
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto rounded-md border-border bg-card p-0">
                <Calendar
                    mode="single"
                    selected={value || undefined}
                    onSelect={(d) => {
                        onChange(d || null);
                        setOpen(false);
                    }}
                />
                {value && (
                    <button
                        type="button"
                        onClick={() => {
                            onChange(null);
                            setOpen(false);
                        }}
                        className="w-full border-t border-border px-3 py-2 text-label text-muted-foreground transition-colors duration-150 hover:text-primary-ink"
                    >
                        Clear
                    </button>
                )}
            </PopoverContent>
        </Popover>
    );
};

// Through the end of the chosen day, not its first second.
export const endOfDay = (d) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);

export const EmptyState = ({ Icon, children, testid }) => (
    <div
        data-testid={testid}
        className="flex items-center gap-4 rounded-md border border-border bg-card px-6 py-10 text-meta text-muted-foreground"
    >
        {Icon && <Icon className="h-5 w-5 flex-none text-primary-ink" />}
        <p>{children}</p>
    </div>
);

export const TableSkeleton = ({ rows = 8, cols = 4, testid }) => (
    <div data-testid={testid} className="divide-y divide-divider">
        {Array.from({ length: rows }).map((_, r) => (
            <div key={r} className="flex items-center gap-4 px-5 py-3">
                {Array.from({ length: cols }).map((__, c) => (
                    <Skeleton
                        key={c}
                        className={"h-3 " + (c === cols - 1 ? "flex-1" : "w-24 flex-none")}
                    />
                ))}
            </div>
        ))}
    </div>
);

export const GridSkeleton = ({ tiles = 6, testid }) => (
    <div
        data-testid={testid}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
        {Array.from({ length: tiles }).map((_, i) => (
            <TileSkeleton key={i} />
        ))}
    </div>
);
