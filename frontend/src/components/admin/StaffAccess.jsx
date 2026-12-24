// Whether one of our staff can get in, and the switch.
//
// One file for both halves of the Team screen, so a campaign manager and a
// brand-team member are switched off the same way and the two cannot drift. The server decides the state (`access`); nothing
// here works it out.
import React, { useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { STAFF_ACCESS as IDS } from "@/constants/testIds";

import { StatusTag } from "./console/StatusTag";
import { ConfirmDialog } from "./dialogs";

const LABEL = {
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
            "The account is there, but the email didn't go. Use the dots on their row to send it again.",
        );
    }
}

function runningSentence(count) {
    if (!count) return "";
    return count === 1
        ? " The campaign they run goes back to having no manager until you pick somebody."
        : ` The ${count} campaigns they run go back to having no manager until you pick somebody.`;
}

/** What can be done about one person's sign-in, behind the dots on their row. */
export function StaffMenu({ row, onDone, onChangeBrands }) {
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
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={busy}
                        aria-label={`More for ${row.name || "this account"}`}
                        className="h-11 w-11 flex-none"
                        data-testid={IDS.menu(row.id)}
                    >
                        <MoreHorizontal className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[12rem]">
                    {onChangeBrands && !off && (
                        <DropdownMenuItem onSelect={onChangeBrands}>Change brands</DropdownMenuItem>
                    )}
                    {row.access === "invited" && (
                        <DropdownMenuItem onSelect={sendAgain} data-testid={IDS.invite(row.id)}>
                            Send the invite again
                        </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                        onSelect={() => setAsking(off ? "on" : "off")}
                        data-testid={IDS.toggle(row.id)}
                    >
                        {off ? "Switch on" : "Switch off"}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            <ConfirmDialog
                open={asking === "off"}
                onOpenChange={(open) => !open && setAsking(null)}
                title={`Switch off ${row.name || "this account"}?`}
                description={`They are signed out everywhere straight away and can't sign back in. Everything they did stays on record.${runningSentence(row.active_campaigns)}`}
                reasonLabel="Why (kept in the activity log)"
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
                reasonLabel="Why (kept in the activity log)"
                placeholder="Back from leave"
                confirmLabel="Switch on"
                submitting={busy}
                onSubmit={switchOn}
            />
        </>
    );
}

/** Said only when somebody can't sign in. Everybody else is the ordinary case. */
export function StaffAccessTag({ row }) {
    const said = LABEL[row.access];
    if (!said) return null;
    return (
        <StatusTag
            state={said.state}
            label={row.invite_lapsed ? "Invite ran out" : said.label}
            testid={IDS.state(row.id)}
        />
    );
}
