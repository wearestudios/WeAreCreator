// The brand's home: who is waiting for a yes, the next shoot, and what the
// last one did.
//
// Two cards and three tiles. The campaigns with everything you can do to them,
// the creators and the results each have a screen of their own a tap away, so
// nothing here is a drawer. Every card is decided by the server (`data.home`)
// and drops out when there is nothing to say, rather than drawing a nought.
import React from "react";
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
    Tile,
} from "@/components/app/AppPage";
import { StandingNotice, StandingPill } from "@/components/brand/BrandStanding";
import useBrandDashboard from "@/components/brand/useBrandDashboard";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import Settle from "@/components/motion/Settle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BRAND_HOME as IDS } from "@/constants/testIds";
import { categoryLabel } from "@/lib/categories";
import { formatInr } from "@/lib/compensation";
import { formatDate, formatTime, isToday } from "@/lib/time";
import { cn } from "@/lib/utils";

const COUNT = new Intl.NumberFormat("en-IN");
const people = (n) => (n === 1 ? "creator" : "creators");

const shootDay = (iso) =>
    isToday(iso) ? "Today" : formatDate(iso, { weekday: "long", day: "numeric", month: "short", year: undefined });

// ---------------------------------------------------------------------------
// The one thing
// ---------------------------------------------------------------------------

/**
 * What this brand is here for today. Somebody waiting for a yes comes first;
 * then the campaign we are filling for them; then the brief they have not
 * written or not sent.
 */
export const leadFor = (data) => {
    const waiting = data.home?.shortlist;
    if (waiting) {
        return {
            title: "Your shortlist is ready",
            figure: waiting.count,
            line:
                waiting.campaigns > 1
                    ? `${people(waiting.count)} for ${waiting.title}. ${waiting.campaigns - 1} more ${
                          waiting.campaigns === 2 ? "campaign is" : "campaigns are"
                      } waiting too.`
                    : `${people(waiting.count)} for ${waiting.title}`,
            action: "Choose",
            to: `/brand/campaigns/${waiting.campaign_id}/applicants`,
        };
    }
    const campaigns = data.campaigns || [];
    const live = campaigns.find((c) => ["open", "upcoming", "in_progress"].includes(c.status));
    if (live) {
        const seats = Number(live.creators_needed) || 1;
        const taken = live.filled_slots ?? 0;
        return {
            title: taken >= seats ? "Your creators are booked in" : "We're finding your creators",
            figure: `${taken} of ${seats}`,
            line: `confirmed for ${live.title}`,
            action: "See who's in",
            to: `/brand/campaigns/${live.id}/applicants`,
        };
    }
    if (campaigns.some((c) => c.status === "pending_review")) {
        return {
            title: "We're reading your brief",
            line: "We'll tell you as soon as it's live. That usually takes a working day.",
            action: "Your campaigns",
            to: "/brand/campaigns",
        };
    }
    const draft = campaigns.find((c) => c.status === "draft");
    if (draft) {
        return {
            title: "Your brief isn't sent yet",
            line: draft.title,
            action: "Finish it",
            to: `/campaigns/${draft.id}/edit`,
        };
    }
    return {
        title: campaigns.length ? "What's next?" : "Post your first brief",
        line: "Tell us what you want made. We shortlist the creators and run the day.",
        action: "Post a brief",
        to: "/campaigns/new",
        first: true,
    };
};

const Lead = ({ lead, wide }) => (
    <section
        data-testid={IDS.lead}
        className={cn(
            "flex h-full flex-col justify-between gap-8 rounded-[1.75rem] bg-card p-6 shadow-card md:p-8",
            wide ? "min-h-[17rem]" : "min-h-[19rem] lg:min-h-[27rem]",
        )}
    >
        <h2 className="text-h2">{lead.title}</h2>
        <div>
            {lead.figure != null && (
                <p
                    data-testid={IDS.leadFigure}
                    className={cn(
                        "app-figure leading-none",
                        typeof lead.figure === "number"
                            ? "text-[6.5rem] md:text-[8.5rem]"
                            : "text-[3.5rem] md:text-[4.5rem]",
                    )}
                >
                    {lead.figure}
                </p>
            )}
            <p className="mt-3 max-w-md text-body-lg text-muted-foreground">{lead.line}</p>
            <Button
                asChild
                className={cn(
                    lead.first ? PRIMARY_BUTTON : SECOND_BUTTON,
                    "mt-6 w-full sm:w-auto sm:min-w-[11rem]",
                )}
            >
                <Link to={lead.to} data-testid={IDS.leadAction}>
                    {lead.action}
                </Link>
            </Button>
        </div>
    </section>
);

const NextShoot = ({ shoot }) => {
    const full = shoot.booked >= shoot.creators_needed;
    return (
        <Link
            to={`/brand/campaigns/${shoot.campaign_id}/applicants`}
            data-testid={IDS.nextShoot}
            className={cn("block h-full rounded-[1.75rem]", FOCUS)}
        >
            <BriefPhoto
                campaign={{
                    id: shoot.campaign_id,
                    title: shoot.title,
                    category: shoot.category,
                    cover_image_url: shoot.cover_image_url,
                }}
                ratio=""
                priority
                className="h-full min-h-[22rem] md:p-6 lg:min-h-[27rem]"
                when={`${full ? shoot.booked : shoot.filled_slots} of ${shoot.creators_needed} ${
                    full ? "booked" : "confirmed"
                }`}
            >
                <p className="text-body-lg">
                    {shootDay(shoot.starts_at)}, {formatTime(shoot.starts_at)}
                </p>
                <p className="mt-1 text-h1 font-bold leading-tight">{shoot.title}</p>
            </BriefPhoto>
        </Link>
    );
};

const HomeSkeleton = () => (
    <div data-testid="brand-dashboard-skeleton" aria-hidden="true">
        <Skeleton className="h-11 w-2/3 max-w-md" />
        <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <Skeleton className="min-h-[19rem] rounded-[1.75rem] lg:min-h-[27rem]" />
            <Skeleton className="min-h-[22rem] rounded-[1.75rem] lg:min-h-[27rem]" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="min-h-[8.5rem] rounded-xl" />
            ))}
        </div>
    </div>
);

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export default function BrandDashboardView({ user, justOnboarded = false }) {
    const { data, error } = useBrandDashboard();

    const profileMissing = data && !data.profile?.business_name;
    const home = data?.home || {};
    const shoot = home.next_shoot;
    const results = home.last_results;
    const invoice = home.next_invoice;
    const live = data?.totals?.live_campaigns ?? 0;
    const toReview = data?.totals?.content_to_review ?? 0;
    const about = [categoryLabel(data?.profile?.category), data?.profile?.city].filter(Boolean);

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
                        {about.length > 0 && (
                            <p className="w-full text-body text-muted-foreground">{about.join(", ")}</p>
                        )}
                    </header>

                    <div className="mt-5 space-y-4">
                        {/* Said once, on the way in from the form. A brand that
                            lands on an empty screen has no idea whether
                            anything is happening. */}
                        {justOnboarded && (
                            <section
                                data-testid="brand-what-happens-next"
                                className="rounded-[1.75rem] bg-card p-6 shadow-card md:p-8"
                            >
                                <h2 className="text-h3">What happens next</h2>
                                <ol className="mt-4 grid gap-4 text-body leading-relaxed md:grid-cols-3 md:gap-8">
                                    <li>
                                        <strong className="font-semibold">We check your business.</strong>{" "}
                                        That usually takes a working day, and we'll message you
                                        either way.
                                    </li>
                                    <li>
                                        <strong className="font-semibold">You write a brief.</strong>{" "}
                                        Start now if you like. It goes in front of creators once
                                        you're verified.
                                    </li>
                                    <li>
                                        <strong className="font-semibold">Creators pitch.</strong>{" "}
                                        Expect the first applications within a day or two of going
                                        live, and most of them inside the first week.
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
                                title="Finish your brand details"
                                line="Creators want to know who they're working with."
                            />
                        )}

                        <SafeSection name="BrandLead" label="your next step">
                            <div
                                className={cn(
                                    "grid gap-4",
                                    shoot && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]",
                                )}
                            >
                                <Settle index={0} className="min-w-0">
                                    <Lead lead={leadFor(data)} wide={!shoot} />
                                </Settle>
                                {shoot && (
                                    <Settle index={1} className="min-w-0">
                                        <NextShoot shoot={shoot} />
                                    </Settle>
                                )}
                            </div>
                        </SafeSection>

                        {toReview > 0 && (
                            <RowLink
                                to="/brand/shortlist"
                                testid={IDS.toReview}
                                Icon={MessageSquare}
                                urgent
                                title="Content waiting for you"
                                line="Approve it, or ask for a change."
                                count={toReview}
                            />
                        )}

                        <Settle index={2}>
                            <section
                                data-testid="brand-stats-panel"
                                className="grid gap-4 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none"
                            >
                                {results && (
                                    <Tile
                                        to={`/brand/campaigns/${results.campaign_id}/results`}
                                        testid={IDS.views}
                                        label={
                                            results.views == null && results.reach != null
                                                ? "People reached last time"
                                                : "Views on your last campaign"
                                        }
                                        value={
                                            results.views ?? results.reach
                                                ? COUNT.format(results.views ?? results.reach)
                                                : "Not in yet"
                                        }
                                        note={`${results.posts} ${results.posts === 1 ? "post" : "posts"} live, ${results.title}`}
                                    />
                                )}
                                <Tile
                                    to="/brand/campaigns"
                                    testid={IDS.live}
                                    label="Live"
                                    value={`${live} ${live === 1 ? "campaign" : "campaigns"}`}
                                />
                                {invoice && (
                                    <div
                                        data-testid={IDS.invoice}
                                        className="flex min-h-[8.5rem] flex-col justify-between rounded-xl bg-card p-5 shadow-card"
                                    >
                                        <span className="text-body font-medium text-muted-foreground">
                                            {invoice.count > 1 ? `${invoice.count} invoices` : "Next invoice"}
                                        </span>
                                        <span>
                                            <span className="app-figure block text-h1 leading-none md:text-[2.25rem]">
                                                {formatInr(invoice.amount)}
                                            </span>
                                            <span
                                                className={cn(
                                                    "mt-2 block text-meta",
                                                    invoice.overdue
                                                        ? "font-medium text-state-rejected"
                                                        : "text-muted-foreground",
                                                )}
                                            >
                                                {invoice.overdue ? "Was due" : "Due"}{" "}
                                                {formatDate(invoice.due_at, {
                                                    day: "numeric",
                                                    month: "short",
                                                    year: undefined,
                                                })}
                                            </span>
                                        </span>
                                    </div>
                                )}
                            </section>
                        </Settle>
                    </div>
                </>
            )}
        </AppPage>
    );
}
