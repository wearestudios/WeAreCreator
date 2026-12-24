// What a campaign manager arrives with, answered before the list.
//
// `/manager` opened on a list of cards and nothing else, so the two questions
// somebody actually has — how many people are turning up today, and what is
// sitting on my desk — were answered by reading every card and doing the
// arithmetic standing up. `attentionFor` raises the per-campaign signals on
// the row, which is right for "this brief is in trouble" and no use at all for
// "three drafts are waiting on me", because no row carries a draft.
//
// Deliberately **no money**. A campaign manager does not pay anybody and
// cannot reach a payout; the admin's hero leads with what is owed because that
// is the admin's job, and copying it here would be four figures about somebody
// else's work. What is borrowed from `/admin` is the shape, not the contents.
import React from "react";
import { Link } from "react-router-dom";
import { MANAGER_HOME as IDS } from "@/constants/testIds";
import { formatDateTime } from "@/lib/time";

// Ordered by what it costs to leave it. A booking nobody answered is somebody
// holding a seat on our word; a draft is a creator who has shot the thing and
// cannot publish it; a brief with no slots is a shoot nobody can turn up to.
export const AWAITING_ROWS = [
    { key: "slots_to_answer", label: "Bookings to answer" },
    { key: "drafts_to_review", label: "Drafts to review" },
    { key: "content_overdue", label: "Content overdue" },
    { key: "questions_unanswered", label: "Questions unanswered" },
    { key: "campaigns_without_slots", label: "Live briefs with no slots" },
];

function Figure({ k, label, value, sub }) {
    return (
        <div data-testid={IDS.dayFigure(k)}>
            <p className="text-label text-muted-foreground">{label}</p>
            <p className="mt-1 app-figure text-h3 text-foreground">{value}</p>
            {sub ? <p className="mt-1 text-label text-muted-foreground">{sub}</p> : null}
        </div>
    );
}

/** Today: three counts and a time. */
export function TodayBand({ today }) {
    const t = today || {};
    const expected = Number(t.expected || 0);
    const arrived = Number(t.checked_in || 0);
    // A fraction, not a percentage: at these sizes "2 of 7" is read and "29%"
    // has to be converted back before it means anything at a door.
    const arrival = expected ? `${arrived} of ${expected} here` : "nobody booked in";
    return (
        <section
            data-testid={IDS.dayBand}
            className="mt-6 rounded-md border border-border bg-card p-inner"
        >
            <div className="grid gap-6 sm:grid-cols-3 sm:divide-x sm:divide-divider">
                <Figure k="shoots" label="Shooting today" value={expected ? t.shoots : t.shoots || 0} />
                <div className="sm:pl-6">
                    <Figure k="expected" label="Creators expected" value={expected} sub={arrival} />
                </div>
                <div className="sm:pl-6">
                    <Figure
                        k="next"
                        label={t.next_shoot_at ? "Next shoot" : "Nothing else booked"}
                        value={
                            t.next_shoot_at
                                ? formatDateTime(t.next_shoot_at)
                                : "—"
                        }
                    />
                </div>
            </div>
        </section>
    );
}

/** What is waiting on this manager, rolled up across every brief they run. */
export function AwaitingBand({ awaiting }) {
    const a = awaiting || {};
    const rows = AWAITING_ROWS.filter((r) => Number(a[r.key] || 0) > 0);
    return (
        <section
            data-testid={IDS.awaitingBand}
            className="mt-4 rounded-md border border-border bg-card"
        >
            <p className="border-b border-divider px-inner py-3 text-label text-muted-foreground">
                Waiting on you
            </p>
            {rows.length === 0 ? (
                <p
                    data-testid={IDS.awaitingClear}
                    className="px-inner py-row text-meta text-muted-foreground"
                >
                    Nothing is waiting on you.
                </p>
            ) : (
                <ul className="divide-y divide-divider">
                    {/* **Each row now goes to the briefs it counts.** Every
                        one of these used to link to `/manager` — the page they
                        are drawn on — so the single control a manager had on
                        the thing they had just been told about did nothing,
                        which is the health panel's dead-link fault in another
                        file. The summary names the campaigns behind each
                        count, so the row narrows the list below to exactly
                        them. */}
                    {rows.map((r) => (
                        <li key={r.key} data-testid={IDS.awaitingRow(r.key)}>
                            <Link
                                to={`/manager?waiting=${r.key}`}
                                className="flex items-center justify-between px-inner py-row text-meta text-foreground transition-colors duration-150 hover:bg-muted hover:text-primary"
                            >
                                <span>{r.label}</span>
                                <span className="app-figure tabular-nums">{a[r.key]}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export function BandsSkeleton() {
    return (
        <div data-testid={IDS.bandsSkeleton} aria-hidden="true">
            <div className="mt-6 rounded-md border border-border bg-card p-inner">
                <div className="grid gap-6 sm:grid-cols-3">
                    {[0, 1, 2].map((i) => (
                        <div key={i}>
                            <div className="h-3 w-24 rounded bg-muted" />
                            <div className="mt-2 h-7 w-16 rounded bg-muted" />
                        </div>
                    ))}
                </div>
            </div>
            <div className="mt-4 rounded-md border border-border bg-card">
                <div className="border-b border-divider px-inner py-3">
                    <div className="h-3 w-20 rounded bg-muted" />
                </div>
                <div className="px-inner py-row">
                    <div className="h-4 w-40 rounded bg-muted" />
                </div>
            </div>
        </div>
    );
}
