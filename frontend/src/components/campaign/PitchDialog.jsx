// Pitching for a brief: two lines and a fee.
import React, { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PRIMARY_BUTTON } from "@/components/creator/CreatorPage";
import { api, formatApiError } from "@/lib/api";
import { compensationType, feeFigure, formatInr, isBarter, isTravelOnly } from "@/lib/compensation";
import { notifyInfo, notifySuccess } from "@/lib/feedback";

const feeNote = (campaign) => {
    if (isBarter(campaign)) {
        return "This campaign is barter, so no fee is paid. Enter your usual rate, or 0.";
    }
    if (isTravelOnly(campaign)) {
        return "This campaign pays a travel allowance and no fee. It is the same for every creator.";
    }
    return "You receive 100% of this amount. The platform fee is charged to the brand on top.";
};

export default function PitchDialog({ open, onOpenChange, campaign, onApplied }) {
    const [pitch, setPitch] = useState("");
    const [rate, setRate] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const travel = isTravelOnly(campaign);
    const guide = feeFigure(campaign?.budget_per_creator);

    // Re-seed the rate from the campaign budget every time the dialog opens.
    // Not on a barter brief: the stored budget is a leftover from before we
    // converted it, so pre-filling it would quote a fee nobody is paying.
    useEffect(() => {
        if (open && campaign) {
            setPitch("");
            setRate(
                !isBarter(campaign) && campaign.budget_per_creator > 0
                    ? String(campaign.budget_per_creator)
                    : "",
            );
            setError("");
        }
    }, [open, campaign]);

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        const trimmedPitch = pitch.trim();
        if (!trimmedPitch) {
            setError("Write a line or two about what you would make.");
            return;
        }
        // A travel allowance is set by the brief, so there is no rate to ask
        // for; the re-seed above already holds the allowance.
        const numericRate = Number(rate);
        const lowest = isBarter(campaign) ? 0 : 1;
        if (rate === "" || !Number.isFinite(numericRate) || numericRate < lowest) {
            setError("Enter your fee.");
            return;
        }
        setSubmitting(true);
        try {
            const { data } = await api.post(`/campaigns/${campaign.id}/apply`, {
                pitch: trimmedPitch,
                quoted_rate: numericRate,
            });
            notifySuccess("Application sent");
            onApplied(data);
            onOpenChange(false);
        } catch (err) {
            if (err?.response?.status === 409) {
                onApplied({ duplicate: true });
                onOpenChange(false);
                notifyInfo("You have already applied to this campaign");
            } else {
                setError(formatApiError(err));
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent data-testid="apply-dialog" className="max-w-lg">
                <DialogHeader className="text-left">
                    <DialogTitle className="text-h2">Your application</DialogTitle>
                    <DialogDescription className="text-body text-muted-foreground">
                        {[campaign?.title, campaign?.brand_name].filter(Boolean).join(", ")}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="space-y-5">
                    <div className="rounded-xl bg-card p-5 shadow-card focus-within:ring-2 focus-within:ring-ring">
                        <Label htmlFor="apply-rate" className="text-body text-muted-foreground">
                            {travel ? "Travel allowance" : "Your fee"}
                        </Label>
                        <div className="app-figure mt-1 flex items-baseline text-h1">
                            <span aria-hidden="true">₹</span>
                            <Input
                                id="apply-rate"
                                data-testid="apply-rate-input"
                                readOnly={travel}
                                type="number"
                                min="0"
                                step="100"
                                inputMode="numeric"
                                value={rate}
                                onChange={(e) => setRate(e.target.value)}
                                placeholder="0"
                                className="app-figure h-12 border-0 bg-transparent px-1 text-h1 shadow-none md:h-12 md:text-h1 [appearance:textfield] focus-visible:ring-0 focus-visible:ring-offset-0 [&::-webkit-inner-spin-button]:appearance-none"
                            />
                        </div>
                        <p
                            data-testid="apply-fee-note"
                            className="mt-2 flex items-start gap-2 text-meta leading-relaxed"
                        >
                            <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none" />
                            {feeNote(campaign)}
                        </p>
                        {!isBarter(campaign) && !travel && (
                            <p className="mt-2 text-meta text-muted-foreground">
                                {guide == null
                                    ? "This campaign has no guide fee. The fee is agreed with you before the shoot."
                                    : compensationType(campaign) === "negotiated"
                                      ? `The guide fee is ${formatInr(guide)}. You can ask for more or less.`
                                      : `The fee for this campaign is ${formatInr(guide)}.`}
                            </p>
                        )}
                    </div>

                    <div>
                        <Label htmlFor="apply-pitch" className="text-body font-semibold">
                            What would you make?
                        </Label>
                        <Textarea
                            id="apply-pitch"
                            data-testid="apply-pitch-input"
                            rows={4}
                            maxLength={1000}
                            value={pitch}
                            onChange={(e) => setPitch(e.target.value)}
                            className="mt-2 min-h-[7rem] rounded-lg bg-card p-4"
                            placeholder="One or two lines, plus one similar job you have done."
                        />
                        <p className="mt-2 text-meta text-muted-foreground">
                            The brand sees this, but never your phone number or address.
                        </p>
                    </div>

                    {error && (
                        <p
                            data-testid="apply-error"
                            role="alert"
                            className="text-body text-destructive"
                        >
                            {error}
                        </p>
                    )}

                    <Button
                        type="submit"
                        data-testid="apply-submit-btn"
                        disabled={submitting}
                        className={PRIMARY_BUTTON}
                    >
                        {submitting && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                        {submitting ? "Sending…" : "Send application"}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}
