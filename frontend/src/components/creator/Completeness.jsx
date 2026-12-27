// Profile completeness.
//
// Only rendered while something is missing, and gone entirely at 100%: a
// permanent "you're done!" panel is a strip of the page that stops carrying
// information the day it's earned. Named fields rather than a bare
// percentage, because "72% complete" tells a creator nothing they can act on.
import React from "react";
import { Link } from "react-router-dom";

import { CREATOR_COMPLETENESS as IDS } from "@/constants/testIds";

export default function Completeness({ completeness }) {
    const missing = completeness?.missing || [];
    // Hidden entirely once there's nothing left to ask for.
    if (!completeness || completeness.complete || missing.length === 0) return null;

    const percent = Math.max(0, Math.min(100, completeness.percent ?? 0));
    return (
        <div className="rounded-xl border border-border bg-card p-4 md:p-5">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-body font-semibold">Complete your profile</h2>
                <span data-testid={IDS.percent} className="text-meta font-semibold tabular-nums">
                    {percent}%
                </span>
            </div>
            <div
                data-testid={IDS.ring}
                role="img"
                aria-label={`Profile ${percent}% complete`}
                className="mt-3 h-1 overflow-hidden rounded-full bg-chart-quiet"
            >
                <div className="h-full rounded-full bg-foreground" style={{ width: `${percent}%` }} />
            </div>

            <p className="mt-4 text-meta text-muted-foreground">Still needed</p>
            <ul data-testid={IDS.list} className="mt-1 divide-y divide-divider text-body">
                {missing.map((row) => (
                    <li key={row.field} data-testid={IDS.item(row.field)} className="py-2">
                        {row.label}
                    </li>
                ))}
            </ul>

            <Link
                to="/onboarding/creator"
                data-testid={IDS.cta}
                className="mt-2 inline-flex min-h-[2.75rem] items-center text-meta font-semibold underline underline-offset-4"
            >
                Add these details
            </Link>
        </div>
    );
}
