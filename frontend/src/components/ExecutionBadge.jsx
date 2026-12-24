// Who runs this campaign, as a chip.
//
// One component rather than a pill per console, because the whole point of
// `execution_owner` is that the admin and the brand agree about it. It is
// internal, so it is never drawn on a creator's screen.
import React from "react";

import { executionMeta, executionOwner } from "@/lib/execution";
import { EXECUTION } from "@/constants/testIds";

/** @param {object|string} campaign  a campaign, or the owner string itself */
export default function ExecutionBadge({ campaign, className = "" }) {
    const owner = executionOwner(campaign);
    const meta = executionMeta(campaign);
    return (
        <span
            data-testid={EXECUTION.badge(owner)}
            className={
                "inline-flex flex-none items-center rounded-full border px-2.5 py-1 text-label " +
                meta.tone +
                (className ? ` ${className}` : "")
            }
        >
            {meta.label}
        </span>
    );
}

/**
 * The same fact as a sentence, for the one place per screen that has room to
 * say what it means rather than just naming it.
 */
export function ExecutionNote({ campaign, audience = "default", className = "" }) {
    const owner = executionOwner(campaign);
    const meta = executionMeta(campaign);
    const note = audience === "brand" ? meta.brandNote : meta.adminNote;
    return (
        <p
            data-testid={EXECUTION.note(owner)}
            className={"text-meta text-muted-foreground " + className}
        >
            {note}
        </p>
    );
}
