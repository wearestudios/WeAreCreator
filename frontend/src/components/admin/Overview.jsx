// The console's first screen: figures, a board and the tasks.
//
// Two filters, brand and campaign, and they narrow all of it at once. The
// campaigns table that used to sit under all this is the Campaigns screen.
import React, { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { notifyError } from "@/lib/feedback";
import { cellKey, dayKey, istCalendarDate, todayKey } from "@/lib/time";
import { ADMIN_OVERVIEW as IDS } from "@/constants/testIds";
import {
    BODY,
    OverviewSkeleton,
    OverviewStrip,
    StageBoard,
    TasksCard,
} from "./console/OverviewBands";
import { useAdminConsole } from "@/pages/AdminConsole";
import BrandFilter, { CampaignFilter, usePicked } from "./console/BrandFilter";
import { PageHead } from "./shared";
import { useLatest } from "@/lib/useLatest";

/** From today, far enough on to find the next shoot. */
const calendarWindow = () => {
    const today = istCalendarDate();
    const start = today;
    const end = new Date(today.getFullYear(), today.getMonth() + 3, 0, 23, 59, 59);
    return { start: start.toISOString(), end: end.toISOString() };
};

/** One shoot per sitting: six creators at one table is one shoot. */
export const shootsOf = (entries) => {
    const seen = new Map();
    for (const e of entries || []) {
        const key = `${e.campaign_id}|${e.starts_at}`;
        if (e.starts_at && !seen.has(key)) seen.set(key, e);
    }
    return [...seen.values()];
};

export default function Overview() {
    // A scoped console never sees the creator queues, so its list of what is
    // waiting must not name them either.
    const { allAccess } = useAdminConsole();
    const [data, setData] = useState(null);
    const { brand, campaign } = usePicked();

    const ask = useLatest();
    const load = useCallback(async () => {
        const current = ask();
        const picked = {
            ...(brand ? { brand_id: brand } : {}),
            ...(campaign ? { campaign_id: campaign } : {}),
        };
        try {
            const [{ data: dash }, { data: payments }, calendar] = await Promise.all([
                api.get("/admin/dashboard", { params: { limit: 1, ...picked } }),
                api.get("/admin/payments", { params: picked }),
                // The one figure that may be missing without the page being
                // wrong: a calendar that failed is an empty calendar here and
                // an error on its own screen.
                api
                    .get("/calendar", {
                        params: {
                            ...calendarWindow(),
                            ...(brand ? { brand } : {}),
                            ...(campaign ? { campaign } : {}),
                        },
                    })
                    .catch(() => ({ data: { entries: [] } })),
            ]);
            if (!current()) return;
            setData({ dash, payments, shoots: shootsOf(calendar.data.entries) });
        } catch (e) {
            if (!current()) return;
            notifyError(e);
        }
    }, [brand, campaign, ask]);

    useEffect(() => {
        load();
    }, [load]);

    const { next, week } = useMemo(() => {
        const now = Date.now();
        const today = istCalendarDate();
        const last = cellKey(
            new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6),
        );
        const from = todayKey();
        const shoots = data?.shoots || [];
        return {
            next: shoots.find((s) => new Date(s.starts_at).getTime() >= now),
            week: shoots.filter((s) => dayKey(s.starts_at) >= from && dayKey(s.starts_at) <= last)
                .length,
        };
    }, [data]);

    return (
        <section data-testid={IDS.section}>
            <PageHead title="Overview" testid={IDS.title}>
                <BrandFilter testid={IDS.filterBrand} />
                <CampaignFilter testid={IDS.filterCampaign} />
            </PageHead>

            {!data ? (
                <OverviewSkeleton />
            ) : (
                <>
                    <OverviewStrip
                        campaigns={data.dash.campaigns}
                        operations={data.dash.operations}
                        awaiting={data.dash.awaiting}
                        payments={data.payments}
                        shoots={week}
                        next={next}
                    />
                    <div className={BODY}>
                        <StageBoard board={data.dash.board} />
                        <TasksCard
                            awaiting={data.dash.awaiting}
                            payments={data.payments}
                            allAccess={allAccess}
                        />
                    </div>
                </>
            )}
        </section>
    );
}
