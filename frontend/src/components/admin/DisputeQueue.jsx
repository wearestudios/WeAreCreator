// Disputes: both sides have stopped, and one of us has to say how it ends.
//
// A dispute freezes a collaboration and any payment on it, so every open row
// is somebody waiting and money not moving. The row opens what was said, what
// is held and the four ways it can end; the pitch, the notes and the delivery
// are one tap away on the collaboration's own page.
import React, { useCallback, useEffect, useState } from "react";
import { Scale } from "lucide-react";

import { api } from "@/lib/api";
import { formatInr } from "@/lib/compensation";
import { notifyError } from "@/lib/feedback";
import { formatDate } from "@/lib/time";
import { DISPUTE as IDS } from "@/constants/testIds";
import { DisputeResolution } from "@/components/DisputePanel";

import { waited } from "./console/Decision";
import Inbox from "./console/Inbox";

const TABS = [
    { key: "open", label: "Open" },
    { key: "resolved", label: "Settled" },
    { key: "withdrawn", label: "Withdrawn" },
];

const EMPTY = {
    open: ["No open disputes", "Either side can raise a dispute while a campaign is running."],
    resolved: ["No settled disputes", "Disputes you settle are listed here."],
    withdrawn: ["No withdrawn disputes", "Withdrawn disputes are listed here."],
};

export default function DisputeQueue({ allAccess = true, onChanged }) {
    const [state, setState] = useState("open");
    const [data, setData] = useState(null);

    const load = useCallback(async () => {
        setData(null);
        try {
            const { data: payload } = await api.get("/admin/disputes", { params: { state } });
            setData(payload);
        } catch (err) {
            notifyError(err, { fallback: "The disputes couldn't load." });
            setData({ disputes: [] });
        }
    }, [state]);

    useEffect(() => {
        load();
    }, [load]);

    const [emptyTitle, emptyBody] = EMPTY[state];

    return (
        <Inbox
            testid={IDS.queue}
            title="Disputes"
            tabs={TABS}
            tab={state}
            onTab={setState}
            rows={data?.disputes}
            keyOf={(r) => r.collaboration_id}
            rowTestId={IDS.row}
            href={(r) => r.href}
            empty={{ Icon: Scale, testid: IDS.empty, title: emptyTitle, body: emptyBody }}
            // **Surfaced, not decided.** A team member sees their brands'
            // disputes and cannot settle them, because the route is admin-only.
            note={
                !allAccess && (
                    <p data-testid={IDS.teamNote} className="pb-4 text-body text-muted-foreground">
                        You can follow disputes on your brands here. An admin settles them.
                    </p>
                )
            }
            row={(r) => ({
                kind: "dispute",
                title: r.creator?.name || "Unnamed creator",
                sub: r.campaign_title || "Untitled",
                wait: state === "open" ? waited(null, r.dispute?.raised_at) : null,
            })}
            detail={(r) => {
                const d = r.dispute || {};
                return {
                    title: r.creator?.name || "Unnamed creator",
                    sub: r.campaign_title,
                    tag: r.payment_frozen && (
                        <span className="rounded-chip bg-state-rejected-wash px-2.5 py-1 text-meta font-medium text-state-rejected">
                            Payment on hold
                        </span>
                    ),
                    stats: [
                        r.agreed_amount != null && {
                            value: formatInr(r.agreed_amount),
                            label: r.payment_frozen ? "on hold" : "agreed fee",
                        },
                        state === "open" && {
                            value: Math.max(
                                0,
                                Math.floor((Date.now() - new Date(d.raised_at)) / 86400000),
                            ),
                            label: "days waiting",
                        },
                    ].filter(Boolean),
                    said: d.reason ? [{ name: d.raised_by_name, text: d.reason }] : [],
                    checks: [
                        {
                            label: "Raised by",
                            value: `${d.raised_by_name || "Someone"}, ${formatDate(d.raised_at)}`,
                        },
                        d.resolution && {
                            label: d.resolution_label || "Settled",
                            value: [
                                d.resolution_amount != null && formatInr(d.resolution_amount),
                                d.resolution_note,
                            ]
                                .filter(Boolean)
                                .join(". "),
                        },
                        d.resolved_at && {
                            label: "Settled by",
                            value: `${d.resolved_by_name || "WeAre"}, ${formatDate(d.resolved_at)}`,
                        },
                    ],
                };
            }}
            foot={(r) =>
                state === "open" &&
                allAccess && (
                    <div className="mt-6">
                        <DisputeResolution
                            collaborationId={r.collaboration_id}
                            amount={formatInr(r.agreed_amount)}
                            name={r.creator?.name}
                            onDone={() => {
                                load();
                                onChanged?.();
                            }}
                        />
                    </div>
                )
            }
        />
    );
}
