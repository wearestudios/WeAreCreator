// When the two sides disagree about whether the work was done.
//
// A brand rejecting delivered content, or refusing to pay for it, used to
// leave the creator with nothing: the collaboration hung at
// `content_submitted` forever, the payment sat unmade, and the only recourse
// was a WhatsApp message to whoever answered. This is the recourse.
//
// **One component, three audiences, and it never asks what role is looking.**
// The server decides who may raise, who may withdraw and who may resolve, and
// sends the answer in `actions` — the same rule the shared application screen
// holds. What every party sees is identical: a mediation where the two sides
// read different accounts of what is being mediated is not one.
import React, { useState } from "react";
import { AlertOctagon, Loader2, Snowflake } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DISPUTE as IDS } from "@/constants/testIds";
import { formatDateTime } from "@/lib/time";

import { formatInr } from "@/lib/compensation";
/**
 * What an admin can decide. Mirrors `DISPUTE_RESOLUTIONS` in server.py — and
 * `cancelled` is deliberately one of the four: sometimes the honest answer is
 * that the arrangement should not have happened, and forcing a mediator to
 * pick "release" or "refund" when neither is right records the decision as
 * something it was not.
 */
const RESOLUTIONS = [
    { key: "release", label: "Pay in full", line: ({ amount }) => amount || "The whole fee" },
    { key: "partial_release", label: "Pay part", line: () => "You enter the amount" },
    { key: "refund", label: "Refund", line: ({ name }) => `No payment to ${name || "the creator"}` },
    { key: "cancelled", label: "Cancel the collaboration", line: () => "No payment is made" },
];

const WHO = { creator: "the creator", runner: "the campaign runner" };

/**
 * How it ends: one of four, an amount where there is one, and why.
 *
 * One form for the dispute queue and the panel on the collaboration, so the
 * two cannot offer different endings.
 */
export function DisputeResolution({ collaborationId, amount: fee, name, onDone, onCancel }) {
    const [resolution, setResolution] = useState("release");
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);

    const resolve = async () => {
        setBusy(true);
        try {
            await api.post(`/admin/disputes/${collaborationId}/resolve`, {
                resolution,
                note: note.trim(),
                amount: resolution === "partial_release" && amount !== "" ? Number(amount) : null,
            });
            notifySuccess("Dispute settled. Both sides have been told.");
            onDone?.();
        } catch (err) {
            notifyError(err, { fallback: "The decision couldn't be recorded." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3">
            <p className="text-body-lg font-semibold">Choose an outcome</p>
            <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
                {RESOLUTIONS.map((r) => (
                    <button
                        key={r.key}
                        type="button"
                        aria-pressed={resolution === r.key}
                        onClick={() => setResolution(r.key)}
                        data-testid={IDS.resolution(r.key)}
                        className={`rounded-lg border px-4 py-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                            resolution === r.key
                                ? "border-foreground bg-foreground text-background"
                                : "border-border bg-card hover:bg-muted"
                        }`}
                    >
                        <span className="block text-body-lg font-semibold">{r.label}</span>
                        <span
                            className={`block text-body ${resolution === r.key ? "" : "text-muted-foreground"}`}
                        >
                            {r.line({ amount: fee, name })}
                        </span>
                    </button>
                ))}
            </div>

            {/* Only where the decision has a figure in it. A number box on
                "refund the brand" is a question with no answer. */}
            {resolution === "partial_release" && (
                <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-label="Amount to pay the creator"
                    placeholder="How much goes to the creator"
                    data-testid={IDS.resolveAmount}
                    className="h-12 text-body-lg tabular-nums"
                />
            )}

            <Textarea
                rows={2}
                maxLength={2000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-label="Why"
                placeholder="Reason. Both sides read this."
                data-testid={IDS.resolveNote}
                className="rounded-lg text-body-lg"
            />

            <div className="flex flex-wrap gap-3">
                {onCancel && (
                    <Button
                        variant="outline"
                        onClick={onCancel}
                        className="h-14 flex-1 rounded-control text-body-lg font-semibold"
                    >
                        Not now
                    </Button>
                )}
                <Button
                    onClick={resolve}
                    disabled={
                        busy || !note.trim() || (resolution === "partial_release" && amount === "")
                    }
                    data-testid={IDS.resolveSubmit}
                    className="h-14 flex-[2] rounded-control text-body-lg font-semibold"
                >
                    {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                    Settle dispute
                </Button>
            </div>
        </div>
    );
}

/**
 * @param {object}   props.collaborationId
 * @param {object}   [props.dispute]   The server's block, or null.
 * @param {object}   [props.actions]   `can_raise_dispute`, `can_withdraw_dispute`,
 *   `can_resolve_dispute` — all decided server-side.
 * @param {function} props.onChanged   Refetch; the freeze changes what else the
 *   screen may offer, so the parent reloads rather than patching one field.
 */
export default function DisputePanel({ collaborationId, dispute, actions = {}, onChanged }) {
    const [raising, setRaising] = useState(false);
    const [reason, setReason] = useState("");
    const [resolving, setResolving] = useState(false);
    const [busy, setBusy] = useState(false);

    const open = dispute?.state === "open";

    // Nothing to say and nothing to offer: render nothing rather than an empty
    // box headed "Dispute", which reads as a fact about the collaboration.
    if (!dispute && !actions.can_raise_dispute) return null;

    const call = async (fn, success) => {
        setBusy(true);
        try {
            await fn();
            notifySuccess(success);
            setRaising(false);
            setReason("");
            onChanged?.();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be recorded." });
        } finally {
            setBusy(false);
        }
    };

    const raise = () =>
        call(
            () => api.post(`/disputes/${collaborationId}`, { reason: reason.trim() }),
            "Dispute raised. WeAre will review it.",
        );

    const withdraw = () =>
        call(
            () => api.post(`/disputes/${collaborationId}/withdraw`),
            "Dispute withdrawn. Work continues.",
        );

    return (
        <section
            data-testid={IDS.panel}
            // With nothing raised it is one quiet button, not a card about it.
            className={dispute || raising ? "app-card" : ""}
        >
            {(dispute || raising) && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="app-name">
                        {open ? "Dispute open" : dispute ? "Dispute settled" : "Raise a dispute"}
                    </h2>
                    {/* **The freeze is said, not implied.** Somebody wondering
                        why their payment has not moved is owed the reason on
                        the same screen, not in a support thread. */}
                    {open && dispute?.frozen && (
                        <span className="inline-flex h-9 items-center gap-1.5 rounded-control bg-foreground px-4 text-meta font-semibold text-background">
                            <Snowflake aria-hidden="true" className="h-4 w-4" />
                            Payment held
                        </span>
                    )}
                </div>
            )}

            {dispute && (
                <div className="mt-3 space-y-2">
                    <p className="text-body text-muted-foreground">
                        Raised by {WHO[dispute.raised_by_role] || "somebody"}
                        {dispute.raised_at ? ` on ${formatDateTime(dispute.raised_at)}` : ""}.
                    </p>
                    <p className="whitespace-pre-wrap text-body-lg">{dispute.reason}</p>

                    {dispute.state === "resolved" && (
                        <div className="rounded-lg bg-muted px-5 py-4">
                            <p className="text-body-lg font-semibold">
                                {dispute.resolution_label || dispute.resolution}
                                {typeof dispute.resolution_amount === "number"
                                    ? `: ${formatInr(dispute.resolution_amount)}`
                                    : ""}
                            </p>
                            {/* The reasoning, always. "Released" with nothing
                                beside it is a decision nobody can defend six
                                months later, and the party it went against is
                                the one who will ask. */}
                            <p className="mt-1 whitespace-pre-wrap text-body">
                                {dispute.resolution_note}
                            </p>
                            <p className="mt-1 text-meta text-muted-foreground">
                                Decided by {dispute.resolved_by_name || "WeAre"}
                                {dispute.resolved_at
                                    ? ` on ${formatDateTime(dispute.resolved_at)}`
                                    : ""}
                            </p>
                        </div>
                    )}
                    {dispute.state === "withdrawn" && (
                        <p className="text-meta text-muted-foreground">
                            Withdrawn. Nothing is on hold.
                        </p>
                    )}
                </div>
            )}

            {open && !dispute?.resolution && (
                <p className="mt-3 text-body text-muted-foreground">
                    WeAre is reviewing this. Nothing changes until it is decided, and both sides will be told the outcome and the reason.
                </p>
            )}

            <div
                className={`flex flex-wrap gap-2 ${dispute || raising ? "mt-4 empty:hidden" : ""}`}
            >
                {actions.can_raise_dispute && !raising && (
                    <Button
                        variant="outline"
                        onClick={() => setRaising(true)}
                        data-testid={IDS.open}
                        className="h-12 px-5"
                    >
                        <AlertOctagon className="mr-1.5 h-3.5 w-3.5" />
                        Raise a dispute
                    </Button>
                )}
                {actions.can_withdraw_dispute && (
                    <Button
                        variant="outline"
                        onClick={withdraw}
                        disabled={busy}
                        data-testid={IDS.withdraw}
                        className="h-12 px-5"
                    >
                        {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                        Withdraw dispute
                    </Button>
                )}
                {actions.can_resolve_dispute && !resolving && (
                    <Button
                        onClick={() => setResolving(true)}
                        data-testid={IDS.resolve}
                        className="h-12 px-6"
                    >
                        Decide
                    </Button>
                )}
            </div>

            {raising && (
                <div className="mt-3 space-y-2">
                    <Textarea
                        rows={3}
                        maxLength={2000}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="What happened, and the outcome you are asking for."
                        data-testid={IDS.reason}
                        className="rounded-lg text-body-lg"
                    />
                    <p className="text-meta text-muted-foreground">
                        This pauses the collaboration and any payment on it until WeAre decides. The other side is notified.
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            onClick={raise}
                            disabled={busy || reason.trim().length < 10}
                            data-testid={IDS.submit}
                            className="h-12 px-6"
                        >
                            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            Raise dispute
                        </Button>
                        <Button
                            variant="ghost"
                            onClick={() => setRaising(false)}
                            data-testid={IDS.cancel}
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            )}

            {resolving && (
                <div className="mt-4">
                    <DisputeResolution
                        collaborationId={collaborationId}
                        onDone={() => {
                            setResolving(false);
                            onChanged?.();
                        }}
                        onCancel={() => setResolving(false)}
                    />
                </div>
            )}
        </section>
    );
}
