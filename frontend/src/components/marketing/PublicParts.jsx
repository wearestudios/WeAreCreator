// The pieces every public page is built from: the headline a page opens on, a
// photograph, a grey panel, a ruled list and the buttons.
//
// Layout only. Every word arrives from `content/marketing.js`.

import React from "react";
import { Link } from "react-router-dom";

import { photoSlot } from "@/content/photoSlots";
import { FOCUS } from "@/components/app/AppPage";
import { cn } from "@/lib/utils";

/** The grid a row sits on: 16px apart, stacked on a phone. */
export const ROW = "grid gap-3 md:gap-4";

/** Red is the page's one main button. A second one beside it is outlined, and
 * the same ask further down the page is black. */
const LOOK = {
    red: "bg-primary text-primary-foreground hover:bg-primary/90",
    black: "bg-foreground text-background hover:bg-foreground/85",
    line: "border border-line bg-card text-foreground hover:bg-wash",
};

export function Cta({ ask, look = "red", testid, className }) {
    const classes = cn(
        "inline-flex min-h-[3.125rem] items-center justify-center self-start rounded-control px-5 text-body font-semibold transition-colors duration-150",
        LOOK[look],
        FOCUS,
        className,
    );
    const shared = { "data-cta": ask.cta, "data-testid": testid, className: classes };
    return ask.href ? (
        <a href={ask.href} target="_blank" rel="noopener noreferrer" {...shared}>
            {ask.label}
        </a>
    ) : (
        <Link to={ask.to} {...shared}>
            {ask.label}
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

/**
 * What a page opens on: the headline in ink on the white page, with the line
 * and the buttons beside it on a laptop and under it on a phone. Whatever is
 * photographed comes below, so the words never compete with a picture.
 */
export const PageHead = ({ title, lead, testid, children }) => (
    <div
        data-testid={testid}
        className="grid gap-x-16 gap-y-5 pb-8 pt-9 md:pb-10 md:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-end"
    >
        <h1 className="site-h1 max-w-[15ch]">{title}</h1>
        {(lead || children) && (
            <div>
                {lead && <p className="max-w-xl text-body-lg leading-relaxed md:text-lg">{lead}</p>}
                {children && <div className="mt-5 flex flex-wrap gap-2.5">{children}</div>}
            </div>
        )}
    </div>
);

/** A quiet grey ground for the one thing on a row that is not a photograph. */
export const Panel = ({ as: Tag = "section", testid, className, children }) => (
    <Tag data-testid={testid} className={cn("flex flex-col rounded-xl bg-wash p-5 md:p-8", className)}>
        {children}
    </Tag>
);

/** Things we say, side by side: a title with its line directly under it, and
 * one rule over each. `points` are `{ key, title, line }`. */
export const Points = ({ points, testid, itemTestid, className }) => (
    <ul data-testid={testid} className={cn("grid gap-x-8 md:gap-x-10", className)}>
        {points.map(({ key, title, line }) => (
            <li key={key} data-testid={itemTestid?.(key)} className="border-t border-border py-5 md:pb-2">
                <h2 className="site-h3">{title}</h2>
                <p className="mt-1.5 max-w-[34rem] text-body-lg leading-snug text-muted-foreground">{line}</p>
            </li>
        ))}
    </ul>
);

/** A row's heading. */
export const RowTitle = ({ children, line, className }) => (
    <div className={className}>
        <h2 className="site-h2">{children}</h2>
        {line && <p className="mt-2 max-w-2xl text-body-lg text-muted-foreground">{line}</p>}
    </div>
);
