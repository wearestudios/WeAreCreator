// The 404.
//
// The catch-all used to be `<Navigate to="/" replace />`, which is worse than
// it looks: a mistyped URL, a link from an old post, or a brief that has since
// closed all landed on the front page with no explanation, and the visitor's
// evidence was that they had been *moved* rather than that anything was wrong.
// A shared link that quietly becomes the home page is indistinguishable from a
// shared link that worked.
//
// So: say what happened, and offer the two places somebody who got here
// actually wanted. Deliberately not a bare "404" — the number is for us.
import React from "react";
import { Link, useLocation } from "react-router-dom";

import { FOCUS } from "@/components/app/AppPage";
import { Card, PhotoCard, ROW } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { MARKETING as IDS } from "@/constants/testIds";
import { NOT_FOUND } from "@/content/marketing";

const BUTTON = `inline-flex min-h-[3.25rem] items-center rounded-control px-7 text-body-lg font-semibold transition-colors duration-150 ${FOCUS}`;

export default function NotFound() {
    const { pathname } = useLocation();
    return (
        <MarketingPage
            testid={IDS.notFound}
            title="Page not found"
            description="That page does not exist, or it has moved."
            path={pathname}
        >
            <div className={`${ROW} md:grid-cols-2`}>
                <Card className="min-h-[22rem] justify-between gap-10 md:min-h-[36rem] md:p-9">
                    <div>
                        <h1 className="site-h1 max-w-[9ch]">{NOT_FOUND.title}</h1>
                        <p className="mt-4 max-w-md text-body-lg text-muted-foreground md:text-xl">
                            {NOT_FOUND.line}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                        <Link
                            to="/campaigns"
                            data-testid="not-found-link-campaigns"
                            className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary/90`}
                        >
                            View live campaigns
                        </Link>
                        <Link
                            to="/"
                            data-testid="not-found-link-home"
                            className={`${BUTTON} bg-muted hover:bg-border`}
                        >
                            Go home
                        </Link>
                    </div>
                </Card>
                <PhotoCard
                    photo="not-found"
                    shade={false}
                    eager
                    sizes="(min-width: 768px) 50vw, 100vw"
                    className="min-h-[18rem]"
                />
            </div>
        </MarketingPage>
    );
}
