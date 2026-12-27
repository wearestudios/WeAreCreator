// Live collaborations — the part of this page that is actually work.
//
// One card per collaboration, carrying everything needed to turn up: where the
// creator is in the process, what they have to do next in words they'd use
// themselves, the manager's number as a link that dials, the venue, and the
// time. None of that is behind a tap, because half the time this is being read
// on a footpath outside the venue; the brief and the history are.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    CalendarClock,
    ChevronDown,
    FileVideo,
    Loader2,
    MapPin,
    PackageCheck,
    Phone,
    Rocket,
    Send,
    Upload,
    Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import {
    CREATOR_ACTIVE as IDS,
    CREATOR_DRAFT_SUMMARY as DRAFT_IDS,
    CREATOR_WORK as WORK_IDS,
    REVIEW_WINDOW as WINDOW_IDS,
} from "@/constants/testIds";
import ReviewWindowNote from "@/components/collab/ReviewWindowNote";
import NegotiationHistory from "@/components/collab/NegotiationHistory";
import { EmptyState, formatDateTime } from "./shared";
import ProcessFlow from "@/components/application/ProcessFlow";
import Shortfall from "@/components/Shortfall";
import { hasBriefDetails } from "@/lib/briefDetails";
import { formatCollabMoney } from "@/lib/compensation";
import BrandAvatar from "@/components/BrandAvatar";
import CampaignCover from "@/components/CampaignCover";
import DisputePanel from "@/components/DisputePanel";
import TakedownPanel from "@/components/TakedownPanel";
import { TermsCard } from "@/components/campaign/CampaignTerms";
import BriefChecklist from "@/components/campaign/BriefChecklist";
import { PayoutDue } from "@/components/campaign/PayoutNote";
import OnBehalfNote from "@/components/collab/OnBehalfNote";
import SlotPicker from "./SlotPicker";
import SubmitContentDialog from "./SubmitContentDialog";
import SubmitDraftDialog from "./SubmitDraftDialog";

import RevisionAllowance from "@/components/collab/RevisionAllowance";
// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------

const ACTION_ICON = {
    book_slot: CalendarClock,
    // The delivery half. `await_dispatch` has no icon on purpose: it is the
    // one row where the creator's next action is to do nothing, and an icon
    // beside a button that is not there reads as a control that failed to
    // render.
    confirm_address: MapPin,
    confirm_received: PackageCheck,
    submit_draft: FileVideo,
    resubmit_draft: FileVideo,
    submit_content: Upload,
    resubmit_content: Send,
    add_payout_details: Wallet,
};

const Detail = ({ Icon, children, testid }) => (
    <div data-testid={testid} className="flex items-start gap-2 text-meta text-muted-foreground">
        <Icon className="mt-0.5 h-4 w-4 flex-none text-foreground" />
        <span className="min-w-0 leading-relaxed">{children}</span>
    </div>
);

const ActiveCard = ({ collab, onBook, onSubmit, onDraft, onRefresh }) => {
    const [more, setMore] = useState(false);
    const hasMore =
        hasBriefDetails(collab.brief_details) ||
        Boolean(collab.draft?.submitted_at) ||
        collab.negotiation?.entries?.length > 0 ||
        (!collab.dispute && collab.can_raise_dispute);
    const [releasing, setReleasing] = useState(false);
    const next = collab.next_action || {};
    const Icon = ACTION_ICON[next.action];
    // **Barter reads as barter.** This was `agreed_amount ?? quoted_rate`
    // with a rupee sign, and a barter collaboration has no agreed amount on
    // purpose — so the card printed the creator's own quote as if somebody
    // had agreed it, on a brief that pays a dinner.
    const money = formatCollabMoney({
        compensationType: collab.compensation_type,
        agreed: collab.agreed_amount,
        quoted: collab.quoted_rate,
        barterTerms: collab.barter_terms,
    });

    const cancelSlot = async () => {
        setReleasing(true);
        try {
            await api.post(`/creator/collaborations/${collab.id}/cancel-slot`, {});
            notifySuccess("Booking released. You can book another time");
            onRefresh?.();
        } catch (e) {
            notifyError(e);
        } finally {
            setReleasing(false);
        }
    };

    // **Two states, one pattern, and both are the creator's own.** Confirming
    // an address and confirming an arrival are POSTs with an optional note and
    // no form worth the name — a dialog for either would be two taps where one
    // does. Optimistic like every other mutation here: the row answers on the
    // frame of the click rather than after a round trip.
    const [confirming, setConfirming] = useState(null);
    const confirmDelivery = async (what) => {
        setConfirming(what);
        try {
            await api.post(
                `/creator/collaborations/${collab.id}/${
                    what === "address" ? "confirm-address" : "confirm-received"
                }`,
                {},
            );
            notifySuccess(
                what === "address"
                    ? "Address confirmed. We will send the parcel shortly"
                    : "Marked as received. You can start whenever you are ready",
            );
            onRefresh?.();
        } catch (e) {
            notifyError(e);
        } finally {
            setConfirming(null);
        }
    };

    const action = (() => {
        if (next.action === "confirm_address") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    disabled={confirming === "address"}
                    onClick={() => confirmDelivery("address")}
                    className="h-[3.25rem] w-full rounded-control text-body font-semibold"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {confirming === "address" ? "Confirming…" : "Confirm my address"}
                </Button>
            );
        }
        if (next.action === "confirm_received") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    disabled={confirming === "received"}
                    onClick={() => confirmDelivery("received")}
                    className="h-[3.25rem] w-full rounded-control text-body font-semibold"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {confirming === "received" ? "Confirming…" : "Mark as received"}
                </Button>
            );
        }
        if (next.action === "book_slot") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    onClick={() => onBook(collab)}
                    className="h-[3.25rem] w-full rounded-control text-body font-semibold"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    Book a time
                </Button>
            );
        }
        if (next.action === "submit_draft" || next.action === "resubmit_draft") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    onClick={() => onDraft(collab)}
                    className="h-[3.25rem] w-full rounded-control text-body font-semibold"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {next.action === "resubmit_draft" ? "Replace draft" : "Submit draft"}
                </Button>
            );
        }
        if (next.action === "submit_content" || next.action === "resubmit_content") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    onClick={() => onSubmit(collab)}
                    className="h-[3.25rem] w-full rounded-control text-body font-semibold"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {/* **"Send your work" is a lie on a brief whose
                        ask is all stories** — there the link is dead before
                        anybody reads it and the screenshots are the delivery,
                        so the button says what is actually being asked for.
                        `link_optional` is the server's answer, like every
                        other flag on this card. */}
                    {next.action === "resubmit_content"
                        ? "Update submitted links"
                        : collab.proof?.link_optional
                          ? "Submit screenshots"
                          : "Submit content"}
                </Button>
            );
        }
        if (next.action === "attend" && collab.venue?.address) {
            // Standing on a footpath, "where exactly" is the only question
            // left, and it is one the phone can answer better than we can.
            return (
                <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(collab.venue.address)}`}
                    target="_blank"
                    rel="noreferrer"
                    data-testid={IDS.primary(collab.id)}
                >
                    <Button className="h-[3.25rem] w-full rounded-control text-body font-semibold">
                        <MapPin className="mr-2 h-4 w-4" />
                        Get directions
                    </Button>
                </a>
            );
        }
        if (next.action === "add_payout_details") {
            return (
                <Link to="/onboarding/creator" data-testid={IDS.primary(collab.id)}>
                    <Button className="h-[3.25rem] w-full rounded-control text-body font-semibold">
                        <Icon className="mr-2 h-4 w-4" />
                        Add payout details
                    </Button>
                </Link>
            );
        }
        return null;
    })();

    return (
        <li
            id={`job-${collab.id}`}
            data-testid={IDS.card(collab.id)}
            className="scroll-mt-24 rounded-xl border border-border bg-card p-4 md:p-6"
        >
            <div className="flex items-center gap-3.5">
                <span className="w-14 flex-none">
                    <CampaignCover
                        campaign={{
                            id: collab.campaign_id,
                            cover_image_url: collab.cover_image_url,
                            brand_name: collab.brand_name,
                            title: collab.campaign_title,
                        }}
                        ratio="aspect-square"
                        rounded="rounded-lg"
                        className="border-0"
                    />
                </span>
                <div className="min-w-0 flex-1">
                    <Link
                        to={`/campaigns/${collab.campaign_id}`}
                        data-testid={IDS.title(collab.id)}
                        className="app-name block hover:underline"
                    >
                        {collab.campaign_title || "Untitled campaign"}
                    </Link>
                    <p className="mt-1 flex items-center gap-2 text-meta text-muted-foreground">
                        <BrandAvatar brand={collab} size="h-5 w-5" />
                        <span className="truncate">
                            {collab.brand_name || "Brand"}
                            {collab.area ? `, ${collab.area}` : ""}
                        </span>
                    </p>
                    <p
                        data-testid={IDS.amount(collab.id)}
                        data-barter={money.isBarter ? "true" : undefined}
                        className="mt-1 text-meta font-semibold"
                    >
                        {money.text}
                    </p>
                </div>
            </div>

            <div className="mt-5 space-y-5">
                {/* **An open dispute is the situation and stays on top.**
                    The offer to raise one is not: it was 112px of "Raise a
                    dispute" above the button on every healthy card, so the
                    one thing the creator came to do sat under an invitation
                    to fall out with the brand. Same component, same props —
                    the row decides which side of the action it lands on. */}
                {collab.dispute && (
                    <DisputePanel
                        collaborationId={collab.id}
                        dispute={collab.dispute}
                        actions={{
                            can_raise_dispute: collab.can_raise_dispute,
                            can_withdraw_dispute: collab.can_withdraw_dispute,
                        }}
                        onChanged={onRefresh}
                    />
                )}
                <TakedownPanel
                    collaborationId={collab.id}
                    takedown={collab.takedown}
                    canRespond={Boolean(collab.can_respond_takedown)}
                    onChanged={onRefresh}
                />

                {/* The stages, the position and the next line all come from the
                    server, in the creator's voice, so the brand and the admin
                    read the same picture. */}
                <ProcessFlow process={collab.process} layout="steps" />

                {/* **The creator's copy of what was agreed, and their one
                    tap.** The shared application page is mounted at /admin,
                    /brand and /manager and at no creator route, so a terms
                    card that lived only there would be a card the one party
                    who has to accept it can never reach — the acceptance
                    would be an endpoint with no caller. This is their
                    surface. */}
                <TermsCard
                    terms={collab.terms}
                    collabId={collab.id}
                    canAccept={Boolean(collab.can_accept_terms)}
                    onAccepted={onRefresh}
                    toCreator
                />
                {/* **A step WeAre took for them, said on their own card.** A
                booking they did not make must never read as one they did —
                this is the one surface the creator has, and "slot booked"
                with no author is exactly the bare word the override is not
                allowed to leave behind. Renders nothing on every row they
                moved themselves. */}
                <OnBehalfNote
                    onBehalf={collab.on_behalf}
                    voice="you"
                    testid={IDS.onBehalf(collab.id)}
                />
                {/* The card's own next-action line stays where the server has
                nothing more specific to say — it knows about slots, venues and
                drafts that the generic flow does not. */}
                {next.label && !collab.process?.next_action && (
                    <p
                        data-testid={IDS.nextAction(collab.id)}
                        className={
                            "text-body leading-relaxed " +
                            (next.waiting_on === "you" ? "font-semibold" : "text-muted-foreground")
                        }
                    >
                        {next.label}
                    </p>
                )}
                {/* The rounds of changes agreed, "1 of 2 used" — and, when the
                reviewer has asked for one more, the creator's two answers. */}
                <RevisionAllowance
                    collabId={collab.id}
                    revisions={collab.revisions}
                    canAnswer={collab.can_answer_extra_revision}
                    onChanged={onRefresh}
                />
                {collab.partial_delivery && (
                    <Shortfall
                        shortfall={collab.shortfall}
                        note={collab.partial_note}
                        testid={IDS.shortfall(collab.id)}
                    />
                )}
                {(collab.slot_starts_at || collab.venue?.address || collab.manager?.name) && (
                    <div className="space-y-3 rounded-lg bg-muted p-4">
                        {collab.slot_starts_at && (
                            <Detail Icon={CalendarClock} testid={IDS.slotTime(collab.id)}>
                                {formatDateTime(collab.slot_starts_at)}
                            </Detail>
                        )}
                        {collab.venue?.address && (
                            <Detail Icon={MapPin} testid={IDS.venue(collab.id)}>
                                {collab.venue.address}
                                {collab.venue.instructions && (
                                    <span className="mt-1 block text-meta text-muted-foreground/80">
                                        {collab.venue.instructions}
                                    </span>
                                )}
                            </Detail>
                        )}
                        {collab.manager?.name && (
                            <Detail Icon={Phone} testid={IDS.manager(collab.id)}>
                                {collab.manager.phone ? (
                                    // Tap to call: standing outside a venue that
                                    // can't find your booking, this is the whole
                                    // reason the page is open.
                                    <a
                                        href={`tel:${collab.manager.phone.replace(/\s+/g, "")}`}
                                        data-testid={IDS.call(collab.id)}
                                        className="underline underline-offset-4 hover:text-muted-foreground"
                                    >
                                        {collab.manager.name}, {collab.manager.phone}
                                    </a>
                                ) : (
                                    <>{collab.manager.name} · no phone number on file</>
                                )}
                            </Detail>
                        )}
                    </div>
                )}
                {/* **Why the runner moved it**, on the card of the person whose
                day it is. Required at the move and read by nobody, so a
                creator found a different time here with no word about why. */}
                {collab.reschedule_reason && (
                    <p
                        data-testid={IDS.rescheduleReason(collab.id)}
                        className="text-meta leading-relaxed text-muted-foreground"
                    >
                        Your booking was rescheduled
                        {collab.rescheduled_at
                            ? ` on ${formatDateTime(collab.rescheduled_at)}`
                            : ""}
                        : {collab.reschedule_reason}
                    </p>
                )}
                {/* **The date, once the work has been approved.** The brief
                    said "within N days" and that was the right shape there;
                    by the time somebody has delivered, the useful thing is a
                    day they can hold us to. Absent on every row that has not
                    reached approval — the server decides, as everywhere on
                    this card. */}
                <PayoutDue dueAt={collab.payout_due_at} />
                {/* When the draft goes through if nobody answers. The
                    creator is the party waiting, so the date is theirs. */}
                <ReviewWindowNote
                    reviewWindow={collab.draft?.review_window}
                    testid={WINDOW_IDS.creatorNote(collab.id)}
                />
                {(action || collab.can_cancel_slot || collab.cancel_blocked_reason) && (
                    <div className="space-y-2">
                        {action}
                        {/* **Disabled with the reason, not offered and refused.**
                        Inside the cutoff, or past the reschedule cap, the
                        route answers 409 — so the server sends why instead. */}
                        {!collab.can_cancel_slot && collab.cancel_blocked_reason && (
                            <p
                                data-testid={IDS.cancelBlocked(collab.id)}
                                className="text-meta leading-relaxed text-muted-foreground"
                            >
                                {collab.cancel_blocked_reason}
                            </p>
                        )}
                        {collab.can_cancel_slot && (
                            <button
                                type="button"
                                data-testid={IDS.cancelSlot(collab.id)}
                                onClick={cancelSlot}
                                disabled={releasing}
                                className="inline-flex min-h-[2.75rem] items-center gap-2 text-left text-meta text-muted-foreground transition-colors duration-150 hover:underline disabled:opacity-50"
                            >
                                {releasing && <Loader2 className="h-4 w-4 animate-spin" />}
                                {/* Up to the cutoff. The server refuses inside it and
                                says so, rather than us guessing at the clock. */}
                                Release this booking
                                {/* How many of their moves are left, from the
                                same numbers the cap is checked against. */}
                                {collab.reschedule_limit > 0 && (
                                    <span
                                        data-testid={IDS.moves(collab.id)}
                                        className="text-muted-foreground/80"
                                    >
                                        ({collab.reschedule_count} of {collab.reschedule_limit}{" "}
                                        reschedules used)
                                    </span>
                                )}
                            </button>
                        )}
                    </div>
                )}

                {/* Everything to consult rather than act on: the brief, the
                    draft record, how the fee was agreed. */}
                {hasMore && (
                    <div className="border-t border-border pt-2">
                        <button
                            type="button"
                            data-testid={WORK_IDS.more(collab.id)}
                            aria-expanded={more}
                            onClick={() => setMore((v) => !v)}
                            className="flex min-h-[2.75rem] w-full items-center justify-between gap-3 text-body font-semibold"
                        >
                            More details
                            <ChevronDown
                                aria-hidden="true"
                                className={
                                    "h-5 w-5 flex-none transition-transform duration-150 " +
                                    (more ? "rotate-180" : "")
                                }
                            />
                        </button>
                        {more && (
                            <div className="space-y-4 pb-1 pt-3">
                                {/* **The checklist, while there is still time to act on it.**
                    A creator's only surface for one of their applications is
                    this card, so a checklist that lived on the reviewer's
                    screen alone would reach them at draft review — which is
                    after the shoot, when the fix is a reshoot. */}
                                <BriefChecklist
                                    details={collab.brief_details}
                                    title="Deliverables"
                                />
                                {/* **What they sent, and what became of it.** `draft` was on
                    the row with the submission time, the file or link, the
                    count of send-backs and the approval date — and the card
                    drew only the review deadline, so a creator could not
                    check which version was in front of the reviewer. */}
                                {collab.draft?.submitted_at && (
                                    <div
                                        data-testid={DRAFT_IDS.block(collab.id)}
                                        className="rounded-lg bg-muted px-4 py-3 text-meta leading-relaxed text-muted-foreground"
                                    >
                                        <p className="text-foreground">
                                            Draft submitted {formatDateTime(collab.draft.submitted_at)}
                                            {collab.draft.kind === "link" &&
                                            collab.draft.draft_url ? (
                                                <>
                                                    {" · "}
                                                    <a
                                                        href={collab.draft.draft_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="underline underline-offset-4"
                                                    >
                                                        the link you submitted
                                                    </a>
                                                </>
                                            ) : collab.draft.original_name ? (
                                                ` · ${collab.draft.original_name}`
                                            ) : null}
                                        </p>
                                        <p className="mt-1">
                                            {collab.draft.revision_count > 0
                                                ? `${collab.draft.revision_count} ${collab.draft.revision_count === 1 ? "round" : "rounds"} of changes requested`
                                                : "No changes requested"}
                                            {collab.draft.approved_at
                                                ? ` · approved ${formatDateTime(collab.draft.approved_at)}`
                                                : ""}
                                        </p>
                                    </div>
                                )}
                                {/* **How the fee got here**, in their own card — the one
                    surface a creator has for one of their applications. */}
                                {collab.negotiation?.entries?.length > 0 && (
                                    <div>
                                        <p className="mb-3 text-label text-muted-foreground">
                                            Fee history
                                        </p>
                                        <NegotiationHistory
                                            negotiation={collab.negotiation}
                                            compact
                                        />
                                    </div>
                                )}
                                {!collab.dispute && (
                                    <DisputePanel
                                        collaborationId={collab.id}
                                        dispute={collab.dispute}
                                        actions={{
                                            can_raise_dispute: collab.can_raise_dispute,
                                            can_withdraw_dispute: collab.can_withdraw_dispute,
                                        }}
                                        onChanged={onRefresh}
                                    />
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </li>
    );
};

// ---------------------------------------------------------------------------

const DIALOG_FOR = {
    book_slot: "book",
    submit_draft: "draft",
    resubmit_draft: "draft",
    submit_content: "submit",
    resubmit_content: "submit",
};

export default function ActiveCampaigns({ collaborations, onRefresh, openJob, onJobOpened }) {
    const [booking, setBooking] = useState(null);
    const [submitting, setSubmitting] = useState(null);
    const [drafting, setDrafting] = useState(null);
    const rows = collaborations || [];

    // Arriving from home on one job: straight into the thing it needs, or to
    // its card when there is nothing to fill in.
    useEffect(() => {
        if (!openJob) return;
        const row = (collaborations || []).find((c) => c.id === openJob);
        if (row) {
            const dialog =
                row.next_action?.waiting_on === "you" && DIALOG_FOR[row.next_action.action];
            if (dialog === "book") setBooking(row);
            else if (dialog === "draft") setDrafting(row);
            else if (dialog === "submit") setSubmitting(row);
            document.getElementById(`job-${row.id}`)?.scrollIntoView?.({ block: "start" });
        }
        onJobOpened?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openJob]);

    return (
        <>
            {rows.length === 0 ? (
                <EmptyState
                    testid={IDS.empty}
                    Icon={Rocket}
                    title="No active campaigns"
                    action={
                        <Link to="/campaigns" className="mt-2">
                            <Button className="h-12 rounded-control px-6 font-semibold">
                                Browse campaigns
                            </Button>
                        </Link>
                    }
                >
                    Campaigns you are accepted for appear here, with the venue, the time and your contact.
                </EmptyState>
            ) : (
                <ul data-testid={IDS.list} className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
                    {rows.map((c) => (
                        <ActiveCard
                            key={c.id}
                            collab={c}
                            onBook={setBooking}
                            onSubmit={setSubmitting}
                            onDraft={setDrafting}
                            onRefresh={onRefresh}
                        />
                    ))}
                </ul>
            )}

            <SlotPicker
                open={Boolean(booking)}
                onOpenChange={(v) => !v && setBooking(null)}
                collab={booking}
                onBooked={onRefresh}
            />
            <SubmitContentDialog
                open={Boolean(submitting)}
                onOpenChange={(v) => !v && setSubmitting(null)}
                collab={submitting}
                onSubmitted={onRefresh}
            />
            <SubmitDraftDialog
                open={Boolean(drafting)}
                onOpenChange={(v) => !v && setDrafting(null)}
                collab={drafting}
                onSubmitted={onRefresh}
            />
        </>
    );
}
