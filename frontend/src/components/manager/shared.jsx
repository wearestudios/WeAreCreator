// Shared pieces for the manager interface.
//
// Everything here assumes a phone held in one hand in a room with people in it:
// touch targets are at least 56px, actions sit at the bottom of the screen
// where a thumb reaches, and nothing important is behind a hover.
import React from "react";
import { Loader2 } from "lucide-react";
import { mediaUrl } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
// Aliased on the way in because the wrapper below keeps the shorter name —
// and **without this import the wrapper was a `ReferenceError`**, thrown by
// `isToday` for every campaign in the list, which took the manager's entire
// home page down to the route boundary on every render.
import { IST, startOfDay as istStartOfDay } from "@/lib/time";

// Minimum comfortable one-handed target. Below this you get mis-taps, and a
// mis-tap here marks the wrong person as a no-show.
export const TOUCH = "min-h-[3.5rem]";

export const ATTENDANCE_META = {
    expected: {
        label: "Expected",
        tone: "bg-muted text-muted-foreground",
    },
    attended: {
        label: "Checked in",
        tone: "bg-state-approved-wash text-state-approved",
    },
    no_show: {
        label: "No-show",
        tone: "bg-state-rejected-wash text-state-rejected",
    },
};

export const formatTime = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: IST,
        });
    } catch {
        return "—";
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

/** When a campaign happens, in the shape its type actually has. */
export const whenText = (campaign) => {
    if (!campaign) return "—";
    if (campaign.campaign_type === "personal_table" || isDelivery(campaign)) {
        const from = formatDay(campaign.start_date);
        const to = formatDay(campaign.end_date);
        if (from && to) return `${from} – ${to}`;
        return from || to || "Dates not set";
    }
    return formatDay(campaign.event_date) || "Date not set";
};

export const Pill = ({ meta, value, testid, className = "" }) => {
    const m = meta[value] || {
        label: value || "—",
        tone: "bg-muted text-muted-foreground",
    };
    return (
        <span
            data-testid={testid}
            className={
                "inline-flex items-center rounded-pill px-2.5 py-1 text-label " +
                m.tone +
                " " +
                className
            }
        >
            {m.label}
        </span>
    );
};

/** A person's photo, or their first letter where there is none. */
export const Face = ({ name, url, className = "h-12 w-12" }) => (
    <span
        aria-hidden="true"
        className={`relative grid flex-none place-items-center overflow-hidden rounded-full bg-muted text-body font-semibold ${className}`}
    >
        {(name || "?").trim().charAt(0).toUpperCase()}
        {url && (
            <img
                src={mediaUrl(url)}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
            />
        )}
    </span>
);

export const EmptyState = ({ Icon, children, testid }) => (
    <div
        data-testid={testid}
        className="flex flex-col items-center gap-4 rounded-xl bg-card px-6 py-12 text-center text-meta text-muted-foreground shadow-card"
    >
        {Icon && <Icon className="h-6 w-6 text-foreground" />}
        <p className="max-w-xs leading-relaxed">{children}</p>
    </div>
);

export const RowSkeleton = () => (
    <div className="flex items-center gap-4 rounded-xl bg-card p-5 shadow-card">
        <Skeleton className="h-10 w-16 flex-none rounded-lg" />
        <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
        </div>
        <Skeleton className="h-8 w-20 flex-none rounded-full" />
    </div>
);

export const RowListSkeleton = ({ rows = 5, testid }) => (
    <div data-testid={testid} className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
            <RowSkeleton key={i} />
        ))}
    </div>
);

/** A full-width action, sized for a thumb. */
export const BigButton = ({ children, busy, className = "", ...props }) => (
    <Button
        {...props}
        disabled={busy || props.disabled}
        className={`w-full rounded-pill text-body font-semibold ${TOUCH} ${className}`}
    >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        {children}
    </Button>
);

// ---------------------------------------------------------------------------
// Today, and what the day looks like
// ---------------------------------------------------------------------------

/** Local midnight, because "today" is the manager's day, not UTC's. */
// **IST midnight, not the browser's.** `setHours(0,0,0,0)` is midnight
// wherever the laptop happens to be; the venue's day is the day in Bengaluru,
// and a manager checking the daysheet from anywhere else must see the same
// one. `lib/time.js` owns the zone.
const startOfDay = (d) => istStartOfDay(d) || new Date(d);

/** Something sent rather than somewhere gone: no times, no venue, no door. */
export const isDelivery = (campaign) => campaign?.campaign_type === "delivery";

/**
 * Is this campaign happening today?
 *
 * Two shapes to answer for: an event campaign has one date, a personal table
 * runs over a window a creator books into — and a window that contains today
 * is as much "on today" as a launch is. Compared at local midnight rather than
 * on the ISO string, or a 19:00 event reads as tomorrow for anybody east of
 * Greenwich, which is everybody using this.
 */
export function isToday(campaign, now = new Date()) {
    if (isDelivery(campaign)) return false;
    const today = startOfDay(now).getTime();
    const day = (iso) => (iso ? startOfDay(new Date(iso)).getTime() : null);
    const event = day(campaign?.event_date);
    if (event !== null) return event === today;
    const from = day(campaign?.start_date);
    const to = day(campaign?.end_date);
    if (from === null && to === null) return false;
    return (from === null || from <= today) && (to === null || to >= today);
}

/** Days until it starts. Negative once it has been and gone. */
export function daysUntil(campaign, now = new Date()) {
    const when = campaign?.event_date || campaign?.start_date;
    if (!when) return null;
    const diff = startOfDay(new Date(when)).getTime() - startOfDay(now).getTime();
    return Math.round(diff / 86400000);
}

/**
 * What is wrong with this campaign that nothing else will tell you.
 *
 * Every one of these is silent otherwise: no notification fires, nothing sits
 * in a queue, and the manager finds out when a brand rings up or when six
 * creators arrive to find four tables. The thresholds are deliberately tight
 * because a manager reads this standing up — a list of eleven warnings is a
 * list nobody reads.
 */
export function attentionFor(campaign, now = new Date()) {
    const out = [];
    const today = isToday(campaign, now);
    const days = daysUntil(campaign, now);
    const soon = today || (days !== null && days >= 0 && days <= 2);

    // **Raised whatever the date, and before the date-gated ones.** Everything
    // below this is a thing that becomes a problem as the shoot approaches; a
    // creator holding a seat nobody has answered is a problem the moment they
    // book. It is also the only signal here that is waiting on *this manager*
    // rather than on the world — the notification says so and then links to a
    // page that, until the answer band existed, showed nothing.
    const pending = campaign.slots_pending || 0;
    if (pending > 0) {
        out.push({
            key: "slots-pending",
            severity: today ? "urgent" : "warn",
            text:
                pending === 1
                    ? "A booking is waiting on you"
                    : `${pending} bookings are waiting on you`,
        });
    }

    if (!soon) return out;

    // Nowhere for anybody to book. On the day, this is the whole shoot.
    if (isDelivery(campaign)) {
        // Nobody books a time on a delivery.
    } else if ((campaign.slot_count || 0) === 0) {
        out.push({
            key: "no-slots",
            severity: today ? "urgent" : "warn",
            text: today ? "No times set up" : "No times set up yet",
        });
    } else if ((campaign.slot_booked || 0) < (campaign.slot_capacity || 0)) {
        const left = (campaign.slot_capacity || 0) - (campaign.slot_booked || 0);
        out.push({
            key: "places-left",
            severity: today ? "warn" : "info",
            text: `${left} ${left === 1 ? "place" : "places"} still unbooked`,
        });
    }

    // Fewer confirmed creators than the brief asked for.
    const needed = campaign.creators_needed || 0;
    const filled = campaign.filled_slots || 0;
    if (needed > 0 && filled < needed) {
        out.push({
            key: "underfilled",
            severity: today ? "urgent" : "warn",
            text: `${filled} of ${needed} creators confirmed`,
        });
    }

    // A shoot today with no address is a phone call you are about to receive.
    if (today && !campaign.venue_address) {
        out.push({
            key: "no-venue",
            severity: "warn",
            text: "No venue address on the brief",
        });
    }
    return out;
}

export const SEVERITY_TONE = {
    urgent: "bg-state-rejected-wash text-state-rejected",
    warn: "bg-state-pending-wash text-state-pending",
    info: "border-border bg-muted text-muted-foreground",
};
