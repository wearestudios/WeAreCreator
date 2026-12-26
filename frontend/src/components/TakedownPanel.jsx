// Asking for a live post to come down, and the creator's answer.
//
// Content that is factually wrong, off-brand or legally problematic had no
// path at all: the brand messaged whoever they had a number for, the creator
// either did it or did not, and nothing recorded which. This is that
// conversation with a deadline on it and a record behind it.
//
// **Deliberately not the review flow.** A draft that needs changing is a
// change request; this is work that is already published, which is a different
// urgency and a different ask. The server refuses a takedown on anything not
// delivered, so the button is absent rather than present and 409ing.
//
// **Both answers are recorded, and neither is assumed.** A takedown that
// silently never happened and one the creator explained they could not do are
// very different facts about somebody, and the second is what stops a creator
// being marked down unfairly.
import React, { useState } from "react";
import { Clock, Loader2 } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TAKEDOWN as IDS } from "@/constants/testIds";
import { formatDateTime } from "@/lib/time";

/** Mirrors `TAKEDOWN_REASONS` in server.py. */
const REASONS = [
    { code: "factual_error", label: "It contains a factual error" },
    { code: "off_brand", label: "It misrepresents the brand" },
    { code: "legal", label: "There is a legal or compliance problem" },
    { code: "rights", label: "It uses material we don't have the rights to" },
    { code: "other", label: "Other" },
];

const OUTCOME = {
    requested: "Awaiting the creator",
    actioned: "Removed",
    declined: "The creator has declined to remove it",
    withdrawn: "Withdrawn",
};

/**
 * @param {boolean} [props.canRequest]  Server-decided. Absent on a draft.
 * @param {boolean} [props.canRespond]  The creator's side, and only theirs.
 */
export default function TakedownPanel({
    collaborationId,
    takedown,
    canRequest = false,
    canRespond = false,
    onChanged,
}) {
    const [asking, setAsking] = useState(false);
    const [code, setCode] = useState("factual_error");
    const [detail, setDetail] = useState("");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);

    if (!takedown && !canRequest) return null;

    const pending = takedown?.state === "requested";
    const answering = canRespond && pending;

    const call = async (fn, success) => {
        setBusy(true);
        try {
            await fn();
            notifySuccess(success);
            setAsking(false);
            setDetail("");
            setNote("");
            onChanged?.();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be recorded." });
        } finally {
            setBusy(false);
        }
    };

    const request = () =>
        call(
            () =>
                api.post(`/disputes/${collaborationId}/takedown`, {
                    reason_code: code,
                    detail: detail.trim(),
                }),
            "Request sent. The creator has been told.",
        );

    const respond = (actioned) =>
        call(
            () =>
                api.post(`/disputes/${collaborationId}/takedown/respond`, {
                    actioned,
                    note: note.trim() || null,
                }),
            actioned ? "Response recorded." : "Response recorded. The campaign team has been told why.",
        );

    return (
        <section
            data-testid={IDS.panel}
            // With nothing asked it is one quiet button, not a card about it.
            className={takedown || asking ? "app-card" : ""}
        >
            {(takedown || asking) && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="app-name">{takedown ? "Takedown requested" : "Request takedown"}</h2>
                    {/* Late is worked out on the server, like every deadline. */}
                    {takedown && (
                        <span className={
                                "inline-flex items-center gap-1.5 rounded-chip px-2.5 py-1 text-meta font-semibold " +
                                (takedown.overdue
                                    ? "bg-state-rejected-wash text-state-rejected"
                                    : "bg-muted text-foreground")
                            }>
                            {takedown.overdue && <Clock aria-hidden="true" className="h-4 w-4" />}
                            {takedown.overdue
                                ? "Response overdue"
                                : OUTCOME[takedown.state] || takedown.state}
                        </span>
                    )}
                </div>
            )}

            {takedown && (
                <div className="mt-3 space-y-2 text-body">
                    <p className="text-muted-foreground">
                        {takedown.requested_by_name || "Someone"} asked
                        {takedown.requested_at
                            ? ` on ${formatDateTime(takedown.requested_at)}`
                            : ""}
                        : {takedown.reason_label || takedown.reason_code}
                    </p>
                    <p className="whitespace-pre-wrap">{takedown.detail}</p>
                    {pending && takedown.respond_by && (
                        <p className="text-meta text-muted-foreground">
                            Response due by {formatDateTime(takedown.respond_by)}.
                        </p>
                    )}
                    {takedown.response_note && (
                        <p className="whitespace-pre-wrap rounded-lg bg-muted px-5 py-4">
                            {takedown.response_note}
                        </p>
                    )}
                </div>
            )}

            {canRequest && !asking && (
                <Button
                    variant="outline"
                    onClick={() => setAsking(true)}
                    data-testid={IDS.open}
                    className="h-12 px-5"
                >
                    Request takedown
                </Button>
            )}

            {asking && (
                <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap gap-2">
                        {REASONS.map((r) => (
                            <button
                                key={r.code}
                                type="button"
                                onClick={() => setCode(r.code)}
                                data-testid={IDS.reason(r.code)}
                                className={`h-11 rounded-control border px-4 text-body font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                    code === r.code
                                        ? "border-foreground bg-foreground text-background"
                                        : "border-border bg-card hover:bg-muted"
                                }`}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>
                    <Textarea
                        rows={3}
                        maxLength={2000}
                        value={detail}
                        onChange={(e) => setDetail(e.target.value)}
                        placeholder="Describe exactly what is wrong. The creator reads this."
                        data-testid={IDS.detail}
                        className="rounded-md text-body-lg"
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button
                            onClick={request}
                            disabled={busy || detail.trim().length < 10}
                            data-testid={IDS.submit}
                            className="h-12 px-6"
                        >
                            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            Request takedown
                        </Button>
                        <Button
                            variant="ghost"
                            onClick={() => setAsking(false)}
                            data-testid={IDS.cancel}
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            )}

            {answering && (
                <div data-testid={IDS.respond} className="mt-4 space-y-3">
                    {/* **The refusal needs a reason and the compliance does
                        not.** "I took it down" is complete on its own; "it is
                        staying up" with nothing beside it is an answer nobody
                        can act on, and the server refuses it. */}
                    <Textarea
                        rows={2}
                        maxLength={1000}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Add a comment. Required if the post is staying up."
                        data-testid={IDS.note}
                        className="rounded-md text-body-lg"
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button
                            onClick={() => respond(true)}
                            disabled={busy}
                            data-testid={IDS.actioned}
                            className="h-12 px-6"
                        >
                            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                            I have removed it
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => respond(false)}
                            disabled={busy || !note.trim()}
                            data-testid={IDS.declined}
                            className="h-12 px-5"
                        >
                            I am keeping it up
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
