// The pieces the two "Send your work" screens share: what was asked for, the
// label the post has to carry, and the dashed box a file goes in.
import React from "react";
import { BadgeCheck, Loader2, Plus } from "lucide-react";

import { DEFAULT_DISCLOSURE, DISCLOSURE_LABELS } from "@/lib/campaignTerms";
import { deliverableItems, deliverableLabel } from "@/lib/deliverables";
import { cn } from "@/lib/utils";

/** What this brief counted, one tile a piece. Nothing where nobody counted. */
export function WhatWasAsked({ collab }) {
    const items = deliverableItems(collab);
    if (items.length === 0) return null;
    return (
        <ul className="grid grid-cols-2 gap-2">
            {items.map((item) => {
                const [count, ...words] = deliverableLabel(item).split(" ");
                return (
                    <li key={item.type} className="rounded-xl bg-card p-5 shadow-card">
                        <span className="app-figure block text-h2">{count}</span>
                        <span className="text-meta text-muted-foreground">{words.join(" ")}</span>
                    </li>
                );
            })}
        </ul>
    );
}

/** The label the live post has to carry, said before it is posted. */
export function LabelReminder({ collab }) {
    const label = collab?.terms?.disclosure?.label;
    return (
        <div className="flex items-start gap-3 rounded-xl bg-card p-5 shadow-card">
            <BadgeCheck aria-hidden="true" className="mt-0.5 h-5 w-5 flex-none" />
            <div>
                <p className="text-body font-semibold">Label the post as paid</p>
                <p className="mt-1 text-meta text-muted-foreground">
                    {label || DISCLOSURE_LABELS[DEFAULT_DISCLOSURE]}. The law asks
                    for it.
                </p>
            </div>
        </div>
    );
}

/** A dashed box that opens the file picker behind it. */
export function DropBox({ htmlFor, title, line, busy = false, disabled = false, ...rest }) {
    const Icon = busy ? Loader2 : Plus;
    return (
        <label
            htmlFor={htmlFor}
            aria-disabled={busy || disabled}
            className={cn(
                "flex min-h-[5.5rem] cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed border-input p-5",
                "transition-colors duration-150 hover:bg-muted peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                (busy || disabled) && "pointer-events-none opacity-60",
            )}
            {...rest}
        >
            <span className="grid h-11 w-11 flex-none place-items-center rounded-pill bg-foreground text-background">
                <Icon aria-hidden="true" className={cn("h-5 w-5", busy && "animate-spin")} />
            </span>
            <span className="min-w-0">
                <span className="block truncate text-body-lg font-semibold">{title}</span>
                <span className="mt-0.5 block text-meta text-muted-foreground">{line}</span>
            </span>
        </label>
    );
}
