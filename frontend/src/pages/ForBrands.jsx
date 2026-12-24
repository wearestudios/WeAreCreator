// /for-brands: one reader, one ask. A photograph with the promise on it, an
// example shortlist, what it costs, what we promise, and what comes back.
//
// Every word is in `BRANDS` in `content/marketing.js`. The names and figures
// in the drawn shortlist and result are invented, and both say so.
import React from "react";

import { Card, Cta, PhotoCard, PhotoHero, ROW, SayCard } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { BRANDS_PAGE as IDS } from "@/constants/testIds";
import { ASK, BRANDS } from "@/content/marketing";
import { formatInr } from "@/lib/compensation";

function Shortlist({ label, note, rows }) {
    return (
        <Card as="section" testid={IDS.shortlist} className="flex-1 justify-between gap-6">
            <div className="flex items-baseline justify-between gap-4">
                <h2 className="app-name">{label}</h2>
                <p className="text-body text-muted-foreground">{note}</p>
            </div>
            <ul className="space-y-5">
                {rows.map((row, i) => (
                    <li key={row.name} data-testid={IDS.shortlistRow(i)} className="flex items-center gap-4">
                        <span
                            aria-hidden="true"
                            className="grid h-12 w-12 flex-none place-items-center rounded-pill bg-muted text-body-lg font-semibold"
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
        </Card>
    );
}

export default function ForBrands() {
    const { meta, hero, shortlist, free, promises, result } = BRANDS;
    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/for-brands">
            <div className={`${ROW} lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]`}>
                <PhotoHero
                    photo="auth-signup"
                    title={hero.title}
                    lead={hero.lead}
                    ask={ASK.postBrief}
                    askTestid={IDS.ctaTop}
                    testid={IDS.hero}
                />
                <div className={`${ROW} content-stretch lg:flex lg:flex-col`}>
                    <Shortlist {...shortlist} />
                    <Card as="section" testid={IDS.pricing} className="min-h-[11rem] justify-between gap-6">
                        <h2 className="site-h2">{free.title}</h2>
                        <p className="text-body-lg font-medium">{free.line}</p>
                    </Card>
                </div>
            </div>

            <ul data-testid={IDS.promises} className={`${ROW} md:grid-cols-3`}>
                {promises.map((p) => (
                    <SayCard key={p.key} title={p.title} line={p.line} testid={IDS.promise(p.key)} />
                ))}
            </ul>

            <section data-testid={IDS.report} className={`${ROW} lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]`}>
                <PhotoCard
                    photo="brands-full-room"
                    sizes="(min-width: 1024px) 60vw, 100vw"
                    className="min-h-[18rem] p-5 md:min-h-[26rem] md:p-9"
                >
                    <h2 className="site-h2 text-brand-white">{result.title}</h2>
                </PhotoCard>
                <Card className="justify-between gap-8">
                    <p className="text-body-lg text-muted-foreground">{result.label}</p>
                    <div>
                        <p className="app-figure text-[3.25rem] leading-none md:text-[4.5rem]">
                            {result.views.toLocaleString("en-IN")}
                        </p>
                        <p className="mt-2 text-body-lg font-medium">{result.line}</p>
                    </div>
                    <Cta ask={ASK.postBrief} look="black" testid={IDS.ctaBottom} />
                </Card>
            </section>
        </MarketingPage>
    );
}
