// What the campaigns did: everything together, then one card each.
import React from "react";
import { Link } from "react-router-dom";
import { BarChart3 } from "lucide-react";

import { SafeSection } from "@/components/ErrorBoundary";
import AppPage, { ErrorNote, FOCUS } from "@/components/app/AppPage";
import { BrandAnalyticsSummary } from "@/components/brand/CampaignAnalytics";
import useBrandDashboard from "@/components/brand/useBrandDashboard";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import Settle from "@/components/motion/Settle";
import { Skeleton } from "@/components/ui/skeleton";
import { BRAND_RESULTS as IDS } from "@/constants/testIds";
import { cn } from "@/lib/utils";

/** Past the point where a post can exist. */
const STARTED = ["in_progress", "completed", "closed"];

export default function BrandResults() {
    const { data, error } = useBrandDashboard();
    const latest = data?.home?.last_results?.campaign_id;
    const campaigns = (data?.campaigns || [])
        .filter((c) => c.id === latest || (STARTED.includes(c.status) && c.filled_slots > 0))
        .sort((a, b) => (b.id === latest) - (a.id === latest));

    return (
        <AppPage testid={IDS.page}>
            <h1 className="app-title">Results</h1>

            <div className="mt-5 space-y-8">
                {!data && !error && (
                    <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {[0, 1, 2].map((i) => (
                            <Skeleton key={i} className="aspect-[5/4] rounded-[1.75rem]" />
                        ))}
                    </div>
                )}
                {error && !data && <ErrorNote>{error}</ErrorNote>}

                {campaigns.length > 0 && (
                    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {campaigns.map((c, i) => (
                            <Settle as="li" key={c.id} index={i}>
                                <Link
                                    to={`/brand/campaigns/${c.id}/results`}
                                    data-testid={IDS.campaign(c.id)}
                                    className={cn("block rounded-[1.75rem]", FOCUS)}
                                >
                                    <BriefPhoto campaign={c} when={c.id === latest ? "Latest" : null}>
                                        <p className="text-h3 font-bold leading-tight">{c.title}</p>
                                        <p className="mt-1 text-body">
                                            {c.filled_slots} {c.filled_slots === 1 ? "creator" : "creators"}
                                        </p>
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
                        <BarChart3 className="h-7 w-7" aria-hidden="true" />
                        <p className="app-name">No results yet</p>
                        <p className="max-w-md text-body text-muted-foreground">
                            Views, shares and what each creator did show up here once posts are live.
                        </p>
                    </div>
                )}

                <SafeSection name="BrandAnalyticsSummary" label="your results">
                    <BrandAnalyticsSummary />
                </SafeSection>
            </div>
        </AppPage>
    );
}
