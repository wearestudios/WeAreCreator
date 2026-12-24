// The people on this brand's own briefs, one campaign at a time.
//
// There is no roster to browse. With one campaign there is nothing to choose,
// so this opens it; with several, whoever is waiting for a yes comes first.
import React from "react";
import { Link, Navigate } from "react-router-dom";
import { Users } from "lucide-react";

import AppPage, { ErrorNote, FOCUS, PRIMARY_BUTTON } from "@/components/app/AppPage";
import useBrandDashboard from "@/components/brand/useBrandDashboard";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import Settle from "@/components/motion/Settle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BRAND_SHORTLIST as IDS } from "@/constants/testIds";
import { cn } from "@/lib/utils";

const RUNNING = ["open", "upcoming", "in_progress", "paused"];

const needsYou = (c) => c.awaiting_decision || 0;

const line = (c) => {
    const waiting = needsYou(c);
    if (waiting > 0) return `${waiting} waiting for you`;
    if (c.applicant_count > 0) {
        return `${c.applicant_count} ${c.applicant_count === 1 ? "creator" : "creators"}`;
    }
    return "We're still choosing";
};

export default function BrandShortlist() {
    const { data, error } = useBrandDashboard();

    const campaigns = (data?.campaigns || [])
        .filter((c) => RUNNING.includes(c.status) || c.applicant_count > 0)
        .sort(
            (a, b) =>
                needsYou(b) - needsYou(a) ||
                RUNNING.includes(b.status) - RUNNING.includes(a.status) ||
                (b.applicant_count || 0) - (a.applicant_count || 0),
        );

    if (campaigns.length === 1) {
        return <Navigate to={`/brand/campaigns/${campaigns[0].id}/applicants`} replace />;
    }

    return (
        <AppPage testid={IDS.page}>
            <h1 className="app-title">Shortlist</h1>
            <p className="mt-2 max-w-2xl text-body-lg text-muted-foreground">
                The creators on each of your campaigns. We check every one before you see them.
            </p>

            <div className="mt-6">
                {!data && !error && (
                    <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {[0, 1, 2].map((i) => (
                            <Skeleton key={i} className="aspect-[5/4] rounded-[1.75rem]" />
                        ))}
                    </div>
                )}
                {error && !data && <ErrorNote>{error}</ErrorNote>}
                {campaigns.length > 1 && (
                    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {campaigns.map((c, i) => (
                            <Settle as="li" key={c.id} index={i}>
                                <Link
                                    to={`/brand/campaigns/${c.id}/applicants`}
                                    data-testid={IDS.campaign(c.id)}
                                    className={cn("block rounded-[1.75rem]", FOCUS)}
                                >
                                    <BriefPhoto
                                        campaign={c}
                                        when={`${c.filled_slots ?? 0} of ${c.creators_needed} confirmed`}
                                        top={
                                            needsYou(c) > 0 ? (
                                                <span className="rounded-pill bg-primary px-3.5 py-2 text-meta font-semibold text-primary-foreground">
                                                    {line(c)}
                                                </span>
                                            ) : null
                                        }
                                    >
                                        <p className="text-h3 font-bold leading-tight">{c.title}</p>
                                        {needsYou(c) === 0 && <p className="mt-1 text-body">{line(c)}</p>}
                                    </BriefPhoto>
                                </Link>
                            </Settle>
                        ))}
                    </ul>
                )}
                {data && campaigns.length === 0 && (
                    <div
                        data-testid={IDS.empty}
                        className="flex flex-col items-center gap-3 rounded-xl bg-card px-6 py-16 text-center shadow-card"
                    >
                        <Users className="h-7 w-7" aria-hidden="true" />
                        <p className="app-name">Nobody here yet</p>
                        <p className="max-w-md text-body text-muted-foreground">
                            Post a brief and the creators we pick for it land here.
                        </p>
                        <Button asChild className={cn(PRIMARY_BUTTON, "mt-3 w-auto")}>
                            <Link to="/campaigns/new">Post a brief</Link>
                        </Button>
                    </div>
                )}
            </div>
        </AppPage>
    );
}
