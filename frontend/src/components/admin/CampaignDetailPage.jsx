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
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BarChart3, Copy, Download, Pause, Play, Send, UserCog, XCircle } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { formatCompensation, isBarter, compensationLabel } from "@/lib/compensation";
import BudgetMeter from "@/components/campaign/BudgetMeter";
import CampaignStatusBar from "@/components/campaign/CampaignStatusBar";
import ShareLink from "@/components/campaign/ShareLink";
import { CAMPAIGN_TYPE_LABEL } from "@/lib/campaignTypes";
import { categoryLabel } from "@/lib/categories";
import { isFinished } from "@/lib/campaignStage";
import CreatorLists from "@/components/CreatorLists";
import CommercialTerms from "@/components/admin/CommercialTerms";
import { budgetApplies } from "@/lib/budget";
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
    StatePill,
    formatDate,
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
import { PeopleColumn } from "@/components/admin/console/ListDetail";
import { compact } from "@/components/admin/console/format";
import { labelFor } from "@/components/admin/console/tokens";
import { formatDate as shortDate, formatTime } from "@/lib/time";
import { useAdminConsole } from "@/pages/AdminConsole";

// The applicant board's columns, in pipeline order. The server groups them;
// this names them.
// These keys are the ones GET /admin/campaigns/{id}/applicants actually
// returns — it spreads `_APPLICANT_BUCKETS` by name. They used to be
// active/completed/ended, which match nothing on the server, so every group
// resolved to undefined and the section rendered its empty state however many
// applicants a campaign had.
// Invited leads, because it is the group with nothing under it yet: an
// invitation is somebody we asked and who has not answered, and a board that
// only listed collaborations showed a campaign we had invited six people to as
// empty.
const GROUPS = [
    { key: "invited", label: "Invited, not answered" },
    { key: "applied", label: "Waiting on us" },
    { key: "approved", label: "Approved" },
    { key: "rejected", label: "Declined & cancelled" },
];

// Where somebody stands, in the three words a campaign is run by. Everything
// after a booking is on the third: the work, the post and the payment.
const DAY = { day: "numeric", year: undefined };
const AGREED = ["accepted", "commercial_agreed"];
const NEXT = { accepted: "Fee to agree", commercial_agreed: "To pick a time" };

function peopleColumns(applicants) {
    const row = (a, sub, done) => ({
        key: a.collaboration_id,
        testid: IDS.columnRow(a.collaboration_id),
        to: `/admin/applications/${a.collaboration_id}`,
        name: a.name || "Unnamed",
        sub,
        done,
    });
    const on = applicants?.approved || [];
    return [
        {
            key: "new",
            title: "New",
            empty: "Nobody waiting.",
            people: [
                ...(applicants?.applied || []),
                // Checked, and nobody has said yes to them yet.
                ...on.filter((a) => a.state === "verified"),
            ].map((a) =>
                row(
                    a,
                    [
                        a.follower_count != null && compact(a.follower_count),
                        a.quoted_rate != null && `asks ₹${formatRupees(a.quoted_rate)}`,
                    ]
                        .filter(Boolean)
                        .join(", ") || "Applied",
                ),
            ),
        },
        {
            key: "agreed",
            title: "Fee agreed",
            empty: "Nobody yet.",
            people: on.filter((a) => AGREED.includes(a.state)).map((a) => row(a, NEXT[a.state])),
        },
        {
            key: "booked",
            title: "Booked",
            empty: "Nobody yet.",
            people: on
                .filter((a) => a.state !== "verified" && !AGREED.includes(a.state))
                .map((a) =>
                    row(
                        a,
                        a.state === "slot_booked" && a.scheduled_at
                            ? `${shortDate(a.scheduled_at, DAY)}, ${formatTime(a.scheduled_at)}`
                            : labelFor(a.state),
                        true,
                    ),
                ),
        },
    ];
}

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
            notifySuccess("Duplicated as a draft — set its dates.");
            navigate(`/admin/campaigns/${data.id}?action=edit`);
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be duplicated." });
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

    const groups = useMemo(() => {
        if (!applicants) return null;
        return GROUPS.map((g) => ({ ...g, rows: applicants[g.key] || [] }));
    }, [applicants]);

    const money = campaign ? formatCompensation(campaign) : null;
    const isTable = campaign?.campaign_type === "personal_table";
    const day = campaign && (campaign.event_date || campaign.start_date);
    const everyone = groups?.reduce((n, g) => (g.key === "invited" ? n : n + g.rows.length), 0);
    const columns = useMemo(() => peopleColumns(applicants), [applicants]);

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
            hero={{ src: campaign?.cover_image_url, over: detail?.brand?.business_name }}
            tiles={
                campaign && (
                    <>
                        <div className="col-span-2 grid">
                            <Stat
                                testid={DIDS.stat("filled")}
                                label="Creators"
                                value={`${detail.totals.filled_slots} of ${detail.totals.creators_needed}`}
                                sub={
                                    detail.totals.spots_left > 0
                                        ? `${detail.totals.spots_left} ${detail.totals.spots_left === 1 ? "seat" : "seats"} open`
                                        : "Full"
                                }
                            />
                        </div>
                        <Stat
                            label="Shoot"
                            value={day ? shortDate(day, DAY) : "Not set"}
                            sub={
                                isTable && campaign.end_date
                                    ? `to ${shortDate(campaign.end_date, DAY)}`
                                    : campaign.event_date
                                      ? formatTime(campaign.event_date)
                                      : null
                            }
                        />
                        <Stat
                            testid={IDS.compensation}
                            label="Each"
                            value={isBarter(campaign) ? "Barter" : `₹${money.amount ?? "—"}`}
                            sub={
                                isBarter(campaign)
                                    ? "no fee"
                                    : compensationLabel(campaign).toLowerCase()
                            }
                        />
                    </>
                )
            }
            subtitle={
                campaign && (
                    <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-muted-foreground">
                        <Pill meta={CAMPAIGN_STATUS_META} value={status} testid={IDS.status} />
                        {campaign.area && <span>{campaign.area}</span>}
                        {campaign.reference && <span>{campaign.reference}</span>}
                    </span>
                )
            }
            aside={
                campaign && (
                    <>
                        {campaign.staff_can_publish && (
                            <Button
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
                                    Send back
                                </Button>
                            </>
                        )}
                        {canResume && (
                            <Button
                                data-testid={DIDS.action("resume")}
                                disabled={busy === "resume"}
                                onClick={() =>
                                    act(
                                        "resume",
                                        () => api.post(`/admin/campaigns/${id}/resume`, {}),
                                        "Back on the feed",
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
                                data-testid={DIDS.action("report")}
                                disabled={busy === "report" || postsIn === 0}
                                title={postsIn === 0 ? "No creator has sent a post yet" : undefined}
                                onClick={downloadReport}
                            >
                                <Download className="h-4 w-4" />
                                Download report
                            </Button>
                        )}
                        {canInvite && (
                            <Button
                                variant="outline"
                                data-testid={DIDS.action("invite")}
                                onClick={() => setDialog({ kind: "invite" })}
                            >
                                <Send className="h-4 w-4" />
                                Invite
                            </Button>
                        )}
                        <MoreMenu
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
                    </>
                )
            }
        >
            {detail && (
                <>
                    <CampaignStatusBar campaign={campaign} />

                    <div className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-4">
                        {columns.map((c) => (
                            <PeopleColumn key={c.key} testid={IDS.column(c.key)} {...c} />
                        ))}
                        <section className="app-card flex min-w-0 flex-col">
                            <h2 className="text-body-lg font-semibold">What we asked for</h2>
                            <DeliverableList campaign={campaign} className="mt-4" />
                            <p className="mt-4 line-clamp-6 whitespace-pre-wrap text-body text-muted-foreground">
                                {campaign.brief}
                            </p>
                            <div className="mt-auto flex flex-wrap gap-2 pt-5">
                                <Button
                                    variant="outline"
                                    className="flex-1"
                                    data-testid={DIDS.action("edit")}
                                    onClick={() => setDialog({ kind: "edit" })}
                                >
                                    Edit
                                </Button>
                                <ShareLink campaign={campaign} className="flex-1" />
                            </div>
                        </section>
                    </div>

                    <DetailTabs
                        label="More about this campaign"
                        tabs={[
                            {
                                key: "people",
                                label: "Everyone",
                                count: everyone,
                                node: (
                                    <>
                                        <Section
                                            id="applicants"
                                            title="Applicants"
                                            // Invited rows are in the section but not in the
                                            // count: nobody has applied, and "Applicants 2" over
                                            // two people who have not answered says otherwise.
                                            count={
                                                groups
                                                    ? groups.reduce(
                                                          (n, g) =>
                                                              g.key === "invited"
                                                                  ? n
                                                                  : n + g.rows.length,
                                                          0,
                                                      )
                                                    : undefined
                                            }
                                        >
                                            {!groups ? null : groups.every(
                                                  (g) => g.rows.length === 0,
                                              ) ? (
                                                <p
                                                    data-testid={IDS.applicantsEmpty}
                                                    className="rounded-md border border-border bg-card px-6 py-8 text-meta text-muted-foreground"
                                                >
                                                    Nobody has applied yet. Invite creators, or wait
                                                    — a brief usually takes a day or two to gather
                                                    applications.
                                                </p>
                                            ) : (
                                                <div className="space-y-8">
                                                    {groups
                                                        .filter((g) => g.rows.length > 0)
                                                        .map((g) => (
                                                            <div
                                                                key={g.key}
                                                                data-testid={IDS.applicantGroup(
                                                                    g.key,
                                                                )}
                                                            >
                                                                <p className="text-label text-muted-foreground">
                                                                    {g.label}
                                                                    <span className="ml-2 text-primary-ink">
                                                                        {g.rows.length}
                                                                    </span>
                                                                </p>
                                                                <ul className="mt-3 divide-y divide-divider rounded-md border border-border bg-card">
                                                                    {g.rows.map((a) => (
                                                                        <li
                                                                            key={
                                                                                a.collaboration_id ||
                                                                                `invite-${a.invitation_id}`
                                                                            }
                                                                            data-testid={IDS.applicant(
                                                                                a.collaboration_id ||
                                                                                    a.invitation_id,
                                                                            )}
                                                                            className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:gap-6"
                                                                        >
                                                                            {/* Flat on this endpoint — there is no
                                                            nested `creator` block here, unlike the
                                                            brand's board. */}
                                                                            <CreatorLink
                                                                                id={a.creator_id}
                                                                                name={a.name}
                                                                                className="min-w-0 flex-1 text-meta"
                                                                            />
                                                                            {a.creator_reference && (
                                                                                <span className="flex-none text-meta tabular-nums text-muted-foreground">
                                                                                    {
                                                                                        a.creator_reference
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                            {/* An invitation has no collaboration, so
                                                            it has no quote, no agreed fee and
                                                            nothing to open. It says when it was
                                                            sent instead — the only question about
                                                            an unanswered invitation is how long it
                                                            has been unanswered. */}
                                                                            {a.collaboration_id ? (
                                                                                <>
                                                                                    <span className="flex-none text-meta text-muted-foreground">
                                                                                        quoted ₹
                                                                                        {formatRupees(
                                                                                            a.quoted_rate,
                                                                                        )}
                                                                                        {a.agreed_amount !=
                                                                                        null
                                                                                            ? ` · agreed ₹${formatRupees(a.agreed_amount)}`
                                                                                            : ""}
                                                                                    </span>
                                                                                    <StatePill
                                                                                        state={
                                                                                            a.state
                                                                                        }
                                                                                    />
                                                                                    <Link
                                                                                        to={`/admin/applications/${a.collaboration_id}`}
                                                                                        className="flex-none text-label text-muted-foreground transition-colors duration-150 hover:text-primary-ink"
                                                                                    >
                                                                                        Open
                                                                                    </Link>
                                                                                </>
                                                                            ) : (
                                                                                <>
                                                                                    <span className="flex-none text-meta text-muted-foreground">
                                                                                        invited{" "}
                                                                                        {formatDate(
                                                                                            a.created_at,
                                                                                        )}
                                                                                        {a.delivered_on_whatsapp
                                                                                            ? ""
                                                                                            : " · WhatsApp didn't go"}
                                                                                    </span>
                                                                                    <StatePill state="invited" />
                                                                                </>
                                                                            )}
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        ))}
                                                </div>
                                            )}
                                        </Section>
                                        {/* **People we would ask again, on the screen of the
                        people who now do the asking.** This panel was on the
                        brand's applicant board, where its only action —
                        inviting everybody on a list at once — is no longer
                        something a brand may do. Moved rather than deleted:
                        the lists are operational knowledge ("creators who are
                        good at launch nights") and inviting from one is a real
                        job, it is simply ours. */}
                                        <Section id="lists" title="Invite from a list">
                                            <CreatorLists
                                                campaignId={id}
                                                onInvited={loadApplicants}
                                            />
                                        </Section>
                                    </>
                                ),
                            },
                            {
                                key: "questions",
                                label: "Questions",
                                node: (
                                    <QuestionThreadsPanel
                                        campaignId={id}
                                        empty="No creator has asked anything yet."
                                    />
                                ),
                            },
                            {
                                key: "times",
                                label: "Times",
                                count: detail.slots.length,
                                node: (
                                    <Section id="slots" title="Slots" count={detail.slots.length}>
                                        {detail.slots.length === 0 ? (
                                            <p
                                                data-testid={IDS.slotsEmpty}
                                                className="rounded-md border border-border bg-card px-6 py-8 text-meta text-muted-foreground"
                                            >
                                                No slots yet. The campaign manager sets these once
                                                the brief is approved — until then nobody can book a
                                                time.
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
                                                                    Nobody yet
                                                                </span>
                                                            ) : (
                                                                s.bookings.map((b) => (
                                                                    <Link
                                                                        key={b.collaboration_id}
                                                                        to={`/admin/collaborations/${b.collaboration_id}`}
                                                                        data-testid={IDS.slotBooking(
                                                                            b.collaboration_id,
                                                                        )}
                                                                        className="rounded-full border border-border px-2.5 py-1 text-meta transition-colors duration-150 hover:border-primary hover:text-primary-ink"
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
                                label: "Full brief",
                                node: (
                                    <div className="grid gap-5 lg:grid-cols-3">
                                        <div className="lg:col-span-2">
                                            <Section id="brief" title="The brief">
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
                                                                    Invite-only — reachable through
                                                                    invites, never through browse or
                                                                    the share page.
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
                                                            Sent back: {campaign.review_reason}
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
                                                        hint="Shown on the brief and on shared links. Optional — a brief with none gets a generated cover."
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
                                                            No brand account. The WeAre team runs
                                                            this campaign.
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
                                                        {campaign.manager_name || "Nobody assigned"}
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
                                label: "Money",
                                node: (
                                    <>
                                        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                                            <Stat
                                                testid={DIDS.stat("slots")}
                                                label="Slot capacity"
                                                value={`${detail.totals.slot_booked}/${detail.totals.slot_capacity}`}
                                            />
                                            <Stat
                                                testid={DIDS.stat("paid")}
                                                label="Paid out"
                                                value={`₹${formatRupees(detail.totals.paid_out)}`}
                                            />
                                            <Stat
                                                testid={DIDS.stat("committed")}
                                                label="Still owed"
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
                                                    No payments yet. One is raised when a
                                                    collaboration reaches payment.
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
                                label: "History",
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
                                            emptyMessage="Nothing has happened on this campaign yet."
                                        />
                                    </Section>
                                ),
                            },
                        ]}
                    />
                </>
            )}

            {/* ---- dialogs ---- */}
            <ConfirmDialog
                open={dialog.kind === "reject"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Send back"
                title={campaign?.title}
                description="The brand is told what you write here, and it's what they'll fix before resubmitting."
                confirmLabel="Send back"
                submitting={busy === "reject"}
                onSubmit={(body) =>
                    act(
                        "reject",
                        () => api.post(`/admin/campaigns/${id}/reject`, body),
                        "Sent back to the brand",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "pause"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Pause"
                title={campaign?.title}
                description="Stops new applications. Work already under way carries on, and resuming puts it back where it was."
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
                description="Ends the campaign. Applications stop and it leaves the feed for good — this cannot be undone."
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
                        Who runs this campaign
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-body leading-relaxed text-muted-foreground">
                        They get the roster, the daysheet and the check-in screen, and the brand is
                        told who to contact.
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
                            There are no WeAre managers yet. An admin creates them on the Team
                            screen — until then a campaign stays with the brand&apos;s own person.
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
                            — until then a campaign stays with the brand&apos;s own person.
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                className="rounded-full border-border bg-transparent hover:bg-tint/5"
                            >
                                Back
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={submitting || !picked || picked === currentId}
                            data-testid={DIDS.action("reassign-submit")}
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                        >
                            {submitting ? "Reassigning…" : "Reassign"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
