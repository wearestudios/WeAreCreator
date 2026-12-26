// Saying yes or no to a creator, on the campaign's board and on the brand's
// home. One pair, so the two cannot ask for different things.
import React, { useEffect, useState } from "react";
import { IndianRupee, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney, overBudgetBy } from "@/lib/budget";
import { formatRupees } from "@/lib/compensation";

export function AcceptDialog({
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
            setErr("Enter the fee.");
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
                        Accept {applicant?.creator?.name}?
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-meta text-muted-foreground">
                        The creator is notified. Our team then confirms the fee and the booking.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    <div>
                        <Label
                            htmlFor="accept-amount"
                            className="text-label text-muted-foreground"
                        >
                            Fee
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
                                "The travel allowance on this campaign, the same for every creator."
                            ) : (
                                <>
                                    Requested ₹{formatRupees(applicant?.quoted_rate)}
                                    {budget != null
                                        ? ` · your budget is ₹${formatRupees(budget)} per creator.`
                                        : " · this campaign is barter."}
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
                            placeholder="For example: accepted at the top of our budget."
                        />
                    </div>

                    {over != null && (
                        <p
                            data-testid="accept-over-budget"
                            className="rounded-lg bg-state-rejected-wash px-3 py-2 text-meta text-state-rejected"
                        >
                            {formatMoney(over)} more than the remaining budget
                            {budgetBlock ? ` (${formatMoney(budgetBlock.remaining)} remaining)` : ""}. Agree a lower fee, or ask us to raise the budget.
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
                                className="rounded-control border-input bg-transparent hover:bg-muted"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            data-testid="accept-confirm-btn"
                            disabled={busy || over != null}
                            className="rounded-control font-semibold"
                        >
                            {busy ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Accepting…
                                </>
                            ) : (
                                <>
                                    Accept
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function ReasonDialog({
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
            setErr("Describe what needs to change. The creator sees this.");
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
                                className="rounded-control border-input bg-transparent hover:bg-muted"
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
                                    ? "rounded-control border border-state-rejected/40 bg-transparent text-state-rejected hover:bg-state-rejected-wash"
                                    : "rounded-control bg-primary text-primary-foreground hover:bg-primary-hover"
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

/** Turning somebody down. The reason is optional and the creator reads it. */
export const DeclineDialog = ({ applicant, ...props }) => (
    <ReasonDialog
        kicker="Decline creator"
        title={applicant?.creator?.name || "Decline"}
        description="The creator is told. A short reason helps them apply better next time."
        label="Reason (optional)"
        placeholder="For example: we need a more food-focused audience this time."
        confirmLabel="Decline creator"
        destructive
        {...props}
    />
);
