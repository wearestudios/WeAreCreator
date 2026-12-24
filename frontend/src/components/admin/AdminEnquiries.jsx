// Enquiries from the public contact form.
//
// **Admin-only, not `CONSOLE_ROLES`.** An enquiry is attached to no brand and
// no campaign, so there is nothing for a scoped console to be scoped *to* —
// narrowing it would return an empty list rather than a smaller one. The same
// line `ADMIN_ONLY_EXPORTS` draws, and the reason the survey and the global
// creator directory are admin-only too.
//
// The whole message is beside the list: working this is "read, reply, next".
import React, { useCallback, useEffect, useState } from "react";
import { Mail } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError } from "@/lib/feedback";
import { useOptimisticRows } from "@/lib/useOptimistic";
import { ENQUIRIES as IDS } from "@/constants/testIds";
import { formatDateTime } from "@/lib/time";

import { DecisionButton, waited } from "./console/Decision";
import Inbox from "./console/Inbox";
import { ConfirmDialog } from "./dialogs";

const ROLE_LABEL = { brand: "Brand", creator: "Creator", other: "Other" };

export default function AdminEnquiries({ onChanged }) {
    const [data, setData] = useState(null);
    const [tab, setTab] = useState("new");
    const [confirming, setConfirming] = useState(null);
    // **`useOptimisticRows`, not `useOptimisticAction`.** A row in a list is
    // what the first one is for: it keys the patch, the pending flag and the
    // failed flash by row id, drops a patch when a refetch covers it, and
    // clears the flash after `ROLLBACK_FLASH_MS`. The single-control version
    // has one flag for the whole table, so a failure could not flash the row
    // it belonged to — hand-rolling that on top of it was a worse copy of
    // this, and a browser check caught the flash never firing.
    const { rows, pending, failed, apply } = useOptimisticRows(data?.enquiries || []);

    const load = useCallback(async () => {
        try {
            const { data: d } = await api.get("/admin/contact-enquiries", {
                params: { limit: 100 },
            });
            setData(d);
        } catch (err) {
            notifyError(err);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    async function markHandled(row, note) {
        // The row shows the new value before the server confirms, because the
        // overwhelming majority succeed and optimising for the failure makes
        // every success feel slow. A failure rolls the patch back **and**
        // flashes the row — somebody who watched it change and looked away
        // believes it changed.
        const ok = await apply(
            row.id,
            { handled_at: new Date().toISOString() },
            () =>
                api.post(`/admin/contact-enquiries/${row.id}/handled`, {
                    note: note || null,
                }),
            { onError: notifyError },
        );
        if (ok) {
            onChanged?.();
            load();
        }
    }

    const waiting = rows.filter((r) => !r.handled_at);
    const shown = tab === "new" ? waiting : rows.filter((r) => r.handled_at);

    return (
        <>
            <Inbox
                testid={IDS.section}
                title="Website enquiries"
                tabs={[
                    { key: "new", label: "New", count: data ? waiting.length : null },
                    {
                        key: "answered",
                        label: "Answered",
                        count: data ? rows.length - waiting.length : null,
                    },
                ]}
                tab={tab}
                onTab={setTab}
                rows={data && shown}
                rowTestId={IDS.row}
                detailTestId={() => IDS.peek}
                // Destructive, never the accent: a row wearing the accent
                // reads as something to press.
                rowClass={(r) => (failed[r.id] ? "bg-destructive/10" : "")}
                empty={{
                    Icon: Mail,
                    title: tab === "new" ? "No new enquiries" : "None answered yet",
                    body: "Messages from the contact page land here.",
                }}
                row={(r) => ({
                    kind: "creator",
                    title: r.name || "Unnamed",
                    sub: ROLE_LABEL[r.role] || "Other",
                    wait: waited(null, r.created_at),
                })}
                detail={(r) => ({
                    title: r.name || "Unnamed",
                    tag: (
                        <span className="rounded-pill bg-muted px-3.5 py-1.5 text-body font-medium">
                            {ROLE_LABEL[r.role] || "Other"}
                        </span>
                    ),
                    body: r.message,
                    checks: [
                        { label: "WhatsApp", value: r.whatsapp },
                        r.email && {
                            label: "Email",
                            value: (
                                <a
                                    href={`mailto:${r.email}`}
                                    className="underline underline-offset-4 hover:text-foreground"
                                >
                                    {r.email}
                                </a>
                            ),
                        },
                        { label: "Sent", value: formatDateTime(r.created_at) },
                        r.handled_note && { label: "Note", value: r.handled_note },
                    ],
                })}
                actions={(r) => (
                    <>
                        {!r.handled_at && (
                            <DecisionButton
                                data-testid={IDS.handle(r.id)}
                                disabled={Boolean(pending[r.id])}
                                onClick={() => setConfirming(r)}
                            >
                                Mark answered
                            </DecisionButton>
                        )}
                        <DecisionButton
                            loud
                            as="a"
                            href={`https://wa.me/${(r.whatsapp || "").replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Reply on WhatsApp
                        </DecisionButton>
                    </>
                )}
            />

            {/* `onSubmit`, not `onConfirm`, and the dialog takes no testid —
                its own root carries one. Caught in a browser: with the wrong
                prop name the dialog rendered, the button pressed and nothing
                happened at all. */}
            <ConfirmDialog
                open={Boolean(confirming)}
                onOpenChange={(v) => !v && setConfirming(null)}
                title="Mark this as answered?"
                description="You can add a note about what was done."
                reasonLabel="Note"
                confirmLabel="Mark answered"
                requireReason={false}
                submitting={Boolean(pending[confirming?.id])}
                onSubmit={async ({ reason } = {}) => {
                    const row = confirming;
                    setConfirming(null);
                    if (row) await markHandled(row, reason);
                }}
            />
        </>
    );
}
