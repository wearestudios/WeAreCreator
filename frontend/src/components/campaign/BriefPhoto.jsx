// A brief as a photograph: what it pays and when on the picture, the name over
// its dark foot. The feed, the brief's own page and an invitation all draw
// this one.
//
// A brief with no picture, or one whose picture never arrives, is a plain
// white card in ink: a drawn stand-in says something about a place nobody has
// shown us. Everything inside inherits its colour, so it reads on both.
//
// The picture sits behind (`-z-10` inside `isolate`) and the words are in the
// ordinary flow, so a caller can stretch one link over the whole card and a
// long title makes the card taller rather than running off it.
import React, { useState } from "react";

import CampaignCover from "@/components/CampaignCover";
import { cn } from "@/lib/utils";

const CHIP = "rounded-chip px-2.5 py-1 text-meta font-semibold text-foreground";

export default function BriefPhoto({
    campaign,
    fee,
    when,
    top,
    ratio = "aspect-[5/4]",
    // The shape without a picture. A grid keeps its rows level by default; a
    // page's own heading passes "" and is only as tall as its words.
    plainRatio = ratio,
    // A stack of controls reaches further up the picture than a title does, so
    // the whole of it is taken down a little to keep the words readable.
    dim = false,
    priority,
    className,
    children,
}) {
    const [broken, setBroken] = useState(null);
    const cover = campaign?.cover_image_url;
    const photo = Boolean(cover) && broken !== cover;
    const chip = cn(CHIP, photo ? "bg-card" : "bg-muted");
    return (
        <div
            className={cn(
                "relative isolate flex flex-col justify-between gap-8 overflow-hidden rounded-xl p-4",
                photo
                    ? `on-photo bg-scrim text-brand-white ${ratio}`
                    : `border border-border bg-card text-foreground ${plainRatio}`,
                className,
            )}
        >
            {photo && (
                <div className="absolute inset-0 -z-10">
                    <CampaignCover
                        campaign={campaign}
                        ratio="h-full"
                        rounded="rounded-none"
                        className="border-0"
                        priority={priority}
                        onBroken={() => setBroken(cover)}
                    />
                    {dim && <div aria-hidden="true" className="absolute inset-0 bg-scrim/45" />}
                    <div aria-hidden="true" className="poster-shade absolute inset-0" />
                </div>
            )}
            {(top || fee || when) && (
                <div className="flex items-start justify-between gap-2">
                    {top}
                    {fee && <span className={cn(chip, "min-w-0 truncate")}>{fee}</span>}
                    {when && <span className={cn(chip, "ml-auto flex-none")}>{when}</span>}
                </div>
            )}
            <div className="mt-auto min-w-0">{children}</div>
        </div>
    );
}
