// The home page: a photograph with the promise on it, a door for each side,
// the five steps, the two things we promise in writing, then the evidence.
//
// **The counted sections are absent below their own floors**, so a site with
// nothing to show is the short page and it grows a section at a time as the
// evidence becomes real. They come last because a section that turns out to
// have nothing in it closes up, and above the steps that moved the page under
// somebody already reading it. They are one lazy chunk, asked for once the browser
// is idle, because none of them is on the first screen.
//
// Every word is in `HOME` in `content/marketing.js` or in the counted
// sections' own `COPY`.
import React, { Suspense, lazy, useEffect } from "react";

import { Card, Cta, PhotoHero, ROW, RowTitle, SayCard } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { LANDING_PAGE as IDS } from "@/constants/testIds";
import { ASK, HOME } from "@/content/marketing";
import { retryImport } from "@/lib/lazyRoute";

const loadProof = () =>
    retryImport(() => import(/* webpackChunkName: "proof" */ "@/components/marketing/proofSections"));
const proofPart = (name) => lazy(() => loadProof().then((m) => ({ default: m[name] })));
const ProofStrip = proofPart("ProofStrip");
const CountedGeography = proofPart("CountedGeography");
const BrandWall = proofPart("BrandWall");
const CaseStudyStrip = proofPart("CaseStudyStrip");
const CreatorLeaderboard = proofPart("CreatorLeaderboard");

/**
 * `/how-it-works` lands on `/#how-it-works`. The browser scrolls to a hash on
 * a page it loaded itself, but not on one a client-side redirect drew after
 * it had already looked, so the page does it once on arrival.
 */
function useScrollToHash() {
    useEffect(() => {
        const id = window.location.hash.slice(1);
        if (!id) return;
        document.getElementById(id)?.scrollIntoView();
    }, []);
}

/** Fetched at idle rather than from a bare effect, which runs before the
 * headline has been painted and competes with it. */
function useIdleProofChunk() {
    useEffect(() => {
        const fetchProof = () => loadProof().catch(() => {});
        if (typeof window.requestIdleCallback === "function") {
            const id = window.requestIdleCallback(fetchProof, { timeout: 4000 });
            return () => window.cancelIdleCallback(id);
        }
        if (document.readyState === "complete") {
            fetchProof();
            return undefined;
        }
        window.addEventListener("load", fetchProof, { once: true });
        return () => window.removeEventListener("load", fetchProof);
    }, []);
}

const Door = ({ door, ask, testid, ctaTestid, className }) => (
    <Card as="section" testid={testid} className={`justify-between gap-8 ${className}`}>
        <div>
            <p className="text-body font-medium text-muted-foreground">{door.label}</p>
            <h2 className="site-h3 mt-3">{door.title}</h2>
        </div>
        <Cta ask={ask} look="black" arrow testid={ctaTestid} />
    </Card>
);

export default function Home() {
    useScrollToHash();
    useIdleProofChunk();
    const { meta, hero, doors, steps, promises, proof } = HOME;

    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/">
            <div className={`${ROW} lg:grid-cols-[2.1fr_1fr]`}>
                <PhotoHero photo="brands-full-room" title={hero.title} lead={hero.lead} testid={IDS.hero} />
                <div className={`${ROW} md:grid-cols-2 lg:grid-cols-1 lg:grid-rows-[1.25fr_1fr]`}>
                    <Door
                        door={doors.brands}
                        ask={ASK.postBrief}
                        testid={IDS.doorBrands}
                        ctaTestid={IDS.ctaBrand}
                        className="min-h-[16rem]"
                    />
                    <Door
                        door={doors.creators}
                        ask={ASK.joinFree}
                        testid={IDS.doorCreators}
                        ctaTestid={IDS.ctaCreator}
                        className="min-h-[14rem]"
                    />
                </div>
            </div>

            <section id="how-it-works" data-testid={IDS.steps} data-track-section="how-it-works" className="scroll-mt-20">
                <RowTitle className="mb-5 md:mb-7">{steps.title}</RowTitle>
                <ol className={`${ROW} sm:grid-cols-2 lg:grid-cols-5`}>
                    {steps.items.map(({ title, line }, i) => (
                        <Card
                            as="li"
                            key={title}
                            testid={IDS.step(i + 1)}
                            className="flex-row items-start gap-5 sm:min-h-[16rem] sm:flex-col sm:justify-between lg:min-h-[19rem]"
                        >
                            <span aria-hidden="true" className="app-figure w-9 shrink-0 text-[2.75rem] sm:w-auto sm:text-[4rem]">
                                {i + 1}
                            </span>
                            <div>
                                <h3 className="app-name md:text-2xl">{title}</h3>
                                <p className="mt-2 text-body-lg leading-snug text-muted-foreground">{line}</p>
                            </div>
                        </Card>
                    ))}
                </ol>
            </section>

            <ul data-testid={IDS.promises} data-track-section="promises" className={`${ROW} md:grid-cols-[1.4fr_1fr]`}>
                {promises.map(({ key, title, line }) => (
                    <SayCard key={key} title={title} line={line} testid={IDS.promise(key)} />
                ))}
            </ul>

            <Suspense fallback={null}>
                <ProofStrip>
                    <CountedGeography>
                        {(city) => <p className="text-body-lg font-medium">{proof.deepest(city)}</p>}
                    </CountedGeography>
                </ProofStrip>
                <BrandWall />
                <CaseStudyStrip />
                <CreatorLeaderboard />
            </Suspense>
        </MarketingPage>
    );
}
