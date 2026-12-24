// Every admin action that undoes, stops or claws something back goes through
// one of these. The server requires a reason on all of them; so does this, and
// for the same reason — the audit log is read a week later by somebody who
// wasn't there.
import React, { useEffect, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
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
import {
    ADMIN_ADVANCE,
    ADMIN_CAMPAIGN_EDIT,
    ADMIN_CONFIRM,
    ADMIN_ON_BEHALF,
    BUDGET,
} from "@/constants/testIds";
// The full list, barter included — this is the admin surface, and the only one
// that gets it. The brand form imports BRAND_COMPENSATION_OPTIONS instead.
import {
    ALL_COMPENSATION_OPTIONS,
    DEFAULT_COMPENSATION_TYPE,
    compensationType,
    formatFee,
} from "@/lib/compensation";
import DeliverablePicker, {
    emptyDeliverables,
    fromDeliverableItems,
    toDeliverableItems,
} from "@/components/DeliverablePicker";
import { formatDateTime, formatRupees } from "./shared";
import { fromLocalInput, localInputValue } from "@/lib/time";
import { api, formatApiError } from "@/lib/api";
import {
    SCHEDULING_DATE_LABELS,
    schedulingDateFields,
} from "@/lib/schedulingShape";
import { DRAFT_REVIEW_DAYS_MAX, DRAFT_REVIEW_DAYS_MIN } from "@/lib/reviewWindow";

// The server's ReasonPayload floor. Enforced here too so a three-character
// "no" is refused before it becomes a round trip.
const MIN_REASON = 3;

/**
 * Confirm an action, collecting the reason it required.
 *
 * `extra` renders an additional field above the reason (the payment reference
 * on a payout, for example) and its value is merged into what `onSubmit`
 * receives.
 */
export function ConfirmDialog({
    open,
    onOpenChange,
    kicker,
    title,
    description,
    reasonLabel = "Reason",
    placeholder,
    confirmLabel = "Confirm",
    destructive = false,
    submitting = false,
    // **A reason is required by default and optional where it is genuinely
    // not needed.** Every single-record decision that reaches this dialog is
    // a rejection or a removal, so demanding one is right — but bulk approve
    // is the one case where insisting on a sentence would be asking somebody
    // to justify agreeing with fifty profiles they have just read.
    requireReason = true,
    extra = null,
    // **More than one field, for the handful of decisions that need it.**
    // Recording a payout has to capture the reference *and* what was withheld,
    // and a second dialog for the second field would be a second definition of
    // marking a payment paid. `extra` stays for the single-field call sites;
    // this is the same thing as a list.
    extras = null,
    onSubmit,
}) {
    const fields = extras || (extra ? [extra] : []);
    const [reason, setReason] = useState("");
    const [values, setValues] = useState({});
    const [err, setErr] = useState("");

    useEffect(() => {
        if (open) {
            setReason("");
            setValues({});
            setErr("");
        }
    }, [open]);

    const submit = (e) => {
        e.preventDefault();
        if (requireReason && reason.trim().length < MIN_REASON) {
            setErr("Give a reason — it's shown in the audit log and to the person affected.");
            return;
        }
        const missing = fields.find((f) => f.required && !String(values[f.name] || "").trim());
        if (missing) {
            setErr(`${missing.label} is required.`);
            return;
        }
        setErr("");
        onSubmit({
            reason: reason.trim(),
            ...Object.fromEntries(
                fields.map((f) => {
                    const raw = String(values[f.name] ?? "").trim();
                    if (!raw) return [f.name, null];
                    // A number field sends a number: `"800"` in a currency
                    // column is a string that sorts next to `"1,200"`.
                    return [f.name, f.type === "number" ? Number(raw) : raw];
                }),
            ),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid={ADMIN_CONFIRM.dialog}
                // The shared dialog primitive grains itself, and it is on
                // nineteen other surfaces — so the grain is turned off here
                // rather than there. `!` because the two utilities sit in the
                // same layer and the class order does not decide it: measured,
                // the plain form lost.
                className="max-w-md rounded-md border border-border bg-card ![background-image:none]"
            >
                <DialogHeader className="text-left">
                    {kicker && (
                        <p className="text-label text-primary-ink">
                            {kicker}
                        </p>
                    )}
                    <DialogTitle
                        data-testid={ADMIN_CONFIRM.title}
                        className="mt-3 font-bold text-h3 leading-tight"
                    >
                        {title}
                    </DialogTitle>
                    {description && (
                        <DialogDescription className="mt-2 text-body leading-relaxed text-muted-foreground">
                            {description}
                        </DialogDescription>
                    )}
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    {fields.map((f, i) => (
                        <div key={f.name}>
                            <Label
                                htmlFor={`admin-confirm-extra-${f.name}`}
                                className="text-label text-muted-foreground"
                            >
                                {f.label}
                            </Label>
                            {f.hint && (
                                <p className="mt-1 text-label leading-snug text-muted-foreground/70">
                                    {f.hint}
                                </p>
                            )}
                            <Input
                                id={`admin-confirm-extra-${f.name}`}
                                // The first field keeps the id every existing
                                // test and call site already writes against.
                                data-testid={
                                    i === 0 ? ADMIN_CONFIRM.extra : ADMIN_CONFIRM.extraField(f.name)
                                }
                                type={f.type || "text"}
                                min={f.type === "number" ? "0" : undefined}
                                value={values[f.name] ?? ""}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                                }
                                maxLength={f.type === "number" ? undefined : 140}
                                placeholder={f.placeholder}
                                className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                            />
                        </div>
                    ))}

                    {/* `reasonLabel={null}`: a form with nothing to explain. */}
                    {reasonLabel && (
                        <div>
                            <Label
                                htmlFor="admin-confirm-reason"
                                className="text-label text-muted-foreground"
                            >
                                {reasonLabel}
                            </Label>
                            <Textarea
                                id="admin-confirm-reason"
                                data-testid={ADMIN_CONFIRM.reason}
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                maxLength={500}
                                rows={3}
                                placeholder={placeholder}
                                className="mt-2 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                            />
                        </div>
                    )}

                    {err && (
                        <p data-testid={ADMIN_CONFIRM.error} className="text-meta text-destructive">
                            {err}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                data-testid={ADMIN_CONFIRM.cancel}
                                className="rounded-full border-border bg-transparent hover:bg-tint/5"
                            >
                                Back
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={submitting}
                            data-testid={ADMIN_CONFIRM.submit}
                            className={
                                destructive
                                    ? "rounded-full border border-state-rejected/40 bg-transparent text-state-rejected hover:bg-state-rejected-wash"
                                    : "rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                            }
                        >
                            {submitting ? (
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

// A local datetime for <input type="datetime-local">, defaulted a week out.
const defaultSlotValue = () => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
        d.getHours(),
    )}:${pad(d.getMinutes())}`;
};

/**
 * The three forward steps that need a number or a date before they can happen.
 * Every other step advances on a click, so it never opens this.
 */
export function AdvanceDialog({
    open,
    onOpenChange,
    mode,
    collab,
    onSubmit,
    submitting,
    feePercent,
}) {
    const [amount, setAmount] = useState("");
    const [fee, setFee] = useState("");
    const [overrideFee, setOverrideFee] = useState(false);
    const [slot, setSlot] = useState("");
    const [location, setLocation] = useState("");
    const [err, setErr] = useState("");

    useEffect(() => {
        if (!open) return;
        setErr("");
        if (mode === "commercial_agreed") {
            setAmount(
                collab?.quoted_rate != null
                    ? String(collab.quoted_rate)
                    : collab?.campaign?.budget_per_creator != null
                    ? String(collab.campaign.budget_per_creator)
                    : "",
            );
        } else if (mode === "in_payment") {
            // The fee comes from central config — this is a preview unless
            // somebody deliberately overrides it.
            const agreed = collab?.agreed_amount ?? 0;
            const pct = feePercent ?? 15;
            setFee(agreed > 0 ? String(Math.round((agreed * pct) / 100)) : "");
            setOverrideFee(false);
        } else if (mode === "slot_booked") {
            setSlot(defaultSlotValue());
            setLocation("");
        }
    }, [open, mode, collab, feePercent]);

    const submit = (e) => {
        e.preventDefault();
        setErr("");
        if (mode === "commercial_agreed") {
            const n = Number(amount);
            if (!Number.isFinite(n) || n < 0) {
                setErr("Enter a valid agreed amount.");
                return;
            }
            onSubmit({ agreed_amount: n });
        } else if (mode === "in_payment") {
            if (!overrideFee) {
                onSubmit({});
                return;
            }
            const n = Number(fee);
            if (!Number.isFinite(n) || n < 0) {
                setErr("Enter a valid platform fee.");
                return;
            }
            onSubmit({ platform_fee: n });
        } else if (mode === "slot_booked") {
            if (!slot) {
                setErr("Pick the date and time of the shoot.");
                return;
            }
            const when = new Date(slot);
            if (Number.isNaN(when.getTime())) {
                setErr("That date doesn't look right.");
                return;
            }
            onSubmit({
                scheduled_at: when.toISOString(),
                location_note: location.trim() || null,
            });
        } else {
            onSubmit({});
        }
    };

    const title =
        mode === "commercial_agreed"
            ? "Agree the commercials"
            : mode === "in_payment"
            ? "Move to payment"
            : mode === "slot_booked"
            ? "Book the slot"
            : "";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid={ADMIN_ADVANCE.dialog}
                // The shared dialog primitive grains itself, and it is on
                // nineteen other surfaces — so the grain is turned off here
                // rather than there. `!` because the two utilities sit in the
                // same layer and the class order does not decide it: measured,
                // the plain form lost.
                className="max-w-md rounded-md border border-border bg-card ![background-image:none]"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary-ink">
                        Collaboration transition
                    </p>
                    <DialogTitle className="mt-3 font-bold text-h3 leading-tight">
                        {title}
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-meta text-muted-foreground">
                        {collab?.campaign?.title} · {collab?.creator?.name || "Creator"}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    {mode === "commercial_agreed" && (
                        <div>
                            <Label
                                htmlFor="ad-amt"
                                className="text-label text-muted-foreground"
                            >
                                Final agreed amount
                            </Label>
                            <Input
                                id="ad-amt"
                                data-testid={ADMIN_ADVANCE.amount}
                                type="number"
                                min="0"
                                step="500"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                                placeholder="e.g. 8000"
                            />
                            <p className="mt-2 text-meta text-muted-foreground">
                                Creator quoted ₹{formatRupees(collab?.quoted_rate)} · brand budget{" "}
                                {formatFee(collab?.campaign?.budget_per_creator)}
                            </p>
                        </div>
                    )}

                    {mode === "slot_booked" && (
                        <>
                            <div>
                                <Label
                                    htmlFor="ad-slot"
                                    className="text-label text-muted-foreground"
                                >
                                    Date and time of the shoot
                                </Label>
                                <Input
                                    id="ad-slot"
                                    data-testid={ADMIN_ADVANCE.slot}
                                    type="datetime-local"
                                    value={slot}
                                    onChange={(e) => setSlot(e.target.value)}
                                    className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                                />
                            </div>
                            <div>
                                <Label
                                    htmlFor="ad-loc"
                                    className="text-label text-muted-foreground"
                                >
                                    Where (optional)
                                </Label>
                                <Input
                                    id="ad-loc"
                                    data-testid={ADMIN_ADVANCE.location}
                                    value={location}
                                    onChange={(e) => setLocation(e.target.value)}
                                    maxLength={200}
                                    placeholder="e.g. Ask for Priya at the counter"
                                    className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                                />
                            </div>
                        </>
                    )}

                    {mode === "in_payment" && (
                        <div className="space-y-3">
                            <p className="text-meta text-muted-foreground">
                                Creator is paid ₹{formatRupees(collab?.agreed_amount)} in full. Our
                                margin of {feePercent ?? 15}% is added on top of the brand's invoice.
                            </p>
                            <label className="flex items-center gap-2 text-meta text-muted-foreground">
                                <input
                                    type="checkbox"
                                    data-testid={ADMIN_ADVANCE.feeOverride}
                                    checked={overrideFee}
                                    onChange={(e) => setOverrideFee(e.target.checked)}
                                    className="h-3.5 w-3.5 accent-primary"
                                />
                                Override the fee for this one
                            </label>
                            {overrideFee && (
                                <Input
                                    data-testid={ADMIN_ADVANCE.fee}
                                    type="number"
                                    min="0"
                                    step="100"
                                    value={fee}
                                    onChange={(e) => setFee(e.target.value)}
                                    className="h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                                />
                            )}
                        </div>
                    )}

                    {err && (
                        <p data-testid={ADMIN_ADVANCE.error} className="text-meta text-destructive">
                            {err}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                data-testid={ADMIN_ADVANCE.cancel}
                                className="rounded-full border-border bg-transparent hover:bg-tint/5"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={submitting}
                            data-testid={ADMIN_ADVANCE.submit}
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Saving…
                                </>
                            ) : (
                                <>
                                    Confirm
                                    <ArrowRight className="ml-2 h-4 w-4" />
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
 * Correcting a live campaign. Only the fields support actually gets asked to
 * change — the whole brief is the brand's to rewrite, not ours.
 *
 * This dialog is also the one place in the product that can make a campaign
 * barter. `PATCH /admin/campaigns/{id}` is the only route that accepts it; both
 * brand write paths refuse it outright. That asymmetry is the feature, not an
 * oversight — barter is a WeAre arrangement, so it is set by someone who has
 * read the brief rather than picked from a self-serve form.
 */
export function CampaignEditDialog({ campaign, open, onOpenChange, onSubmit, submitting }) {
    const [title, setTitle] = useState("");
    // **The dates, which had no field anywhere in the console.** The health
    // panel offers "Extend the dates" on an underfilling brief and the link
    // landed on this page with nothing to open — the way out of the problem it
    // names was the one thing an admin could not do here.
    const [dates, setDates] = useState({});
    const [budget, setBudget] = useState("");
    // The cap on the whole brief. `""` means no cap, and clearing a cap that
    // was set has to travel as an explicit null — see the diff below.
    const [totalBudget, setTotalBudget] = useState("");
    const [compensation, setCompensation] = useState(DEFAULT_COMPENSATION_TYPE);
    const [needed, setNeeded] = useState("");
    // The same structured picker the brand's form uses. An admin editing a
    // brief and a brand posting one must produce the same shape, or the
    // console becomes the way a campaign ends up with prose again.
    const [deliverables, setDeliverables] = useState(emptyDeliverables());
    // The draft review window — the admin's override of what the brand set.
    const [reviewDays, setReviewDays] = useState("");
    const [err, setErr] = useState("");

    useEffect(() => {
        if (!open || !campaign) return;
        setReviewDays(campaign.draft_review_days != null ? String(campaign.draft_review_days) : "");
        setTitle(campaign.title || "");
        setBudget(campaign.budget_per_creator != null ? String(campaign.budget_per_creator) : "");
        setTotalBudget(campaign.total_budget != null ? String(campaign.total_budget) : "");
        setCompensation(compensationType(campaign));
        setNeeded(campaign.creators_needed != null ? String(campaign.creators_needed) : "");
        setDeliverables(fromDeliverableItems(campaign.deliverable_items));
        // `datetime-local` wants "YYYY-MM-DDTHH:mm" in the *reader's* zone,
        // and this operation reads in IST — `localInputValue` is the one place
        // that conversion happens, for the reason `timeKey` exists.
        setDates(
            Object.fromEntries(
                schedulingDateFields(campaign).map((f) => [f, localInputValue(campaign[f])]),
            ),
        );
        setErr("");
    }, [open, campaign]);

    const submit = (e) => {
        e.preventDefault();
        const changes = {};
        if (title.trim() && title.trim() !== campaign.title) changes.title = title.trim();
        // Sent only when it actually changed: the resolver refuses an empty
        // ask, so posting the picker's state unconditionally would 422 every
        // edit of a brief written before this field existed.
        const items = toDeliverableItems(deliverables);
        const wasItems = toDeliverableItems(fromDeliverableItems(campaign.deliverable_items));
        if (items.length > 0 && JSON.stringify(items) !== JSON.stringify(wasItems)) {
            changes.deliverable_items = items;
        }
        const b = Number(budget);
        if (budget !== "" && b !== campaign.budget_per_creator) {
            if (!Number.isFinite(b) || b < 0) {
                setErr("Enter a valid budget.");
                return;
            }
            changes.budget_per_creator = b;
        }
        // **Cleared sends `null`, not nothing.** The edit handler reads an
        // omitted key as "leave it alone" and a null as "clear it", so a cap
        // set by mistake could otherwise only ever be lowered.
        const cleared = String(totalBudget).trim() === "";
        const t = cleared ? null : Number(totalBudget);
        if (t !== (campaign.total_budget ?? null)) {
            if (!cleared && (!Number.isFinite(t) || t < 0)) {
                setErr("Enter a valid total budget.");
                return;
            }
            changes.total_budget = t;
        }
        if (compensation !== compensationType(campaign)) {
            changes.compensation_type = compensation;
        }
        const n = Number(needed);
        if (needed !== "" && n !== campaign.creators_needed) {
            if (!Number.isInteger(n) || n < 1) {
                setErr("Creators needed has to be at least 1.");
                return;
            }
            changes.creators_needed = n;
        }
        // Sent only where the value actually moved, so an edit of the title
        // does not re-write a date to the same instant it already held — and,
        // more to the point, does not send a field this campaign type refuses.
        for (const field of schedulingDateFields(campaign)) {
            const typed = (dates[field] || "").trim();
            const was = localInputValue(campaign[field]);
            if (typed === was) continue;
            if (!typed) continue;
            const iso = fromLocalInput(typed);
            if (!iso) {
                setErr("That date doesn't look right.");
                return;
            }
            changes[field] = iso;
        }
        const d = Number(reviewDays);
        if (campaign.requires_draft_approval && reviewDays !== "" && d !== campaign.draft_review_days) {
            if (!Number.isInteger(d) || d < DRAFT_REVIEW_DAYS_MIN || d > DRAFT_REVIEW_DAYS_MAX) {
                setErr(
                    `Days to review a draft has to be ${DRAFT_REVIEW_DAYS_MIN} to ${DRAFT_REVIEW_DAYS_MAX}.`,
                );
                return;
            }
            changes.draft_review_days = d;
        }
        if (Object.keys(changes).length === 0) {
            setErr("Nothing has changed.");
            return;
        }
        setErr("");
        onSubmit(changes);
    };

    const filled = campaign?.filled_slots ?? 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid={ADMIN_CAMPAIGN_EDIT.dialog}
                // The shared dialog primitive grains itself, and it is on
                // nineteen other surfaces — so the grain is turned off here
                // rather than there. `!` because the two utilities sit in the
                // same layer and the class order does not decide it: measured,
                // the plain form lost.
                className="max-w-md rounded-md border border-border bg-card ![background-image:none]"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary-ink">
                        Edit campaign
                    </p>
                    <DialogTitle className="mt-3 font-bold text-h3 leading-tight">
                        {campaign?.title}
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-meta text-muted-foreground">
                        {campaign?.brand_name || "Unknown brand"} · changes show on the creator
                        feed straight away.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    <div>
                        <Label htmlFor="ce-title" className="text-label text-muted-foreground">
                            Title
                        </Label>
                        <Input
                            id="ce-title"
                            data-testid={ADMIN_CAMPAIGN_EDIT.title}
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            maxLength={140}
                            className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                        />
                    </div>
                    <div>
                        <Label className="text-label text-muted-foreground">
                            Deliverables
                        </Label>
                        <div className="mt-2">
                            <DeliverablePicker
                                value={deliverables}
                                onChange={setDeliverables}
                                testid={ADMIN_CAMPAIGN_EDIT.deliverables}
                            />
                        </div>
                    </div>
                    <div>
                        <Label className="text-label text-muted-foreground">
                            What it pays
                        </Label>
                        <div
                            data-testid={ADMIN_CAMPAIGN_EDIT.compensation}
                            role="radiogroup"
                            aria-label="What the campaign pays"
                            className="mt-2 grid gap-2 sm:grid-cols-3"
                        >
                            {ALL_COMPENSATION_OPTIONS.map((opt) => {
                                const on = compensation === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        title={opt.blurb}
                                        data-testid={ADMIN_CAMPAIGN_EDIT.compensationOption(opt.value)}
                                        onClick={() => setCompensation(opt.value)}
                                        className={
                                            "min-h-[2.75rem] rounded-md border px-3 py-2 text-meta transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card " +
                                            (on
                                                ? "border-primary bg-primary/10 text-primary-ink"
                                                : "border-border bg-background/60 hover:border-tint/25")
                                        }
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                        {compensation === "travel" && (
                            <p className="mt-2 text-body leading-relaxed text-muted-foreground">
                                Creators see the amount as a travel allowance, never as a fee.
                            </p>
                        )}
                        {compensation === "barter" && (
                            <p className="mt-2 text-body leading-relaxed text-muted-foreground">
                                Creators will see this as barter, with no fee shown. The brand
                                can't set or undo this — only we can.
                            </p>
                        )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        {/* No cash figure on a barter brief. The stored budget
                          * is left as it was so switching back isn't lossy. */}
                        {compensation !== "barter" && (
                            <div>
                                <Label htmlFor="ce-budget" className="text-label text-muted-foreground">
                                    {compensation === "negotiated"
                                        ? "Budget per creator (guide)"
                                        : compensation === "travel"
                                          ? "Travel allowance per creator"
                                          : "Budget per creator"}
                                </Label>
                                <Input
                                    id="ce-budget"
                                    data-testid={ADMIN_CAMPAIGN_EDIT.budget}
                                    type="number"
                                    inputMode="numeric"
                                    min="0"
                                    step="500"
                                    value={budget}
                                    onChange={(e) => setBudget(e.target.value)}
                                    className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                                />
                            </div>
                        )}
                        <div>
                            <Label htmlFor="ce-needed" className="text-label text-muted-foreground">
                                Creators needed
                            </Label>
                            <Input
                                id="ce-needed"
                                data-testid={ADMIN_CAMPAIGN_EDIT.creatorsNeeded}
                                type="number"
                                min="1"
                                value={needed}
                                onChange={(e) => setNeeded(e.target.value)}
                                className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                            />
                            {filled > 0 && (
                                <p className="mt-2 text-meta text-muted-foreground">
                                    {filled} already confirmed — it can't go below that.
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Only where drafts are reviewed — a window on a brief
                        with no draft stage is a setting nothing reads. */}
                    {campaign?.requires_draft_approval && (
                        <div>
                            <Label htmlFor="ce-review-days" className="text-label text-muted-foreground">
                                Days to review a draft
                            </Label>
                            <Input
                                id="ce-review-days"
                                data-testid={ADMIN_CAMPAIGN_EDIT.reviewDays}
                                type="number"
                                min={DRAFT_REVIEW_DAYS_MIN}
                                max={DRAFT_REVIEW_DAYS_MAX}
                                value={reviewDays}
                                onChange={(e) => setReviewDays(e.target.value)}
                                className="mt-2 h-11 w-28 rounded-md border-tint/10 bg-background/60 focus-visible:ring-ring"
                            />
                            <p className="mt-2 text-sm text-muted-foreground">
                                An unanswered draft approves itself after this many days. Applies
                                to drafts sent from now on.
                            </p>
                        </div>
                    )}

                    {/* The cap on the whole brief. **"Extend the dates" was
                        not the only way out this dialog was missing** — a
                        brief blocked at its budget is fixed here or not at
                        all, and the health panel's own suggestion is to raise
                        it. Lowering it below what is committed is allowed on
                        purpose: that is a brand discovering it has overspent,
                        and refusing the edit would only hide it. */}
                    {compensation !== "barter" && (
                        <div className="max-w-xs">
                            <Label
                                htmlFor="ce-total-budget"
                                className="text-label text-muted-foreground"
                            >
                                Total campaign budget
                            </Label>
                            <Input
                                id="ce-total-budget"
                                data-testid={BUDGET.input}
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="1000"
                                value={totalBudget}
                                onChange={(e) => setTotalBudget(e.target.value)}
                                placeholder="No cap"
                                className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                            />
                            <p className="mt-2 text-meta text-muted-foreground">
                                Agreed fees draw down against this. Empty means no cap.
                            </p>
                        </div>
                    )}

                    {/* **Only the fields this type has.** The server refuses
                        the rest outright (`_SCHEDULING_BY_TYPE`), so a form
                        offering all three would produce a 422 the person
                        filling it in could do nothing about. */}
                    <div className="grid gap-4 sm:grid-cols-2">
                        {schedulingDateFields(campaign).map((field) => (
                            <div key={field}>
                                <Label
                                    htmlFor={`ce-${field}`}
                                    className="text-label text-muted-foreground"
                                >
                                    {SCHEDULING_DATE_LABELS[field]}
                                </Label>
                                <Input
                                    id={`ce-${field}`}
                                    data-testid={ADMIN_CAMPAIGN_EDIT.date(field)}
                                    type="datetime-local"
                                    value={dates[field] || ""}
                                    onChange={(e) =>
                                        setDates((d) => ({ ...d, [field]: e.target.value }))
                                    }
                                    className="mt-2 h-11 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                                />
                            </div>
                        ))}
                    </div>

                    {err && (
                        <p data-testid={ADMIN_CAMPAIGN_EDIT.error} className="text-meta text-destructive">
                            {err}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                data-testid={ADMIN_CAMPAIGN_EDIT.cancel}
                                className="rounded-full border-border bg-transparent hover:bg-tint/5"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={submitting}
                            data-testid={ADMIN_CAMPAIGN_EDIT.submit}
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Saving…
                                </>
                            ) : (
                                "Save changes"
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Booking one of the campaign's slots *for* a creator, as an audited override.
 *
 * `advance_collaboration` refuses `slot_booked` and keeps refusing it — an
 * admin advancing into it writes an appointment onto somebody's day as if
 * they made it. This is the separate door: the seat is still one of the
 * campaign's real slots (claimed through the same atomic `_claim_slot`), and
 * the one thing added is a reason **the creator will read** — it lands on
 * their card and in the WhatsApp telling them a day was booked for them, so
 * the box says so rather than reading as an internal note.
 *
 * The slots come from the campaign's own page payload rather than a second
 * endpoint, and a personal table asks for the time inside the window the
 * way the creator's own picker does — the server refuses a time on any
 * other type, so the field is absent there rather than present and 422ing.
 */
export function OnBehalfSlotDialog({
    open,
    onOpenChange,
    collab,
    onSubmit,
    submitting,
}) {
    const [slots, setSlots] = useState(null);
    const [campaignType, setCampaignType] = useState(null);
    const [slotId, setSlotId] = useState("");
    const [time, setTime] = useState("");
    const [reason, setReason] = useState("");
    const [err, setErr] = useState("");
    const campaignId = collab?.campaign?.id;

    useEffect(() => {
        if (!open || !campaignId) return undefined;
        let live = true;
        setSlots(null);
        setSlotId("");
        setTime("");
        setReason("");
        setErr("");
        api.get(`/admin/campaigns/${campaignId}`)
            .then(({ data }) => {
                if (!live) return;
                setSlots(data?.slots || []);
                setCampaignType(data?.campaign?.campaign_type || null);
            })
            .catch((e) => live && setErr(formatApiError(e)));
        return () => {
            live = false;
        };
    }, [open, campaignId]);

    const personalTable = campaignType === "personal_table";
    const chosen = (slots || []).find((s) => s.id === slotId);

    const submit = (e) => {
        e.preventDefault();
        if (!slotId) {
            setErr("Pick the slot they asked for.");
            return;
        }
        if (personalTable && !time) {
            setErr("Pick the time inside the window they asked for.");
            return;
        }
        if (reason.trim().length < MIN_REASON) {
            setErr("Say why you're booking this for them — the creator reads it.");
            return;
        }
        setErr("");
        onSubmit({
            slot_id: slotId,
            preferred_time: personalTable ? fromLocalInput(time) || null : null,
            reason: reason.trim(),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid={ADMIN_ON_BEHALF.dialog}
                className="max-w-md rounded-md border border-tint/10 bg-card ![background-image:none]"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary-ink">
                        On the creator's behalf
                    </p>
                    <DialogTitle className="mt-3 font-bold text-2xl leading-tight">
                        Book a slot for {collab?.creator?.name || "the creator"}
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        Booking is theirs to do. This records that WeAre did it for
                        them — on their card, in the audit log, and in a message to
                        them with your reason in it. They can still release it.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="mt-4 space-y-5">
                    <div>
                        <Label className="text-label text-muted-foreground">
                            Slot
                        </Label>
                        {slots === null && !err ? (
                            <p className="mt-2 text-sm text-muted-foreground">Loading slots…</p>
                        ) : (slots || []).length === 0 ? (
                            <p
                                data-testid={ADMIN_ON_BEHALF.slotsEmpty}
                                className="mt-2 text-sm text-muted-foreground"
                            >
                                This campaign has no slots yet. The manager sets them
                                on the campaign page.
                            </p>
                        ) : (
                            <ul data-testid={ADMIN_ON_BEHALF.slots} className="mt-2 space-y-2">
                                {slots.map((s) => {
                                    const full = (s.spots_left ?? 1) <= 0;
                                    return (
                                        <li key={s.id}>
                                            <label
                                                className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors duration-150 ${
                                                    slotId === s.id
                                                        ? "border-primary/50 bg-primary/10"
                                                        : "border-tint/10 hover:border-tint/25"
                                                } ${full ? "opacity-50" : ""}`}
                                            >
                                                <input
                                                    type="radio"
                                                    name="on-behalf-slot"
                                                    data-testid={ADMIN_ON_BEHALF.slot(s.id)}
                                                    value={s.id}
                                                    checked={slotId === s.id}
                                                    disabled={full}
                                                    onChange={() => setSlotId(s.id)}
                                                />
                                                <span className="min-w-0 flex-1">
                                                    {formatDateTime(s.starts_at)}
                                                    {s.ends_at ? ` – ${formatDateTime(s.ends_at)}` : ""}
                                                </span>
                                                <span className="text-sm text-muted-foreground">
                                                    {full ? "Full" : `${s.spots_left} left`}
                                                </span>
                                            </label>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    {personalTable && chosen && (
                        <div>
                            <Label
                                htmlFor="on-behalf-time"
                                className="text-label text-muted-foreground"
                            >
                                Time inside the window (IST)
                            </Label>
                            <Input
                                id="on-behalf-time"
                                data-testid={ADMIN_ON_BEHALF.time}
                                type="datetime-local"
                                min={localInputValue(chosen.starts_at)}
                                max={localInputValue(chosen.ends_at)}
                                value={time}
                                onChange={(e) => setTime(e.target.value)}
                                className="mt-2 h-11 rounded-md border-tint/10 bg-background/60 focus-visible:ring-ring"
                            />
                        </div>
                    )}

                    <div>
                        <Label
                            htmlFor="on-behalf-reason"
                            className="text-label text-muted-foreground"
                        >
                            Why — the creator reads this
                        </Label>
                        <Textarea
                            id="on-behalf-reason"
                            data-testid={ADMIN_ON_BEHALF.reason}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            rows={3}
                            placeholder="e.g. You asked us on the phone to put you down for Saturday"
                            className="mt-2 rounded-md border-tint/10 bg-background/60 focus-visible:ring-ring"
                        />
                    </div>

                    {err && (
                        <p
                            data-testid={ADMIN_ON_BEHALF.error}
                            className="text-sm text-destructive"
                        >
                            {err}
                        </p>
                    )}

                    <DialogFooter className="gap-2">
                        <DialogClose asChild>
                            <Button
                                type="button"
                                variant="outline"
                                data-testid={ADMIN_ON_BEHALF.cancel}
                                className="rounded-full border-tint/15 bg-transparent hover:bg-tint/5"
                            >
                                Cancel
                            </Button>
                        </DialogClose>
                        <Button
                            type="submit"
                            disabled={submitting || !slots || slots.length === 0}
                            data-testid={ADMIN_ON_BEHALF.submit}
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Booking…
                                </>
                            ) : (
                                <>
                                    Book it for them
                                    <ArrowRight className="ml-2 h-4 w-4" />
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
