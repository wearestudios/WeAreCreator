// Is the business healthy?
//
// `Health.jsx` next door says what is going wrong right now and `Overview`
// says what the numbers are. This says whether the marketplace works, which is
// four ratios rather than four counts — a repeat *rate* rather than a repeat
// count, a fill rate broken down far enough to act on, a margin rather than a
// revenue, and the share of creators who ever get paid at all.
//
// **The heavy aggregation is not computed here and not on the request.** The
// endpoint serves `analytics_cache` and recomputes when it is stale.
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Download, RefreshCw } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { categoryLabel } from "@/lib/categories";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterSelect, PageHead } from "@/components/admin/shared";
import { CALM, FOCUS } from "@/components/admin/console/tokens";
import { downloadCsv } from "@/lib/download";

import { formatInr } from "@/lib/compensation";
/**
 * The windows the route accepts, mirrored — **a fifth option here would be a
 * 422, not a longer view.** `ANALYTICS_WINDOWS` in `server.py` is the closed
 * set, and a test fails the two if they drift.
 */
export const WINDOWS = [
    { days: 30, label: "30 days" },
    { days: 90, label: "90 days" },
    { days: 180, label: "6 months" },
    { days: 365, label: "1 year" },
];
const DEFAULT_WINDOW = 180;

const pct = (v) => (v === null || v === undefined ? "—" : `${v}%`);
const num = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("en-IN"));
const money = (v) => formatInr(v);

const TYPE_LABELS = {
    launch: "Launch",
    group_event: "Group event",
    personal_table: "Personal table",
};

/** Horizontal bars, the highest in red. An unknown figure draws no bar. */
function Bars({ title, rows, valueKey, format = pct, max, name = (k) => k }) {
    const known = rows.filter((r) => r[valueKey] !== null && r[valueKey] !== undefined);
    if (!known.length) return null;
    const top = Math.max(...known.map((r) => Number(r[valueKey])));
    const ceiling = max ?? Math.max(top, 1);
    const lead = rows.findIndex((r) => Number(r[valueKey]) === top);
    return (
        <div className="mt-6">
            <h3 className="text-label text-muted-foreground">{title}</h3>
            <ul className="mt-3 space-y-3">
                {rows.map((r, i) => (
                    <li key={r.key ?? i}>
                        <div className="flex justify-between gap-3 text-meta">
                            <span className="min-w-0 truncate font-medium">{name(r.key)}</span>
                            <span className="tabular-nums">{format(r[valueKey])}</span>
                        </div>
                        <div aria-hidden="true" className="mt-1.5 h-3">
                            <div
                                className={`h-full rounded-pill ${i === lead ? "bg-primary" : "bg-chart-quiet"}`}
                                style={{
                                    width: `${Math.min(100, ((Number(r[valueKey]) || 0) / ceiling) * 100)}%`,
                                }}
                            />
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** One question, its answer, and the numbers the answer is made of. */
function Ratio({ title, value, facts, note, onExport, children }) {
    return (
        <section className="app-card min-w-0">
            <div className="flex items-start justify-between gap-3">
                <h2 className="text-body font-semibold">{title}</h2>
                {onExport && (
                    <button
                        type="button"
                        onClick={onExport}
                        aria-label={`Download ${title.toLowerCase()}`}
                        className={`-mr-2 -mt-2 grid h-11 w-11 flex-none place-items-center rounded-pill hover:bg-muted ${CALM} ${FOCUS}`}
                    >
                        <Download className="h-4 w-4" aria-hidden="true" />
                    </button>
                )}
            </div>
            <p className="app-figure mt-3 text-[3rem] leading-none">{value}</p>
            <p className="mt-3 text-body text-muted-foreground">{facts}</p>
            {note && <p className="mt-2 text-meta text-muted-foreground">{note}</p>}
            {children}
        </section>
    );
}

/**
 * One supply-or-demand row, and a way through to the records behind it.
 *
 * **Naming a problem with nothing to do about it is how a panel becomes a list
 * people scroll past** — the lesson `Health.jsx` records. So each row opens the
 * list it is about, pre-filtered to exactly the set the figure counted.
 *
 * A button rather than an `<a>`: the destination is a list whose filters live
 * in session state rather than in the URL, so arriving is `navigate(..., {
 * state: { savedFilter } })` — the mechanism the sidebar's saved sets already
 * use. An anchor would promise a URL somebody could paste, and that URL would
 * open the list unfiltered.
 */
function SupplyRow({ row, right, onOpen, opens, testId }) {
    return (
        <li>
            <button
                type="button"
                data-testid={testId}
                onClick={onOpen}
                title={`Open the ${opens} this counted`}
                className={`flex min-h-[3rem] w-full items-center justify-between gap-3 rounded-md text-left text-body ${FOCUS}`}
            >
                <span className="min-w-0 truncate font-medium">
                    {row.category && row.category !== "—" ? categoryLabel(row.category) : "No category"}, {row.city}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-meta tabular-nums text-muted-foreground">
                    {right}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
            </button>
        </li>
    );
}

export default function Analytics() {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [days, setDays] = useState(DEFAULT_WINDOW);
    const navigate = useNavigate();

    // **The category goes through as a category, not as a search term.** The
    // creators list resolves it server-side through the same synonym table the
    // count used, so "14 fitness creators" opens those fourteen — a literal
    // search for the word would find whoever typed it, which is nobody.
    const openCreators = (r) =>
        navigate("/admin/creators", {
            state: { savedFilter: { category: r.category, area: r.city, page: 1 } },
        });
    const openCampaigns = (r) =>
        navigate("/admin/campaigns", {
            state: { savedFilter: { category: r.category, city: r.city, page: 1 } },
        });

    const load = useCallback(
        async (refresh = false) => {
            try {
                const { data } = await api.get("/admin/analytics", {
                    params: { days, ...(refresh ? { refresh: true } : {}) },
                });
                setData(data);
                setError(null);
            } catch (e) {
                setError(e);
                notifyError(e);
            }
        },
        [days],
    );

    useEffect(() => {
        load();
    }, [load]);

    const recompute = async () => {
        setBusy(true);
        try {
            await load(true);
            notifySuccess("Numbers updated");
        } finally {
            setBusy(false);
        }
    };

    const exportKind = async (kind) => {
        try {
            // **The window rides along.** A file downloaded under a heading
            // that says 30 days and holding 180 is the disagreement between a
            // spreadsheet and the screen it came from.
            await downloadCsv(
                `/admin/analytics/export?kind=${kind}&days=${days}`,
                `analytics-${kind}-${days}d.csv`,
            );
        } catch (e) {
            notifyError(e);
        }
    };

    const header = (
        <PageHead title="Business numbers">
            <FilterSelect
                label="Last 6 months"
                value={days === DEFAULT_WINDOW ? "" : String(days)}
                onChange={(v) => setDays(v ? Number(v) : DEFAULT_WINDOW)}
                options={WINDOWS.filter((w) => w.days !== DEFAULT_WINDOW).map((w) => ({
                    value: String(w.days),
                    label: `Last ${w.label}`,
                }))}
                testid="analytics-range"
            />
            <button
                type="button"
                disabled={busy}
                data-testid="analytics-refresh"
                onClick={recompute}
                className={`inline-flex h-11 items-center justify-center gap-2 rounded-pill border border-border bg-card px-5 text-meta font-semibold hover:bg-muted disabled:opacity-60 ${CALM} ${FOCUS}`}
            >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Update now
            </button>
        </PageHead>
    );

    if (error && !data) {
        return (
            <div>
                {header}
                <p role="alert" className="app-card text-body text-muted-foreground">
                    The numbers couldn't load. Try again in a moment.
                </p>
            </div>
        );
    }
    if (!data) {
        return (
            <div>
                {header}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-hidden="true">
                    {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-64 rounded-xl" />
                    ))}
                </div>
            </div>
        );
    }

    const { repeat_rate: repeat, fill_rate: fill, margin, first_payment: first } = data;
    const supply = data.supply_and_demand;
    const uncosted = margin.campaigns - margin.with_recorded_cost;
    const trend = (data.repeat_rate_trend || []).filter((r) => r.rate !== null);

    return (
        <div data-testid="admin-analytics">
            {header}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* The denominator sits beside every rate: 50% of four brands
                    is not the same fact as 50% of four hundred. */}
                <Ratio
                    title="Brands that came back"
                    value={pct(repeat.rate)}
                    facts={`${num(repeat.repeated)} of ${num(repeat.eligible)} brands posted again within ${repeat.window_days} days`}
                    onExport={() => exportKind("repeat")}
                >
                    {trend.length > 1 && (
                        <Bars
                            title="By the month they first posted"
                            rows={trend.map((r) => ({ ...r, key: r.month }))}
                            valueKey="rate"
                            max={100}
                        />
                    )}
                </Ratio>

                {/* Late is its own number: a brief that found its people after
                    the shoot is a different story from one that never did. */}
                <Ratio
                    title="Campaigns filled in time"
                    value={pct(fill.rate)}
                    facts={`${num(fill.filled)} filled, ${num(fill.late)} late, ${num(fill.underfilled)} never full`}
                    onExport={() => exportKind("fill")}
                >
                    <Bars
                        title="By category"
                        rows={fill.by_category}
                        valueKey="rate"
                        max={100}
                        name={categoryLabel}
                    />
                    {fill.by_city.length > 1 && (
                        <Bars title="By city" rows={fill.by_city} valueKey="rate" max={100} />
                    )}
                </Ratio>

                {/* A profit with no recorded cost behind it would be a gross
                    number wearing a net number's name, so it says so. */}
                <Ratio
                    title="What we made"
                    value={money(margin.revenue)}
                    facts={
                        margin.margin === null
                            ? "Profit not known yet"
                            : `${money(margin.margin)} after our costs`
                    }
                    note={
                        uncosted > 0
                            ? `${uncosted} ${uncosted === 1 ? "campaign has" : "campaigns have"} no cost recorded. Add it under Commercial terms on the campaign's page.`
                            : null
                    }
                    onExport={() => exportKind("margin")}
                >
                    <Bars
                        title="Average profit by campaign type"
                        rows={margin.by_campaign_type}
                        valueKey="average_margin"
                        format={money}
                        name={(k) => TYPE_LABELS[k] || k}
                    />
                </Ratio>

                {/* The median, because one creator who took eleven months
                    should not move the headline. */}
                <Ratio
                    title="Creators who have been paid"
                    value={pct(first.rate)}
                    facts={`${num(first.paid)} of ${num(first.verified)} verified creators`}
                    note={
                        first.median_days_to_first_payment === null
                            ? null
                            : `Usually ${num(first.median_days_to_first_payment)} days after we verify them`
                    }
                />

                <section className="app-card min-w-0">
                    <div className="flex items-start justify-between gap-3">
                        <h2 className="app-name text-[1.75rem]">Find brands for</h2>
                        <button
                            type="button"
                            onClick={() => exportKind("supply")}
                            aria-label="Download creators and campaigns by category"
                            className={`-mr-2 -mt-1 grid h-11 w-11 flex-none place-items-center rounded-pill hover:bg-muted ${CALM} ${FOCUS}`}
                        >
                            <Download className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                    {supply.sell_into.length ? (
                        <ul className="mt-3 divide-y divide-divider border-t border-divider">
                            {supply.sell_into.slice(0, 8).map((r) => (
                                <SupplyRow
                                    key={`${r.category}-${r.city}`}
                                    row={r}
                                    testId={`analytics-sell-into-${r.category}-${r.city}`}
                                    right={`${num(r.creators)} ${r.creators === 1 ? "creator" : "creators"}, no campaign`}
                                    onOpen={() => openCreators(r)}
                                    opens="creators"
                                />
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-3 text-body text-muted-foreground">
                            Every category with creators in it has had a campaign.
                        </p>
                    )}
                </section>

                <section className="app-card min-w-0">
                    <h2 className="app-name text-[1.75rem]">Find creators for</h2>
                    {supply.recruit_for.length ? (
                        <ul className="mt-3 divide-y divide-divider border-t border-divider">
                            {supply.recruit_for.slice(0, 8).map((r) => (
                                <SupplyRow
                                    key={`${r.category}-${r.city}`}
                                    row={r}
                                    testId={`analytics-recruit-for-${r.category}-${r.city}`}
                                    right={`${num(r.unfilled_campaigns)} not filled`}
                                    onOpen={() => openCampaigns(r)}
                                    opens="campaigns"
                                />
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-3 text-body text-muted-foreground">
                            Nothing went unfilled.
                        </p>
                    )}
                </section>
            </div>
        </div>
    );
}
