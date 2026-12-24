// One campaign, as the manager running it needs it.
//
// Four tabs and a mode. Roster, slots and the brief are the planning views;
// day-of mode takes over the screen when people are actually arriving, because
// the job changes shape at that point — you stop reading and start tapping.
//
// **Above all of it sits whatever is waiting on this manager.** Bookings need
// a second half — the creator asks, the person holding the venue's diary
// answers — and until `SlotAnswer` existed the notification saying so landed
// on this page and found nothing. A call to action is not a tab.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    ArrowLeft,
    CalendarClock,
    Download,
    MapPin,
    BarChart3,
    Pencil,
    Phone,
    Plus,
    Send,
    Trash2,
    Users,
} from "lucide-react";
import AppPage, { BackLink, ErrorNote, FOCUS, PRIMARY_BUTTON } from "@/components/app/AppPage";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { api, formatApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
    MANAGER_CAMPAIGN as IDS,
    MANAGER_ROSTER as ROSTER_IDS,
    MANAGER_SLOTS as SLOT_IDS,
    MANAGER_VENUE as VENUE_IDS,
    SCHEDULING,
} from "@/constants/testIds";
import BriefPanel from "@/components/manager/BriefPanel";
import PerformanceSheet from "@/components/manager/PerformanceSheet";
import SlotAnswer from "@/components/manager/SlotAnswer";
import BroadcastSheet from "@/components/manager/BroadcastSheet";
import DayOfMode from "@/components/manager/DayOfMode";
import SlotEditor from "@/components/manager/SlotEditor";
import ShootWindowNote from "@/components/campaign/ShootWindowNote";
import {
    ATTENDANCE_META,
    EmptyState,
    Face,
    Pill,
    RowListSkeleton,
    formatDay,
    formatTime,
    isDelivery,
    whenText,
} from "@/components/manager/shared";

/** The quieter jobs beside the red one. */
const SIDE_BUTTON = cn(
    "flex h-[3.25rem] w-full items-center justify-center gap-2 rounded-pill border border-border bg-card px-6 text-body font-semibold transition-colors duration-150 hover:bg-muted disabled:opacity-60",
    FOCUS,
);

/** A round control on a row, big enough for a thumb. */
const ROUND = cn(
    "grid h-12 w-12 flex-none place-items-center rounded-pill bg-muted text-foreground transition-colors duration-150 hover:bg-border disabled:opacity-60",
    FOCUS,
);

/** How often the door list looks for people who scanned themselves in. */
const DOOR_REFRESH_MS = 15_000;

const TABS = [
    { key: "roster", label: "People" },
    { key: "slots", label: "Times" },
    // What the creators were actually asked for. It was on no manager screen
    // at all, so "how many stories was it again?" was a phone call.
    { key: "brief", label: "Brief" },
    { key: "venue", label: "Venue" },
];

// Where a delivery has got to, in the place a booked time would be.
const PARCEL_LINE = {
    accepted: "Taken on",
    commercial_agreed: "Waiting for their address",
    address_confirmed: "Ready to send",
    dispatched: "On its way",
    received: "It arrived",
    draft_submitted: "Draft sent",
    draft_approved: "Draft approved",
    content_submitted: "Posted, waiting for approval",
    content_approved: "Approved",
    in_payment: "Being paid",
    closed: "Finished",
};

/**
 * Is this campaign over?
 *
 * Only then does recording performance make sense — a post has to exist before
 * it can have reach. Read off the collaboration's own state rather than the
 * date, because a creator who publishes late is still the person whose numbers
 * we want.
 */
const DELIVERED_STATES = new Set([
    "content_submitted",
    "content_approved",
    "in_payment",
    "closed",
]);

export default function ManagerCampaign() {
    const { id } = useParams();
    // `?mode=day-of` is how the Today card on the home page arrives here: on
    // the day, the roster is not what you opened this for. Read once as the
    // initial state rather than kept in sync, so toggling out of day-of mode
    // does not fight the URL you came in on.
    const [params] = useSearchParams();
    const [roster, setRoster] = useState(null);
    const [slots, setSlots] = useState(null);
    // The brand's days and hours, shipped alongside the slots so the manager
    // reads the rule rather than discovering it in a 422.
    const [shootRules, setShootRules] = useState(null);
    const [tab, setTab] = useState("roster");
    const [dayOf, setDayOf] = useState(() => params.get("mode") === "day-of");
    const [slotEditor, setSlotEditor] = useState(null);
    const [broadcast, setBroadcast] = useState(false);
    const [performanceFor, setPerformanceFor] = useState(null);
    const [broadcastReport, setBroadcastReport] = useState(null);
    const [busy, setBusy] = useState(false);

    const [failed, setFailed] = useState("");
    const loaded = useRef(false);
    const load = useCallback(async ({ quiet = false } = {}) => {
        try {
            setFailed("");
            const [r, s] = await Promise.all([
                api.get(`/manager/campaigns/${id}/roster`),
                api.get(`/manager/campaigns/${id}/slots`),
            ]);
            setRoster(r.data);
            setSlots(s.data.slots);
            loaded.current = true;
            setShootRules({
                restricted_days: s.data.restricted_days || [],
                shoot_windows: s.data.shoot_windows || [],
            });
        } catch (e) {
            setFailed(formatApiError(e));
            if (loaded.current && !quiet) notifyError(e);
        }
    }, [id]);

    useEffect(() => {
        loaded.current = false;
        setRoster(null);
        setSlots(null);
        load();
    }, [load]);

    // Creators check themselves in by scanning the code, so the list at the
    // door has to notice on its own. Quiet: a dropped read in a basement is
    // not news, and the next one is seconds away.
    useEffect(() => {
        if (!dayOf) return undefined;
        const again = () => {
            if (document.visibilityState === "visible") load({ quiet: true });
        };
        const timer = setInterval(again, DOOR_REFRESH_MS);
        document.addEventListener("visibilitychange", again);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", again);
        };
    }, [dayOf, load]);

    const expected = useMemo(
        () => (roster?.roster || []).filter((r) => r.attendance === "expected"),
        [roster],
    );

    const campaign = roster
        ? {
              campaign_type: roster.campaign_type,
              event_date: roster.event_date,
              start_date: roster.start_date,
              end_date: roster.end_date,
          }
        : null;

    const saveSlot = async (body) => {
        setBusy(true);
        try {
            if (slotEditor?.slot) {
                await api.patch(`/manager/slots/${slotEditor.slot.id}`, body);
                notifySuccess("Slot updated");
            } else {
                await api.post("/manager/slots", { campaign_id: id, ...body });
                notifySuccess("Slot added");
            }
            setSlotEditor(null);
            await load();
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
        }
    };

    const deleteSlot = async (slot) => {
        setBusy(true);
        try {
            await api.delete(`/manager/slots/${slot.id}`);
            notifySuccess("Slot removed");
            await load();
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
        }
    };

    const downloadDaysheet = async () => {
        setBusy(true);
        try {
            // Through the API client, so it carries the session and a failure
            // surfaces as a message rather than a downloaded error page.
            const { data } = await api.get(`/manager/campaigns/${id}/daysheet`, {
                responseType: "blob",
            });
            const url = URL.createObjectURL(data);
            const a = document.createElement("a");
            a.href = url;
            a.download = `daysheet-${(roster?.title || "campaign")
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "")}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
        }
    };

    const send = async (message) => {
        setBusy(true);
        try {
            const { data } = await api.post(`/manager/campaigns/${id}/broadcast`, { message });
            setBroadcastReport(data);
            await load();
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
        }
    };

    const loading = !roster || !slots;

    // Nothing loaded at all is a page of its own. A refresh that failed keeps
    // the list on screen and says so, because somebody is working down it.
    if (failed && !roster) {
        return (
            <AppPage testid={IDS.page} narrow>
                <div className="mb-5 flex items-center gap-4">
                    <BackLink to="/manager/campaigns" label="All campaigns" testid={IDS.back} />
                    <h1 className="app-title">Campaign</h1>
                </div>
                <ErrorNote testid={IDS.error}>{failed}</ErrorNote>
            </AppPage>
        );
    }

    if (dayOf && !loading && !isDelivery(roster)) {
        return (
            <AppPage testid={IDS.page} narrow>
                <div className="mb-5 flex items-center gap-4">
                    <button
                        type="button"
                        onClick={() => setDayOf(false)}
                        aria-pressed={true}
                        aria-label="Leave check-in"
                        data-testid={IDS.dayOfToggle}
                        className={`grid h-11 w-11 flex-none place-items-center rounded-pill bg-foreground text-background transition-colors duration-150 hover:bg-foreground/85 ${FOCUS}`}
                    >
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <div className="min-w-0">
                        <h1 className="app-title">Check-in</h1>
                        <p className="truncate text-body text-muted-foreground">{roster.title}</p>
                    </div>
                </div>
                <SlotAnswer rows={roster.roster} onChanged={load} />
                <DayOfMode
                    roster={roster.roster}
                    slots={slots}
                    loading={false}
                    onChanged={load}
                />
            </AppPage>
        );
    }

    return (
        <AppPage testid={IDS.page}>
            {loading ? (
                <>
                    <LoadingAnnouncement>Loading the campaign…</LoadingAnnouncement>
                    <div data-testid={IDS.skeleton} aria-hidden="true">
                        <div className="mb-6 flex items-center gap-4">
                            <Skeleton className="h-11 w-11 flex-none rounded-full" />
                            <Skeleton className="h-10 w-64 rounded-md" />
                        </div>
                        <Skeleton className="mb-4 h-11 w-72 rounded-full" />
                        <div className="space-y-3">
                            {[0, 1, 2, 3].map((n) => (
                                <Skeleton key={n} className="h-[5.25rem] rounded-xl" />
                            ))}
                        </div>
                    </div>
                </>
            ) : (
                <div className="pb-24 lg:pb-0">
                    <div className="mb-6 flex items-start gap-4">
                        <BackLink to="/manager/campaigns" label="All campaigns" testid={IDS.back} />
                        <div className="min-w-0">
                            <h1 className="app-title">{roster.title}</h1>
                            <p className="mt-1 text-body text-muted-foreground">
                                {whenText({ ...campaign })}
                                <span data-testid={ROSTER_IDS.counts}>
                                    , {isDelivery(roster) ? `${roster.roster.length} confirmed` : `${roster.expected} to come`}
                                    {roster.attended > 0 ? `, ${roster.attended} came` : ""}
                                    {roster.no_shows > 0 ? `, ${roster.no_shows} didn't` : ""}
                                </span>
                            </p>
                        </div>
                    </div>

                    {/* Bookings nobody has answered, above everything. A
                        creator is holding a seat on the strength of it. */}
                    <SlotAnswer rows={roster.roster} onChanged={load} />

                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
                        <div className="min-w-0">
                            <nav className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
                                {TABS.filter((t) => !isDelivery(roster) || !["slots", "venue"].includes(t.key)).map((t) => {
                                    const on = tab === t.key;
                                    return (
                                        <button
                                            key={t.key}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => setTab(t.key)}
                                            data-testid={IDS.tab(t.key)}
                                            className={cn(
                                                "h-11 flex-none rounded-pill border px-5 text-body font-medium transition-colors duration-150",
                                                on
                                                    ? "border-foreground bg-foreground text-background"
                                                    : "border-border bg-card hover:bg-muted",
                                                FOCUS,
                                            )}
                                        >
                                            {t.label}
                                        </button>
                                    );
                                })}
                            </nav>

                            {tab === "roster" && (
                                <RosterList
                                    rows={roster.roster}
                                    delivery={isDelivery(roster)}
                                    onRecord={setPerformanceFor}
                                />
                            )}
                            {tab === "slots" && (
                                <SlotList
                                    slots={slots}
                                    rules={shootRules}
                                    busy={busy}
                                    onAdd={() => setSlotEditor({ slot: null })}
                                    onEdit={(slot) => setSlotEditor({ slot })}
                                    onDelete={deleteSlot}
                                />
                            )}
                            {tab === "brief" && <BriefPanel campaign={roster} />}
                            {tab === "venue" && <VenuePanel campaign={roster} />}
                        </div>

                        <aside className="grid gap-2.5 sm:grid-cols-2 lg:sticky lg:top-5 lg:grid-cols-1">
                            {/* Under the thumb on a phone, where this is used. */}
                            {!isDelivery(roster) && (
                                <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-background via-background to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6 lg:static lg:bg-none lg:p-0">
                                    <button
                                        type="button"
                                        onClick={() => setDayOf(true)}
                                        aria-pressed={false}
                                        data-testid={IDS.dayOfToggle}
                                        className={cn(PRIMARY_BUTTON, "transition-colors duration-150", FOCUS)}
                                    >
                                        Start check-in
                                    </button>
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setBroadcastReport(null);
                                    setBroadcast(true);
                                }}
                                data-testid={IDS.broadcastOpen}
                                className={SIDE_BUTTON}
                            >
                                <Send className="h-4 w-4" aria-hidden="true" />
                                Message everyone
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={downloadDaysheet}
                                data-testid={IDS.daysheet}
                                className={SIDE_BUTTON}
                            >
                                <Download className="h-4 w-4" aria-hidden="true" />
                                Day sheet
                            </button>
                        </aside>
                    </div>
                </div>
            )}

            <SlotEditor
                open={Boolean(slotEditor)}
                slot={slotEditor?.slot}
                campaign={campaign}
                busy={busy}
                onClose={() => setSlotEditor(null)}
                onSubmit={saveSlot}
            />

            <PerformanceSheet
                row={performanceFor}
                onClose={() => setPerformanceFor(null)}
                onSaved={load}
            />

            <BroadcastSheet
                open={broadcast}
                busy={busy}
                report={broadcastReport}
                recipients={expected}
                onSend={send}
                onClose={() => {
                    setBroadcast(false);
                    setBroadcastReport(null);
                }}
            />
        </AppPage>
    );
}

/**
 * Everyone on this campaign, as a row you can act on.
 *
 * **The name opens the whole application.** Until `/manager/applications/:id`
 * existed there was no URL a manager could open to see one — although the
 * server has always served them one — which cost them the three things it
 * already lets them do: review a draft, answer a creator's question, and read
 * the work notes. The row is the summary; that page is the record.
 */
function RosterList({ rows, delivery, onRecord }) {
    if (!rows) return <RowListSkeleton rows={5} testid={ROSTER_IDS.skeleton} />;
    if (rows.length === 0) {
        return (
            <EmptyState testid={ROSTER_IDS.empty} Icon={Users}>
                Nobody is confirmed on this campaign yet. Creators appear here once the
                brand takes them on.
            </EmptyState>
        );
    }
    return (
        <ul data-testid={ROSTER_IDS.list} className="space-y-3">
            {rows.map((r) => (
                <li
                    key={r.collaboration_id}
                    data-testid={ROSTER_IDS.row(r.collaboration_id)}
                    className="flex items-start gap-3 rounded-xl bg-card p-4 shadow-card"
                >
                    <Face name={r.name} url={r.profile_image_url} />
                    <div className="min-w-0 flex-1">
                        <Link
                            to={`/manager/applications/${r.collaboration_id}`}
                            data-testid={ROSTER_IDS.rowOpen(r.collaboration_id)}
                            className="block truncate text-body-lg font-semibold hover:underline"
                        >
                            <span data-testid={ROSTER_IDS.rowName(r.collaboration_id)}>
                                {r.name}
                            </span>
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span
                                data-testid={ROSTER_IDS.rowTime(r.collaboration_id)}
                                className="text-meta tabular-nums text-muted-foreground"
                            >
                                {r.slot_time
                                    ? formatTime(r.slot_time)
                                    : delivery
                                      ? PARCEL_LINE[r.state] || ""
                                      : "No time yet"}
                            </span>
                            {/* Still to come is what every row starts as, so it
                                is said by the time beside it and not a pill. */}
                            {!delivery && r.attendance !== "expected" && (
                                <Pill
                                    meta={ATTENDANCE_META}
                                    value={r.attendance}
                                    testid={ROSTER_IDS.rowStatus(r.collaboration_id)}
                                />
                            )}
                            {/* Held, but nobody has said yes. It looked
                                identical to a settled booking here, on the one
                                screen built to answer it. */}
                            {r.slot_pending && (
                                <span
                                    data-testid={ROSTER_IDS.rowPending(r.collaboration_id)}
                                    className="rounded-pill bg-state-pending-wash px-2.5 py-1 text-label text-state-pending"
                                >
                                    Waiting on you
                                </span>
                            )}
                            {/* **WeAre booked this one, not the creator.** The
                                person at the door reads this roster, and a
                                seat somebody else chose for them is the one
                                most likely to be a no-show — worth knowing
                                before the call rather than after. Never a
                                bare "booked" on a row an admin booked. */}
                            {r.on_behalf?.slot_booked && (
                                <span
                                    data-testid={ROSTER_IDS.rowOnBehalf(r.collaboration_id)}
                                    title={
                                        r.on_behalf.slot_booked.reason
                                            ? `${r.on_behalf.slot_booked.by_name || "WeAre"}: ${r.on_behalf.slot_booked.reason}`
                                            : undefined
                                    }
                                    className="rounded-pill bg-state-pending-wash px-2.5 py-1 text-label text-state-pending"
                                >
                                    Booked by WeAre on their behalf
                                </span>
                            )}
                        </div>
                        {r.instagram_handle && (
                            <p
                                data-testid={ROSTER_IDS.rowHandle(r.collaboration_id)}
                                className="truncate text-meta text-muted-foreground"
                            >
                                @{r.instagram_handle}
                                {r.creator_reference && (
                                    <span className="tabular-nums"> · {r.creator_reference}</span>
                                )}
                            </p>
                        )}
                        {/* **Why a seat came free, in the creator's words.**
                            The manager was told "cancelled by the creator"
                            and the reason they gave was stored and unread. */}
                        {r.slot_cancel_reason && !r.slot_id && (
                            <p
                                data-testid={ROSTER_IDS.rowCancelReason(r.collaboration_id)}
                                className="mt-1 text-meta text-muted-foreground"
                            >
                                Released their slot: {r.slot_cancel_reason}
                            </p>
                        )}
                        {r.reschedule_reason && (
                            <p
                                data-testid={ROSTER_IDS.rowRescheduleReason(r.collaboration_id)}
                                className="mt-1 text-meta text-muted-foreground"
                            >
                                Moved: {r.reschedule_reason}
                            </p>
                        )}
                    </div>
                    {/* Only once there is a post to have numbers about. Before
                        that the button would be a form that cannot be filled
                        in honestly. */}
                    {DELIVERED_STATES.has(r.state) && (
                        <button
                            type="button"
                            onClick={() => onRecord?.(r)}
                            aria-label={`Record performance for ${r.name}`}
                            data-testid={ROSTER_IDS.rowPerformance(r.collaboration_id)}
                            className={ROUND}
                        >
                            <BarChart3 className="h-5 w-5" />
                        </button>
                    )}
                    {r.phone && (
                        <a
                            href={`tel:${r.phone.replace(/\s+/g, "")}`}
                            aria-label={`Call ${r.name}`}
                            data-testid={ROSTER_IDS.rowCall(r.collaboration_id)}
                            className={ROUND}
                        >
                            <Phone className="h-5 w-5" />
                        </a>
                    )}
                </li>
            ))}
        </ul>
    );
}

function SlotList({ slots, rules, busy, onAdd, onEdit, onDelete }) {
    if (!slots) return <RowListSkeleton rows={4} testid={SLOT_IDS.skeleton} />;
    return (
        <section data-testid={SLOT_IDS.section} className="space-y-3">
            {/* What the brand said. Above the list, because it constrains
                every slot below it and the Add button at the bottom. */}
            <ShootWindowNote campaign={rules} />
            {slots.length === 0 ? (
                <EmptyState testid={SLOT_IDS.empty} Icon={CalendarClock}>
                    No slots yet. Creators can't book until there's something to book
                    into.
                </EmptyState>
            ) : (
                <ul data-testid={SLOT_IDS.list} className="space-y-3">
                    {slots.map((s) => {
                        const full = s.spots_left === 0;
                        return (
                            <li
                                key={s.id}
                                data-testid={SLOT_IDS.row(s.id)}
                                className="flex items-center gap-3 rounded-xl bg-card p-5 shadow-card"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="text-body-lg font-semibold tabular-nums">
                                        {formatTime(s.starts_at)}
                                        {s.ends_at ? ` – ${formatTime(s.ends_at)}` : ""}
                                    </p>
                                    <p className="mt-0.5 text-meta text-muted-foreground">
                                        {formatDay(s.starts_at)}
                                    </p>
                                    <p
                                        data-testid={SLOT_IDS.rowFill(s.id)}
                                        className={
                                            "text-meta " +
                                            (full ? "text-foreground" : "text-muted-foreground")
                                        }
                                    >
                                        {s.booked_count}/{s.capacity} taken
                                        {full ? " · full" : ` · ${s.spots_left} left`}
                                    </p>
                                    {/* Labelled, never refused: this slot was
                                        legal when it was made, and people may
                                        already hold seats on it. The manager
                                        is the one who can ring the venue. */}
                                    {s.outside_preferences && (
                                        <p
                                            data-testid={SCHEDULING.slotOutside(s.id)}
                                            className="mt-2 text-meta leading-relaxed text-state-pending"
                                        >
                                            Outside the brand's shoot days or hours —
                                            it predates the restriction. Worth a call
                                            before anyone else books it.
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onEdit(s)}
                                    aria-label="Edit slot"
                                    data-testid={SLOT_IDS.rowEdit(s.id)}
                                    className={ROUND}
                                >
                                    <Pencil className="h-4 w-4" />
                                </button>
                                {/* Deleting a booked slot is refused by the
                                    server; not offering it avoids the dead tap. */}
                                {s.booked_count === 0 && (
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => onDelete(s)}
                                        aria-label="Delete slot"
                                        data-testid={SLOT_IDS.rowDelete(s.id)}
                                        className={ROUND}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <button
                type="button"
                onClick={onAdd}
                data-testid={SLOT_IDS.add}
                className={SIDE_BUTTON}
            >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add a time
            </button>
        </section>
    );
}

function VenuePanel({ campaign }) {
    const has =
        campaign.venue_address || campaign.venue_instructions || campaign.on_site_contact;
    if (!has) {
        return (
            <EmptyState testid={VENUE_IDS.empty} Icon={MapPin}>
                No venue details on this campaign yet. The brand adds them to the brief —
                ask the WeAre team if you need them.
            </EmptyState>
        );
    }

    // The contact is often "Riya · +91987…", so the number is pulled out to
    // make it dialable rather than something to read aloud and re-type.
    const contactNumber = (campaign.on_site_contact || "").match(/\+?\d[\d\s-]{7,}/)?.[0];

    return (
        <section data-testid={VENUE_IDS.section} className="space-y-4">
            {campaign.venue_address && (
                <div className="rounded-xl bg-card p-5 shadow-card">
                    <p className="text-body font-semibold">
                        Address
                    </p>
                    <p data-testid={VENUE_IDS.address} className="mt-3 text-body leading-relaxed">
                        {campaign.venue_address}
                    </p>
                    <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(campaign.venue_address)}`}
                        target="_blank"
                        rel="noreferrer"
                        data-testid={VENUE_IDS.map}
                        className={`${SIDE_BUTTON} mt-4 bg-muted`}
                    >
                        <MapPin className="h-4 w-4" />
                        Open in maps
                    </a>
                </div>
            )}

            {campaign.venue_instructions && (
                <div className="rounded-xl bg-card p-5 shadow-card">
                    <p className="text-body font-semibold">
                        On arrival
                    </p>
                    <p
                        data-testid={VENUE_IDS.instructions}
                        className="mt-3 text-body leading-relaxed"
                    >
                        {campaign.venue_instructions}
                    </p>
                </div>
            )}

            {campaign.on_site_contact && (
                <div className="rounded-xl bg-card p-5 shadow-card">
                    <p className="text-body font-semibold">
                        On-site contact
                    </p>
                    <p data-testid={VENUE_IDS.contact} className="mt-3 text-meta">
                        {campaign.on_site_contact}
                    </p>
                    {contactNumber && (
                        <a
                            href={`tel:${contactNumber.replace(/[\s-]/g, "")}`}
                            data-testid={VENUE_IDS.contactCall}
                            className={`${SIDE_BUTTON} mt-4 bg-muted`}
                        >
                            <Phone className="h-4 w-4" />
                            Call them
                        </a>
                    )}
                </div>
            )}
        </section>
    );
}
