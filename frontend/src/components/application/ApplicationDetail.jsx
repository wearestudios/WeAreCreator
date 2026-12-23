// One application, on its own screen.
//
// Applications used to live inside the campaign view, as rows on a board — so
// deciding about one person meant reading a table, and the decision itself
// happened in a dialog with no room for the reasoning behind it. This is the
// same application given a page: where it stands, who it is, what the brief
// is, what it pays, what was said, and every action that is currently legal.
//
// **One component, two routes.** The admin opens it at /admin/applications/:id
// and the brand at /brand/applications/:id. That is deliberate: the two
// consoles previously read the same collaboration through different endpoints
// and described it differently — an approved application showed as approved to
// one and pending to the other. Sharing the component makes that class of bug
// impossible rather than merely fixed.
//
// Everything role-dependent is decided by the server and arrives in `actions`,
// so this file never asks "am I an admin"; it asks "may this be done".
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { formatCompensation, formatRupees, isBarter, isTravelOnly } from "@/lib/compensation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { DetailShell, Field, Section, Stat } from "@/components/admin/DetailPage";
import { BrandLink, CampaignLink, CreatorLink } from "@/components/admin/links";
import WorkNotes from "@/components/brand/WorkNotes";
import QuestionThread from "@/components/questions/QuestionThread";
import BrandAvatar from "@/components/BrandAvatar";
import BrandName from "@/components/BrandName";
import { Navbar } from "@/components/Navbar";
import { APPLICATION } from "@/constants/testIds";

import DraftReview from "./DraftReview";
import AgeBadge from "@/components/AgeBadge";
import Shortfall from "@/components/Shortfall";
import RateCollaboration from "@/components/RateCollaboration";
import DisputePanel from "@/components/DisputePanel";
import TakedownPanel from "@/components/TakedownPanel";
import BudgetMeter from "@/components/campaign/BudgetMeter";
import CircumventionReport from "@/components/application/CircumventionReport";
import { budgetApplies, budgetOf, formatMoney, overBudgetBy } from "@/lib/budget";
import { BUDGET } from "@/constants/testIds";
import {
    DisclosureChecks,
    DisclosureConfirmDialog,
    TermsCard,
} from "@/components/campaign/CampaignTerms";
import BriefChecklist from "@/components/campaign/BriefChecklist";
import PartialDeliveryDialog from "@/components/brand/PartialDeliveryDialog";
import { StoryProofReview } from "@/components/collab/StoryProof";
import OnBehalfNote from "@/components/collab/OnBehalfNote";
import { ReliabilityBadge, ReliabilityPanel } from "@/components/ReliabilityBadge";
import { RELIABILITY, SHORTFALL } from "@/constants/testIds";
import ProcessFlow from "./ProcessFlow";
import NegotiationHistory from "@/components/collab/NegotiationHistory";
import { NEGOTIATION } from "@/constants/testIds";
import { IST } from "@/lib/time";


import RevisionAllowance from "@/components/collab/RevisionAllowance";
/** "20 Aug, 7:00 pm" — a time somebody has to turn up at, so it carries one. */
const formatDateTime = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: IST,
    });
};

const formatDate = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });
};

/**
 * The fee field, which is three different controls depending on how the brief
 * pays. The server decides which via `amount_required` / `amount_locked` /
 * `amount_applies` — the client must not infer it from a budget, because a
 * barter brief keeps whatever budget it was posted with.
 */
function CommercialInput({ commercial, value, onChange, disabled }) {
    if (!commercial.amount_applies) {
        return (
            <p
                data-testid={APPLICATION.amountBarter}
                className="rounded-md border border-border bg-muted px-3 py-2 text-meta text-muted-foreground"
            >
                Barter — there's no amount to agree. A meal, a stay, a product.
            </p>
        );
    }
    if (commercial.amount_locked) {
        return (
            <div
                data-testid={APPLICATION.amountLocked}
                className="rounded-md border border-border bg-muted px-3 py-2"
            >
                <p className="text-meta">
                    ₹{formatRupees(commercial.locked_amount)}
                    {isTravelOnly(commercial) ? " travel allowance" : ""}
                </p>
                <p className="mt-1 text-meta text-muted-foreground">
                    Fixed by the brief — the same for every creator on this campaign, so
                    it isn't editable here.
                </p>
            </div>
        );
    }
    return (
        <div>
            <Input
                data-testid={APPLICATION.amountInput}
                type="number"
                inputMode="numeric"
                min="1"
                placeholder="What was agreed"
                value={value}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value)}
            />
            <p className="mt-1.5 text-meta text-muted-foreground">
                Negotiated offline. This is the figure the creator is paid and the one
                the invoice is built from, so it has to be the real one.
            </p>
        </div>
    );
}

export default function ApplicationDetail({
    backTo,
    backLabel,
    crumbs,
    // The cross-links go to /admin/* pages. A brand cannot open those, so on
    // the brand route the same facts render as plain text rather than as links
    // to a console they will be bounced out of.
    entityLinks = false,
    // The admin route renders inside the console shell, which already provides
    // the navbar and the <main> wrapper. The brand route stands on its own and
    // has to bring its own chrome, at the brand pages' width.
    standalone = false,
    // **Where the booking handshake is answered.** `_answer_slot_request` is
    // one implementation behind four routes — the brand's pair and the WeAre
    // manager's — because which of them answers depends on `execution_owner`,
    // and a booking that meant different things depending on who confirmed it
    // would not be a confirmation. The *route* differs by caller, so the route
    // is told rather than sniffed: this component still never asks what role
    // is looking, which is the rule it has always held.
    //
    // Only the slot pair takes it. Accept, decline and the agreed amount are
    // brand-owned transitions the server never offers a manager, so their
    // buttons do not render for one and their paths stay `/brand`.
    slotBase = "/brand",
}) {
    const { id } = useParams();
    const [app, setApp] = useState(null);
    const [error, setError] = useState("");
    const [notFound, setNotFound] = useState(false);
    const [busy, setBusy] = useState(null);
    // Held here rather than in the panel, because the panel is a branch inside
    // this component's render and a hook cannot live in one.
    const [dispatchCourier, setDispatchCourier] = useState("");
    const [dispatchTracking, setDispatchTracking] = useState("");
    // Which review dialog is open: "approve", "partial", "changes" or null.
    // One value rather than three booleans, so two cannot be open at once.
    const [reviewing, setReviewing] = useState(null);
    const [changesReason, setChangesReason] = useState("");
    const [amount, setAmount] = useState("");
    // Optional, and it lands in the fee history both sides read — so the box
    // says so, rather than somebody finding out from the creator.
    const [feeNote, setFeeNote] = useState("");
    // The reason a time was turned down. Required, because without it the
    // creator picks the same impossible slot again.
    const [decliningSlot, setDecliningSlot] = useState(false);
    const [slotReason, setSlotReason] = useState("");

    const load = useCallback(async () => {
        try {
            const { data } = await api.get(`/applications/${id}`);
            setApp(data);
            setError("");
            // Seed from whatever is already agreed so reopening the screen
            // doesn't present an empty box beside a settled number.
            if (data?.commercial?.agreed_amount != null) {
                setAmount(String(data.commercial.agreed_amount));
            }
        } catch (err) {
            if (err?.response?.status === 404) setNotFound(true);
            else setError(formatApiError(err));
        }
    }, [id]);

    useEffect(() => {
        setApp(null);
        setNotFound(false);
        setError("");
        load();
    }, [load]);

    /** Run one mutation, then refetch. Always refetch: the lifecycle, the
     *  available actions and the commercial all move together, and guessing
     *  the new shape locally is how a screen starts disagreeing with the API. */
    const act = useCallback(
        async (key, request, successMessage) => {
            setBusy(key);
            try {
                await request();
                notifySuccess(successMessage);
                await load();
            } catch (err) {
                notifyError(formatApiError(err));
            } finally {
                setBusy(null);
            }
        },
        [load],
    );

    const commercial = app?.commercial;
    const actions = app?.actions || {};

    // Approving the commercial is blocked client-side under exactly the
    // condition the server refuses, so the button explains itself rather than
    // producing a 422 the person has to read as a toast.
    const amountMissing = useMemo(
        () => Boolean(commercial?.amount_required) && !String(amount).trim(),
        [commercial, amount],
    );
    // A staff correction to a settled fee costs a note; the server says when.
    const noteMissing = Boolean(actions.fee_note_required) && feeNote.trim().length < 3;

    // **Labelled, not disabled.** The server is the one that refuses, and an
    // admin may legitimately go over with a reason — a button this screen had
    // greyed out would be a client deciding something the API is willing to
    // do. So it says what will happen and lets the press produce the answer.
    const overBudget = useMemo(
        () => overBudgetBy(budgetOf(app?.campaign), amount),
        [app, amount],
    );

    // One endpoint for both consoles. /brand/collaborations/{id}/agreed-amount
    // takes BRAND_ROLES *and* admin, records the figure and moves the
    // collaboration to commercial_agreed in one write — so the shared
    // component does not need to know which role is looking at it.
    const agreeCommercial = () =>
        act(
            "agree",
            () =>
                api
                    .post(`/brand/collaborations/${id}/agreed-amount`, {
                        // Omitted entirely for barter and for a locked fee: the
                        // server owns those numbers, and sending one back is
                        // how a stale form rewrites a commercial.
                        ...(commercial.amount_required
                            ? { agreed_amount: Number(amount) }
                            : {}),
                        ...(feeNote.trim() ? { note: feeNote.trim() } : {}),
                    })
                    // Cleared only once it is recorded: a failure keeps what
                    // was typed for the retry.
                    .then((res) => {
                        setFeeNote("");
                        return res;
                    }),
            "Amount recorded — it's the creator's move now",
        );

    const shell = (
        <DetailShell
            testid={APPLICATION.page}
            backTo={backTo}
            backLabel={backLabel}
            crumbs={crumbs}
            kicker={app?.reference ? `Application · ${app.reference}` : "Application"}
            title={app?.creator?.name || "Application"}
            subtitle={app ? app.campaign?.title : undefined}
            loading={!app && !error && !notFound}
            error={error}
            notFound={notFound}
            notFoundMessage="That application doesn't exist, or isn't yours to see."
        >
            {app && (
                <div className="mt-8 space-y-8">
                    {/* One process, eight stages, the same on all three
                        views of it. The server decides the stage and the
                        voice; see ProcessFlow. */}
                    <ProcessFlow process={app.lifecycle?.process} />

                    {/* How long this has been where it is, under the flow that
                        says where that is. The queue that opens onto this page
                        says "9 days over"; a detail page that said nothing is
                        one people stop trusting. It renders nothing on a state
                        with no clock — a finished collaboration, or one waiting
                        on a date rather than on a person. */}
                    <AgeBadge ageing={app.ageing} testid={APPLICATION.ageing} />

                    {/* **Above everything, because a freeze is the situation
                        rather than a section.** Somebody opening a frozen
                        collaboration and reading four panels before finding
                        out why nothing will move is somebody who opens a
                        support thread. Both panels decide what to offer from
                        the server's `actions` — the screen never asks what
                        role is looking, the same rule it holds everywhere
                        else — and both render nothing when there is neither
                        anything to say nor anything to offer. */}
                    <DisputePanel
                        collaborationId={id}
                        dispute={app.dispute}
                        actions={app.actions}
                        onChanged={load}
                    />
                    <TakedownPanel
                        collaborationId={id}
                        takedown={app.takedown}
                        canRequest={Boolean(app.actions?.can_request_takedown)}
                        onChanged={load}
                    />

                    {/* **What both sides agreed, and who confirmed the post
                        discloses.** Above the commercial block because it is
                        the record everything below it is measured against —
                        and the same card for all three parties, like the
                        dispute panel, because a mediation where each side
                        reads its own version of the terms is the argument
                        rather than the resolution.

                        `can_accept_terms` is decided server-side; this never
                        asks what role is looking. */}
                    <TermsCard
                        terms={app.terms}
                        collabId={id}
                        canAccept={Boolean(app.actions?.can_accept_terms)}
                        onAccepted={load}
                    />
                    <DisclosureChecks disclosure={app.disclosure} />

                    <Section id="commercial" title="Commercial">
                        <div
                            data-testid={APPLICATION.commercial}
                            className="grid gap-4 sm:grid-cols-3"
                        >
                            <Stat
                                testid={APPLICATION.commercialType}
                                label="Compensation"
                                value={
                                    formatCompensation(commercial, {
                                        per: "per creator",
                                    }).text
                                }
                            />
                            <Stat
                                testid={APPLICATION.commercialQuoted}
                                label="Creator quoted"
                                value={
                                    // A travel allowance is the brief's, not the
                                    // creator's, so there is no quote to show.
                                    commercial.quoted_rate != null && !isTravelOnly(commercial)
                                        ? `₹${formatRupees(commercial.quoted_rate)}`
                                        : "—"
                                }
                            />
                            <Stat
                                testid={APPLICATION.commercialAgreed}
                                label="Agreed"
                                highlight={commercial.agreed_amount != null}
                                value={
                                    commercial.agreed_amount != null
                                        ? `₹${formatRupees(commercial.agreed_amount)}`
                                        : isBarter(commercial)
                                          ? "Barter"
                                          : "Not yet"
                                }
                            />
                        </div>

                        {/* **What is left, where the fee is typed.** The
                            server sends it excluding this collaboration's own
                            figure, so somebody correcting an amount reads what
                            is available to them rather than a number their own
                            row is already inside. */}
                        {budgetApplies(app.campaign) && (
                            <BudgetMeter
                                budget={app.campaign.budget}
                                className="mt-6 max-w-md"
                                compact
                            />
                        )}

                        {actions.can_agree_commercial && (
                            <div className="mt-6 max-w-md space-y-3">
                                <CommercialInput
                                    commercial={commercial}
                                    value={amount}
                                    onChange={setAmount}
                                    disabled={busy === "agree"}
                                />
                                {/* Said before the button, not in the 409 it
                                    would otherwise produce. The shortfall is
                                    the actionable half — it is the difference
                                    between topping the brief up and agreeing a
                                    lower number. */}
                                <div>
                                    <Textarea
                                        data-testid={NEGOTIATION.feeNote}
                                        rows={2}
                                        maxLength={500}
                                        value={feeNote}
                                        disabled={busy === "agree"}
                                        onChange={(e) => setFeeNote(e.target.value)}
                                        placeholder={
                                            actions.fee_note_required
                                                ? "Why the fee is changing — required for a correction."
                                                : "Note (optional) — e.g. Agreed on the call, includes the reel."
                                        }
                                        className="border-border bg-background/60 focus-visible:ring-primary"
                                    />
                                    <p className="mt-1.5 text-xs text-muted-foreground">
                                        The creator and the brand both see this in the fee
                                        history below.
                                    </p>
                                </div>
                                {overBudget !== null && (
                                    <p
                                        data-testid={BUDGET.warning}
                                        className="text-meta text-state-pending"
                                    >
                                        That is {formatMoney(overBudget)} more than this
                                        brief has left. Raise the campaign budget, or agree
                                        a lower figure.
                                    </p>
                                )}
                                <Button
                                    data-testid={APPLICATION.agreeCommercial}
                                    onClick={agreeCommercial}
                                    disabled={busy === "agree" || amountMissing || noteMissing}
                                    className="min-h-[2.75rem] w-full sm:w-auto"
                                >
                                    {busy === "agree" && (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    )}
                                    Record and hand over to the creator
                                </Button>
                                {amountMissing && (
                                    <p
                                        data-testid={APPLICATION.amountError}
                                        className="text-meta text-state-pending"
                                    >
                                        This brief is negotiated, so it has no fee until
                                        somebody agrees one. Enter the amount to continue.
                                    </p>
                                )}
                            </div>
                        )}

                        {/* How the number got here, newest first. Renders
                            nothing until somebody has offered anything. */}
                        {app.negotiation?.entries?.length > 0 && (
                            <div className="mt-8">
                                <p className="mb-3 text-label text-muted-foreground">
                                    Fee history
                                </p>
                                <NegotiationHistory negotiation={app.negotiation} />
                            </div>
                        )}
                    </Section>

                    {/* **What they are like to work with, before deciding.**
                        The band comes on the creator block for everybody; the
                        counts behind it arrive only for staff, so this panel
                        is the record on an admin's screen and the badge alone
                        on a brand's — decided by what the server sent, never
                        by asking what role is looking. */}
                    <Section id="reliability" title="Track record">
                        <ReliabilityBadge
                            reliability={app.creator?.reliability}
                            testid={RELIABILITY.badge(app.creator?.user_id || "x")}
                            className="mb-4"
                        />
                        {app.reliability !== undefined && (
                            <ReliabilityPanel stats={app.reliability} testid={RELIABILITY.panel} />
                        )}
                    </Section>

                    {/* What arrived against what was asked. Renders nothing
                        where there is nothing counted to say. */}
                    {app.shortfall && (
                        <Section id="shortfall" title="Delivered">
                            <Shortfall
                                shortfall={app.shortfall}
                                testid={SHORTFALL.block(id)}
                            />
                        </Section>
                    )}

                    <Section id="creator" title="Creator">
                        <div
                            data-testid={APPLICATION.creator}
                            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                        >
                            <Field label="Name">
                                {entityLinks ? (
                                    <CreatorLink
                                        id={app.creator?.id}
                                        name={app.creator?.name}
                                    />
                                ) : (
                                    app.creator?.name || "—"
                                )}
                            </Field>
                            {/* Internal: the server sends it to staff only. */}
                            {app.creator_reference && (
                                <Field label="ID">
                                    <span
                                        data-testid={APPLICATION.creatorReference}
                                        className="tabular-nums"
                                    >
                                        {app.creator_reference}
                                    </span>
                                </Field>
                            )}
                            <Field label="Instagram">
                                {app.creator?.instagram_handle
                                    ? `@${app.creator.instagram_handle}`
                                    : "—"}
                            </Field>
                            <Field label="Followers">
                                {formatRupees(app.creator?.follower_count)}
                            </Field>
                            <Field label="City">{app.creator?.city || "—"}</Field>
                            <Field label="Niches">
                                {(app.creator?.niches || []).join(", ") || "—"}
                            </Field>
                            <Field label="Base rate">
                                {app.creator?.base_rate != null
                                    ? `₹${formatRupees(app.creator.base_rate)}`
                                    : "—"}
                            </Field>
                        </div>
                        {app.pitch && (
                            <div className="mt-6">
                                <Field label="Their pitch">{app.pitch}</Field>
                            </div>
                        )}
                    </Section>

                    <Section id="campaign" title="Campaign">
                        <div
                            data-testid={APPLICATION.campaign}
                            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                        >
                            {/* Both destinations work for whoever is looking.
                                The admin gets the console's own pages, which
                                carry more; everybody else gets the pages their
                                role can actually open. Which one is decided by
                                the route that mounted this, never by asking
                                here what the user is. */}
                            <Field label="Brief">
                                {entityLinks ? (
                                    <CampaignLink
                                        id={app.campaign?.id}
                                        title={app.campaign?.title}
                                        testid={APPLICATION.campaignLink}
                                    />
                                ) : (
                                    <Link
                                        to={`/campaigns/${app.campaign?.id}`}
                                        data-testid={APPLICATION.campaignLink}
                                        className="transition-colors duration-200 hover:text-primary"
                                    >
                                        {app.campaign?.title || "Untitled campaign"}
                                    </Link>
                                )}
                            </Field>
                            <Field label="Brand">
                                {entityLinks ? (
                                    <span className="inline-flex items-center gap-2">
                                        <BrandAvatar
                                            brand={app.campaign}
                                            size="h-5 w-5"
                                        />
                                        <BrandLink
                                            id={app.campaign?.brand_id}
                                            name={app.campaign?.brand_name}
                                            testid={APPLICATION.brandLink}
                                        />
                                    </span>
                                ) : (
                                    <BrandName
                                        brand={app.campaign}
                                        avatarSize="h-5 w-5"
                                        testid={APPLICATION.brandLink}
                                    />
                                )}
                            </Field>
                            <Field label="Status">{app.campaign?.status || "—"}</Field>
                            <Field label="Area">{app.campaign?.area || "—"}</Field>
                            <Field label="Date">
                                {formatDate(
                                    app.campaign?.event_date || app.campaign?.start_date,
                                )}
                            </Field>
                            <Field label="Creators wanted">
                                {app.campaign?.creators_needed ?? "—"}
                            </Field>
                        </div>
                    </Section>

                    {/* **A step WeAre took on the creator's behalf.** Above
                        the actions, because whoever is about to confirm this
                        slot or send this parcel should know the creator did
                        not choose it themselves — and because an override
                        visible only in the audit log is the failure the
                        marker exists to prevent. Nothing on every row the
                        creator moved themselves. */}
                    <OnBehalfNote
                        onBehalf={app.on_behalf}
                        voice="they"
                        testid={APPLICATION.onBehalf}
                    />

                    {/* **The delivery a creator is waiting on.** A band above
                        the rest for the same reason `SlotAnswer` is one on the
                        manager's page: somebody has confirmed where to send it
                        and is now waiting on us, which is not a section you go
                        and look in.

                        The component never asks what role is looking —
                        `can_dispatch` is decided server-side, so a brand on a
                        brief we run never sees it. */}
                    {actions.can_dispatch && (
                        <Section id="dispatch" title="Ready to send">
                            <p className="text-meta text-muted-foreground">
                                {app.creator?.name || "The creator"} confirmed their
                                address
                                {app.delivery?.address_note ? (
                                    <>
                                        {" "}— <span className="text-foreground">
                                            {app.delivery.address_note}
                                        </span>
                                    </>
                                ) : (
                                    ""
                                )}
                                . The label prints from their profile; record the
                                tracking reference here when it goes.
                            </p>
                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                <Input
                                    data-testid="application-dispatch-courier"
                                    placeholder="Courier (optional)"
                                    value={dispatchCourier}
                                    onChange={(e) => setDispatchCourier(e.target.value)}
                                />
                                <Input
                                    data-testid="application-dispatch-tracking"
                                    placeholder="Tracking reference (optional)"
                                    value={dispatchTracking}
                                    onChange={(e) => setDispatchTracking(e.target.value)}
                                />
                            </div>
                            {/* **Optional, and the placeholder says so.** Half of
                                what this operation sends goes by a local courier
                                with a photo of a docket rather than a scannable
                                number, and a required field there is a field
                                filled in with "sent". */}
                            <Button
                                data-testid="application-dispatch"
                                disabled={busy === "dispatch"}
                                className="mt-4 min-h-[2.75rem]"
                                onClick={() =>
                                    act(
                                        "dispatch",
                                        () =>
                                            api.post(`/collaborations/${id}/dispatch`, {
                                                courier: dispatchCourier.trim() || null,
                                                tracking_reference:
                                                    dispatchTracking.trim() || null,
                                            }),
                                        "Marked as sent — the creator has been told",
                                    )
                                }
                            >
                                {busy === "dispatch" && (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                )}
                                Mark as sent
                            </Button>
                        </Section>
                    )}

                    {/* The second half of the booking handshake. Offered only
                        to whoever runs this campaign — the server decides —
                        because a creator's chosen time is a request until the
                        person holding the venue's diary says yes. */}
                    {actions.can_confirm_slot && (
                        <Section id="slot" title="Slot to confirm">
                            <p
                                data-testid={APPLICATION.slotPending}
                                className="text-meta text-muted-foreground"
                            >
                                {app.creator?.name || "The creator"} asked for{" "}
                                <span className="text-foreground">
                                    {formatDateTime(app.scheduled_at)}
                                </span>
                                . Nothing is agreed until you say so.
                            </p>
                            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                                <Button
                                    data-testid={APPLICATION.confirmSlot}
                                    disabled={busy === "confirm-slot"}
                                    className="min-h-[2.75rem]"
                                    onClick={() =>
                                        act(
                                            "confirm-slot",
                                            () =>
                                                api.post(
                                                    `${slotBase}/collaborations/${id}/slot/confirm`,
                                                ),
                                            "Slot confirmed — the creator has been told",
                                        )
                                    }
                                >
                                    {busy === "confirm-slot" && (
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    )}
                                    Confirm this time
                                </Button>
                                <Button
                                    data-testid={APPLICATION.declineSlot}
                                    variant="outline"
                                    disabled={busy === "confirm-slot"}
                                    className="min-h-[2.75rem]"
                                    onClick={() => setDecliningSlot(true)}
                                >
                                    This time doesn't work
                                </Button>
                            </div>
                        </Section>
                    )}

                    {/* Every action that is currently legal, on the page rather
                        than behind a row menu. The server decided which; an
                        empty set means it is somebody else's move and the bar
                        above already says whose. */}
                    {(actions.can_approve_profile ||
                        actions.can_accept ||
                        actions.can_decline) && (
                        <Section id="actions" title="Actions">
                            <div
                                data-testid={APPLICATION.actions}
                                className="flex flex-col gap-3 sm:flex-row sm:flex-wrap"
                            >
                                {actions.can_approve_profile && (
                                    <Button
                                        data-testid={APPLICATION.approveProfile}
                                        disabled={busy === "approve"}
                                        className="min-h-[2.75rem]"
                                        onClick={() =>
                                            act(
                                                "approve",
                                                () =>
                                                    api.post(
                                                        `/admin/collaborations/${id}/advance`,
                                                        { from_state: app.state },
                                                    ),
                                                "Profile approved — over to the brand",
                                            )
                                        }
                                    >
                                        {busy === "approve" && (
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        )}
                                        Approve the profile
                                    </Button>
                                )}
                                {actions.can_accept && (
                                    <Button
                                        data-testid={APPLICATION.accept}
                                        disabled={busy === "accept"}
                                        className="min-h-[2.75rem]"
                                        onClick={() =>
                                            act(
                                                "accept",
                                                () =>
                                                    api.post(
                                                        `/brand/collaborations/${id}/accept`,
                                                    ),
                                                "Accepted",
                                            )
                                        }
                                    >
                                        {busy === "accept" && (
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        )}
                                        Accept
                                    </Button>
                                )}
                                {actions.can_decline && (
                                    <Button
                                        data-testid={APPLICATION.decline}
                                        variant="outline"
                                        disabled={busy === "decline"}
                                        className="min-h-[2.75rem]"
                                        onClick={() =>
                                            act(
                                                "decline",
                                                () =>
                                                    api.post(
                                                        `/brand/collaborations/${id}/decline`,
                                                    ),
                                                "Declined",
                                            )
                                        }
                                    >
                                        {busy === "decline" && (
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        )}
                                        Decline
                                    </Button>
                                )}
                            </div>
                        </Section>
                    )}

                    {/* **Reviewing the delivery, which had no buttons here at
                        all.** `can_review_content` and `can_accept_partial`
                        were both computed server-side and shipped on this
                        payload with nothing rendering either, so an admin who
                        opened an application waiting on review could read the
                        links and had no way to answer them — the decision
                        existed only on the brand's own applicant board. */}
                    {(actions.can_review_content || actions.can_accept_partial) && (
                        <Section id="review" title="Review the delivery">
                            {/* The screenshots, where the brief counted
                                stories: by review time the story links are
                                dead, so this is the delivery. */}
                            <StoryProofReview collabId={id} proof={app.proof} />
                            {/* The agreed rounds of changes, above the button
                                that spends one — said before it is pressed. */}
                            <RevisionAllowance
                                collabId={id}
                                revisions={app.revisions}
                                canRequestExtra={actions.can_request_extra_revision}
                                onChanged={load}
                                className="mt-4"
                            />
                            <div
                                data-testid={APPLICATION.review}
                                className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap"
                            >
                                {actions.can_review_content && (
                                    <Button
                                        data-testid={APPLICATION.approveContent}
                                        disabled={busy === "approve_content"}
                                        className="min-h-[2.75rem]"
                                        onClick={() => setReviewing("approve")}
                                    >
                                        Approve the content
                                    </Button>
                                )}
                                {/* **Only where there is a counted ask to be
                                    short of.** The server refuses a partial on
                                    a brief with no `deliverable_items`, so the
                                    button is absent rather than present and
                                    409ing. */}
                                {actions.can_accept_partial && (
                                    <Button
                                        variant="outline"
                                        data-testid={APPLICATION.acceptPartial}
                                        disabled={busy === "partial"}
                                        className="min-h-[2.75rem]"
                                        onClick={() => setReviewing("partial")}
                                    >
                                        Accept what arrived
                                    </Button>
                                )}
                                {actions.can_review_content && (
                                    <Button
                                        variant="outline"
                                        data-testid={APPLICATION.requestChanges}
                                        disabled={busy === "changes" || actions.no_revisions_left}
                                        className="min-h-[2.75rem]"
                                        onClick={() => {
                                            setChangesReason("");
                                            setReviewing("changes");
                                        }}
                                    >
                                        Request a change
                                    </Button>
                                )}
                            </div>
                        </Section>
                    )}

                    {/* The brief's checkable half, on the screen where the
                        work is judged against it. Renders nothing on a brief
                        that stated none of it. */}
                    <BriefChecklist
                        details={app.campaign?.brief_details}
                        title="What the brief asked for"
                        className="mb-6"
                    />

                    {/* The draft, where the campaign reviews one. `draft` is
                        null — not an empty object — on a campaign that
                        doesn't, so the panel is absent rather than a section
                        explaining that there is nothing in it. */}
                    {app.draft && (
                        <Section id="draft" title="Draft review">
                            {actions.can_review_draft && (
                                <RevisionAllowance
                                    collabId={id}
                                    revisions={app.revisions}
                                    canRequestExtra={actions.can_request_extra_revision}
                                    onChanged={load}
                                    className="mb-4"
                                />
                            )}
                            <DraftReview
                                collaborationId={id}
                                draft={app.draft}
                                canReview={actions.can_review_draft}
                                disclosureLabel={app.disclosure?.label}
                                canManageWindow={actions.can_manage_review_window}
                                noRevisionsLeft={actions.no_revisions_left}
                                onDecided={load}
                            />
                        </Section>
                    )}

                    {/* The creator's question thread — a different audience
                        from the work notes below it, and the server says who
                        gets it: questions_enabled is false for a brand on a
                        weare-run campaign, where the thread is not theirs to
                        read. */}
                    {app.questions_enabled && app.campaign?.id && app.creator?.user_id && (
                        <Section id="questions" title="Creator questions">
                            <QuestionThread
                                campaignId={app.campaign.id}
                                creatorId={app.creator.user_id}
                                emptyText="This creator hasn't asked anything."
                            />
                        </Section>
                    )}

                    {/* Open by default here, unlike on a list row: this whole
                        page is about one application, so the thread is the
                        thing you came to read rather than a detail to expand. */}
                    {/* Rating opens when the collaboration closes, and the
                        component renders nothing until then — a score given
                        while the work is still in flight is leverage rather
                        than a record. */}
                    <RateCollaboration collabId={id} />

                    <Section id="notes" title="Work notes">
                        <WorkNotes
                            collaborationId={id}
                            agreedAmount={commercial.agreed_amount}
                            quotedRate={commercial.quoted_rate}
                            defaultOpen
                        />
                    </Section>

                    {/* **Last, and deliberately.** Flagging a collaboration as
                        having gone off-platform is not part of running it —
                        it is the thing you do after everything above has
                        stopped making sense. Putting it beside Accept would
                        make an accusation a routine button. */}
                    {(actions.can_report_circumvention || app.circumvention_open) && (
                        <Section id="circumvention" title="Off-platform">
                            <CircumventionReport
                                collabId={id}
                                actions={actions}
                                open={app.circumvention_open}
                                onReported={load}
                            />
                        </Section>
                    )}
                </div>
            )}

            {/* Turning a time down is destructive — the seat goes back on
                sale — so it is confirmed, and the reason is required rather
                than optional: it is the only thing that stops the creator
                picking the same impossible slot again. */}
            <Dialog
                open={decliningSlot}
                onOpenChange={(v) => {
                    if (!v) {
                        setDecliningSlot(false);
                        setSlotReason("");
                    }
                }}
            >
                <DialogContent className="max-w-md rounded-md border border-border bg-card">
                    <DialogHeader className="text-left">
                        <DialogTitle className="font-bold text-h3 leading-tight">
                            That time doesn't work?
                        </DialogTitle>
                        <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                            The place goes back on sale and the creator is asked
                            to pick another. Tell them why, or they'll pick the
                            same one.
                        </DialogDescription>
                    </DialogHeader>
                    <Textarea
                        rows={3}
                        value={slotReason}
                        onChange={(e) => setSlotReason(e.target.value)}
                        placeholder="e.g. we're shut that afternoon — anything after 6pm works"
                        data-testid={APPLICATION.declineSlotReason}
                        className="border-border bg-background/60"
                    />
                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDecliningSlot(false)}
                            className="h-12 rounded-full border-input bg-transparent px-5 sm:h-11"
                        >
                            Back
                        </Button>
                        <Button
                            type="button"
                            disabled={!slotReason.trim() || busy === "decline-slot"}
                            data-testid={APPLICATION.declineSlotSubmit}
                            onClick={() => {
                                setDecliningSlot(false);
                                act(
                                    "decline-slot",
                                    () =>
                                        api.post(
                                            `${slotBase}/collaborations/${id}/slot/decline`,
                                            { reason: slotReason.trim() },
                                        ),
                                    "The creator has been asked to pick another time",
                                );
                                setSlotReason("");
                            }}
                            className="h-12 rounded-full px-6 sm:h-11"
                        >
                            {busy === "decline-slot" && (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            )}
                            Ask for another time
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* **One implementation of the disclosure checkpoint**, shared
                with the brand's applicant board. The server refuses the
                approval without the confirmation; this dialog is the form
                agreeing with it rather than a second copy of the rule. */}
            <DisclosureConfirmDialog
                open={reviewing === "approve"}
                onOpenChange={(v) => !v && setReviewing(null)}
                label={app?.disclosure?.label || app?.campaign?.disclosure_label}
                busy={busy === "approve_content"}
                onConfirm={() => {
                    setReviewing(null);
                    act(
                        "approve_content",
                        () =>
                            api.post(`/brand/collaborations/${id}/approve_content`, {
                                disclosure_confirmed: true,
                            }),
                        "Content approved",
                    );
                }}
            />

            {/* The same dialog the brand's board opens, given the same
                campaign shape — `deliverable_items`, the fee and its type all
                ride on the application payload's campaign block. */}
            <PartialDeliveryDialog
                open={reviewing === "partial"}
                onOpenChange={(v) => !v && setReviewing(null)}
                campaign={app?.campaign}
                applicant={{ id }}
                busy={busy === "partial"}
                onConfirm={(body) => {
                    setReviewing(null);
                    act(
                        "partial",
                        () =>
                            api.post(
                                `/brand/collaborations/${id}/accept-partial`,
                                body,
                            ),
                        "Accepted, with the shortfall on the record",
                    );
                }}
            />

            <Dialog
                open={reviewing === "changes"}
                onOpenChange={(v) => !v && setReviewing(null)}
            >
                <DialogContent className="max-w-md rounded-md border border-border bg-card">
                    <DialogHeader className="text-left">
                        <DialogTitle className="font-bold text-h3 leading-tight">
                            What needs to change?
                        </DialogTitle>
                        <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                            The creator gets this note and can resubmit without
                            starting over.
                        </DialogDescription>
                    </DialogHeader>
                    <Textarea
                        rows={3}
                        value={changesReason}
                        onChange={(e) => setChangesReason(e.target.value)}
                        placeholder="e.g. could you add the venue tag to the reel caption?"
                        data-testid={APPLICATION.changesReason}
                        className="border-border bg-background/60"
                    />
                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setReviewing(null)}
                            className="h-12 rounded-full border-input bg-transparent px-5 sm:h-11"
                        >
                            Back
                        </Button>
                        {/* Required, not optional: "please change it" with
                            nothing beside it is a round trip the creator
                            cannot act on. */}
                        <Button
                            type="button"
                            disabled={!changesReason.trim() || busy === "changes"}
                            data-testid={APPLICATION.changesSubmit}
                            onClick={() => {
                                setReviewing(null);
                                act(
                                    "changes",
                                    () =>
                                        api.post(
                                            `/brand/collaborations/${id}/request_changes`,
                                            { reason: changesReason.trim() },
                                        ),
                                    "Change request sent",
                                );
                            }}
                            className="h-12 rounded-full px-6 sm:h-11"
                        >
                            {busy === "changes" && (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            )}
                            Send request
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </DetailShell>
    );

    if (!standalone) return shell;
    return (
        <div className="min-h-screen bg-background text-foreground grain-page">
            <Navbar />
            <main className="mx-auto max-w-5xl px-6 py-12 md:py-16">{shell}</main>
        </div>
    );
}
