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
    in_payment: { label: "In payment", tone: "bg-primary/15 text-foreground border-primary/30" },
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
                "inline-flex flex-none items-center rounded-pill border px-2.5 py-1 text-label " +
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
        <IndianRupee className={"translate-y-[0.1em] text-foreground " + symbolClass} />
        {children}
    </span>
);

// ---------------------------------------------------------------------------
// Layout furniture
// ---------------------------------------------------------------------------

export const SectionHead = ({ title, aside, className = "" }) => (
    <div className={"flex flex-wrap items-end justify-between gap-3 " + className}>
        <h2 className="min-w-0 text-h2">{title}</h2>
        {aside}
    </div>
);

export const EmptyState = ({ Icon, title, children, testid, action }) => (
    <div
        data-testid={testid}
        className="flex flex-col items-center gap-3 rounded-xl bg-card px-6 py-14 text-center shadow-card"
    >
        {Icon && (
            <span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-lg bg-muted">
                <Icon className="h-6 w-6" />
            </span>
        )}
        {title && <p className="app-name">{title}</p>}
        <p className="max-w-sm text-body leading-relaxed text-muted-foreground">{children}</p>
        {action}
    </div>
);

/** A job on My work: thumbnail and name, the steps, the button. */
export const CardSkeleton = () => (
    <div className="rounded-xl bg-card p-5 shadow-card">
        <div className="flex items-center gap-4">
            <Skeleton className="h-16 w-16 flex-none rounded-lg" />
            <div className="min-w-0 flex-1">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="mt-2 h-4 w-1/3" />
            </div>
        </div>
        {[0, 1, 2, 3].map((i) => (
            <div key={i} className="mt-4 flex items-center gap-4">
                <Skeleton className="h-9 w-9 flex-none rounded-pill" />
                <Skeleton className="h-4 w-1/2" />
            </div>
        ))}
        <Skeleton className="mt-6 h-[3.25rem] w-full rounded-pill" />
    </div>
);

/** Home: the one big card, two tiles, two rows. */
export const HomeSkeleton = ({ testid }) => (
    <div
        data-testid={testid}
        className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start"
    >
        <Skeleton className="min-h-[26rem] rounded-[1.75rem] lg:min-h-[32rem]" />
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
                <Skeleton className="min-h-[8.5rem] rounded-xl" />
                <Skeleton className="min-h-[8.5rem] rounded-xl" />
            </div>
            <Skeleton className="h-[4.75rem] rounded-xl" />
            <Skeleton className="h-[4.75rem] rounded-xl" />
        </div>
    </div>
);
