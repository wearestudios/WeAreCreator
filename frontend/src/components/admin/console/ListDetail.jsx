// A list to pick from, with what was picked open beside it.
//
// Below `lg` there is no beside: the same detail opens over the list, in the
// console's one panel, so a phone gets the same facts and the same buttons.
import React, { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";

import { mediaUrl } from "@/lib/api";
import { initialOf } from "@/lib/cover";
import useWide, { PAIR_QUERY } from "@/lib/useWide";
import { CALM, FOCUS } from "./tokens";

/** True where the detail has room to stand beside the list. */
export const usePair = () => useWide(PAIR_QUERY);

export function ListDetail({ children, detail, testid }) {
    return (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,2fr)_minmax(0,2.9fr)]">
            <div className="min-w-0">{children}</div>
            {detail && (
                <div
                    data-testid={testid}
                    className="app-card sticky top-5 max-h-[calc(100vh-2.5rem)] min-w-0 overflow-y-auto !p-0"
                >
                    {detail}
                </div>
            )}
        </div>
    );
}

/** A picture, or the first letter of whose it is. */
export function Thumb({ src, name, className = "h-14 w-14 rounded-lg md:h-[4.25rem] md:w-[4.25rem]" }) {
    const [broken, setBroken] = useState(false);
    const url = src && !broken ? mediaUrl(src) : null;
    return (
        <span
            className={`app-figure relative grid flex-none place-items-center overflow-hidden bg-muted text-h3 text-foreground ${className}`}
        >
            {url ? (
                <img
                    src={url}
                    alt=""
                    loading="lazy"
                    onError={() => setBroken(true)}
                    className="absolute inset-0 h-full w-full object-cover"
                />
            ) : (
                <span aria-hidden>{initialOf(name)}</span>
            )}
        </span>
    );
}

const R = 27;
const ROUND = 2 * Math.PI * R;

/** How many of how many, drawn round itself. */
export function Ring({ done, total, label }) {
    const share = total > 0 ? Math.min(1, done / total) : 0;
    return (
        <span
            role="img"
            aria-label={label || `${done} of ${total}`}
            className="relative grid h-[3.75rem] w-[3.75rem] flex-none place-items-center"
        >
            <svg viewBox="0 0 60 60" aria-hidden className="absolute inset-0 -rotate-90">
                <circle cx="30" cy="30" r={R} fill="none" strokeWidth="6" className="stroke-current opacity-15" />
                {share > 0 && (
                    <circle
                        cx="30"
                        cy="30"
                        r={R}
                        fill="none"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={`${share * ROUND} ${ROUND}`}
                        className="stroke-brand-red"
                    />
                )}
            </svg>
            <span aria-hidden className="text-meta font-semibold tabular-nums">
                {done}/{total}
            </span>
        </span>
    );
}

/** One row of a list of cards: picture, name, one line, one figure. */
export function PickCard({ src, name, title, sub, selected, end, round = false }) {
    return (
        <div className="flex items-center gap-4 p-3 pr-4">
            <Thumb
                src={src}
                name={name}
                className={round ? "h-14 w-14 rounded-pill" : undefined}
            />
            <div className="min-w-0 flex-1">
                <div className="app-name line-clamp-2">{title}</div>
                {sub && (
                    <div
                        className={`mt-1 truncate text-body ${
                            selected ? "text-background" : "text-muted-foreground"
                        }`}
                    >
                        {sub}
                    </div>
                )}
            </div>
            {end}
        </div>
    );
}

/** The picture at the head of a detail, with the name set over it. */
export function DetailHero({ src, over, title, children, className = "" }) {
    const [broken, setBroken] = useState(false);
    const url = src && !broken ? mediaUrl(src) : null;
    return (
        <div
            className={`relative isolate flex flex-col justify-end overflow-hidden bg-foreground p-[1.625rem] text-brand-white ${url ? "min-h-[16.25rem]" : "min-h-[9.5rem]"} ${className}`}
        >
            {url && (
                <>
                    <img
                        src={url}
                        alt=""
                        onError={() => setBroken(true)}
                        className="absolute inset-0 -z-20 h-full w-full object-cover"
                    />
                    <span aria-hidden className="shoot-shade absolute inset-0 -z-10" />
                </>
            )}
            {children}
            {over && <p className="text-body-lg font-medium">{over}</p>}
            <h2 className="app-figure text-balance text-[clamp(1.75rem,3vw,2.625rem)] leading-tight text-inherit">{title}</h2>
        </div>
    );
}

/** A figure and what it counts. `loud` is the one that matters most. */
export function StatBlock({ value, label, loud = false, testid }) {
    return (
        <div
            data-testid={testid}
            className={`min-w-0 flex-1 rounded-lg px-4 py-3.5 ${
                loud ? "bg-primary text-primary-foreground" : "bg-muted"
            }`}
        >
            <div className="app-figure truncate text-h3 leading-tight">{value}</div>
            <div className="mt-0.5 truncate text-body">{label}</div>
        </div>
    );
}

/**
 * Somebody on the list, and where they have got to.
 *
 * `ask` is the word on the red button when the next move is ours; `done` ticks
 * them off; anything else is a way in.
 */
export function PersonRow({ to, src, name, sub, ask, done, children, testid }) {
    return (
        <li data-testid={testid} className="flex items-center gap-3.5 border-t border-border py-2.5">
            <Link
                to={to}
                className={`group flex min-w-0 flex-1 items-center gap-3.5 rounded-lg ${CALM} ${FOCUS}`}
            >
                <Thumb src={src} name={name} className="h-[2.875rem] w-[2.875rem] rounded-pill !text-body-lg" />
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-lg font-semibold leading-snug">{name}</span>
                    {sub && <span className="block truncate text-meta text-muted-foreground">{sub}</span>}
                </span>
                {ask ? (
                    <span className="inline-flex h-11 flex-none items-center rounded-pill bg-primary px-5 text-body font-semibold text-primary-foreground group-hover:bg-primary/90">
                        {ask}
                    </span>
                ) : done ? (
                    <Check aria-label="Done" className="h-5 w-5 flex-none" />
                ) : (
                    <ArrowRight aria-hidden className="h-5 w-5 flex-none" />
                )}
            </Link>
            {children}
        </li>
    );
}

export default ListDetail;
