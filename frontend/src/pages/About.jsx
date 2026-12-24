// /about: who built this, reached from the footer only.
//
// It is the studio's story rather than the product's argument, so somebody
// weighing up the product is not sent away from it to read about us. That is
// why it is in `FOOTER_COLUMNS` and not in `MARKETING_LINKS`.
//
// Every word is in `ABOUT` in `content/marketing.js`, and every claim is one
// the site already makes. **No person is named and no client is named.**
import React from "react";

import { Card, Cta, PhotoHero, ROW } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { MARKETING as IDS } from "@/constants/testIds";
import { ABOUT, ASK } from "@/content/marketing";
import { STUDIO_NAME, STUDIO_URL } from "@/lib/studio";

/** The studio's name, linking out when there is somewhere to link to. An
 * unset `STUDIO_URL` renders text: an `<a href="">` reloads the page. */
function StudioName() {
    if (!STUDIO_URL) return STUDIO_NAME;
    return (
        <a
            href={STUDIO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={IDS.aboutStudioLink}
            className="underline underline-offset-4"
        >
            {STUDIO_NAME}
        </a>
    );
}

export default function About() {
    const { meta, hero, studio, ask } = ABOUT;
    return (
        <MarketingPage testid={IDS.about} title={meta.title} description={meta.description} path="/about">
            <PhotoHero
                photo="creators-on-shoot"
                sizes="100vw"
                title={hero.title}
                lead={
                    <>
                        <StudioName /> {hero.lead}
                    </>
                }
                testid={IDS.aboutHero}
            />
            <div className={`${ROW} md:grid-cols-2`}>
                <Card as="section" testid={IDS.aboutStudio} className="min-h-[15rem] justify-between gap-8">
                    <h2 className="site-h2 max-w-[14ch]">{studio.title}</h2>
                    <p className="max-w-lg text-body-lg font-medium leading-snug">{studio.line}</p>
                </Card>
                <Card as="section" className="min-h-[15rem] justify-between gap-8">
                    <h2 className="site-h2 max-w-[14ch]">{ask.title}</h2>
                    <Cta ask={ASK.chatWhatsapp} look="black" testid={IDS.aboutAsk} />
                </Card>
            </div>
        </MarketingPage>
    );
}
