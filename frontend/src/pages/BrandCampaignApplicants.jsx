import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    ExternalLink,
    IndianRupee,
    Instagram,
    Link as LinkIcon,
    Loader2,
    MapPin,
    MessageSquare,
    PackageOpen,
    Send,
    Users,
    X,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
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
import {
    ApplicantListSkeleton,
    ListEmptyState,
    ResultCount,
    StickyBar,
} from "@/components/data/DenseView";
import { STICKY_BAR } from "@/constants/testIds";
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
import { categoryLabel } from "@/lib/categories";

import OnBehalfNote from "@/components/collab/OnBehalfNote";
import RevisionAllowance from "@/components/collab/RevisionAllowance";

const STATE_META = {
    applied: {
        label: "With WeAre",
        tone: "bg-muted text-muted-foreground border-input",
        note: "Our team is verifying this applicant. You'll see them once they're through.",
    },
    verified: {
        label: "Waiting on you",
        tone: "bg-primary/15 text-primary border-primary/40",
        note: "Verified by our team. Your call.",
    },
    accepted: {
        label: "Accepted",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
        note: "Confirmed. We'll agree the fee and book the slot.",
    },
    commercial_agreed: {
        label: "Fee agreed",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    slot_booked: {
        label: "Slot booked",
        tone: "bg-state-progress-wash text-state-progress border-state-progress/30",
    },
    attended: {
        label: "Shoot done",
        tone: "bg-state-done-wash text-state-done border-state-done/30",
        note: "Waiting on the creator to publish and submit links.",
    },
    // The delivery half, in the brand's words: it is the brand (or us) who
    // sends it, so the confirmed address is the brand's cue.
    address_confirmed: {
        label: "Ready to send",
        tone: "bg-primary/15 text-primary border-primary/40",
        note: "The creator confirmed their address. Send it and record the tracking.",
    },
    dispatched: {
        label: "On its way",
        tone: "bg-state-progress-wash text-state-progress border-state-progress/30",
        note: "Sent. Waiting on the creator to confirm it arrived.",
    },
    received: {
        label: "Delivered",
        tone: "bg-state-done-wash text-state-done border-state-done/30",
        note: "It arrived. Waiting on the creator to shoot and submit.",
    },
    draft_submitted: {
        label: "Review draft",
        tone: "bg-primary/15 text-primary border-primary/40",
        note: "A draft is in. Approve it, or send it back with a note — nothing is public yet.",
    },
    draft_approved: {
        label: "Draft approved",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
        note: "Approved. The creator is publishing it now.",
    },
    content_submitted: {
        label: "Review content",
        tone: "bg-primary/15 text-primary border-primary/40",
        note: "Content is in. Approve it or ask for a change.",
    },
    content_approved: {
        label: "Approved",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
        // True of both kinds of brief: a paid one goes to payment, a barter
        // one is closed out. "Payment is being processed" was the line, and
        // on a barter brief there is no payment.
        note: "Approved. We handle the rest from here.",
    },
    in_payment: {
        label: "In payment",
        tone: "bg-state-approved-wash text-state-approved border-state-approved/30",
    },
    closed: {
        label: "Complete",
        tone: "bg-muted text-muted-foreground border-input",
    },
    declined: {
        label: "Declined",
        tone: "bg-muted text-muted-foreground border-input",
    },
    cancelled: {
        label: "Cancelled",
        tone: "bg-state-rejected-wash text-state-rejected/80 border-state-rejected/25",
    },
};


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

const StatePill = ({ state }) => {
    const meta = STATE_META[state] || {
        label: state,
        tone: "bg-muted text-muted-foreground border-input",
    };
    return (
        <span
            data-testid={`applicant-state-${state}`}
            className={
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-label " +
                meta.tone
            }
        >
            {meta.label}
        </span>
    );
};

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
                className="max-w-md rounded-md border border-border bg-card grain-surface"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary">
                        Accept creator
                    </p>
                    <DialogTitle className="mt-3 font-bold text-h3 leading-tight">
                        {applicant?.creator?.name}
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
                                className="h-11 border-border bg-background/60 pl-9 focus-visible:ring-primary"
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
                            className="mt-2 border-border bg-background/60 focus-visible:ring-primary"
                            placeholder="e.g. Accepting at our ceiling for this brief."
                        />
                    </div>

                    {over != null && (
                        <p
                            data-testid="accept-over-budget"
                            className="rounded-md border border-state-rejected/25 bg-state-rejected-wash px-3 py-2 text-meta text-state-rejected"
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
                                className="rounded-full border-input bg-transparent hover:bg-muted"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            data-testid="accept-confirm-btn"
                            disabled={busy || over != null}
                            className="rounded-full bg-state-approved/90 text-primary-foreground hover:bg-state-approved"
                        >
                            {busy ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Accepting…
                                </>
                            ) : (
                                <>
                                    <Check className="mr-2 h-4 w-4" />
                                    Accept creator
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
                className="max-w-md rounded-md border border-border bg-card grain-surface"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary">
                        {kicker}
                    </p>
                    <DialogTitle className="mt-3 font-bold text-h3 leading-tight">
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
                            className="mt-2 border-border bg-background/60 focus-visible:ring-primary"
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
                                className="rounded-full border-input bg-transparent hover:bg-muted"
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
                                    ? "rounded-full border border-state-rejected/40 bg-transparent text-state-rejected hover:bg-state-rejected-wash"
                                    : "rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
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

const ApplicantCard = ({
    applicant: a,
    travelOnly = false,
    budget,
    budgetBlock,
    busy,
    onAccept,
    onDecline,
    onApprove,
    onRequestChanges,
    onAcceptPartial,
    onChanged,
}) => {
    const meta = STATE_META[a.state] || {};
    const c = a.creator || {};
    const overBudget =
        typeof budget === "number" &&
        typeof a.quoted_rate === "number" &&
        a.quoted_rate > budget;

    return (
        <li
            data-testid={`applicant-row-${a.id}`}
            className="flex flex-col gap-5 px-5 py-6 md:px-6"
        >
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-3">
                        {c.profile_image_url && (
                            <img
                                src={mediaUrl(c.profile_image_url)}
                                alt=""
                                data-testid={`applicant-photo-${a.id}`}
                                className="aspect-square h-10 w-10 flex-none rounded-full border border-border object-cover"
                            />
                        )}
                        {/* The name is the way in to the application's own
                            page — the board answers "who applied", that screen
                            answers "what do I do about this one". */}
                        <Link
                            to={`/brand/applications/${a.id}`}
                            data-testid={`applicant-open-${a.id}`}
                            className="font-bold text-h3 leading-tight transition-colors duration-200 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        >
                            {c.name || "Creator"}
                        </Link>
                        <StatePill state={a.state} />
                        {a.reference && (
                            <span
                                data-testid={`applicant-reference-${a.id}`}
                                className="rounded-md border border-border px-2 py-0.5 text-label tabular-nums text-muted-foreground"
                            >
                                {a.reference}
                            </span>
                        )}
                    </div>

                    {/* **Why this creator**, from the tags: what they post
                        about, the language and the neighbourhood that match
                        this brief's confirmed tags. Absent when nothing
                        matched — a reason with nothing in it is no reason. */}
                    {a.match?.why ? (
                        <p data-testid={`applicant-why-${a.id}`} className="mt-2 text-meta text-muted-foreground">
                            <span className="font-medium text-foreground">Why this creator:</span> {a.match.why}
                        </p>
                    ) : null}

                    {/* The same eight stages the creator and the admin read,
                        so a phone call between the three of them is about one
                        picture. */}
                    <ProcessFlow process={a.process} className="mt-4" />

                    {/* **Frozen, said where the buttons are.** The row
                        carried `dispute` and `takedown` and the board drew
                        neither, so a brand pressed Approve on a frozen row and
                        met the 409. The flags below already read false; this
                        is the reason. Raising and answering happen on the
                        application's own page, so no actions here. */}
                    <div className="mt-3 space-y-3 empty:mt-0">
                        <DisputePanel collaborationId={a.id} dispute={a.dispute} />
                        <TakedownPanel collaborationId={a.id} takedown={a.takedown} />
                    </div>

                    {/* What the row already knew and never said: how long it
                        has waited against our target, why the last booked
                        time was turned down, and where the money is. */}
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
                        <AgeBadge ageing={a.ageing} testid={`applicant-ageing-${a.id}`} />
                        {a.payment && (
                            <span data-testid={`applicant-payment-${a.id}`}>
                                {PAYMENT_WORDS[a.payment.state] || a.payment.state}
                                {a.payment.brand_invoice_state
                                    ? ` · invoice ${INVOICE_WORDS[a.payment.brand_invoice_state] || a.payment.brand_invoice_state}`
                                    : ""}
                            </span>
                        )}
                    </div>
                    {a.slot_declined_reason && (
                        <p
                            data-testid={`applicant-slot-declined-${a.id}`}
                            className="mt-2 text-meta text-muted-foreground"
                        >
                            Last booked time declined: {a.slot_declined_reason}
                        </p>
                    )}
                    {a.reschedule_reason && (
                        <p
                            data-testid={`applicant-reschedule-reason-${a.id}`}
                            className="mt-2 text-meta text-muted-foreground"
                        >
                            Booking moved: {a.reschedule_reason}
                        </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-meta text-muted-foreground">
                        {c.instagram_handle && (
                            <a
                                href={
                                    c.instagram_profile_url ||
                                    `https://instagram.com/${c.instagram_handle}`
                                }
                                target="_blank"
                                rel="noreferrer"
                                data-testid={`applicant-ig-${a.id}`}
                                className="inline-flex items-center gap-1.5 transition-colors duration-200 hover:text-primary"
                            >
                                <Instagram className="h-3.5 w-3.5" />@{c.instagram_handle}
                                <ExternalLink className="h-3 w-3" />
                            </a>
                        )}
                        {typeof c.follower_count === "number" && (
                            <span className="inline-flex items-center gap-1.5">
                                <Users className="h-3.5 w-3.5" />
                                {formatCompact(c.follower_count)} followers
                            </span>
                        )}
                        {c.city && (
                            <span className="inline-flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5" />
                                {c.city}
                            </span>
                        )}
                        <span className="text-muted-foreground/70">
                            Applied {formatDate(a.applied_at)}
                        </span>
                    </div>

                    {c.niches?.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            {c.niches.map((n) => (
                                <span
                                    key={n}
                                    className="rounded-full bg-primary/10 px-2.5 py-1 text-label text-primary"
                                >
                                    {n}
                                </span>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex flex-row items-end gap-6 md:flex-col md:items-end md:gap-2">
                    <div className="md:text-right">
                        <div className="text-label text-muted-foreground">
                            {travelOnly
                                ? "Travel allowance"
                                : a.agreed_amount != null
                                  ? "Agreed"
                                  : "They quoted"}
                        </div>
                        <div className="mt-1 flex items-baseline font-bold text-h2">
                            <IndianRupee className="h-5 w-5 text-primary" />
                            {formatRupees(a.agreed_amount ?? a.quoted_rate)}
                        </div>
                        {overBudget && a.agreed_amount == null && (
                            <div
                                data-testid={`applicant-over-budget-${a.id}`}
                                className="mt-1 text-label text-state-pending"
                            >
                                ₹{formatRupees(a.quoted_rate - budget)} over budget
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {a.pitch && (
                <blockquote
                    data-testid={`applicant-pitch-${a.id}`}
                    className="border-l-2 border-primary/40 pl-4 text-body leading-relaxed text-foreground/85"
                >
                    {a.pitch}
                </blockquote>
            )}

            {/* Where the offline negotiation gets written down. This used to be
                a "contact unlocked" panel showing the creator's phone number and
                email; brands reach creators through the platform now, so what
                belongs here is the record of the conversation, not a way to
                start one off-platform. */}
            <WorkNotes
                collaborationId={a.id}
                agreedAmount={a.agreed_amount}
                quotedRate={a.quoted_rate}
            />

            {a.scheduled_at && (
                <div
                    data-testid={`applicant-slot-${a.id}`}
                    className="flex flex-wrap items-center gap-2 text-meta text-state-progress"
                >
                    <Clock className="h-4 w-4" />
                    {formatDateTime(a.scheduled_at)}
                    {a.location_note && (
                        <span className="text-muted-foreground">· {a.location_note}</span>
                    )}
                </div>
            )}

            {a.content_urls?.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-label text-muted-foreground">
                        Submitted
                    </span>
                    {a.content_urls.map((u, i) => (
                        <a
                            key={u + i}
                            href={u}
                            target="_blank"
                            rel="noreferrer"
                            data-testid={`applicant-content-${a.id}-${i}`}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2.5 py-1 text-label text-primary transition-colors duration-200 hover:border-primary/40"
                        >
                            <LinkIcon className="h-3 w-3" />
                            Post {i + 1}
                            <ExternalLink className="h-3 w-3" />
                        </a>
                    ))}
                </div>
            )}

            {a.revision_note && (
                <p
                    data-testid={`applicant-revision-${a.id}`}
                    className="rounded-md border border-state-pending/25 bg-state-pending-wash px-4 py-3 text-meta text-state-pending"
                >
                    <span className="text-label">
                        You asked for
                    </span>
                    <br />
                    {a.revision_note}
                </p>
            )}

            {/* A step WeAre took for somebody on this row — the brand's
                own included, so an acceptance the brand did not make never
                reads as one it did. */}
            <OnBehalfNote onBehalf={a.on_behalf} testid={`applicant-on-behalf-${a.id}`} />

            {a.exit_reason && (
                <p className="text-meta text-muted-foreground">
                    Reason given: {a.exit_reason}
                </p>
            )}

            {meta.note && !a.can_accept && !a.can_review_content && (
                <p className="text-meta text-muted-foreground">{meta.note}</p>
            )}

            {/* The agreed rounds of changes, beside the button that spends
                one. Nothing on a collaboration taken on before the cap. */}
            {a.can_review_content && (
                <RevisionAllowance
                    collabId={a.id}
                    revisions={a.revisions}
                    canRequestExtra={a.can_request_extra_revision}
                    onChanged={onChanged}
                />
            )}

            {/* Actions */}
            {(a.can_accept || a.can_decline || a.can_review_content) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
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
                            className="rounded-full bg-state-approved/90 text-primary-foreground hover:bg-state-approved"
                        >
                            <Check className="mr-1.5 h-4 w-4" />
                            Accept
                        </Button>
                    )}
                    {a.can_accept && budgetBlock?.exhausted && (
                        <p
                            data-testid={`applicant-budget-exhausted-${a.id}`}
                            className="w-full text-meta text-state-rejected"
                        >
                            This brief&apos;s budget is fully committed, so Accept is off until
                            a place frees up or we raise the budget with you.
                        </p>
                    )}
                    {/* What arrived against what was asked, when anybody has
                        counted. Absent on a brief with no structured ask and
                        on one nobody counted — unknown, not complete. */}
                    {a.shortfall && (
                        <Shortfall
                            shortfall={a.shortfall}
                            testid={SHORTFALL.block(a.id)}
                            className="w-full"
                        />
                    )}
                    {a.can_review_content && (
                        <>
                            <Button
                                data-testid={`applicant-approve-btn-${a.id}`}
                                disabled={busy}
                                onClick={() => onApprove(a)}
                                className="rounded-full bg-state-approved/90 text-primary-foreground hover:bg-state-approved"
                            >
                                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                                Approve content
                            </Button>
                            <Button
                                data-testid={`applicant-changes-btn-${a.id}`}
                                disabled={busy || Boolean(a.revisions?.exhausted)}
                                variant="outline"
                                onClick={() => onRequestChanges(a)}
                                className="rounded-full border-input bg-transparent hover:bg-muted"
                            >
                                <MessageSquare className="mr-1.5 h-4 w-4" />
                                Ask for a change
                            </Button>
                            {/* **The third answer, which did not exist.** Two
                                of three stories delivered was neither
                                complete nor failed, so it got settled over
                                WhatsApp with a number nobody wrote down.
                                Absent on a brief with no counted ask — there
                                is nothing to be short of. */}
                            {a.can_accept_partial && (
                                <Button
                                    data-testid={SHORTFALL.open}
                                    disabled={busy}
                                    variant="outline"
                                    onClick={() => onAcceptPartial(a)}
                                    className="rounded-full border-state-pending/40 bg-transparent text-state-pending hover:bg-state-pending-wash"
                                >
                                    <PackageOpen className="mr-1.5 h-4 w-4" />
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
                            className="rounded-full border-state-rejected/40 bg-transparent text-state-rejected hover:bg-state-rejected-wash hover:text-state-rejected"
                        >
                            <X className="mr-1.5 h-4 w-4" />
                            Decline
                        </Button>
                    )}
                </div>
            )}
        </li>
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
            <p className="text-label text-muted-foreground">
                Invited, waiting to hear back
                <span className="ml-2 text-primary">{rows.length}</span>
            </p>
            <ul className="mt-3 divide-y divide-divider rounded-md border border-border bg-card">
                {rows.map((i) => (
                    <li
                        key={i.invitation_id}
                        data-testid={`applicants-invited-${i.invitation_id}`}
                        className="flex flex-col gap-2 px-5 py-4 md:flex-row md:items-center md:gap-6"
                    >
                        <span className="min-w-0 flex-1 truncate text-meta">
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
    { key: "awaiting_you", label: "Waiting on you", states: ["verified"] },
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
            "draft_approved",
            "content_approved",
            "in_payment",
        ],
    },
    { key: "with_weare", label: "With WeAre", states: ["applied"] },
    { key: "closed", label: "Closed", states: ["closed", "declined", "cancelled"] },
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
    const applicants = useMemo(() => data?.applicants || [], [data]);
    const counts = useMemo(() => {
        const out = {};
        for (const f of FILTERS) {
            out[f.key] = f.states
                ? applicants.filter((a) => f.states.includes(a.state)).length
                : applicants.length;
        }
        return out;
    }, [applicants]);

    const visible = useMemo(() => {
        const f = FILTERS.find((x) => x.key === filter);
        if (!f || !f.states) return applicants;
        return applicants.filter((a) => f.states.includes(a.state));
    }, [applicants, filter]);

    if (!data && !error) {
        // The masthead, the tab row and three applicant rows, at the sizes the
        // real ones occupy — so the page fills in rather than jumping into
        // place.
        return (
            <div className="min-h-screen bg-background grain-page">
                <Navbar />
                <main className="mx-auto max-w-5xl px-6 py-12 md:py-16">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="mt-6 h-11 w-3/4 max-w-lg" />
                    <div className="mt-5 flex flex-wrap gap-5">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-4 w-24" />
                    </div>
                    <div className="mt-10 flex flex-wrap gap-2 border-b border-border pb-5">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <Skeleton key={i} className="h-8 w-28 rounded-full" />
                        ))}
                    </div>
                    <div className="mt-8">
                        <ApplicantListSkeleton rows={3} testid="applicants-skeleton" />
                    </div>
                </main>
            </div>
        );
    }

    if (error && !data) {
        return (
            <div className="min-h-screen bg-background grain-page">
                <Navbar />
                <div className="mx-auto max-w-2xl px-6 py-24 text-center">
                    <p className="font-bold text-h2">Campaign not found</p>
                    <p className="mt-4 text-meta text-muted-foreground">{error}</p>
                    <Button
                        onClick={() => navigate("/dashboard")}
                        className="mt-8 rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                    >
                        Back to dashboard
                    </Button>
                </div>
            </div>
        );
    }

    const campaign = data.campaign;
    const totals = data.totals || {};

    return (
        <div
            data-testid="brand-applicants-page"
            className="min-h-screen bg-background text-foreground grain-page"
        >
            <Navbar />
            <main className="mx-auto max-w-5xl px-6 py-12 md:py-16">
                <Link
                    to="/dashboard"
                    data-testid="applicants-back-link"
                    className="-my-2 inline-flex min-h-[2.75rem] items-center gap-1.5 py-2 text-label text-muted-foreground transition-colors duration-200 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background md:my-0 md:min-h-0 md:py-0"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Your campaigns
                </Link>

                <p className="mt-6 text-label text-primary">
                    Applicants
                </p>
                <h1
                    data-testid="applicants-campaign-title"
                    className="app-title mt-3 max-w-3xl"
                >
                    {campaign.title}
                </h1>
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-meta text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                        {isBarter(campaign) ? (
                            "Barter"
                        ) : (
                            <>
                                <IndianRupee className="h-3.5 w-3.5" />
                                {formatCompensation(campaign).amount ?? "\u2014"} per creator
                                {formatCompensation(campaign).suffix
                                    ? ` \u00b7 ${formatCompensation(campaign).suffix}`
                                    : ""}
                            </>
                        )}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" />
                        {campaign.filled_slots} of {campaign.creators_needed} confirmed
                    </span>
                    {campaign.area && <span>{campaign.area}</span>}
                    {campaign.category && (
                        <span>{categoryLabel(campaign.category)}</span>
                    )}
                </div>

                <ShareLink campaign={campaign} className="mt-5 min-h-[2.75rem]" />

                <CampaignStatusBar campaign={campaign} className="mt-6 max-w-3xl" />

                {/* **Above the decision, not beside it.** This is the board
                    with the Accept button on it, so what is left has to be
                    legible before somebody commits the next few thousand of
                    it — finding out afterwards, in a 409, is finding out too
                    late to have chosen differently. Absent on a brief with no
                    cap and on a barter one, where nothing draws down. */}
                {budgetApplies(campaign) && (
                    <BudgetMeter budget={campaign.budget} className="mt-8 max-w-xl" />
                )}

                {totals.awaiting_you > 0 && (
                    <div
                        data-testid="applicants-action-banner"
                        className="mt-8 flex items-start gap-3 rounded-md border border-primary/30 bg-primary/10 p-4 text-meta text-primary/90"
                    >
                        <Send className="mt-0.5 h-4 w-4 flex-none" />
                        <p>
                            {totals.awaiting_you}{" "}
                            {totals.awaiting_you === 1 ? "creator is" : "creators are"} verified
                            and waiting on your decision.
                            {campaign.spots_left > 0
                                ? ` You have ${campaign.spots_left} ${
                                      campaign.spots_left === 1 ? "spot" : "spots"
                                  } left.`
                                : " Your slots are full — declining someone frees one up."}
                        </p>
                    </div>
                )}

                {/* The tabs are this page's filter bar, and the count beside
                    them is the answer to "which list am I in". Both stay put:
                    a board you scroll through loses its heading immediately. */}
                <StickyBar
                    testid={STICKY_BAR.applicants}
                    bleed="-mx-6 px-6"
                    className="mt-10"
                >
                <div
                    data-testid="applicants-filters"
                    className="flex flex-wrap items-center gap-2"
                >
                    {FILTERS.map((f) => {
                        const active = filter === f.key;
                        const n = counts[f.key] || 0;
                        return (
                            <button
                                key={f.key}
                                type="button"
                                aria-pressed={active}
                                data-testid={`applicants-filter-${f.key}`}
                                onClick={() => setFilter(f.key)}
                                className={
                                    "inline-flex min-h-[2.75rem] items-center rounded-full border px-4 py-1.5 text-label transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background md:min-h-0 " +
                                    (active
                                        ? "border-primary bg-primary/10 text-primary"
                                        : "border-border bg-transparent text-muted-foreground hover:border-tint/30 hover:text-foreground")
                                }
                            >
                                {f.label}
                                <span className="ml-2 text-label opacity-70">{n}</span>
                            </button>
                        );
                    })}
                    <ResultCount
                        shown={visible.length}
                        total={applicants.length}
                        noun="applicant"
                        testid="applicants-count"
                        className="ml-auto"
                    />
                </div>
                </StickyBar>

                {/* The board itself. One applicant with an unexpected shape —
                    a null compensation, a state the pill doesn't know — used to
                    take the campaign header, the filters and the suggestions
                    panel down with it, on the one screen a brand uses to decide
                    who gets booked. */}
                <TagFilterBar value={tagFilters} onChange={setTagFilters} className="mt-6" />
                <SafeSection name="applicant-board" label="The applicant list couldn't load">
                <div className="mt-4 overflow-hidden rounded-md border border-border bg-card grain-surface">
                    {visible.length === 0 ? (
                        <ListEmptyState
                            Icon={Users}
                            testid="applicants-empty"
                            filtered={applicants.length > 0}
                            onClearFilters={() => setFilter("all")}
                            clearLabel="Show everyone"
                            emptyTitle="No applications yet."
                            // **Nobody here invites anybody.** This used to end
                            // "or invite creators yourself from the panel
                            // below", which was the one place on this screen
                            // still offering a button that has since gone —
                            // an empty state pointing at an affordance that
                            // is not there is worse than an empty state.
                            emptyBody="Our team is casting this brief now. Creators appear here once we have checked them and agreed their fee, which usually starts within a day of publishing."
                            filteredTitle="Nothing in this tab."
                            filteredBody="There is work in one of the others — the counts beside each tab say which."
                            className="border-0 bg-transparent"
                        />
                    ) : (
                        <ul className="divide-y divide-divider">
                            {visible.map((a) => (
                                <ApplicantCard
                                    key={a.id}
                                    applicant={a}
                                    travelOnly={isTravelOnly(campaign)}
                                    budget={isBarter(campaign) ? null : campaign.budget_per_creator}
                                    budgetBlock={budgetApplies(campaign) ? campaign.budget : null}
                                    busy={busyId === a.id}
                                    onAccept={(x) => setDialog({ kind: "accept", applicant: x })}
                                    onDecline={(x) => setDialog({ kind: "decline", applicant: x })}
                                    onApprove={(x) =>
                                        setDialog({ kind: "approve", applicant: x })
                                    }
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
                </div>
                </SafeSection>

                <SafeSection name="invited" label="Invitations couldn't load">
                    <InvitedStrip invited={data.invited} />
                </SafeSection>

                {/* **Under "who is on it", above "how do we fill it".** This is
                    the screen a brand opens while a campaign is running, and
                    "what has it done so far" belongs beside the roster it is
                    about rather than at the bottom under the panels about
                    filling a brief that is already filling. It renders nothing
                    until somebody has actually been taken on. */}
                {/* The full results dashboard — every post, how views built
                    up, who drove them — is its own page; this panel keeps the
                    comparison with earlier campaigns beside the roster. */}
                <div className="mt-12 flex justify-end">
                    <Link
                        to={`/brand/campaigns/${id}/results`}
                        data-testid="brand-campaign-results-link"
                        className="text-meta font-medium text-foreground underline underline-offset-4"
                    >
                        Open the results dashboard
                    </Link>
                </div>
                <SafeSection name="campaign-analytics" label="Results couldn't load">
                    <CampaignAnalytics campaignId={id} className="mt-4" />
                </SafeSection>

                {/* **The curated half stays; the asking half went.** Ranked
                    against this brief with the reasons shipped, which is what
                    makes it a shortlist rather than the directory it
                    replaced — a brand receiving curation is the offer. What
                    is gone is the Invite button beside each row: reaching out
                    to a creator is ours now, so the panel reads and we ask.
                    `canInvite` is what the page decides; the component never
                    works it out for itself. */}
                <SafeSection name="suggested-creators" label="Suggestions couldn't load">
                    <SuggestedCreators campaignId={id} canInvite={false} />
                </SafeSection>

                {/* **The saved lists are gone from this screen.** Their whole
                    purpose was inviting everybody on one in a single action,
                    so with the invite removed there is nothing left of the
                    panel — removed rather than left as a list of names with a
                    dead button, which is the directory this product does not
                    have. The lists themselves are untouched; WeAre invites
                    from them. */}

                {/* Creator questions on this campaign. The server 404s this
                    for a weare-run campaign — those threads are between the
                    creator and the WeAre team — and the panel vanishes, so
                    nothing here asks who runs it. Renders nothing until
                    somebody has asked. */}
                <SafeSection name="creator questions">
                    <QuestionThreadsPanel campaignId={id} className="mt-12" />
                </SafeSection>
            </main>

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
        </div>
    );
}
