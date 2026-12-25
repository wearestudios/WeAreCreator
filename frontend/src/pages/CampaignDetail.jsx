// One brief, read before pitching for it.
//
// The photograph, what it pays and when, then what to make. The button stays on
// the screen; everything somebody should know before pressing it is on the page
// above it.
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, Info, Lock, RotateCcw } from "lucide-react";

import BrandName from "@/components/BrandName";
import { DeliverableList } from "@/components/Deliverables";
import ShareButton from "@/components/ShareButton";
import BriefChecklist from "@/components/campaign/BriefChecklist";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import { BriefTerms } from "@/components/campaign/CampaignTerms";
import PayoutNote from "@/components/campaign/PayoutNote";
import PitchDialog from "@/components/campaign/PitchDialog";
import ShootWindowNote from "@/components/campaign/ShootWindowNote";
import CreatorPage, { BackLink, PRIMARY_BUTTON } from "@/components/creator/CreatorPage";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import CampaignQuestions from "@/components/questions/CampaignQuestions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PAYOUT as PAYOUT_IDS, REVISIONS, VISIBILITY } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError } from "@/lib/api";
import { compensationType, feeFigure, formatInr, isBarter, isTravelOnly } from "@/lib/compensation";
import { deliverablesText } from "@/lib/deliverables";
import { revisionsIncludedText } from "@/lib/revisions";
import { shareCode } from "@/lib/shareLink";
import { formatDate, formatTime } from "@/lib/time";
import { isPrivate } from "@/lib/visibility";

const STATE_LABEL = {
    applied: "In review with WeAre",
    verified: "In review with the brand",
    accepted: "Accepted",
    commercial_agreed: "Fee agreed",
    slot_booked: "Time booked",
    attended: "Attended",
    draft_submitted: "Draft in review",
    draft_approved: "Draft approved",
    content_submitted: "In review",
    content_approved: "Approved",
    in_payment: "Payment in progress",
    closed: "Paid",
    declined: "Not selected",
    cancelled: "Cancelled",
    // Not a collaboration state — a pitch taken while we finish checking them.
    // See `held_applications` on the server.
    held: "Waiting for your verification",
};

const DAY = { day: "numeric", month: "short", year: undefined };

/** What it pays: the figure, and the one line somebody needs beside it. */
const payOf = (campaign) => {
    if (isBarter(campaign)) {
        return {
            label: "Compensation",
            figure: "Barter",
            line: "No fee. What is offered is described below.",
        };
    }
    const amount = feeFigure(campaign.budget_per_creator);
    if (isTravelOnly(campaign)) {
        return {
            label: "Travel allowance",
            figure: amount == null ? "To be agreed" : formatInr(amount),
            line: "Covers your travel. This campaign pays no fee.",
        };
    }
    // No figure was ever named. A ₹0 here is the one reading that is
    // certainly false.
    if (amount == null) {
        return { label: "Fee", figure: "To be agreed", line: "You propose a fee, and it is agreed before the shoot." };
    }
    return compensationType(campaign) === "negotiated"
        ? { label: "Guide fee", figure: formatInr(amount), line: "You propose your fee when you apply." }
        : { label: "Fee", figure: formatInr(amount), line: "You receive 100% of it." };
};

/** An event has one day; everything else has a window. */
const whenOf = (campaign) => {
    if (campaign.event_date) {
        return {
            figure: formatDate(campaign.event_date, DAY),
            line: `From ${formatTime(campaign.event_date)}`,
        };
    }
    if (campaign.end_date) {
        return {
            figure: `Until ${formatDate(campaign.end_date, DAY)}`,
            line: campaign.start_date ? `From ${formatDate(campaign.start_date, DAY)}` : "",
        };
    }
    return { figure: "To be agreed", line: "" };
};

const Fact = ({ label, figure, line, testid }) => (
    <div className="flex min-h-[9rem] flex-col justify-between rounded-xl bg-card p-5 shadow-card">
        <p className="text-body font-medium text-muted-foreground">{label}</p>
        <div>
            <p data-testid={testid} className="app-figure text-h2 leading-tight">
                {figure}
            </p>
            {line && <p className="mt-1 text-meta text-muted-foreground">{line}</p>}
        </div>
    </div>
);

const Card = ({ children, className = "" }) => (
    <section className={`rounded-xl bg-card p-5 shadow-card md:p-6 ${className}`}>
        {children}
    </section>
);

function AppliedCard({ application, outstanding }) {
    if (!application) return null;
    // A held pitch is in, and the one thing somebody wants to know is whether
    // they have to come back and do it again. `outstanding.message` is the
    // server's answer, the same sentence the held panel gives.
    const held = application.held || application.state === "held";
    return (
        <div data-testid="applied-status-card" className="rounded-xl bg-card p-5 shadow-card">
            <p className="flex items-center gap-2.5 text-h3">
                <Check aria-hidden="true" className="h-5 w-5 flex-none" />
                {held ? "Application on hold" : "Application sent"}
            </p>
            <p className="mt-2 text-body leading-relaxed">
                {held
                    ? outstanding?.message ||
                      "It goes to the brand as soon as your profile is verified."
                    : application.state === "applied"
                      ? "Our team reviews it before it goes to the brand."
                      : "The brand is reviewing it."}
            </p>
            {held && outstanding?.waiting_on === "you" && (
                <Link
                    to="/onboarding/creator"
                    data-testid="applied-held-finish-link"
                    className="mt-3 inline-block text-body font-semibold underline underline-offset-4"
                >
                    Complete your profile
                </Link>
            )}
            <dl className="mt-4 space-y-3 border-t border-border pt-4 text-body">
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd data-testid="applied-state" className="text-right font-semibold">
                        {STATE_LABEL[application.state] || application.state}
                    </dd>
                </div>
                {application.quoted_rate != null && (
                    <div className="flex justify-between gap-4">
                        <dt className="text-muted-foreground">Your fee</dt>
                        <dd data-testid="applied-rate" className="app-figure">
                            {formatInr(application.quoted_rate)}
                        </dd>
                    </div>
                )}
                <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Sent</dt>
                    <dd>{formatDate(application.created_at)}</dd>
                </div>
                {application.pitch && (
                    <div>
                        <dt className="text-muted-foreground">Your message</dt>
                        <dd
                            data-testid="applied-pitch"
                            className="mt-1 whitespace-pre-line leading-relaxed"
                        >
                            {application.pitch}
                        </dd>
                    </div>
                )}
            </dl>
        </div>
    );
}

export default function CampaignDetail() {
    const { id } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [campaign, setCampaign] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [dialogOpen, setDialogOpen] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        api.get(`/campaigns/${id}`)
            .then(({ data }) => {
                if (!cancelled) setCampaign(data);
            })
            .catch((err) => {
                if (!cancelled) setError(formatApiError(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id]);

    const refetch = async () => {
        try {
            const { data } = await api.get(`/campaigns/${id}`);
            setCampaign(data);
        } catch {
            /* noop */
        }
    };

    const handleApplied = async (result) => {
        // On duplicate, just refresh state from the server.
        if (result?.duplicate) {
            await refetch();
            return;
        }
        // Optimistically flip; then refetch to pick up server-authoritative fields.
        setCampaign((c) =>
            c
                ? {
                      ...c,
                      has_applied: true,
                      application: {
                          id: result.id,
                          state: result.state || "applied",
                          // Carried through, or the optimistic card claims the
                          // pitch is on the brand's board when it is held.
                          held: result.held || result.state === "held",
                          pitch: result.pitch,
                          quoted_rate: result.quoted_rate,
                          created_at: result.created_at,
                      },
                      outstanding: result.outstanding ?? c.outstanding,
                  }
                : c,
        );
        refetch();
    };

    const isCreator = user?.role === "creator";

    if (loading) {
        return (
            <CreatorPage testid="campaign-detail-loading">
                <LoadingAnnouncement>Loading the campaign…</LoadingAnnouncement>
                {/* The same boxes as the page: photograph, two facts, the card. */}
                <div
                    data-testid="campaign-detail-skeleton"
                    aria-hidden="true"
                    className="space-y-4"
                >
                    <Skeleton className="aspect-[4/5] rounded-[1.75rem] sm:aspect-[16/9] lg:aspect-[5/2]" />
                    <div className="grid grid-cols-2 gap-4">
                        <Skeleton className="h-[9rem] rounded-xl" />
                        <Skeleton className="h-[9rem] rounded-xl" />
                    </div>
                    <Skeleton className="h-[16rem] rounded-xl" />
                </div>
            </CreatorPage>
        );
    }

    if (!campaign) {
        return (
            <CreatorPage narrow>
                <Card className="mt-6">
                    <h1 className="app-title">Campaign not found</h1>
                    <p className="mt-3 text-body text-muted-foreground">
                        {error || "It may have been closed or removed."}
                    </p>
                    <Button
                        onClick={() => navigate("/campaigns")}
                        className={`mt-6 ${PRIMARY_BUTTON}`}
                    >
                        Browse campaigns
                    </Button>
                </Card>
            </CreatorPage>
        );
    }

    const pay = payOf(campaign);
    const when = whenOf(campaign);
    // The server decides eligibility: verification, and whether places remain.
    const blocked = isCreator && !campaign.has_applied && campaign.apply_blocked_reason;
    const canPitch = isCreator && !campaign.has_applied && !blocked;

    return (
        <CreatorPage testid="campaign-detail-page">
            <BriefPhoto
                campaign={campaign}
                priority
                ratio="aspect-[4/5] sm:aspect-[16/9] lg:aspect-[5/2]"
                className="md:p-6"
                top={
                    <>
                        <BackLink to="/campaigns" label="All campaigns" testid="detail-back-link" />
                        {/* No share on a private brief: its public page doesn't
                            exist, so the button would copy a dead link. */}
                        {!isPrivate(campaign) && (
                            <ShareButton
                                code={shareCode(campaign)}
                                title={campaign.title}
                                summary={deliverablesText(campaign)}
                                variant="icon"
                            />
                        )}
                    </>
                }
            >
                <div className="flex flex-wrap items-center gap-2 empty:hidden">
                    {isPrivate(campaign) && (
                        <span
                            data-testid={VISIBILITY.badge(campaign.id)}
                            className="inline-flex items-center gap-1.5 rounded-pill bg-card px-3 py-1.5 text-label text-foreground"
                        >
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Invite-only
                        </span>
                    )}
                    {campaign.status !== "open" && (
                        <span
                            data-testid={`detail-status-${campaign.status}`}
                            className="rounded-pill bg-card px-3 py-1.5 text-label text-foreground"
                        >
                            {campaign.status === "upcoming" ? "Opens soon" : "Closed for applications"}
                        </span>
                    )}
                </div>
                <BrandName
                    brand={campaign}
                    avatar={false}
                    className="mt-3 text-body-lg font-medium !text-brand-white"
                />
                <h1
                    data-testid="detail-title"
                    className="app-title mt-2 max-w-3xl !text-brand-white"
                >
                    {campaign.title}
                </h1>
                {campaign.brand_tagline && (
                    <p
                        data-testid="detail-brand-tagline"
                        className="mt-2 max-w-2xl text-body text-brand-white"
                    >
                        {campaign.brand_tagline}
                    </p>
                )}
            </BriefPhoto>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
                <div className="min-w-0 space-y-4 lg:col-span-7">
                    <Card>
                        <h2 className="text-h3">Deliverables</h2>
                        {/* Counted pieces rather than a paragraph. A brief
                            posted before the counted field existed still
                            renders its sentence: see DeliverableList. */}
                        <DeliverableList
                            campaign={campaign}
                            testid="detail-deliverables"
                            className="mt-3"
                        />
                        <p
                            data-testid="detail-brief"
                            className="mt-4 whitespace-pre-line text-body-lg leading-relaxed"
                        >
                            {campaign.brief}
                        </p>
                        {campaign.area && (
                            <p className="mt-4 text-body text-muted-foreground">
                                In {campaign.area}
                                {campaign.creators_needed > 1
                                    ? `, with ${campaign.creators_needed} creators in all.`
                                    : ", one creator."}
                            </p>
                        )}
                    </Card>

                    {/* **Above the terms, and before the button.** The checkable
                        half of the brief: the do's, the don'ts, the tags that
                        have to appear. Renders nothing when none was stated. */}
                    <BriefChecklist details={campaign.brief_details} />

                    {/* When the money arrives, on the brief rather than found
                        out afterwards. */}
                    <PayoutNote campaign={campaign} />

                    {/* What the post has to say, and what the brand may do with
                        it afterwards: two of the things that decide whether
                        this work is worth doing. */}
                    <Card>
                        <h2 className="text-h3">Terms</h2>
                        <div className="mt-4">
                            <BriefTerms
                                disclosure={
                                    campaign.disclosure_label
                                        ? {
                                              code: campaign.required_disclosure,
                                              label: campaign.disclosure_label,
                                          }
                                        : null
                                }
                                usage={campaign.usage}
                            />
                        </div>
                        {/* The number is frozen into the terms when they are
                            taken on, so this is the moment to read it. */}
                        <p
                            data-testid={REVISIONS.briefShown}
                            className="mt-4 flex items-start gap-2 border-t border-border pt-4 text-body"
                        >
                            <RotateCcw className="mt-1 h-4 w-4 flex-none" aria-hidden="true" />
                            {revisionsIncludedText(campaign.revisions_included)}
                        </p>
                    </Card>

                    {/* When the venue can take people. Renders nothing when the
                        brief set nothing. */}
                    <ShootWindowNote campaign={campaign} />

                    {/* The page decides by audience: the ask box belongs to the
                        creator reading a brief. The component never asks. */}
                    {user?.role === "creator" && <CampaignQuestions campaignId={campaign.id} />}
                </div>

                <aside className="order-first min-w-0 space-y-4 lg:sticky lg:top-24 lg:order-none lg:col-span-5">
                    <div className="grid grid-cols-2 gap-4">
                        <Fact {...pay} testid="detail-budget" />
                        <Fact {...when} label="Dates" />
                    </div>

                    {!isCreator && (
                        <p className="flex items-start gap-3 rounded-xl bg-card p-5 text-body shadow-card">
                            <Info className="mt-0.5 h-5 w-5 flex-none" aria-hidden="true" />
                            This is the creator's view. Only creators can apply.
                        </p>
                    )}

                    {isCreator && campaign.has_applied && (
                        <AppliedCard
                            application={campaign.application}
                            outstanding={campaign.outstanding}
                        />
                    )}

                    {blocked && (
                        <div
                            data-testid="detail-apply-blocked"
                            className="rounded-xl bg-state-pending-wash p-5 text-body leading-relaxed"
                        >
                            {campaign.apply_blocked_reason}
                            <Link
                                to="/onboarding/creator"
                                data-testid="detail-apply-blocked-link"
                                className="mt-3 block font-semibold underline underline-offset-4"
                            >
                                View your profile
                            </Link>
                        </div>
                    )}

                    {/* Absent unless this brief ships something to the creator
                     *and* they have no address saved. */}
                    {campaign.needs_delivery_address && (
                        <div
                            data-testid={PAYOUT_IDS.addressPrompt}
                            className="rounded-xl bg-state-pending-wash p-5 text-body leading-relaxed"
                        >
                            <p className="font-semibold">
                                Add a delivery address to be shortlisted
                            </p>
                            <p className="mt-1">
                                This campaign sends you a product, so we need a delivery address. Only the WeAre team sees it, never the brand.{" "}
                                <Link
                                    to="/onboarding/creator?step=address"
                                    state={{ back: `/campaigns/${campaign.id}` }}
                                    className="font-semibold underline underline-offset-4"
                                >
                                    Add your address
                                </Link>
                            </p>
                        </div>
                    )}

                    {/* **Said before the button, not after it.** `apply_holds` is
                        decided server-side, so what the button promises and what
                        the route does cannot diverge. */}
                    {canPitch && campaign.apply_holds && (
                        <p
                            data-testid="detail-apply-holds"
                            className="rounded-xl bg-card p-5 text-body leading-relaxed shadow-card"
                        >
                            You can apply now. Your application goes to the brand as soon as you are verified.
                        </p>
                    )}

                    {/* Pinned to the foot of a phone, where the tab bar would
                        be; in place beside the brief from `lg`. */}
                    {canPitch && (
                        <div className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 lg:static">
                            <Button
                                data-testid="detail-apply-btn"
                                onClick={() => setDialogOpen(true)}
                                className={`${PRIMARY_BUTTON} shadow-lg lg:shadow-none`}
                            >
                                Apply
                            </Button>
                        </div>
                    )}
                </aside>
            </div>

            <PitchDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                campaign={campaign}
                onApplied={handleApplied}
            />
        </CreatorPage>
    );
}
