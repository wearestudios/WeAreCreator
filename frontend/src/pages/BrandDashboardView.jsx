// The brand's home: who is waiting for a yes, where the campaigns stand, and
// what the last few did.
//
// The picture is the one thing to do. A creator can be accepted from here,
// through the same two dialogs the campaign's own board uses. Every part is
// decided by the server (`data.home`) and drops out when there is nothing to
// say, rather than drawing a nought.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare, Sparkles } from "lucide-react";

import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import { SafeSection } from "@/components/ErrorBoundary";
import AppPage, {
    ErrorNote,
    FOCUS,
    PRIMARY_BUTTON,
    RowLink,
    SECOND_BUTTON,
} from "@/components/app/AppPage";
import Face from "@/components/app/Face";
import Poster from "@/components/app/Poster";
import { StandingNotice, StandingPill } from "@/components/brand/BrandStanding";
import { AcceptDialog, DeclineDialog } from "@/components/brand/ChoiceDialogs";
import useBrandDashboard from "@/components/brand/useBrandDashboard";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import Settle from "@/components/motion/Settle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BRAND_HOME as IDS } from "@/constants/testIds";
import { api } from "@/lib/api";
import { budgetApplies } from "@/lib/budget";
import { formatInr, isBarter, isTravelOnly } from "@/lib/compensation";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { formatDate, formatTime, isToday } from "@/lib/time";
import { cn } from "@/lib/utils";

const COUNT = new Intl.NumberFormat("en-IN");
const RUNNING = ["open", "upcoming", "in_progress"];
const CARD = "rounded-xl border border-border bg-card";

const shortDay = (iso) =>
    isToday(iso)
        ? "Today"
        : formatDate(iso, { weekday: undefined, day: "numeric", month: "short", year: undefined });
const seats = (c) => Number(c.creators_needed) || 1;

// ---------------------------------------------------------------------------
// The one thing
// ---------------------------------------------------------------------------

/**
 * What this brand is here for today. Somebody waiting for a yes comes first;
 * then the campaign we are filling for them; then the brief they have not
 * written or not sent. `campaign` is the one whose picture it stands on.
 */
export const leadFor = (data) => {
    const campaigns = data.campaigns || [];
    const waiting = data.home?.shortlist;
    if (waiting) {
        const more = waiting.campaigns - 1;
        return {
            title: `${waiting.count} ${
                waiting.count === 1 ? "creator" : "creators"
            } ready for your approval`,
            line: waiting.title,
            note:
                more > 0
                    ? `${more} more ${more === 1 ? "campaign is" : "campaigns are"} waiting too.`
                    : null,
            action: "Review shortlist",
            to: `/brand/campaigns/${waiting.campaign_id}/applicants`,
            campaign: campaigns.find((c) => c.id === waiting.campaign_id) || null,
            creators: waiting.creators || [],
        };
    }
    const live = campaigns.find((c) => RUNNING.includes(c.status));
    if (live) {
        const taken = live.filled_slots ?? 0;
        return {
            title:
                taken >= seats(live)
                    ? "Your creators are booked"
                    : `${taken} of ${seats(live)} creators confirmed`,
            line: live.title,
            action: "View creators",
            to: `/brand/campaigns/${live.id}/applicants`,
            campaign: live,
        };
    }
    if (campaigns.some((c) => c.status === "pending_review")) {
        return {
            title: "Your campaign is in review",
            line: "We will tell you as soon as it is live, usually within one working day.",
            action: "View campaigns",
            to: "/brand/campaigns",
        };
    }
    const draft = campaigns.find((c) => c.status === "draft");
    if (draft) {
        return {
            title: "You have an unfinished campaign",
            line: draft.title,
            action: "Continue",
            to: `/campaigns/${draft.id}/edit`,
        };
    }
    return {
        title: campaigns.length ? "Create your next campaign" : "Create your first campaign",
        line: "Tell us what you want made. We shortlist the creators and manage the shoot.",
        action: "Create campaign",
        to: "/campaigns/new",
        first: true,
    };
};

const about = (creator) =>
    [
        creator.instagram_handle && `@${String(creator.instagram_handle).replace(/^@/, "")}`,
        typeof creator.follower_count === "number" &&
            `${COUNT.format(creator.follower_count)} followers`,
    ]
        .filter(Boolean)
        .join(", ");

const WaitingRow = ({ row, showFee, busy, onAccept, onDecline }) => (
    <li
        data-testid={IDS.waiting(row.id)}
        className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5"
    >
        <Link
            to={`/brand/applications/${row.id}`}
            className={cn("flex min-w-0 flex-1 basis-48 items-center gap-3 rounded-lg", FOCUS)}
        >
            <Face name={row.creator.name} url={row.creator.profile_image_url} className="h-10 w-10" />
            <span className="min-w-0">
                <span className="block truncate text-body font-semibold">{row.creator.name}</span>
                <span className="block truncate text-meta text-muted-foreground">
                    {about(row.creator)}
                </span>
            </span>
        </Link>
        {showFee && row.quoted_rate != null && (
            <span className="text-body font-semibold tabular-nums">{formatInr(row.quoted_rate)}</span>
        )}
        <span className="flex w-full gap-2 sm:w-auto">
            <Button
                variant="outline"
                disabled={busy}
                onClick={() => onDecline(row)}
                data-testid={IDS.decline(row.id)}
                aria-label={`Decline ${row.creator.name}`}
                className="h-11 flex-1 rounded-control border-line px-4 text-body font-semibold sm:flex-none"
            >
                Decline
            </Button>
            <Button
                disabled={busy}
                onClick={() => onAccept(row)}
                data-testid={IDS.accept(row.id)}
                aria-label={`Accept ${row.creator.name}`}
                className="h-11 flex-1 rounded-control bg-primary px-4 text-body font-semibold text-primary-foreground hover:bg-primary/90 sm:flex-none"
            >
                Accept
            </Button>
        </span>
    </li>
);

const Lead = ({ lead, shoot, reload }) => {
    const [dialog, setDialog] = useState({ kind: null, row: null });
    const [busy, setBusy] = useState(false);
    const close = () => setDialog({ kind: null, row: null });
    const c = lead.campaign;
    const rows = lead.creators || [];

    const answer = async (path, body, message) => {
        setBusy(true);
        try {
            await api.post(`/brand/collaborations/${dialog.row.id}/${path}`, body);
            notifySuccess(message);
            close();
            await reload();
        } catch (err) {
            notifyError(err);
            // Somebody else moved it, so the row on screen is out of date.
            if (err?.response?.status === 409) await reload();
        } finally {
            setBusy(false);
        }
    };

    const words = (
        <>
            <p className="text-body">
                {[lead.line, shoot && `${shortDay(shoot.starts_at)}, ${formatTime(shoot.starts_at)}`]
                    .filter(Boolean)
                    .join(", ")}
            </p>
            <h2 data-testid={IDS.leadFigure} className="mt-1 text-h2 leading-tight">
                {lead.title}
            </h2>
        </>
    );
    const button = (
        <Button
            asChild
            className={cn(
                lead.first || (c && rows.length === 0) ? PRIMARY_BUTTON : SECOND_BUTTON,
                "w-full sm:w-auto sm:min-w-[11rem]",
            )}
        >
            <Link to={lead.to} data-testid={IDS.leadAction}>
                {lead.action}
            </Link>
        </Button>
    );

    return (
        <section data-testid={IDS.lead} className={cn(CARD, "overflow-hidden")}>
            {c ? (
                <BriefPhoto
                    campaign={c}
                    ratio="min-h-[17rem] lg:min-h-[21rem]"
                    plainRatio=""
                    priority
                    className="rounded-none border-0 p-5 md:p-6"
                >
                    {words}
                </BriefPhoto>
            ) : (
                <div className="p-6 md:p-8">
                    <h2 className="text-h2">{lead.title}</h2>
                    <p className="mt-2 max-w-md text-body text-muted-foreground">{lead.line}</p>
                    <div className="mt-6">{button}</div>
                </div>
            )}
            {c && (
                <div className="px-5 pb-5 md:px-6">
                    {rows.length > 0 && (
                        <ul className="divide-y divide-divider">
                            {rows.map((row) => (
                                <WaitingRow
                                    key={row.id}
                                    row={row}
                                    showFee={!isBarter(c)}
                                    busy={busy}
                                    onAccept={(r) => setDialog({ kind: "accept", row: r })}
                                    onDecline={(r) => setDialog({ kind: "decline", row: r })}
                                />
                            ))}
                        </ul>
                    )}
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                        {rows.length > 0 ? (
                            <Link
                                to={lead.to}
                                data-testid={IDS.leadAction}
                                className={cn(
                                    "inline-flex min-h-[2.75rem] items-center rounded-sm text-body font-semibold underline underline-offset-4",
                                    FOCUS,
                                )}
                            >
                                View the full shortlist
                            </Link>
                        ) : (
                            button
                        )}
                        {lead.note && (
                            <p className="text-meta text-muted-foreground">{lead.note}</p>
                        )}
                    </div>
                </div>
            )}
            {c && (
                <>
                    <AcceptDialog
                        open={dialog.kind === "accept"}
                        onOpenChange={(v) => !v && close()}
                        applicant={dialog.row}
                        travelOnly={isTravelOnly(c)}
                        budget={isBarter(c) ? null : c.budget_per_creator}
                        budgetBlock={budgetApplies(c) ? c.budget : null}
                        busy={busy}
                        onConfirm={(body) => answer("accept", body, "Creator accepted")}
                    />
                    <DeclineDialog
                        open={dialog.kind === "decline"}
                        onOpenChange={(v) => !v && close()}
                        applicant={dialog.row}
                        busy={busy}
                        onConfirm={(reason) => answer("decline", { reason }, "Creator declined")}
                    />
                </>
            )}
        </section>
    );
};

// ---------------------------------------------------------------------------
// Beside it
// ---------------------------------------------------------------------------

/** A figure in the strip. It opens the list it counted, or it is only read. */
const Figure = ({ to, testid, label, value, note, late }) => {
    const inside = (
        <>
            <span className="block text-meta text-muted-foreground">{label}</span>
            <span data-testid={testid} className="app-figure mt-1 block text-[1.5rem] leading-tight">
                {value}
            </span>
            {note && (
                <span
                    className={cn("mt-0.5 block text-meta", late && "font-medium text-state-rejected")}
                >
                    {note}
                </span>
            )}
        </>
    );
    const box = "min-w-0 flex-1 basis-32 bg-card px-4 py-3.5";
    return to ? (
        <Link
            to={to}
            className={cn(box, "transition-colors duration-150 hover:bg-wash focus-visible:ring-inset", FOCUS)}
        >
            {inside}
        </Link>
    ) : (
        <div className={box}>{inside}</div>
    );
};

const Figures = ({ data }) => {
    const invoice = data.home?.next_invoice;
    const running = (data.campaigns || []).filter((c) => RUNNING.includes(c.status));
    const places = running.reduce((n, c) => n + seats(c), 0);
    const filled = running.reduce((n, c) => n + Math.min(c.filled_slots ?? 0, seats(c)), 0);
    return (
        <section
            data-testid="brand-stats-panel"
            className="flex flex-wrap gap-px overflow-hidden rounded-xl border border-border bg-divider"
        >
            <Figure
                to="/brand/campaigns"
                testid={IDS.live}
                label="Live campaigns"
                value={data.totals?.live_campaigns ?? 0}
            />
            {places > 0 && (
                <Figure
                    to="/brand/shortlist"
                    testid="brand-home-places"
                    label="Places filled"
                    value={`${filled} of ${places}`}
                />
            )}
            {invoice && (
                <Figure
                    testid={IDS.invoice}
                    label={invoice.count > 1 ? `${invoice.count} invoices` : "Next invoice"}
                    value={formatInr(invoice.amount)}
                    late={invoice.overdue}
                    note={`${invoice.overdue ? "Was due" : "Due"} ${shortDay(invoice.due_at)}`}
                />
            )}
        </section>
    );
};

const Running = ({ campaigns, shoot }) => (
    <ul className="grid gap-3 sm:grid-cols-2">
        {campaigns.map((c, i) => {
            const next = shoot?.campaign_id === c.id;
            return (
                <Settle as="li" key={c.id} index={i} className="grid min-w-0">
                    <Poster
                        to={`/brand/campaigns/${c.id}/applicants`}
                        testid={next ? IDS.nextShoot : IDS.campaign(c.id)}
                        title={c.title}
                        sub={next ? null : c.area}
                        cover={c.cover_image_url}
                        chip={
                            next
                                ? {
                                      tone: "good",
                                      text: `${shortDay(shoot.starts_at)}, ${formatTime(shoot.starts_at)}`,
                                  }
                                : c.awaiting_decision > 0
                                  ? { tone: "waiting", text: `${c.awaiting_decision} to approve` }
                                  : null
                        }
                        bar={[Math.min(c.filled_slots ?? 0, seats(c)), seats(c), "places filled"]}
                    />
                </Settle>
            );
        })}
    </ul>
);

const Results = ({ results }) => (
    <section data-testid={IDS.results} className={cn(CARD, "px-5 py-4")}>
        <div className="flex items-center justify-between gap-4">
            <h2 className="app-name">Latest results</h2>
            <Link
                to="/brand/results"
                className={cn(
                    "inline-flex min-h-[2.75rem] items-center rounded-sm text-meta font-semibold underline underline-offset-4",
                    FOCUS,
                )}
            >
                View results
            </Link>
        </div>
        <ul className="divide-y divide-divider">
            {results.map((r, i) => (
                <li key={r.campaign_id}>
                    <Link
                        to={`/brand/campaigns/${r.campaign_id}/results`}
                        className={cn(
                            "flex items-center justify-between gap-4 rounded-sm py-3 hover:bg-wash",
                            FOCUS,
                        )}
                    >
                        <span className="min-w-0">
                            <span className="block truncate text-body font-semibold">{r.title}</span>
                            <span className="block text-meta text-muted-foreground">
                                {r.posts} {r.posts === 1 ? "post" : "posts"}
                            </span>
                        </span>
                        <span
                            data-testid={i === 0 ? IDS.views : undefined}
                            className="flex-none text-body font-semibold tabular-nums"
                        >
                            {r.views != null
                                ? `${COUNT.format(r.views)} views`
                                : r.reach != null
                                  ? `${COUNT.format(r.reach)} reached`
                                  : "Not available yet"}
                        </span>
                    </Link>
                </li>
            ))}
        </ul>
    </section>
);

const COLUMNS = "grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]";

const HomeSkeleton = () => (
    <div data-testid="brand-dashboard-skeleton" aria-hidden="true">
        <Skeleton className="h-9 w-2/3 max-w-md" />
        <div className={cn(COLUMNS, "mt-5")}>
            <Skeleton className="h-[23rem] rounded-xl lg:h-[27rem]" />
            <div className="space-y-4">
                <Skeleton className="h-[5.5rem] rounded-xl" />
                <Skeleton className="h-[13.5rem] rounded-xl" />
            </div>
        </div>
    </div>
);

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export default function BrandDashboardView({ user, justOnboarded = false }) {
    const { data, error, load } = useBrandDashboard();

    const profileMissing = data && !data.profile?.business_name;
    const home = data?.home || {};
    const shoot = home.next_shoot;
    const toReview = data?.totals?.content_to_review ?? 0;
    const lead = data ? leadFor(data) : null;
    // The next shoot first, then the newest; never the one already leading.
    const others = (data?.campaigns || [])
        .filter((c) => RUNNING.includes(c.status) && c.id !== lead?.campaign?.id)
        .sort((a, b) => (b.id === shoot?.campaign_id) - (a.id === shoot?.campaign_id))
        .slice(0, 2);

    return (
        <AppPage testid="dashboard-page">
            {!data && !error && <HomeSkeleton />}
            {error && !data && <ErrorNote testid="brand-dashboard-error">{error}</ErrorNote>}

            {data && (
                <>
                    <header
                        data-testid="brand-header"
                        className="flex flex-wrap items-center gap-x-4 gap-y-3"
                    >
                        <h1 data-testid="brand-name-heading" className="app-title min-w-0">
                            {data.profile?.business_name || user.name || "Your brand"}
                        </h1>
                        {data.profile && (
                            <StandingPill verification={data.verification} block={data.publish_block} />
                        )}
                    </header>

                    <div className="mt-5 space-y-4">
                        {/* Said once, on the way in from the form. A brand that
                            lands on an empty screen has no idea whether
                            anything is happening. */}
                        {justOnboarded && (
                            <section
                                data-testid="brand-what-happens-next"
                                className={cn(CARD, "p-5 md:p-6")}
                            >
                                <h2 className="text-h3">What happens next</h2>
                                <ol className="mt-4 grid gap-4 text-body leading-relaxed md:grid-cols-3 md:gap-8">
                                    <li>
                                        <strong className="font-semibold">We verify your business.</strong>{" "}
                                        This usually takes one working day. We message you either way.
                                    </li>
                                    <li>
                                        <strong className="font-semibold">You create a campaign.</strong>{" "}
                                        You can start now. Creators see it once you are verified.
                                    </li>
                                    <li>
                                        <strong className="font-semibold">Creators apply.</strong>{" "}
                                        The first applications usually arrive within a day or two, and most within the first week.
                                    </li>
                                </ol>
                            </section>
                        )}

                        <ConfirmEmailNotice />
                        <StandingNotice verification={data.verification} block={data.publish_block} />
                        {profileMissing && (
                            <RowLink
                                to="/onboarding/brand"
                                testid="brand-profile-incomplete"
                                Icon={Sparkles}
                                urgent
                                title="Complete your brand details"
                                line="Creators see these before they apply."
                            />
                        )}

                        {toReview > 0 && (
                            <RowLink
                                to="/brand/shortlist"
                                testid={IDS.toReview}
                                Icon={MessageSquare}
                                urgent
                                title="Content to review"
                                line="Approve it or request changes."
                                count={toReview}
                            />
                        )}

                        <div className={COLUMNS}>
                            <SafeSection name="BrandLead" label="the next step">
                                <Settle index={0} className="min-w-0">
                                    <Lead
                                        lead={lead}
                                        shoot={
                                            shoot && shoot.campaign_id === lead.campaign?.id
                                                ? shoot
                                                : null
                                        }
                                        reload={load}
                                    />
                                </Settle>
                            </SafeSection>
                            <Settle index={1} className="min-w-0 space-y-4">
                                <Figures data={data} />
                                {others.length > 0 && <Running campaigns={others} shoot={shoot} />}
                                {home.results?.length > 0 && <Results results={home.results} />}
                            </Settle>
                        </div>
                    </div>
                </>
            )}
        </AppPage>
    );
}
