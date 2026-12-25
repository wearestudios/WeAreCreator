// What is waiting on a campaign manager, rolled up across every brief they run.
//
// No money here on purpose. A campaign manager does not pay anybody and cannot
// reach a payout, so a figure about money would be about somebody else's work.
import React from "react";
import { CalendarCheck, CalendarX, Clock, FileText, MessageCircle } from "lucide-react";

import { RowLink } from "@/components/app/AppPage";
import { MANAGER_HOME as IDS } from "@/constants/testIds";

// Ordered by what it costs to leave it. A booking nobody answered is somebody
// holding a seat on our word; a draft is a creator who has shot the thing and
// cannot publish it; a brief with no slots is a shoot nobody can turn up to.
export const AWAITING_ROWS = [
    { key: "slots_to_answer", label: "Bookings to confirm", Icon: CalendarCheck },
    { key: "drafts_to_review", label: "Drafts to review", Icon: FileText },
    { key: "content_overdue", label: "Content overdue", Icon: Clock },
    { key: "questions_unanswered", label: "Questions to answer", Icon: MessageCircle },
    { key: "campaigns_without_slots", label: "Campaigns without times", Icon: CalendarX },
];

/** Everything waiting, as one number for the tile. */
export const awaitingTotal = (awaiting) =>
    AWAITING_ROWS.reduce((n, r) => n + Number(awaiting?.[r.key] || 0), 0);

/** Where a row goes: the one campaign behind it, or the list narrowed to them. */
export const awaitingHref = (key, campaigns) => {
    const ids = campaigns?.[key];
    return Array.isArray(ids) && ids.length === 1
        ? `/manager/campaigns/${ids[0]}`
        : `/manager/campaigns?waiting=${key}`;
};

/** One row for each kind of thing that is waiting. Renders nothing at nought. */
export function AwaitingBand({ awaiting, campaigns }) {
    const rows = AWAITING_ROWS.filter((r) => Number(awaiting?.[r.key] || 0) > 0);
    if (rows.length === 0) return null;
    return (
        <ul data-testid={IDS.awaitingBand} className="space-y-3">
            {rows.map((r) => (
                <li key={r.key}>
                    <RowLink
                        to={awaitingHref(r.key, campaigns)}
                        Icon={r.Icon}
                        urgent
                        title={r.label}
                        count={awaiting[r.key]}
                        testid={IDS.awaitingRow(r.key)}
                    />
                </li>
            ))}
        </ul>
    );
}
