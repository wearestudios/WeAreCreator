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
import { ExternalLink, Loader2 } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { categoryLabel } from "@/lib/categories";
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
import { DetailShell, DetailTabs, Field, Panel } from "@/components/admin/DetailPage";
import { BrandLink, CampaignLink } from "@/components/admin/links";
import { CreatorAvatar } from "@/components/admin/shared";
import { compact } from "@/components/admin/console/format";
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
    return d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: IST,
    });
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
            <p data-testid={APPLICATION.amountBarter} className="text-meta text-muted-foreground">
                This campaign is barter, so there is no fee to agree.
            </p>
        );
    }
    if (commercial.amount_locked) {
        return (
            <p data-testid={APPLICATION.amountLocked} className="text-meta text-muted-foreground">
                The campaign sets ₹{formatRupees(commercial.locked_amount)}
                {isTravelOnly(commercial) ? " travel allowance" : ""} for every creator.
            </p>
        );
    }
    return (
        <Input
            data-testid={APPLICATION.amountInput}
            type="number"
            inputMode="numeric"
            min="1"
            aria-label="The fee you agreed"
            placeholder="The fee you agreed"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="h-12 text-body-lg"
        />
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
    // The console's own work on this row (moving it on, the payout, stepping
    // in for somebody): `{ primary(actions), menu, above, tabs, version,
    // onChanged }`. Handed in by the route that owns it, so this screen still
    // never works out who is looking.
    desk = null,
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

    // The desk moved the row: read it again, without blanking the page.
    const version = desk?.version;
    useEffect(() => {
        if (version) load();
    }, [version, load]);
    const deskChanged = desk?.onChanged;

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
                deskChanged?.();
            } catch (err) {
                notifyError(formatApiError(err));
            } finally {
                setBusy(null);
            }
        },
        [load, deskChanged],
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
    const overBudget = useMemo(() => overBudgetBy(budgetOf(app?.campaign), amount), [app, amount]);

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
                        ...(commercial.amount_required ? { agreed_amount: Number(amount) } : {}),
                        ...(feeNote.trim() ? { note: feeNote.trim() } : {}),
                    })
                    // Cleared only once it is recorded: a failure keeps what
                    // was typed for the retry.
                    .then((res) => {
                        setFeeNote("");
                        return res;
                    }),
            "Fee agreed. The creator has the next step",
        );

    const fee =
        commercial?.agreed_amount ?? (commercial?.amount_locked ? commercial.locked_amount : null);
    const pays = commercial ? formatCompensation(commercial, { per: "" }).text : "";
    const name = app?.creator?.name || "Application";
    const stage = app?.lifecycle?.process?.stages?.find((s) => s.current);
    // A take-on is one press where the brief already names the money. Where the
    // fee is still to be agreed, the button must not promise one.
    const takeOn =
        commercial?.amount_locked && commercial.locked_amount != null
            ? `Accept at ₹${formatRupees(commercial.locked_amount)}`
            : "Accept";
    const deskNow = desk?.primary?.(actions, app?.state);

    const spinner = (key) => busy === key && <Loader2 className="mr-2 h-4 w-4 animate-spin" />;

    /** What to do now, at the foot of the middle card. The server decided
     *  which of these exist; none of them means it is somebody else's move,
     *  and the line under the steps says whose. */
    const decide = app && (
        <div data-testid={APPLICATION.actions} className="space-y-3">
            {(actions.can_decline || actions.can_accept || actions.can_approve_profile) && (
                <div className="flex flex-wrap gap-3">
                    {actions.can_decline && (
                        <Button
                            data-testid={APPLICATION.decline}
                            variant="outline"
                            disabled={busy === "decline"}
                            className="h-14 flex-1 text-body-lg"
                            onClick={() =>
                                // The console asks for a reason first, because
                                // the creator is told why.
                                desk?.onDecline
                                    ? desk.onDecline()
                                    : act(
                                          "decline",
                                          () =>
                                              api.post(`/brand/collaborations/${id}/decline`, {}),
                                          "Declined",
                                      )
                            }
                        >
                            {spinner("decline")}
                            Decline
                        </Button>
                    )}
                    {actions.can_approve_profile && (
                        <Button
                            data-testid={APPLICATION.approveProfile}
                            disabled={busy === "approve"}
                            className="h-14 flex-[1.7] text-body-lg"
                            onClick={() =>
                                act(
                                    "approve",
                                    () =>
                                        api.post(`/admin/collaborations/${id}/advance`, {
                                            from_state: app.state,
                                        }),
                                    "Creator shortlisted",
                                )
                            }
                        >
                            {spinner("approve")}
                            Shortlist
                        </Button>
                    )}
                    {actions.can_accept && (
                        <Button
                            data-testid={APPLICATION.accept}
                            disabled={busy === "accept"}
                            className="h-14 flex-[1.7] text-body-lg"
                            onClick={() =>
                                act(
                                    "accept",
                                    () => api.post(`/brand/collaborations/${id}/accept`, {}),
                                    `${name} has been accepted`,
                                )
                            }
                        >
                            {spinner("accept")}
                            {takeOn}
                        </Button>
                    )}
                </div>
            )}

            {actions.can_agree_commercial && (
                <div className="space-y-3">
                    <CommercialInput
                        commercial={commercial}
                        value={amount}
                        onChange={setAmount}
                        disabled={busy === "agree"}
                    />
                    <Textarea
                        data-testid={NEGOTIATION.feeNote}
                        rows={1}
                        maxLength={500}
                        value={feeNote}
                        disabled={busy === "agree"}
                        onChange={(e) => setFeeNote(e.target.value)}
                        aria-label="Note on the fee"
                        placeholder={
                            actions.fee_note_required
                                ? "Why is the fee changing? The creator and the brand both see this."
                                : "Add a note (optional). The creator and the brand both see this."
                        }
                    />
                    {/* Said before the button rather than in the refusal it
                        would otherwise produce. */}
                    {overBudget !== null && (
                        <p data-testid={BUDGET.warning} className="text-meta text-destructive">
                            That is {formatMoney(overBudget)} more than the remaining budget.
                        </p>
                    )}
                    {amountMissing && (
                        <p
                            data-testid={APPLICATION.amountError}
                            className="text-meta text-muted-foreground"
                        >
                            Enter the agreed fee to continue.
                        </p>
                    )}
                    <Button
                        data-testid={APPLICATION.agreeCommercial}
                        onClick={agreeCommercial}
                        disabled={busy === "agree" || amountMissing || noteMissing}
                        className="h-14 w-full text-body-lg"
                    >
                        {spinner("agree")}
                        {actions.fee_is_correction ? "Change the fee" : "Agree the fee"}
                    </Button>
                </div>
            )}

            {/* The second half of the booking handshake. A time somebody chose
                is a request until whoever holds the venue's diary says yes. */}
            {actions.can_confirm_slot && (
                <div className="space-y-3">
                    <p data-testid={APPLICATION.slotPending} className="text-body-lg">
                        Requested time{" "}
                        <strong className="font-semibold">
                            {formatDateTime(app.scheduled_at)}
                        </strong>
                    </p>
                    <div className="flex flex-wrap gap-3">
                        <Button
                            data-testid={APPLICATION.declineSlot}
                            variant="outline"
                            disabled={busy === "confirm-slot"}
                            className="h-14 flex-1 text-body-lg"
                            onClick={() => setDecliningSlot(true)}
                        >
                            Request another time
                        </Button>
                        <Button
                            data-testid={APPLICATION.confirmSlot}
                            disabled={busy === "confirm-slot"}
                            className="h-14 flex-[1.7] text-body-lg"
                            onClick={() =>
                                act(
                                    "confirm-slot",
                                    () => api.post(`${slotBase}/collaborations/${id}/slot/confirm`),
                                    "Time confirmed. The creator has been told",
                                )
                            }
                        >
                            {spinner("confirm-slot")}
                            Confirm this time
                        </Button>
                    </div>
                </div>
            )}

            {deskNow}
        </div>
    );

    const facts =
        app &&
        [
            {
                label: "Campaign",
                value: entityLinks ? (
                    <CampaignLink
                        id={app.campaign?.id}
                        title={app.campaign?.title}
                        testid={APPLICATION.campaignLink}
                    />
                ) : (
                    <Link
                        to={`/campaigns/${app.campaign?.id}`}
                        data-testid={APPLICATION.campaignLink}
                        className="underline-offset-4 hover:underline"
                    >
                        {app.campaign?.title || "Untitled campaign"}
                    </Link>
                ),
            },
            {
                label: "Brand",
                value: entityLinks ? (
                    <span className="inline-flex items-center gap-2">
                        <BrandAvatar brand={app.campaign} size="h-6 w-6" />
                        <BrandLink
                            id={app.campaign?.brand_id}
                            name={app.campaign?.brand_name}
                            testid={APPLICATION.brandLink}
                        />
                    </span>
                ) : (
                    <BrandName
                        brand={app.campaign}
                        avatarSize="h-6 w-6"
                        testid={APPLICATION.brandLink}
                    />
                ),
            },
            {
                label: "Date",
                value: formatDate(app.campaign?.event_date || app.campaign?.start_date),
            },
            app.scheduled_at && { label: "Shoot time", value: formatDateTime(app.scheduled_at) },
            app.campaign?.area && { label: "Where", value: app.campaign.area },
        ].filter(Boolean);

    const about =
        app &&
        [
            {
                label: "Instagram",
                value: app.creator?.instagram_handle
                    ? `@${app.creator.instagram_handle}`
                    : "Not provided",
            },
            { label: "City", value: app.creator?.city || "Not added" },
            {
                label: "Usual rate",
                value:
                    app.creator?.base_rate != null
                        ? `₹${formatRupees(app.creator.base_rate)}`
                        : "Not added",
            },
            // Internal: the server sends it to staff only.
            app.creator_reference && {
                label: "ID",
                value: (
                    <span data-testid={APPLICATION.creatorReference}>{app.creator_reference}</span>
                ),
            },
        ].filter(Boolean);

    const FactGrid = ({ rows, testid }) => (
        <dl data-testid={testid} className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
            {rows.map((f) => (
                <Field key={f.label} label={f.label}>
                    {f.value}
                </Field>
            ))}
        </dl>
    );

    const tabs = app
        ? [
              ...(desk?.tabs || []).filter((t) => t.key !== "history"),
              {
                  key: "brief",
                  label: "Campaign details",
                  node: (
                      <div className="space-y-4">
                          <Panel>
                              <FactGrid rows={facts} testid={APPLICATION.campaign} />
                          </Panel>
                          <BriefChecklist
                              details={app.campaign?.brief_details}
                              title="Campaign requirements"
                          />
                          <TermsCard
                              terms={app.terms}
                              collabId={id}
                              canAccept={Boolean(actions.can_accept_terms)}
                              onAccepted={load}
                          />
                          <DisclosureChecks disclosure={app.disclosure} />
                      </div>
                  ),
              },
              {
                  key: "fee",
                  label: "The fee",
                  node: (
                      <Panel className="space-y-6">
                          {/* What is left, excluding this row's own figure, so
                              somebody correcting a fee reads what they can
                              still spend. */}
                          {budgetApplies(app.campaign) && (
                              <BudgetMeter
                                  budget={app.campaign.budget}
                                  className="max-w-md"
                                  compact
                              />
                          )}
                          {app.negotiation?.entries?.length > 0 ? (
                              <NegotiationHistory negotiation={app.negotiation} />
                          ) : (
                              <p className="text-body text-muted-foreground">
                                  No fee has been proposed yet.
                              </p>
                          )}
                      </Panel>
                  ),
              },
              {
                  key: "creator",
                  label: "The creator",
                  node: (
                      <Panel className="space-y-6">
                          <FactGrid rows={about} testid={APPLICATION.creator} />
                          {/* The counts behind the band arrive for staff only,
                              so a brand reads the badge alone. */}
                          <ReliabilityBadge
                              reliability={app.creator?.reliability}
                              testid={RELIABILITY.badge(app.creator?.user_id || "x")}
                          />
                          {app.reliability && (
                              <ReliabilityPanel
                                  stats={app.reliability}
                                  testid={RELIABILITY.panel}
                              />
                          )}
                      </Panel>
                  ),
              },
              // A brand on a campaign we run is not a party to these.
              app.questions_enabled &&
                  app.campaign?.id &&
                  app.creator?.user_id && {
                      key: "questions",
                      label: "Questions",
                      node: (
                          <Panel>
                              <QuestionThread
                                  campaignId={app.campaign.id}
                                  creatorId={app.creator.user_id}
                                  emptyText="No questions from this creator."
                              />
                          </Panel>
                      ),
                  },
              // The record of who did what is read last, if at all.
              ...(desk?.tabs || []).filter((t) => t.key === "history"),
          ]
        : [];

    // Raising a dispute is an offer at the foot of the page; an open one is
    // the situation, and goes above everything.
    const disputePanel = app && (
        <DisputePanel
            collaborationId={id}
            dispute={app.dispute}
            actions={app.actions}
            onChanged={load}
        />
    );

    const shell = (
        <DetailShell
            testid={APPLICATION.page}
            backTo={
                entityLinks && app?.campaign?.id ? `/admin/campaigns/${app.campaign.id}` : backTo
            }
            backLabel={(entityLinks && app?.campaign?.title) || backLabel}
            title={name}
            loading={!app && !error && !notFound}
            error={error}
            notFound={notFound}
            notFoundMessage="This application doesn't exist, or you don't have access to it."
            hero={{
                person: {
                    avatar: <CreatorAvatar creator={app?.creator || {}} size="h-16 w-16" />,
                    badge: stage && (
                        <span className="rounded-chip bg-foreground px-3.5 py-1.5 text-meta font-medium text-background">
                            {stage.label}
                        </span>
                    ),
                    line: [
                        app?.creator?.follower_count != null &&
                            `${compact(app.creator.follower_count)} followers`,
                        categoryLabel((app?.creator?.niches || [])[0] || ""),
                        app?.creator?.city,
                    ]
                        .filter(Boolean)
                        .join(", "),
                    actions: desk?.menu,
                },
            }}
            tiles={
                app && (
                    <section
                        data-testid={APPLICATION.commercial}
                        className="app-card col-span-2 flex min-w-0 flex-col gap-6 md:!p-[1.875rem]"
                    >
                        <div>
                            <h2 className="text-body-lg font-semibold">Message</h2>
                            <p className="mt-3 whitespace-pre-wrap text-[1.375rem] leading-[1.42]">
                                {app.pitch || "No message."}
                            </p>
                        </div>
                        <div className="mt-auto space-y-5">
                            <div className="flex items-end justify-between gap-4">
                                <div className="min-w-0">
                                    {/* A travel allowance is the brief's, so
                                        there is no asking price to show. */}
                                    {commercial.quoted_rate != null &&
                                        !isTravelOnly(commercial) &&
                                        !isBarter(commercial) && (
                                            <p
                                                data-testid={APPLICATION.commercialQuoted}
                                                className="text-body-lg font-semibold"
                                            >
                                                Requested fee: ₹
                                                {formatRupees(commercial.quoted_rate)}
                                            </p>
                                        )}
                                    <p
                                        data-testid={APPLICATION.commercialType}
                                        className="text-meta text-muted-foreground"
                                    >
                                        Campaign fee: {pays}
                                    </p>
                                </div>
                                {fee != null && (
                                    <p
                                        data-testid={APPLICATION.commercialAgreed}
                                        className="app-figure flex-none text-[2.375rem] leading-none"
                                    >
                                        ₹{formatRupees(fee)}
                                    </p>
                                )}
                            </div>
                            {decide}
                        </div>
                    </section>
                )
            }
            side={
                app && (
                    <WorkNotes
                        card
                        collaborationId={id}
                        agreedAmount={commercial.agreed_amount}
                        quotedRate={commercial.quoted_rate}
                    />
                )
            }
        >
            {app && (
                <div className="space-y-5">
                    {app.dispute && disputePanel}

                    {/* The server decides the steps and the voice. */}
                    <ProcessFlow process={app.lifecycle?.process} />
                    {/* Finished work is not waiting on anybody. */}
                    {app.lifecycle?.process?.next && app.state !== "closed" && (
                        <AgeBadge ageing={app.ageing} testid={APPLICATION.ageing} />
                    )}

                    {/* A step WeAre took for somebody. Above the work, because
                        whoever is about to act on it should know the person
                        didn't choose it themselves. */}
                    <OnBehalfNote
                        onBehalf={app.on_behalf}
                        voice="they"
                        testid={APPLICATION.onBehalf}
                    />
                    {desk?.above}

                    {actions.can_dispatch && (
                        <Panel>
                            <h2 className="app-name">Ready to send</h2>
                            <p className="mt-2 text-body text-muted-foreground">
                                {name} confirmed their address.
                                {app.delivery?.address_note && (
                                    <span className="text-foreground">
                                        {" "}
                                        {app.delivery.address_note}
                                    </span>
                                )}
                            </p>
                            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                                <Input
                                    data-testid="application-dispatch-courier"
                                    placeholder="Courier (optional)"
                                    value={dispatchCourier}
                                    onChange={(e) => setDispatchCourier(e.target.value)}
                                    className="h-12"
                                />
                                <Input
                                    data-testid="application-dispatch-tracking"
                                    placeholder="Tracking reference (optional)"
                                    value={dispatchTracking}
                                    onChange={(e) => setDispatchTracking(e.target.value)}
                                    className="h-12"
                                />
                                <Button
                                    data-testid="application-dispatch"
                                    disabled={busy === "dispatch"}
                                    className="h-12"
                                    onClick={() =>
                                        act(
                                            "dispatch",
                                            () =>
                                                api.post(`/collaborations/${id}/dispatch`, {
                                                    courier: dispatchCourier.trim() || null,
                                                    tracking_reference:
                                                        dispatchTracking.trim() || null,
                                                }),
                                            "Marked as sent. The creator has been told",
                                        )
                                    }
                                >
                                    {spinner("dispatch")}
                                    Mark as sent
                                </Button>
                            </div>
                        </Panel>
                    )}

                    {/* Null, not empty, on a campaign that reviews no draft. */}
                    {app.draft && (actions.can_review_draft || app.draft.submitted_at) && (
                        <Panel>
                            <h2 className="app-name mb-4">The draft</h2>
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
                        </Panel>
                    )}

                    {(app.content_urls?.length > 0 ||
                        actions.can_review_content ||
                        actions.can_accept_partial) && (
                        <Panel className="space-y-4">
                            <h2 className="app-name">Submitted content</h2>
                            {app.content_urls?.length > 0 && (
                                <ul data-testid={APPLICATION.posts} className="space-y-2">
                                    {app.content_urls.map((url) => (
                                        <li key={url}>
                                            <a
                                                href={url}
                                                target="_blank"
                                                rel="noreferrer noopener"
                                                className="inline-flex max-w-full items-center gap-2 text-body-lg font-medium underline-offset-4 hover:underline"
                                            >
                                                <ExternalLink className="h-4 w-4 flex-none" />
                                                <span className="truncate">
                                                    {url.replace(/^https?:\/\/(www\.)?/, "")}
                                                </span>
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {/* By review time a story's link is dead, so the
                                screenshots are the delivery. */}
                            <StoryProofReview collabId={id} proof={app.proof} />
                            {app.shortfall && (
                                <Shortfall shortfall={app.shortfall} testid={SHORTFALL.block(id)} />
                            )}
                            {(actions.can_review_content || actions.can_accept_partial) && (
                                <>
                                    <RevisionAllowance
                                        collabId={id}
                                        revisions={app.revisions}
                                        canRequestExtra={actions.can_request_extra_revision}
                                        onChanged={load}
                                    />
                                    <div
                                        data-testid={APPLICATION.review}
                                        className="flex flex-col gap-3 sm:flex-row"
                                    >
                                        {actions.can_review_content && (
                                            <Button
                                                variant="outline"
                                                data-testid={APPLICATION.requestChanges}
                                                disabled={
                                                    busy === "changes" || actions.no_revisions_left
                                                }
                                                className="h-12 px-6"
                                                onClick={() => {
                                                    setChangesReason("");
                                                    setReviewing("changes");
                                                }}
                                            >
                                                Request changes
                                            </Button>
                                        )}
                                        {/* Only where the brief counted what
                                            it asked for. */}
                                        {actions.can_accept_partial && (
                                            <Button
                                                variant="outline"
                                                data-testid={APPLICATION.acceptPartial}
                                                disabled={busy === "partial"}
                                                className="h-12 px-6"
                                                onClick={() => setReviewing("partial")}
                                            >
                                                Partial delivery
                                            </Button>
                                        )}
                                        {actions.can_review_content && (
                                            <Button
                                                data-testid={APPLICATION.approveContent}
                                                disabled={busy === "approve_content"}
                                                className="h-12 px-8"
                                                onClick={() => setReviewing("approve")}
                                            >
                                                Approve content
                                            </Button>
                                        )}
                                    </div>
                                </>
                            )}
                        </Panel>
                    )}

                    {/* Opens when the work closes, and renders nothing before:
                        a score given mid-job is leverage, not a record. */}
                    <RateCollaboration collabId={id} />

                    <DetailTabs label="More details" tabs={tabs} />

                    {/* The rare things, last and quiet. Beside "Take on" an
                        accusation would read as a routine button. */}
                    <div className="flex flex-wrap items-start gap-3 [&>.app-card]:w-full">
                        <TakedownPanel
                            collaborationId={id}
                            takedown={app.takedown}
                            canRequest={Boolean(actions.can_request_takedown)}
                            onChanged={load}
                        />
                        {!app.dispute && disputePanel}
                        {(actions.can_report_circumvention || app.circumvention_open) && (
                            <CircumventionReport
                                collabId={id}
                                actions={actions}
                                open={app.circumvention_open}
                                onReported={load}
                            />
                        )}
                    </div>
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
                <DialogContent className="max-w-md">
                    <DialogHeader className="text-left">
                        <DialogTitle className="app-name text-[1.375rem]">
                            Request another time
                        </DialogTitle>
                        <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                            Give a reason, so they don't choose the same time again.
                        </DialogDescription>
                    </DialogHeader>
                    <Textarea
                        rows={3}
                        value={slotReason}
                        onChange={(e) => setSlotReason(e.target.value)}
                        placeholder="For example: closed that afternoon, any time after 6 pm works"
                        data-testid={APPLICATION.declineSlotReason}
                    />
                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDecliningSlot(false)}
                            className="h-12 px-6"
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
                                        api.post(`${slotBase}/collaborations/${id}/slot/decline`, {
                                            reason: slotReason.trim(),
                                        }),
                                    "The creator has been asked to choose another time",
                                );
                                setSlotReason("");
                            }}
                            className="h-12 px-6"
                        >
                            {busy === "decline-slot" && (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            )}
                            Request another time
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
                        "Approved",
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
                        () => api.post(`/brand/collaborations/${id}/accept-partial`, body),
                        "Partial delivery accepted",
                    );
                }}
            />

            <Dialog open={reviewing === "changes"} onOpenChange={(v) => !v && setReviewing(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader className="text-left">
                        <DialogTitle className="app-name text-[1.375rem]">
                            Request changes
                        </DialogTitle>
                        <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                            The creator reads this note.
                        </DialogDescription>
                    </DialogHeader>
                    <Textarea
                        rows={3}
                        value={changesReason}
                        onChange={(e) => setChangesReason(e.target.value)}
                        placeholder="For example: add the venue tag to the caption"
                        data-testid={APPLICATION.changesReason}
                    />
                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setReviewing(null)}
                            className="h-12 px-6"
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
                                        api.post(`/brand/collaborations/${id}/request_changes`, {
                                            reason: changesReason.trim(),
                                        }),
                                    "Change request sent",
                                );
                            }}
                            className="h-12 px-6"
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
        <div className="min-h-screen bg-background text-foreground">
            <Navbar />
            <main className="mx-auto max-w-[90rem] px-4 py-6 md:px-7">{shell}</main>
        </div>
    );
}
