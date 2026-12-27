// A campaign as a poster: its own photograph with the words on it.
//
// One without a photograph is a plain white card, not a generated picture, so
// a card never pretends to be of somewhere. The shade under the words is what
// makes them readable whatever the photograph is of.
import React, { useState } from "react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import { mediaUrl } from "@/lib/api";

/** The four things a label can mean. The word always says which. */
const CHIP = {
    quiet: "bg-muted text-foreground",
    waiting: "bg-state-pending-wash text-state-pending",
    good: "bg-state-approved-wash text-state-approved",
    late: "bg-state-rejected-wash text-state-rejected",
};

export function PosterChip({ tone = "quiet", children }) {
    return (
        <span className={cn("rounded-chip px-2 py-0.5 text-label", CHIP[tone])}>{children}</span>
    );
}

/** How far along, said in words under the line. `bar` is [done, of, what]. */
export function Progress({ bar, onPhoto }) {
    const [done, of, what] = bar;
    const share = of > 0 ? Math.min(done / of, 1) : 0;
    return (
        <>
            <span
                aria-hidden
                className={cn(
                    "mt-2.5 block h-[3px] overflow-hidden rounded-full",
                    onPhoto ? "bg-brand-white/40" : "bg-chart-quiet",
                )}
            >
                <span
                    className={cn("block h-full", onPhoto ? "bg-brand-white" : "bg-foreground")}
                    style={{ width: `${share * 100}%` }}
                />
            </span>
            <span className="mt-1.5 block text-label font-normal">
                {of > 0 ? `${done} of ${of} ${what}` : `None ${what}`}
            </span>
        </>
    );
}

export default function Poster({ to, title, sub, cover, chip, bar, testid, className }) {
    const [broken, setBroken] = useState(false);
    const src = cover && !broken ? mediaUrl(cover) : null;
    return (
        <Link
            to={to}
            data-testid={testid}
            className={cn(
                "relative isolate flex min-w-0 flex-col overflow-hidden rounded-lg p-3 transition-colors duration-150",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                src
                    ? "min-h-[13.5rem] bg-scrim text-brand-white"
                    : "border border-border bg-card hover:border-line",
                className,
            )}
        >
            {src && (
                <>
                    <img
                        src={src}
                        alt=""
                        loading="lazy"
                        onError={() => setBroken(true)}
                        className="absolute inset-0 -z-20 h-full w-full object-cover"
                    />
                    <span aria-hidden className="shoot-shade absolute inset-0 -z-10" />
                </>
            )}
            {chip && (
                <span className="flex">
                    <PosterChip tone={chip.tone}>{chip.text}</PosterChip>
                </span>
            )}
            <span className={cn("block", src ? "mt-auto pt-8" : chip && "pt-3")}>
                <span className="app-name line-clamp-2 leading-snug">{title}</span>
                {sub && (
                    <span className={cn("block truncate text-meta", !src && "text-muted-foreground")}>
                        {sub}
                    </span>
                )}
                {bar && <Progress bar={bar} onPhoto={Boolean(src)} />}
            </span>
        </Link>
    );
}
