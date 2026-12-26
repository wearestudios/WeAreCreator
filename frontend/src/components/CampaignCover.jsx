// The picture on a brief.
//
// One component for the card, the detail page and anywhere else a campaign is
// drawn, because what stands in for a missing picture has to be the same in
// all of them.
//
// The frame reserves its box before anything loads (`aspect-ratio`, which is
// on the container rather than the image so an image that never arrives still
// occupies the space it claimed). Nothing below it moves when the file lands.
import React, { useState } from "react";

import { mediaUrl } from "@/lib/api";
import { cn } from "@/lib/utils";
import { initialOf } from "@/lib/cover";
import { COVER } from "@/constants/testIds";

/**
 * @param campaign  the campaign, for its id, cover and brand name
 * @param ratio     tailwind aspect class; 16/9 on a card, wider on a hero
 * @param rounded   the corner, so a cover that sits flush in a card can drop
 *                  its bottom radius without this component knowing about cards
 */
export default function CampaignCover({
    campaign,
    ratio = "aspect-[16/9]",
    rounded = "rounded-lg",
    className = "",
    priority = false,
    onBroken,
}) {
    const [broken, setBroken] = useState(false);

    const id = campaign?.id || campaign?._id || "";
    const src = campaign?.cover_image_url ? mediaUrl(campaign.cover_image_url) : null;
    const initial = initialOf(campaign?.brand_name, campaign?.business_name, campaign?.title);

    // **Merged, so a caller's width wins.** Concatenated, `w-full` and a
    // caller's `w-24` were both on the element and the stylesheet's order
    // picked `w-full` — so the brand dashboard's thumbnail grew to the whole
    // row and pushed the brief's title, status and "changes requested" line
    // to zero width on every desktop.
    const frame = cn("relative w-full overflow-hidden border border-border", ratio, rounded, className);

    if (src && !broken) {
        return (
            // `media-frame` tints the reserved box, so one still loading reads
            // as a surface rather than a hole.
            <div className={`media-frame ${frame}`} data-testid={COVER.frame(id)}>
                <img
                    src={src}
                    alt=""
                    loading={priority ? "eager" : "lazy"}
                    decoding="async"
                    onError={() => {
                        setBroken(true);
                        onBroken?.();
                    }}
                    data-testid={COVER.image(id)}
                    className="absolute inset-0 h-full w-full object-cover"
                />
            </div>
        );
    }

    // No picture: the brand's initial on the plainest ground there is. It has
    // no `media-frame`, which would read as a photograph still on its way.
    return (
        <div className={cn(frame, "bg-muted")} data-testid={COVER.frame(id)}>
            <span
                aria-hidden="true"
                data-testid={COVER.fallback(id)}
                className="absolute inset-0 grid place-items-center text-h3 font-semibold leading-none text-muted-foreground"
            >
                {initial}
            </span>
        </div>
    );
}
