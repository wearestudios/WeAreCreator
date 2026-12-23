// Shared pieces for the creator's home.
//
// Two assumptions run through all of it. The first is a phone: most creators
// open this standing somewhere, often on the way to a venue, so the venue,
// the manager's number and the time are never behind a hover or a tab. The
// second is that motion here is functional — it shows where a number came
// from and where a stage sits — so every piece of it checks
// prefers-reduced-motion and simply arrives at the end state instead.
import React, { useEffect, useRef, useState } from "react";
// `motion` went with `Reveal` — the settle is CSS now. `useReducedMotion`
// stays for `CountUp`, which is a JS tween and has to ask.
import { useReducedMotion } from "framer-motion";
import { IndianRupee } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import Settle from "@/components/motion/Settle";
import { IST } from "@/lib/time";

import { formatRupees } from "@/lib/compensation";
// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

// The one rupee formatter lives in `lib/compensation.js`; re-exported so the
// creator surfaces' imports keep working.
export { formatRupees };

export const formatCompact = (n) => {
    if (typeof n !== "number") return "—";
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
    return n.toString();
};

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

export const formatDay = (iso) => {
    if (!iso) return null;
    try {
        return new Date(iso).toLocaleDateString("en-IN", {
            weekday: "short",
            day: "2-digit",
            month: "short",
            timeZone: IST,
        });
    } catch {
        return null;
    }
};

export const formatTime = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: IST,
        });
    } catch {
        return "—";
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

// Re-exported, not re-declared. There were five of these maps across the
// frontend and two of them — this one and the brief page's — held four of the
// eight categories, so a fashion, travel, wellness or real-estate brief
// printed its raw database value (`real_estate`) on the two screens a creator
// actually reads. `lib/categories.js` is the one list, and its own header says
// why: "fnb" is a database value and the mapping to what a person reads is not
// something a formatter should be guessing at.
export { categoryLabel } from "@/lib/categories";

// ---------------------------------------------------------------------------
// The lifecycle, as a creator reads it
// ---------------------------------------------------------------------------
//
// **It is not read here any more.** This file used to hold a six-stage list —
// `LIFECYCLE`, `lifecycleFor`, `stageIndexFor` — because the backend's twelve
// states were unreadable and the creator needed fewer. That was right about
// the problem and wrong about where to fix it: the brand and the admin needed
// the same thing, and ended up with a third and a fourth answer, so "where has
// this got to" had a different picture depending on who was asked.
//
// `_process_flow` on the server is the one answer now — eight stages, decided
// once, shipped with every application payload — and
// `components/application/ProcessFlow.jsx` draws it. `STATE_META` below stays:
// a pill naming one state is a different job from a bar naming the journey.

export const STATE_META = {
    applied: { label: "Applied", tone: "bg-state-pending-wash text-state-pending border-state-pending/30" },
    verified: { label: "With the brand", tone: "bg-state-progress-wash text-state-progress border-state-progress/30" },
    accepted: { label: "Accepted", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    commercial_agreed: {
        label: "Fee agreed",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    slot_booked: {
        label: "Slot booked",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    attended: { label: "Attended", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    address_confirmed: {
        label: "Address confirmed",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    dispatched: {
        label: "On its way",
        tone: "bg-state-progress-wash text-state-progress border-state-progress/30",
    },
    received: { label: "Arrived", tone: "bg-state-done-wash text-state-done border-state-done/30" },
    draft_submitted: {
        label: "Draft in review",
        tone: "bg-state-done-wash text-state-done border-state-done/30",
    },
    draft_approved: {
        label: "Draft approved",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    content_submitted: {
        label: "In review",
        tone: "bg-state-done-wash text-state-done border-state-done/30",
    },
    content_approved: {
        label: "Approved",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    in_payment: { label: "In payment", tone: "bg-primary/15 text-primary border-primary/30" },
    closed: { label: "Paid", tone: "bg-muted text-muted-foreground border-input" },
    // A barter collaboration closes at approval with nothing paid, so "Paid"
    // would be the one false word on the row. Not a server state — the
    // Finished list picks it off the row's compensation type.
    closed_barter: { label: "Finished", tone: "bg-muted text-muted-foreground border-input" },
    // Deliberately not "rejected". A brand picking someone else is not a
    // verdict on the creator, and the word it is given shouldn't imply one.
    declined: { label: "Not this time", tone: "bg-muted text-muted-foreground border-input" },
    cancelled: { label: "Cancelled", tone: "bg-muted text-muted-foreground border-input" },
    // The other two exits. Both rendered as the raw state word before —
    // "withdrawn" and "expired" in lower case on a creator's own list.
    // Withdrawn is theirs and no black mark; expired is nobody answering,
    // said the way `_PROCESS_BANNERS` says it rather than as a rejection.
    withdrawn: { label: "Withdrawn", tone: "bg-muted text-muted-foreground border-input" },
    expired: { label: "No answer", tone: "bg-muted text-muted-foreground border-input" },
    pending: { label: "Pending", tone: "bg-state-pending-wash text-state-pending border-state-pending/30" },
    paid: { label: "Paid", tone: "bg-state-approved-wash text-state-approved border-state-approved/30" },
    refunded: { label: "Refunded", tone: "bg-muted text-muted-foreground border-input" },
};

export const StatePill = ({ state, testid }) => {
    const meta = STATE_META[state] || {
        label: state,
        tone: "bg-muted text-muted-foreground border-input",
    };
    return (
        <span
            data-testid={testid || `state-pill-${state}`}
            className={
                "inline-flex flex-none items-center rounded-full border px-2.5 py-1 text-label " +
                meta.tone
            }
        >
            {meta.label}
        </span>
    );
};

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------

/**
 * A section that fades and rises into place, staggered by its position.
 *
 * Purely an entrance: it never moves again, so nothing on the page is still
 * animating while somebody is trying to read or tap it. Under
 * prefers-reduced-motion the element is simply there.
 *
 * **It is the shared CSS settle wearing this file's name.** It used to be its
 * own framer-motion tween at 450ms with a 70ms stagger — its own duration and
 * its own cap, written before there was a product-wide answer. That made the
 * creator's home the one authenticated screen settling at a different speed
 * from every other, which is precisely the drift the marketing site's
 * `motion.js` exists to prevent on its own half.
 *
 * Kept as a named export rather than replaced at its eleven call sites,
 * because `<Reveal>` renders a `<section>` and the dashboard's layout depends
 * on that. The name and the element are this file's; the timing is the
 * product's.
 */
export const Reveal = ({ index = 0, className = "", children, ...rest }) => (
    <Settle
        as="section"
        index={index}
        className={className}
        {...rest}
    >
        {children}
    </Settle>
);

/**
 * A number that counts up to its value once.
 *
 * Only worth doing on money: the movement is what makes a creator look at the
 * figure rather than skim past it. It runs on the first real value and not
 * again, so a background refresh doesn't restart the whole thing under
 * somebody's eyes, and reduced motion prints the final number immediately.
 */
export const CountUp = ({ value = 0, duration = 1100, className = "", testid }) => {
    const still = useReducedMotion();
    const target = typeof value === "number" && Number.isFinite(value) ? value : 0;
    const [shown, setShown] = useState(still ? target : 0);
    const played = useRef(false);

    useEffect(() => {
        if (still || played.current || target <= 0) {
            setShown(target);
            if (target > 0) played.current = true;
            return undefined;
        }
        played.current = true;
        let frame;
        const started = performance.now();
        const tick = (now) => {
            const progress = Math.min(1, (now - started) / duration);
            // Ease-out cubic: fast enough to feel responsive, settling rather
            // than stopping dead on the final digit.
            setShown(Math.round(target * (1 - Math.pow(1 - progress, 3))));
            if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [target, duration, still]);

    return (
        <span data-testid={testid} className={className}>
            {formatRupees(shown)}
        </span>
    );
};

/** A rupee figure with the symbol sized to sit on the baseline of the number. */
export const Money = ({ children, symbolClass = "h-4 w-4", className = "" }) => (
    <span className={"inline-flex items-baseline " + className}>
        <IndianRupee className={"translate-y-[0.1em] text-primary " + symbolClass} />
        {children}
    </span>
);

// ---------------------------------------------------------------------------
// Layout furniture
// ---------------------------------------------------------------------------

export const SectionHead = ({ kicker, title, aside, className = "" }) => (
    <div className={"flex flex-wrap items-end justify-between gap-3 " + className}>
        <div className="min-w-0">
            <p className="text-label text-primary">{kicker}</p>
            <h2 className="mt-3 font-bold text-h2 leading-none tracking-tight">
                {title}
            </h2>
        </div>
        {aside}
    </div>
);

export const EmptyState = ({ Icon, title, children, testid, action }) => (
    <div
        data-testid={testid}
        className="flex flex-col items-center gap-3 rounded-md border border-border bg-card px-6 py-14 text-center grain-surface"
    >
        {Icon && <Icon className="h-6 w-6 text-primary" />}
        {title && <p className="font-bold text-h3 leading-tight">{title}</p>}
        <p className="max-w-sm text-body leading-relaxed text-muted-foreground">{children}</p>
        {action}
    </div>
);

export const CardSkeleton = () => (
    <div className="rounded-md border border-border bg-card p-6 grain-surface">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-4 h-6 w-2/3" />
        <Skeleton className="mt-6 h-2 w-full rounded-full" />
        <div className="mt-6 flex flex-wrap gap-3">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="mt-6 h-11 w-40 rounded-full" />
    </div>
);

export const HomeSkeleton = ({ testid }) => (
    <div data-testid={testid} className="space-y-10 md:space-y-12">
        {/* The header: a photo the size the real one now is, beside the name,
            with the earnings card on the right. */}
        <div className="grid gap-8 md:grid-cols-12">
            <div className="md:col-span-7">
                <Skeleton className="h-3 w-28" />
                <div className="mt-5 flex items-center gap-5 md:gap-7">
                    <Skeleton className="h-28 w-28 flex-none rounded-lg sm:h-32 sm:w-32 md:h-40 md:w-40" />
                    <div className="min-w-0 flex-1">
                        <Skeleton className="h-10 w-3/4" />
                        <Skeleton className="mt-3 h-6 w-28 rounded-full" />
                    </div>
                </div>
                <Skeleton className="mt-5 h-3 w-40" />
            </div>
            <div className="grid grid-cols-2 gap-4 md:col-span-5 md:grid-cols-1">
                <Skeleton className="h-28 rounded-md" />
                <Skeleton className="h-28 rounded-md" />
            </div>
        </div>
        <div className="space-y-4">
            <Skeleton className="h-3 w-36" />
            {/* The active card leads with its cover strip now. */}
            <div className="overflow-hidden rounded-md border border-border">
                <Skeleton className="aspect-[16/5] w-full rounded-none" />
                <CardSkeleton />
            </div>
        </div>
        {/* The tab strip, and the first drawer's grid. */}
        <div className="space-y-8">
            <Skeleton className="h-12 w-full max-w-sm rounded-full" />
            <CardSkeleton />
        </div>
    </div>
);
