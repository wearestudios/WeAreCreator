// What the work did, for one brand or all of them.
import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/download";
import { formatInr } from "@/lib/compensation";
import { notifyError } from "@/lib/feedback";
import { dayKey } from "@/lib/time";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_RESULTS as IDS } from "@/constants/testIds";
import { FilterSelect, PageHead } from "@/components/admin/shared";
import { CALM, FOCUS } from "@/components/admin/console/tokens";
import BrandFilter from "@/components/admin/console/BrandFilter";
import { WINDOWS } from "@/components/admin/Analytics";

const DEFAULT_DAYS = 90;

const count = (n) => (n == null ? "—" : n.toLocaleString("en-IN"));

// `2026-11` is a month, not an instant, so it is named here without going
// through a Date and a time zone.
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const monthName = (key) => MONTHS[Number(key.slice(5, 7)) - 1];

function Tile({ label, value, note, testid }) {
    return (
        <div className="app-card flex min-h-[11rem] min-w-0 flex-col justify-between">
            <h2 className="text-body font-semibold">{label}</h2>
            <div>
                <p
                    data-testid={testid}
                    className="app-figure text-[2.75rem] leading-none xl:text-[3.5rem]"
                >
                    {value}
                </p>
                <p className="mt-2 min-h-[1.25rem] text-meta">{note}</p>
            </div>
        </div>
    );
}

function Months({ rows }) {
    const max = Math.max(...rows.map((r) => r.campaigns), 1);
    const best = rows.findIndex((r) => r.campaigns === max);
    return (
        <div className="mt-6 flex h-64 items-end gap-2.5">
            {rows.map((r, i) => (
                <div
                    key={r.month}
                    className="flex h-full min-w-0 flex-1 flex-col justify-end text-center"
                >
                    <span className="mb-2 text-meta font-semibold tabular-nums">{r.campaigns}</span>
                    <div
                        aria-hidden="true"
                        className={`rounded-sm ${i === best ? "bg-primary" : "bg-chart-quiet"}`}
                        style={{ height: `${Math.max(1, (r.campaigns / max) * 78)}%` }}
                    />
                    <span className="mt-2 text-label text-muted-foreground">
                        {monthName(r.month)}
                    </span>
                </div>
            ))}
        </div>
    );
}

export default function Results() {
    const [params] = useSearchParams();
    const brand = params.get("brand") || "";
    const [days, setDays] = useState(DEFAULT_DAYS);
    const [data, setData] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let live = true;
        api.get("/admin/results", { params: { days, ...(brand ? { brand_id: brand } : {}) } })
            .then((r) => live && setData(r.data))
            .catch(() => live && setData(false));
        return () => {
            live = false;
        };
    }, [days, brand]);

    const download = async () => {
        setBusy(true);
        try {
            const since = new Date(Date.now() - days * 86400000).toISOString();
            const query = new URLSearchParams({
                date_from: since,
                ...(brand ? { brand_id: brand } : {}),
            });
            await downloadCsv(
                `/admin/exports/collaborations?${query}`,
                `campaign-results-${dayKey(new Date())}.csv`,
            );
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section data-testid={IDS.page}>
            <PageHead title="Campaign results">
                <BrandFilter testid={IDS.brand} />
                <FilterSelect
                    label={`Last ${DEFAULT_DAYS} days`}
                    value={days === DEFAULT_DAYS ? "" : String(days)}
                    onChange={(v) => setDays(v ? Number(v) : DEFAULT_DAYS)}
                    options={WINDOWS.filter((w) => w.days !== DEFAULT_DAYS).map((w) => ({
                        value: String(w.days),
                        label: `Last ${w.label}`,
                    }))}
                    testid={IDS.window}
                />
                <button
                    type="button"
                    onClick={download}
                    disabled={busy}
                    data-testid={IDS.download}
                    className={`inline-flex h-11 items-center justify-center rounded-pill border border-border bg-card px-5 text-meta font-semibold hover:bg-muted disabled:opacity-60 ${CALM} ${FOCUS}`}
                >
                    Download
                </button>
            </PageHead>

            {data === false && (
                <p
                    role="alert"
                    data-testid={IDS.error}
                    className="app-card text-body text-muted-foreground"
                >
                    The results couldn't load. Reload to try again.
                </p>
            )}

            {data === null && (
                <div aria-hidden="true" className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        {[0, 1, 2].map((i) => (
                            <Skeleton key={i} className="h-44 rounded-xl" />
                        ))}
                    </div>
                    <Skeleton className="h-96 rounded-xl" />
                </div>
            )}

            {data && (
                <>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        <Tile
                            label="Views"
                            value={count(data.views)}
                            note={
                                data.views === null
                                    ? "none recorded in this period"
                                    : `from ${data.campaigns} ${data.campaigns === 1 ? "campaign" : "campaigns"}`
                            }
                            testid={IDS.views}
                        />
                        <Tile label="Shares" value={count(data.shares)} testid={IDS.shares} />
                        <Tile
                            label="Cost per 1,000 views"
                            value={formatInr(data.cost_per_thousand_views)}
                            note="paid campaigns only"
                            testid={IDS.cost}
                        />
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[3fr_2fr]">
                        <div className="app-card min-w-0" data-testid={IDS.months}>
                            <h2 className="app-name text-[1.75rem]">
                                Campaigns completed each month
                            </h2>
                            <Months rows={data.finished_by_month} />
                        </div>
                        <div className="app-card min-w-0">
                            <h2 className="app-name text-[1.75rem]">Top campaigns</h2>
                            {data.best.length === 0 ? (
                                <p className="mt-4 text-body text-muted-foreground">
                                    No views recorded in this period.
                                </p>
                            ) : (
                                <ul className="mt-4 divide-y divide-divider border-t border-divider">
                                    {data.best.map((c) => (
                                        <li key={c.campaign_id}>
                                            <Link
                                                to={`/admin/campaigns/${c.campaign_id}`}
                                                data-testid={IDS.best(c.campaign_id)}
                                                className={`flex items-center justify-between gap-4 rounded-md py-3.5 ${FOCUS}`}
                                            >
                                                <span className="min-w-0">
                                                    <span className="block truncate text-body font-medium">
                                                        {c.title}
                                                    </span>
                                                    <span className="block truncate text-meta text-muted-foreground">
                                                        {c.brand_name}
                                                    </span>
                                                </span>
                                                <span className="app-figure flex-none text-[1.375rem]">
                                                    {count(c.views)}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
