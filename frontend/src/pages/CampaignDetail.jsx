import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { notifyInfo, notifySuccess } from "@/lib/feedback";
import {
    ArrowLeft,
    ArrowRight,
    CalendarDays,
    Check,
    Clock,
    IndianRupee,
    Info,
    Loader2,
    Lock,
    MapPin,
    Send,
    ShieldCheck,
    Users,
    RotateCcw,
} from "lucide-react";
import { DeliverableList } from "@/components/Deliverables";
import { deliverablesText } from "@/lib/deliverables";
import { Navbar } from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
    DetailPageSkeleton,
    LoadingAnnouncement,
} from "@/components/data/PageSkeleton";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError } from "@/lib/api";
import { compensationType, feeFigure, formatRupees, isBarter, isTravelOnly } from "@/lib/compensation";
import ExecutionBadge, { ExecutionNote } from "@/components/ExecutionBadge";
import { shareCode } from "@/lib/shareLink";
import ShareButton from "@/components/ShareButton";
import { isPrivate } from "@/lib/visibility";
import ShootWindowNote from "@/components/campaign/ShootWindowNote";
import PayoutNote from "@/components/campaign/PayoutNote";
import { BriefTerms } from "@/components/campaign/CampaignTerms";
import BriefChecklist from "@/components/campaign/BriefChecklist";
import CampaignQuestions from "@/components/questions/CampaignQuestions";
import { PAYOUT as PAYOUT_IDS, REVISIONS, VISIBILITY } from "@/constants/testIds";
import BrandName from "@/components/BrandName";
import CampaignCover from "@/components/CampaignCover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { IST, formatDateTime } from "@/lib/time";

import { revisionsIncludedText } from "@/lib/revisions";
import { categoryLabel } from "@/lib/categories";

const STATE_LABEL = {
    applied: "With the WeAre team",
    verified: "With the brand",
    accepted: "Accepted",
    commercial_agreed: "Fee agreed",
    slot_booked: "Slot booked",
    attended: "Attended",
    draft_submitted: "Draft in review",
    draft_approved: "Draft approved",
    content_submitted: "In review",
    content_approved: "Approved",
    in_payment: "Payment in progress",
    closed: "Paid",
    declined: "Not taken forward",
    cancelled: "Cancelled",
    // Not a collaboration state — a pitch taken while we finish checking them.
    // See `held_applications` on the server.
    held: "Waiting on your verification",
};

const formatDate = (iso, opts) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            ...opts,
            timeZone: IST,
        });
    } catch {
        return iso;
    }
};


function ApplyDialog({ open, onOpenChange, campaign, onApplied }) {
    const [pitch, setPitch] = useState("");
    const [rate, setRate] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    // Re-seed the rate from the campaign budget every time the dialog opens.
    // Not on a barter brief: the stored budget is a leftover from before we
    // converted it, so pre-filling it would quote a fee nobody is paying.
    useEffect(() => {
        if (open && campaign) {
            setPitch("");
            setRate(
                !isBarter(campaign) && campaign.budget_per_creator != null
                    ? String(campaign.budget_per_creator)
                    : "",
            );
            setError("");
        }
    }, [open, campaign]);

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        const trimmedPitch = pitch.trim();
        if (!trimmedPitch) {
            setError("Please write a one or two line pitch.");
            return;
        }
        if (rate === "" || rate === null || rate === undefined) {
            setError("Please enter a valid quoted rate.");
            return;
        }
        // A travel allowance is set by the brief, so there is no rate to ask
        // for; the re-seed above already holds the allowance.
        const numericRate = Number(rate);
        if (!Number.isFinite(numericRate) || numericRate < 0) {
            setError("Please enter a valid quoted rate.");
            return;
        }
        setSubmitting(true);
        try {
            const { data } = await api.post(`/campaigns/${campaign.id}/apply`, {
                pitch: trimmedPitch,
                quoted_rate: numericRate,
            });
            notifySuccess("Application submitted");
            onApplied(data);
            onOpenChange(false);
        } catch (err) {
            const status = err?.response?.status;
            if (status === 409) {
                onApplied({ duplicate: true });
                onOpenChange(false);
                notifyInfo("You've already applied to this campaign");
            } else {
                setError(formatApiError(err));
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid="apply-dialog"
                className="max-w-lg overflow-hidden rounded-md border border-border bg-card p-0 sm:rounded-md grain-surface"
            >
                <div className="border-b border-border bg-background/50 px-6 pt-6 pb-5">
                    <DialogHeader className="text-left">
                        <p className="text-label text-primary">
                            Apply to campaign
                        </p>
                        <DialogTitle className="mt-3 text-h2 leading-tight text-foreground">
                            {campaign?.title}
                        </DialogTitle>
                        <DialogDescription className="mt-2 text-sm text-muted-foreground">
                            {campaign?.brand_name || "Brand"} · {campaign?.area || "—"}
                        </DialogDescription>
                    </DialogHeader>
                </div>

                <form onSubmit={submit} noValidate className="space-y-6 px-6 py-6">
                    <div>
                        <Label
                            htmlFor="apply-pitch"
                            className="text-label text-muted-foreground"
                        >
                            Your pitch — one or two lines
                        </Label>
                        <Textarea
                            id="apply-pitch"
                            data-testid="apply-pitch-input"
                            rows={3}
                            maxLength={1000}
                            value={pitch}
                            onChange={(e) => setPitch(e.target.value)}
                            className="mt-2 min-h-[92px] border-border bg-background/60 focus-visible:ring-primary"
                            placeholder="Why you're the right creator for this brief."
                        />
                        <p className="mt-2 text-xs text-muted-foreground">
                            Tip: mention 1 relevant collab you've done and how you'd approach this one.
                        </p>
                    </div>

                    <div>
                        <Label
                            htmlFor="apply-rate"
                            className="text-label text-muted-foreground"
                        >
                            {isTravelOnly(campaign) ? "Travel allowance" : "Your quoted rate"}
                        </Label>
                        <div className="relative mt-2">
                            <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                id="apply-rate"
                                data-testid="apply-rate-input"
                                readOnly={isTravelOnly(campaign)}
                                type="number"
                                min="0"
                                step="100"
                                inputMode="numeric"
                                value={rate}
                                onChange={(e) => setRate(e.target.value)}
                                className="h-11 border-border bg-background/60 pl-9 focus-visible:ring-primary"
                                placeholder="e.g. 8000"
                            />
                        </div>
                        <p
                            data-testid="apply-fee-note"
                            className="mt-3 flex items-start gap-2 rounded-md border border-primary/25 bg-primary/10 p-3 text-xs leading-relaxed text-primary/90"
                        >
                            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-none" />
                            {isBarter(campaign)
                                ? "This brief is barter — there's no fee attached to it. Quote what you'd want if that changes, or leave it blank."
                                : isTravelOnly(campaign)
                                  ? "This brief pays a travel allowance and no fee. It is the same for every creator."
                                  : "You receive 100% of this amount. The platform fee is charged to the brand on top."}
                        </p>
                        {!isBarter(campaign) &&
                            !isTravelOnly(campaign) &&
                            (feeFigure(campaign?.budget_per_creator) != null ? (
                                <p className="mt-2 text-xs text-muted-foreground">
                                    Budget on this brief:{" "}
                                    <span className="text-foreground">
                                        ₹{formatRupees(campaign.budget_per_creator)}
                                    </span>
                                    . Feel free to quote lower or higher — brands consider both.
                                </p>
                            ) : (
                                <p className="mt-2 text-xs text-muted-foreground">
                                    This brief carries no guide price. Quote what the work is
                                    worth to you — the brand agrees the fee with you before
                                    anyone shoots.
                                </p>
                            ))}
                    </div>

                    {error && (
                        <p
                            data-testid="apply-error"
                            className="text-sm text-destructive"
                        >
                            {error}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                data-testid="apply-cancel-btn"
                                className="rounded-full border-input bg-transparent hover:bg-muted"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            data-testid="apply-submit-btn"
                            disabled={submitting}
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Submitting…
                                </>
                            ) : (
                                <>
                                    <Send className="mr-2 h-4 w-4" />
                                    Submit application
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function AppliedCard({ application, outstanding }) {
    if (!application) return null;
    // A held pitch is in, and the one thing somebody wants to know is whether
    // they have to come back and do it again. `outstanding.message` is the
    // server's answer — the same sentence the dashboard's held panel gives, so
    // the two screens cannot describe the wait differently.
    const held = application.held || application.state === "held";
    return (
        <div
            data-testid="applied-status-card"
            className="rounded-md border border-state-approved/30 bg-state-approved-wash p-5"
        >
            <div className="flex items-center gap-2 text-state-approved">
                <Check className="h-4 w-4" />
                <span className="text-label">
                    {held ? "Pitch received" : "Application submitted"}
                </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-foreground/90">
                {held
                    ? outstanding?.message ||
                      "We'll put this in front of the brand the moment your profile is verified."
                    : application.state === "applied"
                    ? "Our team is reviewing your pitch before it goes to the brand. You'll see it move on your dashboard."
                    : "Your pitch is with the brand. You'll see it move on your dashboard."}
            </p>
            {held && outstanding?.waiting_on === "you" && (
                <Link
                    to="/onboarding/creator"
                    data-testid="applied-held-finish-link"
                    className="mt-3 inline-block text-sm underline underline-offset-4 hover:no-underline"
                >
                    Finish your profile →
                </Link>
            )}

            <dl className="mt-5 space-y-3 border-t border-state-approved/20 pt-4 text-sm">
                <div>
                    <dt className="text-label text-state-approved/80">
                        Status
                    </dt>
                    <dd
                        data-testid="applied-state"
                        className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-state-approved-wash px-2.5 py-0.5 text-label text-state-approved"
                    >
                        <Clock className="h-3 w-3" />
                        {STATE_LABEL[application.state] || application.state}
                    </dd>
                </div>
                {application.pitch && (
                    <div>
                        <dt className="text-label text-state-approved/80">
                            Your pitch
                        </dt>
                        <dd
                            data-testid="applied-pitch"
                            className="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground/85"
                        >
                            {application.pitch}
                        </dd>
                    </div>
                )}
                {application.quoted_rate != null && (
                    <div>
                        <dt className="text-label text-state-approved/80">
                            Your quoted rate
                        </dt>
                        <dd
                            data-testid="applied-rate"
                            className="app-figure mt-1 flex items-baseline text-2xl text-foreground"
                        >
                            <IndianRupee className="h-4 w-4 text-state-approved" />
                            {formatRupees(application.quoted_rate)}
                        </dd>
                    </div>
                )}
                <div>
                    <dt className="text-label text-state-approved/80">
                        Submitted
                    </dt>
                    <dd className="mt-1 text-sm text-foreground/85">
                        {formatDate(application.created_at)}
                    </dd>
                </div>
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

    const isLive = campaign?.status === "open";
    const isCreator = user?.role === "creator";

    const sidebarContent = useMemo(() => {
        if (!campaign) return null;
        if (!isCreator) {
            return (
                <div className="rounded-md border border-border bg-background/60 p-4 text-xs leading-relaxed text-muted-foreground">
                    <Info className="mb-2 h-4 w-4 text-primary" />
                    You're signed in as{" "}
                    <span className="text-label text-primary">
                        {user?.role}
                    </span>
                    . Only creator accounts can apply to campaigns.
                </div>
            );
        }
        if (campaign.has_applied) {
            return (
                <AppliedCard
                    application={campaign.application}
                    outstanding={campaign.outstanding}
                />
            );
        }
        // The server decides eligibility — verification, and whether slots remain.
        if (campaign.apply_blocked_reason) {
            return (
                <div
                    data-testid="detail-apply-blocked"
                    className="rounded-md border border-state-pending/30 bg-state-pending-wash p-5 text-sm leading-relaxed text-state-pending"
                >
                    <Info className="mb-2 h-4 w-4" />
                    {campaign.apply_blocked_reason}
                    <Link
                        to="/onboarding/creator"
                        data-testid="detail-apply-blocked-link"
                        className="mt-3 block underline underline-offset-4 hover:no-underline"
                    >
                        Review your profile →
                    </Link>
                </div>
            );
        }
        return (
            <div className="space-y-3">
                {/* **Said before the button, not after it.** `apply_holds` is
                    decided server-side, so what the button promises and what
                    the route does cannot diverge — and somebody who finds out
                    afterwards that their pitch is being held has been told the
                    one thing they needed at the one moment it was no use. */}
                {campaign.apply_holds && (
                    <p
                        data-testid="detail-apply-holds"
                        className="rounded-md border border-primary/30 bg-primary/10 p-4 text-sm leading-relaxed text-primary/90"
                    >
                        You can pitch now. It waits with us and goes to the brand the
                        moment you're verified — you won't need to send it again.
                    </p>
                )}
                <Button
                    data-testid="detail-apply-btn"
                    onClick={() => setDialogOpen(true)}
                    className="group h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                >
                    <Send className="mr-2 h-4 w-4" />
                    Apply
                    <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Button>
            </div>
        );
    }, [campaign, isCreator, user]);

    if (loading) {
        // Same wrapper and the same <main> as the loaded page, so the swap
        // moves the header and the sidebar by nothing. A centred spinner used
        // to sit in a py-32 box and everything then jumped up when it left.
        return (
            <div
                data-testid="campaign-detail-loading"
                className="min-h-screen bg-background grain-page"
            >
                <Navbar />
                <main className="mx-auto max-w-5xl px-6 py-12 md:py-16">
                    <LoadingAnnouncement>Loading campaign…</LoadingAnnouncement>
                    <DetailPageSkeleton testid="campaign-detail-skeleton" cover />
                </main>
            </div>
        );
    }

    if (!campaign) {
        return (
            <div className="min-h-screen bg-background grain-page">
                <Navbar />
                <div className="mx-auto max-w-2xl px-6 py-24 text-center">
                    <h1 className="app-title">Campaign not found</h1>
                    <p className="mt-4 text-sm text-muted-foreground">
                        {error || "It may have been closed or moved."}
                    </p>
                    <Button
                        onClick={() => navigate("/campaigns")}
                        className="mt-8 rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                    >
                        Back to campaigns
                    </Button>
                </div>
                {/* A dead link is exactly where somebody needs a way onwards,
                    so the 404 keeps the footer. */}
                <Footer />
            </div>
        );
    }

    return (
        <div
            data-testid="campaign-detail-page"
            className="min-h-screen bg-background text-foreground grain-page"
        >
            <Navbar />
            <main className="mx-auto max-w-5xl px-6 py-12 md:py-16">
                <Link
                    to="/campaigns"
                    data-testid="detail-back-link"
                    className="inline-flex items-center gap-1.5 text-label text-muted-foreground transition-colors duration-200 hover:text-primary"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    All campaigns
                </Link>

                <div className="mt-6 flex flex-wrap items-center gap-2">
                    <span
                        data-testid={`detail-status-${campaign.status}`}
                        className={
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-label " +
                            (isLive
                                ? "bg-primary/15 text-primary"
                                : "border border-input bg-muted text-muted-foreground")
                        }
                    >
                        <span
                            className={
                                "inline-block h-1.5 w-1.5 rounded-full " +
                                (isLive
                                    ? "bg-primary animate-pulse"
                                    : "bg-muted-foreground")
                            }
                        />
                        {isLive ? "Live" : "Upcoming"}
                    </span>
                    <BrandName
                        brand={campaign}
                        avatarSize="h-6 w-6"
                        className="text-label text-muted-foreground"
                    />
                    {/* Anyone reading a private brief was invited onto it —
                        the pill is the page saying so. */}
                    {isPrivate(campaign) && (
                        <span
                            data-testid={VISIBILITY.badge(campaign.id)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-label text-primary"
                        >
                            <Lock className="h-3 w-3" />
                            Invite-only
                        </span>
                    )}
                </div>

                <h1
                    data-testid="detail-title"
                    className="app-title mt-4 max-w-3xl"
                >
                    {campaign.title}
                </h1>

                {/* Who runs it, said plainly and near the top — a creator
                    deciding whether to give up a day is deciding partly on who
                    they will be dealing with when something goes wrong. */}
                <div className="mt-5 flex flex-wrap items-center gap-3">
                    {/* No share on a private brief: its /c/ page 404s by
                        design, so the button would copy a dead link. */}
                    {!isPrivate(campaign) && (
                        <ShareButton
                            code={shareCode(campaign)}
                            title={campaign.title}
                            summary={deliverablesText(campaign)}
                        />
                    )}
                    <ExecutionBadge campaign={campaign} audience="creator" />
                    <ExecutionNote campaign={campaign} audience="creator" className="min-w-0" />
                </div>

                {/* Below the header rather than above it: the eyebrow, the
                    title and the brand are what a creator is deciding on, and a
                    16:9 band at this width pushes all three off a phone screen
                    if it goes first. The picture is a pixel of scroll away. */}
                <CampaignCover
                    campaign={campaign}
                    priority
                    className="mt-8 max-w-3xl"
                />

                <div className="mt-10 grid gap-10 md:grid-cols-12">
                    <div className="md:col-span-8">
                        <section>
                            <p className="text-label text-primary">
                                The brief
                            </p>
                            <p
                                data-testid="detail-brief"
                                className="mt-4 whitespace-pre-line text-base leading-relaxed text-foreground/90"
                            >
                                {campaign.brief}
                            </p>
                        </section>

                        <section className="mt-12 rounded-md border border-border bg-card p-8 grain-surface">
                            <p className="text-label text-primary">
                                Deliverables
                            </p>
                            {/* Counted pieces rather than a paragraph. A
                                brief posted before the structured field
                                existed still renders its sentence — see
                                DeliverableList. */}
                            <DeliverableList
                                campaign={campaign}
                                testid="detail-deliverables"
                                className="mt-4"
                            />
                        </section>

                        {/* **Before the apply button, and above the terms.**
                            The checkable half of the brief — the do's, the
                            don'ts, the tags that have to appear — used to be
                            prose inside the paragraph above, where a creator
                            read it once and found out at draft review that
                            they had missed a line. Renders nothing when the
                            brand stated none of it. */}
                        <BriefChecklist
                            details={campaign.brief_details}
                            className="mt-12"
                        />

                        {/* **Before the apply button, not after.** What the
                            post has to say and what the brand may do with it
                            afterwards are two of the three things that decide
                            whether this work is worth doing — a creator who
                            learns about a twelve-month paid-usage grant at
                            delivery has already done the job. */}
                        <section className="mt-12">
                            <p className="text-label text-primary">
                                Terms
                            </p>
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
                        </section>

                        {/* When the venue can take people, said before the
                            apply button rather than discovered by a creator
                            whose Saturday was the whole reason they applied.
                            Renders nothing when the brief set nothing. */}
                        <ShootWindowNote campaign={campaign} className="mt-12" />

                        {/* When the money arrives, on the brief rather than
                            discovered afterwards. The survey's clearest
                            finding: creators paid inside a week still name
                            late payment, because nothing ever said when
                            payment was coming. */}
                        <PayoutNote campaign={campaign} className="mt-4" />

                        {/* **How many rounds of changes, before applying.**
                            The number is frozen into the terms when they are
                            taken on, so this is the moment to read it — not
                            the third send-back. */}
                        <p
                            data-testid={REVISIONS.briefShown}
                            className="mt-4 flex items-center gap-2 text-meta text-muted-foreground"
                        >
                            <RotateCcw className="h-4 w-4 flex-none" aria-hidden="true" />
                            {revisionsIncludedText(campaign.revisions_included)}
                        </p>

                        {/* And the one thing a delivery brief needs that a
                            venue brief never does. Absent unless this
                            campaign ships something to the creator *and*
                            they have no address saved — a creator who will
                            never do a delivery campaign is never chased. */}
                        {campaign.needs_delivery_address && (
                            <div
                                data-testid={PAYOUT_IDS.addressPrompt}
                                className="mt-4 rounded-md border border-primary/30 bg-primary/5 px-4 py-3 text-sm leading-relaxed"
                            >
                                <p className="font-medium text-foreground">
                                    Add a delivery address to be shortlisted
                                </p>
                                <p className="mt-1 text-muted-foreground">
                                    This brief sends you the product, so we need somewhere to
                                    send it. Only the WeAre team sees it — the brand never
                                    does, at any stage.{" "}
                                    <Link
                                        to="/onboarding/creator"
                                        className="font-medium text-primary underline-offset-4 hover:underline"
                                    >
                                        Add it to your profile
                                    </Link>
                                </p>
                            </div>
                        )}

                        {/* The page decides by audience, like the navbar does:
                            the ask box belongs to the creator reading a brief,
                            not to the brand or admin passing through. The
                            component itself never asks. */}
                        {user?.role === "creator" && (
                            <CampaignQuestions campaignId={campaign.id} />
                        )}
                    </div>

                    <aside className="md:col-span-4">
                        <div className="sticky top-24 space-y-4">
                            <div className="rounded-md border border-border bg-card p-7 grain-surface">
                                <div className="text-label text-muted-foreground">
                                    {isBarter(campaign)
                                        ? "What you get"
                                        : isTravelOnly(campaign)
                                          ? "Travel allowance per creator"
                                          : "Budget per creator"}
                                </div>
                                <div
                                    data-testid="detail-budget"
                                    className="app-figure mt-2 flex items-baseline text-4xl text-foreground"
                                >
                                    {isBarter(campaign) ? (
                                        "Barter"
                                    ) : feeFigure(campaign.budget_per_creator) == null ? (
                                        // No figure was ever named. `₹0` here
                                        // is the one reading that is certainly
                                        // false — nothing on this platform pays
                                        // nothing except barter, which says so.
                                        "Negotiable"
                                    ) : (
                                        <>
                                            <IndianRupee className="h-6 w-6 text-primary" />
                                            {formatRupees(campaign.budget_per_creator)}
                                        </>
                                    )}
                                </div>
                                {/* The one thing a creator most needs to know
                                  * before giving up a day, said where the fee
                                  * would otherwise be. */}
                                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                                    {isBarter(campaign)
                                        ? "No fee on this one — what's offered is in the brief. Read it before you apply."
                                        : isTravelOnly(campaign)
                                          ? "This covers getting there. There is no fee on this one. Read the brief before you apply."
                                        : compensationType(campaign) === "negotiated"
                                          ? "A guide, not a fixed fee. You quote your rate and the brand agrees it with you."
                                          : "You receive 100% of this. The platform fee is charged to the brand."}
                                </p>

                                <dl className="mt-7 space-y-4 border-t border-border pt-6 text-sm">
                                    <div className="flex items-start gap-3">
                                        <MapPin className="mt-0.5 h-4 w-4 flex-none text-muted-foreground" />
                                        <div>
                                            <dt className="text-label text-muted-foreground">
                                                Area
                                            </dt>
                                            <dd className="mt-1">
                                                {campaign.area || "—"}
                                            </dd>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-3">
                                        <Users className="mt-0.5 h-4 w-4 flex-none text-muted-foreground" />
                                        <div>
                                            <dt className="text-label text-muted-foreground">
                                                Creators needed
                                            </dt>
                                            <dd className="mt-1">
                                                {campaign.creators_needed} ·{" "}
                                                <span className="text-muted-foreground">
                                                    {categoryLabel(campaign.category) || "—"}
                                                </span>
                                            </dd>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-3">
                                        <CalendarDays className="mt-0.5 h-4 w-4 flex-none text-muted-foreground" />
                                        <div>
                                            <dt className="text-label text-muted-foreground">
                                                {campaign.event_date ? "When" : "Window"}
                                            </dt>
                                            <dd className="mt-1 leading-relaxed">
                                                {/* An event has one day and no window. */}
                                                {campaign.event_date
                                                    ? formatDateTime(campaign.event_date)
                                                    : `${formatDate(campaign.start_date)} → ${formatDate(campaign.end_date)}`}
                                            </dd>
                                        </div>
                                    </div>
                                </dl>
                            </div>

                            {sidebarContent}
                        </div>
                    </aside>
                </div>
            </main>

            <Footer />

            <ApplyDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                campaign={campaign}
                onApplied={handleApplied}
            />
        </div>
    );
}
