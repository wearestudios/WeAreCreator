// The three bands the console's landing page is built from.
//
// The page used to open on six counts and a fifty-row table. Six counts is a
// description of how big the marketplace is, which is a question nobody opens
// a console to ask; what an admin opens it for is what is late, what is
// waiting and what is owed. So the figures lead with money and its direction,
// the queue sits under them as rows you can act on, and the table keeps its
// place below both.
//
// **These are layout, not policy.** Every number arrives decided — the window
// and its comparison, the ageing, the bar at which money is called stuck —
// because the browser holding a second definition of "too long" is the fault
// `isStale` cost this console once already.
import React from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import AnimatedNumber from "@/components/motion/AnimatedNumber";
import { GROUPED, INT } from "@/lib/motion";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_OVERVIEW as IDS } from "@/constants/testIds";
import { CALM, FOCUS, PANEL } from "./tokens";
import { formatCompact } from "../shared";

/**
 * Every queue the dashboard counts, in the order somebody should work them.
 *
 * **Ordered by what it costs to leave it.** A dispute is a frozen
 * collaboration and usually a payment not going out; a payout is money owed
 * to somebody who has already done the work; a campaign awaiting a read may
 * be live on the feed already. Creator and brand reviews are people waiting
 * on us, which matters and is not measured in days of anybody's income.
 *
 * Four of these keys have no section of their own — they roll into the action
 * queue — so they are named here rather than derived. The rest take the
 * sidebar's own label, because two words for one queue is how a console comes
 * to disagree with itself. `test_overview_bands.py` fails a key the server
 * sends that this table does not carry.
 */
export const NEEDS_DOING = [
    { key: "disputes_open", label: "Disputes open", to: "/admin/disputes" },
    {
        key: "payouts_to_record",
        label: "Payouts to record",
        // **A row goes to its own kind, not to the whole queue.** Each of
        // these three names exactly one of the queue's six row kinds, so
        // landing on all of them is a narrowing the reader has to repeat by
        // hand against a count that was already specific.
        to: "/admin/queue?kind=payment",
    },
    { key: "campaigns_to_review", label: "Campaign reviews", to: "/admin/campaign-reviews" },
    {
        key: "campaigns_to_spot_check",
        label: "Live briefs to spot-check",
        to: "/admin/campaign-reviews",
    },
    {
        key: "collaborations_to_move",
        label: "Collaborations to move",
        to: "/admin/queue?kind=collaboration",
    },
    { key: "brands_to_verify", label: "Brand reviews", to: "/admin/brand-reviews" },
    {
        key: "creators_to_review",
        label: "Creator reviews",
        to: "/admin/creator-reviews",
        adminOnly: true,
    },
    {
        key: "creator_edits_to_review",
        label: "Profiles edited since approval",
        to: "/admin/creator-reviews",
        adminOnly: true,
    },
    {
        key: "questions_unanswered",
        label: "Questions unanswered",
        to: "/admin/queue?kind=question",
    },
    {
        key: "circumvention_open",
        label: "Off-platform reports",
        to: "/admin/circumvention",
        adminOnly: true,
    },
    { key: "enquiries_unhandled", label: "Enquiries", to: "/admin/enquiries", adminOnly: true },
];

const RUPEES = (n) => `₹${formatCompact(Math.round(n))}`;

/**
 * The change between the window and the one before it.
 *
 * **A quieter month is not a failure, and is not drawn as one.** Up is the
 * approved tone; down is muted with an arrow, never the danger colour, which
 * on this page means something is wrong rather than something is smaller. A
 * previous window of nothing has no percentage to give — dividing by it would
 * print "+∞%" or, worse, a confident number — so it says so in words.
 */
function Delta({ now, before, testid }) {
    const known = typeof now === "number" && typeof before === "number";
    if (!known) return null;
    if (!before) {
        return (
            <span data-testid={testid} className="text-meta text-muted-foreground">
                {now ? "nothing in the window before" : "nothing either window"}
            </span>
        );
    }
    const pct = Math.round(((now - before) / before) * 100);
    const Icon = pct > 0 ? ArrowUpRight : pct < 0 ? ArrowDownRight : Minus;
    return (
        <span
            data-testid={testid}
            className={
                "inline-flex items-center gap-1 text-meta " +
                (pct > 0 ? "text-state-approved" : "text-muted-foreground")
            }
        >
            <Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            {pct > 0 ? "+" : ""}
            {pct}% <span className="text-muted-foreground">vs {RUPEES(before)} before</span>
        </span>
    );
}

/**
 * Twelve weeks of payouts.
 *
 * Hand-written, like the four shapes on the health page: one series of twelve
 * bars does not justify a charting dependency. The last bar is the week in
 * progress and is drawn lighter, or a partial week reads as a fall.
 */
function WeeklyBars({ series }) {
    const values = series.map((b) => b.paid || 0);
    const max = Math.max(...values, 1);
    const gap = 2;
    const width = 100 / series.length;
    return (
        <svg
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            className="mt-5 h-16 w-full"
            data-testid={IDS.heroChart}
            aria-hidden="true"
        >
            {/* A floor, so twelve weeks of nothing still read as a chart
                rather than as a row of specks somebody left behind. */}
            <rect x="0" y="39.6" width="100" height="0.4" fill="hsl(var(--border))" />
            {values.map((v, i) => {
                const h = Math.max((v / max) * 36, v > 0 ? 1 : 0.5);
                return (
                    <rect
                        key={i}
                        x={i * width + gap / 2}
                        y={40 - h}
                        width={Math.max(width - gap, 0.5)}
                        height={h}
                        rx="0.6"
                        fill={v > 0 ? "hsl(var(--primary))" : "hsl(var(--border))"}
                        opacity={i === values.length - 1 ? 0.45 : 1}
                    />
                );
            })}
        </svg>
    );
}

/**
 * The chart's own caption.
 *
 * `aria-hidden` on the bars is right — a screen reader gets nothing from
 * twelve `<rect>`s — but it leaves the shape unexplained for everybody, and a
 * pair of bars floating under four figures reads as part of the last one.
 */
function BarsCaption({ series }) {
    return (
        <p className="mt-2 text-label text-muted-foreground">
            Paid out week by week, over {series.length} weeks. The last is still running.
        </p>
    );
}

/**
 * Band one: the money, and which way it is going.
 *
 * Four figures in one card divided by hairlines rather than four boxes, and
 * deliberately four different kinds — what went out lately, what is owed,
 * what has stopped moving, and how old the worst of it is. Four counts of the
 * same kind is a table; four kinds is a situation.
 */
export function MoneyHero({ period, series, payouts, allAccess }) {
    const stuck = payouts?.stuck || 0;
    const bar = payouts?.stuck_after_days;
    // **The stuck figure's link has to differ, because `/admin/health` is
    // admin-only.** Pointing a scoped console at it would be a figure whose
    // one next step is a screen the reader cannot open — worse than no link,
    // because they find out by pressing it. The action queue is where they
    // would record the payout anyway, so it is the right door rather than a
    // consolation one.
    // **And nothing stuck is no link at all.** "₹0 · nothing past the window"
    // is not a problem, so a tile offering the list behind it would offer a
    // list with nothing in it — the approximate-destination fault in its
    // mildest form, and the reader still believes the list.
    const stuckTo = !stuck
        ? undefined
        : allAccess
          ? "/admin/health"
          : "/admin/queue?kind=payment";
    // Where each figure leads, named together so the four can be read against
    // each other.
    //
    // **Two of them land on the same list, and that is the honest answer.**
    // Stuck is money past `PAYOUT_STUCK_DAYS` and the queue's own overdue
    // marker is each brief's own payout window — three payout numbers that
    // deliberately differ (see `PAYOUT_ALERT_DAYS` beside them) — so a link
    // labelled "stuck" landing on a list built from the other bar would be two
    // definitions of late wearing one word. The queue is where the payout gets
    // recorded either way, so it is the right door rather than a consolation.
    //
    // **"Paid out" goes to the audit log**, which is the only list of money
    // that has already gone, and it is admin-only — so for a scoped console
    // the tile is a readout rather than a link to a screen the reader cannot
    // open, the same split `stuckTo` makes.
    const paidTo = allAccess ? "/admin/audit?family=payment" : undefined;
    const owedTo = "/admin/queue?kind=payment";
    return (
        <section data-testid={IDS.hero} className={`${PANEL} p-inner`}>
            {/* **Whose money, said once.** Every figure here is already
                scoped to the caller's brands on the server; what was missing
                was the sentence saying so, and a payout total that silently
                means something different for two readers is the kind of
                number somebody quotes in a meeting. An admin needs no line:
                theirs is the platform, which is the assumption anyway. */}
            {allAccess ? null : (
                <p
                    data-testid={IDS.heroScope}
                    className="mb-5 text-label text-muted-foreground"
                >
                    Across the brands you are on.
                </p>
            )}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-divider">
                <Figure
                    label={`Paid out · last ${period?.days ?? 30} days`}
                    testid={IDS.heroFigure("paid")}
                    to={paidTo}
                    title={paidTo ? "Open the payment log" : undefined}
                    big
                >
                    <span className="inline-flex items-baseline">
                        <span aria-hidden="true">₹</span>
                        <AnimatedNumber value={period?.paid ?? 0} format={GROUPED} />
                    </span>
                    <Delta
                        now={period?.paid}
                        before={period?.previous?.paid}
                        testid={IDS.heroDelta}
                    />
                </Figure>

                <Figure
                    label="Owed to creators"
                    testid={IDS.heroFigure("pending")}
                    to={owedTo}
                    title="Open the payouts to record"
                >
                    <span className="inline-flex items-baseline">
                        <span aria-hidden="true">₹</span>
                        <AnimatedNumber value={payouts?.pending ?? 0} format={GROUPED} />
                    </span>
                    <span className="text-meta text-muted-foreground">
                        across{" "}
                        <AnimatedNumber value={payouts?.pending_count ?? 0} format={INT} />{" "}
                        {payouts?.pending_count === 1 ? "approval" : "approvals"}
                    </span>
                </Figure>

                {/* **The figure WeAre asked this page to lead with.** Pending
                    money past the bar carries the danger tone and the word
                    beside it, because colour alone says nothing to a reader
                    who cannot separate it — and nothing at all in a
                    screenshot. At zero it is muted: a quiet number in the
                    danger colour is how a warning stops being read. */}
                <Figure
                    label={`Stuck · over ${bar ?? 15} days`}
                    testid={IDS.heroFigure("stuck")}
                    to={stuckTo}
                    title={allAccess ? "Open the health checks" : "Open the payouts to record"}
                >
                    <span
                        className={
                            "inline-flex items-baseline " + (stuck ? "text-state-rejected" : "")
                        }
                    >
                        <span aria-hidden="true">₹</span>
                        <AnimatedNumber value={stuck} format={GROUPED} />
                    </span>
                    {/* **Plain text now that the tile itself is the link.**
                        An anchor inside an anchor is invalid markup browsers
                        resolve by dropping one of them — the rule the campaign
                        card already holds — so the count keeps the danger tone
                        and loses the second link, which went to the same
                        place. */}
                    <span
                        className={
                            "text-meta " +
                            (stuck ? "text-state-rejected" : "text-muted-foreground")
                        }
                    >
                        {stuck
                            ? `${payouts.stuck_count} past the window`
                            : "nothing past the window"}
                    </span>
                </Figure>

                {/* An age rather than an amount, which is the one thing the
                    three figures beside it cannot say: ₹40,000 owed is a
                    different problem at three days and at three months. */}
                <Figure
                    label="Oldest approval unpaid"
                    testid={IDS.heroFigure("oldest")}
                    to={owedTo}
                    title="Open the payouts to record"
                >
                    <span>
                        {payouts?.oldest_days == null ? (
                            "—"
                        ) : (
                            <>
                                <AnimatedNumber value={payouts.oldest_days} format={INT} />
                                <span className="text-meta font-normal"> days</span>
                            </>
                        )}
                    </span>
                    <span className="text-meta text-muted-foreground">
                        {payouts?.oldest_days == null
                            ? "nothing waiting"
                            : "since the content was approved"}
                    </span>
                </Figure>
            </div>
            {series?.length ? (
                <>
                    <WeeklyBars series={series} />
                    <BarsCaption series={series} />
                </>
            ) : null}
        </section>
    );
}

/**
 * One figure, and where it leads.
 *
 * **WeAre: "overview should be clickable tiles".** A count is a description
 * of a set, and the whole reason somebody reads it is to go and look at that
 * set — so where a list of exactly those records exists in this console, the
 * tile is a link to it and says so on hover. The ones with `to` left off are
 * left off deliberately rather than pointed somewhere approximate: a tile
 * that lands on a list which is not what it counted is worse than a tile that
 * does nothing, because the reader believes the list.
 *
 * `title` carries the destination's own words, so the promise is readable
 * before the press and legible to a screen reader, which gets the link text
 * and not the hover.
 */
function Figure({ label, children, big, testid, to, title }) {
    const [value, note] = React.Children.toArray(children);
    const body = (
        <>
            <p className="text-label text-muted-foreground">{label}</p>
            <p className={"mt-2 app-figure leading-none " + (big ? "text-h2" : "text-h3")}>
                {value}
            </p>
            <p className="mt-2">{note}</p>
        </>
    );
    // **The hover tint is on the tile and the divider is not.** These sit in a
    // `divide-x` row, so a background on the padded box would paint over the
    // hairline beside it; `rounded-sm` and the negative inset keep the tint
    // inside the figure's own column.
    const frame = "lg:px-5 lg:first:pl-0 lg:last:pr-0";
    if (!to) {
        return (
            <div data-testid={testid} className={frame}>
                {body}
            </div>
        );
    }
    return (
        <Link
            to={to}
            data-testid={testid}
            title={title}
            className={`group block rounded-sm ${frame} ${CALM} ${FOCUS} hover:bg-muted`}
        >
            {body}
            <span className="sr-only">{title ? ` — ${title}` : ""}</span>
        </Link>
    );
}

/**
 * Band two: what is actually running.
 *
 * **WeAre, looking at the reworked page: "overview need better metrics like
 * live campaigns".** The money hero answers what the operation earned, which
 * is a question about the past; this answers what it is carrying, which is the
 * one somebody acts on today. Three of these figures were already in the
 * payload and thrown away by the screen.
 *
 * Four figures of four kinds again — a count, a fraction, a count, a count —
 * because four of a kind is a table and the hero's rule is the reason this is
 * a second band rather than four more columns on the first.
 */
export function Operating({ campaigns, operations }) {
    const c = campaigns || {};
    const o = operations || {};
    const needed = Number(o.seats_needed || 0);
    const filled = Number(o.seats_filled || 0);
    const short = Number(o.briefs_short || 0);
    const horizon = o.shoot_horizon_days || 7;
    return (
        <section data-testid={IDS.operating} className="mt-6">
            <h3 className="text-label text-muted-foreground">Running now</h3>
            <div
                className={`${PANEL} mt-2 grid gap-6 p-inner sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-divider`}
            >
                {/* **Both brief figures land on the live list, and the
                    second is not given a narrower one.** "4 briefs short" is a
                    fill shortfall computed on the server from
                    `_filled_counts_for`, and the campaigns list has no fill
                    filter to receive it — inventing one in the browser would
                    be the second definition of "nearly full" that the
                    shortfall is counted server-side to prevent. */}
                <Figure
                    label="Live briefs"
                    testid={IDS.operatingFigure("live")}
                    to="/admin/campaigns?status=open"
                    title="Open the live briefs"
                >
                    <AnimatedNumber value={Number(c.live || 0)} format={INT} />
                    <span className="text-label text-muted-foreground">
                        {Number(c.upcoming || 0)} upcoming
                    </span>
                </Figure>
                <Figure
                    label="Seats filled"
                    testid={IDS.operatingFigure("seats")}
                    to="/admin/campaigns?status=open"
                    title="Open the live briefs"
                >
                    {/* A fraction, not a percentage. At a glance "11 of 18"
                        says how many people are still to be found; "61%" has
                        to be converted back before it means anything, and the
                        thing being asked is how much work is left. */}
                    {needed ? `${INT(filled)} of ${INT(needed)}` : "—"}
                    <span className="text-label text-muted-foreground">
                        {needed === 0
                            ? "no live briefs"
                            : short === 0
                              ? "every brief is full"
                              : `${INT(short)} ${short === 1 ? "brief" : "briefs"} short`}
                    </span>
                </Figure>
                {/* **No link, deliberately.** This counts creators part-way
                    through a collaboration, and no list in this console holds
                    that set: the creator directory is everybody, and the
                    queue's collaboration rows are the ones needing a move,
                    which is a different question. A tile landing on a list
                    that is not what it counted is worse than a tile that does
                    nothing, because the reader believes the list. */}
                <Figure label="Creators working" testid={IDS.operatingFigure("working")}>
                    <AnimatedNumber value={Number(o.creators_working || 0)} format={INT} />
                    <span className="text-label text-muted-foreground">
                        mid-campaign right now
                    </span>
                </Figure>
                <Figure
                    label="Shoots booked"
                    testid={IDS.operatingFigure("shoots")}
                    to="/calendar"
                    title="Open the calendar"
                >
                    <AnimatedNumber value={Number(o.shoots_ahead || 0)} format={INT} />
                    {/* The link moved up to the tile, so the note is plain —
                        an anchor inside an anchor is invalid markup. */}
                    <span className="text-label text-muted-foreground">
                        next {horizon} days
                    </span>
                </Figure>
            </div>
        </section>
    );
}

/**
 * Band three: what is waiting on somebody.
 *
 * **Only the queues with something in them.** A list of eleven rows that are
 * mostly zero is a list nobody reads, and a zero is not a job. With nothing
 * waiting the band says so in one line rather than disappearing, because an
 * empty queue is worth knowing and a missing section reads as a page that
 * failed to load.
 */
export function NeedsDoing({ awaiting, allAccess = true }) {
    const rows = NEEDS_DOING.filter(
        (r) => (allAccess || !r.adminOnly) && (awaiting?.[r.key] || 0) > 0,
    );
    return (
        <section data-testid={IDS.needs} className="mt-6">
            <h3 className="text-label text-muted-foreground">Needs doing</h3>
            {rows.length === 0 ? (
                <p data-testid={IDS.needsEmpty} className={`${PANEL} mt-2 p-inner text-body`}>
                    Nothing is waiting on us.
                </p>
            ) : (
                <ul className={`${PANEL} mt-2 divide-y divide-divider`}>
                    {rows.map((r) => (
                        <li key={r.key}>
                            <Link
                                to={r.to}
                                data-testid={IDS.needsRow(r.key)}
                                className={`flex items-center justify-between gap-4 px-inner py-row hover:bg-muted ${CALM} ${FOCUS}`}
                            >
                                <span className="text-body">{r.label}</span>
                                <span className="app-figure text-body">
                                    <AnimatedNumber value={awaiting[r.key]} format={INT} />
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** The shape both bands occupy, so nothing moves when the data lands. */
export function BandsSkeleton() {
    return (
        <div data-testid={IDS.statsSkeleton}>
            <div className={`${PANEL} p-inner`}>
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i}>
                            <Skeleton className="h-3 w-24" />
                            <Skeleton className="mt-2 h-8 w-28" />
                            <Skeleton className="mt-2 h-3 w-32" />
                        </div>
                    ))}
                </div>
                <Skeleton className="mt-5 h-16 w-full" />
            </div>
            <div className="mt-6">
                <Skeleton className="h-3 w-24" />
                <div className={`${PANEL} mt-2 grid gap-6 p-inner sm:grid-cols-2 lg:grid-cols-4`}>
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i}>
                            <Skeleton className="h-3 w-24" />
                            <Skeleton className="mt-2 h-7 w-24" />
                            <Skeleton className="mt-2 h-3 w-28" />
                        </div>
                    ))}
                </div>
            </div>
            <div className="mt-6">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="mt-2 h-[8.5rem] w-full rounded-md" />
            </div>
        </div>
    );
}
