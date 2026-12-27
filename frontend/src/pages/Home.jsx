// The home page: the promise in words with a button for each side, one example
// campaign at each stage, how a campaign runs beside what we promise a
// creator, then the evidence.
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

import { Progress, PosterChip } from "@/components/app/Poster";
import { Cta, PageHead, Panel, PhotoCard, RowTitle } from "@/components/marketing/PublicParts";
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

/** Which photograph stands at each stage, in the order of `HOME.board`. */
const STAGE_PHOTOS = ["brands-full-room", "auth-login", "creators-on-shoot", "auth-signup"];

/** The board every running campaign stands on, with one invented campaign at
 * each stage. The photographs are square enough to sit two across on a phone. */
function Board({ stages, note }) {
    return (
        <section data-testid={IDS.board} className="-mt-12 md:-mt-16">
            <ul className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4">
                {stages.map((s, i) => (
                    <li
                        key={s.stage}
                        data-testid={IDS.stage(i + 1)}
                        className="flex min-w-0 flex-col rounded-xl bg-wash p-2 md:p-3"
                    >
                        <h2 className="app-name px-1.5 pb-2 pt-1 md:pb-3">{s.stage}</h2>
                        <PhotoCard
                            photo={STAGE_PHOTOS[i]}
                            sizes="(min-width: 1024px) 24vw, 48vw"
                            eager={i < 2}
                            className="min-h-[15rem] flex-1 rounded-lg p-3 text-brand-white md:min-h-[21rem] md:p-3.5"
                        >
                            <span className="absolute left-3 top-3 md:left-3.5 md:top-3.5">
                                <PosterChip tone={s.tone}>{s.chip}</PosterChip>
                            </span>
                            <p className="app-name leading-snug md:text-xl">{s.name}</p>
                            <p className="text-meta">{s.brand}</p>
                            <Progress bar={s.bar} onPhoto />
                        </PhotoCard>
                    </li>
                ))}
            </ul>
            <p className="mt-2.5 text-meta text-muted-foreground">{note}</p>
        </section>
    );
}

export default function Home() {
    useScrollToHash();
    useIdleProofChunk();
    const { meta, hero, board, steps, creators, promises, proof } = HOME;

    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/">
            <PageHead title={hero.title} lead={hero.lead} testid={IDS.hero}>
                <Cta ask={ASK.postBrief} testid={IDS.ctaBrand} />
                <Cta ask={ASK.joinFree} look="line" testid={IDS.ctaCreator} />
            </PageHead>
            <Board {...board} />

            <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
                <section
                    id="how-it-works"
                    data-testid={IDS.steps}
                    data-track-section="how-it-works"
                    className="scroll-mt-24"
                >
                    <RowTitle className="pb-5">{steps.title}</RowTitle>
                    <ol>
                        {steps.items.map(({ title, line }, i) => (
                            <li
                                key={title}
                                data-testid={IDS.step(i + 1)}
                                className="grid gap-x-6 gap-y-0.5 border-t border-border py-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-baseline"
                            >
                                <h3 className="app-name">{title}</h3>
                                <p className="text-body-lg leading-snug text-muted-foreground">{line}</p>
                            </li>
                        ))}
                    </ol>
                </section>

                <Panel testid={IDS.creators}>
                    <RowTitle className="pb-5">{creators}</RowTitle>
                    <ul data-testid={IDS.promises} data-track-section="promises">
                        {promises.map(({ key, title, line }) => (
                            <li key={key} data-testid={IDS.promise(key)} className="border-t border-border py-4">
                                <h3 className="app-name">{title}</h3>
                                <p className="mt-0.5 text-body-lg leading-snug">{line}</p>
                            </li>
                        ))}
                    </ul>
                </Panel>
            </div>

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
