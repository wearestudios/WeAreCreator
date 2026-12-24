// A brief as a photograph: what it pays and when on the picture, the name over
// its dark foot. The feed, the brief's own page and an invitation all draw
// this one.
//
// The picture sits behind (`-z-10` inside `isolate`) and the words are in the
// ordinary flow, so a caller can stretch one link over the whole card and a
// long title makes the card taller rather than running off it.
import React from "react";

import CampaignCover from "@/components/CampaignCover";
import { cn } from "@/lib/utils";

const PILL = "rounded-pill px-3.5 py-2 text-meta font-semibold";

export default function BriefPhoto({
    campaign,
    fee,
    when,
    top,
    ratio = "aspect-[5/4]",
    priority,
    className,
    children,
}) {
    return (
        <div
            className={cn(
                "relative isolate flex flex-col justify-between gap-10 overflow-hidden rounded-[1.75rem] bg-foreground p-4",
                ratio,
                className,
            )}
        >
            <div className="absolute inset-0 -z-10">
                <CampaignCover
                    campaign={campaign}
                    ratio="h-full"
                    rounded="rounded-none"
                    className="border-0"
                    priority={priority}
                />
                <div aria-hidden="true" className="shoot-shade absolute inset-0" />
            </div>
            <div className="flex items-start justify-between gap-2">
                {top}
                {fee && (
                    <span className={cn(PILL, "min-w-0 truncate bg-card text-foreground")}>
                        {fee}
                    </span>
                )}
                {when && (
                    <span className={cn(PILL, "ml-auto flex-none bg-foreground text-background")}>
                        {when}
                    </span>
                )}
            </div>
            <div className="min-w-0 px-1 pb-1 text-brand-white">{children}</div>
        </div>
    );
}
