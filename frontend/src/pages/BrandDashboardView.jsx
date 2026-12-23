import React, { useCallback, useEffect, useState } from "react";
import ExecutionBadge from "@/components/ExecutionBadge";
import CampaignCover from "@/components/CampaignCover";
import { isPrivate } from "@/lib/visibility";
import { canShare, shareCode } from "@/lib/shareLink";
import ShareButton from "@/components/ShareButton";
import { EXECUTION_FILTERS, executionOwner } from "@/lib/execution";
import { EXECUTION } from "@/constants/testIds";
import { Link, useNavigate } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    ArrowRight,
    Building2,
    Compass,
    Copy,
    Download,
    Eye,
    IndianRupee,
    Loader2,
    Lock,
    MapPin,
    MessageSquare,
    Pause,
    Pencil,
    Play,
    Plus,
    Send,
    Sparkles,
    Trash2,
    Users,
    XCircle,
} from "lucide-react";
import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import { Navbar } from "@/components/Navbar";
import { api, formatApiError } from "@/lib/api";
import { formatCompensation, isBarter } from "@/lib/compensation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { ListSkeleton } from "@/components/data/DenseView";
import {
    BRAND_CAMPAIGN_CONTROLS,
    BRAND_STANDING,
    CAMPAIGN_TEMPLATES as TEMPLATES,
    VISIBILITY,
} from "@/constants/testIds";
import { SaveAsTemplate } from "@/components/brand/CampaignTemplates";
import { BrandAnalyticsSummary } from "@/components/brand/CampaignAnalytics";
import { SafeSection } from "@/components/ErrorBoundary";
import { StandingNotice, StandingPill } from "@/components/brand/BrandStanding";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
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
import { IST } from "@/lib/time";
import { formatInr } from "@/lib/compensation";
import { categoryLabel } from "@/lib/categories";


const STATUS_META = {
    draft: {
        label: "Draft",
        tone: "bg-muted text-muted-foreground border-input",
    },
    // With us, not with creators — see publish_brand_campaign on the server.
    pending_review: {
        label: "In review",
        tone: "bg-state-pending-wash text-state-pending border-state-pending/30",
    },
    upcoming: {
        label: "Upcoming",
        tone: "bg-state-progress-wash text-state-progress border-state-progress/30",
    },
    open: {
        label: "Live",
        tone: "bg-primary/15 text-primary border-primary/30",
    },
    // Stopped by us, not over — see pause_campaign on the server.
    paused: {
        label: "Paused",
        tone: "bg-state-pending-wash text-state-pending border-state-pending/30",
    },
    in_progress: {
        label: "In progress",
        tone: "bg-state-done-wash text-state-done border-state-done/30",
    },
    completed: {
        label: "Completed",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    closed: {
        label: "Closed",
        tone: "bg-muted text-muted-foreground border-input",
    },
};

const StatusPill = ({ status }) => {
    const meta = STATUS_META[status] || {
        label: status,
        tone: "bg-muted text-muted-foreground border-input",
    };
    return (
        <span
            data-testid={`brand-campaign-status-${status}`}
            className={
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-label " +
                meta.tone
            }
        >
            {status === "open" && (
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
            )}
            {meta.label}
        </span>
    );
};

const formatDate = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            timeZone: IST,
        });
    } catch {
        return iso;
    }
};

const StatTile = ({ label, value, Icon, highlight }) => (
    <div
        className={
            "rounded-md border p-5 transition-colors duration-200 " +
            (highlight
                ? "border-primary/40 bg-primary/10"
                : "border-border bg-card grain-surface")
        }
    >
        <div className="flex items-center justify-between">
            <p className="text-label text-muted-foreground">
                {label}
            </p>
            {Icon && <Icon className="h-4 w-4 text-primary" />}
        </div>
        <div
            className={
                "mt-4 app-figure text-h2 md:text-h1 " +
                (highlight ? "text-primary" : "")
            }
        >
            {value}
        </div>
    </div>
);

export default function BrandDashboardView({ user, justOnboarded = false }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);
    // Which row's report is being built, so its own button says so rather than
    // every row going quiet at once.
    const [exporting, setExporting] = useState(null);
    const [confirm, setConfirm] = useState({ kind: null, campaign: null });
    // Pausing needs a reason the server insists on, so it gets its own dialog
    // rather than the yes/no AlertDialog the other two share.
    const [pausing, setPausing] = useState({ campaign: null, reason: "" });
    // Filtered in the browser rather than by refetching: the dashboard already
    // has every campaign this brand owns in hand, and a brand has tens of
    // them, not thousands. The server takes the same parameter for anything
    // that does need to ask.
    const [execution, setExecution] = useState("all");

    // Derived once: both the list and its empty state need to agree about
    // what the filter left behind.
    const visibleCampaigns = (data?.campaigns || []).filter(
        (c) => execution === "all" || executionOwner(c) === execution,
    );

    // **A filter is only offered where it can match something.** Every
    // brand-posted brief is WeAre-run by rule — `create_brand_campaign`
    // ignores whatever the payload carried — so "Anyone / Brand-run /
    // WeAre-run" was three chips over one real value, and "Brand-run"
    // returned an empty list every time anybody pressed it. A brand can still
    // hold a brand-run brief (one written before the field existed, or one an
    // admin reassigned), and those stay filterable: the options are derived
    // from what is actually in the list. The whole control is absent where
    // there is nothing to choose between, which is the rule
    // `/campaigns/filters` already follows — "offering a category with no live
    // brief in it is a filter whose only outcome is an empty list".
    const ownersPresent = new Set((data?.campaigns || []).map(executionOwner));
    const executionOptions =
        ownersPresent.size > 1
            ? EXECUTION_FILTERS.filter(
                  (o) => o.value === "all" || ownersPresent.has(o.value),
              )
            : [];

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/brand/dashboard");
            setData(data);
            setError("");
        } catch (err) {
            setError(formatApiError(err));
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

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

    /**
     * "That one again, on a different day."
     *
     * Straight to the new draft's edit screen rather than back to the list:
     * the one thing a duplicate is missing is its dates, so leaving somebody
     * on a list with a new untitled draft on it is leaving them to find the
     * one field they have to fill in.
     */
    const duplicate = async (c) => {
        setBusyId(c.id);
        try {
            const { data } = await api.post(`/brand/campaigns/${c.id}/duplicate`, {});
            notifySuccess("Copied — set the dates and it's ready");
            navigate(`/campaigns/${data.id}/edit`);
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be duplicated." });
        } finally {
            setBusyId(null);
        }
    };

    const navigate = useNavigate();

    const closeCampaign = (c) =>
        runAction(
            c,
            () => api.post(`/brand/campaigns/${c.id}/close`, {}),
            "Campaign closed",
        );

    const deleteDraft = (c) =>
        runAction(c, () => api.delete(`/brand/campaigns/${c.id}`), "Draft deleted");

    // Pausing stops new applications. Work already under way carries on, and
    // resuming puts the campaign back in whichever state it was paused from.
    const pauseCampaign = async (c, reason) => {
        await runAction(
            c,
            () => api.post(`/brand/campaigns/${c.id}/pause`, { reason }),
            "Paused — no new applications until you resume",
        );
        setPausing({ campaign: null, reason: "" });
    };

    const resumeCampaign = (c) =>
        runAction(
            c,
            () => api.post(`/brand/campaigns/${c.id}/resume`, {}),
            "Back on the feed",
        );

    /**
     * The finished campaign, as a file the brand keeps.
     *
     * **Fetched as an authenticated blob rather than linked**, the lesson
     * `BrandDocuments` already learned: the session cookie is `SameSite=None`,
     * so a bare `href` at the API rides along in production and silently does
     * not on a plain-http laptop — the worst kind of difference. Going through
     * `api` is the same auth every other call here uses, and it honours the
     * route's `Cache-Control: no-store` because the object URL dies with the
     * click.
     *
     * Not through `runAction`: that one reloads the dashboard on success, and
     * nothing about downloading a file changes what is on the page.
     */
    const exportCampaign = async (c) => {
        setExporting(c.id);
        try {
            const { data: blob } = await api.get(
                `/brand/campaigns/${c.id}/export`,
                { responseType: "blob" },
            );
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${(c.title || "campaign").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-report.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            notifySuccess("Report downloaded");
        } catch (err) {
            // **A refusal arrives as a Blob here, not as JSON.** `responseType`
            // applies to the error body too, so `formatApiError` would find no
            // `detail` and fall back to a generic sentence on a 409 that has a
            // perfectly good one. Read the bytes back first.
            let detail = null;
            const body = err?.response?.data;
            if (body instanceof Blob) {
                try {
                    detail = JSON.parse(await body.text())?.detail;
                } catch {
                    /* not JSON — the generic message is the honest answer */
                }
            }
            notifyError(detail?.message || detail || err, {
                fallback: "That report couldn't be built.",
            });
        } finally {
            setExporting(null);
        }
    };

    const profileMissing =
        data && (!data.profile || !data.profile.business_name);
    const businessName =
        data?.profile?.business_name || user.name || "Your brand";

    return (
        <div data-testid="dashboard-page" className="min-h-screen bg-background grain-page">
            <Navbar />
            <main className="mx-auto max-w-7xl px-6 py-12 md:py-16">
                {!data && !error && (
                    <div data-testid="brand-dashboard-skeleton" aria-hidden="true">
                        <Skeleton className="h-3 w-40" />
                        <Skeleton className="mt-6 h-11 w-2/3 max-w-md" />
                        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {Array.from({ length: 4 }).map((_, i) => (
                                <div
                                    key={i}
                                    className="rounded-lg border border-border bg-card p-6 grain-surface"
                                >
                                    <Skeleton className="h-3 w-24" />
                                    <Skeleton className="mt-4 h-8 w-16" />
                                </div>
                            ))}
                        </div>
                        <div className="mt-12">
                            <ListSkeleton rows={3} />
                        </div>
                    </div>
                )}
                {error && (
                    <p
                        data-testid="brand-dashboard-error"
                        className="text-meta text-destructive"
                    >
                        {error}
                    </p>
                )}
                {data && (
                    <>
                        <header data-testid="brand-header" className="grid gap-6 md:grid-cols-12 md:items-end">
                            <div className="md:col-span-8">
                                {/* The brand's own city, the same rule the
                                    creator's header follows: a hardcoded one
                                    is wrong for everybody it is not about, and
                                    this screen already knows the answer. */}
                                <p className="text-label text-primary">
                                    {data?.profile?.city
                                        ? `Brand · ${data.profile.city}`
                                        : "Brand"}
                                </p>
                                <h1
                                    data-testid="brand-name-heading"
                                    className="app-title mt-3"
                                >
                                    {businessName}
                                </h1>
                                {data.profile && (
                                    <div className="mt-4 flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
                                        <StandingPill
                                            verification={data.verification}
                                            block={data.publish_block}
                                        />
                                        {data.profile.category && (
                                            <span className="inline-flex items-center gap-1.5">
                                                <Building2 className="h-4 w-4" />
                                                {categoryLabel(data.profile.category)}
                                            </span>
                                        )}
                                        {data.profile.areas?.length > 0 && (
                                            <span className="inline-flex flex-wrap items-center gap-1.5">
                                                <MapPin className="h-4 w-4" />
                                                {data.profile.areas.join(" · ")}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 md:col-span-4 md:justify-end">
                                <Link to="/onboarding/brand" data-testid="brand-header-edit">
                                    <Button
                                        variant="outline"
                                        className="rounded-full border-input bg-transparent hover:bg-muted"
                                    >
                                        Edit brand
                                    </Button>
                                </Link>
                                {/* "Browse creators" was here and is gone with
                                    the directory behind it. Creators are
                                    matched to a brief rather than shopped for,
                                    so the way to them starts with the brief —
                                    which is the button beside this one. */}
                                <Link to="/campaigns/new" data-testid="brand-header-post-btn">
                                    <Button className="group rounded-full bg-primary text-primary-foreground hover:bg-primary-hover">
                                        <Plus className="mr-1 h-4 w-4" />
                                        Post a campaign
                                        <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                                    </Button>
                                </Link>
                            </div>
                        </header>

                        {/* What happens next, said once, on the way in from
                            onboarding. A brand that has just filled in a form
                            and landed on an empty dashboard has no idea
                            whether anything is happening — and the honest
                            answer is "not until you post a brief, and then
                            not instantly", which is much better said than
                            discovered over three silent days. */}
                        {justOnboarded && (
                            <div
                                data-testid="brand-what-happens-next"
                                className="mt-8 rounded-md border border-primary/30 bg-primary/10 p-5 md:p-6"
                            >
                                <p className="flex items-center gap-2 text-label text-primary">
                                    <Sparkles className="h-4 w-4" />
                                    What happens next
                                </p>
                                <ol className="mt-4 space-y-3 text-body leading-relaxed text-foreground/90">
                                    <li>
                                        <span className="text-primary">1 ·</span> We check
                                        your business details. That usually takes a working
                                        day, and we'll WhatsApp you either way.
                                    </li>
                                    <li>
                                        <span className="text-primary">2 ·</span> Post your
                                        first brief. You can write and save it now — it goes
                                        in front of creators once you're verified.
                                    </li>
                                    <li>
                                        <span className="text-primary">3 ·</span> Expect the
                                        first applications within a day or two of going live,
                                        and most of them inside the first week. A brief with a
                                        cover image and a clear fee fills faster than one
                                        without.
                                    </li>
                                </ol>
                                <p className="mt-4 text-meta leading-relaxed text-muted-foreground">
                                    Nothing to chase in the meantime — we'll come to you.
                                </p>
                            </div>
                        )}

                        {/* Pending, rejected, lapsed or paused for an
                            overdue invoice — said here, before a brief is
                            written, rather than in a toast after it. */}
                        <ConfirmEmailNotice className="mt-8" />
                        <StandingNotice
                            verification={data.verification}
                            block={data.publish_block}
                        />

                        {profileMissing && (
                            <div
                                data-testid="brand-profile-incomplete"
                                className="mt-8 flex items-start gap-3 rounded-md border border-state-pending/30 bg-state-pending-wash p-4 text-meta text-state-pending"
                            >
                                <Sparkles className="mt-0.5 h-4 w-4 flex-none" />
                                <p>
                                    Finish your brand profile so creators know who they're working with.{" "}
                                    <Link
                                        to="/onboarding/brand"
                                        className="underline underline-offset-4 hover:no-underline"
                                    >
                                        Complete now →
                                    </Link>
                                </p>
                            </div>
                        )}

                        <section
                            data-testid="brand-stats-panel"
                            className="mt-10 grid gap-4 sm:grid-cols-2 md:grid-cols-4"
                        >
                            {/* The two tiles that mean "somebody do something" come first. */}
                            <StatTile
                                label="Waiting on you"
                                value={data.totals.awaiting_decision ?? 0}
                                Icon={Users}
                                highlight={(data.totals.awaiting_decision ?? 0) > 0}
                            />
                            <StatTile
                                label="Content to review"
                                value={data.totals.content_to_review ?? 0}
                                Icon={MessageSquare}
                                highlight={(data.totals.content_to_review ?? 0) > 0}
                            />
                            <StatTile
                                label="Live campaigns"
                                value={data.totals.live_campaigns}
                                Icon={Compass}
                            />
                            <StatTile
                                label="Applications received"
                                value={data.totals.total_applications}
                                Icon={Building2}
                            />
                        </section>

                        {/* Above the campaign list rather than below it: the
                            question "was the last one worth it" is what somebody
                            is holding when they scroll past to post the next
                            one. It renders nothing until a campaign has
                            actually delivered something. */}
                        <SafeSection name="BrandAnalyticsSummary" label="your results">
                            <BrandAnalyticsSummary />
                        </SafeSection>

                        <section data-testid="brand-campaigns-section" className="mt-14">
                            <div className="flex items-baseline justify-between">
                                <div>
                                    <p className="text-label text-primary">
                                        Your campaigns
                                    </p>
                                    <h2 className="mt-3 font-bold text-h2">
                                        Every brief you've posted.
                                    </h2>
                                </div>
                                <Link
                                    to="/campaigns/new"
                                    data-testid="brand-campaigns-post-link"
                                >
                                    <Button
                                        variant="outline"
                                        className="rounded-full border-input bg-transparent hover:bg-muted"
                                    >
                                        <Plus className="mr-1.5 h-4 w-4" />
                                        New campaign
                                    </Button>
                                </Link>
                            </div>

                            {/* One chip per owner actually present, plus
                                "anyone" — and nothing at all where every brief
                                has the same owner, which is the ordinary case.
                                A segmented control rather than a select: with
                                two or three states there is nothing to
                                collapse into a dropdown. */}
                            {executionOptions.length > 0 && (
                            <div
                                data-testid={EXECUTION.filter}
                                role="radiogroup"
                                aria-label="Filter campaigns by who runs them"
                                className="mt-8 flex flex-wrap gap-2"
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
                                            className={
                                                "min-h-[2.75rem] rounded-full border px-4 text-label transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background md:min-h-0 md:py-1.5 " +
                                                (on
                                                    ? "border-primary bg-primary/10 text-primary"
                                                    : "border-border text-muted-foreground hover:border-tint/30")
                                            }
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                            )}

                            <div className="mt-4 overflow-hidden rounded-md border border-border bg-card grain-surface">
                                {data.campaigns.length > 0 && visibleCampaigns.length === 0 ? (
                                    <div
                                        data-testid="brand-campaigns-filtered-empty"
                                        className="px-6 py-12 text-center"
                                    >
                                        <p className="text-meta text-muted-foreground">
                                            No campaign here is{" "}
                                            {execution === "weare" ? "WeAre-run" : "brand-run"}.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setExecution("all")}
                                            className="mt-3 min-h-[2.75rem] text-label text-primary transition-colors duration-200 hover:text-primary-hover md:min-h-0"
                                        >
                                            Show all campaigns
                                        </button>
                                    </div>
                                ) : data.campaigns.length === 0 ? (
                                    <div
                                        data-testid="brand-campaigns-empty"
                                        className="flex flex-col items-center gap-3 px-6 py-16 text-center"
                                    >
                                        <Compass className="h-6 w-6 text-primary" />
                                        <p className="font-bold text-h3">
                                            No campaigns yet.
                                        </p>
                                        <p className="max-w-md text-meta text-muted-foreground">
                                            {/* Not "paid", because barter is
                                                postable here now; and not a
                                                city, because signup is open
                                                and the operation runs across
                                                India — the same sentence the
                                                dashboards' "Brand ·
                                                Bengaluru" line already lost. */}
                                            Post your first brief and it will start
                                            reaching verified creators immediately.
                                        </p>
                                        <Link to="/campaigns/new" className="mt-4">
                                            <Button className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover">
                                                <Plus className="mr-1 h-4 w-4" />
                                                Post a campaign
                                            </Button>
                                        </Link>
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-divider">
                                        {visibleCampaigns.map((c) => {
                                            const canBrowsePublicly =
                                                c.status === "open" || c.status === "upcoming";
                                            const busy = busyId === c.id;
                                            return (
                                                <li
                                                    key={c.id}
                                                    data-testid={`brand-campaign-row-${c.id}`}
                                                    className="flex flex-col gap-4 px-5 py-5 md:px-6 md:py-6"
                                                >
                                                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
                                                        {/* Small, but present: this is where a
                                                            brand notices a brief went out with
                                                            no picture on it. */}
                                                        <CampaignCover
                                                            campaign={c}
                                                            className="w-24 flex-none"
                                                        />
                                                        <div className="min-w-0 flex-1">
                                                            <div className="text-label text-muted-foreground">
                                                                {categoryLabel(c.category) || "—"}
                                                                {c.area ? ` · ${c.area}` : ""}
                                                                {c.start_date
                                                                    ? ` · ${formatDate(c.start_date)}${
                                                                          c.end_date
                                                                              ? " → " + formatDate(c.end_date)
                                                                              : ""
                                                                      }`
                                                                    : ""}
                                                            </div>
                                                            <div className="mt-1.5 truncate font-bold text-h3 leading-tight text-foreground">
                                                                {c.title}
                                                            </div>
                                                            <div className="mt-2 flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
                                                                {/* The owner always knows which shelf a
                                                                    brief is on — a private one that the
                                                                    brand believes is public gets zero
                                                                    applicants and no explanation. */}
                                                                <span
                                                                    data-testid={VISIBILITY.badge(c.id)}
                                                                    className={
                                                                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-label " +
                                                                        (isPrivate(c)
                                                                            ? "border-primary/40 bg-primary/10 text-primary"
                                                                            : "border-border text-muted-foreground")
                                                                    }
                                                                >
                                                                    {isPrivate(c) ? (
                                                                        <>
                                                                            <Lock className="h-3 w-3" />
                                                                            Invite-only
                                                                        </>
                                                                    ) : (
                                                                        "Public"
                                                                    )}
                                                                </span>
                                                                <span className="inline-flex items-center gap-1">
                                                                    {isBarter(c) ? (
                                                                        "Barter"
                                                                    ) : (
                                                                        <>
                                                                            <IndianRupee className="h-3.5 w-3.5" />
                                                                            {formatCompensation(c).amount ?? "—"}
                                                                            {" / creator"}
                                                                            {formatCompensation(c).suffix
                                                                                ? ` · ${formatCompensation(c).suffix}`
                                                                                : ""}
                                                                        </>
                                                                    )}
                                                                </span>
                                                                <span>·</span>
                                                                <span className="inline-flex items-center gap-1">
                                                                    <Users className="h-3.5 w-3.5" />
                                                                    {c.filled_slots ?? 0} of {c.creators_needed}{" "}
                                                                    confirmed
                                                                </span>
                                                                {/* What we charge on this brief, where
                                                                    one was set — both are on every
                                                                    invoice the brand pays. */}
                                                                {(c.commission_percent != null ||
                                                                    c.campaign_fee != null) && (
                                                                    <span
                                                                        data-testid={BRAND_STANDING.commercial(c.id)}
                                                                    >
                                                                        ·{" "}
                                                                        {[
                                                                            c.commission_percent != null
                                                                                ? `${c.commission_percent}% commission`
                                                                                : null,
                                                                            c.campaign_fee != null
                                                                                ? `${formatInr(c.campaign_fee)} campaign fee`
                                                                                : null,
                                                                        ]
                                                                            .filter(Boolean)
                                                                            .join(" · ")}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {/* **Sent back, and why.** A brief we
                                                                returned went back to draft and read
                                                                as an ordinary draft; the reason was
                                                                on the payload and on no screen. */}
                                                            {c.status === "draft" && c.review_reason && (
                                                                <p
                                                                    data-testid={BRAND_STANDING.changesRequested(c.id)}
                                                                    className="mt-3 rounded-md border border-state-pending/30 bg-state-pending-wash px-3 py-2 text-meta leading-relaxed text-state-pending"
                                                                >
                                                                    <span className="font-medium">Changes requested</span>
                                                                    {c.reviewed_at
                                                                        ? ` · ${formatDate(c.reviewed_at)}`
                                                                        : ""}
                                                                    : {c.review_reason} Edit it and send it again.
                                                                </p>
                                                            )}
                                                            {c.status === "paused" && c.pause_reason && (
                                                                <p
                                                                    data-testid={BRAND_STANDING.pauseReason(c.id)}
                                                                    className="mt-3 text-meta leading-relaxed text-muted-foreground"
                                                                >
                                                                    Paused: {c.pause_reason}
                                                                </p>
                                                            )}
                                                            {c.reviewed_at && c.status !== "draft" && (
                                                                <p className="mt-2 text-meta text-muted-foreground">
                                                                    Reviewed {formatDate(c.reviewed_at)}
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="flex items-center gap-6 md:min-w-[240px] md:justify-end">
                                                            <Link
                                                                to={`/brand/campaigns/${c.id}/applicants`}
                                                                data-testid={`brand-campaign-applicants-link-${c.id}`}
                                                                className="group text-right transition-colors duration-200 hover:text-primary"
                                                            >
                                                                <div
                                                                    data-testid={`brand-campaign-applicants-${c.id}`}
                                                                    className="app-figure text-h3 leading-none"
                                                                >
                                                                    {c.applicant_count}
                                                                </div>
                                                                <div className="mt-1 text-label text-muted-foreground group-hover:text-primary">
                                                                    {c.applicant_count === 1
                                                                        ? "applicant"
                                                                        : "applicants"}
                                                                </div>
                                                            </Link>
                                                            <div className="flex flex-col items-end gap-2">
                                                                <StatusPill status={c.status} />
                                                                <ExecutionBadge campaign={c} />
                                                                {c.awaiting_decision > 0 && (
                                                                    <span
                                                                        data-testid={`brand-campaign-awaiting-${c.id}`}
                                                                        className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-label text-primary"
                                                                    >
                                                                        {c.awaiting_decision} waiting on you
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Actions — a draft used to be a dead end here. */}
                                                    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                                                        <Link
                                                            to={`/brand/campaigns/${c.id}/applicants`}
                                                            data-testid={`brand-campaign-review-${c.id}`}
                                                        >
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                className="rounded-full border-input bg-transparent hover:bg-muted"
                                                            >
                                                                <Users className="mr-1.5 h-3.5 w-3.5" />
                                                                Applicants
                                                            </Button>
                                                        </Link>

                                                        {c.can_publish && (
                                                            <Button
                                                                size="sm"
                                                                disabled={busy}
                                                                data-testid={`brand-campaign-publish-${c.id}`}
                                                                onClick={() => publish(c)}
                                                                className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                                                            >
                                                                <Send className="mr-1.5 h-3.5 w-3.5" />
                                                                Send for review
                                                            </Button>
                                                        )}

                                                        {/* **"That one again."** Offered on every
                                                            campaign whatever its status, because the
                                                            one most worth repeating is the one that
                                                            finished. Lands as a draft with the dates
                                                            cleared, which is the only thing that
                                                            changes between one run and the next. */}
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            disabled={busy}
                                                            data-testid={TEMPLATES.duplicate(c.id)}
                                                            onClick={() => duplicate(c)}
                                                            className="rounded-full border-input bg-transparent hover:bg-muted"
                                                        >
                                                            <Copy className="mr-1.5 h-3.5 w-3.5" />
                                                            Duplicate
                                                        </Button>

                                                        <SaveAsTemplate
                                                            campaignId={c.id}
                                                            defaultName={c.title}
                                                        />

                                                        {c.can_edit && (
                                                            <Link
                                                                to={`/campaigns/${c.id}/edit`}
                                                                data-testid={`brand-campaign-edit-${c.id}`}
                                                            >
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="rounded-full border-input bg-transparent hover:bg-muted"
                                                                >
                                                                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                                                                    Edit
                                                                </Button>
                                                            </Link>
                                                        )}

                                                        {canShare(c) && (
                                                            <ShareButton
                                                                code={shareCode(c)}
                                                                title={c.title}
                                                                className="md:min-h-8"
                                                            />
                                                        )}

                                                        {canBrowsePublicly && (
                                                            <Link
                                                                to={`/campaigns/${c.id}`}
                                                                data-testid={`brand-campaign-view-${c.id}`}
                                                            >
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="rounded-full border-input bg-transparent hover:bg-muted"
                                                                >
                                                                    <Eye className="mr-1.5 h-3.5 w-3.5" />
                                                                    Preview
                                                                </Button>
                                                            </Link>
                                                        )}

                                                        {["upcoming", "open", "in_progress"].includes(
                                                            c.status,
                                                        ) && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={busy}
                                                                data-testid={BRAND_CAMPAIGN_CONTROLS.pause(
                                                                    c.id,
                                                                )}
                                                                onClick={() =>
                                                                    setPausing({
                                                                        campaign: c,
                                                                        reason: "",
                                                                    })
                                                                }
                                                                className="rounded-full border-input bg-transparent hover:bg-muted"
                                                            >
                                                                <Pause className="mr-1.5 h-3.5 w-3.5" />
                                                                Pause
                                                            </Button>
                                                        )}

                                                        {c.status === "paused" && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={busy}
                                                                data-testid={BRAND_CAMPAIGN_CONTROLS.resume(
                                                                    c.id,
                                                                )}
                                                                onClick={() => resumeCampaign(c)}
                                                                className="rounded-full border-input bg-transparent hover:bg-muted"
                                                            >
                                                                <Play className="mr-1.5 h-3.5 w-3.5" />
                                                                Resume
                                                            </Button>
                                                        )}

                                                        {c.can_close && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={busy}
                                                                data-testid={`brand-campaign-close-${c.id}`}
                                                                onClick={() =>
                                                                    setConfirm({ kind: "close", campaign: c })
                                                                }
                                                                className="rounded-full border-input bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                                                            >
                                                                <XCircle className="mr-1.5 h-3.5 w-3.5" />
                                                                Close
                                                            </Button>
                                                        )}

                                                        {/* **Only once it is over.** The delivery
                                                            columns are the point of the file and
                                                            they are still being filled in until
                                                            then, so the button is absent rather
                                                            than present and 409ing. */}
                                                        {["closed", "completed"].includes(
                                                            c.status,
                                                        ) && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={exporting === c.id}
                                                                data-testid={`brand-campaign-export-${c.id}`}
                                                                onClick={() => exportCampaign(c)}
                                                                className="rounded-full border-input bg-transparent hover:bg-muted"
                                                            >
                                                                <Download className="mr-1.5 h-3.5 w-3.5" />
                                                                {exporting === c.id
                                                                    ? "Preparing…"
                                                                    : "Export report"}
                                                            </Button>
                                                        )}

                                                        {c.can_delete && (
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={busy}
                                                                data-testid={`brand-campaign-delete-${c.id}`}
                                                                onClick={() =>
                                                                    setConfirm({ kind: "delete", campaign: c })
                                                                }
                                                                className="rounded-full border-state-rejected/40 bg-transparent text-state-rejected hover:bg-state-rejected-wash"
                                                            >
                                                                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                                                Delete
                                                            </Button>
                                                        )}

                                                        {busy && (
                                                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                                                        )}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </section>

                        <div className="mt-16 rounded-md border border-border bg-card/40 p-6 text-meta text-muted-foreground">
                            <span className="text-foreground">Signed in as</span>{" "}
                            {/* Accounts created over WhatsApp have no email. */}
                            {user.email || user.phone || user.name} ·{" "}
                            <span className="text-label text-primary">
                                {user.role}
                            </span>
                        </div>
                    </>
                )}
            </main>

            <Dialog
                open={pausing.campaign !== null}
                onOpenChange={(v) => !v && setPausing({ campaign: null, reason: "" })}
            >
                <DialogContent
                    data-testid={BRAND_CAMPAIGN_CONTROLS.pauseDialog}
                    className="rounded-md border border-border bg-card grain-surface"
                >
                    <DialogHeader>
                        <DialogTitle className="font-bold text-h3">
                            Pause this campaign?
                        </DialogTitle>
                        <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                            “{pausing.campaign?.title}” comes off the feed and stops taking
                            new applications. Creators already working on it carry on, and
                            resuming puts it back exactly where it was.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-2">
                        <Textarea
                            rows={3}
                            value={pausing.reason}
                            onChange={(e) =>
                                setPausing((p) => ({ ...p, reason: e.target.value }))
                            }
                            placeholder="e.g. Kitchen closed for renovation until the 20th"
                            data-testid={BRAND_CAMPAIGN_CONTROLS.pauseReason}
                            aria-label="Why you're pausing"
                        />
                        <span className="text-label text-muted-foreground">
                            A line for your own records and ours — it isn't shown to creators.
                        </span>
                    </div>
                    <DialogFooter>
                        <Button
                            variant="ghost"
                            onClick={() => setPausing({ campaign: null, reason: "" })}
                            className="rounded-full"
                        >
                            Keep it running
                        </Button>
                        <Button
                            disabled={
                                pausing.reason.trim().length < 3 ||
                                busyId === pausing.campaign?.id
                            }
                            data-testid={BRAND_CAMPAIGN_CONTROLS.pauseConfirm}
                            onClick={() =>
                                pauseCampaign(pausing.campaign, pausing.reason.trim())
                            }
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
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
                <AlertDialogContent
                    data-testid="brand-campaign-confirm"
                    className="rounded-md border border-border bg-card grain-surface"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle className="font-bold text-h3">
                            {confirm.kind === "delete"
                                ? "Delete this draft?"
                                : "Close this campaign?"}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-meta text-muted-foreground">
                            {confirm.kind === "delete" ? (
                                <>
                                    “{confirm.campaign?.title}” hasn't been published and has
                                    no applicants. This can't be undone.
                                </>
                            ) : (
                                <>
                                    “{confirm.campaign?.title}” will stop accepting
                                    applications. Anyone still waiting on a decision is told
                                    it's closed. Collaborations already under way carry on
                                    as normal.
                                </>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            data-testid="brand-campaign-confirm-cancel"
                            className="rounded-full border-input bg-transparent hover:bg-muted"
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
                            className={
                                confirm.kind === "delete"
                                    ? "rounded-full bg-state-rejected/90 text-primary-foreground hover:bg-state-rejected"
                                    : "rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                            }
                        >
                            {confirm.kind === "delete" ? "Delete draft" : "Close campaign"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
