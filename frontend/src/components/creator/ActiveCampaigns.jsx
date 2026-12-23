// Live collaborations — the part of this page that is actually work.
//
// One card per collaboration, carrying everything needed to turn up: where the
// creator is in the process, what they have to do next in words they'd use
// themselves, the manager's number as a link that dials, the venue, and the
// time. Nothing here is behind a tap, because half the time this is being read
// on a footpath outside the venue.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    CalendarClock,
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
    REVIEW_WINDOW as WINDOW_IDS,
} from "@/constants/testIds";
import ReviewWindowNote from "@/components/collab/ReviewWindowNote";
import NegotiationHistory from "@/components/collab/NegotiationHistory";
import {
    EmptyState,
    Money,
    SectionHead,
    formatDateTime,
    formatRupees,
} from "./shared";
import ProcessFlow from "@/components/application/ProcessFlow";
import Shortfall from "@/components/Shortfall";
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
// The tracker that used to live here — a six-stage rail with its own labels —
// is gone. It was the third copy of the lifecycle in this repository, and the
// three disagreed: a creator saw six stages, the console saw the raw twelve,
// and the brand saw neither. `ProcessFlow` is the one answer now, and the
// stages come from the server.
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
        <Icon className="mt-0.5 h-4 w-4 flex-none text-primary/80" />
        <span className="min-w-0 leading-relaxed">{children}</span>
    </div>
);

const ActiveCard = ({ collab, onBook, onSubmit, onDraft, onRefresh }) => {
    const still = useReducedMotion();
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
    const amount = collab.agreed_amount ?? collab.quoted_rate;

    const cancelSlot = async () => {
        setReleasing(true);
        try {
            await api.post(`/creator/collaborations/${collab.id}/cancel-slot`, {});
            notifySuccess("Slot released — pick another when you're ready");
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
                    ? "Address confirmed — we'll send it shortly"
                    : "Thanks — you can shoot whenever you're ready",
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
                    className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto"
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
                    className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {confirming === "received" ? "Confirming…" : "It arrived"}
                </Button>
            );
        }
        if (next.action === "book_slot") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    onClick={() => onBook(collab)}
                    className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    Pick your slot
                </Button>
            );
        }
        if (next.action === "submit_draft" || next.action === "resubmit_draft") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    onClick={() => onDraft(collab)}
                    className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {next.action === "resubmit_draft" ? "Replace your draft" : "Send your draft"}
                </Button>
            );
        }
        if (next.action === "submit_content" || next.action === "resubmit_content") {
            return (
                <Button
                    data-testid={IDS.primary(collab.id)}
                    onClick={() => onSubmit(collab)}
                    className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto"
                >
                    <Icon className="mr-2 h-4 w-4" />
                    {/* **"Upload your content link" is a lie on a brief whose
                        ask is all stories** — there the link is dead before
                        anybody reads it and the screenshots are the delivery,
                        so the button says what is actually being asked for.
                        `link_optional` is the server's answer, like every
                        other flag on this card. */}
                    {next.action === "resubmit_content"
                        ? "Update what you delivered"
                        : collab.proof?.link_optional
                        ? "Send your screenshots"
                        : "Upload your content link"}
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
                    <Button className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto">
                        <MapPin className="mr-2 h-4 w-4" />
                        Get directions
                    </Button>
                </a>
            );
        }
        if (next.action === "add_payout_details") {
            return (
                <Link to="/onboarding/creator" data-testid={IDS.primary(collab.id)}>
                    <Button className="h-12 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover sm:w-auto">
                        <Icon className="mr-2 h-4 w-4" />
                        Add payout details
                    </Button>
                </Link>
            );
        }
        return null;
    })();

    return (
        <motion.li
            data-testid={IDS.card(collab.id)}
            whileHover={still ? undefined : { y: -2 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="overflow-hidden rounded-md border border-border bg-card transition-colors duration-200 hover:border-tint/30 grain-surface"
        >
            {/* A slim slice of the campaign's own cover, so a card of work
                reads as a place rather than a form. 16:5, not 16:9 — this is
                a work card and the tracker below it is the point. */}
            <CampaignCover
                campaign={{
                    id: collab.campaign_id,
                    cover_image_url: collab.cover_image_url,
                    brand_name: collab.brand_name,
                    title: collab.campaign_title,
                }}
                ratio="aspect-[16/5]"
                rounded="rounded-none"
                // aspect-ratio yields to max-height: on a phone the strip is
                // 16:5 of the card, on a desktop-width card it stops growing
                // at 11rem instead of becoming a 350px wall of tint.
                className="border-0 border-b md:max-h-44"
            />
            <div className="p-6 md:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                    <p className="flex items-center gap-2 text-label text-muted-foreground">
                        <BrandAvatar brand={collab} size="h-6 w-6" />
                        <span className="truncate">
                            {collab.brand_name || "Brand"}
                            {collab.area ? ` · ${collab.area}` : ""}
                        </span>
                    </p>
                    <Link
                        to={`/campaigns/${collab.campaign_id}`}
                        data-testid={IDS.title(collab.id)}
                        className="mt-2 block font-bold text-h3 leading-tight transition-colors duration-200 hover:text-primary"
                    >
                        {collab.campaign_title || "Untitled campaign"}
                    </Link>
                </div>
                {money.isBarter ? (
                    <span
                        data-testid={IDS.amount(collab.id)}
                        data-barter="true"
                        className="max-w-[14rem] text-right text-meta leading-snug text-muted-foreground"
                    >
                        {money.text}
                    </span>
                ) : (
                    <Money
                        symbolClass="h-4 w-4"
                        className="app-figure text-h3 leading-none"
                    >
                        <span data-testid={IDS.amount(collab.id)}>{formatRupees(amount)}</span>
                        {money.isTravel && (
                            <span className="ml-2 text-label font-normal text-muted-foreground">
                                travel allowance
                            </span>
                        )}
                    </Money>
                )}
            </div>

            {/* **The same eight stages the brand and the admin read.** This
                card used to draw its own six, which meant a creator asking
                "where is this" and a brand answering the same question were
                looking at two different pictures. The stages, the position and
                the next line all come from the server — in the creator's
                voice, because the server knows who asked. */}
            <ProcessFlow process={collab.process} className="mt-6" />

            {/* **What arrived short, and why it was accepted anyway**, on the
                card of the person it is a judgement about. The shortfall was
                shipped on this row and drawn nowhere on it, so a creator found
                out from a smaller payment than they expected. Only when it
                actually was partial — an ordinary approval says nothing. */}
            {/* The rounds of changes agreed, "1 of 2 used" — and, when the
                reviewer has asked for one more, the creator's two answers. */}
            <RevisionAllowance
                collabId={collab.id}
                revisions={collab.revisions}
                canAnswer={collab.can_answer_extra_revision}
                onChanged={onRefresh}
                className="mt-5"
            />

            {collab.partial_delivery && (
                <Shortfall
                    shortfall={collab.shortfall}
                    note={collab.partial_note}
                    testid={IDS.shortfall(collab.id)}
                    className="mt-5"
                />
            )}

            {/* **The creator sees both, and sees them first.** A freeze on
                their own payment and a request to pull their own post are the
                two things they would otherwise learn about from a payment that
                never arrived. Both render nothing when there is neither
                anything to say nor anything to offer, and what they may do
                comes off the row rather than being worked out here. */}
            <div className="mt-5 space-y-3 empty:mt-0">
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
                />

            </div>

            {/* The card's own next-action line stays where the server has
                nothing more specific to say — it knows about slots, venues and
                drafts that the generic flow does not. */}
            {next.label && !collab.process?.next_action && (
                <p
                    data-testid={IDS.nextAction(collab.id)}
                    className={
                        "mt-6 rounded-md border px-4 py-3 text-body leading-relaxed " +
                        (next.waiting_on === "you"
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-background/60 text-muted-foreground")
                    }
                >
                    {next.label}
                </p>
            )}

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
                className="mt-5"
            />

            {(collab.slot_starts_at || collab.venue?.address || collab.manager?.name) && (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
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
                                    className="underline underline-offset-4 transition-colors duration-200 hover:text-primary"
                                >
                                    {collab.manager.name} · {collab.manager.phone}
                                </a>
                            ) : (
                                <>{collab.manager.name} · no number on file</>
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
                    className="mt-5 text-meta leading-relaxed text-muted-foreground"
                >
                    Your booking was moved
                    {collab.rescheduled_at ? ` on ${formatDateTime(collab.rescheduled_at)}` : ""}:{" "}
                    {collab.reschedule_reason}
                </p>
            )}

            {(action || collab.can_cancel_slot || collab.cancel_blocked_reason) && (
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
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
                            className="inline-flex min-h-[3rem] items-center justify-start gap-2 self-start text-meta text-muted-foreground transition-colors duration-200 hover:text-primary disabled:opacity-50"
                        >
                            {releasing && <Loader2 className="h-4 w-4 animate-spin" />}
                            {/* Up to the cutoff. The server refuses inside it and
                                says so, rather than us guessing at the clock. */}
                            Can't make it? Release this slot
                            {/* How many of their moves are left, from the
                                same numbers the cap is checked against. */}
                            {collab.reschedule_limit > 0 && (
                                <span
                                    data-testid={IDS.moves(collab.id)}
                                    className="text-muted-foreground/80"
                                >
                                    ({collab.reschedule_count} of {collab.reschedule_limit} moves used)
                                </span>
                            )}
                        </button>
                    )}
                </div>
            )}

            {/* **Everything to consult, below the one thing to do.** The
                brief, the dates, the draft record and how the fee was
                agreed are all worth having on this card and none of them
                is an action — measured on a phone they stood between the
                tracker and the button, which is how a card of live work
                came to be taller than the screen. */}
            <div className="mt-5 space-y-3 empty:mt-0">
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
                {/* **The checklist, while there is still time to act on it.**
                    A creator's only surface for one of their applications is
                    this card, so a checklist that lived on the reviewer's
                    screen alone would reach them at draft review — which is
                    after the shoot, when the fix is a reshoot. */}
                <BriefChecklist
                    details={collab.brief_details}
                    title="What this brief asks for"
                />

                {/* **The date, once the work has been approved.** The brief
                    said "within N days" and that was the right shape there;
                    by the time somebody has delivered, the useful thing is a
                    day they can hold us to. Absent on every row that has not
                    reached approval — the server decides, as everywhere on
                    this card. */}
                <PayoutDue dueAt={collab.payout_due_at} className="mt-4" />

                {/* **What they sent, and what became of it.** `draft` was on
                    the row with the submission time, the file or link, the
                    count of send-backs and the approval date — and the card
                    drew only the review deadline, so a creator could not
                    check which version was in front of the reviewer. */}
                {collab.draft?.submitted_at && (
                    <div
                        data-testid={DRAFT_IDS.block(collab.id)}
                        className="rounded-md border border-border bg-background/60 px-4 py-3 text-meta leading-relaxed text-muted-foreground"
                    >
                        <p className="text-foreground">
                            Draft sent {formatDateTime(collab.draft.submitted_at)}
                            {collab.draft.kind === "link" && collab.draft.draft_url ? (
                                <>
                                    {" · "}
                                    <a
                                        href={collab.draft.draft_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="underline underline-offset-4"
                                    >
                                        the link you sent
                                    </a>
                                </>
                            ) : collab.draft.original_name ? (
                                ` · ${collab.draft.original_name}`
                            ) : null}
                        </p>
                        <p className="mt-1">
                            {collab.draft.revision_count > 0
                                ? `Sent back ${collab.draft.revision_count} time${collab.draft.revision_count === 1 ? "" : "s"}`
                                : "Not sent back"}
                            {collab.draft.approved_at
                                ? ` · approved ${formatDateTime(collab.draft.approved_at)}`
                                : ""}
                        </p>
                    </div>
                )}

                {/* When the draft goes through if nobody answers. The
                    creator is the party waiting, so the date is theirs. */}
                <ReviewWindowNote
                    reviewWindow={collab.draft?.review_window}
                    testid={WINDOW_IDS.creatorNote(collab.id)}
                />

                {/* **How the fee got here**, in their own card — the one
                    surface a creator has for one of their applications. */}
                {collab.negotiation?.entries?.length > 0 && (
                    <div>
                        <p className="mb-3 text-label text-muted-foreground">
                            How the fee was agreed
                        </p>
                        <NegotiationHistory negotiation={collab.negotiation} compact />
                    </div>
                )}
            </div>
            </div>
        </motion.li>
    );
};

// ---------------------------------------------------------------------------

export default function ActiveCampaigns({ collaborations, onRefresh }) {
    const [booking, setBooking] = useState(null);
    const [submitting, setSubmitting] = useState(null);
    const [drafting, setDrafting] = useState(null);
    const rows = collaborations || [];

    return (
        <>
            <SectionHead
                kicker="Live right now"
                title="What you're working on."
                aside={
                    rows.length > 0 && (
                        <span
                            data-testid={IDS.count}
                            className="text-meta text-muted-foreground"
                        >
                            {rows.length} {rows.length === 1 ? "collaboration" : "collaborations"}
                        </span>
                    )
                }
            />

            <div className="mt-8">
                {rows.length === 0 ? (
                    <EmptyState
                        testid={IDS.empty}
                        Icon={Rocket}
                        title="Nothing live yet."
                        action={
                            <Link to="/campaigns" className="mt-2">
                                <Button className="h-12 rounded-full bg-primary text-primary-foreground hover:bg-primary-hover">
                                    Find a campaign
                                </Button>
                            </Link>
                        }
                    >
                        The moment a brand takes you on, the campaign shows up here
                        with the venue, the time and who to call.
                    </EmptyState>
                ) : (
                    <ul data-testid={IDS.list} className="space-y-4">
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
            </div>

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
