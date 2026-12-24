// Every brief in every state, with the decision the state allows: approve or
// send back while it's in review, pause/resume/close/edit while it's live.
//
// **The row was the workbench and is now the index.** Six buttons in a row of
// ten is sixty controls on a screen, which is how a list stops being readable
// as a list — so the row keeps the one decision its state is waiting on, and
// the peek panel carries the rest plus who is on the brief. The chevron still
// opens that panel, because that is what it always meant.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
    ArrowUpRight,
    BadgeCheck,
    Download,
    Pause,
    Pencil,
    Play,
    Search,
    Send,
    SlidersHorizontal,
    Sparkles,
    Star,
    X,
    XCircle,
} from "lucide-react";

import { notifyError, notifySuccess } from "@/lib/feedback";
import { api } from "@/lib/api";
import { useArrivingFilter, useClearArrivingFilter } from "@/lib/arrivingFilter";
import { isBarter, isTravelOnly } from "@/lib/compensation";
import { EXECUTION_FILTERS } from "@/lib/execution";
import { canShare, shareCode } from "@/lib/shareLink";
import ShareButton from "@/components/ShareButton";
import { formatDate, formatTime } from "@/lib/time";
import CampaignStatusBar from "@/components/campaign/CampaignStatusBar";
import ExecutionBadge from "@/components/ExecutionBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    ADMIN_CAMPAIGNS as IDS,
    ADMIN_PEEK,
    ADMIN_TABLE as TABLE_IDS,
    EXECUTION,
    PERFORMANCE as PERF_IDS,
} from "@/constants/testIds";
import { FilterChips, ListEmptyState } from "@/components/data/DenseView";

import InviteCreatorsDialog from "./InviteCreatorsDialog";
import { CampaignEditDialog, ConfirmDialog } from "./dialogs";
import { CreateCampaignDialog } from "./CreateDialogs";
import { downloadPostsReport } from "./Performance";
import DataTable, { sortRows } from "./console/DataTable";
import BrandFilter from "./console/BrandFilter";
import ListDetail, {
    DetailHero,
    PersonRow,
    PickCard,
    Ring,
    StatBlock,
    usePair,
} from "./console/ListDetail";
import PeekPanel from "./console/PeekPanel";
import SaveFilter from "./console/SaveFilter";
import { PeekButton, RowButton } from "./console/RowActions";
import { fee, rupees } from "./console/format";
import { CALM, FOCUS, TEXT, labelFor } from "./console/tokens";
import useListState from "./console/useListState";
import useTableKeys from "./console/useTableKeys";
import {
    CAMPAIGN_STATUS_META,
    DateFilter,
    FilterSelect,
    INVITABLE_STATUSES,
    PageHead,
    PillTabs,
    endOfDay,
    formatRupees,
} from "./shared";

const PAGE_SIZE = 50;

/** The day of the shoot, or the first of the days it can happen on. */
const shootDay = (c) => c.event_date || c.start_date;
const dayOf = (iso) => formatDate(iso, { day: "numeric", year: undefined });

const STATUS_OPTIONS = Object.entries(CAMPAIGN_STATUS_META).map(([value, m]) => ({
    value,
    label: m.label,
}));

const LIVE_STATUSES = ["upcoming", "open", "in_progress"];

// Mirrors `DELIVERED_COLLAB_STATES`: whose post is in, so the report has a row.
const DELIVERED_STATES = ["content_submitted", "content_approved", "in_payment", "closed"];

const DEFAULTS = {
    q: "",
    status: "live",
    // Set by arriving from the analytics supply panel, which counted briefs
    // by exactly these two. A keyword search over titles would open a
    // different set from the figure that offered the link.
    category: "",
    city: "",
    // "" = every campaign, "1" = only the ones we would show a prospect.
    showcase: "",
    execution: "",
    from: null,
    to: null,
    page: 1,
    sort: { key: "created_at", dir: "desc" },
};

// What the list can be put in order of. The cards carry the rest.
const SORTS = [
    { key: "created_at", header: "Newest", sortable: true, value: (c) => new Date(c.created_at || 0).getTime() },
    { key: "title", header: "Name", sortable: true, value: (c) => c.title || "" },
    { key: "start_date", header: "Shoot day", sortable: true, value: (c) => (shootDay(c) ? new Date(shootDay(c)).getTime() : null) },
    { key: "open", header: "Most seats open", sortable: true, value: (c) => c.creators_needed - c.filled_slots },
    {
        // The internal id. Staff screens only: creators and brands are never
        // sent it.
        key: "reference",
        header: "ID",
        sortable: true,
        value: (c) => c.reference || "",
    },
];
/** Which way round each order starts. */
const SORT_DIR = { created_at: "desc", open: "desc" };

// The four questions the list is opened with. "Live" and "Finished" are each
// more than one status, and the server decides which.
const TABS = [
    { key: "live", label: "Live" },
    { key: "pending_review", label: "To approve" },
    { key: "draft", label: "Drafts" },
    { key: "finished", label: "Finished" },
];

const STAGE_KEYS = ["", ...TABS.map((t) => t.key)];

const asDate = (v) => (v ? new Date(v) : null);

/** What a brief is worth, said honestly: barter never renders as a figure. */
const money = (c) =>
    isBarter(c)
        ? "Barter"
        : `${fee(c.budget_per_creator)}${isTravelOnly(c) ? " travel" : ""}`;

const hasPosts = (c) => (c.creators || []).some((r) => DELIVERED_STATES.includes(r.state));

function OpenCampaign({ campaign }) {
    return (
        <Button asChild variant="outline" className="ml-auto">
            <Link to={`/admin/campaigns/${campaign.id}`} data-testid={IDS.open(campaign.id)}>
                Open
                <ArrowUpRight className="ml-1.5 h-4 w-4" />
            </Link>
        </Button>
    );
}

/** One brief: its picture, its three numbers and everybody on it. */
function CampaignDetail({ campaign: c, onRefund }) {
    const day = shootDay(c);
    return (
        <>
            <DetailHero src={c.cover_image_url} over={c.brand_name} title={c.title} />
            <div className="p-[1.625rem] pt-[1.375rem]">
                <div className="flex flex-wrap gap-3">
                    <StatBlock
                        loud
                        value={`${c.filled_slots} of ${c.creators_needed}`}
                        label="creators"
                    />
                    <StatBlock value={day ? dayOf(day) : "Not set"} label="shoot day" />
                    <StatBlock value={money(c)} label={isBarter(c) ? "no fee" : "each"} />
                </div>
                <CampaignStatusBar campaign={c} className="mt-5" />
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
                    {c.reference && <span>{c.reference}</span>}
                    <ExecutionBadge campaign={c} />
                    {c.area && <span>{c.area}</span>}
                    {c.showcase && (
                        <span data-testid={PERF_IDS.showcaseBadge(c.id)} className="inline-flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 fill-current" /> Showcase
                        </span>
                    )}
                </p>
                {c.review_reason && c.status === "draft" && (
                    <p
                        data-testid={IDS.reviewReason(c.id)}
                        className="mt-4 rounded-lg bg-muted p-4 text-body"
                    >
                        Sent back: {c.review_reason}
                    </p>
                )}
                {c.creators.length === 0 ? (
                    <p data-testid={IDS.creatorsEmpty(c.id)} className="mt-5 text-body text-muted-foreground">
                        Nobody has applied yet.
                    </p>
                ) : (
                    <ul data-testid={IDS.creators(c.id)} className="mt-5">
                        {c.creators.map((r) => (
                            <PersonRow
                                key={r.collaboration_id}
                                testid={IDS.creatorRow(r.collaboration_id)}
                                to={`/admin/collaborations/${r.collaboration_id}`}
                                name={r.name || "Unnamed"}
                                sub={[
                                    labelFor(r.state),
                                    r.scheduled_at &&
                                        `${dayOf(r.scheduled_at)}, ${formatTime(r.scheduled_at)}`,
                                    r.agreed_amount != null && rupees(r.agreed_amount),
                                ]
                                    .filter(Boolean)
                                    .join(", ")}
                                ask={r.state === "applied" ? "Review" : undefined}
                                done={r.state === "slot_booked" || r.state === "closed"}
                            >
                                {r.payment_state === "paid" && (
                                    <RowButton
                                        tone="bad"
                                        onClick={() => onRefund(r, c)}
                                        testid={`admin-collab-refund-${r.collaboration_id}`}
                                    >
                                        Refund
                                    </RowButton>
                                )}
                            </PersonRow>
                        ))}
                    </ul>
                )}
            </div>
        </>
    );
}

export default function AdminCampaigns({
    brandFilter,
    onClearBrand,
    onChanged,
    allAccess = true,
}) {
    const [params, setParams] = useSearchParams();
    const [creating, setCreating] = useState(false);
    const pair = usePair();
    const [data, setData] = useState(null);
    const [busyId, setBusyId] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [confirm, setConfirm] = useState(null);
    const [editFor, setEditFor] = useState(null);
    const [inviteFor, setInviteFor] = useState(null);
    const [focused, setFocused] = useState(-1);
    const [peekId, setPeekId] = useState(null);
    const { state, patch, reset, scrollRef, saved, save, apply } = useListState(
        "campaigns",
        DEFAULTS,
    );
    const [more, setMore] = useState(false);
    const { q, status, category, city, showcase, execution, from, to, page, sort } = state;
    const [typed, setTyped] = useState(q);
    const location = useLocation();

    useEffect(() => {
        // A set that names no stage means every stage, not the tab the
        // list happens to open on.
        if (location.state?.savedFilter) apply({ status: "", ...location.state.savedFilter });
    }, [location.state, apply]);

    // **Arrived from the Overview's "Live briefs".** That figure counts
    // exactly `LIVE_CAMPAIGN_STATUSES`, so the link it offers has to land on
    // the same set — a figure whose one next step opens an unfiltered list is
    // the health panel's `?panel=suggested` fault again, where the control
    // existed and the screen read nothing.
    useArrivingFilter(["status"], (next) => patch({ ...next, page: 1 }));

    // The header's red button lands here from any screen. The parameter goes
    // once it has been read, or a reload would open the form again.
    useEffect(() => {
        if (params.get("action") !== "new") return;
        if (allAccess) setCreating(true);
        const next = new URLSearchParams(params);
        next.delete("action");
        setParams(next, { replace: true });
    }, [params, setParams, allAccess]);
    const dropArriving = useClearArrivingFilter(["status"]);

    useEffect(() => {
        const t = setTimeout(() => {
            if (typed.trim() !== q) patch({ q: typed.trim(), page: 1 });
        }, 300);
        return () => clearTimeout(t);
    }, [typed, q, patch]);

    // Arriving from the Brands section resets to their first page — but only
    // when the brand actually changes. Running it on mount too would undo the
    // page the session remembered, which is the one thing coming back from a
    // detail page is supposed to preserve.
    const lastBrand = useRef(brandFilter);
    useEffect(() => {
        if (lastBrand.current === brandFilter) return;
        lastBrand.current = brandFilter;
        patch({ page: 1 });
    }, [brandFilter, patch]);

    const load = useCallback(async () => {
        setData(null);
        try {
            const { data: d } = await api.get("/admin/campaigns", {
                params: {
                    page,
                    page_size: PAGE_SIZE,
                    ...(q ? { q } : {}),
                    ...(status ? { status } : {}),
                    ...(category ? { category } : {}),
                    ...(city ? { city } : {}),
                    ...(showcase ? { showcase: true } : {}),
                    ...(execution ? { execution_owner: execution } : {}),
                    ...(brandFilter ? { brand_id: brandFilter } : {}),
                    ...(from ? { date_from: new Date(from).toISOString() } : {}),
                    ...(to ? { date_to: endOfDay(new Date(to)).toISOString() } : {}),
                },
            });
            setData(d);
        } catch (e) {
            notifyError(e);
            setData({ campaigns: [], total: 0, pages: 0 });
        }
    }, [page, q, status, category, city, showcase, execution, brandFilter, from, to]);

    useEffect(() => {
        load();
    }, [load]);

    const run = useCallback(
        async (id, fn, msg) => {
            setBusyId(id);
            setSubmitting(true);
            try {
                await fn();
                notifySuccess(msg);
                setConfirm(null);
                setEditFor(null);
                await load();
                onChanged?.();
            } catch (e) {
                notifyError(e);
                // A 409 means somebody else moved it; the list is now wrong.
                if (e?.response?.status === 409) await load();
            } finally {
                setBusyId(null);
                setSubmitting(false);
            }
        },
        [load, onChanged],
    );

    // One table of what can be done to a brief, so the row, the panel and the
    // keyboard cannot offer three different sets.
    const actions = useMemo(
        () => ({
            approve: (c) =>
                run(
                    c.id,
                    () => api.post(`/admin/campaigns/${c.id}/approve`),
                    "Campaign approved — it's live",
                ),
            publish: (c) =>
                run(
                    c.id,
                    () => api.post(`/admin/campaigns/${c.id}/publish`),
                    "Campaign is live",
                ),
            report: (c) =>
                downloadPostsReport(c).catch((err) =>
                    notifyError(err, { fallback: "The report couldn't be downloaded." }),
                ),
            resume: (c) =>
                run(c.id, () => api.post(`/admin/campaigns/${c.id}/resume`, {}), "Campaign resumed"),
            invite: (c) => setInviteFor(c),
            edit: (c) => setEditFor(c),
            reject: (c) =>
                setConfirm({
                    campaign: c,
                    kicker: "Send back",
                    title: `Send “${c.title}” back?`,
                    description:
                        "It returns to the brand as a draft with your reason attached, so they can fix it and resubmit.",
                    confirmLabel: "Send back",
                    request: (body) => api.post(`/admin/campaigns/${c.id}/reject`, body),
                    success: "Sent back to the brand",
                }),
            pause: (c) =>
                setConfirm({
                    campaign: c,
                    kicker: "Pause campaign",
                    title: `Pause “${c.title}”?`,
                    description:
                        "It comes off the creator feed and stops taking applications. Work already under way carries on. Resume puts it back.",
                    confirmLabel: "Pause campaign",
                    request: (body) => api.post(`/admin/campaigns/${c.id}/pause`, body),
                    success: "Campaign paused",
                }),
            close: (c) =>
                setConfirm({
                    campaign: c,
                    kicker: "Close campaign",
                    title: `Close “${c.title}” for good?`,
                    description:
                        "Applications still waiting are declined with your reason; collaborations under way are untouched. This can't be reopened.",
                    confirmLabel: "Close campaign",
                    request: (body) => api.post(`/admin/campaigns/${c.id}/close`, body),
                    success: "Campaign closed",
                }),
            refund: (row, campaign) =>
                setConfirm({
                    campaign,
                    kicker: "Refund payout",
                    title: `Refund ₹${formatRupees(row.creator_payout)} from ${row.name || "this creator"}?`,
                    description:
                        "Records that the money came back — it doesn't move it. The collaboration is cancelled with it, and if the brand already settled, the amount is flagged as owed back to them.",
                    confirmLabel: "Record refund",
                    extra: {
                        name: "refund_reference",
                        label: "Refund reference (optional)",
                        placeholder: "UTR or transaction id",
                    },
                    request: (body) => api.post(`/admin/payments/${row.payment_id}/refund`, body),
                    success: "Refund recorded — collaboration cancelled",
                }),
        }),
        [run],
    );

    const raw = useMemo(() => data?.campaigns || [], [data]);
    const rows = useMemo(() => sortRows(raw, SORTS, sort), [raw, sort]);
    const peek = useMemo(() => rows.find((c) => c.id === peekId) || (pair ? rows[0] : null) || null,
        [rows, peekId, pair]);

    const openPeek = useCallback(
        (i) => {
            setFocused(i);
            setPeekId(rows[i]?.id ?? null);
        },
        [rows],
    );

    useTableKeys({
        count: rows.length,
        focused,
        setFocused,
        onOpen: openPeek,
        onApprove: (i) => {
            const c = rows[i];
            if (!c) return;
            if (c.status === "pending_review") actions.approve(c);
            else if (c.status === "paused") actions.resume(c);
        },
        onReject: (i) => {
            const c = rows[i];
            if (c?.status === "pending_review") actions.reject(c);
        },
        onEscape: () => (peekId ? setPeekId(null) : setFocused(-1)),
        enabled: !confirm && !editFor && !inviteFor,
    });

    const filtered = Boolean(q || (status && status !== DEFAULTS.status) || showcase || execution || brandFilter || from || to);
    const pages = data?.pages || 0;

    const brandName = useMemo(
        () => rows.find((c) => c.brand_id === brandFilter)?.brand_name,
        [rows, brandFilter],
    );

    // The tabs and the brand picker already show what they are set to; only what
    // sits behind "Filters" needs saying.
    const hidden = Boolean(
        q || category || city || showcase || execution || from || to || !STAGE_KEYS.includes(status),
    );

    const clearFilters = () => {
        setTyped("");
        reset();
        dropArriving();
        onClearBrand?.();
    };

    const chips = [
        { key: "search", label: "Title", value: q, onRemove: () => { setTyped(""); patch({ q: "", page: 1 }); } },
        {
            key: "brand",
            label: "Brand",
            value: brandFilter ? brandName || "Selected brand" : "",
            onRemove: () => onClearBrand?.(),
        },
        { key: "category", label: "Category", value: category, onRemove: () => patch({ category: "", page: 1 }) },
        { key: "city", label: "City", value: city, onRemove: () => patch({ city: "", page: 1 }) },
        { key: "showcase", label: "Showcase", value: showcase ? "Showcase only" : "", onRemove: () => patch({ showcase: "" }) },
        {
            key: "execution",
            label: "Run by",
            value: EXECUTION_FILTERS.find((o) => o.value === execution)?.label || "",
            onRemove: () => patch({ execution: "", page: 1 }),
        },
        { key: "status", label: "Status", value: status, onRemove: () => patch({ status: "", page: 1 }) },
        { key: "from", label: "From", value: from ? formatDate(from) : "", onRemove: () => patch({ from: null, page: 1 }) },
        { key: "to", label: "To", value: to ? formatDate(to) : "", onRemove: () => patch({ to: null, page: 1 }) },
    ];

    const canInvite = peek && INVITABLE_STATUSES.includes(peek.status);
    const peekLive = peek && LIVE_STATUSES.includes(peek.status);

    const peekActions = peek && (
        <>
            {(peekLive || peek.status === "paused") && (
                <>
                    <PeekButton
                    disabled={busyId === peek.id}
                        onClick={() => actions.edit(peek)}
                        testid={IDS.edit(peek.id)}
                    >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                    </PeekButton>
                    {peek.status === "paused" ? (
                        <PeekButton
                    disabled={busyId === peek.id}
                            tone="primary"
                            onClick={() => actions.resume(peek)}
                            testid={ADMIN_PEEK.action("resume")}
                        >
                            <Play className="h-3.5 w-3.5" />
                            Resume
                        </PeekButton>
                    ) : (
                        <PeekButton
                    disabled={busyId === peek.id}
                            onClick={() => actions.pause(peek)}
                            testid={ADMIN_PEEK.action("pause")}
                        >
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                        </PeekButton>
                    )}
                    <PeekButton
                    disabled={busyId === peek.id}
                        tone="bad"
                        onClick={() => actions.close(peek)}
                        testid={IDS.close(peek.id)}
                    >
                        <XCircle className="h-3.5 w-3.5" />
                        Close
                    </PeekButton>
                </>
            )}
            {peek.status === "pending_review" && (
                <>
                    <PeekButton
                    disabled={busyId === peek.id}
                        tone="bad"
                        onClick={() => actions.reject(peek)}
                        testid={ADMIN_PEEK.action("send-back")}
                    >
                        <XCircle className="h-3.5 w-3.5" />
                        Send back
                    </PeekButton>
                    <PeekButton
                    disabled={busyId === peek.id}
                        tone="primary"
                        onClick={() => actions.approve(peek)}
                        testid={ADMIN_PEEK.action("approve")}
                    >
                        <BadgeCheck className="h-3.5 w-3.5" />
                        Approve
                    </PeekButton>
                </>
            )}
            {peek.staff_can_publish && (
                <PeekButton
                    disabled={busyId === peek.id}
                    tone="primary"
                    onClick={() => actions.publish(peek)}
                    testid={ADMIN_PEEK.action("publish")}
                >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Publish
                </PeekButton>
            )}
            {hasPosts(peek) && (
                <PeekButton
                    disabled={busyId === peek.id}
                    onClick={() => actions.report(peek)}
                    testid={ADMIN_PEEK.action("report")}
                >
                    <Download className="h-3.5 w-3.5" />
                    Download report
                </PeekButton>
            )}
            {canShare(peek) && (
                <ShareButton
                    code={shareCode(peek)}
                    title={peek.title}
                    variant="icon"
                />
            )}
            {canInvite && (
                <PeekButton
                    disabled={busyId === peek.id}
                    onClick={() => actions.invite(peek)}
                    testid={IDS.inviteOpen(peek.id)}
                >
                    <Send className="h-3.5 w-3.5" />
                    Invite
                </PeekButton>
            )}
        </>
    );
    const detail = peek && (
        <CampaignDetail campaign={peek} onRefund={actions.refund} />
    );

    return (
        <section data-testid={IDS.section}>
            <PageHead title="Campaigns">
                <PillTabs
                    label="Campaigns by stage"
                    value={status}
                    onChange={(key) => {
                        dropArriving();
                        setPeekId(null);
                        patch({ status: status === key ? "" : key, page: 1 });
                    }}
                    testid={IDS.tab}
                    tabs={TABS.map((t) => ({ ...t, count: data?.counts?.[t.key] }))}
                />
                <BrandFilter />
                <Button
                    variant="outline"
                    aria-expanded={more}
                    onClick={() => setMore((v) => !v)}
                    data-testid={IDS.more}
                >
                    <SlidersHorizontal className="mr-2 h-4 w-4" />
                    Filters
                </Button>
            </PageHead>

            {/* Opened by the red button in the header, which is drawn only for
                somebody who may use it. */}
            {allAccess && (
                <CreateCampaignDialog
                    open={creating}
                    onOpenChange={setCreating}
                    onCreated={() => load()}
                />
            )}

            {more && (
            <div
                data-testid={TABLE_IDS.toolbar}
                className={`app-card mb-5 flex flex-wrap items-center gap-2 !p-3`}
            >
                <div className="relative min-w-[12rem] flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        data-testid={IDS.search}
                        placeholder="Campaign title"
                        aria-label="Search campaigns"
                        className="pl-10"
                    />
                </div>
                <FilterSelect
                    dense
                    label="Any status"
                    value={status}
                    onChange={(v) => patch({ status: v, page: 1 })}
                    options={STATUS_OPTIONS}
                    testid={IDS.filterStatus}
                />
                <FilterSelect
                    dense
                    label="Run by anyone"
                    value={execution}
                    onChange={(v) => patch({ execution: v, page: 1 })}
                    options={EXECUTION_FILTERS.filter((o) => o.value !== "all")}
                    testid={EXECUTION.filter}
                />
                {/* A toggle, not a select: "showcase" has two states, and the
                    third one a select would imply ("not showcase") is not
                    something anybody goes looking for. */}
                <button
                    type="button"
                    aria-pressed={Boolean(showcase)}
                    onClick={() => patch({ showcase: showcase ? "" : "1", page: 1 })}
                    data-testid={PERF_IDS.showcaseFilter}
                    className={
                        `inline-flex h-10 flex-none items-center gap-1.5 rounded-pill border px-4 ${TEXT.body} ${CALM} ${FOCUS} ` +
                        (showcase
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-card hover:bg-muted")
                    }
                >
                    <Star className={"h-3.5 w-3.5 " + (showcase ? "fill-current" : "")} />
                    Showcase
                </button>
                <DateFilter
                    dense
                    label="From"
                    value={asDate(from)}
                    onChange={(d) => patch({ from: d ? d.toISOString() : null, page: 1 })}
                    testid={IDS.filterDateFrom}
                />
                <DateFilter
                    dense
                    label="To"
                    value={asDate(to)}
                    onChange={(d) => patch({ to: d ? d.toISOString() : null, page: 1 })}
                    testid={IDS.filterDateTo}
                />
                <FilterSelect
                    dense
                    label="Newest first"
                    value={sort?.key === "created_at" ? "" : sort?.key}
                    onChange={(v) =>
                        patch({
                            sort: v ? { key: v, dir: SORT_DIR[v] || "asc" } : DEFAULTS.sort,
                        })
                    }
                    options={SORTS.slice(1).map((o) => ({ value: o.key, label: `By ${o.header === "ID" ? "ID" : o.header.toLowerCase()}` }))}
                    testid={IDS.sort}
                />
                <SaveFilter onSave={save} disabled={!filtered} savedNames={saved.map((x) => x.name)} />
                {filtered && (
                    <button
                        type="button"
                        onClick={clearFilters}
                        data-testid={IDS.filterClear}
                        className={`inline-flex items-center gap-1.5 ${TEXT.meta} ${CALM} text-muted-foreground hover:text-primary-ink ${FOCUS}`}
                    >
                        <X className="h-3.5 w-3.5" />
                        Clear
                    </button>
                )}
            </div>
            )}

            {hidden && (
                <div className="mb-3">
                    <FilterChips chips={chips} onClearAll={clearFilters} />
                </div>
            )}

            <ListDetail
                testid={ADMIN_PEEK.beside}
                detail={
                    pair && peek ? (
                        <>
                            {detail}
                            <div className="flex flex-wrap items-center gap-2 px-[1.625rem] pb-[1.625rem]">
                                {peekActions}
                                <OpenCampaign campaign={peek} />
                            </div>
                        </>
                    ) : null
                }
            >
            <DataTable
                columns={SORTS}
                rows={rows}
                rowKey={(c) => c.id}
                rowTestId={(c) => IDS.row(c.id)}
                sort={sort}
                settleKey={status}
                focused={focused}
                onFocus={setFocused}
                onOpen={openPeek}
                loading={!data}
                scrollRef={scrollRef}
                testid={IDS.list}
                selectedKey={pair ? peek?.id : undefined}
                card={(c, { selected }) => (
                    <PickCard
                        src={c.cover_image_url}
                        name={c.brand_name || c.title}
                        title={c.title}
                        sub={[c.brand_name, shootDay(c) && dayOf(shootDay(c))].filter(Boolean).join(", ")}
                        selected={selected}
                        end={
                            c.status === "draft" || c.status === "pending_review" ? (
                                <span className="flex-none text-meta font-medium">
                                    {CAMPAIGN_STATUS_META[c.status].label}
                                </span>
                            ) : (
                                <Ring
                                    done={c.filled_slots}
                                    total={c.creators_needed}
                                    label={`${c.filled_slots} of ${c.creators_needed} creators`}
                                />
                            )
                        }
                    />
                )}
                empty={
                    <ListEmptyState
                        Icon={Sparkles}
                        testid={IDS.empty}
                        filtered={Object.values(data?.counts || {}).some(Boolean) || hidden}
                        onClearFilters={clearFilters}
                        emptyTitle="No campaign has been posted yet."
                        emptyBody="They show up here as soon as one is drafted."
                        filteredTitle="No campaigns here."
                        filteredBody="Pick another tab, or clear the filters."
                    />
                }
            />

            {pages > 1 && (
                <div
                    data-testid={IDS.pagination}
                    className={`mt-3 flex items-center justify-between ${TEXT.meta} text-muted-foreground`}
                >
                    <span data-testid={IDS.pageLabel}>
                        Page {page} of {pages}
                    </span>
                    <div className="flex gap-1">
                        <RowButton
                            disabled={page <= 1}
                            onClick={() => patch({ page: Math.max(1, page - 1) })}
                            testid={IDS.pagePrev}
                        >
                            Previous
                        </RowButton>
                        <RowButton
                            disabled={page >= pages}
                            onClick={() => patch({ page: Math.min(pages, page + 1) })}
                            testid={IDS.pageNext}
                        >
                            Next
                        </RowButton>
                    </div>
                </div>
            )}

            </ListDetail>

            {/* Where there is no room beside the list, the same detail opens
                over it. */}
            <PeekPanel
                open={!pair && Boolean(peekId && peek)}
                onOpenChange={(o) => !o && setPeekId(null)}
                title={peek?.title || "Campaign"}
                subtitle={peek?.brand_name}
                href={peek ? `/admin/campaigns/${peek.id}` : undefined}
                actions={peekActions}
                flush
            >
                {detail}
            </PeekPanel>

            <ConfirmDialog
                open={Boolean(confirm)}
                onOpenChange={(v) => !v && setConfirm(null)}
                submitting={submitting}
                kicker={confirm?.kicker}
                title={confirm?.title || ""}
                description={confirm?.description}
                placeholder="What should the record say?"
                confirmLabel={confirm?.confirmLabel}
                extra={confirm?.extra}
                destructive
                onSubmit={(body) =>
                    run(confirm.campaign.id, () => confirm.request(body), confirm.success)
                }
            />

            <CampaignEditDialog
                campaign={editFor}
                open={Boolean(editFor)}
                onOpenChange={(v) => !v && setEditFor(null)}
                submitting={submitting}
                onSubmit={(changes) =>
                    run(
                        editFor.id,
                        () => api.patch(`/admin/campaigns/${editFor.id}`, changes),
                        "Campaign updated",
                    )
                }
            />

            <InviteCreatorsDialog
                campaign={inviteFor}
                open={Boolean(inviteFor)}
                onOpenChange={(v) => !v && setInviteFor(null)}
                onSent={load}
            />
        </section>
    );
}
