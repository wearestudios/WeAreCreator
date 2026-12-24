// A brief as a photograph: what it pays and when on the picture, the name over
// its dark foot. The feed, the suggestions and an invitation all draw this one.
import React from "react";

import CampaignCover from "@/components/CampaignCover";
import { cn } from "@/lib/utils";

export default function BriefPhoto({
    campaign,
    fee,
    when,
    ratio = "aspect-[5/4]",
    priority,
    className,
    children,
}) {
    return (
        <div className={cn("relative overflow-hidden rounded-[1.75rem] bg-brand-navy", className)}>
            <CampaignCover
                campaign={campaign}
                ratio={ratio}
                rounded="rounded-none"
                className="border-0"
                priority={priority}
            />
            <div aria-hidden="true" className="shoot-shade absolute inset-0" />
            <div className="absolute inset-x-4 top-4 flex items-start justify-between gap-2">
                {fee && (
                    <span className="min-w-0 max-w-[65%] truncate rounded-pill bg-card px-3.5 py-2 text-meta font-semibold text-foreground">
                        {fee}
                    </span>
                )}
                {when && (
                    <span className="ml-auto flex-none rounded-pill bg-foreground px-3.5 py-2 text-meta font-semibold text-background">
                        {when}
                    </span>
                )}
            </div>
            <div className="absolute inset-x-5 bottom-5 text-brand-white">{children}</div>
        </div>
    );
}
