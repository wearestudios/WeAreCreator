// Work that went off-platform, flagged and waiting on somebody here.
//
// It is decided from what was reported and by whom, both of which are on this
// screen; the links are there for the times that is not enough.
//
// Confirming suspends the creator, so it is confirmed and it costs a note.
// Dismissing costs one too: "we looked and it was nothing" is a finding, and
// it is the one most likely to be asked about later, because nothing visible
// happens as a result of it.
import React, { useCallback, useEffect, useState } from "react";

import { useOptimisticAction } from "@/lib/useOptimistic";
import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { CIRCUMVENTION as IDS } from "@/constants/testIds";
import { formatDate } from "@/lib/time";

import { DecisionButton, waited } from "./console/Decision";
import Inbox from "./console/Inbox";
import { ConfirmDialog } from "./dialogs";

const TABS = [
    { key: "open", label: "Open" },
    { key: "confirmed", label: "Confirmed" },
    { key: "dismissed", label: "Dismissed" },
];

const EMPTY = {
    open: ["No reports", "A brand or a manager can report one from the application page."],
    confirmed: ["None confirmed", "Reports you confirm are listed here."],
    dismissed: ["None dismissed", "Reports you dismiss are listed here."],
};

const DECIDE = {
    confirm: (id) => `/admin/circumvention-reports/${id}/confirm`,
    dismiss: (id) => `/admin/circumvention-reports/${id}/dismiss`,
};

export default function CircumventionQueue({ onChanged }) {
    const [state, setState] = useState("open");
    const [data, setData] = useState(null);
    // { id, action } — the row being decided, and which way.
    const [deciding, setDeciding] = useState(null);
    const { run, pending } = useOptimisticAction();

    const load = useCallback(async () => {
        setData(null);
        try {
            const { data: payload } = await api.get("/admin/circumvention-reports", {
                params: { state },
            });
            setData(payload);
        } catch (err) {
            notifyError(err, { fallback: "The reports couldn't load." });
            setData({ reports: [] });
        }
    }, [state]);

    useEffect(() => {
        load();
    }, [load]);

    /**
     * **The one mutation in the console that had no pending state at all.**
     *
     * This decides whether somebody keeps their account, and the dialog gave
     * no sign it had heard the click — so on a slow connection the obvious
     * read is that the button missed, and the obvious response is to press it
     * again. `useOptimisticAction` is the single-control half of the hook:
     * pending on the frame of the click, and a visible failure rather than a
     * dialog that quietly stays open.
     *
     * Nothing is patched optimistically here on purpose. The row leaving the
     * queue means an account was suspended, and showing that before the
     * server has agreed to it is the one kind of optimism this decision
     * cannot afford.
     */
    const decide = async (note) => {
        const { id, action } = deciding;
        const ok = await run(() => api.post(DECIDE[action](id), { note }), {
            onError: (err) => notifyError(err, { fallback: "The decision couldn't be saved." }),
        });
        if (!ok) return;
        notifySuccess(
            action === "confirm"
                ? "Report confirmed. The creator's account is suspended."
                : "Report dismissed. The creator's account is not affected.",
        );
        setDeciding(null);
        load();
        onChanged?.();
    };

    const [emptyTitle, emptyBody] = EMPTY[state];

    return (
        <>
            <Inbox
                testid={IDS.queue}
                title="Off-platform reports"
                tabs={TABS}
                tab={state}
                onTab={setState}
                rows={data?.reports}
                rowTestId={IDS.row}
                href={(r) => `/admin/creators/${r.creator_id}`}
                empty={{
                    Icon: ShieldAlert,
                    testid: IDS.empty,
                    title: emptyTitle,
                    body: emptyBody,
                }}
                row={(r) => ({
                    kind: "report",
                    title: r.creator_name || "Unnamed creator",
                    sub: `Reported by ${r.reported_by_name || "unknown"}`,
                    wait: state === "open" ? waited(null, r.created_at) : null,
                })}
                detail={(r) => ({
                    title: `Did ${r.creator_name || "this creator"} take work outside WeAre?`,
                    said: [{ name: r.reported_by_name, text: r.evidence }],
                    checks: [
                        { label: "Type of activity", value: r.reason_label || "Not stated" },
                        {
                            label: "Campaign",
                            value: (
                                <Link
                                    to={`/admin/applications/${r.collaboration_id}`}
                                    className="underline underline-offset-4 hover:text-foreground"
                                >
                                    {r.campaign_title || "Untitled"}
                                </Link>
                            ),
                        },
                        { label: "Reported", value: formatDate(r.created_at) },
                        r.decided_at && {
                            label: "Decided by",
                            value: `${r.decided_by_name || "WeAre"}, ${formatDate(r.decided_at)}`,
                        },
                        r.decision_note && { label: "Why", value: r.decision_note },
                    ],
                })}
                foot={() =>
                    state === "open" && (
                        <p className="mt-4 text-body text-muted-foreground">
                            The account is not affected until you decide.
                        </p>
                    )
                }
                actions={(r) =>
                    // Only where there is a decision to make: a decided row is
                    // a record.
                    state === "open" && (
                        <>
                            <DecisionButton
                                data-testid={IDS.dismiss(r.id)}
                                onClick={() => setDeciding({ id: r.id, action: "dismiss" })}
                            >
                                Dismiss
                            </DecisionButton>
                            <DecisionButton
                                loud
                                data-testid={IDS.confirm(r.id)}
                                onClick={() => setDeciding({ id: r.id, action: "confirm" })}
                            >
                                Confirm and suspend
                            </DecisionButton>
                        </>
                    )
                }
            />

            <ConfirmDialog
                open={Boolean(deciding)}
                onOpenChange={(v) => !v && setDeciding(null)}
                title={
                    deciding?.action === "confirm" ? "Confirm and suspend?" : "Dismiss this report?"
                }
                description={
                    deciding?.action === "confirm"
                        ? "This suspends the creator's account. Their work, ratings and payments are kept. The account can be reinstated later, but the creator will not appear on the home page again."
                        : "The report is closed and the creator's account is not affected. Record what you found, in case it is raised again."
                }
                confirmLabel={deciding?.action === "confirm" ? "Confirm and suspend" : "Dismiss"}
                destructive={deciding?.action === "confirm"}
                submitting={pending}
                // Required on both, which is the dialog's default. A
                // confirmation ends an account; a dismissal clears somebody of
                // something. Neither is a decision anybody should be able to
                // make without saying why.
                reasonLabel={
                    deciding?.action === "confirm"
                        ? "The decision and the reason for it"
                        : "What you found"
                }
                onSubmit={({ reason }) => decide(reason)}
            />
        </>
    );
}
