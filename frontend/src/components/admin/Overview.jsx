// The landing tab, in three bands: the money and which way it is going, the
// queues with something in them, and the briefs themselves.
//
// Everything on this screen still comes from a single /admin/dashboard call.
// What changed is what it leads with. Six counts — live briefs, upcoming
// briefs, pending reviews, active creators, GMV, lifetime payout — describe
// how big the marketplace is, which is not a question anybody opens a console
// to ask; and three of the six were lifetime totals with no sense of
// direction, so ₹4.2L paid out could not say whether this was a good month.
// The bands lead with what is owed, what has stopped moving, and what is
// waiting on somebody, each linked to the screen where it gets done.
//
// The three filter tiles survive as the status strip over the table: the same
// filters, at the size of a label rather than a card, because the one thing
// those tiles genuinely did was narrow the list under them.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    ArrowLeft,
    IndianRupee,
    Sparkles,
    X,
    XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
    ADMIN_CAMPAIGN_DETAIL as DETAIL_IDS,
    ADMIN_OVERVIEW as IDS,
    STICKY_BAR,
} from "@/constants/testIds";
import { FilterChips, ListEmptyState, StickyBar } from "@/components/data/DenseView";
import { ConfirmDialog } from "./dialogs";
import DataTable, { sortRows } from "./console/DataTable";
import StatusTag from "./console/StatusTag";
import {
    BandsSkeleton,
    MoneyHero,
    NeedsDoing,
    Operating,
} from "./console/OverviewBands";
import { CALM, FOCUS } from "./console/tokens";
import { useAdminConsole } from "@/pages/AdminConsole";
import {
    CAMPAIGN_STATUS_META,
    CreatorAvatar,
    DateFilter,
    FilterSelect,
    ListSkeleton,
    SectionHeader,
    endOfDay,
    feeFigure,
    formatCompact,
    formatDate,
    formatRupees,
} from "./shared";

// The three status filters, which is all that survives of the six tiles.
//
// **They stayed because they did something.** Each one is the filter that
// produced it, so pressing "Pending review" shows exactly the briefs that
// number counts — and that is a real affordance over a table. What went is
// the *size*: a card the width of a sixth of the page, printing a two-digit
// count, for a control whose whole job is to narrow the list two inches
// below it. The three totals beside them went altogether; they were readouts
// of lifetime figures and the hero says more with four.
const STATUS_FILTERS = [
    { key: "live", label: "Live", status: "open" },
    { key: "upcoming", label: "Upcoming", status: "upcoming" },
    { key: "pending_review", label: "Pending review", status: "pending_review" },
];


const TYPE_OPTIONS = [
    { value: "launch", label: "Launch" },
    { value: "group_event", label: "Group event" },
    { value: "personal_table", label: "Personal table" },
];

const STATUS_OPTIONS = Object.entries(CAMPAIGN_STATUS_META).map(([value, m]) => ({
    value,
    label: m.label,
}));

/** Whichever date the campaign's type actually carries. */
const campaignWhen = (c) => {
    if (c.campaign_type === "personal_table") {
        return c.start_date ? `${formatDate(c.start_date)} – ${formatDate(c.end_date)}` : "—";
    }
    return c.event_date ? formatDate(c.event_date) : "—";
};

export default function Overview({ onChanged }) {
    // A scoped console never sees the two creator queues, so its "needs
    // doing" band must not list them either — the same rule the action queue
    // already follows for its own fetch.
    const { allAccess } = useAdminConsole();
    const [data, setData] = useState(null);
    const [openCampaign, setOpenCampaign] = useState(null);
    // **Filled from the unscoped answer and then kept.** Narrowing to one
    // brand returns that brand's briefs alone, so rebuilding the pickers from
    // every answer would leave each one holding only the thing already picked
    // — a filter you can set once and never change, which is worse than no
    // filter because it looks like it works.
    const [options, setOptions] = useState({ brands: [], campaigns: [] });

    // Filters. `statCard` records which card is lit so it can be un-lit.
    const [statCard, setStatCard] = useState("");
    const [brand, setBrand] = useState("");
    // **The campaign scope, which the endpoint has always had and no screen
    // ever used.** `/admin/dashboard` took a `campaign_id` from the day it was
    // written — the same page zoomed in on one brief — and the only way to
    // reach it was by hand.
    const [campaign, setCampaign] = useState("");
    const [status, setStatus] = useState("");
    const [type, setType] = useState("");
    const [from, setFrom] = useState(null);
    const [to, setTo] = useState(null);
    // Newest first: the overview is read to see what has happened lately.
    const [sort, setSort] = useState({ key: "created", dir: "desc" });
    const [focused, setFocused] = useState(-1);

    const load = useCallback(async () => {
        setData(null);
        try {
            const { data: d } = await api.get("/admin/dashboard", {
                params: {
                    limit: 200,
                    // The narrower wins, matching the server: a campaign
                    // belongs to exactly one brand, so sending both would ask
                    // for an intersection nobody means.
                    ...(campaign
                        ? { campaign_id: campaign }
                        : brand
                          ? { brand_id: brand }
                          : {}),
                },
            });
            setData(d);
            if (!brand && !campaign) {
                const brands = new Map();
                const campaigns = [];
                for (const c of d.campaign_summary || []) {
                    if (c.brand_id && c.brand_name && !brands.has(c.brand_id)) {
                        brands.set(c.brand_id, c.brand_name);
                    }
                    if (c.id && c.title) campaigns.push({ value: c.id, label: c.title });
                }
                setOptions({
                    brands: [...brands].map(([value, label]) => ({ value, label })),
                    campaigns,
                });
            }
        } catch (e) {
            notifyError(e);
            setData({
                campaigns: {},
                operations: {},
                awaiting: {},
                totals: {},
                period: {},
                paid_series: [],
                payouts: {},
                campaign_summary: [],
            });
        }
    }, [brand, campaign]);

    // Re-runs whenever the scope changes, which is what makes the whole page
    // narrow rather than only the table at the foot of it. The bands keep
    // their reserved shape while it lands, so nothing below moves.
    useEffect(() => {
        load();
    }, [load]);

    const refresh = useCallback(async () => {
        await load();
        onChanged?.();
    }, [load, onChanged]);

    const brandOptions = options.brands;
    // A brand's own briefs where one is picked, so the campaign list is not
    // every brief on the platform once the page is already narrowed.
    const campaignOptions = useMemo(() => {
        if (!brand) return options.campaigns;
        const mine = new Set(
            (data?.campaign_summary || [])
                .filter((c) => c.brand_id === brand)
                .map((c) => c.id),
        );
        // While a brand's answer is in flight `data` is null, so fall back to
        // the full list rather than emptying the picker mid-load.
        return mine.size ? options.campaigns.filter((o) => mine.has(o.value)) : options.campaigns;
    }, [brand, data, options.campaigns]);

    const rows = useMemo(() => {
        let list = [...(data?.campaign_summary || [])];
        if (brand) list = list.filter((c) => c.brand_id === brand);
        if (status) list = list.filter((c) => c.status === status);
        if (type) list = list.filter((c) => c.campaign_type === type);
        if (from) {
            const t = from.getTime();
            list = list.filter((c) => new Date(c.created_at).getTime() >= t);
        }
        if (to) {
            const t = endOfDay(to).getTime();
            list = list.filter((c) => new Date(c.created_at).getTime() <= t);
        }
        return list;
    }, [data, brand, status, type, from, to]);

    /**
     * The columns.
     *
     * The three counts are the reason this table exists — how many applied,
     * how many got on, how many did not — so they are numeric columns you can
     * sort and compare down, which is what the four sort chips above the list
     * were trying to be.
     */
    const columns = useMemo(
        () => [
            {
                key: "title",
                mobile: "primary",
                header: "Campaign",
                // **The only column with no width, which is what gives it
                // one.** Under `table-fixed` the sized columns are paid first
                // and this splits whatever is left — and the seven of them
                // came to 928px, so on a 1280 screen the campaign's own name
                // got 94px while Applied, Approved and Rejected took 320px
                // between them to print three zeroes. Two briefs both read
                // "Tuesday " again, which is the fault the `truncate` fix
                // below was already about. Each of those columns is now the
                // width of its own heading and nothing more, so this one goes
                // 94px to 208px at 1280 and 180px to 294px at 1366 without
                // the table getting wider.
                sortable: true,
                testid: IDS.sort("title"),
                value: (c) => (c.title || "").toLowerCase(),
                // **`block`, which `truncate` needs and an anchor is not.**
                // `text-overflow: ellipsis` only applies to a block box, so on
                // an inline `<a>` the name was clipped mid-word with nothing
                // marking it — two briefs called "Tuesday quiz" and "Tuesday
                // menu" both read "Tuesday " and were indistinguishable in the
                // one column you pick a row by. The Brand cell below has
                // always said `block truncate`; this is the same thing.
                // `title` is what gives the whole name back on hover.
                cell: (c) => (
                    <Link
                        to={`/admin/campaigns/${c.id}`}
                        onClick={(e) => e.stopPropagation()}
                        title={c.title || undefined}
                        className={`block truncate ${CALM} hover:text-primary-ink ${FOCUS}`}
                    >
                        {c.title}
                    </Link>
                ),
            },
            {
                key: "brand_name",
                mobile: "meta",
                header: "Brand",
                sortable: true,
                hideBelow: true,
                width: "w-36",
                cell: (c) => (
                    <span className="block truncate text-muted-foreground">
                        {c.brand_name || "Unknown brand"}
                    </span>
                ),
            },
            {
                key: "status",
                mobile: "meta",
                header: "Status",
                sortable: true,
                width: "w-36",
                cell: (c) => (
                    <StatusTag state={c.status} label={CAMPAIGN_STATUS_META[c.status]?.label} />
                ),
            },
            {
                key: "when",
                mobile: "meta",
                header: "When",
                hideBelow: true,
                width: "w-40",
                // A date range is the one value here that legitimately runs
                // past its column ("21 Dec 2026 – 18 Jan 2027"), and
                // `whitespace-nowrap` alone clipped it with no ellipsis, so
                // the year was simply missing. `truncate` is nowrap *plus* the
                // ellipsis, and the title carries the rest.
                cell: (c) => (
                    <span className="block truncate text-muted-foreground" title={campaignWhen(c)}>
                        {campaignWhen(c)}
                    </span>
                ),
            },
            {
                key: "applied",
                mobile: "trailing",
                header: "Applied",
                sortable: true,
                numeric: true,
                width: "w-20",
                testid: IDS.sort("applied"),
                value: (c) => c.applied ?? 0,
                cell: (c) => <span data-testid={IDS.rowApplied(c.id)}>{c.applied ?? 0}</span>,
            },
            {
                key: "approved",
                header: "Approved",
                sortable: true,
                numeric: true,
                width: "w-24",
                testid: IDS.sort("approved"),
                value: (c) => c.approved ?? 0,
                // **A zero wears no colour, in either of these two columns.**
                // Green on "0 approved" and red on "0 rejected" is a tone
                // applied to an absence — and down a table that is mostly
                // zeroes it is the colour, not the number, that stops being
                // read. The same rule the money hero's stuck figure holds.
                cell: (c) => (
                    <span
                        data-testid={IDS.rowApproved(c.id)}
                        className={c.approved ? "text-state-approved" : ""}
                    >
                        {c.approved ?? 0}
                    </span>
                ),
            },
            {
                key: "rejected",
                header: "Rejected",
                sortable: true,
                numeric: true,
                width: "w-24",
                value: (c) => c.rejected ?? 0,
                cell: (c) => (
                    <span
                        data-testid={IDS.rowRejected(c.id)}
                        className={c.rejected ? "text-state-rejected" : ""}
                    >
                        {c.rejected ?? 0}
                    </span>
                ),
            },
            {
                key: "created",
                header: "Created",
                sortable: true,
                numeric: true,
                // Wider than its heading, alone among these: the heading is
                // the shorter string here ("Created" against "21 Dec 2026"),
                // and at 1366 the date was losing its year to the scroller.
                width: "w-28",
                hideBelow: true,
                testid: IDS.sort("created"),
                value: (c) => new Date(c.created_at || 0).getTime() || null,
                cell: (c) => (
                    <span className="whitespace-nowrap text-muted-foreground">
                        {formatDate(c.created_at)}
                    </span>
                ),
            },
        ],
        [],
    );

    const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);

    const filtered = Boolean(brand || campaign || status || type || from || to);

    const clearFilters = () => {
        setStatCard("");
        setBrand("");
        setCampaign("");
        setStatus("");
        setType("");
        setFrom(null);
        setTo(null);
    };

    const chips = [
        { key: "brand", label: "Brand", value: brand ? (brandOptions.find((o) => o.value === brand) || {}).label || brand : "", onRemove: () => setBrand("") },
        { key: "campaign", label: "Campaign", value: campaign ? (campaignOptions.find((o) => o.value === campaign) || {}).label || campaign : "", onRemove: () => setCampaign("") },
        { key: "status", label: "Status", value: status ? (STATUS_OPTIONS.find((o) => o.value === status) || {}).label || status : "", onRemove: () => { setStatus(""); setStatCard(""); } },
        { key: "type", label: "Type", value: type ? (TYPE_OPTIONS.find((o) => o.value === type) || {}).label || type : "", onRemove: () => setType("") },
        { key: "from", label: "From", value: from ? formatDate(from.toISOString()) : "", onRemove: () => setFrom(null) },
        { key: "to", label: "To", value: to ? formatDate(to.toISOString()) : "", onRemove: () => setTo(null) },
    ];

    // Only a filter card reaches this now: the totals are readouts and have no
    // handler at all, which is the half of the fix that cannot regress.
    const applyCard = (card) => {
        if (statCard === card.key) {
            clearFilters();
            return;
        }
        setStatCard(card.key);
        setStatus(card.status || "");
        setBrand("");
        setCampaign("");
        setType("");
        setFrom(null);
        setTo(null);
    };

    if (openCampaign) {
        return (
            <CampaignDetail
                campaignId={openCampaign}
                onBack={() => setOpenCampaign(null)}
                onChanged={refresh}
            />
        );
    }

    return (
        <section data-testid={IDS.section}>
            <SectionHeader
                kicker="Overview"
                title="The marketplace, from the inside"
                blurb="What is owed, what is waiting, and the briefs behind both."
                onRefresh={load}
                refreshTestId={IDS.refresh}
            />

            {/* Band one and band two. The shape is reserved while they
                load, so nothing below moves when the figures land. */}
            {!data ? (
                <div className="mt-8">
                    <BandsSkeleton />
                </div>
            ) : (
                <div data-testid={IDS.stats} className="mt-8">
                    <MoneyHero
                        allAccess={allAccess}
                        period={data.period}
                        series={data.paid_series}
                        payouts={data.payouts}
                    />
                    <Operating
                        campaigns={data.campaigns}
                        operations={data.operations}
                    />
                    <NeedsDoing awaiting={data.awaiting} allAccess={allAccess} />
                </div>
            )}

            {/* Band three opens on the status strip, which is the three
                filter tiles at the size a filter wants to be. */}
            <div
                data-testid={IDS.statusStrip}
                className="mt-8 flex flex-wrap items-center gap-2"
            >
                <span className="text-label text-muted-foreground">Briefs</span>
                {STATUS_FILTERS.map((f) => {
                    const on = statCard === f.key;
                    return (
                        <button
                            key={f.key}
                            type="button"
                            aria-pressed={on}
                            onClick={() => applyCard(f)}
                            data-testid={IDS.stat(f.key)}
                            className={
                                `inline-flex items-center gap-2 rounded-pill border px-3 py-1 text-meta ${CALM} ${FOCUS} ` +
                                (on
                                    ? "border-primary bg-primary/10 text-primary-ink"
                                    : "border-border bg-card hover:border-primary/40")
                            }
                        >
                            {f.label}
                            <span className="app-figure">{data?.campaigns?.[f.key] ?? "—"}</span>
                        </button>
                    );
                })}
            </div>

            {/* Filters, and the sort row that doubles as the table header:
                both stay on screen, because the column you sorted by is the
                thing you most need labelled forty rows down. */}
            {/* **`bleed` matches this page's own gutter, which is 16px.** The
                default is `-mx-5 px-5 md:-mx-6 md:px-6`, written for a
                container padded 20/24 — and `StickyBar`'s own comment says to
                match the page. The console's content column is inset 16px at
                every width (measured: 358 of 390, 512 of 768, 1024 of 1280,
                1184 of 1440), so the default pulled the bar 4px past the
                viewport on a phone and 8px on a laptop, and the Overview was
                the one console screen you could scroll sideways. */}
            <StickyBar
                level="headerFromMd"
                bleed="-mx-4 px-4"
                testid={STICKY_BAR.adminSection}
                className="mt-6"
            >
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <FilterSelect
                    label="Any brand"
                    value={brand}
                    // Picking a brand drops the campaign: the campaign under
                    // it may belong to somebody else, and a scope naming a
                    // brief outside the brand beside it is a page describing
                    // two different sets at once.
                    onChange={(v) => {
                        setBrand(v);
                        setCampaign("");
                    }}
                    options={brandOptions}
                    testid={IDS.filterBrand}
                />
                <FilterSelect
                    label="Any campaign"
                    value={campaign}
                    onChange={setCampaign}
                    options={campaignOptions}
                    testid={IDS.filterCampaign}
                />
                <FilterSelect
                    label="Any status"
                    value={status}
                    onChange={(v) => {
                        setStatus(v);
                        setStatCard("");
                    }}
                    options={STATUS_OPTIONS}
                    testid={IDS.filterStatus}
                />
                <FilterSelect
                    label="Any type"
                    value={type}
                    onChange={setType}
                    options={TYPE_OPTIONS}
                    testid={IDS.filterType}
                />
                <DateFilter label="From" value={from} onChange={setFrom} testid={IDS.filterDateFrom} />
                <DateFilter label="To" value={to} onChange={setTo} testid={IDS.filterDateTo} />
                {filtered && (
                    <button
                        type="button"
                        onClick={clearFilters}
                        data-testid={IDS.filterClear}
                        className="inline-flex items-center gap-1.5 text-label text-muted-foreground transition-colors duration-150 hover:text-primary-ink"
                    >
                        <X className="h-3.5 w-3.5" />
                        Clear
                    </button>
                )}
            </div>

            <FilterChips chips={chips} onClearAll={clearFilters} className="mt-3" />

            </StickyBar>

            <DataTable
                columns={columns}
                rows={sorted}
                rowKey={(c) => c.id}
                rowTestId={(c) => IDS.row(c.id)}
                sort={sort}
                onSortChange={setSort}
                focused={focused}
                onFocus={setFocused}
                onOpen={(i) => sorted[i] && setOpenCampaign(sorted[i].id)}
                loading={!data}
                testid={IDS.table}
                empty={
                    <ListEmptyState
                        Icon={Sparkles}
                        testid={IDS.empty}
                        filtered={filtered}
                        onClearFilters={clearFilters}
                        emptyTitle="No campaigns yet."
                        emptyBody="Every brief a brand drafts appears here, from draft through to closed, with its applicant counts."
                        filteredTitle="No campaign matches those filters."
                        filteredBody="Widen the brand, status, type or date range."
                    />
                }
            />

            {data && rows.length > 0 && (
                <p
                    data-testid={IDS.count}
                    className="mt-4 text-label text-muted-foreground"
                >
                    {rows.length} of {data.campaign_summary.length} campaigns
                    {data.summary_truncated ? " · list capped at 200" : ""}
                </p>
            )}
        </section>
    );
}

// ---------------------------------------------------------------------------
// One campaign's applicants, in three columns
// ---------------------------------------------------------------------------

const COLUMNS = [
    { key: "applied", label: "Applied", empty: "Nobody has applied yet." },
    { key: "approved", label: "Approved", empty: "Nobody taken on yet." },
    { key: "rejected", label: "Rejected", empty: "Nobody turned away." },
];

function CampaignDetail({ campaignId, onBack, onChanged }) {
    const [data, setData] = useState(null);
    const [busyId, setBusyId] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const load = useCallback(async () => {
        setData(null);
        try {
            const { data: d } = await api.get(`/admin/campaigns/${campaignId}/applicants`);
            setData(d);
        } catch (e) {
            notifyError(e);
            onBack();
        }
    }, [campaignId, onBack]);

    useEffect(() => {
        load();
    }, [load]);

    const run = async (entry, request, message) => {
        setBusyId(entry.collaboration_id);
        try {
            await request();
            notifySuccess(message);
            setConfirm(null);
            await load();
            onChanged?.();
        } catch (e) {
            notifyError(e);
        } finally {
            setBusyId(null);
            setSubmitting(false);
        }
    };

    const advance = (entry) =>
        run(
            entry,
            () =>
                api.post(`/admin/collaborations/${entry.collaboration_id}/advance`, {
                    from_state: entry.state,
                }),
            "Moved forward",
        );

    const decline = (entry) =>
        setConfirm({
            kicker: "Decline applicant",
            title: `Turn down ${entry.name || "this creator"}?`,
            description: "They're told why. Nothing was agreed, so nothing is owed.",
            confirmLabel: "Decline",
            onSubmit: (body) => {
                setSubmitting(true);
                run(
                    entry,
                    () =>
                        api.post(`/admin/collaborations/${entry.collaboration_id}/decline`, body),
                    "Application declined",
                );
            },
        });

    const cancel = (entry) =>
        setConfirm({
            kicker: "Cancel collaboration",
            title: `Cancel ${entry.name || "this creator"}'s collaboration?`,
            description:
                "The creator is told and any pending payout is voided. If they were already paid, refund it instead.",
            confirmLabel: "Cancel collaboration",
            onSubmit: (body) => {
                setSubmitting(true);
                run(
                    entry,
                    () =>
                        api.post(`/admin/collaborations/${entry.collaboration_id}/cancel`, body),
                    "Collaboration cancelled",
                );
            },
        });

    return (
        <section data-testid={DETAIL_IDS.panel}>
            <button
                type="button"
                onClick={onBack}
                data-testid={DETAIL_IDS.back}
                className="inline-flex items-center gap-1.5 text-label text-muted-foreground transition-colors duration-150 hover:text-primary-ink"
            >
                <ArrowLeft className="h-3.5 w-3.5" />
                All campaigns
            </button>

            {!data ? (
                <div data-testid={DETAIL_IDS.skeleton} className="mt-6 space-y-6">
                    <Skeleton className="h-8 w-2/3" />
                    <div className="grid gap-4 lg:grid-cols-3">
                        {COLUMNS.map((c) => (
                            <div key={c.key} className="rounded-md border border-border bg-card">
                                <ListSkeleton rows={3} />
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <>
                    <div className="mt-6">
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusTag
                                state={data.campaign.status}
                                label={CAMPAIGN_STATUS_META[data.campaign.status]?.label}
                                chip
                            />
                            <span className="text-label text-muted-foreground">
                                {(data.campaign.campaign_type || "").replace(/_/g, " ")} ·{" "}
                                {campaignWhen(data.campaign)}
                            </span>
                        </div>
                        <h2
                            data-testid={DETAIL_IDS.title}
                            className="mt-3 font-bold text-h1 leading-none tracking-tight"
                        >
                            {data.campaign.title}
                        </h2>
                        <p className="mt-3 text-meta text-muted-foreground">
                            {[
                                data.campaign.brand_name,
                                feeFigure(data.campaign.budget_per_creator) != null
                                    ? `₹${formatRupees(data.campaign.budget_per_creator)} per creator`
                                    : null,
                                `${data.campaign.filled_slots}/${data.campaign.creators_needed} filled`,
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </p>
                    </div>

                    <div className="mt-8 grid gap-4 lg:grid-cols-3">
                        {COLUMNS.map((col) => {
                            const entries = data[col.key] || [];
                            return (
                                <div
                                    key={col.key}
                                    data-testid={DETAIL_IDS.column(col.key)}
                                    className="rounded-md border border-border bg-card"
                                >
                                    <div className="flex items-baseline justify-between border-b border-border px-5 py-4">
                                        <p className="text-label text-muted-foreground">
                                            {col.label}
                                        </p>
                                        <span
                                            data-testid={DETAIL_IDS.columnCount(col.key)}
                                            className="app-figure text-body-lg leading-none"
                                        >
                                            {entries.length}
                                        </span>
                                    </div>

                                    {entries.length === 0 ? (
                                        <p
                                            data-testid={DETAIL_IDS.columnEmpty(col.key)}
                                            className="px-5 py-8 text-center text-meta text-muted-foreground"
                                        >
                                            {col.empty}
                                        </p>
                                    ) : (
                                        <ul className="divide-y divide-divider">
                                            {entries.map((e) => (
                                                <ApplicantRow
                                                    key={e.collaboration_id}
                                                    entry={e}
                                                    column={col.key}
                                                    busy={busyId === e.collaboration_id}
                                                    onAdvance={advance}
                                                    onDecline={decline}
                                                    onCancel={cancel}
                                                />
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            <ConfirmDialog
                open={Boolean(confirm)}
                onOpenChange={(v) => !v && setConfirm(null)}
                submitting={submitting}
                destructive
                kicker={confirm?.kicker}
                title={confirm?.title || ""}
                description={confirm?.description}
                confirmLabel={confirm?.confirmLabel}
                placeholder="What should they know?"
                onSubmit={(body) => confirm?.onSubmit(body)}
            />
        </section>
    );
}

function ApplicantRow({ entry, column, busy, onAdvance, onDecline, onCancel }) {
    // Only offer the move that is actually ours; the brand owns accepting and
    // approving content, and the server refuses those from here.
    const adminCanMove = ["applied", "commercial_agreed", "slot_booked", "content_approved"]
        .includes(entry.state);

    return (
        <li
            data-testid={DETAIL_IDS.creator(entry.collaboration_id)}
            className="px-5 py-4"
        >
            <div className="flex items-start gap-3">
                <CreatorAvatar creator={entry} size="h-10 w-10" />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-meta">{entry.name || "Unnamed"}</p>
                    <p className="truncate text-meta text-muted-foreground">
                        {entry.instagram_handle ? `@${entry.instagram_handle}` : "No handle"}
                        {typeof entry.follower_count === "number"
                            ? ` · ${formatCompact(entry.follower_count)}`
                            : ""}
                    </p>
                </div>
                <StatusTag state={entry.state} />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground">
                <span className="inline-flex items-baseline">
                    Quoted
                    <IndianRupee className="ml-1.5 h-3 w-3" />
                    {formatRupees(entry.quoted_rate)}
                </span>
                <span className="inline-flex items-baseline">
                    Agreed
                    <IndianRupee className="ml-1.5 h-3 w-3" />
                    {entry.agreed_amount != null ? formatRupees(entry.agreed_amount) : "—"}
                </span>
            </div>

            {entry.exit_reason && (
                <p className="mt-2 text-body leading-relaxed text-muted-foreground">
                    {entry.exit_reason}
                </p>
            )}

            {column !== "rejected" && (
                <div className="mt-3 flex flex-wrap gap-2">
                    {adminCanMove && (
                        <Button
                            type="button"
                            disabled={busy}
                            onClick={() => onAdvance(entry)}
                            data-testid={DETAIL_IDS.creatorAdvance(entry.collaboration_id)}
                            className="h-9 rounded-full bg-primary px-3 text-meta text-primary-foreground hover:bg-primary-hover"
                        >
                            Move forward
                        </Button>
                    )}
                    {column === "applied" ? (
                        <Button
                            type="button"
                            variant="outline"
                            disabled={busy}
                            onClick={() => onDecline(entry)}
                            data-testid={DETAIL_IDS.creatorDecline(entry.collaboration_id)}
                            className="h-9 rounded-full border-state-rejected/30 bg-transparent px-3 text-meta text-state-rejected hover:bg-state-rejected-wash"
                        >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" />
                            Decline
                        </Button>
                    ) : (
                        <Button
                            type="button"
                            variant="outline"
                            disabled={busy}
                            onClick={() => onCancel(entry)}
                            data-testid={DETAIL_IDS.creatorCancel(entry.collaboration_id)}
                            className="h-9 rounded-full border-state-rejected/30 bg-transparent px-3 text-meta text-state-rejected hover:bg-state-rejected-wash"
                        >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" />
                            Cancel
                        </Button>
                    )}
                </div>
            )}
        </li>
    );
}
