// The first few times a shoot can happen, on the home card itself.
//
// Booking a time is the step most jobs wait on, and it used to take a second
// screen to see that Saturday morning was free. The full list is one tap
// further, for anybody these don't suit. Picking a time writes nothing: the
// button says the day and the hour it is about to book.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { PRIMARY_BUTTON } from "@/components/creator/CreatorPage";
import { bookTime, timesFrom } from "@/components/creator/SlotPicker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CREATOR_HOME as IDS } from "@/constants/testIds";
import { api, formatApiError } from "@/lib/api";
import { notifySuccess } from "@/lib/feedback";
import { formatDate, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

const SHOWN = 3;

const dayOf = (at) =>
    formatDate(at, { weekday: "short", day: "numeric", month: undefined, year: undefined });

/**
 * A spread rather than three hours in a row: on an open window the first three
 * times are 9, 10 and 11 on one morning, which is one choice wearing three
 * buttons.
 */
export function firstTimes(times, count = SHOWN) {
    if (times.length <= count) return times;
    const days = new Set();
    const picks = times.filter(({ at }) => {
        const day = dayOf(at);
        if (days.has(day) || days.size === count) return false;
        days.add(day);
        return true;
    });
    const rest = times.filter((t) => !picks.includes(t));
    return [...picks, ...rest.slice(0, count - picks.length)].sort((a, b) => a.at - b.at);
}

export default function QuickTimes({ job, campaignId, moreTo, onBooked, fallback }) {
    const [data, setData] = useState(null);
    const [failed, setFailed] = useState(false);
    const [picked, setPicked] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const res = await api.get(`/creator/campaigns/${campaignId}/slots`);
            setData(res.data);
            setFailed(false);
        } catch {
            // The ordinary button still leads to the full picker, which says
            // what went wrong.
            setFailed(true);
        }
    }, [campaignId]);

    useEffect(() => {
        load();
    }, [load]);

    const times = useMemo(() => firstTimes(timesFrom(data)), [data]);

    if (failed || (data && times.length === 0)) return fallback;

    if (!data) {
        return (
            <div aria-hidden="true" className="space-y-3">
                <div className="flex gap-2">
                    {Array.from({ length: SHOWN }, (_, i) => (
                        <Skeleton key={i} className="h-[3.25rem] flex-1 rounded-control" />
                    ))}
                </div>
                <Skeleton className="h-[3.25rem] rounded-control" />
                <div className="h-11" />
            </div>
        );
    }

    const book = async () => {
        setBusy(true);
        setError("");
        try {
            await bookTime(job, data, picked);
            notifySuccess("Time submitted.");
            onBooked?.();
        } catch (e) {
            // Somebody else took it: read the times again rather than leave a
            // button that can only fail.
            setError(formatApiError(e));
            setPicked(null);
            load();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3">
            <div role="group" aria-label="Time" className="flex gap-2">
                {times.map((t) => {
                    const on = picked?.slot.id === t.slot.id && +picked.at === +t.at;
                    return (
                        <button
                            key={`${t.slot.id}-${+t.at}`}
                            type="button"
                            aria-pressed={on}
                            data-testid={IDS.quickTime(+t.at)}
                            onClick={() => setPicked(t)}
                            className={cn(
                                "min-h-[3.25rem] min-w-0 flex-1 rounded-control border px-2 text-meta font-medium leading-tight transition-colors duration-150",
                                on
                                    ? "border-foreground bg-foreground text-background [.on-photo_&]:border-card [.on-photo_&]:bg-card [.on-photo_&]:text-foreground"
                                    : "border-line hover:bg-muted [.on-photo_&]:border-brand-white/70 [.on-photo_&]:bg-scrim/50 [.on-photo_&]:hover:bg-scrim",
                            )}
                        >
                            <span className="block">{dayOf(t.at)}</span>
                            <span className="block">{formatTime(t.at)}</span>
                        </button>
                    );
                })}
            </div>
            {error && (
                <p role="alert" className="text-meta font-medium">
                    {error}
                </p>
            )}
            <Button
                type="button"
                data-testid={IDS.focusAction}
                disabled={!picked || busy}
                onClick={book}
                className={`${PRIMARY_BUTTON} disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100`}
            >
                {busy && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                {picked ? `Book ${dayOf(picked.at)}, ${formatTime(picked.at)}` : "Choose a time"}
            </Button>
            <Link
                to={moreTo}
                data-testid={IDS.moreTimes}
                className="inline-flex min-h-[2.75rem] items-center text-meta font-medium underline underline-offset-4"
            >
                See all times
            </Link>
        </div>
    );
}
