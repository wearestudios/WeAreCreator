// The frame every signed-in screen outside the console sits in, and the few
// shapes those screens share.
import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";

import { Navbar } from "@/components/Navbar";
import CampaignCover from "@/components/CampaignCover";
import { cn } from "@/lib/utils";

export const FOCUS =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** The one button to press on a screen. */
export const PRIMARY_BUTTON =
    "h-[3.25rem] w-full rounded-control bg-primary px-7 text-body-lg font-semibold text-primary-foreground hover:bg-primary/90";

/** The other button: black, for the way in to something. */
export const SECOND_BUTTON =
    "h-[3.25rem] rounded-control bg-foreground px-7 text-body-lg font-semibold text-background hover:bg-foreground/85";

/** A list switch: pills in a row, the chosen one black. */
export const PILL_TAB =
    "h-11 flex-none gap-2 rounded-control border border-line bg-card px-5 text-body font-medium text-foreground shadow-none transition-colors duration-150 data-[state=active]:border-foreground data-[state=active]:bg-foreground data-[state=active]:text-background data-[state=active]:shadow-none";

export default function AppPage({ testid, narrow = false, children }) {
    return (
        <div data-testid={testid} className="min-h-screen bg-background">
            <Navbar />
            <main
                className={cn(
                    "mx-auto px-4 pb-10 pt-2 md:px-7 md:pb-16 md:pt-4",
                    narrow ? "max-w-3xl" : "max-w-6xl",
                )}
            >
                {children}
            </main>
        </div>
    );
}

export const ErrorNote = ({ children, testid }) => (
    <p
        data-testid={testid}
        role="alert"
        className="rounded-lg bg-state-rejected-wash px-5 py-4 text-body text-state-rejected"
    >
        {children}
    </p>
);

/** Round black way back, beside the title of a screen reached from another. */
export const BackLink = ({ to, label = "Back", testid }) => (
    <Link
        to={to}
        data-testid={testid}
        aria-label={label}
        className={cn(
            "grid h-11 w-11 flex-none place-items-center rounded-control bg-foreground text-background transition-colors duration-150 hover:bg-foreground/85",
            FOCUS,
        )}
    >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
    </Link>
);

/** A figure that opens the list it counts. */
export const Tile = ({ to, label, value, note, testid, className }) => (
    <Link
        to={to}
        className={cn(
            "group flex min-h-[8.5rem] flex-col justify-between rounded-xl bg-card p-5 shadow-card transition-colors duration-150 hover:bg-muted",
            FOCUS,
            className,
        )}
    >
        <span className="flex items-center justify-between gap-2 text-body font-medium text-muted-foreground">
            {label}
            <ArrowUpRight className="h-5 w-5 flex-none text-foreground" aria-hidden="true" />
        </span>
        <span>
            <span
                data-testid={testid}
                className="app-figure block text-h1 leading-none md:text-[2.25rem]"
            >
                {value}
            </span>
            {note && <span className="mt-2 block text-meta text-muted-foreground">{note}</span>}
        </span>
    </Link>
);

/** One line of something: a picture or an icon, two lines of words, a way in. */
export const RowLink = ({ to, campaign, Icon, title, line, testid, urgent = false, count }) => (
    <Link
        to={to}
        data-testid={testid}
        className={cn(
            "flex min-h-[4.75rem] items-center gap-4 rounded-xl bg-card p-3 pr-5 shadow-card transition-colors duration-150 hover:bg-muted",
            FOCUS,
        )}
    >
        {campaign ? (
            <CampaignCover
                campaign={campaign}
                ratio="aspect-square"
                rounded="rounded-lg"
                className="w-14 flex-none border-0"
            />
        ) : (
            <span
                aria-hidden="true"
                className={cn(
                    "grid h-14 w-14 flex-none place-items-center rounded-lg",
                    urgent ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                )}
            >
                {Icon && <Icon className="h-5 w-5" />}
            </span>
        )}
        <span className="min-w-0 flex-1">
            <span className="block truncate text-body-lg font-semibold">{title}</span>
            {line && (
                <span className="mt-0.5 line-clamp-2 block text-meta text-muted-foreground">
                    {line}
                </span>
            )}
        </span>
        {count != null && <span className="app-figure text-h3">{count}</span>}
        <ArrowRight className="h-5 w-5 flex-none" aria-hidden="true" />
    </Link>
);
