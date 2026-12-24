// Three campaigns we ran, on the home page.
//
// The cards are plain `<a>`: `/work` and `/work/:slug` are served by the
// backend, and a router link to them would be answered by this app's own 404.
import React from "react";
import { ArrowRight } from "lucide-react";

import { Absent, Evidence } from "@/components/marketing/Evidence";
import { Skeleton } from "@/components/ui/skeleton";
import { FOCUS } from "@/components/app/AppPage";
import { MARKETING as IDS } from "@/constants/testIds";
import useNear from "@/lib/useNear";
import usePublicList from "@/lib/usePublicList";
import { WORK_PATH } from "@/lib/siteNav";

const COPY = {
    title: "Campaigns we ran, start to finish",
    all: "See all our work",
};

const FEATURED = 3;

/** Three or none: a shelf of one advertises an operation that has run one
 * campaign. It is a rule about this page, so it lives here and not in the
 * endpoint, whose job is to say what is published. */
const FLOOR = 3;

const TILE = "relative isolate flex min-h-[21rem] flex-1 flex-col justify-end overflow-hidden rounded-xl md:min-h-[26rem]";

const CaseStudyCard = ({ study }) => (
    <li className="flex">
        <a
            href={`${WORK_PATH}/${study.slug}`}
            data-testid={IDS.caseStudyCard(study.slug)}
            className={`${TILE} bg-scrim p-6 text-brand-white ${FOCUS}`}
        >
            {study.hero_image_url && (
                <img
                    src={study.hero_image_url}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 -z-10 h-full w-full object-cover"
                />
            )}
            <span aria-hidden="true" className="site-shade absolute inset-0 -z-10" />
            <p className="text-body font-medium">
                {[study.brand_name, study.city].filter(Boolean).join(", ")}
            </p>
            <h3 className="mt-1 text-2xl font-semibold leading-tight">{study.title}</h3>
            {study.headline_result && (
                <p data-testid={IDS.caseStudyResult(study.slug)} className="mt-3 text-body-lg font-semibold">
                    {study.headline_result}
                </p>
            )}
        </a>
    </li>
);

export default function CaseStudyStrip() {
    const [anchor, near] = useNear();
    const studies = usePublicList("/public/case-studies", "case_studies", { when: near, limit: FEATURED });

    // Nothing before it is asked for, or a visitor who never scrolls this far
    // is left with a page of grey boxes.
    if (!near || (studies && studies.length < FLOOR)) return <Absent ref={anchor} />;

    const loading = !studies;

    return (
        <Evidence
            ref={anchor}
            testid={IDS.caseStudyStrip}
            track="case-studies"
            loading={loading}
            title={COPY.title}
        >
            <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
                {loading
                    ? Array.from({ length: FEATURED }).map((_, i) => (
                          <li key={i} className="flex">
                              <Skeleton className={TILE} />
                          </li>
                      ))
                    : studies.slice(0, FEATURED).map((s) => <CaseStudyCard key={s.slug} study={s} />)}
            </ul>
            <a
                href={WORK_PATH}
                data-testid={IDS.caseStudyAll}
                className={`mt-4 inline-flex min-h-[2.75rem] items-center gap-2 rounded-sm px-1 text-body-lg font-semibold underline-offset-4 hover:underline ${FOCUS}`}
            >
                {COPY.all}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
        </Evidence>
    );
}
