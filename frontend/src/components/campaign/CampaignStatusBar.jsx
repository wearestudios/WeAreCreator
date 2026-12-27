// The campaign's status bar: every step, the one it is on, and what that means.
// `CampaignStatusTrack` is the same thing without words, for a table row that
// already prints the status beside it.
import React from "react";
import { Check } from "lucide-react";

import { CAMPAIGN_STATUS as IDS } from "@/constants/testIds";
import { campaignStages } from "@/lib/campaignStage";

const fill = (i, at, paused) => {
    if (i > at) return "bg-border";
    return paused && i === at ? "bg-state-pending" : "bg-foreground";
};

export default function CampaignStatusBar({ campaign, className = "" }) {
    const { steps, at, paused, label, note } = campaignStages(campaign);
    return (
        <section
            data-testid={IDS.bar}
            data-stage={steps[at].key}
            className={`rounded-lg border border-border bg-card p-card-sm ${className}`}
        >
            <p className="text-meta text-muted-foreground">
                <span className="text-label text-foreground">Status: {label}.</span> {note}
            </p>
            <ol className="mt-4 flex gap-1.5">
                {steps.map((step, i) => (
                    <li
                        key={step.key}
                        aria-current={i === at ? "step" : undefined}
                        data-testid={IDS.step(step.key)}
                        className="min-w-0 flex-1"
                    >
                        <span
                            aria-hidden="true"
                            className={`block h-1.5 rounded-full ${fill(i, at, paused)}`}
                        />
                        {/* Five labels do not fit a phone, so it names only
                            the step the campaign is on. */}
                        <span
                            className={`mt-2 items-center gap-1 text-label ${
                                i === at
                                    ? "flex whitespace-nowrap text-foreground"
                                    : "hidden text-muted-foreground sm:flex"
                            } ${i === steps.length - 1 ? "max-sm:justify-end" : ""}`}
                        >
                            {i < at && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            {step.label}
                        </span>
                    </li>
                ))}
            </ol>
        </section>
    );
}

export function CampaignStatusTrack({ campaign, className = "" }) {
    const { steps, at, paused } = campaignStages(campaign);
    return (
        <span aria-hidden="true" className={`flex gap-0.5 ${className}`}>
            {steps.map((step, i) => (
                <span
                    key={step.key}
                    className={`h-1 flex-1 rounded-full ${fill(i, at, paused)}`}
                />
            ))}
        </span>
    );
}
