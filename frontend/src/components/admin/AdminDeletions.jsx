// The erasure queue.
//
// Somebody has asked to be forgotten and a person has to decide. **Admin-only,
// and not scoped work**: this is a right being exercised against the whole
// company, not a task belonging to whichever brands somebody runs.
//
// **Irreversible, so the screen is arranged around checking rather than
// clearing.** Every other queue in this console is built for speed — approve,
// next, approve — and that is exactly wrong here. There is no bulk action, the
// erase button opens a confirmation naming the person, and the blocking list
// is re-read on the server at the moment of erasure rather than trusted from
// when the request was made.
import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, UserX } from "lucide-react";
import { Link } from "react-router-dom";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { formatDate } from "@/lib/time";
import { ADMIN_DELETIONS as IDS } from "@/constants/testIds";
import { ConfirmDialog } from "@/components/admin/dialogs";

import { DecisionButton, waited } from "./console/Decision";
import Inbox from "./console/Inbox";
import { STATE_META } from "./shared";

const TABS = [
    { key: "requested", label: "Waiting" },
    { key: "erased", label: "Erased" },
    { key: "declined", label: "Declined" },
    { key: "withdrawn", label: "Withdrawn" },
];

const ROLE = {
    creator: "Creator",
    brand: "Brand",
    brand_manager: "Brand",
    campaign_manager: "Campaign manager",
    weare_team: "Brand team",
};

const EMPTY = {
    requested: ["No open requests", "Account deletion requests appear here."],
    erased: ["No accounts erased", "Accounts you erase are listed here."],
    declined: ["No declined requests", "Requests you decline are kept here."],
    withdrawn: ["No withdrawn requests", "Requests withdrawn by the account holder are kept here."],
};

export default function AdminDeletions({ onChanged }) {
    const [state, setState] = useState("requested");
    const [rows, setRows] = useState(null);
    const [dialog, setDialog] = useState({ kind: null });
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        setRows(null);
        try {
            const { data } = await api.get("/admin/deletion-requests", {
                params: { state },
            });
            setRows(data);
        } catch (err) {
            notifyError(err, { fallback: "The deletion requests couldn't load." });
            setRows([]);
        }
    }, [state]);

    useEffect(() => {
        load();
    }, [load]);

    const act = async (row, kind, note) => {
        setBusy(true);
        try {
            await api.post(`/admin/deletion-requests/${row.id}/${kind}`, { note });
            notifySuccess(kind === "erase" ? "Erased" : "Declined. They have been told.");
            setDialog({ kind: null });
            await load();
            onChanged?.();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be recorded." });
        } finally {
            setBusy(false);
        }
    };

    const [emptyTitle, emptyBody] = EMPTY[state];

    return (
        <>
            <Inbox
                testid={IDS.page}
                title="Deletion requests"
                tabs={TABS}
                tab={state}
                onTab={setState}
                rows={rows}
                rowTestId={IDS.row}
                empty={{ Icon: UserX, testid: IDS.empty, title: emptyTitle, body: emptyBody }}
                row={(r) => ({
                    kind: "deletion",
                    title: r.name || "Unnamed",
                    sub: ROLE[r.role] || "Account",
                    wait: state === "requested" ? waited(null, r.requested_at) : null,
                })}
                detail={(r) => ({
                    name: r.name || "Unnamed",
                    sub: `${ROLE[r.role] || "Account"}, asked ${formatDate(r.requested_at)}`,
                    said: r.reason ? [{ name: r.name, text: r.reason }] : [],
                    checks: [
                        // The consequential sentence: "erased" here does not
                        // mean everything vanishes.
                        { label: "Permanently erased", value: "Name, numbers, address, payout details" },
                        {
                            label: "Kept without their name",
                            value: "Campaigns, amounts, activity log",
                        },
                        r.decision_note && {
                            label: r.decided_by_name || "WeAre",
                            value: r.decision_note,
                        },
                    ],
                })}
                // **Re-read now, not from when they asked.** Work can start in
                // between, and erasing then would leave a brand with a booking
                // against nobody.
                foot={(r) =>
                    r.blocking?.length > 0 && (
                        <div
                            data-testid={IDS.blocked(r.id)}
                            className="mt-4 rounded-lg bg-muted px-4 py-3.5"
                        >
                            <p className="flex items-center gap-2 text-body-lg font-semibold">
                                <AlertTriangle aria-hidden className="h-4 w-4 flex-none" />
                                Complete this work first
                            </p>
                            <ul className="mt-1.5 space-y-1 text-body">
                                {r.blocking.map((b) => (
                                    <li key={b.collaboration_id}>
                                        <Link
                                            to={`/admin/collaborations/${b.collaboration_id}`}
                                            className="underline underline-offset-4"
                                        >
                                            {b.campaign_title}
                                        </Link>
                                        ,{" "}
                                        {STATE_META[b.state]?.label || b.state?.replace(/_/g, " ")}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )
                }
                actions={(r) =>
                    state === "requested" && (
                        <>
                            <DecisionButton
                                onClick={() => setDialog({ kind: "decline", row: r })}
                                data-testid={IDS.decline(r.id)}
                            >
                                Decline
                            </DecisionButton>
                            <DecisionButton
                                loud
                                disabled={r.blocking?.length > 0}
                                onClick={() => setDialog({ kind: "erase", row: r })}
                                data-testid={IDS.erase(r.id)}
                            >
                                Erase account
                            </DecisionButton>
                        </>
                    )
                }
            />

            {/* **Irreversible, so it is confirmed by name and demands a
                note.** Every other queue in this console is built for speed;
                this one is deliberately not. The shared dialog always requires
                a reason, which is the right shape here — the server takes it
                as optional on an erasure and required on a decline, and an
                admin who has to type why they are satisfied has looked. */}
            <ConfirmDialog
                open={dialog.kind !== null}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker={dialog.kind === "erase" ? "Erase" : "Decline"}
                title={
                    dialog.kind === "erase"
                        ? `Erase ${dialog.row?.name || "this account"}?`
                        : `Decline ${dialog.row?.name || "this request"}?`
                }
                description={
                    dialog.kind === "erase"
                        ? "Their personal details are permanently erased. Campaigns and amounts are kept without their name. This cannot be undone."
                        : "They will read what you write here."
                }
                reasonLabel={dialog.kind === "erase" ? "Note" : "Why not"}
                confirmLabel={dialog.kind === "erase" ? "Erase permanently" : "Decline the request"}
                destructive={dialog.kind === "erase"}
                submitting={busy}
                onSubmit={({ reason }) => act(dialog.row, dialog.kind, reason)}
            />
        </>
    );
}
