// Everything a creator has on, in three lists: what is running, what is
// waiting on somebody's answer, and what is finished.
import React from "react";
import { useSearchParams } from "react-router-dom";

import { SafeSection } from "@/components/ErrorBoundary";
import ActiveCampaigns from "@/components/creator/ActiveCampaigns";
import Applications from "@/components/creator/Applications";
import CreatorPage, { ErrorNote } from "@/components/creator/CreatorPage";
import Finished from "@/components/creator/Finished";
import HeldApplications from "@/components/creator/HeldApplications";
import Invitations from "@/components/creator/Invitations";
import { CardSkeleton, Reveal } from "@/components/creator/shared";
import useCreatorDashboard from "@/components/creator/useCreatorDashboard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    CREATOR_ACTIVE,
    CREATOR_APPLICATIONS,
    CREATOR_WORK as IDS,
} from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";

const TABS = ["now", "waiting", "finished"];

export default function CreatorWork() {
    const { user } = useAuth();
    const { data, error, loading, load } = useCreatorDashboard(user);
    const [params, setParams] = useSearchParams();

    const groups = data?.collaborations || {};
    const active = groups.active || [];
    const open = (data?.invitations || []).filter((i) => i.open);

    // Invitations count towards Waiting: an unanswered one is the most
    // actionable thing in there.
    const waitingCount =
        open.length + (data?.held_applications || []).length + (groups.applied || []).length;

    // Which list, in the URL, so home can open the right one and the back
    // button returns to it. With nothing running, an invitation is the thing
    // to see first.
    const asked = params.get("tab");
    const tab = TABS.includes(asked)
        ? asked
        : active.length === 0 && waitingCount > 0
        ? "waiting"
        : "now";
    const choose = (value) => setParams({ tab: value }, { replace: true });

    // The job somebody tapped on home. Read once by the list, then dropped.
    const job = params.get("job");
    const clearJob = () =>
        setParams(
            (prev) => {
                prev.delete("job");
                return prev;
            },
            { replace: true },
        );

    const lists = [
        { value: "now", label: "Now", count: active.length },
        { value: "waiting", label: "Waiting", count: waitingCount },
        { value: "finished", label: "Finished", count: (groups.completed || []).length },
    ];

    return (
        <CreatorPage testid={IDS.page}>
            <h1 className="app-title">My work</h1>

            {error && !data && (
                <div className="mt-5">
                    <ErrorNote>{error}</ErrorNote>
                </div>
            )}

            <Tabs value={tab} onValueChange={choose} data-testid={IDS.tabs} className="mt-5">
                <TabsList className="h-auto w-full justify-start gap-2 overflow-x-auto bg-transparent p-0">
                    {lists.map((t) => (
                        <TabsTrigger
                            key={t.value}
                            value={t.value}
                            data-testid={IDS.tab(t.value)}
                            className="h-11 flex-none gap-2 rounded-pill border border-border bg-card px-5 text-body font-medium text-foreground shadow-none transition-colors duration-150 data-[state=active]:border-foreground data-[state=active]:bg-foreground data-[state=active]:text-background data-[state=active]:shadow-none"
                        >
                            {t.label}
                            {data && <span className="opacity-70">{t.count}</span>}
                        </TabsTrigger>
                    ))}
                </TabsList>

                {loading && (
                    <div aria-hidden="true" className="mt-5 grid gap-4 lg:grid-cols-2">
                        <CardSkeleton />
                    </div>
                )}

                {data && (
                    <>
                        <TabsContent value="now" className="mt-5">
                            <SafeSection name="active">
                                <Reveal data-testid={CREATOR_ACTIVE.section}>
                                    <ActiveCampaigns
                                        collaborations={active}
                                        onRefresh={load}
                                        openJob={job}
                                        onJobOpened={clearJob}
                                    />
                                </Reveal>
                            </SafeSection>
                        </TabsContent>

                        <TabsContent value="waiting" className="mt-5">
                            <Reveal className="space-y-8">
                                <SafeSection name="invitations">
                                    <Invitations invitations={data.invitations} onChanged={load} />
                                </SafeSection>
                                <SafeSection name="held">
                                    <HeldApplications
                                        held={data.held_applications}
                                        resolved={data.held_resolved}
                                        outstanding={data.verification_outstanding}
                                        onChanged={load}
                                    />
                                </SafeSection>
                                <SafeSection name="applications">
                                    <div data-testid={CREATOR_APPLICATIONS.section}>
                                        <Applications
                                            applied={groups.applied}
                                            declined={groups.declined}
                                            quiet={waitingCount > (groups.applied || []).length}
                                            onChanged={load}
                                        />
                                    </div>
                                </SafeSection>
                            </Reveal>
                        </TabsContent>

                        <TabsContent value="finished" className="mt-5">
                            <SafeSection name="finished">
                                <Reveal>
                                    <Finished rows={groups.completed} onChanged={load} />
                                </Reveal>
                            </SafeSection>
                        </TabsContent>
                    </>
                )}
            </Tabs>
        </CreatorPage>
    );
}
