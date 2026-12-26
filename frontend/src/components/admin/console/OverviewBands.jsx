// The console's first screen: six figures, the board, and the task list.
//
// The board is every running campaign standing in the stage it is waiting in,
// so the question "where is everything" has one answer on one screen.
//
// **These are layout, not policy.** Every number and every stage arrives
// decided, because a browser holding a second definition of "too long" is how
// two screens come to disagree.
import React from "react";
import { Link } from "react-router-dom";

import Poster from "@/components/app/Poster";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_OVERVIEW as IDS } from "@/constants/testIds";
import { formatRupees } from "@/lib/compensation";
import { daysFromToday, formatDate, formatTime } from "@/lib/time";
import { CALM, FOCUS } from "./tokens";
import { Figure, FigureStrip } from "../shared";

/**
 * Every queue the dashboard counts, in the order somebody should work them.
 *
 * **Ordered by what it costs to leave it.** A dispute is a frozen
 * collaboration and usually a payment not going out; a payout is money owed
 * to somebody who has already done the work; a campaign awaiting a read may
 * be live on the feed already. Creator and brand reviews are people waiting
 * on us, which matters and is not measured in days of anybody's income.
 *
 * Each label says what to do, in the words somebody would use out loud. `test_overview_bands.py` fails a key the server
 * sends that this table does not carry.
 */
export const NEEDS_DOING = [
    { key: "disputes_open", label: "Disputes to settle", to: "/admin/disputes" },
    {
        key: "payouts_to_record",
        label: "Payments to make",
        to: "/admin/payments",
    },
    { key: "campaigns_to_review", label: "Campaigns to approve", to: "/admin/campaign-reviews" },
    {
        key: "campaigns_to_spot_check",
        label: "Live campaigns to check",
        to: "/admin/campaign-reviews",
    },
    {
        key: "collaborations_to_move",
        label: "Applications to move forward",
        to: "/admin/queue?kind=collaboration",
    },
    { key: "brands_to_verify", label: "Brands to verify", to: "/admin/brand-reviews" },
    {
        key: "creators_to_review",
        label: "Creators to verify",
        to: "/admin/creator-reviews",
        adminOnly: true,
    },
    {
        key: "creator_edits_to_review",
        label: "Updated profiles to check",
        to: "/admin/creator-reviews",
        adminOnly: true,
    },
    {
        key: "questions_unanswered",
        label: "Questions to answer",
        to: "/admin/queue?kind=question",
    },
    {
        key: "circumvention_open",
        label: "Off-platform reports",
        to: "/admin/circumvention",
        adminOnly: true,
    },
    { key: "enquiries_unhandled", label: "Website enquiries", to: "/admin/enquiries", adminOnly: true },
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** When a payment has to go, in one short line. */
export function DueLine({ row, overAfter }) {
    if (row.frozen) return <span>On hold, in dispute</span>;
    if (row.over) {
        return (
            <span className="font-medium text-state-rejected">Unpaid over {overAfter} days</span>
        );
    }
    if (row.days_left == null) return <span>Waiting</span>;
    if (row.days_left < 0) {
        return (
            <span className="font-medium text-state-rejected">
                {plural(-row.days_left, "day late", "days late")}
            </span>
        );
    }
    if (row.days_left === 0) return <span>Due today</span>;
    return <span>{plural(row.days_left, "day left", "days left")}</span>;
}

/** The board and the tasks stand in one row, shared with the skeleton. */
export const STRIP = "grid-cols-2 md:grid-cols-3 xl:grid-cols-6";
export const BODY = "mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_18.5rem]";
export const BOARD = "grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4";

const day = (iso) =>
    daysFromToday(iso) === 0
        ? "today"
        : daysFromToday(iso) === 1
          ? "tomorrow"
          : formatDate(iso, { day: "numeric", year: undefined });

const when = (iso) => `${day(iso)}, ${formatTime(iso)}`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The six figures. Each opens the list it counted.
 *
 * `shoots` is this week's, from the calendar; `next` the first of them still
 * to come, whichever week it falls in.
 */
export function OverviewStrip({ campaigns, operations, payments, awaiting, shoots, next }) {
    const needed = operations?.seats_needed ?? 0;
    const filled = operations?.seats_filled ?? 0;
    const totals = payments?.totals || {};
    const approve = awaiting?.campaigns_to_review ?? 0;
    return (
        <FigureStrip testid={IDS.strip} columns={STRIP}>
            <Figure
                testid={IDS.figure("live")}
                to="/admin/campaigns?status=live"
                label="Live campaigns"
                value={campaigns?.live ?? 0}
                note={
                    operations?.briefs_short > 0
                        ? `${operations.briefs_short} still need creators`
                        : null
                }
            />
            <Figure
                testid={IDS.figure("places")}
                to="/admin/campaigns?status=live"
                label="Places filled"
                value={needed > 0 ? `${filled} of ${needed}` : "0"}
                note={needed > filled ? `${needed - filled} open` : null}
            />
            <Figure
                testid={IDS.figure("shoots")}
                to="/admin/calendar"
                label="Shoots this week"
                value={shoots}
                note={next ? `Next: ${when(next.starts_at)}` : null}
            />
            <Figure
                testid={IDS.figure("due")}
                to="/admin/payments"
                label="Payments due"
                value={`₹${formatRupees(totals.due || 0)}`}
                note={totals.due_count > 0 ? plural(totals.due_count, "payment", "payments") : null}
            />
            <Figure
                testid={IDS.figure("over")}
                to="/admin/payments"
                label={`Unpaid over ${totals.over_after_days} days`}
                value={`₹${formatRupees(totals.over || 0)}`}
                late
                note={totals.over_count > 0 ? plural(totals.over_count, "payment", "payments") : null}
            />
            <Figure
                testid={IDS.figure("approve")}
                to="/admin/campaign-reviews"
                label="Awaiting approval"
                value={approve}
                note={approve > 0 ? (approve === 1 ? "campaign" : "campaigns") : null}
            />
        </FigureStrip>
    );
}

const STAGES = {
    finding: {
        label: "Finding creators",
        empty: "No campaigns looking for creators.",
        list: "/admin/campaigns?status=live",
        chip: (c) => c.to_review > 0 && { tone: "quiet", text: `${c.to_review} to review` },
        bar: (c) => [c.filled, c.places, "places filled"],
    },
    shoot: {
        label: "Shoot",
        empty: "No campaigns waiting for a shoot.",
        list: "/admin/calendar",
        chip: (c) => c.shoot_at && { tone: "good", text: capital(when(c.shoot_at)) },
        bar: (c) => [c.filled, c.places, "places filled"],
    },
    review: {
        label: "Content review",
        empty: "No content to review.",
        list: "/admin/queue",
        chip: (c) =>
            c.awaiting_review > 0 && { tone: "waiting", text: `${c.awaiting_review} to review` },
        bar: (c) => [c.signed_off, c.filled, "approved"],
    },
    payment: {
        label: "Payment",
        empty: "No campaigns waiting for payment.",
        list: "/admin/payments",
        chip: () => null,
        bar: (c) => [c.paid, c.filled, "paid"],
    },
};

/** What is wrong outranks what is next. */
const chipOf = (campaign, stage) => {
    if (campaign.paused) return { tone: "waiting", text: "Paused" };
    if (campaign.late > 0) {
        return { tone: "late", text: plural(campaign.late, "late payment", "late payments") };
    }
    if (campaign.unstaffed) return { tone: "late", text: "No manager" };
    return stage.chip(campaign) || null;
};

/** Every running campaign, in the column it is waiting in. */
export function StageBoard({ board }) {
    return (
        <div data-testid={IDS.board} className={BOARD}>
            {(board || []).map(({ stage: key, count, campaigns }) => {
                const stage = STAGES[key];
                const more = count - campaigns.length;
                return (
                    <section
                        key={key}
                        data-testid={IDS.stage(key)}
                        className="flex min-w-0 flex-col rounded-xl bg-wash p-2"
                    >
                        <h2 className="flex items-center justify-between gap-3 px-2 pb-2.5 pt-1.5 text-body font-semibold">
                            {stage.label}
                            <span data-testid={IDS.stageCount(key)} className="tabular-nums">
                                {count}
                            </span>
                        </h2>
                        {campaigns.length === 0 && (
                            <p className="px-2 pb-3 text-meta text-muted-foreground">
                                {stage.empty}
                            </p>
                        )}
                        <div className="flex flex-col gap-2">
                            {campaigns.map((c) => (
                                <Poster
                                    key={c.id}
                                    testid={IDS.card(c.id)}
                                    to={`/admin/campaigns/${c.id}`}
                                    title={c.title}
                                    sub={c.brand_name}
                                    cover={c.cover_image_url}
                                    chip={chipOf(c, stage)}
                                    bar={stage.bar(c)}
                                />
                            ))}
                        </div>
                        {more > 0 && (
                            <Link
                                to={stage.list}
                                data-testid={IDS.stageMore(key)}
                                className={`mt-2 flex min-h-[2.75rem] items-center rounded-sm px-2 text-meta font-semibold ${CALM} hover:bg-muted ${FOCUS}`}
                            >
                                View {more} more
                            </Link>
                        )}
                    </section>
                );
            })}
        </div>
    );
}

/** The most lines the tasks list before pointing at the full queue. */
const ROWS = 7;
const NAMED = 2;

const CHIP = "flex-none rounded-chip px-2 py-0.5 text-label tabular-nums";

/** What is waiting on somebody here, the costliest first. */
export function TasksCard({ awaiting, payments, allAccess = true }) {
    const due = payments?.totals?.due_count;
    // The payments that have waited longest are named, because a name and an
    // amount can be acted on and a count has to be opened first.
    const late = (payments?.due || []).filter((r) => r.over && !r.frozen).slice(0, NAMED);
    const rows = NEEDS_DOING.filter((row) => allAccess || !row.adminOnly)
        .map((row) => ({
            ...row,
            // Payments counts what the payments screen lists, which includes
            // approved work whose payment nobody has raised yet.
            count:
                row.key === "payouts_to_record" && due != null
                    ? due
                    : (awaiting || {})[row.key] || 0,
        }))
        .filter((row) => row.count > 0);
    const total = rows.reduce((n, r) => n + r.count, 0);
    const line = `flex min-h-[3rem] items-center justify-between gap-3 border-t border-divider py-2.5 text-body ${CALM} hover:bg-wash ${FOCUS}`;
    return (
        <section
            data-testid={IDS.needs}
            className="min-w-0 rounded-xl border border-border bg-card px-4 pb-2 pt-3.5"
        >
            <div className="flex items-center justify-between gap-3 pb-3">
                <h2 className="text-body-lg font-semibold">Tasks</h2>
                {total > 0 && (
                    <Link
                        to="/admin/queue"
                        data-testid={IDS.needsMore}
                        className={`-my-3 flex min-h-[2.75rem] items-center rounded-sm text-meta font-semibold underline underline-offset-4 ${FOCUS}`}
                    >
                        View all {total}
                    </Link>
                )}
            </div>
            {total === 0 && (
                <p
                    data-testid={IDS.needsEmpty}
                    className="border-t border-divider py-4 text-body text-muted-foreground"
                >
                    No open tasks.
                </p>
            )}
            {late.map((r) => (
                <Link
                    key={r.id}
                    to={`/admin/collaborations/${r.collaboration_id}`}
                    data-testid={IDS.needsPayment(r.id)}
                    className={line}
                >
                    <span className="min-w-0">
                        <span className="block font-semibold leading-snug">
                            Pay {r.creator_name}
                        </span>
                        <span className="block truncate text-meta text-muted-foreground">
                            ₹{formatRupees(r.amount)}, {r.campaign_title}
                        </span>
                    </span>
                    <span className={`${CHIP} bg-state-rejected-wash text-state-rejected`}>
                        {plural(r.days, "day", "days")}
                    </span>
                </Link>
            ))}
            {rows.slice(0, ROWS - late.length).map((row) => (
                <Link
                    key={row.key}
                    to={row.to}
                    data-testid={IDS.needsRow(row.key)}
                    className={line}
                >
                    <span className="min-w-0 font-medium leading-snug">{row.label}</span>
                    <span className={`${CHIP} bg-muted`}>{row.count}</span>
                </Link>
            ))}
        </section>
    );
}

export function OverviewSkeleton() {
    return (
        <div data-testid={IDS.skeleton} aria-hidden="true">
            <FigureStrip columns={STRIP}>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="bg-card px-4 py-3.5">
                        <Skeleton className="h-[5.25rem] rounded-sm" />
                    </div>
                ))}
            </FigureStrip>
            <div className={BODY}>
                <div className={BOARD}>
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="rounded-xl bg-wash p-2">
                            <Skeleton className="mt-9 h-[14rem] rounded-lg" />
                        </div>
                    ))}
                </div>
                <Skeleton className="h-[22rem] rounded-xl" />
            </div>
        </div>
    );
}
