// Whether one of our staff can get in, and the switch.
//
// One file for both halves of the Team screen, handed over as two columns, so
// a campaign manager and a team member are switched off the same way and the
// two tables cannot drift. The server decides the state (`access`); nothing
// here works it out.
import React, { useState } from "react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { STAFF_ACCESS as IDS } from "@/constants/testIds";

import { StatusTag } from "./console/StatusTag";
import { ConfirmDialog } from "./dialogs";

const LABEL = {
    active: { state: "verified", label: "Can sign in" },
    invited: { state: "pending", label: "Invited" },
    off: { state: "suspended", label: "Switched off" },
};

// Every outcome except these two means nobody received anything.
const REACHED = ["sent", "simulated"];

/** Say what happened to the invite, rather than assuming it arrived. */
export function announceInvite(outcome, email) {
    if (REACHED.includes(outcome)) {
        notifySuccess(`We've emailed ${email} a link to choose their password.`);
    } else {
        notifyWarning(
            "The account is there, but the email didn't go. Use Send again in the list.",
        );
    }
}

function runningSentence(count) {
    if (!count) return "";
    return count === 1
        ? " The campaign they run goes back to having no manager until you pick somebody."
        : ` The ${count} campaigns they run go back to having no manager until you pick somebody.`;
}

function StaffActions({ row, onDone }) {
    const [asking, setAsking] = useState(null);
    const [busy, setBusy] = useState(false);
    const who = row.name || "They";

    const act = async (request, after) => {
        setBusy(true);
        try {
            const { data } = await request();
            setAsking(null);
            after(data);
            onDone();
        } catch (err) {
            notifyError(err, { fallback: "That didn't save. Try again." });
        } finally {
            setBusy(false);
        }
    };

    const sendAgain = () =>
        act(
            () => api.post(`/admin/staff/${row.id}/invite`),
            (data) => announceInvite(data.invite_email, row.email),
        );

    const switchOff = ({ reason }) =>
        act(
            () => api.post(`/admin/staff/${row.id}/switch-off`, { reason }),
            (data) => {
                const n = data.campaigns_unassigned.length;
                notifySuccess(
                    n
                        ? `${who} is signed out. ${n} ${n === 1 ? "campaign needs" : "campaigns need"} a new manager.`
                        : `${who} is signed out and can't sign back in.`,
                );
            },
        );

    const switchOn = ({ reason }) =>
        act(
            () => api.post(`/admin/staff/${row.id}/switch-on`, { reason }),
            () => notifySuccess(`${who} can sign in again.`),
        );

    const off = row.access === "off";

    return (
        <span className="flex flex-col items-end gap-2 md:flex-row md:justify-end">
            {row.access === "invited" && (
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={sendAgain}
                    data-testid={IDS.invite(row.id)}
                >
                    Send again
                </Button>
            )}
            <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setAsking(off ? "on" : "off")}
                data-testid={IDS.toggle(row.id)}
            >
                {off ? "Switch on" : "Switch off"}
            </Button>

            <ConfirmDialog
                open={asking === "off"}
                onOpenChange={(open) => !open && setAsking(null)}
                title={`Switch off ${row.name || "this account"}?`}
                description={`They are signed out everywhere straight away and can't sign back in. Everything they did stays on record.${runningSentence(row.active_campaigns)}`}
                reasonLabel="Why (kept in the audit log)"
                placeholder="Left the company on Friday"
                confirmLabel="Switch off"
                destructive
                submitting={busy}
                onSubmit={switchOff}
            />
            <ConfirmDialog
                open={asking === "on"}
                onOpenChange={(open) => !open && setAsking(null)}
                title={`Switch ${row.name || "this account"} back on?`}
                description="They can sign in again with the password they had. Campaigns they used to run are not handed back."
                reasonLabel="Why (kept in the audit log)"
                placeholder="Back from leave"
                confirmLabel="Switch on"
                submitting={busy}
                onSubmit={switchOn}
            />
        </span>
    );
}

/** The two columns both staff tables end with. */
export function staffAccessColumns(onDone) {
    return [
        {
            key: "access",
            header: "Access",
            mobile: "meta",
            value: (r) => r.access || "",
            cell: (r) => {
                const { state, label } = LABEL[r.access] || LABEL.active;
                return (
                    <StatusTag
                        state={state}
                        label={r.invite_lapsed ? "Invite ran out" : label}
                        testid={IDS.state(r.id)}
                    />
                );
            },
        },
        {
            key: "actions",
            header: "",
            mobile: "action",
            cell: (r) => <StaffActions row={r} onDone={onDone} />,
        },
    ];
}
