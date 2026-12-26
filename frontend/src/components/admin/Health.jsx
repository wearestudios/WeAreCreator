// What is going wrong, what the business is doing, and how to get the data out.
//
// Three pages off the More menu. The charts are plain boxes on purpose: four
// small shapes do not justify a charting library larger than the admin bundle.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, Download } from "lucide-react";

import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/download";
import { notifyError } from "@/lib/feedback";
import { dayKey } from "@/lib/time";
import { Skeleton } from "@/components/ui/skeleton";
import {
    ADMIN_EXPORTS as EXPORT_IDS,
    ADMIN_HEALTH as IDS,
    ADMIN_INTEL as INTEL_IDS,
} from "@/constants/testIds";
import {
    DateFilter,
    PageHead,
    endOfDay,
    formatCompact,
    formatDate,
} from "@/components/admin/shared";
import { CALM, FOCUS } from "@/components/admin/console/tokens";

// How many rows of a check to show before folding the rest away. Six is about
// what fits without the panel becoming the page.
const VISIBLE_ROWS = 6;

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export function HealthPanel() {
    const [data, setData] = useState(null);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/admin/health");
            setData(data);
        } catch (e) {
            setData(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const withItems = (data?.checks || []).filter((c) => c.count > 0);
    const clear = (data?.checks || []).filter((c) => c.count === 0);

    return (
        <section data-testid={IDS.section}>
            <PageHead title="Health check">
                {data?.critical > 0 && (
                    <span
                        data-testid={IDS.total}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-control bg-foreground px-5 text-meta font-semibold text-background"
                    >
                        <AlertTriangle aria-hidden="true" className="h-4 w-4" />
                        {data.critical} urgent
                    </span>
                )}
            </PageHead>

            {data === null && (
                <div
                    data-testid={IDS.skeleton}
                    aria-hidden="true"
                    className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3"
                >
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-44 rounded-xl" />
                    ))}
                </div>
            )}

            {/* A check that could not run is not an all clear. */}
            {data === false && (
                <p role="alert" className="app-card text-body text-muted-foreground">
                    The health check couldn't load. Reload to try again.
                </p>
            )}

            {data && withItems.length === 0 && (
                <div data-testid={IDS.allClear} className="app-card flex items-center gap-4">
                    <CheckCircle2
                        aria-hidden="true"
                        className="h-6 w-6 flex-none text-state-approved"
                    />
                    <p className="text-body font-medium">
                        Nothing is overdue.
                    </p>
                </div>
            )}

            {data && withItems.length > 0 && (
                <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {withItems.map((check) => (
                        <HealthCheck key={check.key} check={check} />
                    ))}
                </div>
            )}

            {data && withItems.length > 0 && clear.length > 0 && (
                <p className="mt-5 flex items-start gap-2 text-meta text-muted-foreground">
                    <CheckCircle2
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-4 flex-none text-state-approved"
                    />
                    <span>No issues: {clear.map((c) => c.label.toLowerCase()).join(", ")}.</span>
                </p>
            )}
        </section>
    );
}

function HealthCheck({ check }) {
    const [open, setOpen] = useState(false);
    const [all, setAll] = useState(false);
    const shown = all ? check.items : check.items.slice(0, VISIBLE_ROWS);
    const hidden = check.items.length - shown.length;
    const first = check.items[0];

    return (
        <div data-testid={IDS.check(check.key)} className="app-card min-w-0">
            <div className="flex items-start justify-between gap-3">
                <span
                    data-testid={IDS.checkCount(check.key)}
                    className={`app-figure text-[1.75rem] leading-none ${check.critical ? "text-state-rejected" : ""}`}
                >
                    {check.count}
                </span>
                <button
                    type="button"
                    aria-expanded={open}
                    aria-label={`${open ? "Hide" : "See"} ${check.label.toLowerCase()}`}
                    onClick={() => setOpen((v) => !v)}
                    className={`inline-flex h-11 items-center justify-center rounded-control px-5 text-meta font-semibold ${CALM} ${FOCUS} ${
                        open ? "bg-muted text-foreground" : "border border-line bg-card text-foreground hover:bg-muted"
                    }`}
                >
                    {open ? "Close" : "See"}
                </button>
            </div>
            <h2 className="mt-4 text-body font-semibold">{check.label}</h2>
            {!open && first && (
                <p className="mt-1 truncate text-meta text-muted-foreground">
                    {first.label}
                    {check.count > 1 ? ` and ${check.count - 1} more` : ""}
                </p>
            )}

            {open && (
                <>
                    {/* The threshold, said out loud. Otherwise the only way to
                        know why something is on this list is to read the
                        server. */}
                    <p className="mt-1 text-meta text-muted-foreground">{check.blurb}</p>
                    <ul className="mt-3 divide-y divide-divider">
                        {shown.map((item) => (
                            // **A stretched link, not a wrapping one.** A row
                            // can carry its own actions, and an anchor inside
                            // an anchor is invalid markup browsers resolve by
                            // dropping one of them.
                            <li key={item.id} className="group relative py-3">
                                <div className="flex items-center gap-3">
                                    <span className="min-w-0 flex-1">
                                        <Link
                                            to={item.href}
                                            data-testid={IDS.item(item.id)}
                                            className={`block truncate text-meta font-medium after:absolute after:inset-0 after:rounded-md ${FOCUS}`}
                                        >
                                            {item.label}
                                        </Link>
                                        <span className="block truncate text-meta text-muted-foreground">
                                            {item.detail}
                                        </span>
                                    </span>
                                    {item.slots_short > 0 && (
                                        <span
                                            data-testid={IDS.shortfall(item.id)}
                                            className="flex-none rounded-chip bg-state-pending-wash px-2.5 py-1 text-label text-state-pending"
                                        >
                                            {item.slots_short} short
                                            {item.days_left != null ? ` · ${item.days_left}d` : ""}
                                        </span>
                                    )}
                                    <ArrowRight
                                        aria-hidden="true"
                                        className="h-4 w-4 flex-none text-muted-foreground"
                                    />
                                </div>

                                {/* **The ways out, not just the problem.** */}
                                {item.actions?.length > 0 && (
                                    <div className="relative z-10 mt-2 flex flex-wrap gap-2">
                                        {item.actions.map((action) => (
                                            <Link
                                                key={action.href}
                                                to={action.href}
                                                data-testid={IDS.action(item.id, action.label)}
                                                className={`inline-flex h-9 items-center rounded-control bg-muted px-3.5 text-meta font-medium hover:bg-chart-quiet ${CALM} ${FOCUS}`}
                                            >
                                                {action.label}
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                    {hidden > 0 && (
                        <button
                            type="button"
                            onClick={() => setAll(true)}
                            data-testid={IDS.more(check.key)}
                            className={`mt-1 inline-flex h-11 items-center text-meta font-semibold underline underline-offset-4 ${FOCUS}`}
                        >
                            Show {hidden} more
                        </button>
                    )}
                </>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Intelligence
// ---------------------------------------------------------------------------

/**
 * One bar a week, the latest in black. A week with nothing to measure draws no
 * bar at all: an empty slot is "we do not know", and a bar at nought is a claim.
 */
function WeekBars({ points, weeks, unit = "" }) {
    const max = Math.max(...points.map((p) => p || 0), 1);
    const last = points.reduce((at, p, i) => (p != null ? i : at), -1);
    return (
        <>
            <div className="mt-6 flex h-36 items-end gap-1.5" aria-hidden="true">
                {points.map((p, i) => (
                    <div
                        key={weeks[i] || i}
                        title={
                            p == null ? undefined : `${p}${unit}, week of ${formatDate(weeks[i])}`
                        }
                        className={`min-w-0 flex-1 rounded-t-sm ${i === last ? "bg-foreground" : "bg-chart-quiet"}`}
                        style={{ height: p == null ? 0 : `${Math.max(3, (p / max) * 100)}%` }}
                    />
                ))}
            </div>
            <div className="mt-2 flex justify-between text-label text-muted-foreground">
                <span>{formatDate(weeks[0])}</span>
                <span>This week</span>
            </div>
        </>
    );
}

/** Two numbers as one bar. Reads faster than a pie at this size. */
function SplitBar({ a, b, labelA, labelB }) {
    const total = a + b;
    return (
        <>
            <div className="mt-6 flex h-3 w-full overflow-hidden rounded-full bg-chart-quiet">
                <div
                    className="rounded-control bg-primary"
                    style={{ width: `${total ? (a / total) * 100 : 0}%` }}
                />
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-3 text-meta">
                <span className="font-semibold">
                    {formatCompact(a)} {labelA}
                </span>
                <span className="text-muted-foreground">
                    {formatCompact(b)} {labelB}
                </span>
            </div>
        </>
    );
}

const Card = ({ title, figure, testid, children }) => (
    <div data-testid={testid} className="app-card min-w-0">
        <h3 className="text-body font-semibold">{title}</h3>
        <p className="app-figure mt-2 text-[1.75rem] leading-none">{figure}</p>
        {children}
    </div>
);

export function IntelligencePanel() {
    const [d, setD] = useState(null);

    useEffect(() => {
        api.get("/admin/intelligence")
            .then(({ data }) => setD(data))
            .catch(() => setD(false));
    }, []);

    // **Said, never blank.** Returning nothing on a failure drew an empty
    // page under a menu item that looked like it had worked.
    if (d === false) {
        return (
            <section>
                <h2 className="app-name mb-4 text-[1.375rem]">Week by week</h2>
                <p
                    data-testid={INTEL_IDS.error}
                    role="alert"
                    className="app-card text-body text-muted-foreground"
                >
                    The activity charts couldn't load. Reload to try again.
                </p>
            </section>
        );
    }
    if (!d) {
        return (
            <section>
                <h2 className="app-name mb-4 text-[1.375rem]">Week by week</h2>
                <div
                    data-testid={INTEL_IDS.skeleton}
                    aria-hidden="true"
                    className="grid grid-cols-1 gap-4 lg:grid-cols-2"
                >
                    {["h-[19rem]", "h-[19rem]", "h-44", "h-44"].map((h, i) => (
                        <Skeleton key={i} className={`${h} rounded-xl`} />
                    ))}
                </div>
            </section>
        );
    }

    const latestFill = [...d.fill_rate].reverse().find((v) => v != null);
    const posted = d.weeks.map((_, i) =>
        d.campaigns_by_status.reduce((n, s) => n + (s.points[i] || 0), 0),
    );

    return (
        <section>
            <h2 className="app-name mb-4 text-[1.375rem]">Week by week</h2>
            <div data-testid={INTEL_IDS.section} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card
                    testid={INTEL_IDS.chart("campaigns")}
                    title={`Campaigns posted in ${d.window_weeks} weeks`}
                    figure={posted.reduce((n, v) => n + v, 0)}
                >
                    <WeekBars points={posted} weeks={d.weeks} />
                </Card>

                <Card
                    testid={INTEL_IDS.chart("fill")}
                    title="Places filled, latest week"
                    figure={latestFill != null ? `${latestFill}%` : "—"}
                >
                    {latestFill != null ? (
                        <WeekBars points={d.fill_rate} weeks={d.weeks} unit="%" />
                    ) : (
                        <p className="mt-3 text-meta text-muted-foreground">
                            No campaigns with places to fill.
                        </p>
                    )}
                </Card>

                <Card
                    testid={INTEL_IDS.chart("brands")}
                    title="Brands with more than one campaign"
                    figure={d.brands.repeat}
                >
                    <SplitBar
                        a={d.brands.repeat}
                        b={d.brands.new}
                        labelA="more than one"
                        labelB="only one"
                    />
                </Card>

                <Card
                    testid={INTEL_IDS.chart("creators")}
                    title={`Creators active in ${d.creators.window_days} days`}
                    figure={d.creators.active}
                >
                    <SplitBar
                        a={d.creators.active}
                        b={d.creators.dormant}
                        labelA="active"
                        labelB="quiet"
                    />
                </Card>
            </div>
        </section>
    );
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

// `adminOnly` mirrors `ADMIN_ONLY_EXPORTS` on the server, and a test holds the
// two together. A tile a team member can press and that answers 403 is worse
// than no tile: the old bare anchor saved the refusal to disk as a `.csv`.
export const EXPORTS = [
    { key: "creators", label: "Creators", note: "with contact details", adminOnly: true },
    { key: "brands", label: "Brands", note: "with contact details" },
    { key: "campaigns", label: "Campaigns", note: "fill rates and budgets" },
    { key: "collaborations", label: "Applications", note: "with results" },
    { key: "payments", label: "Payments", note: "for accounting" },
    { key: "audit", label: "Activity log", note: "who did what", adminOnly: true },
    { key: "survey", label: "Creator survey", note: "anonymous responses", adminOnly: true },
];

/** The tiles this role may press. One filter, so the panel and its test agree. */
export const exportsFor = (allAccess) => EXPORTS.filter((e) => allAccess || !e.adminOnly);

export function ExportsPanel({ allAccess = false }) {
    const [from, setFrom] = useState(null);
    const [to, setTo] = useState(null);
    const [busy, setBusy] = useState(null);

    const query = useMemo(() => {
        const params = new URLSearchParams();
        if (from) params.set("date_from", from.toISOString());
        if (to) params.set("date_to", endOfDay(to).toISOString());
        const q = params.toString();
        return q ? `?${q}` : "";
    }, [from, to]);

    // **Through `downloadCsv`, never a bare anchor.** The anchor pointed at the
    // API origin, so the cookie rode along only where `SameSite=None` held, and
    // a refusal arrived as a file. This reads the refusal back and says it.
    const download = async (kind) => {
        setBusy(kind);
        try {
            await downloadCsv(
                `/admin/exports/${kind}${query}`,
                `${kind}-${dayKey(new Date())}.csv`,
            );
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(null);
        }
    };

    return (
        <section>
            <PageHead title="Downloads">
                <DateFilter
                    value={from}
                    onChange={setFrom}
                    label="From"
                    testid={EXPORT_IDS.dateFrom}
                />
                <DateFilter value={to} onChange={setTo} label="To" testid={EXPORT_IDS.dateTo} />
                {(from || to) && (
                    <button
                        type="button"
                        onClick={() => {
                            setFrom(null);
                            setTo(null);
                        }}
                        data-testid={EXPORT_IDS.clearDates}
                        className={`inline-flex h-11 items-center px-2 text-meta font-semibold underline underline-offset-4 ${FOCUS}`}
                    >
                        Clear dates
                    </button>
                )}
            </PageHead>
            <div
                data-testid={EXPORT_IDS.section}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
                {exportsFor(allAccess).map((e) => (
                    <button
                        type="button"
                        key={e.key}
                        onClick={() => download(e.key)}
                        disabled={busy === e.key}
                        aria-busy={busy === e.key}
                        data-testid={EXPORT_IDS.kind(e.key)}
                        className={`app-card flex min-w-0 items-center gap-4 text-left disabled:opacity-60 ${FOCUS}`}
                    >
                        <span className="min-w-0 flex-1">
                            <span className="app-name block">{e.label}</span>
                            <span className="mt-0.5 block truncate text-meta text-muted-foreground">
                                {e.note}
                            </span>
                        </span>
                        <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-foreground text-background">
                            <Download aria-hidden="true" className="h-4 w-4" />
                        </span>
                    </button>
                ))}
            </div>

            {/* Said where somebody is about to download one. These files leave
                the building; the person clicking should know what is in them. */}
            <p data-testid={EXPORT_IDS.note} className="mt-5 text-meta text-muted-foreground">
                {from || to ? "Limited to the dates above. " : ""}
                Some files contain phone numbers and emails, so keep them within the team. Every download is recorded in the activity log.
            </p>
        </section>
    );
}
