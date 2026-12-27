// One campaign, at /admin/campaigns/:id.
//
// The console used to answer "which campaign is this" by highlighting a row.
// This is the screen that answers it: the brief, whose it is, who runs it, what
// it pays, the slots and who is in them, everyone who applied, what has been
// paid, and everything that has ever happened to it — with the actions that
// change any of those sitting next to the thing they change.
//
// Three calls rather than one. The detail, the applicants and the trail change
// at different rates and are refetched independently, so accepting one creator
// does not re-download the audit log.
import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BarChart3, Copy, Download, Pause, Play, UserCog, XCircle } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { formatCompensation, isBarter, compensationLabel } from "@/lib/compensation";
import BudgetMeter from "@/components/campaign/BudgetMeter";
import ShareLink from "@/components/campaign/ShareLink";
import { CAMPAIGN_TYPE_LABEL } from "@/lib/campaignTypes";
import { categoryLabel } from "@/lib/categories";
import { isFinished } from "@/lib/campaignStage";
import CreatorLists from "@/components/CreatorLists";
import CommercialTerms from "@/components/admin/CommercialTerms";
import CampaignPoster from "@/components/admin/campaign/CampaignPoster";
import {
    CreatorsTable,
    PickedCreator,
    peopleOnIt,
    usePicked,
} from "@/components/admin/campaign/CampaignCreators";
import StageStrip from "@/components/admin/campaign/StageStrip";
import { budgetApplies, budgetOf, formatMoney } from "@/lib/budget";
import { isPrivate, visibilityLabel } from "@/lib/visibility";
import ExecutionBadge, { ExecutionNote } from "@/components/ExecutionBadge";
import { DeliverableList } from "@/components/Deliverables";
import BrandAvatar from "@/components/BrandAvatar";
import ImageUploadField from "@/components/ImageUploadField";
import QuestionThreadsPanel from "@/components/questions/QuestionThreadsPanel";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ADMIN_CAMPAIGN_PAGE as IDS, ADMIN_DETAIL as DIDS, COVER } from "@/constants/testIds";
import {
    AuditTrail,
    DetailShell,
    DetailTabs,
    Field,
    MoreMenu,
    Panel,
    Section,
    Stat,
} from "@/components/admin/DetailPage";
import {
    CAMPAIGN_STATUS_META,
    INVITABLE_STATUSES,
    Pill,
    formatDateTime,
    formatRupees,
} from "@/components/admin/shared";
import { ConfirmDialog, CampaignEditDialog } from "@/components/admin/dialogs";
import InviteCreatorsDialog from "@/components/admin/InviteCreatorsDialog";
import { CollaborationLink, CreatorLink } from "@/components/admin/links";
import {
    PerformanceRollup,
    ReportActions,
    downloadPostsReport,
} from "@/components/admin/Performance";
import { formatDate, formatTime } from "@/lib/time";
import { useAdminConsole } from "@/pages/AdminConsole";

const DAY = { day: "numeric", month: "short", year: undefined };

export default function CampaignDetailPage() {
    const { id } = useParams();
    const [params, setParams] = useSearchParams();
    const { reloadCounts, allAccess } = useAdminConsole();

    const [detail, setDetail] = useState(null);
    const [applicants, setApplicants] = useState(null);
    const [audit, setAudit] = useState(null);
    const [managers, setManagers] = useState([]);
    const [error, setError] = useState("");
    const [notFound, setNotFound] = useState(false);
    const [busy, setBusy] = useState(null);
    const [dialog, setDialog] = useState({ kind: null });

    // **The health panel's ways out land here.** An underfilling campaign's
    // row offers "Invite creators", "Extend the dates" and "Ask for fewer";
    // all three used to arrive as query strings nothing read, so every one of
    // them opened this page and did nothing. The param is consumed rather than
    // kept — leaving it in the URL would reopen the dialog on every reload,
    // and a back button that re-opens a form is a back button that lies.
    useEffect(() => {
        const action = params.get("action");
        if (!action) return;
        if (action === "invite" || action === "edit") setDialog({ kind: action });
        setParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.delete("action");
                return next;
            },
            { replace: true },
        );
    }, [params, setParams]);

    const loadDetail = useCallback(async () => {
        try {
            const { data } = await api.get(`/admin/campaigns/${id}`);
            setDetail(data);
            setError("");
        } catch (err) {
            if (err?.response?.status === 404) setNotFound(true);
            else setError(formatApiError(err));
        }
    }, [id]);

    const loadApplicants = useCallback(async () => {
        try {
            const { data } = await api.get(`/admin/campaigns/${id}/applicants`);
            setApplicants(data);
        } catch {
            setApplicants({});
        }
    }, [id]);

    const loadAudit = useCallback(async () => {
        // The platform's log stays admin-only. A team member's own actions are
        // recorded under their name like anybody else's — reading everybody's
        // is a different thing, and asking would only produce a 403 and an
        // empty panel that looked like nothing had ever happened here.
        if (!allAccess) return;
        try {
            const { data } = await api.get("/admin/audit", {
                params: { campaign_id: id, limit: 200 },
            });
            setAudit(data);
        } catch {
            setAudit([]);
        }
    }, [id, allAccess]);

    const loadAll = useCallback(async () => {
        await Promise.all([loadDetail(), loadApplicants(), loadAudit()]);
        reloadCounts?.();
    }, [loadDetail, loadApplicants, loadAudit, reloadCounts]);

    useEffect(() => {
        // Reset on id change or the previous campaign shows while the next loads.
        setDetail(null);
        setApplicants(null);
        setAudit(null);
        setNotFound(false);
        loadDetail();
        loadApplicants();
        loadAudit();
    }, [id, loadDetail, loadApplicants, loadAudit]);

    // Only fetched when the reassign control is opened — most visits never
    // touch it, and it is a whole extra request on a page that already makes
    // three.
    //
    // **A failure is said, not swallowed.** The list used to be admin-only and
    // the 403 fell into an empty catch, so a team member read "There are no
    // WeAre managers yet" on a platform with several. It is readable by the
    // console now; if it still fails, the picker says that instead.
    const [managersError, setManagersError] = useState("");
    const loadManagers = useCallback(async () => {
        if (managers.length) return;
        try {
            const { data } = await api.get("/admin/managers");
            setManagers((Array.isArray(data) ? data : []).filter((m) => m.access !== "off"));
            setManagersError("");
        } catch (err) {
            setManagersError(formatApiError(err) || "The manager list couldn't load.");
        }
    }, [managers.length]);

    const campaign = detail?.campaign;
    const navigate = useNavigate();

    const duplicate = async () => {
        setBusy("duplicate");
        try {
            const { data } = await api.post(`/admin/campaigns/${id}/duplicate`, {});
            notifySuccess("Copied as a draft. Set its dates to publish.");
            navigate(`/admin/campaigns/${data.id}?action=edit`);
        } catch (err) {
            notifyError(err, { fallback: "The campaign couldn't be copied." });
        } finally {
            setBusy(null);
        }
    };

    const act = async (key, request, message) => {
        setBusy(key);
        try {
            await request();
            notifySuccess(message);
            setDialog({ kind: null });
            await loadAll();
        } catch (err) {
            notifyError(err, { onRetry: () => act(key, request, message) });
        } finally {
            setBusy(null);
        }
    };

    const status = campaign?.status;
    const canPause = ["upcoming", "open", "in_progress"].includes(status);
    const canResume = status === "paused";
    const canReview = status === "pending_review";
    const canClose = !["closed", "completed"].includes(status);
    const canInvite = INVITABLE_STATUSES.includes(status);
    const postsIn = detail?.totals?.posts_in || 0;
    // One red button: whatever this campaign is waiting for.
    const waiting = campaign?.staff_can_publish || canReview || canResume;
    const canReport = isFinished(campaign) || postsIn > 0;

    const publish = () =>
        act("publish", () => api.post(`/admin/campaigns/${id}/publish`), "Campaign is live");

    const downloadReport = async () => {
        setBusy("report");
        try {
            await downloadPostsReport(campaign);
        } catch (err) {
            notifyError(err, { fallback: "The report couldn't be downloaded." });
        } finally {
            setBusy(null);
        }
    };

    const money = campaign ? formatCompensation(campaign) : null;
    const budget = budgetApplies(campaign) ? budgetOf(campaign) : null;
    const day = campaign && (campaign.event_date || campaign.start_date);
    const when = !day
        ? "Not set"
        : campaign.event_date
          ? `${formatDate(day, { weekday: "short", ...DAY })}, ${formatTime(day)}`
          : campaign.end_date
            ? `${formatDate(day, DAY)} to ${formatDate(campaign.end_date, DAY)}`
            : formatDate(day, DAY);
    const { row, key: pickedKey, pick, panelRef } = usePicked(applicants);
    const [tab, setTab] = useState("people");

    return (
        <DetailShell
            testid={IDS.page}
            backTo="/admin/campaigns"
            backLabel="All campaigns"
            crumbs={[
                { key: "console", label: "Console", to: "/admin" },
                { key: "campaigns", label: "Campaigns", to: "/admin/campaigns" },
                // The brand sits between the list and this campaign because
                // that is what a campaign is inside — jumping to it is the
                // move an admin makes next about half the time.
                detail?.brand && {
                    key: "brand",
                    label: detail.brand.business_name || "Brand",
                    to: `/admin/brands/${detail.brand.user_id}`,
                },
                { key: "campaign", label: campaign?.title || "Campaign" },
            ]}
            title={campaign?.title || "Campaign"}
            loading={!detail && !error && !notFound}
            error={error}
            notFound={notFound}
            notFoundMessage="This campaign doesn't exist, or it was removed."
            wide
            card={
                campaign && (
                    <CampaignPoster
                        campaign={campaign}
                        title={campaign.title}
                        sub={[detail.brand?.business_name, campaign.area]
                            .filter(Boolean)
                            .join(", ")}
                        status={
                            <Pill meta={CAMPAIGN_STATUS_META} value={status} testid={IDS.status} />
                        }
                        facts={[
                            [
                                "Places filled",
                                `${detail.totals.filled_slots} of ${detail.totals.creators_needed}`,
                                DIDS.stat("filled"),
                            ],
                            ["Date", when],
                            [
                                "Fee per creator",
                                isBarter(campaign) ? "Barter, no fee" : money.text,
                                IDS.compensation,
                            ],
                            budget && [
                                "Budget",
                                `${formatMoney(budget.committed)} of ${formatMoney(budget.total)}`,
                            ],
                            ["Manager", campaign.manager_name || "Not assigned"],
                        ].filter(Boolean)}
                    >
                        {campaign.staff_can_publish && (
                            <Button
                                className="col-span-2"
                                data-testid={DIDS.action("publish")}
                                disabled={busy === "publish"}
                                onClick={publish}
                            >
                                Publish
                            </Button>
                        )}
                        {canReview && (
                            <>
                                <Button
                                    data-testid={DIDS.action("approve")}
                                    disabled={busy === "approve"}
                                    onClick={() =>
                                        act(
                                            "approve",
                                            () => api.post(`/admin/campaigns/${id}/approve`),
                                            "Campaign is live",
                                        )
                                    }
                                >
                                    Approve
                                </Button>
                                <Button
                                    variant="outline"
                                    data-testid={DIDS.action("reject")}
                                    onClick={() => setDialog({ kind: "reject" })}
                                >
                                    Request changes
                                </Button>
                            </>
                        )}
                        {canResume && (
                            <Button
                                className="col-span-2"
                                data-testid={DIDS.action("resume")}
                                disabled={busy === "resume"}
                                onClick={() =>
                                    act(
                                        "resume",
                                        () => api.post(`/admin/campaigns/${id}/resume`, {}),
                                        "Campaign resumed",
                                    )
                                }
                            >
                                <Play className="h-4 w-4" />
                                Resume
                            </Button>
                        )}
                        {canReport && (
                            <Button
                                variant="outline"
                                className="col-span-2"
                                data-testid={DIDS.action("report")}
                                disabled={busy === "report" || postsIn === 0}
                                title={postsIn === 0 ? "No posts submitted yet" : undefined}
                                onClick={downloadReport}
                            >
                                <Download className="h-4 w-4" />
                                Download report
                            </Button>
                        )}
                        {canInvite && (
                            <Button
                                variant={waiting ? "outline" : "default"}
                                className="col-span-2"
                                data-testid={DIDS.action("invite")}
                                onClick={() => setDialog({ kind: "invite" })}
                            >
                                Invite creators
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            data-testid={DIDS.action("edit")}
                            onClick={() => setDialog({ kind: "edit" })}
                        >
                            Edit
                        </Button>
                        <ShareLink campaign={campaign} />
                        <MoreMenu
                            className="col-span-2"
                            items={[
                                // The results dashboard the brand reads, so an
                                // admin answering "how did it do" sees the same.
                                {
                                    key: "results",
                                    label: "Results",
                                    Icon: BarChart3,
                                    to: `/admin/campaigns/${id}/results`,
                                },
                                // The brief without its dates, as a draft.
                                {
                                    key: "duplicate",
                                    label: "Duplicate",
                                    Icon: Copy,
                                    disabled: busy === "duplicate",
                                    onSelect: duplicate,
                                },
                                canPause && {
                                    key: "pause",
                                    label: "Pause",
                                    Icon: Pause,
                                    onSelect: () => setDialog({ kind: "pause" }),
                                },
                                canClose && {
                                    key: "close",
                                    label: "Close",
                                    Icon: XCircle,
                                    danger: true,
                                    onSelect: () => setDialog({ kind: "close" }),
                                },
                            ]}
                        />
                    </CampaignPoster>
                )
            }
        >
            {detail && (
                <>
                    <StageStrip
                        campaign={campaign}
                        filled={detail.totals.filled_slots}
                        needed={detail.totals.creators_needed}
                    />

                    <DetailTabs
                        label="Campaign sections"
                        boxed
                        value={tab}
                        onChange={setTab}
                        tabs={[
                            {
                                key: "people",
                                label: "Creators",
                                count: peopleOnIt(applicants),
                                node: (
                                    <>
                                        {applicants && (
                                            <CreatorsTable
                                                applicants={applicants}
                                                campaign={campaign}
                                                picked={pickedKey}
                                                onPick={pick}
                                            />
                                        )}
                                    </>
                                ),
                            },
                            {
                                key: "questions",
                                label: "Questions",
                                node: (
                                    <QuestionThreadsPanel
                                        campaignId={id}
                                        empty="No questions yet."
                                    />
                                ),
                            },
                            {
                                key: "times",
                                label: "Schedule",
                                count: detail.slots.length,
                                node: (
                                    <Section id="slots" title="Booking times" count={detail.slots.length}>
                                        {detail.slots.length === 0 ? (
                                            <p
                                                data-testid={IDS.slotsEmpty}
                                                className="rounded-md border border-border bg-card px-6 py-8 text-meta text-muted-foreground"
                                            >
                                                No times yet. The campaign manager adds them once the campaign is approved, and creators can book after that.
                                            </p>
                                        ) : (
                                            <ul className="divide-y divide-divider rounded-md border border-border bg-card">
                                                {detail.slots.map((s) => (
                                                    <li
                                                        key={s.id}
                                                        data-testid={IDS.slot(s.id)}
                                                        className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:gap-6"
                                                    >
                                                        <span className="w-56 flex-none text-meta">
                                                            {formatDateTime(s.starts_at)}
                                                            {s.ends_at
                                                                ? ` – ${formatDateTime(s.ends_at)}`
                                                                : ""}
                                                        </span>
                                                        <span className="flex-none text-label text-muted-foreground">
                                                            {s.booked_count}/{s.capacity} booked
                                                        </span>
                                                        <span className="flex min-w-0 flex-1 flex-wrap gap-2">
                                                            {s.bookings.length === 0 ? (
                                                                <span className="text-meta text-muted-foreground">
                                                                    None yet
                                                                </span>
                                                            ) : (
                                                                s.bookings.map((b) => (
                                                                    <Link
                                                                        key={b.collaboration_id}
                                                                        to={`/admin/collaborations/${b.collaboration_id}`}
                                                                        data-testid={IDS.slotBooking(
                                                                            b.collaboration_id,
                                                                        )}
                                                                        className="rounded-chip border border-border px-2.5 py-1 text-meta transition-colors duration-150 hover:border-primary hover:text-primary-ink"
                                                                    >
                                                                        {b.creator_name ||
                                                                            "Creator"}
                                                                    </Link>
                                                                ))
                                                            )}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </Section>
                                ),
                            },
                            {
                                key: "brief",
                                label: "Details",
                                node: (
                                    <div className="grid gap-5 lg:grid-cols-3">
                                        <div className="lg:col-span-2">
                                            <Section id="brief" title="Description">
                                                <Panel className="space-y-6">
                                                    <p className="whitespace-pre-wrap text-body leading-relaxed text-foreground/90">
                                                        {campaign.brief}
                                                    </p>
                                                    <div>
                                                        <p className="text-label text-muted-foreground">
                                                            Deliverables
                                                        </p>
                                                        <DeliverableList
                                                            campaign={campaign}
                                                            className="mt-1.5"
                                                        />
                                                    </div>
                                                    <dl className="grid gap-5 border-t border-border pt-6 sm:grid-cols-3">
                                                        <Field label="Category">
                                                            {categoryLabel(campaign.category)}
                                                        </Field>
                                                        <Field label="Type">
                                                            {CAMPAIGN_TYPE_LABEL[campaign.campaign_type] || "Not set"}
                                                        </Field>
                                                        <Field label="Compensation">
                                                            {compensationLabel(campaign)}
                                                        </Field>
                                                        <Field label="Visibility">
                                                            {visibilityLabel(campaign)}
                                                            {isPrivate(campaign) && (
                                                                <span className="mt-1 block text-meta text-muted-foreground">
                                                                    Invite-only. Creators can open it only with an invitation.
                                                                </span>
                                                            )}
                                                        </Field>
                                                        <Field
                                                            label="Venue"
                                                            className="sm:col-span-3"
                                                        >
                                                            {campaign.venue_address}
                                                        </Field>
                                                        <Field
                                                            label="Arrival"
                                                            className="sm:col-span-2"
                                                        >
                                                            {campaign.venue_instructions}
                                                        </Field>
                                                        <Field label="On-site contact">
                                                            {campaign.on_site_contact}
                                                        </Field>
                                                    </dl>
                                                    {campaign.review_reason && (
                                                        <p className="rounded-md border border-state-pending/30 bg-state-pending-wash p-4 text-body leading-relaxed text-state-pending">
                                                            Returned: {campaign.review_reason}
                                                        </p>
                                                    )}
                                                    {campaign.pause_reason && (
                                                        <p className="rounded-md border border-state-pending/30 bg-state-pending-wash p-4 text-body leading-relaxed text-state-pending">
                                                            Paused: {campaign.pause_reason}
                                                        </p>
                                                    )}
                                                </Panel>
                                            </Section>
                                        </div>
                                        <div className="space-y-8">
                                            <Section id="cover" title="Cover image">
                                                <Panel>
                                                    {/* The same control the brand's own form
                                        uses, against the same route — an admin
                                        fixing a brief should not be editing it
                                        through a different door. */}
                                                    <ImageUploadField
                                                        hint="Shown on the campaign page and on shared links. Optional. Without one, a generated cover is used."
                                                        shape="cover"
                                                        value={campaign.cover_image_url}
                                                        onChange={loadDetail}
                                                        endpoint={`/brand/campaigns/${id}/cover`}
                                                        responseKey="cover_image_url"
                                                        testids={{
                                                            input: COVER.input,
                                                            choose: COVER.choose,
                                                            remove: COVER.remove,
                                                            preview: COVER.preview,
                                                            error: COVER.error,
                                                        }}
                                                    />
                                                </Panel>
                                            </Section>
                                            <Section id="brand" title="Brand">
                                                <Panel>
                                                    <Link
                                                        to={`/admin/brands/${detail.brand.user_id}`}
                                                        data-testid={IDS.brandLink}
                                                        className="flex items-center gap-3 font-bold text-h3 transition-colors duration-150 hover:text-primary-ink"
                                                    >
                                                        <BrandAvatar brand={detail.brand} />
                                                        {detail.brand.business_name ||
                                                            "Unknown brand"}
                                                    </Link>
                                                    {/* A client we posted for by name has no
                                        account, so there is no contact and no
                                        verification to read. */}
                                                    {detail.brand.managed_by_weare ? (
                                                        <p
                                                            data-testid={IDS.brandManaged}
                                                            className="mt-4 text-meta text-muted-foreground"
                                                        >
                                                            No brand account. The WeAre team manages this campaign.
                                                        </p>
                                                    ) : (
                                                        <dl className="mt-5 space-y-4">
                                                            <Field label="Verification">
                                                                {detail.brand.verified
                                                                    ? "Verified"
                                                                    : (
                                                                          detail.brand
                                                                              .verification_state ||
                                                                          ""
                                                                      ).replace(/_/g, " ")}
                                                            </Field>
                                                            <Field label="Contact">
                                                                {detail.brand.contact_person_name}
                                                            </Field>
                                                            <Field label="Phone">
                                                                {detail.brand.contact_phone}
                                                            </Field>
                                                            <Field label="Email">
                                                                {detail.brand.contact_email}
                                                            </Field>
                                                        </dl>
                                                    )}
                                                </Panel>
                                            </Section>

                                            <Section
                                                id="manager"
                                                title="Campaign manager"
                                                action={
                                                    <button
                                                        type="button"
                                                        data-testid={DIDS.action("reassign")}
                                                        onClick={() => {
                                                            loadManagers();
                                                            setDialog({ kind: "reassign" });
                                                        }}
                                                        className="inline-flex min-h-[2.75rem] items-center gap-1.5 text-label text-muted-foreground transition-colors duration-150 hover:text-primary-ink md:min-h-0"
                                                    >
                                                        <UserCog className="h-3.5 w-3.5" />
                                                        Reassign
                                                    </button>
                                                }
                                            >
                                                <Panel>
                                                    {/* Who runs it sits above who runs it *for*
                                        us: assigning a WeAre manager is what
                                        makes a campaign ours, so the two belong
                                        in one place or they read as unrelated. */}
                                                    <div className="mb-4 flex flex-wrap items-center gap-3">
                                                        <ExecutionBadge campaign={campaign} />
                                                        <ExecutionNote
                                                            campaign={campaign}
                                                            className="min-w-0 text-meta"
                                                        />
                                                    </div>
                                                    <p
                                                        data-testid={IDS.managerName}
                                                        className="font-bold text-h3"
                                                    >
                                                        {campaign.manager_name || "Not assigned"}
                                                    </p>
                                                    <dl className="mt-5 space-y-4">
                                                        <Field label="Phone">
                                                            {campaign.manager_phone}
                                                        </Field>
                                                        <Field label="Email">
                                                            {campaign.manager_email}
                                                        </Field>
                                                    </dl>
                                                </Panel>
                                            </Section>
                                        </div>
                                    </div>
                                ),
                            },
                            {
                                key: "money",
                                label: "Payments",
                                node: (
                                    <>
                                        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                                            <Stat
                                                testid={DIDS.stat("slots")}
                                                label="Booking capacity"
                                                value={`${detail.totals.slot_booked}/${detail.totals.slot_capacity}`}
                                            />
                                            <Stat
                                                testid={DIDS.stat("paid")}
                                                label="Paid out"
                                                value={`₹${formatRupees(detail.totals.paid_out)}`}
                                            />
                                            <Stat
                                                testid={DIDS.stat("committed")}
                                                label="Outstanding"
                                                value={`₹${formatRupees(detail.totals.committed)}`}
                                            />
                                        </div>
                                        {/* The cap, on the page where an admin agrees a fee and
                        can override it. Same component the brand and the
                        manager read, so "how much is left" cannot have three
                        answers. Absent on a brief with no cap. */}
                                        {budgetApplies(campaign) && (
                                            <BudgetMeter
                                                budget={campaign.budget}
                                                className="max-w-xl"
                                            />
                                        )}
                                        {/* **What we charge, and what comes back.** The rate for
                        this brief (overriding the brand's), the flat fee for
                        running it, and — once it has closed short — the refund
                        reckoning with the sentence explaining it. All three
                        used to be an environment variable and two things
                        nobody recorded. */}
                                        <Section id="commercial" title="Commercial terms">
                                            <CommercialTerms
                                                campaign={campaign}
                                                refund={detail.refund}
                                                commission={detail.commission_effective}
                                                onSaved={loadDetail}
                                            />
                                        </Section>
                                        <Section
                                            id="payments"
                                            title="Payments"
                                            count={detail.payments.length}
                                        >
                                            {detail.payments.length === 0 ? (
                                                <p
                                                    data-testid={IDS.paymentsEmpty}
                                                    className="rounded-md border border-border bg-card px-6 py-8 text-meta text-muted-foreground"
                                                >
                                                    No payments yet. A payment is created when a collaboration reaches that stage.
                                                </p>
                                            ) : (
                                                <ul className="divide-y divide-divider rounded-md border border-border bg-card">
                                                    {detail.payments.map((p) => (
                                                        <li
                                                            key={p.id}
                                                            data-testid={IDS.payment(p.id)}
                                                            className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:gap-6"
                                                        >
                                                            <span className="min-w-0 flex-1 text-meta">
                                                                <CreatorLink
                                                                    id={p.creator_id}
                                                                    name={p.creator_name}
                                                                />
                                                                <CollaborationLink
                                                                    id={p.collaboration_id}
                                                                    className="ml-3 text-label text-muted-foreground"
                                                                >
                                                                    application
                                                                </CollaborationLink>
                                                            </span>
                                                            <span className="flex-none text-meta">
                                                                ₹{formatRupees(p.creator_payout)}
                                                            </span>
                                                            <span className="flex-none text-label text-muted-foreground">
                                                                {p.state}
                                                            </span>
                                                            <span className="w-40 flex-none text-meta text-muted-foreground">
                                                                {p.paid_at
                                                                    ? formatDateTime(p.paid_at)
                                                                    : "—"}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </Section>
                                    </>
                                ),
                            },
                            {
                                key: "results",
                                label: "Results",
                                node: (
                                    <PerformanceRollup
                                        performance={detail.performance}
                                        scope="campaign"
                                        action={
                                            <ReportActions
                                                campaignId={id}
                                                showcase={campaign.showcase}
                                                showcaseNote={campaign.showcase_note}
                                                busy={busy === "showcase"}
                                                onToggleShowcase={() =>
                                                    act(
                                                        "showcase",
                                                        () =>
                                                            api.post(
                                                                `/admin/campaigns/${id}/showcase`,
                                                                {
                                                                    showcase: !campaign.showcase,
                                                                },
                                                            ),
                                                        campaign.showcase
                                                            ? "Removed from showcase"
                                                            : "Marked as showcase",
                                                    )
                                                }
                                            />
                                        }
                                    />
                                ),
                            },
                            {
                                key: "history",
                                label: "Activity",
                                count: audit?.length,
                                node: allAccess && (
                                    <Section
                                        id="audit"
                                        title="Everything that happened"
                                        count={audit?.length}
                                    >
                                        <AuditTrail
                                            rows={audit}
                                            formatWhen={formatDateTime}
                                            emptyMessage="No activity yet."
                                        />
                                    </Section>
                                ),
                            },
                        ]}
                    />
                    {tab === "people" && (
                        <>
                            {row && (
                                <PickedCreator
                                    a={row}
                                    campaign={campaign}
                                    panelRef={panelRef}
                                    onDecline={(a) => setDialog({ kind: "decline", row: a })}
                                />
                            )}
                            {/* Creators worth asking again. Inviting is ours,
                                so the saved lists are on this page and not on
                                the brand's. */}
                            <Section id="lists" title="Invite from a list">
                                <CreatorLists campaignId={id} onInvited={loadApplicants} />
                            </Section>
                        </>
                    )}
                </>
            )}

            {/* ---- dialogs ---- */}
            <ConfirmDialog
                open={dialog.kind === "decline"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Decline"
                title={`Decline ${dialog.row?.name || "this creator"}?`}
                description="The creator is told why. No fee was agreed, so no payment is due."
                confirmLabel="Decline"
                submitting={busy === "decline"}
                onSubmit={(body) =>
                    act(
                        "decline",
                        () =>
                            api.post(
                                `/admin/collaborations/${dialog.row.collaboration_id}/decline`,
                                body,
                            ),
                        "Declined. The creator has been told",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "reject"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Request changes"
                title={campaign?.title}
                description="The brand is told what you write here, and it's what they'll fix before resubmitting."
                confirmLabel="Request changes"
                submitting={busy === "reject"}
                onSubmit={(body) =>
                    act(
                        "reject",
                        () => api.post(`/admin/campaigns/${id}/reject`, body),
                        "Returned to the brand",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "pause"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Pause"
                title={campaign?.title}
                description="Stops new applications. Work already under way continues, and you can resume at any time."
                confirmLabel="Pause"
                submitting={busy === "pause"}
                onSubmit={(body) =>
                    act("pause", () => api.post(`/admin/campaigns/${id}/pause`, body), "Paused")
                }
            />
            <ConfirmDialog
                open={dialog.kind === "close"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Close"
                title={campaign?.title}
                description="Ends the campaign permanently. It stops taking applications and leaves the feed. This cannot be undone."
                confirmLabel="Close campaign"
                destructive
                submitting={busy === "close"}
                onSubmit={(body) =>
                    act("close", () => api.post(`/admin/campaigns/${id}/close`, body), "Closed")
                }
            />
            <CampaignEditDialog
                campaign={campaign}
                open={dialog.kind === "edit"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                submitting={busy === "edit"}
                onSubmit={(changes) =>
                    act(
                        "edit",
                        () => api.patch(`/admin/campaigns/${id}`, changes),
                        "Campaign updated",
                    )
                }
            />
            <InviteCreatorsDialog
                campaign={{ ...campaign, brand_name: detail?.brand?.business_name }}
                open={dialog.kind === "invite"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                onSent={loadAll}
            />
            <ReassignManagerDialog
                open={dialog.kind === "reassign"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                managers={managers}
                loadError={managersError}
                canCreate={allAccess}
                currentId={campaign?.manager_id}
                submitting={busy === "reassign"}
                onSubmit={(managerUserId) =>
                    act(
                        "reassign",
                        () =>
                            api.post(`/admin/campaigns/${id}/assign-manager`, {
                                manager_user_id: managerUserId,
                            }),
                        "Manager reassigned",
                    )
                }
            />
        </DetailShell>
    );
}

/**
 * Hand a campaign to a WeAre manager.
 *
 * Campaigns default to the brand's own person, so this is how one moves to
 * staff. Its own dialog rather than ConfirmDialog: that one collects a reason
 * in a textarea, and this collects a choice from a list. Kept local to this
 * page — it is the only place a campaign is reassigned.
 */
function ReassignManagerDialog({
    open,
    onOpenChange,
    managers,
    loadError = "",
    canCreate = false,
    currentId,
    onSubmit,
    submitting,
}) {
    const [picked, setPicked] = useState("");

    useEffect(() => {
        if (open) setPicked(currentId || "");
    }, [open, currentId]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid={DIDS.action("reassign-dialog")}
                className="max-w-md rounded-md border border-border bg-card"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary-ink">Reassign</p>
                    <DialogTitle className="mt-3 font-bold text-h3 leading-tight">
                        Campaign manager
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-body leading-relaxed text-muted-foreground">
                        The manager gets the creator list, the day sheet and check-in. The brand is told who to contact.
                    </DialogDescription>
                </DialogHeader>

                <form
                    noValidate
                    className="mt-4 space-y-5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (picked) onSubmit(picked);
                    }}
                >
                    <Select value={picked} onValueChange={setPicked}>
                        <SelectTrigger
                            data-testid={DIDS.action("reassign-picker")}
                            aria-label="Campaign manager"
                            className="h-11 rounded-md border-border bg-background/60"
                        >
                            <SelectValue placeholder="Pick a manager" />
                        </SelectTrigger>
                        <SelectContent className="rounded-md border-border bg-card">
                            {/* `id` is what the list sends; it read `user_id`,
                                which no row carries, so every option had no
                                value to post. */}
                            {managers.map((m) => (
                                <SelectItem key={m.id} value={m.id}>
                                    {m.name}
                                    <span className="ml-2 text-muted-foreground">
                                        · {m.active_campaigns} running
                                    </span>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {loadError && (
                        <p
                            role="alert"
                            data-testid={IDS.managersError}
                            className="text-body leading-relaxed text-destructive"
                        >
                            {loadError}
                        </p>
                    )}
                    {!loadError && managers.length === 0 && !canCreate && (
                        <p className="text-body leading-relaxed text-muted-foreground">
                            There are no WeAre managers yet. An admin adds them on the Team screen. Until then, the brand&apos;s own contact manages the campaign.
                        </p>
                    )}
                    {!loadError && managers.length === 0 && canCreate && (
                        // **"Create one first" used to name a step that did not
                        // exist**: there was no screen behind it, so the one
                        // sentence telling an admin what to do pointed nowhere.
                        // It is a link now, to the half of Team that makes one.
                        <p className="text-body leading-relaxed text-muted-foreground">
                            There are no WeAre managers yet.{" "}
                            <Link
                                to="/admin/team"
                                data-testid={IDS.createManager}
                                className="underline underline-offset-4 transition-colors duration-150 hover:text-primary-ink"
                            >
                                Create one on the Team screen
                            </Link>{" "}
                            . Until then, the brand&apos;s own contact manages the campaign.
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                className="rounded-control border-line bg-transparent hover:bg-tint/5"
                            >
                                Back
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={submitting || !picked || picked === currentId}
                            data-testid={DIDS.action("reassign-submit")}
                            className="rounded-control bg-primary text-primary-foreground hover:bg-primary-hover"
                        >
                            {submitting ? "Reassigning…" : "Reassign"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
