// The public pages' footer: the logo, the copyright, and every page.
//
// A light panel with one hairline over it, because it is the end of the page
// and not a section of it.
//
// Clicks report themselves with `location: "footer"`, and the root carries
// `data-track-self` so `AnalyticsGate` does not count the same press twice.

import React from "react";
import { Link } from "react-router-dom";

import Logo from "@/components/brand/Logo";
import { FOCUS } from "@/components/app/AppPage";
import { FOOTER as IDS } from "@/constants/testIds";
import { WHATSAPP_HREF } from "@/content/marketing";
import { CONTACT_EMAIL, FOOTER_COLUMNS, copyrightYear } from "@/lib/siteNav";
import { STUDIO_NAME, STUDIO_URL } from "@/lib/studio";
import { EVENTS, track } from "@/lib/track";

const LINK = `inline-flex min-h-[2.75rem] items-center rounded-sm text-body-lg font-medium underline-offset-4 hover:underline ${FOCUS}`;

const report = (label, href) => () =>
    track(EVENTS.ctaClick, {
        location: "footer",
        label,
        // The number is in the address, and an analytics event is no place
        // for one.
        href: href === WHATSAPP_HREF ? "whatsapp" : href,
    });

/** `external` is an ordinary `<a>`: `/work` is served by the backend, and a
 * router link to it would be answered by this app's own 404. */
const FooterLink = ({ label, to, external, testid }) =>
    external ? (
        <a href={to} data-testid={testid} onClick={report(label, to)} className={LINK}>
            {label}
        </a>
    ) : (
        <Link to={to} data-testid={testid} onClick={report(label, to)} className={LINK}>
            {label}
        </Link>
    );

export function MarketingFooter() {
    return (
        <footer data-testid={IDS.root} data-track-self="" className="mx-auto w-full max-w-[96rem] px-3 pb-6 pt-10 md:px-7 md:pt-14">
            <div className="flex flex-wrap items-start justify-between gap-10 border-t border-border px-1 pt-9">
                <div>
                    <Link
                        to="/"
                        data-testid={IDS.wordmark}
                        onClick={report("Home", "/")}
                        className={`inline-flex rounded-sm ${FOCUS}`}
                    >
                        <Logo variant="horizontal" height={46} />
                    </Link>
                    <p data-testid={IDS.copyright} className="mt-4 text-body text-muted-foreground">
                        © {copyrightYear()}{" "}
                        {/* An unset address leaves the name as plain text: an
                            empty `href` is a link that reloads the page. */}
                        {STUDIO_URL ? (
                            <a
                                href={STUDIO_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={IDS.copyrightLink}
                                onClick={report(STUDIO_NAME, STUDIO_URL)}
                                className={`rounded-sm underline-offset-4 hover:underline ${FOCUS}`}
                            >
                                {STUDIO_NAME}
                            </a>
                        ) : (
                            STUDIO_NAME
                        )}
                    </p>
                </div>

                <nav aria-label="Footer" className="flex flex-wrap gap-x-14 gap-y-8 lg:gap-x-16">
                    {FOOTER_COLUMNS.map((column) => (
                        <div key={column.heading}>
                            <p className="text-body text-muted-foreground">{column.heading}</p>
                            <ul className="mt-1">
                                {column.links.map((link) => (
                                    <li key={link.to}>
                                        <FooterLink {...link} testid={IDS.link(link.to)} />
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    <div>
                        <p className="text-body text-muted-foreground">Talk to us</p>
                        <ul className="mt-1">
                            <li>
                                <FooterLink label="WhatsApp" to={WHATSAPP_HREF} external testid={IDS.whatsapp} />
                            </li>
                            <li>
                                <FooterLink label="Email" to={`mailto:${CONTACT_EMAIL}`} external testid={IDS.contact} />
                            </li>
                        </ul>
                    </div>
                </nav>
            </div>
        </footer>
    );
}

export default MarketingFooter;
