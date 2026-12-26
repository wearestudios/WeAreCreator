// Picking a time.
//
// Two shapes behind one screen, because they are one decision to the creator:
// on a launch or a group event the manager has set the times and the creator
// chooses between them; on a personal table they name an hour inside a window.
// Both come out as the same list, a time and the slot it belongs to, so the
// screen is a row of days, the times on that day, and one button.
//
// **The button says the day and the time it is about to book.** A booked slot
// is a real seat at a real venue, and that sentence is what stands between a
// mis-tap and somebody's evening: picking a time writes nothing.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import ShootWindowNote from "@/components/campaign/ShootWindowNote";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { PRIMARY_BUTTON } from "./CreatorPage";
import { Skeleton } from "@/components/ui/skeleton";
import { CREATOR_SLOT_PICKER as IDS } from "@/constants/testIds";
import { api, formatApiError } from "@/lib/api";
import { notifySuccess } from "@/lib/feedback";
import { dayIndex, minutesOfDay, shootTimeRefusal } from "@/lib/shootWindows";
import { dayKey, formatDate, formatTime } from "@/lib/time";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// A window longer than a season is a data problem, not a picker problem: stop
// rather than draw a thousand days.
const MAX_HOURS = 120 * 24;

/**
 * The hours inside one window, on the hour in IST.
 *
 * Anything inside the next hour is dropped: a creator cannot be at a venue in
 * ten minutes, and offering it only produces a booking somebody has to undo.
 */
function hoursWithin(slot) {
    const end = new Date(slot.ends_at || slot.starts_at).getTime();
    let at = Math.max(new Date(slot.starts_at).getTime(), Date.now() + HOUR_MS);
    if (Number.isNaN(at) || Number.isNaN(end)) return [];
    at = Math.ceil(at / MINUTE_MS) * MINUTE_MS;
    const past = minutesOfDay(new Date(at)) % 60;
    if (past) at += (60 - past) * MINUTE_MS;

    const out = [];
    for (let i = 0; at <= end && i < MAX_HOURS; i += 1, at += HOUR_MS) out.push(new Date(at));
    return out;
}

/** Every time this creator can take, soonest first: `{ at, slot }`. */
export function timesFrom(data) {
    if (!data) return [];
    const open = (data.slots || []).filter((s) => !s.is_full);
    if (!data.picks_own_time) return open.map((slot) => ({ at: new Date(slot.starts_at), slot }));

    // The brand's days and hours, cut out of the picker rather than left in to
    // be refused. The server checks again on book.
    const shut = new Set((data.restricted_days || []).map(Number));
    const byInstant = new Map();
    open.forEach((slot) =>
        hoursWithin(slot).forEach((at) => {
            if (shut.has(dayIndex(at)) || shootTimeRefusal(data, at)) return;
            if (!byInstant.has(at.getTime())) byInstant.set(at.getTime(), { at, slot });
        }),
    );
    return [...byInstant.values()].sort((a, b) => a.at - b.at);
}

/** Take one. Refusals come back as the error the route raised. */
export function bookTime(collabId, data, picked) {
    const body = { slot_id: picked.slot.id };
    if (data.picks_own_time) body.preferred_time = picked.at.toISOString();
    return api.post(`/creator/collaborations/${collabId}/book-slot`, body);
}

/** One part of a date on its own: "Wed", "30", "Dec". */
const part = (at, which) =>
    formatDate(at, { day: undefined, month: undefined, year: undefined, ...which });

function placesLeft(n) {
    return n === 1 ? "1 place left" : `${n} places left`;
}

/** How many moves are left, from the counts on the row. */
function movesLeft(collab) {
    const left = Math.max(0, (collab?.reschedule_limit ?? 0) - (collab?.reschedule_count ?? 0));
    if (left === 0) return "After this, only the campaign manager can reschedule it";
    return left === 1 ? "You can reschedule once more" : `You can reschedule ${left} more times`;
}

function DayTile({ at, on, onPick }) {
    return (
        <button
            type="button"
            data-testid={IDS.day(dayKey(at))}
            aria-pressed={on}
            onClick={onPick}
            className={
                "flex h-[5.25rem] w-[4.75rem] flex-none snap-start flex-col items-center justify-center rounded-xl " +
                "transition-colors duration-150 " +
                (on ? "bg-foreground text-background" : "border border-border bg-card hover:bg-muted")
            }
        >
            <span className="text-meta">{part(at, { weekday: "short" })}</span>
            <span className="app-figure text-h3">{part(at, { day: "numeric" })}</span>
            <span className="text-label">{part(at, { month: "short" })}</span>
        </button>
    );
}

function TimeRow({ at, slot, on, ownTime, onPick }) {
    return (
        <li>
            <button
                type="button"
                data-testid={ownTime ? IDS.time(at.getTime()) : IDS.option(slot.id)}
                aria-pressed={on}
                onClick={onPick}
                className={
                    "flex min-h-[3.75rem] w-full items-center justify-between gap-4 rounded-control px-5 py-3 text-left " +
                    "transition-colors duration-150 " +
                    (on ? "bg-foreground text-background" : "border border-border bg-card hover:bg-muted")
                }
            >
                <span className="text-body-lg font-semibold">
                    {formatTime(at)}
                    {!ownTime && slot.ends_at && ` to ${formatTime(slot.ends_at)}`}
                </span>
                {!ownTime && (
                    <span data-testid={IDS.spots(slot.id)} className="flex-none text-meta">
                        {placesLeft(slot.spots_left)}
                    </span>
                )}
            </button>
        </li>
    );
}

export default function SlotPicker({ open, onOpenChange, collab, onBooked }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [day, setDay] = useState(null);
    const [picked, setPicked] = useState(null);

    const campaignId = collab?.campaign_id;

    const load = useCallback(async () => {
        setData(null);
        try {
            const res = await api.get(`/creator/campaigns/${campaignId}/slots`);
            setData(res.data);
        } catch (e) {
            setError(formatApiError(e));
        }
    }, [campaignId]);

    useEffect(() => {
        if (!open || !campaignId) return;
        setDay(null);
        setPicked(null);
        setError("");
        load();
    }, [open, campaignId, load]);

    const ownTime = Boolean(data?.picks_own_time);
    const times = useMemo(() => timesFrom(data), [data]);
    const days = useMemo(() => {
        const seen = new Map();
        times.forEach(({ at }) => !seen.has(dayKey(at)) && seen.set(dayKey(at), at));
        return [...seen.entries()];
    }, [times]);

    // The first day stands open, so there is a time to press on arrival.
    const shownDay = day || days[0]?.[0];
    const shown = times.filter(({ at }) => dayKey(at) === shownDay);

    const book = async () => {
        if (!picked) return;
        setBusy(true);
        setError("");
        try {
            await bookTime(collab.id, data, picked);
            notifySuccess("Time submitted. You can see it on your home page.");
            onOpenChange(false);
            onBooked?.();
        } catch (e) {
            // A lost race lands here. Reading the list again is the only useful
            // next move, so do it for them rather than leave a dead screen.
            setError(formatApiError(e));
            setPicked(null);
            load();
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent data-testid={IDS.dialog} className="max-w-lg">
                <DialogHeader className="text-left">
                    <DialogTitle className="text-h2">Book a time</DialogTitle>
                    <DialogDescription className="text-body text-muted-foreground">
                        {collab?.campaign_title || data?.campaign_title}
                    </DialogDescription>
                </DialogHeader>

                {error && (
                    <p
                        data-testid={IDS.error}
                        role="alert"
                        className="flex items-start gap-2 text-body text-destructive"
                    >
                        <AlertCircle aria-hidden="true" className="mt-1 h-4 w-4 flex-none" />
                        {error}
                    </p>
                )}

                {!data && !error && (
                    <div data-testid={IDS.skeleton} aria-hidden="true" className="space-y-3">
                        <Skeleton className="h-[5.25rem] w-full rounded-xl" />
                        <Skeleton className="h-[3.75rem] w-full rounded-xl" />
                        <Skeleton className="h-[3.75rem] w-full rounded-xl" />
                    </div>
                )}

                {data && (
                    <div className="min-w-0 space-y-4">
                        {/* **Why the last time came back**, above the times to
                            choose from. Without it the creator picks the same
                            impossible time again. */}
                        {collab?.slot_declined_reason && (
                            <p
                                data-testid={IDS.declined}
                                className="flex items-start gap-2 rounded-xl bg-state-pending-wash p-4 text-body leading-relaxed text-state-pending"
                            >
                                <AlertCircle
                                    aria-hidden="true"
                                    className="mt-1 h-4 w-4 flex-none"
                                />
                                <span>
                                    Your last time was declined: {collab.slot_declined_reason}
                                </span>
                            </p>
                        )}

                        {times.length === 0 ? (
                            <p
                                data-testid={IDS.empty}
                                className="rounded-xl bg-card p-5 text-body leading-relaxed text-muted-foreground shadow-card"
                            >
                                No times are available right now. The campaign manager will add more, so please check again soon.
                            </p>
                        ) : (
                            <>
                                <div
                                    data-testid={IDS.days}
                                    role="group"
                                    aria-label="Day"
                                    className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-3 pt-1 sm:-mx-6 sm:scroll-px-6 sm:px-6"
                                >
                                    {days.map(([key, at]) => (
                                        <DayTile
                                            key={key}
                                            at={at}
                                            on={key === shownDay}
                                            onPick={() => {
                                                setDay(key);
                                                setPicked(null);
                                            }}
                                        />
                                    ))}
                                </div>
                                <ul
                                    data-testid={IDS.list}
                                    aria-label="Time"
                                    className={
                                        ownTime ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "space-y-2"
                                    }
                                >
                                    {shown.map((t) => (
                                        <TimeRow
                                            key={`${t.slot.id}-${t.at.getTime()}`}
                                            at={t.at}
                                            slot={t.slot}
                                            ownTime={ownTime}
                                            on={
                                                picked?.slot.id === t.slot.id &&
                                                picked.at.getTime() === t.at.getTime()
                                            }
                                            onPick={() => setPicked(t)}
                                        />
                                    ))}
                                </ul>
                            </>
                        )}

                        {/* Only where the creator names the hour: on a set list
                            of times the rule is already in the list. */}
                        {ownTime && <ShootWindowNote campaign={data} />}

                        <div className="rounded-xl bg-card p-5 shadow-card">
                            <p className="text-body font-semibold">{movesLeft(collab)}</p>
                            <p className="mt-1 text-meta text-muted-foreground">
                                Up to {data.cancel_cutoff_hours ?? 24} hours before the shoot
                            </p>
                        </div>

                        {times.length > 0 && (
                            <div className="sticky bottom-0">
                                <Button
                                    type="button"
                                    data-testid={IDS.confirm}
                                    disabled={!picked || busy}
                                    onClick={book}
                                    className={`${PRIMARY_BUTTON} disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100`}
                                >
                                    {busy && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                                    {busy
                                        ? "Booking…"
                                        : picked
                                          ? `Book ${part(picked.at, { weekday: "short" })}, ${formatTime(picked.at)}`
                                          : "Choose a time"}
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
