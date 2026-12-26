// /about: who built this, reached from the footer only.
//
// It is the studio's story rather than the product's argument, so somebody
// weighing up the product is not sent away from it to read about us. That is
// why it is in `FOOTER_COLUMNS` and not in `MARKETING_LINKS`.
//
// Every word is in `ABOUT` in `content/marketing.js`, and every claim is one
// the site already makes. **No person is named and no client is named.**
import React from "react";

import { Cta, PageHead, PhotoCard } from "@/components/marketing/PublicParts";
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
            <PageHead
                title={hero.title}
                lead={
                    <>
                        <StudioName /> {hero.lead}
                    </>
                }
                testid={IDS.aboutHero}
            />
            <PhotoCard
                photo="creators-on-shoot"
                shade={false}
                eager
                sizes="100vw"
                className="-mt-12 min-h-[15rem] md:-mt-16 md:min-h-[28rem]"
            />
            <div className={"grid gap-10 md:grid-cols-2"}>
                <section data-testid={IDS.aboutStudio} className="border-t border-border pt-5">
                    <h2 className="site-h2">{studio.title}</h2>
                    <p className="mt-2 max-w-lg text-body-lg leading-snug text-muted-foreground">{studio.line}</p>
                </section>
                <section className="flex flex-col border-t border-border pt-5">
                    <h2 className="site-h2">{ask.title}</h2>
                    <Cta ask={ASK.chatWhatsapp} look="black" testid={IDS.aboutAsk} className="mt-4" />
                </section>
            </div>
        </MarketingPage>
    );
}
