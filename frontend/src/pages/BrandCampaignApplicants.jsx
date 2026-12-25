import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    ChevronDown,
    Clock,
    ExternalLink,
    IndianRupee,
    Instagram,
    Loader2,
    Users,
} from "lucide-react";
import AppPage, { BackLink, ErrorNote, FOCUS, SECOND_BUTTON } from "@/components/app/AppPage";
import Settle from "@/components/motion/Settle";
import { SafeSection } from "@/components/ErrorBoundary";
import { SuggestedCreators } from "@/components/brand/SuggestedCreators";
import CampaignAnalytics from "@/components/brand/CampaignAnalytics";
import TagFilterBar from "@/components/tags/TagFilterBar";
import { Skeleton } from "@/components/ui/skeleton";
import ProcessFlow from "@/components/application/ProcessFlow";
import PartialDeliveryDialog from "@/components/brand/PartialDeliveryDialog";
import { DisclosureConfirmDialog } from "@/components/campaign/CampaignTerms";
import Shortfall from "@/components/Shortfall";
import { SHORTFALL } from "@/constants/testIds";
import { ApplicantListSkeleton, ListEmptyState } from "@/components/data/DenseView";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import { WorkNotes } from "@/components/brand/WorkNotes";
import QuestionThreadsPanel from "@/components/questions/QuestionThreadsPanel";
import { api, formatApiError, mediaUrl } from "@/lib/api";
import { formatCompensation, formatRupees, isBarter, isTravelOnly } from "@/lib/compensation";
import BudgetMeter from "@/components/campaign/BudgetMeter";
import CampaignStatusBar from "@/components/campaign/CampaignStatusBar";
import ShareLink from "@/components/campaign/ShareLink";
import { budgetApplies, formatMoney, overBudgetBy } from "@/lib/budget";
import AgeBadge from "@/components/AgeBadge";
import DisputePanel from "@/components/DisputePanel";
import TakedownPanel from "@/components/TakedownPanel";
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
import { IST } from "@/lib/time";
import { cn } from "@/lib/utils";
import { categoryLabel } from "@/lib/categories";
import { isWeareRun } from "@/lib/execution";

import OnBehalfNote from "@/components/collab/OnBehalfNote";
import RevisionAllowance from "@/components/collab/RevisionAllowance";

const QUIET_BUTTON =
    "h-11 rounded-pill border-transparent bg-muted px-5 text-body font-medium text-foreground shadow-none hover:bg-chart-quiet";

const STATE_META = {
    applied: {
        label: "With WeAre",
        note: "Our team is verifying this applicant. You'll see them once they're through.",
    },
    verified: {
        label: "Waiting for you",
        note: "Verified by our team. Your call.",
    },
    accepted: {
        label: "Accepted",
        note: "Confirmed. We'll agree the fee and book the slot.",
    },
    commercial_agreed: {
        label: "Fee agreed",
    },
    slot_booked: {
        label: "Slot booked",
    },
    attended: {
        label: "Shoot done",
        note: "Waiting on the creator to publish and submit links.",
    },
    // The delivery half, in the brand's words: it is the brand (or us) who
    // sends it, so the confirmed address is the brand's cue.
    address_confirmed: {
        label: "Ready to send",
        note: "The creator confirmed their address. Send it and record the tracking.",
    },
    dispatched: {
        label: "On its way",
        note: "Sent. Waiting on the creator to confirm it arrived.",
    },
    received: {
        label: "Delivered",
        note: "It arrived. Waiting on the creator to shoot and submit.",
    },
    draft_submitted: {
        label: "Review draft",
        note: "A draft is in. Approve it or ask for a change. Nothing is public yet.",
    },
    // Our team reviews the draft on a campaign we run, so the brand is told
    // rather than asked. See `boardState`.
    draft_with_weare: {
        label: "Draft in review",
        note: "Our team is reviewing the draft. You approve the finished post.",
    },
    draft_approved: {
        label: "Draft approved",
        note: "Approved. The creator is publishing it now.",
    },
    content_submitted: {
        label: "Review content",
        note: "Content is in. Approve it or ask for a change.",
    },
    content_approved: {
        label: "Approved",
        // True of both kinds of brief: a paid one goes to payment, a barter
        // one is closed out. "Payment is being processed" was the line, and
        // on a barter brief there is no payment.
        note: "Approved. We handle the rest from here.",
    },
    in_payment: {
        label: "In payment",
    },
    closed: {
        label: "Complete",
    },
    declined: {
        label: "Declined",
    },
    cancelled: {
        label: "Cancelled",
    },
    withdrawn: {
        label: "Withdrew",
    },
    expired: {
        label: "Ran out of time",
    },
};

/** States where the next move is the brand's, so the word is tinted. */
// The board's word for where somebody is. On a campaign we run, a draft waits
// on our team, so it is not the brand's to review.
const boardState = (applicant, campaign) =>
    applicant.state === "draft_submitted" && isWeareRun(campaign)
        ? "draft_with_weare"
        : applicant.state;

const YOURS = ["verified", "address_confirmed", "draft_submitted", "content_submitted"];

const formatCompact = (n) => {
    if (typeof n !== "number") return "—";
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
    return String(n);
};

const formatDateTime = (iso) => {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: IST,
        });
    } catch {
        return iso;
    }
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

const StatePill = ({ state }) => (
    <span
        data-testid={`applicant-state-${state}`}
        className={cn(
            "inline-flex flex-none items-center rounded-pill px-3 py-1.5 text-meta font-medium",
            YOURS.includes(state) ? "bg-state-pending-wash text-state-pending" : "bg-muted",
        )}
    >
        {STATE_META[state]?.label || state}
    </span>
);

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

function AcceptDialog({
    open,
    onOpenChange,
    applicant,
    budget,
    budgetBlock,
    travelOnly = false,
    onConfirm,
    busy,
}) {
    const [amount, setAmount] = useState("");
    // **The same reading `ApplicationDetail` makes**, against the budget
    // *block* rather than the per-creator figure. The board passed
    // `budget_per_creator` here and never asked what the brief had left, so a
    // brand could fill the form, press Accept on an exhausted brief and meet
    // the 409. A brand has no override, so for them it is a disabled button
    // with the reason beside it.
    const over = overBudgetBy(budgetBlock, amount);
    const [note, setNote] = useState("");
    const [err, setErr] = useState("");

    useEffect(() => {
        if (open) {
            setAmount(
                applicant?.quoted_rate != null
                    ? String(applicant.quoted_rate)
                    : budget != null
                    ? String(budget)
                    : "",
            );
            setNote("");
            setErr("");
        }
    }, [open, applicant, budget]);

    const submit = (e) => {
        e.preventDefault();
        const n = Number(amount);
        if (!Number.isFinite(n) || n < 0) {
            setErr("Enter the fee you're accepting at.");
            return;
        }
        setErr("");
        onConfirm({ agreed_amount: n, note: note.trim() || null });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid="accept-applicant-dialog"
                className="max-w-md rounded-xl bg-card shadow-card"
            >
                <DialogHeader className="text-left">
                    <DialogTitle className="text-h3 leading-tight">
                        Take on {applicant?.creator?.name}?
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-meta text-muted-foreground">
                        They'll be told straight away, and we'll take it from there —
                        fee confirmation, slot booking, then content.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    <div>
                        <Label
                            htmlFor="accept-amount"
                            className="text-label text-muted-foreground"
                        >
                            Fee you're accepting at
                        </Label>
                        <div className="relative mt-2">
                            <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                id="accept-amount"
                                data-testid="accept-amount-input"
                                type="number"
                                min="0"
                                step="500"
                                value={amount}
                                readOnly={travelOnly}
                                onChange={(e) => setAmount(e.target.value)}
                                className="h-11 border-border pl-9 focus-visible:ring-ring"
                            />
                        </div>
                        {/* `budget` is null on a barter brief, where the stored
                          * figure is a leftover and quoting it as "your budget"
                          * would be wrong. */}
                        <p className="mt-2 text-meta text-muted-foreground">
                            {travelOnly ? (
                                "The travel allowance on this brief, the same for every creator."
                            ) : (
                                <>
                                    They quoted ₹{formatRupees(applicant?.quoted_rate)}
                                    {budget != null
                                        ? ` · your budget is ₹${formatRupees(budget)} per creator.`
                                        : " · this brief is barter."}
                                </>
                            )}
                        </p>
                    </div>

                    <div>
                        <Label
                            htmlFor="accept-note"
                            className="text-label text-muted-foreground"
                        >
                            Note (optional)
                        </Label>
                        {/* **Said, because it changed.** This box used to
                            reach our team alone; it now sits in the fee
                            history the creator reads too. */}
                        <p className="mt-1 text-meta text-muted-foreground">
                            The creator and our team both see this in the fee history.
                        </p>
                        <Textarea
                            id="accept-note"
                            data-testid="accept-note-input"
                            rows={2}
                            maxLength={500}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            className="mt-2 border-border focus-visible:ring-ring"
                            placeholder="e.g. Accepting at our ceiling for this brief."
                        />
                    </div>

                    {over != null && (
                        <p
                            data-testid="accept-over-budget"
                            className="rounded-lg bg-state-rejected-wash px-3 py-2 text-meta text-state-rejected"
                        >
                            {formatMoney(over)} more than this brief has left
                            {budgetBlock ? ` (${formatMoney(budgetBlock.remaining)} remaining)` : ""}.
                            Agree a lower fee, or ask us to raise the budget.
                        </p>
                    )}

                    {err && (
                        <p data-testid="accept-error" className="text-meta text-destructive">
                            {err}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                className="rounded-pill border-input bg-transparent hover:bg-muted"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            data-testid="accept-confirm-btn"
                            disabled={busy || over != null}
                            className="rounded-pill font-semibold"
                        >
                            {busy ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Accepting…
                                </>
                            ) : (
                                <>
                                    Take on
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Sign off the content, having confirmed it discloses.
 *
 * **The checkbox starts unticked and the button waits on it.** ASCI liability
 * sits with the advertiser, so a record saying "approved" with nothing beside
 * it about the label is the record we would be holding in a complaint. The
 * server refuses the approval without the confirmation; this is the form
 * agreeing rather than deciding.
 */
function ReasonDialog({
    open,
    onOpenChange,
    title,
    kicker,
    description,
    label,
    placeholder,
    confirmLabel,
    required,
    destructive,
    onConfirm,
    busy,
}) {
    const [reason, setReason] = useState("");
    const [err, setErr] = useState("");

    useEffect(() => {
        if (open) {
            setReason("");
            setErr("");
        }
    }, [open]);

    const submit = (e) => {
        e.preventDefault();
        if (required && !reason.trim()) {
            setErr("Please say what needs to change — the creator sees this.");
            return;
        }
        setErr("");
        onConfirm(reason.trim() || null);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid="reason-dialog"
                className="max-w-md rounded-xl bg-card shadow-card"
            >
                <DialogHeader className="text-left">
                    <p className="text-meta text-muted-foreground">{kicker}</p>
                    <DialogTitle className="mt-1 text-h3 leading-tight">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-meta text-muted-foreground">
                        {description}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    <div>
                        <Label
                            htmlFor="reason-input"
                            className="text-label text-muted-foreground"
                        >
                            {label}
                        </Label>
                        <Textarea
                            id="reason-input"
                            data-testid="reason-input"
                            rows={3}
                            maxLength={500}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="mt-2 border-border focus-visible:ring-ring"
                            placeholder={placeholder}
                        />
                    </div>

                    {err && (
                        <p data-testid="reason-error" className="text-meta text-destructive">
                            {err}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                className="rounded-pill border-input bg-transparent hover:bg-muted"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            data-testid="reason-confirm-btn"
                            disabled={busy}
                            className={
                                destructive
                                    ? "rounded-pill border border-state-rejected/40 bg-transparent text-state-rejected hover:bg-state-rejected-wash"
                                    : "rounded-pill bg-primary text-primary-foreground hover:bg-primary-hover"
                            }
                        >
                            {busy ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Saving…
                                </>
                            ) : (
                                confirmLabel
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

// ---------------------------------------------------------------------------
// Applicant row
// ---------------------------------------------------------------------------

// The payment row in the brand's words: the creator's payout, then our
// invoice to them, which is the half the brand actually pays.
const PAYMENT_WORDS = {
    pending: "Payout pending",
    paid: "Creator paid",
    cancelled: "Payout cancelled",
    refunded: "Refunded",
};
const INVOICE_WORDS = { pending: "not yet sent", sent: "sent", settled: "settled", void: "void" };

/** The fee, or what stands in for one. Never the creator's quote as a fee. */
const Fee = ({ applicant: a, travelOnly, budget }) => {
    const amount = a.agreed_amount ?? a.quoted_rate;
    if (amount == null) return null;
    const over =
        a.agreed_amount == null && typeof budget === "number" && a.quoted_rate > budget
            ? a.quoted_rate - budget
            : 0;
    return (
        <div>
            <p className="app-figure text-h3 leading-none">₹{formatRupees(amount)}</p>
            <p className="mt-1 text-meta text-muted-foreground">
                {travelOnly
                    ? "travel allowance"
                    : a.agreed_amount != null
                      ? "fee agreed"
                      : "their price"}
            </p>
            {over > 0 && (
                <p
                    data-testid={`applicant-over-budget-${a.id}`}
                    className="mt-1 text-meta font-medium text-state-pending"
                >
                    ₹{formatRupees(over)} over budget
                </p>
            )}
        </div>
    );
};

const Photo = ({ applicant: a, className }) =>
    a.creator?.profile_image_url ? (
        <img
            src={mediaUrl(a.creator.profile_image_url)}
            alt=""
            data-testid={`applicant-photo-${a.id}`}
            className={cn("aspect-square flex-none rounded-pill object-cover", className)}
        />
    ) : (
        <span
            aria-hidden="true"
            className={cn(
                "grid aspect-square flex-none place-items-center rounded-pill bg-muted text-body font-semibold",
                className,
            )}
        >
            {(a.creator?.name || "C").charAt(0)}
        </span>
    );

/** The name is the way in to the application's own page. */
const NameLink = ({ applicant: a, className }) => (
    <Link
        to={`/brand/applications/${a.id}`}
        data-testid={`applicant-open-${a.id}`}
        className={cn("rounded-lg hover:underline", FOCUS, className)}
    >
        {a.creator?.name || "Creator"}
    </Link>
);

const InstagramLink = ({ applicant: a }) => {
    const c = a.creator || {};
    if (!c.instagram_handle) return null;
    return (
        <a
            href={c.instagram_profile_url || `https://instagram.com/${c.instagram_handle}`}
            target="_blank"
            rel="noreferrer"
            data-testid={`applicant-ig-${a.id}`}
            className={cn("inline-flex min-h-[2.75rem] items-center gap-1.5 text-body hover:underline md:min-h-0", FOCUS)}
        >
            <Instagram className="h-4 w-4" aria-hidden="true" />@{c.instagram_handle}
        </a>
    );
};

/**
 * Somebody waiting for a yes: who they are, one big number, one reason, the
 * fee, and the two answers.
 */
const ChoiceCard = ({
    applicant: a,
    index,
    travelOnly = false,
    budget,
    budgetBlock,
    busy,
    onAccept,
    onDecline,
}) => {
    const c = a.creator || {};
    const audience = ["followers", (c.niches || [])[0]].filter(Boolean).join(", ");
    return (
        <Settle
            as="li"
            index={index}
            data-testid={`applicant-row-${a.id}`}
            className="flex min-h-[26rem] flex-col rounded-[1.75rem] bg-card p-6 shadow-card"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <NameLink applicant={a} className="app-name block truncate" />
                    <p className="mt-1 text-body text-muted-foreground">
                        {[c.reliability?.label, c.city].filter(Boolean).join(", ")}
                    </p>
                </div>
                <Photo applicant={a} className="h-12 w-12" />
            </div>

            <div className="my-auto py-6">
                {typeof c.follower_count === "number" ? (
                    <>
                        <p className="app-figure text-[4rem] leading-none">
                            {formatCompact(c.follower_count)}
                        </p>
                        <p className="mt-2 text-body text-muted-foreground">{audience}</p>
                    </>
                ) : (
                    <p className="text-body text-muted-foreground">Followers not shared yet</p>
                )}
                {a.match?.why ? (
                    <p data-testid={`applicant-why-${a.id}`} className="mt-4 text-body-lg">
                        {a.match.why}
                    </p>
                ) : null}
                {a.pitch && (
                    <blockquote
                        data-testid={`applicant-pitch-${a.id}`}
                        className="mt-3 line-clamp-3 text-body text-muted-foreground"
                    >
                        “{a.pitch}”
                    </blockquote>
                )}
                <InstagramLink applicant={a} />
            </div>

            <Fee applicant={a} travelOnly={travelOnly} budget={budget} />
            {budgetBlock?.exhausted && (
                <p
                    data-testid={`applicant-budget-exhausted-${a.id}`}
                    className="mt-3 text-meta text-state-rejected"
                >
                    This brief&apos;s budget is fully committed. A place frees up if somebody drops
                    out, or we can raise the budget with you.
                </p>
            )}
            <DisputePanel collaborationId={a.id} dispute={a.dispute} />
            <div className="mt-4 flex gap-2">
                {a.can_decline && (
                    <Button
                        data-testid={`applicant-decline-btn-${a.id}`}
                        disabled={busy}
                        variant="outline"
                        onClick={() => onDecline(a)}
                        className="h-[3.25rem] flex-1 rounded-pill text-body-lg font-semibold"
                    >
                        No
                    </Button>
                )}
                {a.can_accept && (
                    <Button
                        data-testid={`applicant-accept-btn-${a.id}`}
                        disabled={busy || Boolean(budgetBlock?.exhausted)}
                        title={
                            budgetBlock?.exhausted
                                ? "This brief's budget is fully committed"
                                : undefined
                        }
                        onClick={() => onAccept(a)}
                        className={cn(SECOND_BUTTON, "h-[3.25rem] flex-[2] text-body-lg")}
                    >
                        Take on
                    </Button>
                )}
            </div>
        </Settle>
    );
};

/** Everybody else: one line saying where it has got to, and what is behind it. */
const ApplicantCard = ({
    applicant: a,
    index,
    travelOnly = false,
    budget,
    busy,
    onApprove,
    onRequestChanges,
    onAcceptPartial,
    onDecline,
    onChanged,
}) => {
    const [open, setOpen] = useState(false);
    const meta = STATE_META[a.board_state] || {};
    const c = a.creator || {};

    return (
        <Settle
            as="li"
            index={index}
            data-testid={`applicant-row-${a.id}`}
            className="rounded-xl bg-card p-5 shadow-card md:p-6"
        >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <Photo applicant={a} className="h-12 w-12" />
                <div className="min-w-0 flex-1">
                    <NameLink applicant={a} className="app-name" />
                    <p className="text-meta text-muted-foreground">
                        {[
                            typeof c.follower_count === "number"
                                ? `${formatCompact(c.follower_count)} followers`
                                : null,
                            c.reliability?.label,
                            c.city,
                        ]
                            .filter(Boolean)
                            .join(", ")}
                    </p>
                </div>
                <div className="flex w-full items-center justify-between gap-5 sm:w-auto">
                    <Fee applicant={a} travelOnly={travelOnly} budget={budget} />
                    <StatePill state={a.board_state} />
                </div>
            </div>

            {/* **Frozen, said where the buttons are.** The flags below already
                read false on a disputed row; this is the reason. */}
            <div className="mt-3 space-y-3 empty:mt-0">
                <DisputePanel collaborationId={a.id} dispute={a.dispute} />
                <TakedownPanel collaborationId={a.id} takedown={a.takedown} />
            </div>

            <div className="mt-3 space-y-2 text-body empty:mt-0">
                {a.scheduled_at && (
                    <p data-testid={`applicant-slot-${a.id}`} className="flex items-center gap-2">
                        <Clock className="h-4 w-4 flex-none" aria-hidden="true" />
                        {formatDateTime(a.scheduled_at)}
                        {a.location_note && (
                            <span className="text-muted-foreground">{a.location_note}</span>
                        )}
                    </p>
                )}
                {a.slot_declined_reason && (
                    <p
                        data-testid={`applicant-slot-declined-${a.id}`}
                        className="text-muted-foreground"
                    >
                        Last booked time declined: {a.slot_declined_reason}
                    </p>
                )}
                {a.reschedule_reason && (
                    <p
                        data-testid={`applicant-reschedule-reason-${a.id}`}
                        className="text-muted-foreground"
                    >
                        Booking moved: {a.reschedule_reason}
                    </p>
                )}
                {a.exit_reason && (
                    <p className="text-muted-foreground">Reason given: {a.exit_reason}</p>
                )}
                {meta.note && !a.can_review_content && (
                    <p className="text-muted-foreground">{meta.note}</p>
                )}
                {a.revision_note && (
                    <p
                        data-testid={`applicant-revision-${a.id}`}
                        className="rounded-lg bg-state-pending-wash px-4 py-3 text-state-pending"
                    >
                        You asked for: {a.revision_note}
                    </p>
                )}
            </div>

            {/* A step WeAre took for somebody on this row, the brand's own
                included, so an acceptance the brand did not make never reads
                as one it did. */}
            <OnBehalfNote onBehalf={a.on_behalf} testid={`applicant-on-behalf-${a.id}`} />

            {a.content_urls?.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                    {a.content_urls.map((u, i) => (
                        <a
                            key={u + i}
                            href={u}
                            target="_blank"
                            rel="noreferrer"
                            data-testid={`applicant-content-${a.id}-${i}`}
                            className={cn(
                                "inline-flex min-h-[2.75rem] items-center gap-2 rounded-pill bg-muted px-4 text-body font-medium transition-colors duration-150 hover:bg-chart-quiet",
                                FOCUS,
                            )}
                        >
                            Post {i + 1}
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>
                    ))}
                </div>
            )}

            {/* What arrived against what was asked, when anybody has counted.
                Absent on a brief with no counted ask: unknown, not complete. */}
            {a.shortfall && (
                <Shortfall
                    shortfall={a.shortfall}
                    testid={SHORTFALL.block(a.id)}
                    className="mt-4 w-full"
                />
            )}

            {/* The agreed rounds of changes, beside the button that spends one. */}
            {a.can_review_content && (
                <RevisionAllowance
                    collabId={a.id}
                    revisions={a.revisions}
                    canRequestExtra={a.can_request_extra_revision}
                    onChanged={onChanged}
                />
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
                {a.can_review_content && (
                    <>
                        <Button
                            data-testid={`applicant-approve-btn-${a.id}`}
                            disabled={busy}
                            onClick={() => onApprove(a)}
                            className="h-11 rounded-pill px-5 text-body font-semibold"
                        >
                            Approve content
                        </Button>
                        <Button
                            data-testid={`applicant-changes-btn-${a.id}`}
                            disabled={busy || Boolean(a.revisions?.exhausted)}
                            variant="outline"
                            onClick={() => onRequestChanges(a)}
                            className={QUIET_BUTTON}
                        >
                            Ask for a change
                        </Button>
                        {a.can_accept_partial && (
                            <Button
                                data-testid={SHORTFALL.open}
                                disabled={busy}
                                variant="outline"
                                onClick={() => onAcceptPartial(a)}
                                className={QUIET_BUTTON}
                            >
                                Accept what arrived
                            </Button>
                        )}
                    </>
                )}
                {a.can_decline && (
                    <Button
                        data-testid={`applicant-decline-btn-${a.id}`}
                        disabled={busy}
                        variant="outline"
                        onClick={() => onDecline(a)}
                        className={QUIET_BUTTON}
                    >
                        Decline
                    </Button>
                )}
                <button
                    type="button"
                    aria-expanded={open}
                    data-testid={`applicant-details-${a.id}`}
                    onClick={() => setOpen((v) => !v)}
                    className={cn(
                        "inline-flex min-h-[2.75rem] items-center gap-1.5 rounded-pill px-3 text-body font-medium text-muted-foreground hover:text-foreground",
                        FOCUS,
                    )}
                >
                    {open ? "Show less" : "Details"}
                    <ChevronDown
                        className={cn("h-4 w-4 transition-transform duration-150", open && "rotate-180")}
                        aria-hidden="true"
                    />
                </button>
            </div>

            {open && (
                <div className="mt-4 space-y-5 border-t border-divider pt-5">
                    {/* The same eight stages the creator and the admin read, so
                        a call between the three is about one picture. */}
                    <ProcessFlow process={a.process} />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-meta text-muted-foreground">
                        <InstagramLink applicant={a} />
                        <span>Applied {formatDate(a.applied_at)}</span>
                        <AgeBadge ageing={a.ageing} testid={`applicant-ageing-${a.id}`} />
                        {a.payment && (
                            <span data-testid={`applicant-payment-${a.id}`}>
                                {PAYMENT_WORDS[a.payment.state] || a.payment.state}
                                {a.payment.brand_invoice_state
                                    ? `, invoice ${INVOICE_WORDS[a.payment.brand_invoice_state] || a.payment.brand_invoice_state}`
                                    : ""}
                            </span>
                        )}
                        {a.reference && (
                            <span data-testid={`applicant-reference-${a.id}`}>{a.reference}</span>
                        )}
                    </div>
                    {a.match?.why ? (
                        <p data-testid={`applicant-why-${a.id}`} className="text-body">
                            <span className="font-medium">Why this creator:</span> {a.match.why}
                        </p>
                    ) : null}
                    {a.pitch && (
                        <blockquote data-testid={`applicant-pitch-${a.id}`} className="text-body">
                            “{a.pitch}”
                        </blockquote>
                    )}
                    {/* Where the offline negotiation gets written down. */}
                    <WorkNotes
                        collaborationId={a.id}
                        agreedAmount={a.agreed_amount}
                        quotedRate={a.quoted_rate}
                    />
                </div>
            )}
        </Settle>
    );
};

/**
 * Creators asked to this brief who have not answered.
 *
 * **Not applicants, so not a tab.** The tabs above filter collaborations by
 * state, and an invitation has no collaboration — nothing to accept, decline
 * or review. It sits between the board and the suggestions panel because that
 * is the order of the question: who came, who we asked and haven't heard from,
 * who else to ask.
 *
 * It renders nothing when nobody is waiting. A permanently empty box headed
 * "Invited" reads as "invitations don't work".
 */
const InvitedStrip = ({ invited }) => {
    const rows = invited || [];
    if (rows.length === 0) return null;

    return (
        <section data-testid="applicants-invited" className="mt-10">
            <h2 className="text-h3">Asked, no answer yet</h2>
            <ul className="mt-4 divide-y divide-divider rounded-xl bg-card shadow-card">
                {rows.map((i) => (
                    <li
                        key={i.invitation_id}
                        data-testid={`applicants-invited-${i.invitation_id}`}
                        className="flex flex-col gap-2 px-5 py-4 md:flex-row md:items-center md:gap-6"
                    >
                        <span className="min-w-0 flex-1 truncate text-body">
                            {i.name || "Creator"}
                            {i.instagram_handle && (
                                <span className="ml-2 text-muted-foreground">
                                    @{i.instagram_handle}
                                </span>
                            )}
                        </span>
                        <span className="flex-none text-meta text-muted-foreground">
                            invited {formatDate(i.created_at)}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const FILTERS = [
    { key: "awaiting_you", label: "Waiting for you", states: ["verified"] },
    // Both review steps under one filter: from the board's side "there is
    // something of mine to look at" is one job, whichever end of the shoot it
    // came from.
    { key: "content", label: "To review", states: ["draft_submitted", "content_submitted"] },
    {
        key: "in_progress",
        label: "In progress",
        states: [
            "accepted",
            "commercial_agreed",
            "slot_booked",
            "attended",
            "address_confirmed",
            "dispatched",
            "received",
            "draft_with_weare",
            "draft_approved",
            "content_approved",
            "in_payment",
        ],
    },
    { key: "with_weare", label: "With WeAre", states: ["applied"] },
    { key: "closed", label: "Closed", states: ["closed", "declined", "cancelled", "withdrawn", "expired"] },
    { key: "all", label: "Everyone", states: null },
];

export default function BrandCampaignApplicants() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [filter, setFilter] = useState("awaiting_you");
    const [dialog, setDialog] = useState({ kind: null, applicant: null });
    // Tag filters. Sent to the server, which answers from stored tags — the
    // board never asks a model anything.
    const [tagFilters, setTagFilters] = useState({});

    const load = useCallback(async () => {
        try {
            const { data } = await api.get(`/brand/campaigns/${id}/applicants`, { params: tagFilters });
            setData(data);
            setError("");
        } catch (err) {
            setError(formatApiError(err));
        }
    }, [id, tagFilters]);

    useEffect(() => {
        load();
    }, [load]);

    // Land people on the tab that actually has work in it.
    useEffect(() => {
        if (!data) return;
        const t = data.totals || {};
        if (t.awaiting_you > 0) setFilter("awaiting_you");
        else if (t.needs_content_review > 0) setFilter("content");
        else if (t.in_progress > 0) setFilter("in_progress");
        else setFilter("all");
    }, [data?.campaign?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const closeDialog = () => setDialog({ kind: null, applicant: null });

    const act = async (applicant, path, body, successMessage) => {
        setBusyId(applicant.id);
        try {
            await api.post(`/brand/collaborations/${applicant.id}/${path}`, body || {});
            notifySuccess(successMessage);
            closeDialog();
            await load();
        } catch (err) {
            notifyError(err, { onRetry: () => act(applicant, path, body, successMessage) });
            // A 409 means somebody else moved it — refresh so the buttons match.
            if (err?.response?.status === 409) await load();
        } finally {
            setBusyId(null);
        }
    };

    // Memoised so the filter counts below don't recompute on every render.
    const applicants = useMemo(
        () =>
            (data?.applicants || []).map((a) => ({
                ...a,
                board_state: boardState(a, data.campaign),
            })),
        [data],
    );
    const counts = useMemo(() => {
        const out = {};
        for (const f of FILTERS) {
            out[f.key] = f.states
                ? applicants.filter((a) => f.states.includes(a.board_state)).length
                : applicants.length;
        }
        return out;
    }, [applicants]);

    const visible = useMemo(() => {
        const f = FILTERS.find((x) => x.key === filter);
        if (!f || !f.states) return applicants;
        return applicants.filter((a) => f.states.includes(a.board_state));
    }, [applicants, filter]);

    if (!data && !error) {
        return (
            <AppPage testid="brand-applicants-loading">
                <div aria-hidden="true">
                    <Skeleton className="h-11 w-3/4 max-w-lg rounded-lg" />
                    <Skeleton className="mt-4 h-11 w-full max-w-md rounded-pill" />
                    <div className="mt-6 space-y-4">
                        <ApplicantListSkeleton rows={3} testid="applicants-skeleton" />
                    </div>
                </div>
                <LoadingAnnouncement>Loading your shortlist</LoadingAnnouncement>
            </AppPage>
        );
    }

    if (error && !data) {
        return (
            <AppPage testid="brand-applicants-error">
                <h1 className="text-h2">Campaign not found</h1>
                <div className="mt-4">
                    <ErrorNote>{error}</ErrorNote>
                </div>
                <Button onClick={() => navigate("/brand/shortlist")} className={cn(SECOND_BUTTON, "mt-6")}>
                    Back to your shortlist
                </Button>
            </AppPage>
        );
    }

    const campaign = data.campaign;
    const totals = data.totals || {};
    const choosing = visible.filter((a) => a.can_accept);
    const others = visible.filter((a) => !a.can_accept);
    // A tab whose only outcome is an empty list is not offered.
    const tabs = FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0);
    const { amount, suffix } = formatCompensation(campaign);
    const pay = isBarter(campaign)
        ? "Barter"
        : amount != null
          ? `₹${amount} each${suffix ? `, ${suffix}` : ""}`
          : null;
    const when = campaign.event_date || campaign.start_date;
    const left = campaign.spots_left;

    return (
        <AppPage testid="brand-applicants-page">
            <BackLink to="/brand/shortlist" label="Back to your shortlist" testid="applicants-back-link" />
            <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                <h1 data-testid="applicants-campaign-title" className="app-title max-w-3xl">
                    {campaign.title}
                </h1>
                <p className="text-body-lg text-muted-foreground">
                    {[
                        when ? formatDate(when) : null,
                        `${campaign.filled_slots} of ${campaign.creators_needed} taken`,
                    ]
                        .filter(Boolean)
                        .join(", ")}
                </p>
            </div>
            <p className="mt-1 text-body text-muted-foreground">
                {[pay, campaign.area, categoryLabel(campaign.category)].filter(Boolean).join(", ")}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button asChild className={cn(SECOND_BUTTON, "h-11 px-5 text-body")}>
                    <Link
                        to={`/brand/campaigns/${id}/results`}
                        data-testid="brand-campaign-results-link"
                    >
                        Results
                    </Link>
                </Button>
                <ShareLink campaign={campaign} className="min-h-[2.75rem]" />
            </div>

            <CampaignStatusBar campaign={campaign} className="mt-6" />

            {/* **Above the decision, not beside it**: what is left has to be
                legible before somebody commits the next few thousand of it.
                Absent on a brief with no cap and on a barter one. */}
            {budgetApplies(campaign) && (
                <BudgetMeter budget={campaign.budget} className="mt-6 max-w-xl" />
            )}

            <div
                data-testid="applicants-filters"
                role="group"
                aria-label="Which creators to show"
                className="mt-7 flex gap-2 overflow-x-auto pb-1"
            >
                {tabs.map((f) => {
                    const active = filter === f.key;
                    return (
                        <button
                            key={f.key}
                            type="button"
                            aria-pressed={active}
                            data-testid={`applicants-filter-${f.key}`}
                            onClick={() => setFilter(f.key)}
                            className={cn(
                                "inline-flex min-h-[2.75rem] flex-none items-center gap-2 rounded-pill px-5 text-body font-medium transition-colors duration-150",
                                FOCUS,
                                active
                                    ? "bg-foreground text-background"
                                    : "bg-card shadow-card hover:bg-muted",
                            )}
                        >
                            {f.label}
                            <span className="opacity-70">{counts[f.key] || 0}</span>
                        </button>
                    );
                })}
            </div>
            {applicants.length > 5 || Object.keys(tagFilters).length > 0 ? (
                <TagFilterBar value={tagFilters} onChange={setTagFilters} className="mt-3" />
            ) : null}

            {/* One applicant with an unexpected shape used to take the whole
                screen down with it. */}
            <SafeSection name="applicant-board" label="The applicant list couldn't load">
                <div className="mt-5 space-y-4">
                    {choosing.length > 0 && (
                        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {choosing.map((a, i) => (
                                <ChoiceCard
                                    key={a.id}
                                    index={i}
                                    applicant={a}
                                    travelOnly={isTravelOnly(campaign)}
                                    budget={isBarter(campaign) ? null : campaign.budget_per_creator}
                                    budgetBlock={budgetApplies(campaign) ? campaign.budget : null}
                                    busy={busyId === a.id}
                                    onAccept={(x) => setDialog({ kind: "accept", applicant: x })}
                                    onDecline={(x) => setDialog({ kind: "decline", applicant: x })}
                                />
                            ))}
                        </ul>
                    )}
                    {totals.awaiting_you > 0 && choosing.length > 0 && (
                        <p
                            data-testid="applicants-action-banner"
                            className="text-body text-muted-foreground"
                        >
                            We checked {totals.awaiting_you === 1 ? "this creator" : "everybody here"}.{" "}
                            {left > 0
                                ? `${left} ${left === 1 ? "place is" : "places are"} left.`
                                : "Every place is taken, so saying no to somebody frees one up."}
                        </p>
                    )}
                    {others.length > 0 && (
                        <ul className="space-y-3">
                            {others.map((a, i) => (
                                <ApplicantCard
                                    key={a.id}
                                    index={i}
                                    applicant={a}
                                    travelOnly={isTravelOnly(campaign)}
                                    budget={isBarter(campaign) ? null : campaign.budget_per_creator}
                                    busy={busyId === a.id}
                                    onDecline={(x) => setDialog({ kind: "decline", applicant: x })}
                                    onApprove={(x) => setDialog({ kind: "approve", applicant: x })}
                                    onRequestChanges={(x) =>
                                        setDialog({ kind: "changes", applicant: x })
                                    }
                                    onChanged={load}
                                    onAcceptPartial={(x) =>
                                        setDialog({ kind: "partial", applicant: x })
                                    }
                                />
                            ))}
                        </ul>
                    )}
                    {visible.length === 0 && (
                        <ListEmptyState
                            Icon={Users}
                            testid="applicants-empty"
                            filtered={applicants.length > 0 || Object.keys(tagFilters).length > 0}
                            onClearFilters={() => {
                                setFilter("all");
                                setTagFilters({});
                            }}
                            clearLabel="Show everyone"
                            emptyTitle="Nobody here yet"
                            // **Nobody here invites anybody**, so this points at
                            // no button: the asking is ours.
                            emptyBody="Our team is casting this brief now. Creators appear here once we have checked them and agreed their fee, which usually starts within a day of publishing."
                            filteredTitle="Nobody matches that"
                            filteredBody="Everybody else on this campaign is still here."
                            className="rounded-xl border-0 bg-card shadow-card"
                        />
                    )}
                </div>
            </SafeSection>

            <SafeSection name="invited" label="Invitations couldn't load">
                <InvitedStrip invited={data.invited} />
            </SafeSection>

            {/* Creator questions. The server 404s this for a weare-run
                campaign and the panel vanishes, so nothing here asks who runs
                it. Renders nothing until somebody has asked. */}
            <SafeSection name="creator questions">
                <QuestionThreadsPanel campaignId={id} className="mt-10" />
            </SafeSection>

            {/* The comparison with earlier campaigns; the full dashboard is
                its own page. */}
            <SafeSection name="campaign-analytics" label="Results couldn't load">
                <CampaignAnalytics campaignId={id} className="mt-10" />
            </SafeSection>

            {/* **The curated half stays; the asking half went.** Reaching out
                to a creator is ours, so this panel reads and we ask.
                `canInvite` is what the page decides. */}
            <SafeSection name="suggested-creators" label="Suggestions couldn't load">
                <SuggestedCreators campaignId={id} canInvite={false} />
            </SafeSection>

            <AcceptDialog
                open={dialog.kind === "accept"}
                travelOnly={isTravelOnly(campaign)}
                onOpenChange={(v) => !v && closeDialog()}
                applicant={dialog.applicant}
                budget={isBarter(campaign) ? null : campaign.budget_per_creator}
                budgetBlock={budgetApplies(campaign) ? campaign.budget : null}
                busy={busyId === dialog.applicant?.id}
                onConfirm={(body) =>
                    act(dialog.applicant, "accept", body, "Creator accepted")
                }
            />

            <ReasonDialog
                open={dialog.kind === "decline"}
                onOpenChange={(v) => !v && closeDialog()}
                kicker="Decline applicant"
                title={dialog.applicant?.creator?.name || "Decline"}
                description="They'll be told, so they're not left waiting. A short reason helps them pitch better next time."
                label="Reason (optional)"
                placeholder="e.g. Looking for a more food-focused audience this time."
                confirmLabel="Decline applicant"
                destructive
                busy={busyId === dialog.applicant?.id}
                onConfirm={(reason) =>
                    act(dialog.applicant, "decline", { reason }, "Applicant declined")
                }
            />

            <PartialDeliveryDialog
                open={dialog.kind === "partial"}
                onOpenChange={(v) => !v && closeDialog()}
                campaign={campaign}
                applicant={dialog.applicant}
                busy={busyId === dialog.applicant?.id}
                onConfirm={(body) =>
                    act(
                        dialog.applicant,
                        "accept-partial",
                        body,
                        "Accepted, with the shortfall on the record",
                    )
                }
            />

            {/* **The second disclosure checkpoint.** Approving used to be one
                tap straight from the row; the label has to be confirmed
                against the live post before that, because this is the moment
                the work is signed off and after it nobody looks again. The
                server refuses the approval without the confirmation — this
                dialog is the form agreeing with it. */}
            <DisclosureConfirmDialog
                open={dialog.kind === "approve"}
                onOpenChange={(v) => !v && closeDialog()}
                label={campaign?.disclosure_label}
                busy={busyId === dialog.applicant?.id}
                onConfirm={() =>
                    act(
                        dialog.applicant,
                        "approve_content",
                        { disclosure_confirmed: true },
                        "Content approved",
                    )
                }
            />

            <ReasonDialog
                open={dialog.kind === "changes"}
                onOpenChange={(v) => !v && closeDialog()}
                kicker="Request a change"
                title="What needs to change?"
                description="The creator gets this note and can resubmit without starting over."
                label="What to change"
                placeholder="e.g. Could you add the venue tag to the reel caption?"
                confirmLabel="Send request"
                required
                busy={busyId === dialog.applicant?.id}
                onConfirm={(reason) =>
                    act(
                        dialog.applicant,
                        "request_changes",
                        { reason },
                        "Change request sent",
                    )
                }
            />
        </AppPage>
    );
}
