// Creators who signed up and never finished their profile.
//
// `GET /admin/creators/incomplete` existed with no screen, and so did the door
// to run the onboarding nudge by hand. Not a review queue — nothing here is
// waiting on us — but a nudge list: who stalled, when they joined, whether the
// one WhatsApp reminder has gone, and a way to send the round now rather than
// waiting for the timer.
//
// **The nudge goes once per creator, ever.** The button runs the same function
// the timer calls, under the same claim, so pressing it twice cannot message
// anybody twice. That is what makes it safe to have here at all.
//
// Admin-only: the list is drawn from the global roster, and a creator who has
// not finished a profile has applied to nothing — there is no brand for a
// scoped console to be scoped to.
import React, { useCallback, useEffect, useState } from "react";
import { Loader2, UserRoundPen } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { ListEmptyState } from "@/components/data/DenseView";
import { ADMIN_UNFINISHED as IDS } from "@/constants/testIds";
import { formatDate } from "@/lib/time";
import { QuietList, QuietTabs } from "./console/Quiet";
import { PageHead } from "./shared";

export default function UnfinishedProfiles() {
    const [rows, setRows] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/admin/creators/incomplete");
            setRows(Array.isArray(data) ? data : []);
        } catch (err) {
            notifyError(err, { fallback: "That list couldn't load." });
            setRows([]);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const nudge = async () => {
        setBusy(true);
        try {
            const { data } = await api.post("/admin/jobs/creator-nudges");
            const sent = data?.sent ?? 0;
            notifySuccess(sent === 1 ? "One reminder sent." : `${sent} reminders sent.`);
            await load();
        } catch (err) {
            notifyError(err, { fallback: "The reminders couldn't be sent." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid={IDS.page}>
            <PageHead title="Inactive">
                <QuietTabs value="unfinished" counts={{ unfinished: rows?.length }} />
            </PageHead>
            {rows && rows.length === 0 ? (
                <ListEmptyState
                    Icon={UserRoundPen}
                    testid={IDS.empty}
                    emptyTitle="No incomplete profiles"
                    emptyBody="Every creator who signed up has completed their profile."
                />
            ) : (
                <>
                    <div className="app-card mb-5 flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <p className="text-body-lg font-semibold">
                                Signed up but did not complete their profile
                            </p>
                            <p className="text-body">
                                Each creator gets one automatic WhatsApp reminder
                            </p>
                        </div>
                        <Button
                            onClick={nudge}
                            disabled={busy}
                            data-testid={IDS.nudge}
                            className="h-12 px-6"
                        >
                            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Send reminders now
                        </Button>
                    </div>
                    <QuietList
                        rows={rows?.map((r) => ({
                            id: r.user_id,
                            name: r.name || "Name not provided",
                            sub: r.city,
                            a: r.created_at ? formatDate(r.created_at) : "Not known",
                            b: r.phone || "No number",
                            href: `/admin/creators/${r.user_id}`,
                        }))}
                        heads={["Joined", "WhatsApp"]}
                        rowTestId={IDS.row}
                    />
                </>
            )}
        </div>
    );
}
