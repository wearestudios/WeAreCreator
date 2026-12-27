// Every booked shoot, a month at a time.
//
// The campaign lists already say who is booked on *this* brief; nothing said
// what next Tuesday looks like across all of them, which is the question
// somebody asks before agreeing to a date.
//
// **The agenda is the view, and the grid is the extra.** A month grid on a
// 390px screen gives each day a box about a centimetre square, which can hold
// a number and nothing else — so on a phone this is a list of days with the
// shoots under them, and the grid appears at md: where there is room for it.
// That is the opposite of the usual "hide the sidebar" responsive move: the
// small screen gets the more useful thing, not the leftovers.
//
// The component never asks what role is looking. One endpoint scopes itself —
// a brand sees its own campaigns, a WeAre manager the ones assigned to them,
// an admin everything — and all three get the same shape, carrying no contact
// detail for anybody.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { useLatest } from "@/lib/useLatest";
import { useAuth } from "@/context/AuthContext";
import AppPage from "@/components/app/AppPage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { ListEmptyState } from "@/components/data/DenseView";
import { CALENDAR as IDS } from "@/constants/testIds";
import { STATE_META } from "@/components/admin/shared";
import {
    IST,
    cellKey,
    dayKey,
    istCalendarDate,
    todayKey as istTodayKey,
} from "@/lib/time";

const ALL = "__all__";
const WEEKDAY_HEADS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// **Two keys, and they agree.** A booking arrives as a UTC instant and is
// bucketed on the IST date it falls on (`dayKey`); a grid cell is pure
// year/month/day arithmetic and is keyed from those parts (`cellKey`). Both
// come from `lib/time.js`, and the month itself starts from the IST date —
// otherwise a manager opening this at 01:00 IST from another zone is shown
// last month while the bookings are in this one.

const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);

/** The whole weeks a month grid draws, Monday-first. */
function gridDays(month) {
    const first = startOfMonth(month);
    const offset = (first.getDay() + 6) % 7; // JS Sunday-0 → Monday-0
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({ length: Math.ceil((offset + last) / 7) * 7 }, (_, i) =>
        new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
    );
}

const timeOf = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: IST });
};

/** The prefix each role's own application route sits under. */
const HOME = { admin: "/admin", weare_team: "/admin", campaign_manager: "/manager" };

/** One line per sitting: six creators at one table is one shoot. */
const sittingsOf = (rows) => {
    const seen = new Map();
    for (const e of rows) {
        const key = `${e.campaign_id}|${e.starts_at}`;
        if (!seen.has(key)) seen.set(key, { ...e, people: [] });
        seen.get(key).people.push(e.creator_name);
    }
    return [...seen.values()];
};

const longDay = (d) =>
    d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: IST });

function EntryRow({ entry, home }) {
    const meta = STATE_META[entry.state] || {};
    return (
        <li data-testid={IDS.entry(entry.id)}>
            <Link
                to={`${home}${entry.href}`}
                className="flex items-start gap-3 rounded-xl bg-card p-4 shadow-card transition-colors duration-150 hover:bg-muted"
            >
                <span className="w-20 flex-none text-body font-semibold tabular-nums">
                    {timeOf(entry.starts_at)}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-medium">{entry.creator_name}</span>
                    <span className="mt-1 block truncate text-meta text-muted-foreground">
                        {entry.campaign_title}
                        {entry.brand_name ? ` · ${entry.brand_name}` : ""}
                    </span>
                    {entry.area && (
                        <span className="mt-1.5 inline-flex items-center gap-1 text-meta text-muted-foreground">
                            <MapPin className="h-3 w-3" />
                            {entry.area}
                        </span>
                    )}
                </span>
                {meta.label && (
                    <span
                        className={
                            "flex-none rounded-chip border-0 px-2.5 py-1 text-label " +
                            (meta.tone || "bg-muted text-muted-foreground")
                        }
                    >
                        {meta.label}
                    </span>
                )}
            </Link>
        </li>
    );
}

export default function ShootCalendar({ embedded = false, filters = null }) {
    const { user } = useAuth();
    const [params] = useSearchParams();
    // The console's brand picker writes here; nothing else sets it.
    const brand = (embedded && params.get("brand")) || "";
    const home = HOME[user?.role] || "/brand";
    const [month, setMonth] = useState(() => startOfMonth(istCalendarDate()));
    const [campaign, setCampaign] = useState(ALL);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [earlier, setEarlier] = useState(false);

    const ask = useLatest();
    const load = useCallback(async () => {
        const current = ask();
        setData(null);
        setError("");
        try {
            const { data: res } = await api.get("/calendar", {
                params: {
                    start: startOfMonth(month).toISOString(),
                    end: endOfMonth(month).toISOString(),
                    ...(campaign !== ALL ? { campaign } : {}),
                    ...(brand ? { brand } : {}),
                },
            });
            if (current()) setData(res);
        } catch (e) {
            if (current()) setError(formatApiError(e));
        }
    }, [month, campaign, brand, ask]);

    useEffect(() => {
        load();
    }, [load]);

    // One pass, keyed on the local day — every view below reads this rather
    // than filtering the list again per cell.
    const byDay = useMemo(() => {
        const map = new Map();
        for (const e of data?.entries || []) {
            const key = dayKey(e.starts_at);
            if (!key) continue;
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(e);
        }
        return map;
    }, [data]);

    const agendaDays = useMemo(
        () => [...byDay.keys()].sort(),
        [byDay],
    );

    const todayKey = istTodayKey();
    const monthLabel = month.toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
            timeZone: IST,
    });

    if (!user) return null;

    // The list starts at today. What has already happened this month is one
    // press away rather than something to scroll past; a month that is all
    // behind us shows in full.
    const ahead = agendaDays.filter((k) => k >= todayKey);
    const gone = ahead.length ? agendaDays.length - ahead.length : 0;
    const shownDays = gone && !earlier ? ahead : agendaDays;
    const nextKey = agendaDays.find((k) => k >= todayKey);
    const round =
        "grid h-11 w-11 flex-none place-items-center rounded-control border border-line bg-card transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

    // The console's calendar has no list under it on a laptop, so its days
    // name every shoot they hold.
    const cap = embedded ? Infinity : 2;

    const body = (
        <>
                <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-4">
                    <h1 data-testid={IDS.monthLabel} className="app-title">
                        {monthLabel}
                    </h1>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        {filters}
                        {(data?.campaigns || []).length > 1 && (
                            <Select value={campaign} onValueChange={setCampaign}>
                                <SelectTrigger
                                    data-testid={IDS.campaignFilter}
                                    aria-label="Campaign"
                                    className="h-11 w-full gap-2 rounded-control border-line bg-card px-[1.125rem] text-body font-medium sm:w-auto sm:max-w-[15rem]"
                                >
                                    <SelectValue placeholder="All campaigns" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>All campaigns</SelectItem>
                                    {data.campaigns.map((c) => (
                                        <SelectItem key={c.id} value={c.id}>
                                            {c.title}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                        <button
                            type="button"
                            aria-label="Previous month"
                            data-testid={IDS.prev}
                            onClick={() =>
                                setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                            }
                            className={round}
                        >
                            <ChevronLeft className="h-5 w-5" />
                        </button>
                        <Button
                            type="button"
                            variant="outline"
                            data-testid={IDS.today}
                            onClick={() => setMonth(startOfMonth(istCalendarDate()))}
                            className="h-11 rounded-control border-line bg-card px-[1.125rem] text-body md:h-11"
                        >
                            Today
                        </Button>
                        <button
                            type="button"
                            aria-label="Next month"
                            data-testid={IDS.next}
                            onClick={() =>
                                setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                            }
                            className={round}
                        >
                            <ChevronRight className="h-5 w-5" />
                        </button>
                    </div>
                </header>

                {error && (
                    <p data-testid={IDS.error} className="mt-8 text-meta text-destructive">
                        {error}
                    </p>
                )}

                {!data && !error && (
                    <div data-testid={IDS.skeleton} aria-hidden="true">
                        <Skeleton className="hidden h-[46rem] rounded-xl md:block" />
                        <div className="space-y-3 md:hidden">
                            {[0, 1, 2, 3].map((i) => (
                                <Skeleton key={i} className="h-20 rounded-lg" />
                            ))}
                        </div>
                    </div>
                )}

                {data && (
                    <>
                        {/* The grid: from `md` up, because a month of
                            centimetre-square cells on a phone can hold a
                            number and nothing else. */}
                        <div data-testid={IDS.grid} className="hidden md:block">
                            <div className="grid grid-cols-7 gap-2.5">
                                {WEEKDAY_HEADS.map((d) => (
                                    <div key={d} className="px-1 text-meta text-muted-foreground">
                                        {d}
                                    </div>
                                ))}
                                {gridDays(month).map((d) => {
                                    const key = cellKey(d);
                                    const rows = sittingsOf(byDay.get(key) || []);
                                    const other = d.getMonth() !== month.getMonth();
                                    const today = key === todayKey;
                                    const tone = today
                                        ? "bg-foreground text-background"
                                        : key === nextKey
                                          ? "border border-foreground bg-card"
                                          : rows.length
                                            ? "border border-transparent bg-muted"
                                            : "border border-border bg-card";
                                    return (
                                        <div
                                            key={key}
                                            data-testid={IDS.day(key)}
                                            className={`flex min-h-[8.5rem] min-w-0 flex-col justify-between gap-3 rounded-lg p-3.5 ${tone}`}
                                        >
                                            <span
                                                className={
                                                    "app-figure text-h3 leading-none " +
                                                    (!today &&
                                                    !rows.length &&
                                                    (other || key < todayKey)
                                                        ? "text-muted-foreground"
                                                        : "")
                                                }
                                            >
                                                {d.getDate()}
                                            </span>
                                            {rows.length === 0 && today && (
                                                <span className="text-body font-medium">Today</span>
                                            )}
                                            {rows.length > 0 && (
                                                <ul className="space-y-1.5">
                                                    {rows.slice(0, cap).map((e) => (
                                                        <li key={e.id}>
                                                            <Link
                                                                to={
                                                                    e.people.length > 1 && home === "/admin"
                                                                        ? `/admin/campaigns/${e.campaign_id}`
                                                                        : `${home}${e.href}`
                                                                }
                                                                title={`${e.campaign_title}: ${e.people.join(", ")}`}
                                                                className="block min-w-0 rounded-sm leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                            >
                                                                <span className="block truncate text-body font-medium">
                                                                    {e.campaign_title}
                                                                </span>
                                                                <span className="block truncate text-meta">
                                                                    {timeOf(e.starts_at)}
                                                                </span>
                                                            </Link>
                                                        </li>
                                                    ))}
                                                    {rows.length > cap && (
                                                        <li
                                                            data-testid={IDS.dayCount(key)}
                                                            className="text-meta"
                                                        >
                                                            {rows.length - cap} more
                                                        </li>
                                                    )}
                                                </ul>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* The agenda: the whole view on a phone, and who is
                            coming under the grid on a laptop. */}
                        <div data-testid={IDS.agenda} className={`space-y-6 ${embedded ? "md:hidden" : "md:mt-8"}`}>
                            {gone > 0 && !earlier && (
                                <button
                                    type="button"
                                    data-testid={IDS.earlier}
                                    onClick={() => setEarlier(true)}
                                    className="h-11 rounded-control border border-line bg-card px-5 text-meta font-semibold transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    {gone === 1 ? "1 earlier day" : `${gone} earlier days`}
                                </button>
                            )}
                            {agendaDays.length === 0 ? (
                                <ListEmptyState
                                    testid={IDS.empty}
                                    Icon={CalendarDays}
                                    filtered={campaign !== ALL}
                                    onClearFilters={() => setCampaign(ALL)}
                                    filteredTitle="No bookings for that campaign this month."
                                    filteredBody="Choose another month, or clear the filter."
                                    clearLabel="All campaigns"
                                    emptyTitle="No bookings this month."
                                    emptyBody="Bookings appear here once creators choose a time."
                                />
                            ) : (
                                shownDays.map((key) => (
                                    <section key={key} data-testid={IDS.agendaDay(key)}>
                                        <p
                                            className={
                                                "text-body-lg font-semibold " +
                                                (key < todayKey ? "text-muted-foreground" : "")
                                            }
                                        >
                                            {key === todayKey ? "Today · " : ""}
                                            {longDay(new Date(`${key}T00:00:00`))}
                                        </p>
                                        <ul className="mt-3 space-y-2">
                                            {byDay.get(key).map((e) => (
                                                <EntryRow key={e.id} entry={e} home={home} />
                                            ))}
                                        </ul>
                                    </section>
                                ))
                            )}
                        </div>
                    </>
                )}
        </>
    );

    // Inside the console the shell already carries the header and the gutter.
    if (embedded) return <section data-testid={IDS.page}>{body}</section>;

    return (
        <AppPage testid={IDS.page}>{body}</AppPage>
    );
}
