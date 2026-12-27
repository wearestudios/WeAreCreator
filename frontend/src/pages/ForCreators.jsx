// /for-creators: one reader, one ask. The promise in words, a photograph beside
// the whole of what we take from a fee, the protections, and the record.
//
// Every word is in `CREATORS` in `content/marketing.js`. A point whose claim is
// made by a feature behind a switch names it in `aiKey`, and is drawn only
// while that switch is on.
import React from "react";

import { Cta, PageHead, Panel, PhotoCard, Points, ROW } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { CREATORS_PAGE as IDS } from "@/constants/testIds";
import { ASK, CREATORS, aiLive } from "@/content/marketing";
import { formatInr } from "@/lib/compensation";

const Amount = ({ label, amount, testid, className }) => (
    <div data-testid={testid} className={className}>
        <p className="text-body-lg text-muted-foreground">{label}</p>
        <p className="app-figure mt-1.5 text-[2.75rem] leading-none md:text-[3.5rem]">{formatInr(amount)}</p>
    </div>
);

export default function ForCreators() {
    const { meta, hero, money, protections, record } = CREATORS;
    const shown = protections.filter((p) => !p.aiKey || aiLive(p.aiKey));
    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/for-creators">
            <PageHead title={hero.title} lead={hero.lead} testid={IDS.hero}>
                <Cta ask={ASK.joinFree} testid={IDS.ctaTop} />
            </PageHead>
            <div className={`${ROW} -mt-12 md:-mt-16 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]`}>
                <PhotoCard
                    photo="creators-on-shoot"
                    shade={false}
                    eager
                    sizes="(min-width: 1024px) 64vw, 100vw"
                    className="min-h-[15rem] md:min-h-[25rem]"
                />
                {/* The same figure twice is the point: nothing comes out. */}
                <Panel testid={IDS.money} className="justify-center">
                    <Amount label={money.agreed} amount={money.amount} className="border-b border-border pb-7" />
                    <Amount label={money.get} amount={money.amount} testid={IDS.moneyAmount} className="pt-7" />
                </Panel>
            </div>

            <Points
                points={shown}
                testid={IDS.protections}
                itemTestid={IDS.protection}
                className={shown.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}
            />

            <section data-testid={IDS.record} className={`${ROW} lg:grid-cols-2`}>
                <Panel as="div" className="justify-center">
                    <h2 className="site-h2">{record.title}</h2>
                    <p className="mt-3 max-w-md text-body-lg leading-snug text-muted-foreground">{record.line}</p>
                    <Cta ask={ASK.joinFree} look="black" testid={IDS.ctaBottom} className="mt-7" />
                </Panel>
                <PhotoCard
                    photo="auth-login"
                    shade={false}
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="min-h-[15rem] md:min-h-[22rem]"
                />
            </section>
        </MarketingPage>
    );
}
