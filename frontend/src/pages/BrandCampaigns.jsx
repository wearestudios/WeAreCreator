// Every brief this brand has written, and everything it can do to one.
//
// One card each: the picture, the name, how many places are taken, and the one
// button its state calls for. The rest is behind "More", because eight buttons
// a row on ten rows is eighty buttons.
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
    Copy,
    Download,
    Eye,
    Loader2,
    Lock,
    Megaphone,
    MoreHorizontal,
    Pause,
    Pencil,
    Play,
    Save,
    Trash2,
    XCircle,
} from "lucide-react";

import CampaignCover from "@/components/CampaignCover";
import ExecutionBadge from "@/components/ExecutionBadge";
import ShareButton from "@/components/ShareButton";
import AppPage, { ErrorNote, FOCUS, PILL_TAB, SECOND_BUTTON } from "@/components/app/AppPage";
import { SaveAsTemplate } from "@/components/brand/CampaignTemplates";
import useBrandDashboard from "@/components/brand/useBrandDashboard";
import Settle from "@/components/motion/Settle";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
    BRAND_CAMPAIGN_CONTROLS,
    BRAND_CAMPAIGNS as IDS,
    BRAND_STANDING,
    CAMPAIGN_TEMPLATES as TEMPLATES,
    EXECUTION,
    VISIBILITY,
} from "@/constants/testIds";
import { api } from "@/lib/api";
import { formatCompensation, formatInr, isBarter } from "@/lib/compensation";
import { EXECUTION_FILTERS, executionOwner } from "@/lib/execution";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { canShare, shareCode } from "@/lib/shareLink";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { isPrivate } from "@/lib/visibility";

const STATUS = {
    draft: "Draft",
    // With us, not with creators.
    pending_review: "In review",
    upcoming: "Upcoming",
    open: "Live",
    // Stopped, not over.
    paused: "Paused",
    in_progress: "In progress",
    completed: "Finished",
    closed: "Closed",
};

const LISTS = [
    { value: "running", label: "Running", has: ["open", "upcoming", "in_progress", "paused"] },
    { value: "drafts", label: "Drafts", has: ["draft", "pending_review"] },
    { value: "finished", label: "Finished", has: ["completed", "closed"] },
];

const DAY = { day: "numeric", month: "short", year: undefined };
const ITEM = "min-h-[2.75rem] gap-3 rounded-md px-3 text-body";
const PILL = "inline-flex items-center gap-1.5 rounded-pill bg-muted px-3 py-1.5 text-meta font-medium";
const ROW_BUTTON =
    "h-11 rounded-pill border-transparent bg-muted px-5 text-body font-medium text-foreground shadow-none hover:bg-chart-quiet";

const dates = (c) => {
    const from = c.event_date || c.start_date;
    if (!from) return "No dates yet";
    const to = !c.event_date && c.end_date;
    return to ? `${formatDate(from, DAY)} to ${formatDate(to, DAY)}` : formatDate(from, DAY);
};

const pay = (c) => {
    if (isBarter(c)) return "Barter";
    const { amount, suffix } = formatCompensation(c);
    if (amount == null) return null;
    return `₹${amount} each${suffix ? `, ${suffix}` : ""}`;
};

/** What we charge on this brief, where one was set. Both are on every invoice. */
const commercial = (c) =>
    [
        c.commission_percent != null ? `${c.commission_percent}% commission` : null,
        c.campaign_fee != null ? `${formatInr(c.campaign_fee)} campaign fee` : null,
    ]
        .filter(Boolean)
        .join(", ");

const saveBlob = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
};

const ListSkeleton = () => (
    <div data-testid="brand-campaigns-skeleton" aria-hidden="true" className="space-y-4">
        {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[17rem] rounded-xl md:h-[10.5rem]" />
        ))}
    </div>
);

export default function BrandCampaigns() {
    const { data, error, load } = useBrandDashboard();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const [busyId, setBusyId] = useState(null);
    // Which card's report is being built, so its own button says so.
    const [exporting, setExporting] = useState(null);
    const [confirm, setConfirm] = useState({ kind: null, campaign: null });
    // Pausing needs a reason the server insists on, so it has its own box.
    const [pausing, setPausing] = useState({ campaign: null, reason: "" });
    const [keeping, setKeeping] = useState(null);
    const [execution, setExecution] = useState("all");

    const campaigns = data?.campaigns || [];
    const countIn = (list) => campaigns.filter((c) => list.has.includes(c.status)).length;

    // Opens on the first list with something in it, so a brand with only a
    // draft is not shown an empty "Running".
    const asked = LISTS.find((l) => l.value === params.get("list"));
    const list = asked || LISTS.find((l) => countIn(l) > 0) || LISTS[0];

    // **A filter is only offered where it can match something.** Every brief a
    // brand posts is WeAre-run, so this appears only for a brand that still
    // holds an older one it runs itself.
    const ownersPresent = new Set(campaigns.map(executionOwner));
    const executionOptions =
        ownersPresent.size > 1
            ? EXECUTION_FILTERS.filter((o) => o.value === "all" || ownersPresent.has(o.value))
            : [];
    const shown = campaigns.filter(
        (c) =>
            list.has.includes(c.status) && (execution === "all" || executionOwner(c) === execution),
    );

    const runAction = async (campaign, fn, successMessage) => {
        setBusyId(campaign.id);
        try {
            await fn();
            notifySuccess(successMessage);
            setConfirm({ kind: null, campaign: null });
            await load();
        } catch (err) {
            notifyError(err, { onRetry: () => runAction(campaign, fn, successMessage) });
        } finally {
            setBusyId(null);
        }
    };

    const publish = (c) =>
        runAction(
            c,
            () => api.post(`/brand/campaigns/${c.id}/publish`),
            "Sent for review — we'll publish it once we've read it",
        );

    // Straight to the copy's own form: the one thing it is missing is its
    // dates, and a list with a new draft on it is a list to go looking in.
    const duplicate = async (c) => {
        setBusyId(c.id);
        try {
            const { data: copy } = await api.post(`/brand/campaigns/${c.id}/duplicate`, {});
            notifySuccess("Copied — set the dates and it's ready");
            navigate(`/campaigns/${copy.id}/edit`);
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be duplicated." });
        } finally {
            setBusyId(null);
        }
    };

    const closeCampaign = (c) =>
        runAction(c, () => api.post(`/brand/campaigns/${c.id}/close`, {}), "Campaign closed");

    const deleteDraft = (c) =>
        runAction(c, () => api.delete(`/brand/campaigns/${c.id}`), "Draft deleted");

    const pauseCampaign = async (c, reason) => {
        await runAction(
            c,
            () => api.post(`/brand/campaigns/${c.id}/pause`, { reason }),
            "Paused — no new applications until you resume",
        );
        setPausing({ campaign: null, reason: "" });
    };

    const resumeCampaign = (c) =>
        runAction(c, () => api.post(`/brand/campaigns/${c.id}/resume`, {}), "Back on the feed");

    // Fetched with the session rather than linked: the cookie is
    // `SameSite=None`, so a bare link at the API works in production and
    // silently does not on a plain-http laptop.
    const exportCampaign = async (c) => {
        setExporting(c.id);
        try {
            const { data: blob } = await api.get(`/brand/campaigns/${c.id}/export`, {
                responseType: "blob",
            });
            const slug = (c.title || "campaign").toLowerCase().replace(/[^a-z0-9]+/g, "-");
            saveBlob(blob, `${slug}-report.csv`);
            notifySuccess("Report downloaded");
        } catch (err) {
            // **A refusal arrives as a Blob here, not as JSON**, so the bytes
            // are read back before anything looks for a message in them.
            let detail = null;
            const body = err?.response?.data;
            if (body instanceof Blob) {
                try {
                    detail = JSON.parse(await body.text())?.detail;
                } catch {
                    /* not JSON: the generic message is the honest answer */
                }
            }
            notifyError(detail?.message || detail || err, {
                fallback: "That report couldn't be built.",
            });
        } finally {
            setExporting(null);
        }
    };

    const renderCampaign = (c, index) => {
        const busy = busyId === c.id;
        const over = LISTS[2].has.includes(c.status);
        const live = c.status === "open" || c.status === "upcoming";
        const facts = [dates(c), pay(c), c.area].filter(Boolean).join(", ");
        const charges = commercial(c);
        return (
            <Settle
                as="li"
                key={c.id}
                index={index}
                data-testid={`brand-campaign-row-${c.id}`}
                className="rounded-xl bg-card p-4 shadow-card"
            >
                <div className="flex flex-col gap-4 md:flex-row md:items-stretch md:gap-6">
                    <CampaignCover
                        campaign={c}
                        ratio="aspect-[2/1] md:aspect-[4/3]"
                        className="border-0 md:w-48 md:flex-none"
                    />
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 md:py-1">
                        <div className="min-w-0">
                            <div className="flex items-start justify-between gap-4">
                                <h2 className="app-name min-w-0">{c.title}</h2>
                                <Link
                                    to={`/brand/campaigns/${c.id}/applicants`}
                                    data-testid={`brand-campaign-applicants-link-${c.id}`}
                                    className={cn("flex-none rounded-md text-right hover:underline", FOCUS)}
                                >
                                    <span className="app-figure block text-h3 leading-none">
                                        {c.filled_slots ?? 0} of {c.creators_needed}
                                    </span>
                                    <span
                                        data-testid={`brand-campaign-applicants-${c.id}`}
                                        className="mt-1 block text-meta text-muted-foreground"
                                    >
                                        confirmed
                                    </span>
                                </Link>
                            </div>
                            <p className="mt-1 text-body text-muted-foreground">{facts}</p>
                            {charges && (
                                <p
                                    data-testid={BRAND_STANDING.commercial(c.id)}
                                    className="mt-0.5 text-meta text-muted-foreground"
                                >
                                    {charges}
                                </p>
                            )}
                            <div className="mt-3 flex flex-wrap gap-2">
                                <span
                                    data-testid={`brand-campaign-status-${c.status}`}
                                    className={cn(
                                        PILL,
                                        ["paused", "pending_review"].includes(c.status) &&
                                            "bg-state-pending-wash text-state-pending",
                                    )}
                                >
                                    {STATUS[c.status] || c.status}
                                </span>
                                {/* The owner always knows which shelf a brief is
                                    on: one it wrongly believes is public gets
                                    no pitches and no explanation. */}
                                <span data-testid={VISIBILITY.badge(c.id)} className={PILL}>
                                    {isPrivate(c) ? (
                                        <>
                                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                            Invite-only
                                        </>
                                    ) : (
                                        "Public"
                                    )}
                                </span>
                                {executionOptions.length > 0 && <ExecutionBadge campaign={c} />}
                                {c.awaiting_decision > 0 && (
                                    <span
                                        data-testid={`brand-campaign-awaiting-${c.id}`}
                                        className={cn(PILL, "bg-primary text-primary-foreground")}
                                    >
                                        {c.awaiting_decision} waiting for you
                                    </span>
                                )}
                            </div>
                            {c.status === "draft" && c.review_reason && (
                                <p
                                    data-testid={BRAND_STANDING.changesRequested(c.id)}
                                    className="mt-3 rounded-lg bg-state-pending-wash px-4 py-3 text-body text-state-pending"
                                >
                                    <strong className="font-semibold">Changes requested</strong>
                                    {c.reviewed_at ? `, ${formatDate(c.reviewed_at, DAY)}` : ""}:{" "}
                                    {c.review_reason} Edit it and send it again.
                                </p>
                            )}
                            {c.status === "paused" && c.pause_reason && (
                                <p
                                    data-testid={BRAND_STANDING.pauseReason(c.id)}
                                    className="mt-3 text-body text-muted-foreground"
                                >
                                    Paused: {c.pause_reason}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {c.can_publish ? (
                                <Button
                                    disabled={busy}
                                    data-testid={`brand-campaign-publish-${c.id}`}
                                    onClick={() => publish(c)}
                                    className="h-11 rounded-pill px-5 text-body font-semibold"
                                >
                                    Send for review
                                </Button>
                            ) : (
                                <Button asChild className={cn(SECOND_BUTTON, "h-11 px-5 text-body")}>
                                    <Link
                                        to={
                                            over
                                                ? `/brand/campaigns/${c.id}/results`
                                                : `/brand/campaigns/${c.id}/applicants`
                                        }
                                        data-testid={
                                            over ? IDS.results(c.id) : `brand-campaign-review-${c.id}`
                                        }
                                    >
                                        {over
                                            ? "See results"
                                            : c.applicant_count > 0
                                              ? `See ${c.applicant_count} ${c.applicant_count === 1 ? "creator" : "creators"}`
                                              : "Creators"}
                                    </Link>
                                </Button>
                            )}
                            {c.can_edit && (
                                <Button asChild variant="outline" className={ROW_BUTTON}>
                                    <Link
                                        to={`/campaigns/${c.id}/edit`}
                                        data-testid={`brand-campaign-edit-${c.id}`}
                                    >
                                        <Pencil aria-hidden="true" />
                                        Edit
                                    </Link>
                                </Button>
                            )}
                            {canShare(c) && (
                                <ShareButton code={shareCode(c)} title={c.title} className={ROW_BUTTON} />
                            )}
                            {/* **Only once it is over.** The delivery columns are
                                the point of the file. */}
                            {["closed", "completed"].includes(c.status) && (
                                <Button
                                    variant="outline"
                                    disabled={exporting === c.id}
                                    data-testid={`brand-campaign-export-${c.id}`}
                                    onClick={() => exportCampaign(c)}
                                    className={ROW_BUTTON}
                                >
                                    <Download aria-hidden="true" />
                                    {exporting === c.id ? "Preparing…" : "Download report"}
                                </Button>
                            )}

                            <DropdownMenu>
                                <DropdownMenuTrigger
                                    data-testid={IDS.more(c.id)}
                                    aria-label={`More for ${c.title}`}
                                    disabled={busy}
                                    className={cn(
                                        "grid h-11 w-11 place-items-center rounded-pill bg-muted transition-colors duration-150 hover:bg-chart-quiet",
                                        FOCUS,
                                    )}
                                >
                                    {busy ? (
                                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                                    ) : (
                                        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                                    )}
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-60 rounded-lg p-1.5">
                                    {live && (
                                        <DropdownMenuItem asChild className={ITEM}>
                                            <Link
                                                to={`/campaigns/${c.id}`}
                                                data-testid={`brand-campaign-view-${c.id}`}
                                            >
                                                <Eye aria-hidden="true" />
                                                See it as creators do
                                            </Link>
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                        className={ITEM}
                                        data-testid={TEMPLATES.duplicate(c.id)}
                                        onSelect={() => duplicate(c)}
                                    >
                                        <Copy aria-hidden="true" />
                                        Duplicate
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                        className={ITEM}
                                        data-testid={IDS.template(c.id)}
                                        onSelect={() => setKeeping(c)}
                                    >
                                        <Save aria-hidden="true" />
                                        Keep to use again
                                    </DropdownMenuItem>
                                    {["upcoming", "open", "in_progress"].includes(c.status) && (
                                        <DropdownMenuItem
                                            className={ITEM}
                                            data-testid={BRAND_CAMPAIGN_CONTROLS.pause(c.id)}
                                            onSelect={() => setPausing({ campaign: c, reason: "" })}
                                        >
                                            <Pause aria-hidden="true" />
                                            Pause
                                        </DropdownMenuItem>
                                    )}
                                    {c.status === "paused" && (
                                        <DropdownMenuItem
                                            className={ITEM}
                                            data-testid={BRAND_CAMPAIGN_CONTROLS.resume(c.id)}
                                            onSelect={() => resumeCampaign(c)}
                                        >
                                            <Play aria-hidden="true" />
                                            Resume
                                        </DropdownMenuItem>
                                    )}
                                    {c.can_close && (
                                        <DropdownMenuItem
                                            className={ITEM}
                                            data-testid={`brand-campaign-close-${c.id}`}
                                            onSelect={() => setConfirm({ kind: "close", campaign: c })}
                                        >
                                            <XCircle aria-hidden="true" />
                                            Close
                                        </DropdownMenuItem>
                                    )}
                                    {c.can_delete && (
                                        <DropdownMenuItem
                                            className={cn(ITEM, "text-state-rejected focus:text-state-rejected")}
                                            data-testid={`brand-campaign-delete-${c.id}`}
                                            onSelect={() => setConfirm({ kind: "delete", campaign: c })}
                                        >
                                            <Trash2 aria-hidden="true" />
                                            Delete
                                        </DropdownMenuItem>
                                    )}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>
                </div>
            </Settle>
        );
    };

    const pitches = data?.totals?.total_applications ?? 0;

    return (
        <AppPage testid={IDS.page}>
            <div className="flex flex-wrap items-end justify-between gap-3">
                <h1 className="app-title">Campaigns</h1>
                {pitches > 0 && (
                    <p data-testid={IDS.applications} className="text-body text-muted-foreground">
                        {pitches} {pitches === 1 ? "creator" : "creators"} so far
                    </p>
                )}
            </div>

            <Tabs
                value={list.value}
                onValueChange={(value) => setParams({ list: value }, { replace: true })}
                className="mt-5"
            >
                <TabsList className="h-auto w-full justify-start gap-2 overflow-x-auto bg-transparent p-0">
                    {LISTS.map((l) => (
                        <TabsTrigger
                            key={l.value}
                            value={l.value}
                            data-testid={IDS.tab(l.value)}
                            className={PILL_TAB}
                        >
                            {l.label}
                            {data && <span className="opacity-70">{countIn(l)}</span>}
                        </TabsTrigger>
                    ))}
                </TabsList>
            </Tabs>

            {executionOptions.length > 0 && (
                <div
                    data-testid={EXECUTION.filter}
                    role="radiogroup"
                    aria-label="Filter campaigns by who runs them"
                    className="mt-3 flex flex-wrap gap-2"
                >
                    {executionOptions.map((opt) => {
                        const on = execution === opt.value;
                        return (
                            <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                data-testid={EXECUTION.filterOption(opt.value)}
                                onClick={() => setExecution(opt.value)}
                                className={cn(
                                    "min-h-[2.75rem] rounded-pill px-4 text-meta font-medium transition-colors duration-150",
                                    FOCUS,
                                    on ? "bg-foreground text-background" : "bg-muted text-foreground",
                                )}
                            >
                                {opt.label}
                            </button>
                        );
                    })}
                </div>
            )}

            <section data-testid="brand-campaigns-section" className="mt-5">
                {!data && !error && <ListSkeleton />}
                {error && !data && <ErrorNote testid="brand-campaigns-error">{error}</ErrorNote>}
                {data && shown.length > 0 && (
                    <ul key={`${list.value}-${execution}`} className="space-y-4">
                        {shown.map(renderCampaign)}
                    </ul>
                )}
                {data && shown.length === 0 && (
                    <div
                        data-testid={
                            campaigns.length ? "brand-campaigns-filtered-empty" : "brand-campaigns-empty"
                        }
                        className="flex flex-col items-center gap-3 rounded-xl bg-card px-6 py-16 text-center shadow-card"
                    >
                        <Megaphone className="h-7 w-7" aria-hidden="true" />
                        <p className="app-name">
                            {campaigns.length ? "Nothing here right now" : "No campaigns yet"}
                        </p>
                        <p className="max-w-md text-body text-muted-foreground">
                            {campaigns.length
                                ? "Your other campaigns are under the other two lists."
                                : "Write your first brief. We read it, then put it in front of verified creators."}
                        </p>
                        {execution !== "all" ? (
                            <Button
                                type="button"
                                onClick={() => setExecution("all")}
                                className={cn(SECOND_BUTTON, "mt-3")}
                            >
                                Show all campaigns
                            </Button>
                        ) : (
                            !campaigns.length && (
                                <Button asChild className="mt-3 h-[3.25rem] rounded-pill px-7 text-body-lg font-semibold">
                                    <Link to="/campaigns/new" data-testid="brand-campaigns-post-link">
                                        Post a brief
                                    </Link>
                                </Button>
                            )
                        )}
                    </div>
                )}
            </section>

            <SaveAsTemplate campaign={keeping} onClose={() => setKeeping(null)} />

            <Dialog
                open={pausing.campaign !== null}
                onOpenChange={(v) => !v && setPausing({ campaign: null, reason: "" })}
            >
                <DialogContent data-testid={BRAND_CAMPAIGN_CONTROLS.pauseDialog} className="rounded-xl">
                    <DialogHeader>
                        <DialogTitle className="text-h3">Pause this campaign?</DialogTitle>
                        <DialogDescription className="text-body leading-relaxed">
                            “{pausing.campaign?.title}” comes off the feed and stops taking new
                            applications. Creators already working on it carry on, and resuming puts
                            it back exactly where it was.
                        </DialogDescription>
                    </DialogHeader>
                    <Textarea
                        data-testid={BRAND_CAMPAIGN_CONTROLS.pauseReason}
                        value={pausing.reason}
                        onChange={(e) => setPausing((p) => ({ ...p, reason: e.target.value }))}
                        rows={3}
                        maxLength={600}
                        aria-label="Why you're pausing it"
                        placeholder="Why you're pausing it"
                        className="rounded-lg text-body"
                    />
                    <DialogFooter>
                        <Button
                            data-testid={BRAND_CAMPAIGN_CONTROLS.pauseConfirm}
                            disabled={!pausing.reason.trim() || busyId === pausing.campaign?.id}
                            onClick={() => pauseCampaign(pausing.campaign, pausing.reason.trim())}
                            className="h-12 rounded-pill px-6 text-body font-semibold"
                        >
                            Pause campaign
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog
                open={confirm.kind !== null}
                onOpenChange={(v) => !v && setConfirm({ kind: null, campaign: null })}
            >
                <AlertDialogContent data-testid="brand-campaign-confirm" className="rounded-xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-h3">
                            {confirm.kind === "delete" ? "Delete this draft?" : "Close this campaign?"}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-body">
                            {confirm.kind === "delete" ? (
                                <>
                                    “{confirm.campaign?.title}” hasn't been published and has no
                                    applicants. This can't be undone.
                                </>
                            ) : (
                                <>
                                    “{confirm.campaign?.title}” will stop accepting applications.
                                    Anyone still waiting on a decision is told it's closed. Work
                                    already under way carries on as normal.
                                </>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            data-testid="brand-campaign-confirm-cancel"
                            className="h-12 rounded-pill px-6 text-body"
                        >
                            Keep it
                        </AlertDialogCancel>
                        <AlertDialogAction
                            data-testid="brand-campaign-confirm-ok"
                            onClick={() =>
                                confirm.kind === "delete"
                                    ? deleteDraft(confirm.campaign)
                                    : closeCampaign(confirm.campaign)
                            }
                            className="h-12 rounded-pill px-6 text-body font-semibold"
                        >
                            {confirm.kind === "delete" ? "Delete draft" : "Close campaign"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </AppPage>
    );
}
