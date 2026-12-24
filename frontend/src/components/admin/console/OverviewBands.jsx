// The six tiles of the console's first screen.
//
// Every tile is a link to the list behind it, and every tile answers one
// question: how many campaigns are running, what went out, when the shoots
// are, what is waiting on somebody, who is owed, and what is next. The page
// used to carry four figures, twelve bars, four more figures, eleven rows, a
// strip and a fifty-row table; each of those has a screen of its own now.
//
// **These are layout, not policy.** Every number arrives decided (the window,
// the bar at which a payment is late) because a browser holding a second
// definition of "too long" is how two screens come to disagree.
import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_OVERVIEW as IDS } from "@/constants/testIds";
import { mediaUrl } from "@/lib/api";
import { formatRupees } from "@/lib/compensation";
import { coverGradient } from "@/lib/cover";
import {
    cellKey,
    dayKey,
    daysFromToday,
    formatDate,
    formatTime,
    istCalendarDate,
    todayKey,
} from "@/lib/time";
import { CALM, FOCUS } from "./tokens";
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
 * Each label says what to do, in the words somebody would use out loud. `test_overview_bands.py` fails a key the server
 * sends that this table does not carry.
 */
export const NEEDS_DOING = [
    { key: "disputes_open", label: "Disputes to settle", to: "/admin/disputes" },
    {
        key: "payouts_to_record",
        label: "Payments to send",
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
        label: "Creators to move forward",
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
        label: "Changed profiles to check",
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

/** The most rows a tile lists before it points at the full screen. */
const ROWS = 4;

const TILE = `app-card group flex min-w-0 flex-col ${CALM} ${FOCUS}`;

const TileHead = ({ title, children }) => (
    <div className="flex items-center justify-between gap-3">
        <h2 className="truncate text-body-lg font-semibold text-inherit">{title}</h2>
        {children || <ArrowUpRight className="h-5 w-5 flex-none" aria-hidden />}
    </div>
);

/** How many campaigns are running, at the size of the question. */
export function LiveTile({ campaigns, operations }) {
    const live = campaigns?.live ?? 0;
    const needed = operations?.seats_needed ?? 0;
    return (
        <Link to="/admin/campaigns?status=live" data-testid={IDS.live} className={TILE}>
            <TileHead title="Live campaigns" />
            <div className="mt-auto flex items-end justify-between gap-4 pt-8">
                <span
                    data-testid={IDS.liveCount}
                    className={`app-figure leading-[0.78] text-brand-red ${
                        live > 99 ? "text-[6rem]" : live > 9 ? "text-[8.5rem]" : "text-[11rem]"
                    }`}
                >
                    {live}
                </span>
                {needed > 0 && (
                    <span data-testid={IDS.liveSeats} className="pb-1">
                        <span className="app-figure block text-h2">
                            {operations.seats_filled ?? 0} of {needed}
                        </span>
                        <span className="text-body">seats filled</span>
                    </span>
                )}
            </div>
        </Link>
    );
}

/**
 * Twelve weeks of payments to creators, the best week in red.
 *
 * Plain elements rather than an SVG: the bars want rounded corners at any
 * width, and a stretched viewBox squashes them.
 */
export function PaidTile({ period, series }) {
    const bars = series || [];
    const values = bars.map((b) => b.paid || 0);
    const max = Math.max(...values, 0);
    const best = max > 0 ? values.lastIndexOf(max) : -1;
    return (
        <Link to="/admin/payments?tab=paid" data-testid={IDS.paid} className={TILE}>
            <TileHead title={`Paid to creators, last ${period?.days ?? 30} days`}>
                <span data-testid={IDS.paidTotal} className="app-figure text-[2rem] leading-none">
                    ₹{formatRupees(Math.round(period?.paid || 0))}
                </span>
            </TileHead>
            <div
                data-testid={IDS.paidChart}
                role="img"
                aria-label={
                    max > 0
                        ? `Payments week by week. The most was ₹${formatRupees(Math.round(max))}, in the week of ${formatDate(bars[best].from, { year: undefined })}.`
                        : "No payments in the last twelve weeks."
                }
                className="mt-auto pt-8"
            >
                <div className="flex h-44 items-end gap-1.5 sm:gap-2.5">
                    {values.map((v, i) => (
                        <div
                            key={bars[i].from}
                            className={`relative min-w-0 flex-1 rounded-[0.625rem] ${
                                i === best ? "bg-primary" : "bg-chart-quiet"
                            }`}
                            style={{ height: `${max ? Math.max((v / max) * 100, 5) : 5}%` }}
                        >
                            {i === best && (
                                <span className="absolute inset-x-0 top-2 text-center text-label font-semibold text-primary-foreground max-sm:hidden">
                                    ₹{formatCompact(Math.round(v))}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
                <div className="mt-2 flex gap-1.5 text-label text-muted-foreground sm:gap-2.5">
                    {bars.map((b, i) => (
                        <span key={b.from} className="flex min-w-0 flex-1 justify-center">
                            {/* A date under every fourth bar: twelve of them
                                run into each other. */}
                            <span className="whitespace-nowrap">
                                {i % 4 === 0 || i === bars.length - 1
                                    ? formatDate(b.from, { day: "numeric", year: undefined })
                                    : ""}
                            </span>
                        </span>
                    ))}
                </div>
            </div>
        </Link>
    );
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** This month, with its shoots marked. */
export function MonthTile({ shoots }) {
    const today = istCalendarDate();
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const count = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const blanks = (first.getDay() + 6) % 7;
    const now = todayKey();
    const booked = new Map();
    for (const s of shoots) {
        const key = dayKey(s.starts_at);
        booked.set(key, (booked.get(key) || 0) + 1);
    }
    const next = [...booked.keys()].filter((k) => k >= now).sort()[0];
    const last = cellKey(new Date(today.getFullYear(), today.getMonth(), count));
    const left = shoots.filter((s) => {
        const key = dayKey(s.starts_at);
        return key >= now && key <= last;
    }).length;
    return (
        <Link to="/admin/calendar" data-testid={IDS.month} className={TILE}>
            <TileHead
                title={formatDate(new Date(), {
                    day: undefined,
                    month: "long",
                    year: undefined,
                })}
            >
                <span className="text-body text-muted-foreground">
                    {plural(left, "shoot left", "shoots left")}
                </span>
            </TileHead>
            <div className="mt-auto grid grid-cols-7 gap-y-1 pt-6 text-center">
                {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                    <span key={i} aria-hidden className="pb-1 text-label text-muted-foreground">
                        {d}
                    </span>
                ))}
                {Array.from({ length: blanks }, (_, i) => (
                    <span key={`b${i}`} />
                ))}
                {Array.from({ length: count }, (_, i) => {
                    const key = cellKey(new Date(today.getFullYear(), today.getMonth(), i + 1));
                    const tone =
                        key === now
                            ? "bg-foreground text-background"
                            : key === next
                              ? "bg-primary text-primary-foreground"
                              : booked.has(key)
                                ? "bg-muted"
                                : "";
                    return (
                        <span
                            key={key}
                            title={
                                booked.has(key)
                                    ? plural(booked.get(key), "shoot", "shoots")
                                    : undefined
                            }
                            className={`mx-0.5 grid h-9 place-items-center rounded-sm text-body font-medium tabular-nums ${tone}`}
                        >
                            {i + 1}
                        </span>
                    );
                })}
            </div>
        </Link>
    );
}

/** What is waiting on somebody here, the costliest first. */
export function NeedsTile({ awaiting, due, allAccess = true }) {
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
    const shown = rows.slice(0, rows.length > ROWS + 1 ? ROWS : ROWS + 1);
    const rest = rows.slice(shown.length).reduce((n, r) => n + r.count, 0);
    const line = `flex min-h-[3rem] items-center gap-4 border-t border-border text-body-lg ${CALM} hover:text-muted-foreground ${FOCUS}`;
    return (
        <section data-testid={IDS.needs} className="app-card flex min-w-0 flex-col">
            <Link to="/admin/queue" className={`rounded-sm ${FOCUS}`}>
                <TileHead title="Needs you today" />
            </Link>
            <div className="mt-auto pt-6">
                {rows.length === 0 && (
                    <p data-testid={IDS.needsEmpty} className="app-figure text-h2">
                        Nothing waiting.
                    </p>
                )}
                {shown.map((row) => (
                    <Link
                        key={row.key}
                        to={row.to}
                        data-testid={IDS.needsRow(row.key)}
                        className={line}
                    >
                        <span className="app-figure min-w-[1.5rem] text-[1.75rem] leading-none">
                            {row.count}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium">{row.label}</span>
                        <ArrowRight className="h-[1.125rem] w-[1.125rem] flex-none" aria-hidden />
                    </Link>
                ))}
                {rest > 0 && (
                    <Link to="/admin/queue" data-testid={IDS.needsMore} className={line}>
                        <span className="app-figure min-w-[1.5rem] text-[1.75rem] leading-none">
                            {rest}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium">Everything else</span>
                        <ArrowRight className="h-[1.125rem] w-[1.125rem] flex-none" aria-hidden />
                    </Link>
                )}
            </div>
        </section>
    );
}

/** When a payment has to go, in one short line. */
export function DueLine({ row, overAfter }) {
    if (row.frozen) return <span>On hold, in dispute</span>;
    if (row.over) {
        return (
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <span aria-hidden className="h-2 w-2 flex-none rounded-full bg-primary" />
                Unpaid over {overAfter} days
            </span>
        );
    }
    if (row.days_left == null) return <span>Waiting</span>;
    if (row.days_left < 0) {
        return <span>{plural(-row.days_left, "day late", "days late")}</span>;
    }
    if (row.days_left === 0) return <span>Due today</span>;
    return <span>{plural(row.days_left, "day left", "days left")}</span>;
}

export function DueTile({ payments }) {
    const rows = (payments?.due || []).slice(0, ROWS);
    return (
        <Link to="/admin/payments" data-testid={IDS.due} className={TILE}>
            <TileHead title="Payments due">
                <span data-testid={IDS.dueTotal} className="app-figure text-[1.75rem] leading-none">
                    ₹{formatRupees(payments?.totals?.due || 0)}
                </span>
            </TileHead>
            {rows.length === 0 ? (
                <p className="app-figure mt-auto pt-6 text-h2">Everyone is paid.</p>
            ) : (
                <ul className="mt-auto pt-4">
                    {rows.map((row) => (
                        <li
                            key={row.id}
                            data-testid={IDS.dueRow(row.id)}
                            className="flex min-h-[3.625rem] items-center justify-between gap-4 border-t border-border"
                        >
                            <span className="min-w-0">
                                <span className="block truncate text-body-lg font-medium leading-snug">
                                    {row.creator_name}
                                </span>
                                <span className="block text-meta text-muted-foreground">
                                    <DueLine
                                        row={row}
                                        overAfter={payments.totals.over_after_days}
                                    />
                                </span>
                            </span>
                            <span className="flex-none text-body-lg font-semibold tabular-nums">
                                ₹{formatRupees(row.amount)}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </Link>
    );
}

const whenWord = (iso) => {
    const days = daysFromToday(iso);
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days < 7) {
        return formatDate(iso, {
            weekday: "long",
            day: undefined,
            month: undefined,
            year: undefined,
        });
    }
    return formatDate(iso, { day: "numeric", month: "long", year: undefined });
};

/** The next shoot, on its own campaign's picture. */
export function NextShootTile({ shoot }) {
    if (!shoot) {
        return (
            <Link to="/admin/calendar" data-testid={IDS.nextShoot} className={TILE}>
                <TileHead title="Next shoot" />
                <p className="app-figure mt-auto pt-6 text-h2">Nothing booked yet.</p>
            </Link>
        );
    }
    const src = shoot.cover_image_url ? mediaUrl(shoot.cover_image_url) : null;
    return (
        <Link
            to={`/admin/campaigns/${shoot.campaign_id}`}
            data-testid={IDS.nextShoot}
            className={`app-card relative isolate flex min-h-[20.5rem] min-w-0 flex-col overflow-hidden text-brand-white ${FOCUS}`}
            style={src ? undefined : coverGradient(shoot.campaign_id)}
        >
            {src && (
                <img src={src} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />
            )}
            {/* The words sit on the picture, so the picture gets a floor
                dark enough for them whatever it is of. */}
            <span aria-hidden className="shoot-shade absolute inset-0 -z-10" />
            <TileHead title="Next shoot" />
            <span className="mt-auto pt-10">
                <span className="app-figure block text-[2.75rem] leading-tight">
                    {whenWord(shoot.starts_at)}
                </span>
                <span className="mt-1 block text-body-lg font-medium">
                    {shoot.campaign_title}, {formatTime(shoot.starts_at)}
                </span>
            </span>
        </Link>
    );
}

/** The two rows the tiles stand in, shared with their own skeleton. */
export const ROW_ONE = "grid gap-4 md:grid-cols-2 xl:grid-cols-[1fr_1.79fr_1.08fr]";
export const ROW_TWO = "mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3";
/** The chart takes the whole second line where there are only two columns. */
export const WIDE = "md:max-xl:order-last md:max-xl:col-span-2";

export function OverviewSkeleton() {
    return (
        <div data-testid={IDS.skeleton} aria-hidden="true">
            {[ROW_ONE, ROW_TWO].map((row) => (
                <div key={row} className={row}>
                    {[0, 1, 2].map((i) => (
                        <Skeleton
                            key={i}
                            className={`h-[20.5rem] rounded-xl ${i === (row === ROW_ONE ? 1 : 2) ? WIDE : ""}`}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}
