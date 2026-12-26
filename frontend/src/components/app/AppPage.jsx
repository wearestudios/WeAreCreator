// The frame every signed-in screen outside the console sits in, and the few
// shapes those screens share.
import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { Navbar } from "@/components/Navbar";
import StageBar from "@/components/application/StageBar";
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

/** A list switch: words in a row, the chosen one black. */
export const PILL_TAB =
    "h-11 flex-none gap-1.5 rounded-control px-4 text-body font-medium text-muted-foreground shadow-none transition-colors duration-150 hover:bg-muted data-[state=active]:bg-foreground data-[state=active]:font-semibold data-[state=active]:text-background data-[state=active]:shadow-none";

export default function AppPage({ testid, narrow = false, children }) {
    return (
        <div data-testid={testid} className="min-h-screen bg-background">
            <Navbar />
            <main
                className={cn(
                    "mx-auto px-4 pb-10 pt-5 md:px-7 md:pb-16 md:pt-7",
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

/** The way back, beside the title of a screen reached from another. */
export const BackLink = ({ to, label = "Back", testid }) => (
    <Link
        to={to}
        data-testid={testid}
        aria-label={label}
        className={cn(
            "grid h-11 w-11 flex-none place-items-center rounded-control border border-line bg-card text-foreground transition-colors duration-150 hover:bg-muted",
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
            "group flex min-h-[6.5rem] flex-col justify-between gap-2 rounded-xl border border-border bg-card p-4 transition-colors duration-150 hover:bg-wash md:p-5",
            FOCUS,
            className,
        )}
    >
        <span className="text-meta text-muted-foreground">{label}</span>
        <span>
            <span
                data-testid={testid}
                className="app-figure block text-[1.625rem] leading-none md:text-[1.75rem]"
            >
                {value}
            </span>
            {note && <span className="mt-2 block text-meta text-muted-foreground">{note}</span>}
        </span>
    </Link>
);

/** One line of something: a picture or an icon, two lines of words, a way in. */
export const RowLink = ({ to, campaign, Icon, title, line, testid, urgent = false, count, stages }) => (
    <Link
        to={to}
        data-testid={testid}
        className={cn(
            "flex min-h-[4.75rem] items-center gap-4 rounded-xl border border-border bg-card p-3 pr-4 transition-colors duration-150 hover:bg-wash",
            FOCUS,
        )}
    >
        {campaign ? (
            <CampaignCover
                campaign={campaign}
                ratio="aspect-square"
                rounded="rounded-lg"
                className="w-12 flex-none border-0"
            />
        ) : (
            <span
                aria-hidden="true"
                className={cn(
                    "grid h-12 w-12 flex-none place-items-center rounded-lg",
                    urgent ? "bg-state-pending-wash text-state-pending" : "bg-muted text-foreground",
                )}
            >
                {Icon && <Icon className="h-5 w-5" />}
            </span>
        )}
        <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-semibold">{title}</span>
            {line && (
                <span className="mt-0.5 line-clamp-2 block text-meta text-muted-foreground">
                    {line}
                </span>
            )}
            {stages?.length > 0 && <StageBar stages={stages} brief className="mt-2.5" />}
        </span>
        {count != null && <span className="app-figure text-h3">{count}</span>}
        <ArrowRight className="h-4 w-4 flex-none text-muted-foreground" aria-hidden="true" />
    </Link>
);
