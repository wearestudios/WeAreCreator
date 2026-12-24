// The console's first screen: six tiles, each one a door.
//
// Two filters, brand and campaign, and they narrow every tile at once. The
// campaigns table that used to sit under all this is the Campaigns screen.
import React, { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { notifyError } from "@/lib/feedback";
import { formatDayLong, istCalendarDate } from "@/lib/time";
import { ADMIN_OVERVIEW as IDS } from "@/constants/testIds";
import {
    DueTile,
    LiveTile,
    MonthTile,
    NeedsTile,
    NextShootTile,
    OverviewSkeleton,
    PaidTile,
    ROW_ONE,
    ROW_TWO,
    WIDE,
} from "./console/OverviewBands";
import { useAdminConsole } from "@/pages/AdminConsole";
import BrandFilter, { CampaignFilter, usePicked } from "./console/BrandFilter";
import { PageHead } from "./shared";
import { useLatest } from "@/lib/useLatest";

/** From the first of this month, far enough on to find the next shoot. */
const calendarWindow = () => {
    const today = istCalendarDate();
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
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
                // The one tile that may be missing without the page being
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

    const next = useMemo(() => {
        const now = Date.now();
        return (data?.shoots || []).find((s) => new Date(s.starts_at).getTime() >= now);
    }, [data]);

    return (
        <section data-testid={IDS.section}>
            <PageHead
                title={formatDayLong(new Date()).replace(/^(\w+) (?=\d)/, "$1, ")}
                testid={IDS.title}
            >
                <BrandFilter testid={IDS.filterBrand} />
                <CampaignFilter testid={IDS.filterCampaign} />
            </PageHead>

            {!data ? (
                <OverviewSkeleton />
            ) : (
                <>
                    <div className={ROW_ONE}>
                        <LiveTile
                            campaigns={data.dash.campaigns}
                            operations={data.dash.operations}
                        />
                        <div className={`grid min-w-0 ${WIDE}`}>
                            <PaidTile
                                period={data.dash.period}
                                series={data.dash.paid_series}
                            />
                        </div>
                        <MonthTile shoots={data.shoots} />
                    </div>
                    <div className={ROW_TWO}>
                        <NeedsTile
                            awaiting={data.dash.awaiting}
                            due={data.payments.totals.due_count}
                            allAccess={allAccess}
                        />
                        <DueTile payments={data.payments} />
                        <div className={`grid min-w-0 ${WIDE}`}>
                            <NextShootTile shoot={next} />
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
