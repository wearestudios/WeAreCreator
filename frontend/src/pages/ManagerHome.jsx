// Today, for the person running it.
//
// A manager opens this the night before a shoot or standing in the venue, so
// the screen is the next thing they do: one picture with one button, two
// counts, then what is waiting on them and what comes after.
import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { Phone } from "lucide-react";

import AppPage, { ErrorNote, FOCUS, PRIMARY_BUTTON, RowLink, SECOND_BUTTON } from "@/components/app/AppPage";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import { SafeSection } from "@/components/ErrorBoundary";
import CampaignRow, { bucket, whenLine } from "@/components/manager/CampaignRow";
import { AwaitingBand, awaitingTotal } from "@/components/manager/DayBands";
import QueueBanner from "@/components/manager/QueueBanner";
import useManagerDesk from "@/components/manager/useManagerDesk";
import { Skeleton } from "@/components/ui/skeleton";
import { MANAGER_HOME as IDS } from "@/constants/testIds";
import { cn } from "@/lib/utils";

const TILE = "flex min-h-[8.5rem] flex-col justify-between rounded-xl bg-card p-5 shadow-card";

/** The shoot this screen is about: today's, or the next one coming. */
function Lead({ campaign: c, today }) {
    const phone = today && c.on_site_contact ? String(c.on_site_contact).replace(/[^\d+]/g, "") : "";
    return (
        <BriefPhoto
            campaign={c}
            ratio="min-h-[23rem] lg:min-h-[30rem]"
            priority
            top={
                phone.length >= 8 ? (
                    <a
                        href={`tel:${phone}`}
                        data-testid={IDS.cardCall(c.id)}
                        aria-label={`Call the venue contact for ${c.title}`}
                        className={cn(
                            "grid h-12 w-12 place-items-center rounded-pill bg-card text-foreground transition-colors duration-150 hover:bg-muted",
                            FOCUS,
                        )}
                    >
                        <Phone className="h-5 w-5" aria-hidden="true" />
                    </a>
                ) : null
            }
        >
            <div data-testid={IDS.card(c.id)} data-today={today ? "true" : "false"}>
                <p data-testid={IDS.cardWhen(c.id)} className="text-body-lg">
                    {today ? whenLine(c) : `Next, ${whenLine(c)}`}
                </p>
                <h1 className="app-title mb-4 mt-1 !text-brand-white">
                    <Link to={`/manager/campaigns/${c.id}`} data-testid={IDS.cardOpen(c.id)}>
                        {c.title}
                    </Link>
                </h1>
                <Link
                    to={`/manager/campaigns/${c.id}${today ? "?mode=day-of" : ""}`}
                    data-testid={IDS.cardDayOf(c.id)}
                    className={cn(
                        "flex items-center justify-center",
                        today ? PRIMARY_BUTTON : `${SECOND_BUTTON} w-full bg-card text-foreground hover:bg-muted`,
                        FOCUS,
                    )}
                >
                    {today ? "Start check-in" : "Open"}
                </Link>
            </div>
        </BriefPhoto>
    );
}

function HomeSkeleton() {
    return (
        <div data-testid={IDS.skeleton} aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-[23rem] rounded-[1.75rem] lg:h-[30rem]" />
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                    <Skeleton className="h-[8.5rem] rounded-xl" />
                    <Skeleton className="h-[8.5rem] rounded-xl" />
                </div>
                <Skeleton className="h-[5.5rem] rounded-xl" />
            </div>
        </div>
    );
}

export default function ManagerHome() {
    const { rows, summary, error } = useManagerDesk();
    const groups = useMemo(() => bucket(rows || []), [rows]);

    if (rows === null) {
        return (
            <AppPage testid={IDS.page}>
                <LoadingAnnouncement>Loading your day…</LoadingAnnouncement>
                <HomeSkeleton />
            </AppPage>
        );
    }

    const line = [...groups.today, ...groups.upcoming];
    const [lead, ...rest] = line;
    const next = rest.slice(0, 4);
    const expected = Number(summary?.today?.expected || 0);
    const arrived = Number(summary?.today?.checked_in || 0);
    const waiting = awaitingTotal(summary?.awaiting);

    return (
        <AppPage testid={IDS.page}>
            <div className="space-y-4">
                <QueueBanner />
                {error && <ErrorNote testid={IDS.error}>{error}</ErrorNote>}

                {!lead ? (
                    !error && (
                        <div
                            data-testid={IDS.empty}
                            className="rounded-xl bg-card px-6 py-16 text-center shadow-card"
                        >
                            <h1 className="app-title">No upcoming campaigns</h1>
                            <p className="mx-auto mt-2 max-w-sm text-body text-muted-foreground">
                                We tell you as soon as a campaign is assigned to you.
                            </p>
                        </div>
                    )
                ) : (
                    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
                        <SafeSection name="manager-lead">
                            <Lead campaign={lead} today={groups.today.length > 0} />
                        </SafeSection>
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                                <div data-testid={IDS.dayBand} className={TILE}>
                                    <span className="text-body font-medium">Expected today</span>
                                    <span>
                                        <span
                                            data-testid={IDS.dayFigure("expected")}
                                            className="app-figure block text-h1 leading-none"
                                        >
                                            {expected}
                                        </span>
                                        {/* A fraction, not a percentage: "2 of 7"
                                            is read at a door, "29%" is worked out. */}
                                        {arrived > 0 && (
                                            <span className="mt-2 block text-meta text-muted-foreground">
                                                {arrived} checked in
                                            </span>
                                        )}
                                    </span>
                                </div>
                                <div className={cn(TILE, waiting > 0 && "bg-state-pending-wash")}>
                                    <span className="text-body font-medium">
                                        {waiting > 0 ? "Tasks" : "No open tasks"}
                                    </span>
                                    <span
                                        data-testid={waiting > 0 ? IDS.dayFigure("waiting") : IDS.awaitingClear}
                                        className="app-figure block text-h1 leading-none"
                                    >
                                        {waiting}
                                    </span>
                                </div>
                            </div>
                            <AwaitingBand
                                awaiting={summary?.awaiting}
                                campaigns={summary?.awaiting_campaigns}
                            />
                            {next.length > 0 && (
                                <SafeSection name="manager-next">
                                    <ul data-testid={IDS.upcomingSection} className="space-y-3">
                                        {next.map((c) => (
                                            <li key={c.id}>
                                                <CampaignRow campaign={c} />
                                            </li>
                                        ))}
                                    </ul>
                                </SafeSection>
                            )}
                            {rest.length > next.length && (
                                <RowLink to="/manager/campaigns" title="All campaigns" count={rows.length} />
                            )}
                        </div>
                    </div>
                )}
            </div>
        </AppPage>
    );
}
