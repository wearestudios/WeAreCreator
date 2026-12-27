// Whether this brand's briefs still queue behind a person.
//
// Trust is arithmetic — `TRUSTED_BRAND_APPROVALS` campaigns approved with none
// sent back — so most of this panel is reporting a count. The part that is a
// decision is the revocation, and it deliberately outlives the count: a brand
// that has been revoked does not earn its way back by posting three more good
// briefs, because that would give somebody's judgement an expiry date they did
// not choose.
import React, { useState } from "react";
import { Loader2, ShieldCheck, ShieldOff } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TRUST as IDS } from "@/constants/testIds";
import { TEXT } from "./console/tokens";

export default function BrandTrust({ userId, trust, onChanged }) {
    const [asking, setAsking] = useState(null);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);

    if (!trust) return null;

    const act = async (action) => {
        setBusy(true);
        try {
            await api.post(`/admin/brands/${userId}/trust/${action}`, {
                reason: reason.trim(),
            });
            notifySuccess(
                action === "revoke"
                    ? "Campaigns now need approval"
                    : "Automatic publishing restored"
            );
            setAsking(null);
            setReason("");
            onChanged?.();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be saved." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid={IDS.panel} className="space-y-3">
            <p className="flex flex-wrap items-center gap-2 text-meta">
                {trust.trusted ? (
                    <ShieldCheck aria-hidden="true" className="h-4 w-4 text-state-approved" />
                ) : (
                    <ShieldOff aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                )}
                {trust.trusted
                    ? "Campaigns go live without approval."
                    : "Campaigns need approval before going live."}
            </p>

            <p className={`${TEXT.meta} text-muted-foreground`}>
                {/* The count either way, because "not trusted" with no number
                    beside it gives somebody nothing to act on. */}
                {trust.approvals} approved
                {trust.rejections > 0 && `, ${trust.rejections} returned`}
                {" · "}
                {trust.rejections > 0
                    ? "one returned campaign ends automatic publishing."
                    : trust.remaining
                    ? `${trust.remaining} more ${trust.remaining === 1 ? "approval" : "approvals"} until campaigns go live automatically`
                    : `${trust.threshold} approvals in a row are required`}
            </p>

            {trust.revoked && (
                <p className="rounded-md border border-state-pending/30 bg-state-pending-wash p-3 text-meta text-state-pending">
                    Turned off by an admin: {trust.revoked_reason}
                </p>
            )}

            {!asking && (
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAsking(trust.revoked ? "restore" : "revoke")}
                    data-testid={trust.revoked ? IDS.restore : IDS.revoke}
                    className="min-h-[2.75rem] border-input bg-transparent sm:min-h-0"
                >
                    {trust.revoked ? "Allow automatic publishing" : "Require approval again"}
                </Button>
            )}

            {asking && (
                <div className="space-y-2">
                    <Textarea
                        rows={2}
                        maxLength={500}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={
                            asking === "revoke"
                                ? "Reason. For example: two campaigns in a row needed edits after publication."
                                : "Reason. For example: we spoke to them and the problem is resolved."
                        }
                        data-testid={IDS.reason}
                        className="rounded-md border-border bg-background/60 text-body focus-visible:ring-ring"
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button
                            size="sm"
                            onClick={() => act(asking)}
                            disabled={busy || !reason.trim()}
                            data-testid={IDS.submit}
                            className="min-h-[2.75rem] bg-primary text-primary-foreground hover:bg-primary-hover sm:min-h-0"
                        >
                            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            {asking === "revoke" ? "Revoke" : "Restore"}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setAsking(null)}>
                            Cancel
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
