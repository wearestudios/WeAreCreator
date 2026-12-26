// Everyone on a campaign, in one table, and the one you picked underneath it.
//
// The server groups them; this names the groups and puts them in the order
// somebody works through them. Each row says where that person stands and how
// long they have stood there.
import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { compact } from "@/components/admin/console/format";
import { CreatorLink } from "@/components/admin/links";
import { CreatorAvatar, STATE_META } from "@/components/admin/shared";
import { Button } from "@/components/ui/button";
import { ADMIN_CAMPAIGN_PAGE as IDS } from "@/constants/testIds";
import { budgetOf, formatMoney } from "@/lib/budget";
import { formatRupees, isBarter } from "@/lib/compensation";
import { daysFromToday, formatDate, formatTime } from "@/lib/time";

// These keys are the ones GET /admin/campaigns/{id}/applicants returns, and
// the order is the order of the table: who is on it, who is waiting on us, who
// has not answered, who is off it.
const GROUPS = [
    { key: "approved", label: "On this campaign" },
    { key: "applied", label: "Applied" },
    { key: "invited", label: "Invited, not answered" },
    { key: "rejected", label: "Declined or cancelled" },
];

const DAY = { day: "numeric", month: "short", year: undefined };

const rowKey = (a) => a.collaboration_id || a.invitation_id;

const daysAgo = (iso) => {
    const n = -(daysFromToday(iso) ?? 0);
    return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
};

/** The chip: the state in words, with the date that goes with it. */
function standing(a) {
    if (!a.collaboration_id)
        return {
            text: a.created_at ? `Invited ${formatDate(a.created_at, DAY)}` : "Invited",
            tone: STATE_META.invited?.tone,
        };
    const meta = STATE_META[a.state] || { label: a.state };
    if (a.state === "applied" && a.created_at)
        return { text: `Applied ${daysAgo(a.created_at)}`, tone: meta.tone };
    if (a.state === "slot_booked" && a.scheduled_at)
        return {
            text: `Booked, ${formatDate(a.scheduled_at, DAY)} ${formatTime(a.scheduled_at)}`,
            tone: meta.tone,
        };
    return { text: meta.label, tone: meta.tone };
}

const Chip = ({ a, testid }) => {
    const { text, tone } = standing(a);
    return (
        <span
            data-testid={testid}
            className={`inline-flex rounded-chip px-2 py-0.5 text-label ${tone || "bg-muted text-foreground"}`}
        >
            {text}
        </span>
    );
};

function feeOf(a, campaign) {
    if (isBarter(campaign)) return "Barter";
    const n = a.agreed_amount ?? a.quoted_rate;
    return n == null ? "To agree" : `₹${formatRupees(n)}`;
}

// What opening the application is for, in the words of the button there.
const NEXT = { applied: "Review", verified: "Review", accepted: "Record fee" };
const CAN_DECLINE = ["applied", "verified"];

function Picked({ a, campaign, onDecline, panelRef }) {
    const budget = budgetOf(campaign);
    const next = NEXT[a.state];
    return (
        <section
            ref={panelRef}
            data-testid={IDS.picked}
            aria-label={a.name || "Creator"}
            className="flex scroll-mb-4 flex-col gap-5 rounded-xl border border-border bg-card p-5 lg:flex-row lg:items-center"
        >
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h2 className="app-name">
                        <CreatorLink id={a.creator_id} name={a.name} />
                    </h2>
                    <Chip a={a} />
                    {a.creator_reference && (
                        <span className="text-meta tabular-nums text-muted-foreground">
                            {a.creator_reference}
                        </span>
                    )}
                </div>
                <p className="mt-2 line-clamp-4 text-body">
                    {a.pitch ||
                        a.exit_reason ||
                        (a.collaboration_id
                            ? "No message with this application."
                            : a.delivered_on_whatsapp
                              ? "Waiting for an answer."
                              : "Waiting for an answer. The WhatsApp message was not delivered.")}
                </p>
            </div>
            <div className="lg:w-44">
                <p className="text-meta text-muted-foreground">
                    {a.agreed_amount != null ? "Agreed fee" : "Quoted fee"}
                </p>
                <p className="app-figure text-[1.375rem] leading-tight">{feeOf(a, campaign)}</p>
                {budget && (
                    <p className="mt-0.5 text-meta">
                        {formatMoney(budget.remaining)} left in the budget
                    </p>
                )}
            </div>
            {a.collaboration_id && (
                <div className="flex gap-2 lg:w-36 lg:flex-col">
                    <Button asChild variant={next ? "default" : "outline"} className="flex-1 lg:flex-none">
                        <Link
                            to={`/admin/applications/${a.collaboration_id}`}
                            data-testid={IDS.pickedOpen}
                        >
                            {next || "Open application"}
                        </Link>
                    </Button>
                    {CAN_DECLINE.includes(a.state) && (
                        <Button
                            variant="outline"
                            data-testid={IDS.pickedDecline}
                            onClick={() => onDecline(a)}
                            className="flex-1 lg:flex-none"
                        >
                            Decline
                        </Button>
                    )}
                </div>
            )}
        </section>
    );
}

const COLUMNS =
    "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_6rem_6rem_12.5rem]";

export const peopleOnIt = (applicants) =>
    applicants
        ? ["approved", "applied", "rejected"].reduce((n, k) => n + (applicants[k]?.length || 0), 0)
        : undefined;

export function CreatorsTable({ applicants, campaign, picked, onPick }) {
    const groups = GROUPS.map((g) => ({ ...g, rows: applicants[g.key] || [] })).filter(
        (g) => g.rows.length > 0,
    );
    if (groups.length === 0)
        return (
            <p data-testid={IDS.applicantsEmpty} className="py-6 text-meta text-muted-foreground">
                No applications yet. You can invite creators, or wait. Applications usually arrive
                within a day or two.
            </p>
        );
    return (
        <div className="-mx-2">
            <div
                aria-hidden
                className={`hidden gap-4 border-b border-divider px-2 pb-2 text-meta text-muted-foreground md:grid ${COLUMNS}`}
            >
                <span>Creator</span>
                <span className="text-right">Followers</span>
                <span className="text-right">Fee</span>
                <span>Status</span>
            </div>
            {groups.map((g) => (
                <ul
                    key={g.key}
                    data-testid={IDS.applicantGroup(g.key)}
                    aria-label={g.label}
                    className="border-b border-divider last:border-0 divide-y divide-divider"
                >
                    {g.rows.map((a) => {
                        const on = rowKey(a) === picked;
                        return (
                            <li key={rowKey(a)}>
                                <button
                                    type="button"
                                    data-testid={IDS.applicant(rowKey(a))}
                                    aria-pressed={on}
                                    onClick={() => onPick(rowKey(a))}
                                    className={`grid w-full items-center gap-x-4 gap-y-1.5 rounded-sm px-2 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${COLUMNS} ${
                                        on ? "bg-wash" : "hover:bg-wash"
                                    }`}
                                >
                                    <span className="flex min-w-0 items-center gap-3">
                                        <CreatorAvatar creator={a} size="h-9 w-9" />
                                        <span className="min-w-0">
                                            <span className="block truncate text-body font-medium">
                                                {a.name || "Unnamed"}
                                            </span>
                                            <span className="block truncate text-meta text-muted-foreground">
                                                {a.instagram_handle
                                                    ? `@${String(a.instagram_handle).replace(/^@/, "")}`
                                                    : "No Instagram"}
                                            </span>
                                        </span>
                                    </span>
                                    <span className="hidden text-right text-body tabular-nums md:block">
                                        {a.follower_count == null ? "—" : compact(a.follower_count)}
                                    </span>
                                    <span className="text-right text-body font-semibold tabular-nums">
                                        {feeOf(a, campaign)}
                                    </span>
                                    <span className="col-span-2 pl-12 md:col-span-1 md:pl-0">
                                        <Chip a={a} />
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            ))}
        </div>
    );
}

/** Who is picked, and the panel for them. Opens on whoever is waiting on us. */
export function usePicked(applicants) {
    const [chosen, setChosen] = useState(null);
    const panelRef = useRef(null);
    const all = useMemo(
        () => (applicants ? GROUPS.flatMap((g) => applicants[g.key] || []) : []),
        [applicants],
    );
    const row =
        all.find((a) => rowKey(a) === chosen) || all.find((a) => NEXT[a.state]) || all[0] || null;
    const pick = (key) => {
        setChosen(key);
        // On a phone the panel is below the list, so it comes to the reader.
        requestAnimationFrame(() => panelRef.current?.scrollIntoView?.({ block: "nearest" }));
    };
    return { row, key: row && rowKey(row), pick, panelRef };
}

export { Picked as PickedCreator };
