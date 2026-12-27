// One campaign on a manager's list: its picture, its name, when, and how full.
import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import CampaignCover from "@/components/CampaignCover";
import { FOCUS } from "@/components/app/AppPage";
import { attentionFor, daysUntil, formatTime, isDelivery, isToday, whenText } from "@/components/manager/shared";
import { MANAGER_HOME as IDS } from "@/constants/testIds";
import { dayKey, startOfDay } from "@/lib/time";
import { cn } from "@/lib/utils";

const byWhen = (a, b) => {
    const when = (c) => c.next_slot_at || c.event_date || c.start_date || "9999";
    return String(when(a)).localeCompare(String(when(b)));
};

/** Somebody is due at a time today, rather than today being in the window. */
const sitsToday = (c, now) => {
    const at = c.next_slot_at || c.event_date;
    return Boolean(at) && dayKey(at) === dayKey(now);
};

/**
 * Three groups, in the order a manager cares about them.
 *
 * "Past" is kept rather than dropped, because performance still gets recorded
 * days later. No date at all counts as upcoming: a brief with no day yet is
 * still work coming.
 */
export function bucket(rows, now = new Date()) {
    const today = [];
    const upcoming = [];
    const past = [];
    for (const c of rows) {
        if (isToday(c, now)) today.push(c);
        else {
            const d = daysUntil(c, now);
            // IST midnight through the shared helper, which does not mutate
            // `now` the way setting its hours in place would.
            const ended = c.end_date
                ? new Date(c.end_date).getTime() < startOfDay(now).getTime()
                : d !== null && d < 0;
            (ended ? past : upcoming).push(c);
        }
    }
    return {
        // A shoot with people arriving leads one that merely could have some.
        today: today.sort(
            (a, b) => sitsToday(b, now) - sitsToday(a, now) || byWhen(a, b),
        ),
        upcoming: upcoming.sort(byWhen),
        past: past.sort(byWhen).reverse(),
    };
}

/** "Today, 11:00 am" where there is a sitting today, otherwise the dates. */
export function whenLine(c, now = new Date()) {
    if (!isToday(c, now)) return whenText(c);
    const sitting = c.next_slot_at && dayKey(c.next_slot_at) === dayKey(now);
    const at = sitting ? c.next_slot_at : c.event_date;
    return at ? `Today, ${formatTime(at)}` : "Today";
}

const booked = (c) => {
    if (isDelivery(c)) return `${c.filled_slots || 0} of ${c.creators_needed || 1} confirmed`;
    return c.slot_count === 0 ? "no times added" : `${c.slot_booked} of ${c.slot_capacity} booked`;
};

export default function CampaignRow({ campaign: c }) {
    // The first thing wrong with it, in place of how full it is: one line, and
    // the line that matters.
    const [worst] = attentionFor(c).sort(
        (a, b) => (b.severity === "urgent") - (a.severity === "urgent"),
    );
    const flagged = worst && worst.severity !== "info";
    return (
        <Link
            to={`/manager/campaigns/${c.id}`}
            data-testid={IDS.card(c.id)}
            className={cn(
                "flex min-h-[4.75rem] items-center gap-4 rounded-xl border border-border bg-card p-3 pr-4 transition-colors duration-150 hover:bg-wash",
                FOCUS,
            )}
        >
            <CampaignCover
                campaign={c}
                ratio="aspect-square"
                rounded="rounded-lg"
                className="w-[4.25rem] flex-none border-0"
            />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold">{c.title}</span>
                <span className="mt-0.5 block text-meta text-muted-foreground">
                    <span data-testid={IDS.cardWhen(c.id)}>{whenLine(c)}</span>
                    {!flagged && <span data-testid={IDS.cardSlots(c.id)}>, {booked(c)}</span>}
                </span>
                {flagged && (
                    <span
                        data-testid={IDS.cardAttention(c.id)}
                        className="mt-1.5 inline-block rounded-chip bg-state-pending-wash px-2.5 py-1 text-label text-state-pending"
                    >
                        {worst.text}
                    </span>
                )}
            </span>
            <ArrowRight className="h-4 w-4 flex-none text-muted-foreground" aria-hidden="true" />
        </Link>
    );
}
