// The campaign itself: its photograph, the five facts somebody opens the page
// to read, and what can be done to it.
//
// One without a photograph is the same card on plain ink, so the page does not
// lay out differently for it.
import React, { useState } from "react";

import { ADMIN_DETAIL as DIDS } from "@/constants/testIds";
import { mediaUrl } from "@/lib/api";

/** `facts` is [label, value, testid?]. A fact nobody has set says so. */
export default function CampaignPoster({ campaign, title, sub, status, facts, children }) {
    const [broken, setBroken] = useState(false);
    const src = campaign.cover_image_url && !broken ? mediaUrl(campaign.cover_image_url) : null;
    return (
        <section className="relative isolate flex min-w-0 flex-col justify-end overflow-hidden rounded-xl bg-scrim p-5 text-brand-white xl:min-h-[44rem]">
            {src && (
                // The picture keeps to the top of the card, so the facts below
                // it always sit on plain ink.
                <div className="absolute inset-x-0 top-0 -z-10 h-[24rem] xl:h-[30rem]">
                    <img
                        src={src}
                        alt=""
                        onError={() => setBroken(true)}
                        className="h-full w-full object-cover"
                    />
                    <span aria-hidden className="poster-shade absolute inset-0" />
                </div>
            )}
            <div className={src ? "pt-[12rem]" : "pt-10"}>
                <div className="mb-3 flex flex-wrap items-center gap-2">{status}</div>
                <h1 data-testid={DIDS.title} className="app-title text-balance text-inherit">
                    {title}
                </h1>
                <p className="mt-2 text-meta">{sub}</p>
                {campaign.reference && (
                    <p className="text-meta tabular-nums">{campaign.reference}</p>
                )}
            </div>
            <dl className="mt-5 divide-y divide-brand-white/20">
                {facts.map(([label, value, testid]) => (
                    <div key={label} className="flex items-baseline gap-4 py-2.5 text-meta">
                        <dt className="w-28 flex-none text-brand-white/80">{label}</dt>
                        <dd data-testid={testid} className="min-w-0 break-words font-semibold">
                            {value}
                        </dd>
                    </div>
                ))}
            </dl>
            <div className="mt-4 grid grid-cols-2 gap-2 text-foreground">{children}</div>
        </section>
    );
}
