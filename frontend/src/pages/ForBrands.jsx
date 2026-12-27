// /for-brands: one reader, one ask. The promise in words, a photograph beside
// an example shortlist, what it costs and what we promise, and what comes back.
//
// Every word is in `BRANDS` in `content/marketing.js`. The names and figures
// in the drawn shortlist and result are invented, and both say so.
import React from "react";

import { Cta, PageHead, Panel, PhotoCard, Points, ROW } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { BRANDS_PAGE as IDS } from "@/constants/testIds";
import { ASK, BRANDS } from "@/content/marketing";
import { formatInr } from "@/lib/compensation";

function Shortlist({ label, note, rows }) {
    return (
        <Panel testid={IDS.shortlist}>
            <div className="flex items-baseline justify-between gap-4">
                <h2 className="app-name">{label}</h2>
                <p className="text-body text-muted-foreground">{note}</p>
            </div>
            <ul className="mt-5">
                {rows.map((row, i) => (
                    <li key={row.name} data-testid={IDS.shortlistRow(i)} className="flex items-center gap-4 border-t border-border py-4">
                        <span
                            aria-hidden="true"
                            className="grid h-12 w-12 flex-none place-items-center rounded-full bg-card text-body-lg font-semibold"
                        >
                            {row.name[0]}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-body-lg font-semibold">{row.name}</span>
                            <span className="block text-body text-muted-foreground">{row.detail}</span>
                        </span>
                        <span className="text-body-lg font-semibold">{formatInr(row.fee)}</span>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

export default function ForBrands() {
    const { meta, hero, shortlist, free, promises, result } = BRANDS;
    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/for-brands">
            <PageHead title={hero.title} lead={hero.lead} testid={IDS.hero}>
                <Cta ask={ASK.postBrief} testid={IDS.ctaTop} />
            </PageHead>
            <div className={`${ROW} -mt-12 md:-mt-16 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]`}>
                <PhotoCard
                    photo="auth-signup"
                    shade={false}
                    eager
                    sizes="(min-width: 1024px) 64vw, 100vw"
                    className="min-h-[15rem] md:min-h-[25rem]"
                />
                <Shortlist {...shortlist} />
            </div>

            <Points
                points={[free, ...promises]}
                testid={IDS.promises}
                itemTestid={(key) => (key === free.key ? IDS.pricing : IDS.promise(key))}
                className="md:grid-cols-2 xl:grid-cols-4"
            />

            <section data-testid={IDS.report} className={`${ROW} lg:grid-cols-2`}>
                <PhotoCard
                    photo="brands-full-room"
                    shade={false}
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="min-h-[15rem] md:min-h-[22rem]"
                />
                <Panel as="div" className="justify-center">
                    <h2 className="site-h2">{result.title}</h2>
                    <p className="mt-6 text-body text-muted-foreground">{result.label}</p>
                    <p className="app-figure mt-1 text-[2.75rem] leading-none md:text-[3.5rem]">
                        {result.views.toLocaleString("en-IN")}
                    </p>
                    <p className="mt-1.5 text-body-lg">{result.line}</p>
                    <Cta ask={ASK.postBrief} look="black" testid={IDS.ctaBottom} className="mt-7" />
                </Panel>
            </section>
        </MarketingPage>
    );
}
