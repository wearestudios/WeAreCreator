// Day-of mode: the checklist you work through while people are arriving.
//
// One column, one row per creator with its own button; the red one is the
// code they can scan instead. This is used
// one-handed at a door, so everything is thumb-sized and nothing is behind a
// hover. Ringing somebody, moving them or reporting them missing is one tap on
// their name; the two that cost something then open a sheet from the bottom.
import React, { useEffect, useMemo, useState } from "react";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    CalendarClock,
    Check,
    ChevronDown,
    Phone,
    UploadCloud,
} from "lucide-react";
import { api } from "@/lib/api";
import Face from "@/components/app/Face";
import { cn } from "@/lib/utils";
import { FOCUS, PRIMARY_BUTTON } from "@/components/app/AppPage";
import { enqueue, shouldRetry } from "@/lib/offlineQueue";
import { dayKey, todayKey } from "@/lib/time";
import QueueBanner from "@/components/manager/QueueBanner";
import Arrivals from "@/components/manager/Arrivals";
import CheckInQr from "@/components/manager/CheckInQr";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
    MANAGER_DAY_OF as IDS,
    MANAGER_NO_SHOW as NO_SHOW_IDS,
    MANAGER_RESCHEDULE as RESCHEDULE_IDS,
} from "@/constants/testIds";
import {
    BigButton,
    EmptyState,
    RowListSkeleton,
    TOUCH,
    formatDay,
    formatTime,
} from "./shared";

const EXTRA = cn(
    "inline-flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-muted px-4 text-meta font-semibold transition-colors duration-150 hover:bg-border disabled:opacity-60",
    FOCUS,
);

export default function DayOfMode({ roster, slots, loading, onChanged }) {
    // The codes on offer: today's sittings, or every sitting where none is
    // today. A code only works around its own sitting, so another day's would
    // be a scan that is refused.
    const sittings = useMemo(() => {
        const found = new Map();
        for (const r of roster || []) {
            if (!r.slot_id) continue;
            const had = found.get(r.slot_id);
            if (had) had.people += 1;
            else found.set(r.slot_id, { id: r.slot_id, at: r.slot_time, people: 1 });
        }
        const all = [...found.values()].sort((a, b) =>
            String(a.at || "~").localeCompare(String(b.at || "~")),
        );
        const today = all.filter((s) => s.at && dayKey(s.at) === todayKey());
        return today.length > 0 ? today : all;
    }, [roster]);
    const [pickedSitting, setPickedSitting] = useState(null);
    // The busiest one until somebody says otherwise: that is the queue
    // actually forming at the door.
    const qrSlotId = sittings.some((s) => s.id === pickedSitting)
        ? pickedSitting
        : [...sittings].sort((a, b) => b.people - a.people)[0]?.id || null;

    const [everyone, setEveryone] = useState(false);
    const [codeOpen, setCodeOpen] = useState(false);
    const [openId, setOpenId] = useState(null);
    const [busyId, setBusyId] = useState(null);
    const [noShowFor, setNoShowFor] = useState(null);
    const [rescheduleFor, setRescheduleFor] = useState(null);
    // Rows the screen is showing as done before the server has confirmed it.
    const [optimistic, setOptimistic] = useState({});
    // Rows whose check-in is on the offline queue. Kept apart from `optimistic`
    // because these get a visible "waiting to sync" marker: the manager should
    // be able to tell the difference between done and going-to-be-done without
    // reading the banner at the top of a long list.
    const [queued, setQueued] = useState({});

    // The roster as the screen shows it: the server's answer, with any
    // not-yet-confirmed check-ins applied on top. Everything below — the
    // filters, the count, the progress figure — reads from this, so an
    // optimistic tap moves all of them together rather than just the row.
    const shown = useMemo(
        () =>
            (roster || []).map((r) => {
                const pending = queued[r.collaboration_id];
                const override = optimistic[r.collaboration_id];
                if (!pending && !override) return r;
                return {
                    ...r,
                    attendance: override || "attended",
                    _queued: Boolean(pending),
                };
            }),
        [roster, optimistic, queued],
    );

    // Once the server's own roster says attended, the local marker has done its
    // job. Without this a synced row would keep saying "waiting" until the page
    // was reloaded.
    useEffect(() => {
        if (!roster) return;
        setQueued((s) => {
            const next = { ...s };
            let changed = false;
            for (const r of roster) {
                if (next[r.collaboration_id] && r.attendance !== "expected") {
                    delete next[r.collaboration_id];
                    changed = true;
                }
            }
            return changed ? next : s;
        });
    }, [roster]);

    // In the order people are due, and it stays put: a row that jumped away
    // when it was checked in would move the next name under the same thumb.
    const rows = useMemo(
        () =>
            [...shown].sort((a, b) =>
                String(a.slot_time || "~").localeCompare(String(b.slot_time || "~")),
            ),
        [shown],
    );

    // A campaign can run for a month and this is one door on one day, so the
    // list is today's people. Nobody due today shows everybody instead: a
    // manager who opened this early is not looking at an empty room.
    const todays = rows.filter((r) => r.slot_time && dayKey(r.slot_time) === todayKey());
    const list = todays.length > 0 ? todays : rows;
    const others = rows.length - list.length;
    const visible = everyone ? rows : list;
    const here = list.filter((r) => r.attendance === "attended").length;
    const missing = list.filter((r) => r.attendance === "no_show").length;
    const total = list.length;
    const finished = total > 0 && here + missing === total;

    // No-show and reschedule, **queued on a network failure exactly like a
    // check-in**.
    //
    // They used to raise a Retry toast instead. That was the wrong half of a
    // rule the check-in already got right: it is the same manager, in the same
    // basement, on the same phone, in the same minute — and asking somebody
    // mid-queue to notice a toast and tap it is asking them to do the
    // network's job. A reschedule that silently failed is worse than a lost
    // check-in, because the creator has been told a new time nobody recorded.
    //
    // A 4xx still drops through and says why: a refusal is the server telling
    // us the truth about state, and replaying it can never succeed.
    const run = async (row, { url, body = null }, message) => {
        const id = row.collaboration_id;
        setBusyId(id);
        try {
            await api.post(url, body);
            notifySuccess(message);
            setNoShowFor(null);
            setRescheduleFor(null);
            setOpenId(null);
            await onChanged?.();
        } catch (e) {
            if (shouldRetry(e)) {
                // Keyed on the action, so a second tap replaces rather than
                // stacks — the same rule the check-in queue holds.
                enqueue({ key: `${url}`, url, body, label: `${message} for ${row.name || "a creator"}` });
                notifySuccess(`${message}. Saved, and sent when you are back online`);
                setNoShowFor(null);
                setRescheduleFor(null);
                setOpenId(null);
            } else {
                notifyError(e);
            }
        } finally {
            setBusyId(null);
        }
    };

    // Check-in is optimistic: the row flips the moment you tap it, because you
    // are looking at the person you just checked in, not at the phone.
    //
    // **A network failure does not roll it back — it queues it.** Reverting was
    // the old behaviour and it is wrong here: the manager has somebody in front
    // of them, the check-in did happen in the room, and asking them to notice a
    // toast and tap Retry while a queue forms is asking them to do the network's
    // job. So the request goes on disk and replays itself, the row stays
    // checked in, and the banner says how many are waiting.
    //
    // A refusal is different. A 409 ("already checked in", "this just moved")
    // is the server telling us the truth about state, so that one does revert
    // and say why — queueing it would replay a request that can never succeed.
    const checkIn = async (row) => {
        const id = row.collaboration_id;
        const drop = () =>
            setOptimistic((m) => {
                const next = { ...m };
                delete next[id];
                return next;
            });

        setOptimistic((m) => ({ ...m, [id]: "attended" }));
        setBusyId(id);
        try {
            await api.post(`/manager/collaborations/${id}/check-in`);
            notifySuccess(`${row.name || "Creator"} checked in`);
            setOpenId(null);
            await onChanged?.();
            // Only drop the local override once the refreshed roster carries
            // the new state, or the row would flicker back for a frame.
            drop();
        } catch (e) {
            if (shouldRetry(e)) {
                enqueue({
                    key: `check-in:${id}`,
                    url: `/manager/collaborations/${id}/check-in`,
                    label: `Check-in for ${row.name || "a creator"}`,
                });
                // The override stays until a refreshed roster shows `attended`,
                // so the row reads as done for as long as the queue holds it.
                setQueued((s) => ({ ...s, [id]: true }));
                notifySuccess(`${row.name || "Creator"} checked in. Saved, and sent when you are back online`);
                setOpenId(null);
            } else {
                drop();
                notifyError(e);
            }
        } finally {
            setBusyId(null);
        }
    };

    if (loading) {
        return <RowListSkeleton rows={5} testid={IDS.skeleton} />;
    }

    return (
        <section data-testid={IDS.section} className="space-y-4 pb-24 md:pb-0">
            {/* Above the progress figure, because a queued check-in is counted
                in that figure and the manager should know why. */}
            <QueueBanner />

            {/* Progress first: the only number that matters mid-shift. */}
            <div
                data-testid={IDS.progress}
            >
                <Arrivals here={here} total={total} />
                <p className="mt-2 text-body">
                    <span className="app-figure">
                        {here} of {total}
                    </span>{" "}
                    {finished ? "checked in, everyone has arrived" : "checked in"}
                    {missing > 0 && `, ${missing} no-show`}
                </p>
            </div>

            {total === 0 ? (
                <EmptyState testid={IDS.empty} Icon={CalendarClock}>
                    No bookings on this campaign yet.
                </EmptyState>
            ) : (
                <ul className="divide-y divide-divider rounded-xl border border-border bg-card px-4">
                    {visible.map((row) => {
                        const id = row.collaboration_id;
                        const open = openId === id;
                        const busy = busyId === id;
                        const settled = row.attendance !== "expected";
                        // Only somebody holding a time can be checked in, moved
                        // or reported; the server refuses the rest.
                        const due = !settled && row.state === "slot_booked";
                        const canOpen = Boolean(row.phone) || due;
                        return (
                            <li key={id} data-testid={IDS.row(id)} className="py-3">
                                <div className="flex items-center gap-3">
                                    {/* The person is the way to everything that
                                        is not checking them in, so the fast
                                        path stays a single thumb press. */}
                                    <button
                                        type="button"
                                        disabled={!canOpen}
                                        aria-expanded={open}
                                        onClick={() => setOpenId(open ? null : id)}
                                        data-testid={IDS.more(id)}
                                        className={cn(
                                            "flex min-h-[3.5rem] min-w-0 flex-1 items-center gap-3 rounded-lg text-left",
                                            FOCUS,
                                        )}
                                    >
                                        <Face name={row.name} url={row.profile_image_url} />
                                        <span className="min-w-0">
                                            <span className="block truncate text-body-lg font-semibold">
                                                {row.name}
                                            </span>
                                            <span className="flex items-center gap-1 text-meta tabular-nums text-muted-foreground">
                                                {row.slot_time ? formatTime(row.slot_time) : "No time booked"}
                                                {canOpen && (
                                                    <ChevronDown
                                                        aria-hidden="true"
                                                        className={cn(
                                                            "h-4 w-4 transition-transform duration-200",
                                                            open && "rotate-180",
                                                        )}
                                                    />
                                                )}
                                            </span>
                                        </span>
                                    </button>

                                    {settled ? (
                                        <span
                                            data-testid={IDS.done(id)}
                                            className={cn(
                                                "inline-flex flex-none items-center gap-1.5 rounded-chip px-2.5 py-1 text-meta font-semibold",
                                                row.attendance === "no_show"
                                                    ? "bg-state-rejected-wash text-state-rejected"
                                                    : "bg-state-approved-wash text-state-approved",
                                            )}
                                        >
                                            {row._queued ? (
                                                <span
                                                    data-testid={IDS.queued(id)}
                                                    className="inline-flex items-center gap-1.5"
                                                >
                                                    <UploadCloud className="h-4 w-4" aria-hidden="true" />
                                                    Saved
                                                </span>
                                            ) : row.attendance === "no_show" ? (
                                                "No-show"
                                            ) : (
                                                <>
                                                    <Check className="h-4 w-4" aria-hidden="true" />
                                                    Checked in
                                                </>
                                            )}
                                        </span>
                                    ) : !due ? null : (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => checkIn(row)}
                                            aria-label={`Check in ${row.name}`}
                                            data-testid={IDS.checkIn(id)}
                                            className={cn(
                                                "h-12 flex-none rounded-control border border-line bg-card px-5 text-body font-semibold transition-colors duration-150 hover:bg-muted disabled:opacity-60",
                                                FOCUS,
                                            )}
                                        >
                                            Check in
                                        </button>
                                    )}
                                </div>

                                {open && (
                                    <div className="mt-3 flex flex-wrap gap-2 pb-1">
                                        {row.phone && (
                                            <a
                                                href={`tel:${row.phone.replace(/\s+/g, "")}`}
                                                aria-label={`Call ${row.name}`}
                                                data-testid={IDS.call(id)}
                                                className={EXTRA}
                                            >
                                                <Phone className="h-4 w-4" aria-hidden="true" />
                                                Call
                                            </a>
                                        )}
                                        {due && (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => setRescheduleFor(row)}
                                                    data-testid={IDS.reschedule(id)}
                                                    className={EXTRA}
                                                >
                                                    Reschedule
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => setNoShowFor(row)}
                                                    data-testid={IDS.noShow(id)}
                                                    className={EXTRA}
                                                >
                                                    No-show
                                                </button>
                                            </>
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {others > 0 && (
                <button
                    type="button"
                    data-testid={IDS.others}
                    aria-expanded={everyone}
                    onClick={() => setEveryone((v) => !v)}
                    className={cn(
                        "h-12 w-full rounded-control text-body font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted",
                        FOCUS,
                    )}
                >
                    {everyone ? "Showing today's creators only" : `${others} more on other days`}
                </button>
            )}

            {/* One code for the slot rather than one per person, so a single
                screen serves the whole queue. It opens on its own because it
                is held up to somebody, not read beside the list. */}
            {qrSlotId && (
                <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-background via-background to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6 md:static md:bg-none md:p-0">
                    <button
                        type="button"
                        onClick={() => setCodeOpen(true)}
                        data-testid={IDS.showCode}
                        className={cn(PRIMARY_BUTTON, FOCUS)}
                    >
                        Show check-in code
                    </button>
                </div>
            )}
            <Sheet open={codeOpen} onOpenChange={setCodeOpen}>
                <SheetContent
                    side="bottom"
                    data-testid={IDS.codeSheet}
                    className="max-h-[92vh] overflow-y-auto rounded-t-xl border-0 bg-card"
                >
                    <SheetTitle className="text-center text-h3 font-bold">
                        Scan to check in
                    </SheetTitle>
                    <SheetDescription className="sr-only">
                        Creators scan this with their own phone.
                    </SheetDescription>
                    {sittings.length > 1 && (
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                            {sittings.map((s) => (
                                <button
                                    key={s.id}
                                    type="button"
                                    aria-pressed={s.id === qrSlotId}
                                    data-testid={IDS.codeFor(s.id)}
                                    onClick={() => setPickedSitting(s.id)}
                                    className={cn(
                                        "h-11 rounded-control border px-5 text-body font-medium transition-colors duration-150",
                                        s.id === qrSlotId
                                            ? "border-foreground bg-foreground text-background"
                                            : "border-border bg-card hover:bg-muted",
                                        FOCUS,
                                    )}
                                >
                                    {formatTime(s.at)}
                                </button>
                            ))}
                        </div>
                    )}
                    {codeOpen && <CheckInQr key={qrSlotId} slotId={qrSlotId} />}
                </SheetContent>
            </Sheet>

            <NoShowSheet
                row={noShowFor}
                busy={busyId === noShowFor?.collaboration_id}
                onClose={() => setNoShowFor(null)}
                onSubmit={(note) =>
                    run(
                        noShowFor,
                        {
                            url: `/manager/collaborations/${noShowFor.collaboration_id}/no-show`,
                            body: { note },
                        },
                        "Reported",
                    )
                }
            />

            <RescheduleSheet
                row={rescheduleFor}
                slots={slots}
                busy={busyId === rescheduleFor?.collaboration_id}
                onClose={() => setRescheduleFor(null)}
                onSubmit={(body) =>
                    run(
                        rescheduleFor,
                        {
                            url: `/manager/collaborations/${rescheduleFor.collaboration_id}/reschedule`,
                            body,
                        },
                        "Rescheduled",
                    )
                }
            />
        </section>
    );
}

/**
 * A no-show needs a note, and the sheet says plainly what it does — the manager
 * is reporting, not cancelling. Somebody else decides what the creator is owed.
 */
function NoShowSheet({ row, busy, onClose, onSubmit }) {
    const [note, setNote] = useState("");
    const [err, setErr] = useState("");

    React.useEffect(() => {
        if (row) {
            setNote("");
            setErr("");
        }
    }, [row]);

    const submit = () => {
        if (note.trim().length < 3) {
            setErr("Describe what happened. The WeAre team reads this before deciding.");
            return;
        }
        onSubmit(note.trim());
    };

    return (
        <Sheet open={Boolean(row)} onOpenChange={(v) => !v && onClose()}>
            <SheetContent
                side="bottom"
                data-testid={NO_SHOW_IDS.sheet}
                className="rounded-t-xl border-t border-border bg-card"
            >
                <SheetTitle className="text-h3 font-bold leading-tight">
                    {row?.name} as a no-show?
                </SheetTitle>
                <SheetDescription className="mt-2 text-body leading-relaxed text-muted-foreground">
                    This tells the WeAre team. It does not cancel the booking. They decide what happens to the booking and the fee.
                </SheetDescription>

                <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    maxLength={500}
                    data-testid={NO_SHOW_IDS.note}
                    placeholder="For example: waited an hour and no answer by phone"
                    className="mt-5 rounded-lg border-border text-body focus-visible:ring-ring"
                />
                {err && (
                    <p data-testid={NO_SHOW_IDS.error} className="mt-3 text-meta text-destructive">
                        {err}
                    </p>
                )}

                <div className="mt-6 flex flex-col gap-3">
                    <BigButton
                        type="button"
                        busy={busy}
                        onClick={submit}
                        data-testid={NO_SHOW_IDS.submit}
                        className="bg-primary text-primary-foreground hover:bg-primary-hover"
                    >
                        Report no-show
                    </BigButton>
                    <BigButton
                        type="button"
                        variant="outline"
                        onClick={onClose}
                        data-testid={NO_SHOW_IDS.cancel}
                        className="border-0 bg-muted hover:bg-border"
                    >
                        Back
                    </BigButton>
                </div>
            </SheetContent>
        </Sheet>
    );
}

/** Moving somebody: pick the new slot, with what's left on each one shown. */
function RescheduleSheet({ row, slots, busy, onClose, onSubmit }) {
    const [picked, setPicked] = useState(null);
    const [reason, setReason] = useState("");

    React.useEffect(() => {
        if (row) {
            setPicked(null);
            setReason("");
        }
    }, [row]);

    const options = (slots || []).filter(
        (s) => s.id !== row?.slot_id && s.spots_left > 0,
    );

    return (
        <Sheet open={Boolean(row)} onOpenChange={(v) => !v && onClose()}>
            <SheetContent
                side="bottom"
                data-testid={RESCHEDULE_IDS.sheet}
                className="max-h-[85vh] overflow-y-auto rounded-t-xl border-t border-border bg-card"
            >
                <SheetTitle className="text-h3 font-bold leading-tight">
                    Reschedule {row?.name}
                </SheetTitle>
                <SheetDescription className="mt-2 text-meta text-muted-foreground">
                    Current time: {formatTime(row?.slot_time)}. Only times with places left are listed.
                </SheetDescription>

                {options.length === 0 ? (
                    <p
                        data-testid={RESCHEDULE_IDS.empty}
                        className="mt-6 rounded-lg bg-muted px-5 py-8 text-center text-meta text-muted-foreground"
                    >
                        All other times are full. Add a time or free a place first.
                    </p>
                ) : (
                    <ul className="mt-5 space-y-2">
                        {options.map((s) => {
                            const on = picked === s.id;
                            return (
                                <li key={s.id}>
                                    <button
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => setPicked(s.id)}
                                        data-testid={RESCHEDULE_IDS.option(s.id)}
                                        className={
                                            "flex w-full items-center justify-between rounded-control border px-6 text-left transition-colors duration-150 " +
                                            TOUCH +
                                            " " +
                                            (on
                                                ? "border-foreground bg-foreground text-background"
                                                : "border-border hover:bg-muted")
                                        }
                                    >
                                        <span className="text-body-lg font-semibold">
                                            {formatDay(s.starts_at)}, {formatTime(s.starts_at)}
                                        </span>
                                        <span className="text-meta opacity-70">
                                            {s.spots_left} left
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}

                <Textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    maxLength={500}
                    data-testid={RESCHEDULE_IDS.reason}
                    placeholder="Reason (optional). For example: stuck in traffic"
                    className="mt-5 rounded-lg border-border text-body focus-visible:ring-ring"
                />

                <div className="mt-6 flex flex-col gap-3">
                    <BigButton
                        type="button"
                        busy={busy}
                        disabled={!picked}
                        onClick={() => onSubmit({ slot_id: picked, reason: reason.trim() || null })}
                        data-testid={RESCHEDULE_IDS.submit}
                        className="bg-primary text-primary-foreground hover:bg-primary-hover"
                    >
                        Reschedule
                    </BigButton>
                    <BigButton
                        type="button"
                        variant="outline"
                        onClick={onClose}
                        data-testid={RESCHEDULE_IDS.cancel}
                        className="border-0 bg-muted hover:bg-border"
                    >
                        Back
                    </BigButton>
                </div>
            </SheetContent>
        </Sheet>
    );
}
