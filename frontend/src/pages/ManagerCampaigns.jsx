// Every campaign this manager runs: the ones coming, and the ones done.
//
// Finished ones stay reachable, because performance is recorded days after the
// shoot. Which list, and which waiting row it was narrowed to, live in the URL.
import React, { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { X } from "lucide-react";

import AppPage, { ErrorNote, FOCUS } from "@/components/app/AppPage";
import { ListEmptyState } from "@/components/data/DenseView";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import CampaignRow, { bucket } from "@/components/manager/CampaignRow";
import { AWAITING_ROWS } from "@/components/manager/DayBands";
import useManagerDesk from "@/components/manager/useManagerDesk";
import { Skeleton } from "@/components/ui/skeleton";
import { MANAGER_HOME as IDS } from "@/constants/testIds";
import { cn } from "@/lib/utils";

const LISTS = [
    { key: "coming", label: "Upcoming" },
    { key: "done", label: "Completed" },
];

export default function ManagerCampaigns() {
    const { rows, summary, error } = useManagerDesk();
    const [params, setParams] = useSearchParams();
    const list = params.get("list") === "done" ? "done" : "coming";
    const waitingRow = AWAITING_ROWS.find((r) => r.key === params.get("waiting")) || null;

    // The server names the campaigns behind each count, so the narrowing is its
    // answer rather than this page working out which one holds a draft.
    const visible = useMemo(() => {
        if (!waitingRow) return rows || [];
        const ids = new Set(summary?.awaiting_campaigns?.[waitingRow.key] || []);
        return (rows || []).filter((c) => ids.has(c.id));
    }, [rows, summary, waitingRow]);

    const groups = useMemo(() => bucket(visible), [visible]);
    const coming = [...groups.today, ...groups.upcoming];
    const shown = waitingRow ? [...coming, ...groups.past] : list === "done" ? groups.past : coming;
    const counts = { coming: coming.length, done: groups.past.length };

    const pick = (key) => setParams(key === "coming" ? {} : { list: key }, { replace: true });

    return (
        <AppPage testid={IDS.listPage}>
            <h1 className="app-title mb-5">Campaigns</h1>
            {error && <ErrorNote testid={IDS.error}>{error}</ErrorNote>}

            {waitingRow ? (
                <button
                    type="button"
                    onClick={() => setParams({}, { replace: true })}
                    data-testid={IDS.waitingClear}
                    aria-label={`Showing ${waitingRow.label}. Show all`}
                    className={cn(
                        "mb-5 inline-flex h-11 items-center gap-2 rounded-control bg-foreground pl-5 pr-4 text-body font-medium text-background",
                        FOCUS,
                    )}
                >
                    <span data-testid={IDS.waitingChip}>{waitingRow.label}</span>
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            ) : (
                <div className="mb-5 flex gap-2">
                    {LISTS.map((l) => (
                        <button
                            key={l.key}
                            type="button"
                            aria-pressed={list === l.key}
                            onClick={() => pick(l.key)}
                            data-testid={IDS.listTab(l.key)}
                            className={cn(
                                "h-11 rounded-control border px-5 text-body font-medium transition-colors duration-150",
                                list === l.key
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-border bg-card hover:bg-muted",
                                FOCUS,
                            )}
                        >
                            {l.label}
                            {rows !== null && ` ${counts[l.key]}`}
                        </button>
                    ))}
                </div>
            )}

            {rows === null ? (
                <>
                    <LoadingAnnouncement>Loading your campaigns…</LoadingAnnouncement>
                    <div
                        data-testid={IDS.skeleton}
                        aria-hidden="true"
                        className="grid gap-3 lg:grid-cols-2"
                    >
                        {[0, 1, 2, 3].map((n) => (
                            <Skeleton key={n} className="h-[5.75rem] rounded-xl" />
                        ))}
                    </div>
                </>
            ) : shown.length === 0 ? (
                !error && (
                    <ListEmptyState
                        filtered={Boolean(waitingRow)}
                        onClearFilters={() => setParams({}, { replace: true })}
                        clearLabel="Show all campaigns"
                        testid={waitingRow ? IDS.waitingNone : IDS.empty}
                        filteredTitle="No open tasks."
                        filteredBody="Every campaign in this list has been answered."
                        emptyTitle={list === "done" ? "No completed campaigns." : "No upcoming campaigns."}
                        emptyBody={
                            list === "done"
                                ? "Campaigns appear here once their dates have passed."
                                : "We tell you as soon as a campaign is assigned to you."
                        }
                    />
                )
            ) : (
                <ul data-testid={IDS.list} className="grid gap-3 lg:grid-cols-2">
                    {shown.map((c) => (
                        <li key={c.id} className="min-w-0">
                            <CampaignRow campaign={c} />
                        </li>
                    ))}
                </ul>
            )}
        </AppPage>
    );
}
