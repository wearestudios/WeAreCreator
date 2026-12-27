// The four stages a running campaign goes through, and the one it is in.
//
// The server decides the stage, off the same reader as the Overview board, so
// this page and the column a campaign stands in there cannot disagree. A
// campaign that is not running has no stage: it draws the status bar instead,
// which says what it is waiting for.
import React from "react";

import CampaignStatusBar from "@/components/campaign/CampaignStatusBar";
import { ADMIN_CAMPAIGN_PAGE as IDS } from "@/constants/testIds";
import { isBarter } from "@/lib/compensation";
import { formatDate, formatTime } from "@/lib/time";

const DAY = { day: "numeric", month: "short", year: undefined };

const shootLine = (c) => {
    if (c.event_date) return `${formatDate(c.event_date, DAY)}, ${formatTime(c.event_date)}`;
    if (c.start_date && c.end_date)
        return `${formatDate(c.start_date, DAY)} to ${formatDate(c.end_date, DAY)}`;
    return "Date not set";
};

const payLine = (c) => {
    if (isBarter(c)) return "No payment to make";
    const days = c.payout?.days;
    if (days == null) return "After approval";
    if (days === 0) return "On the day of approval";
    return `Within ${days} ${days === 1 ? "day" : "days"} of approval`;
};

export default function StageStrip({ campaign, filled, needed }) {
    if (!campaign.stage) return <CampaignStatusBar campaign={campaign} />;
    const stages = [
        ["finding", "Finding creators", `${filled} of ${needed} places filled`],
        ["shoot", "Shoot", shootLine(campaign)],
        ["review", "Content review", "After the shoot"],
        ["payment", "Payment", payLine(campaign)],
    ];
    return (
        <ol
            data-testid={IDS.stages}
            data-stage={campaign.stage}
            className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-divider lg:grid-cols-4"
        >
            {stages.map(([key, label, line]) => {
                const here = key === campaign.stage;
                return (
                    <li
                        key={key}
                        data-testid={IDS.stage(key)}
                        aria-current={here ? "step" : undefined}
                        className="relative min-w-0 bg-card px-4 py-3"
                    >
                        <span className="block truncate text-body font-semibold">{label}</span>
                        <span className="mt-0.5 block truncate text-meta text-muted-foreground">
                            {line}
                        </span>
                        {here && (
                            <span
                                aria-hidden
                                className="absolute inset-x-0 bottom-0 h-[3px] bg-primary"
                            />
                        )}
                    </li>
                );
            })}
        </ol>
    );
}
