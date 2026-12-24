// /for-creators: one reader, one ask. A photograph with the promise on it, the
// whole of what we take from a fee, the protections, and the record.
//
// Every word is in `CREATORS` in `content/marketing.js`. A card whose claim is
// made by a feature behind a switch names it in `aiKey`, and is drawn only
// while that switch is on.
import React from "react";

import { Card, Cta, PhotoCard, PhotoHero, ROW, SayCard } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { CREATORS_PAGE as IDS } from "@/constants/testIds";
import { ASK, CREATORS, aiLive } from "@/content/marketing";
import { formatInr } from "@/lib/compensation";

const Amount = ({ label, amount, testid }) => (
    <Card testid={testid} className="min-h-[10rem] flex-1 justify-between gap-6">
        <p className="text-body-lg text-muted-foreground">{label}</p>
        <p className="app-figure text-[3.25rem] leading-none md:text-[4.25rem]">{formatInr(amount)}</p>
    </Card>
);

export default function ForCreators() {
    const { meta, hero, money, protections, record } = CREATORS;
    const shown = protections.filter((p) => !p.aiKey || aiLive(p.aiKey));
    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/for-creators">
            <div className={`${ROW} lg:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]`}>
                <PhotoHero
                    photo="creators-on-shoot"
                    title={hero.title}
                    lead={hero.lead}
                    ask={ASK.joinFree}
                    askTestid={IDS.ctaTop}
                    testid={IDS.hero}
                />
                {/* The same figure twice is the point: nothing comes out. */}
                <section data-testid={IDS.money} className={`${ROW} lg:flex lg:flex-col`}>
                    <Amount label={money.agreed} amount={money.amount} />
                    <Amount label={money.get} amount={money.amount} testid={IDS.moneyAmount} />
                </section>
            </div>

            <ul
                data-testid={IDS.protections}
                className={`${ROW} ${shown.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}
            >
                {shown.map((p) => (
                    <SayCard key={p.key} title={p.title} line={p.line} testid={IDS.protection(p.key)} />
                ))}
            </ul>

            <section data-testid={IDS.record} className={`${ROW} lg:grid-cols-2`}>
                <Card className="min-h-[18rem] justify-between gap-8 md:min-h-[24rem] md:p-9">
                    <h2 className="site-h1 max-w-[9ch]">{record.title}</h2>
                    <div>
                        <p className="max-w-md text-body-lg font-medium leading-snug">{record.line}</p>
                        <Cta ask={ASK.joinFree} look="black" testid={IDS.ctaBottom} className="mt-6" />
                    </div>
                </Card>
                <PhotoCard
                    photo="auth-login"
                    shade={false}
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="min-h-[18rem] md:min-h-[24rem]"
                />
            </section>
        </MarketingPage>
    );
}
