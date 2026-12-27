// The pieces every public page is built from: a photograph with words on it,
// a white card, and the two buttons.
//
// Layout only. Every word arrives from `content/marketing.js`.

import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import { photoSlot } from "@/content/photoSlots";
import { FOCUS } from "@/components/app/AppPage";
import { cn } from "@/lib/utils";

/** The grid every row of cards sits on: 16px apart, stacked on a phone. */
export const ROW = "grid gap-3 md:gap-4";

/** Red on a photograph, black on a white card. */
const LOOK = {
    red: "bg-primary text-primary-foreground hover:bg-primary/90",
    black: "bg-foreground text-background hover:bg-foreground/85",
};

export function Cta({ ask, look = "red", arrow = false, testid, className }) {
    const classes = cn(
        "inline-flex min-h-[3.25rem] items-center justify-center gap-2 self-start rounded-control px-7 text-body-lg font-semibold transition-colors duration-150",
        LOOK[look],
        FOCUS,
        className,
    );
    const inner = (
        <>
            {ask.label}
            {arrow && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
        </>
    );
    const shared = { "data-cta": ask.cta, "data-testid": testid, className: classes };
    return ask.href ? (
        <a href={ask.href} target="_blank" rel="noopener noreferrer" {...shared}>
            {inner}
        </a>
    ) : (
        <Link to={ask.to} {...shared}>
            {inner}
        </Link>
    );
}

/**
 * A photograph that fills its frame, darkened where words sit on it.
 *
 * The frame's size is the caller's, on the container, so a picture that never
 * arrives leaves a dark card with its words readable rather than a hole. The
 * ground under it is near-black for the same reason.
 *
 * `sizes` is stated by the caller because only the caller knows the frame.
 */
export function PhotoCard({ photo, sizes, eager = false, shade = true, testid, className, children }) {
    const { src, srcSet, alt, focal } = photoSlot(photo);
    return (
        <div
            data-testid={testid}
            className={cn(
                "relative isolate flex flex-col justify-end overflow-hidden rounded-xl bg-scrim",
                className,
            )}
        >
            <img
                src={src}
                srcSet={srcSet}
                sizes={sizes}
                alt={alt}
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                style={{ objectPosition: focal }}
                className="absolute inset-0 -z-10 h-full w-full object-cover"
            />
            {shade && <span aria-hidden="true" className="site-shade absolute inset-0 -z-10" />}
            {children}
        </div>
    );
}

/** The photograph a page opens on, with the headline over its foot. */
export function PhotoHero({
    photo,
    sizes = "(min-width: 1024px) 66vw, 100vw",
    title,
    lead,
    ask,
    askTestid,
    testid,
    className,
}) {
    return (
        <PhotoCard
            photo={photo}
            eager
            sizes={sizes}
            testid={testid}
            className={cn("min-h-[25.5rem] p-5 text-brand-white md:min-h-[34rem] md:p-9 lg:min-h-[42.5rem]", className)}
        >
            <h1 className="site-h1 max-w-[14ch] text-brand-white">{title}</h1>
            <p className="mt-3 max-w-xl text-body leading-relaxed md:mt-5 md:text-xl">{lead}</p>
            {ask && <Cta ask={ask} testid={askTestid} className="mt-5 md:mt-6" />}
        </PhotoCard>
    );
}

/** A white card. */
export const Card = ({ as: Tag = "div", testid, className, children }) => (
    <Tag data-testid={testid} className={cn("app-card flex flex-col md:p-7", className)}>
        {children}
    </Tag>
);

/** One title, and one line at the foot of the card. */
export const SayCard = ({ title, line, testid, className, as = "li", level = "h2" }) => {
    const Heading = level;
    return (
        <Card as={as} testid={testid} className={cn("min-h-[11rem] justify-between gap-8 md:min-h-[17rem]", className)}>
            <Heading className="site-h3 max-w-[16ch]">{title}</Heading>
            <p className="max-w-[34rem] text-body-lg font-medium leading-snug">{line}</p>
        </Card>
    );
};

/** A row's heading, for a section that is a list of cards. */
export const RowTitle = ({ children, line, className }) => (
    <div className={cn("px-1 pt-10 md:pt-14", className)}>
        <h2 className="site-h2">{children}</h2>
        {line && <p className="mt-3 max-w-2xl text-body-lg text-muted-foreground">{line}</p>}
    </div>
);
