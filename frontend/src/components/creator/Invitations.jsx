// Briefs a brand asked you to take.
//
// **An invitation used to exist only as a WhatsApp message.** It was written
// to the database and sent to a phone, and then had nowhere to live in the
// product: the applications view reads collaborations, and an invitation is
// not one until the creator pitches. So somebody who missed the message, or
// read it on a bus and meant to come back, had no way to find out they had
// been asked at all.
//
// It sits above the pitches now, in the same view, because being asked and
// asking are the same conversation from opposite ends — and it carries the
// two answers rather than a link to somewhere the answer might be.
//
// Accepting is applying: the server routes it through the same handler, so a
// rate and a line about why are what it needs. That is why Accept opens the
// same short form the campaign page does rather than committing silently —
// an application with no rate on it is one the brand cannot act on.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import BrandAvatar from "@/components/BrandAvatar";
import { formatCompensation, isBarter, isTravelOnly } from "@/lib/compensation";
import { CREATOR_APPLICATIONS as IDS } from "@/constants/testIds";

import BriefPhoto from "@/components/campaign/BriefPhoto";
import { formatDate } from "@/lib/time";

import BarterLabel from "@/components/BarterLabel";
export default function Invitations({ invitations, onChanged }) {
    const rows = (invitations || []).filter((i) => i.open);
    const [accepting, setAccepting] = useState(null);
    const [busyId, setBusyId] = useState(null);
    const [rate, setRate] = useState("");
    const [pitch, setPitch] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    if (rows.length === 0) return null;

    const openAccept = (invite) => {
        setError("");
        // Their fee is the obvious opening number, and the brief's is the
        // best guess we have at what this one pays.
        setRate(invite.budget_per_creator ? String(invite.budget_per_creator) : "");
        setPitch("");
        setAccepting(invite);
    };

    const accept = async () => {
        if (!accepting) return;
        const value = Number(rate);
        if (!pitch.trim()) return setError("Say a line about why you're right for it.");
        const lowest = isBarter(accepting) ? 0 : 1;
        if (!Number.isFinite(value) || value < lowest) return setError("Give the rate you want.");
        setSubmitting(true);
        setError("");
        try {
            await api.post(`/creator/invitations/${accepting.id}/accept`, {
                pitch: pitch.trim(),
                quoted_rate: value,
            });
            notifySuccess("Accepted — the brand has your pitch");
            setAccepting(null);
            await onChanged?.();
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setSubmitting(false);
        }
    };

    const decline = async (invite) => {
        setBusyId(invite.id);
        try {
            await api.post(`/creator/invitations/${invite.id}/decline`);
            notifySuccess("Declined");
            await onChanged?.();
        } catch (err) {
            notifyError(err);
        } finally {
            setBusyId(null);
        }
    };

    return (
        <>
            <section>
                <h2 className="text-h2">
                    {rows.length === 1 ? "You're invited" : `${rows.length} invitations`}
                </h2>
                <ul data-testid={IDS.invitationList} className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                    {rows.map((invite) => {
                        const when = invite.event_date || invite.start_date;
                        return (
                            <li key={invite.id} data-testid={IDS.invitation(invite.id)}>
                                <Link
                                    to={`/campaigns/${invite.campaign_id}`}
                                    className="group block"
                                >
                                    <BriefPhoto
                                        campaign={{
                                            id: invite.campaign_id,
                                            cover_image_url: invite.cover_image_url,
                                            brand_name: invite.brand_name,
                                            title: invite.campaign_title,
                                        }}
                                        fee={formatCompensation(invite).text}
                                        when={
                                            when
                                                ? formatDate(when, {
                                                      month: "short",
                                                      day: "numeric",
                                                      year: undefined,
                                                  })
                                                : null
                                        }
                                    >
                                        <span className="flex items-center gap-2 text-meta font-medium">
                                            <BrandAvatar brand={invite} size="h-6 w-6" />
                                            <span className="truncate">
                                                {invite.brand_name || "A brand"}
                                                {invite.area ? `, ${invite.area}` : ""}
                                            </span>
                                        </span>
                                        <span className="app-name mt-1 block group-hover:underline">
                                            {invite.campaign_title || "Untitled campaign"}
                                        </span>
                                    </BriefPhoto>
                                </Link>

                                {/* An invitation to a barter brief says so: the
                                    creator may have barter off in their feed, and
                                    this is the one way one still reaches them. */}
                                <BarterLabel campaign={invite} id={invite.id} className="mt-3" />

                                {/* What they said when they asked. It is the
                                    reason this is not a mailshot. */}
                                {invite.note && (
                                    <p
                                        data-testid={IDS.invitationNote(invite.id)}
                                        className="mt-3 text-body leading-relaxed"
                                    >
                                        “{invite.note}”
                                    </p>
                                )}

                                <div className="mt-4 grid grid-cols-2 gap-3">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={busyId === invite.id}
                                        onClick={() => decline(invite)}
                                        data-testid={IDS.invitationDecline(invite.id)}
                                        className="h-[3.25rem] rounded-pill text-body font-semibold"
                                    >
                                        {busyId === invite.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            "No thanks"
                                        )}
                                    </Button>
                                    <Button
                                        type="button"
                                        onClick={() => openAccept(invite)}
                                        data-testid={IDS.invitationAccept(invite.id)}
                                        className="h-[3.25rem] rounded-pill text-body font-semibold"
                                    >
                                        Accept
                                    </Button>
                                </div>
                                {invite.respond_by && (
                                    <p className="mt-3 text-meta text-muted-foreground">
                                        Answer by{" "}
                                        {formatDate(invite.respond_by, { year: undefined })}. After
                                        that the seat goes to someone else.
                                    </p>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </section>

            <Dialog open={Boolean(accepting)} onOpenChange={(v) => !v && setAccepting(null)}>
                <DialogContent
                    data-testid={IDS.invitationDialog}
                    className="max-w-md rounded-xl bg-card"
                >
                    <DialogHeader className="text-left">
                        <DialogTitle className="text-h2">
                            Accept “{accepting?.campaign_title}”
                        </DialogTitle>
                        <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                            Accepting sends the brand a pitch like any other — your rate, and a line
                            about why you're right for it.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4">
                        <div>
                            <Label htmlFor="invite-rate" className="text-meta">
                                {isTravelOnly(accepting)
                                    ? "Travel allowance"
                                    : "Your rate for this"}
                            </Label>
                            <Input
                                id="invite-rate"
                                readOnly={isTravelOnly(accepting)}
                                inputMode="numeric"
                                value={rate}
                                onChange={(e) => setRate(e.target.value)}
                                data-testid={IDS.invitationRate}
                                className="mt-2 h-11 border-border bg-card"
                            />
                        </div>
                        <div>
                            <Label htmlFor="invite-pitch" className="text-meta">
                                Why you
                            </Label>
                            <Textarea
                                id="invite-pitch"
                                rows={4}
                                value={pitch}
                                onChange={(e) => setPitch(e.target.value)}
                                placeholder="A line or two — what you'd shoot, and why it suits them."
                                data-testid={IDS.invitationPitch}
                                className="mt-2 border-border bg-card"
                            />
                        </div>
                        {error && <p className="text-meta text-state-rejected">{error}</p>}
                    </div>

                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setAccepting(null)}
                            className="h-12 rounded-pill border-input bg-transparent px-5 sm:h-11"
                        >
                            Back
                        </Button>
                        <Button
                            type="button"
                            onClick={accept}
                            disabled={submitting}
                            data-testid={IDS.invitationSubmit}
                            className="h-12 rounded-pill bg-primary px-6 text-primary-foreground hover:bg-primary/90 sm:h-11"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Sending…
                                </>
                            ) : (
                                "Send my pitch"
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
