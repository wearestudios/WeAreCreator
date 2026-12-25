// One application, in the console.
//
// The screen is the shared one (`components/application`), the same a brand
// and a campaign manager read, with the console's own work handed to it: moving
// it on, stepping in for somebody, paying, and the record of who did what.
// `/admin/applications/:id` and `/admin/collaborations/:id` are both this page,
// so there is one place to look and no second account of the same row.
import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import ApplicationDetail from "@/components/application/ApplicationDetail";
import { ADMIN_COLLAB_PAGE as IDS, ADMIN_DETAIL as DIDS, INVOICE } from "@/constants/testIds";
import { Field, MoreMenu, Panel } from "@/components/admin/DetailPage";
import { ADVANCE_VERB, STATE_META, formatDateTime, formatRupees } from "@/components/admin/shared";
import { AdvanceDialog, ConfirmDialog, OnBehalfSlotDialog } from "@/components/admin/dialogs";
import { PerformancePanel } from "@/components/admin/Performance";
import { ActOnBehalfMenu, OnBehalfActDialog } from "@/components/admin/ActOnBehalf";
import ReceivedEvidence from "@/components/admin/ReceivedEvidence";
import { useAdminConsole } from "@/pages/AdminConsole";

// The transitions that need something typed before they can happen. Everything
// else is a straight advance.
const NEEDS_INPUT = ["commercial_agreed", "slot_booked", "in_payment"];

// What the brand owes us, in the three words a person would use. The stored
// values are `pending` / `sent` / `settled`; `void` exists too and is written
// only by the refund path, so it is readable here and not settable.
const INVOICE_WORDS = {
    pending: "Not sent",
    sent: "Sent",
    settled: "Paid",
    void: "Written off",
};

const INVOICE_STATES = [
    { value: "sent", label: "Mark sent", done: "Invoice sent" },
    { value: "settled", label: "Mark paid", done: "Invoice paid" },
    { value: "pending", label: "Take it back", done: "Invoice taken back" },
];

export default function CollaborationDetailPage() {
    const { id } = useParams();
    const { reloadCounts, feePercent } = useAdminConsole();

    const [data, setData] = useState(null);
    const [busy, setBusy] = useState(null);
    const [dialog, setDialog] = useState({ kind: null });
    // Bumped when something here moves the row, so the screen reads it again.
    const [version, setVersion] = useState(0);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get(`/admin/collaborations/${id}`);
            setData(data);
        } catch (err) {
            // A missing one is said by the screen itself.
            if (err?.response?.status !== 404) notifyError(err);
        }
    }, [id]);
    const changed = useCallback(async () => {
        await load();
        setVersion((v) => v + 1);
    }, [load]);

    useEffect(() => {
        setData(null);
        load();
    }, [id, load]);

    const act = async (key, request, message) => {
        setBusy(key);
        try {
            await request();
            notifySuccess(message);
            setDialog({ kind: null });
            await changed();
            reloadCounts?.();
        } catch (err) {
            notifyError(err, { onRetry: () => act(key, request, message) });
        } finally {
            setBusy(null);
        }
    };

    /** Where the invoice has got to. Marking it issued starts the clock the
     *  health panel and the publish block both read. */
    const setInvoice = (paymentId, row) =>
        act(
            `invoice-${row.value}`,
            () =>
                api.post(`/admin/payments/${paymentId}/invoice_state`, {
                    state: row.value,
                }),
            row.done,
        );

    const collab = data?.collaboration;
    const payment = data?.payment;

    const order = data?.state_order || [];
    const terminal = (data?.terminal_states || []).includes(collab?.state);

    // The acts this admin may take for somebody on this row, as the server
    // decided them. The two older flags still gate their own items, so the
    // menu and the routes cannot disagree about either.
    const onBehalfActions = (collab?.on_behalf_actions || []).filter(
        (a) =>
            (a.key !== "book_slot" || collab?.can_book_on_behalf) &&
            (a.key !== "confirm_address" || collab?.can_confirm_address_on_behalf),
    );

    /** One act, through its own route. Written out per route rather than
     *  from a map, so each override's path is in the source to be found. */
    const actOnBehalf = (action, body) => {
        const done = {
            mark_received: "Marked received on their behalf. The creator has been told",
            accept: "Accepted for the brand. The brand has been told",
            approve_draft: "Draft approved for the brand. The brand has been told",
            request_draft_changes: "Sent back for the brand. The brand has been told",
            approve_content: "Content approved for the brand. The brand has been told",
        }[action.key];
        const request = () => {
            if (action.key === "mark_received") {
                const form = new FormData();
                form.append("reason", body.reason);
                if (body.tracking_url) form.append("tracking_url", body.tracking_url);
                if (body.file) form.append("file", body.file);
                // The client's default is JSON; a FormData sent under that
                // header reaches the route as an unparseable body. The same
                // explicit header the document and story-proof uploads use.
                return api.post(`/admin/collaborations/${id}/on-behalf/mark-received`, form, {
                    headers: { "Content-Type": "multipart/form-data" },
                });
            }
            if (action.key === "accept") {
                return api.post(`/admin/collaborations/${id}/on-behalf/accept`, {
                    reason: body.reason,
                });
            }
            if (action.key === "approve_draft") {
                return api.post(`/admin/collaborations/${id}/on-behalf/approve-draft`, {
                    reason: body.reason,
                    disclosure_confirmed: body.disclosure_confirmed,
                });
            }
            if (action.key === "request_draft_changes") {
                return api.post(`/admin/collaborations/${id}/on-behalf/request-draft-changes`, {
                    reason: body.reason,
                    note: body.note,
                });
            }
            return api.post(`/admin/collaborations/${id}/on-behalf/approve-content`, {
                reason: body.reason,
                disclosure_confirmed: body.disclosure_confirmed,
            });
        };
        return act("act-on-behalf", request, done);
    };

    const advance = () => {
        const next = collab.next_state;
        if (NEEDS_INPUT.includes(next)) {
            setDialog({ kind: "advance", mode: next });
            return;
        }
        act(
            "advance",
            () => api.post(`/admin/collaborations/${id}/advance`, { to_state: next }),
            `Moved to ${STATE_META[next]?.label || next}`,
        );
    };

    // The application's own screen already carries these two decisions.
    // The two reads land one after the other, so for a moment this one can still
    // be on the step just taken: nothing is offered until they agree, or a
    // second press lands on a button for a step that is already done.
    const primary = (actions, state) => {
        if (collab?.state !== state) return null;
        const covered =
            (collab?.next_state === "verified" && actions.can_approve_profile) ||
            (collab?.next_state === "commercial_agreed" && actions.can_agree_commercial);
        // Closing it before the money has gone would skip the one step left.
        const unpaid = collab?.next_state === "closed" && payment?.state === "pending";
        if (!collab?.can_advance || covered || unpaid || collab.dispute?.state === "open")
            return null;
        return (
            <Button
                data-testid={DIDS.action("advance")}
                disabled={busy === "advance"}
                onClick={advance}
                className="h-14 w-full text-body-lg"
            >
                {ADVANCE_VERB[collab.next_state] || "Move it on"}
            </Button>
        );
    };

    const menu = collab && (
        <>
            {/* **The way through where the ordinary step refuses.** Each act
                here is somebody else's, so it asks for a reason they read, or
                proof for an arrival. The server decides what is offered. */}
            <ActOnBehalfMenu
                actions={onBehalfActions}
                testidFor={{
                    book_slot: IDS.bookOnBehalf,
                    confirm_address: IDS.confirmAddressOnBehalf,
                }}
                onPick={(a) =>
                    setDialog(
                        a.key === "book_slot"
                            ? { kind: "book-on-behalf" }
                            : a.key === "confirm_address"
                              ? { kind: "address-on-behalf" }
                              : { kind: "act-on-behalf", action: a },
                    )
                }
            />
            <MoreMenu
                items={[
                    collab.creator?.id && {
                        key: "creator",
                        label: "Open their page",
                        to: `/admin/creators/${collab.creator.id}`,
                        "data-testid": IDS.creatorLink,
                    },
                    collab.can_cancel && {
                        key: "revert",
                        label: "Go back one step",
                        onSelect: () => setDialog({ kind: "revert" }),
                    },
                    collab.can_cancel && {
                        key: "cancel",
                        label: "Call it off",
                        danger: true,
                        onSelect: () => setDialog({ kind: "cancel" }),
                    },
                ]}
            />
        </>
    );

    const reason = (testid, title, when, text) => (
        <div data-testid={testid}>
            <dt className="text-body font-semibold">
                {title}
                {when ? `, ${formatDateTime(when)}` : ""}
            </dt>
            <dd className="mt-0.5 text-body text-muted-foreground">{text}</dd>
        </div>
    );
    const reasons =
        collab && (collab.no_show || collab.reschedule_reason || collab.slot_cancel_reason);

    // Each state it has been through, with who moved it and when, out of the
    // activity log. A state with no line was never logged, and says nothing.
    const passed = (terminal ? [...order, collab.state] : order)
        .map((state) => ({
            state,
            event: (data?.timeline || []).find((e) => (e.after || {}).state === state),
        }))
        .filter(({ state, event }) => event || state === collab?.state);

    const tabs = data && [
        payment && {
            key: "payment",
            label: "Payment",
            node: (
                <Panel data-testid={IDS.payment}>
                    <div className="flex flex-wrap items-end justify-between gap-5">
                        <div>
                            <p className="text-meta text-muted-foreground">
                                {payment.state === "paid"
                                    ? "Paid to the creator"
                                    : "To pay the creator"}
                            </p>
                            <p
                                data-testid={DIDS.stat("payout")}
                                className="app-figure mt-1 text-[2.375rem] leading-none"
                            >
                                ₹{formatRupees(payment.creator_payout)}
                            </p>
                        </div>
                        {payment.state === "pending" && collab.dispute?.state !== "open" && (
                            <Button
                                data-testid={DIDS.action("mark-paid")}
                                onClick={() => setDialog({ kind: "mark-paid" })}
                                className="h-12 px-8"
                            >
                                Mark paid
                            </Button>
                        )}
                    </div>
                    <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-5 lg:grid-cols-4">
                        <Field label="Our fee">₹{formatRupees(payment.platform_fee)}</Field>
                        <Field label="The brand pays">
                            ₹{formatRupees(payment.brand_invoice_amount)}
                        </Field>
                        <Field label="Reference">{payment.reference || "None yet"}</Field>
                        <Field label="Paid on">
                            {payment.paid_at ? formatDateTime(payment.paid_at) : "Not paid yet"}
                        </Field>
                    </dl>
                    {/* What the brand owes us, which is a different debt from
                        what we owe the creator. Marking it sent starts the
                        clock on it. */}
                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-5">
                        <p className="mr-2 text-body font-semibold">
                            Brand's invoice:{" "}
                            <span data-testid={INVOICE.state}>
                                {INVOICE_WORDS[payment.invoice_state] || "Not sent"}
                            </span>
                            {payment.invoice?.overdue && (
                                <span data-testid={INVOICE.overdue} className="text-destructive">
                                    , {payment.invoice.days_overdue} days late
                                </span>
                            )}
                        </p>
                        {INVOICE_STATES.filter(
                            (r) => r.value !== (payment.invoice_state || "pending"),
                        ).map((row) => (
                            <Button
                                key={row.value}
                                variant="outline"
                                disabled={busy === `invoice-${row.value}`}
                                data-testid={INVOICE.set(row.value)}
                                onClick={() => setInvoice(payment.id, row)}
                            >
                                {row.label}
                            </Button>
                        ))}
                    </div>
                </Panel>
            ),
        },
        (data.performance || (data.delivered_states || []).includes(collab.state)) && {
            key: "performance",
            label: "Results",
            node: (
                <PerformancePanel
                    collaborationId={id}
                    performance={data.performance}
                    delivered={(data.delivered_states || []).includes(collab.state)}
                    onSaved={changed}
                />
            ),
        },
        {
            key: "history",
            label: "What happened",
            node: (
                <Panel>
                    <ol>
                        {passed.map(({ state, event }) => (
                            <li
                                key={state}
                                data-testid={IDS.step(state)}
                                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-border py-3.5 first:border-t-0"
                            >
                                <span className="text-body-lg font-semibold">
                                    {STATE_META[state]?.label || state}
                                </span>
                                <span className="text-meta text-muted-foreground">
                                    {event &&
                                        [event.actor_name, formatDateTime(event.created_at)]
                                            .filter(Boolean)
                                            .join(", ")}
                                </span>
                                {(event?.note ||
                                    (state === collab.state && collab.exit_reason)) && (
                                    <span className="w-full text-body text-muted-foreground">
                                        {event?.note || collab.exit_reason}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ol>
                    {/* Reasons somebody had to write at the time: a no-show, a
                        moved booking, a time the creator gave back. */}
                    {reasons && (
                        <dl
                            data-testid={IDS.reasons}
                            className="mt-2 space-y-3 border-t border-border pt-4"
                        >
                            {collab.no_show &&
                                reason(
                                    IDS.noShow,
                                    "Didn't turn up",
                                    collab.no_show.reported_at,
                                    collab.no_show.note || "No note was left.",
                                )}
                            {collab.reschedule_reason &&
                                reason(
                                    IDS.rescheduleReason,
                                    collab.reschedule_count > 1
                                        ? `Moved ${collab.reschedule_count} times`
                                        : "Moved",
                                    collab.rescheduled_at,
                                    collab.reschedule_reason,
                                )}
                            {collab.slot_cancel_reason &&
                                reason(
                                    IDS.slotCancelReason,
                                    "The creator gave back their time",
                                    collab.slot_cancelled_at,
                                    collab.slot_cancel_reason,
                                )}
                        </dl>
                    )}
                </Panel>
            ),
        },
    ];

    return (
        <div data-testid={IDS.page}>
            <ApplicationDetail
                backTo="/admin/campaigns"
                backLabel="Campaigns"
                entityLinks
                desk={{
                    primary,
                    menu,
                    onDecline: () => setDialog({ kind: "decline" }),
                    tabs: (tabs || []).filter(Boolean),
                    version,
                    onChanged: load,
                    above: <ReceivedEvidence collabId={id} record={collab?.on_behalf?.received} />,
                }}
            />

            <AdvanceDialog
                open={dialog.kind === "advance"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                mode={dialog.mode}
                collab={collab}
                feePercent={feePercent}
                submitting={busy === "advance"}
                onSubmit={(body) =>
                    act(
                        "advance",
                        () =>
                            api.post(`/admin/collaborations/${id}/advance`, {
                                to_state: dialog.mode,
                                ...body,
                            }),
                        `Moved to ${STATE_META[dialog.mode]?.label || dialog.mode}`,
                    )
                }
            />
            <OnBehalfActDialog
                open={dialog.kind === "act-on-behalf"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                action={dialog.action}
                creatorName={collab?.creator?.name}
                submitting={busy === "act-on-behalf"}
                onSubmit={(body) => actOnBehalf(dialog.action, body)}
            />
            <OnBehalfSlotDialog
                open={dialog.kind === "book-on-behalf"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                collab={collab}
                submitting={busy === "book-on-behalf"}
                onSubmit={(body) =>
                    act(
                        "book-on-behalf",
                        () => api.post(`/admin/collaborations/${id}/on-behalf/book-slot`, body),
                        "Booked on their behalf. The creator has been told",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "address-on-behalf"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="On the creator's behalf"
                title={`Confirm ${collab?.creator?.name || "the creator"}'s address`}
                description="Confirms the delivery address already on their profile. There is nothing to type, and a profile with no address is refused. The creator reads your reason, on their card and in a message, and is told to say now if the address is wrong."
                reasonLabel="Why (the creator reads this)"
                placeholder="e.g. You confirmed it with us on the phone"
                confirmLabel="Confirm it for them"
                submitting={busy === "address-on-behalf"}
                onSubmit={(body) =>
                    act(
                        "address-on-behalf",
                        () =>
                            api.post(`/admin/collaborations/${id}/on-behalf/confirm-address`, {
                                reason: body.reason,
                            }),
                        "Address confirmed on their behalf. The creator has been told",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "decline"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Say no"
                title={`Turn down ${collab?.creator?.name || "this creator"}?`}
                description="They are told why. Nothing was agreed, so nothing is owed."
                confirmLabel="Say no"
                submitting={busy === "decline"}
                onSubmit={(body) =>
                    act(
                        "decline",
                        () => api.post(`/admin/collaborations/${id}/decline`, body),
                        "Turned down. The creator has been told",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "revert"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Step back"
                title={collab?.creator?.name}
                description="Moves this application back one step. Your reason stays in the activity log."
                confirmLabel="Step back"
                submitting={busy === "revert"}
                onSubmit={(body) =>
                    act(
                        "revert",
                        () => api.post(`/admin/collaborations/${id}/revert`, body),
                        "Stepped back",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "cancel"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Cancel"
                title={collab?.creator?.name}
                description="Ends this collaboration. The creator is told, their slot is released, and this cannot be undone. How much notice this gives is recorded for you, so count back from the shoot before deciding on a fee."
                confirmLabel="Cancel it"
                destructive
                submitting={busy === "cancel"}
                extras={[
                    {
                        name: "kill_fee",
                        label: "Cancellation fee",
                        type: "number",
                        // **What we owe them, as decided, not calculated.**
                        // There is no schedule of notice periods in this
                        // product; inventing one would apply it to
                        // arrangements nobody agreed it against.
                        hint: "Leave blank if none is owed. Raises a payable row and tells the creator the amount.",
                        placeholder: "e.g. 2000",
                    },
                ]}
                onSubmit={(body) =>
                    act(
                        "cancel",
                        () => api.post(`/admin/collaborations/${id}/cancel`, body),
                        "Cancelled",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "mark-paid"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Mark paid"
                title={`₹${formatRupees(payment?.creator_payout)} to ${collab?.creator?.name || "the creator"}`}
                description="Records that the money has left. The creator is notified."
                reasonLabel="Note"
                confirmLabel="Mark paid"
                submitting={busy === "mark-paid"}
                extras={[
                    {
                        // **`payment_reference`, which is what the server
                        // reads.** This said `reference`, so every mark-paid
                        // from this page answered 422 on a required field the
                        // form was filling in under another name.
                        name: "payment_reference",
                        label: "Payment reference",
                        required: true,
                        placeholder: "UTR or transaction id",
                    },
                    {
                        name: "tds_amount",
                        label: "TDS withheld",
                        type: "number",
                        // **Recorded, never computed.** Which section applies
                        // and whether this creator is under the threshold this
                        // year change by finance act and by creator; a rate in
                        // code would be quietly wrong for somebody.
                        hint: "Leave blank if none applies. We record what you enter; the platform doesn't work the rate out.",
                        placeholder: "e.g. 800",
                    },
                ]}
                onSubmit={(body) =>
                    act(
                        "mark-paid",
                        () =>
                            api.post(`/admin/payments/${payment.id}/mark_paid`, {
                                payment_reference: body.payment_reference,
                                // Three states, and the form can only express
                                // two: a figure means it applies, blank means
                                // none does. "Nobody has looked yet" is the
                                // state a payment is in *before* this dialog.
                                tds_applicable: body.tds_amount != null,
                                tds_amount: body.tds_amount,
                            }),
                        "Marked paid",
                    )
                }
            />
        </div>
    );
}
