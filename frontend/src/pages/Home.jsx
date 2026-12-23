// The home page. The hero slider, the evidence, how it works, and the footer:
//
//   - the hero slider — the deal (the page's only h1), the problem, the
//     shoot and, while any AI switch is on, what the AI does; the two asks
//     and the quiet line under them stay put whichever slide is showing
//     (`components/marketing/HeroSlider.jsx`)
//   - the counted strip — verified creators, open briefs, cities and the
//     city the network is deepest in, all four from `GET /public/proof` and
//     all four behind one floor (`ProofStrip`, `CountedGeography`)
//   - the brand wall — logos of businesses that have finished a campaign
//     here, with their written permission and an admin's approval
//   - the case studies — three published write-ups of campaigns we ran
//   - how it works — the process spine: five steps a side, brands or
//     creators, on a navy band, then the feature row
//     (`components/marketing/ProcessSpine.jsx`)
//   - the creators — a row of people the work keeps coming back to, ranked
//     on how they deliver and never on what they charge
//
// **The four counted sections are evidence, and the order is the order a
// sceptical brand reads in**: the figures say there is an operation, the
// logos say businesses like theirs use it, the write-ups say it works, and
// the creators say who would shoot it. Each one is absent below its own
// floor rather than short — so on a deployment with nothing to show, this
// page is the two sections it was cut to, and it grows a section at a time
// as the evidence becomes real. That is the whole reason they can be here
// without the page making a claim it cannot back.
//
// **They cost the first paint nothing.** They sit below the fold at every
// width and between them they import framer-motion, which is 36KB gzip in
// front of a page whose LCP is its h1 — the one regression this page is
// measured against. So they are one lazy chunk, asked for at idle, exactly
// the arrangement the slider uses for slides B–D.
//
// **The grounds alternate and nothing shares one.** page, tint, page, tint,
// navy, page, then the navy footer. The spine used to sit straight on the
// footer and both were navy — the one deliberate same-ground pair on this
// site — and the creators' row between them ends it, so home now has none.
//
// **Every word is in `HOME` in `content/marketing.js`** or in the counted
// sections' own `COPY`; this file is layout. **No real business is named
// here by us**: the only names we write are the invented ones inside the
// drawn product UI, and every real one on the wall or in a write-up is on
// the page because the business said it could be.
import React, { Suspense, lazy, useEffect } from "react";

import HeroSlider from "@/components/marketing/HeroSlider";
import ProcessSpine from "@/components/marketing/ProcessSpine";
import { MarketingPage } from "@/components/marketing/Sections";
import StickyCta from "@/components/marketing/StickyCta";
import { LANDING_PAGE as IDS } from "@/constants/testIds";
import { ASK, HOME, aiLive } from "@/content/marketing";
import { retryImport } from "@/lib/lazyRoute";

/**
 * The evidence sections, in one chunk. `retryImport` because a chunk that
 * loses a race with a lift must not take a section off the page for good —
 * the same reader the route boundary has.
 */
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
 * a page it loaded itself, but not on one a client-side redirect rendered
 * after it had already looked, so the page does it once on arrival.
 */
function useScrollToHash() {
    useEffect(() => {
        const id = window.location.hash.slice(1);
        if (!id) return;
        const el = document.getElementById(id);
        if (el) el.scrollIntoView();
    }, []);
}

/**
 * Ask for the evidence chunk once the browser is idle, never from a bare
 * effect: an effect runs before the LCP is recorded, and the slider measured
 * that costing the h1 157ms. `requestIdleCallback` where it exists, `load`
 * where it does not — the slider's fallback, for the browsers that are the
 * reason it has one.
 */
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

export default function Home() {
    const { meta: plainMeta } = HOME;
    useScrollToHash();
    useIdleProofChunk();
    // The AI features that are on, read through `aiLive` per feature, never
    // from the switch object. Any one puts the AI slide in the slider.
    const aiCards = HOME.ai.cards.filter((card) => aiLive(card.key));
    // "AI-powered" — the badge, the deal's lead, the AI tab and the page's
    // title — is claimed only when two features are live.
    const aiPowered = aiCards.length >= 2;
    const meta = aiPowered
        ? { title: plainMeta.aiTitle, description: plainMeta.aiDescription }
        : plainMeta;
    return (
        <MarketingPage testid={IDS.page} title={meta.title} description={meta.description} path="/">
            <HeroSlider aiCards={aiCards} aiPowered={aiPowered} />
            {/* **`null` while the chunk is in flight, not a reserved box.**
                Every one of these holds its own shape from first paint and
                says in its own file why — the shape is the content's, so a
                height guessed out here would be wrong at every width between
                the breakpoints. What is left is the chunk's own arrival, and
                it is asked for at idle before anybody has scrolled. */}
            <Suspense fallback={null}>
                <ProofStrip ground="tint">
                    <CountedGeography>
                        {(city) => (
                            <p className="mt-6 text-center text-meta text-muted-foreground">
                                {HOME.proof.deepest(city)}
                            </p>
                        )}
                    </CountedGeography>
                </ProofStrip>
                <BrandWall ground="page" />
                <CaseStudyStrip ground="tint" />
            </Suspense>
            <ProcessSpine id="how-it-works" />
            <Suspense fallback={null}>
                <CreatorLeaderboard ground="page" />
            </Suspense>
            <StickyCta ask={ASK.postBrief} heroId="hero" />
        </MarketingPage>
    );
}
