// Who did what, when, and why.
//
// One line is one plain sentence naming the person or campaign it was about,
// with the reason under it, because a reject or a refund always records one
// and this is where it is read. The server resolves the names on every read,
// so an erased person is not kept alive here.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ScrollText } from "lucide-react";

import { api } from "@/lib/api";
import { useArrivingFilter, useClearArrivingFilter } from "@/lib/arrivingFilter";
import { downloadCsv } from "@/lib/download";
import { notifyError } from "@/lib/feedback";
import { dayKey, formatDate, formatDateTime, formatTime, isToday } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_AUDIT as IDS } from "@/constants/testIds";
import { ListEmptyState } from "@/components/data/DenseView";

import { CALM, FOCUS } from "./console/tokens";
import useListState from "./console/useListState";
import { DateFilter, FilterSelect, PageHead, endOfDay } from "./shared";
import { useLatest } from "@/lib/useLatest";

// Written to be followed by a name. A line with no entry here is still shown,
// spelled out from the key itself, so a new action is never a blank row.
const SAID = {
    "creator.verified": "Verified",
    "creator.rejected": "Turned down",
    "creator.create": "Added creator",
    "creator.suspend": "Suspended",
    "creator.reinstate": "Let back in",
    "creator.submit_for_review": "Profile sent in by",
    "creator.circumvention_confirmed": "Confirmed off-platform work by",
    "creator.circumvention_dismissed": "Cleared the report about",
    "brand.create": "Added brand",
    "brand.verify": "Verified",
    "brand.reject": "Turned down",
    "brand.unverify": "Took back the check on",
    "brand.trust_revoked": "Went back to checking campaigns from",
    "brand.trust_restored": "Stopped checking campaigns from",
    "brand.invoice_override": "Let an unpaid invoice through for",
    "campaign.create": "Created",
    "campaign.update": "Changed",
    "campaign.submit_for_review": "Sent for checking:",
    "campaign.approve": "Approved",
    "campaign.reject": "Sent back",
    "campaign.pause": "Paused",
    "campaign.resume": "Resumed",
    "campaign.publish": "Published",
    "campaign.auto_publish": "Went live by itself:",
    "campaign.spot_check": "Checked",
    "campaign.close": "Closed",
    "campaign.delete": "Deleted a draft",
    "campaign.invite": "Invited creators to",
    "campaign.assign_manager": "Set the manager for",
    "campaign.budget_override": "Went over budget on",
    "campaign.refund": "Decided the refund for",
    "campaign.fee": "Set our fee for",
    "collaboration.accept": "Took on",
    "collaboration.decline": "Said no to",
    "collaboration.advance": "Next step for",
    "collaboration.revert": "One step back for",
    "collaboration.cancel": "Cancelled the booking of",
    "collaboration.withdraw": "Pulled out:",
    "collaboration.agreed_amount": "Agreed the fee with",
    "collaboration.book_slot": "Time picked by",
    "collaboration.book_slot_on_behalf": "Picked a time for",
    "collaboration.confirm_slot": "Confirmed the time for",
    "collaboration.decline_slot": "Said no to the time from",
    "collaboration.reschedule": "Moved the time for",
    "collaboration.check_in": "Checked in",
    "collaboration.no_show": "Marked as not turning up:",
    "collaboration.submit_draft": "Draft sent by",
    "collaboration.approve_draft": "Approved the draft from",
    "collaboration.draft_auto_approved": "Review time ran out, draft approved for",
    "collaboration.request_draft_changes": "Asked for draft changes from",
    "collaboration.submit_content": "Post sent by",
    "collaboration.approve_content": "Approved the post from",
    "collaboration.request_changes": "Asked for changes from",
    "collaboration.accept_partial": "Accepted part of the work from",
    "collaboration.dispute_raised": "Dispute opened about",
    "collaboration.dispute_resolved": "Settled the dispute with",
    "collaboration.circumvention_report": "Reported off-platform work by",
    "collaboration.takedown_requested": "Asked for a post to come down from",
    "collaboration.takedown_response": "Answer about taking a post down from",
    "collaboration.note": "Wrote a note about",
    "collaboration.rate": "Rated the work with",
    "payment.mark_paid": "Paid",
    "payment.refund": "Refunded the payment for",
    "payment.invoice_state": "Updated the invoice for",
    "team.create": "Added to the team:",
    "manager.create": "Added manager",
};

const ACTION_LABEL = {
    "creator.verified": "approved creator",
    "creator.rejected": "rejected creator",
    "manager.create": "created manager account",
    "team.create": "created team account",
    "staff.invite": "sent staff invite again",
    "staff.switch_off": "switched off staff account",
    "staff.switch_on": "switched on staff account",
    "campaign.unassign_manager": "took manager off campaign",
    "brand.verify": "verified brand",
    "brand.reject": "rejected brand",
    "brand.unverify": "un-verified brand",
    "campaign.create": "created campaign",
    "campaign.update": "edited campaign",
    "campaign.submit_for_review": "submitted for review",
    "campaign.approve": "approved campaign",
    "campaign.reject": "sent campaign back",
    "campaign.pause": "paused campaign",
    "campaign.resume": "resumed campaign",
    "campaign.publish": "published campaign",
    "campaign.close": "closed campaign",
    "campaign.delete": "deleted draft",
    "campaign.invite": "invited creators",
    "collaboration.accept": "accepted creator",
    "collaboration.decline": "declined applicant",
    "collaboration.advance": "advanced collaboration",
    "collaboration.revert": "reverted collaboration",
    "collaboration.cancel": "cancelled collaboration",
    "collaboration.approve_content": "approved content",
    "collaboration.request_changes": "requested changes",
    "collaboration.submit_content": "submitted content",
    "payment.mark_paid": "recorded payout",
    "payment.refund": "refunded payout",
    "payment.invoice_state": "updated invoice",
};

const FAMILY_OPTIONS = [
    { value: "payment", label: "Payments" },
    { value: "collaboration", label: "Creators on campaigns" },
    { value: "campaign", label: "Campaigns" },
    { value: "brand", label: "Brands" },
    { value: "creator", label: "Creators" },
    { value: "settings", label: "Settings" },
];

const DEFAULTS = { family: "", actor: "", from: null, to: null };
const asDate = (v) => (v ? new Date(v) : null);

const when = (iso) => {
    if (!iso) return "";
    if (isToday(iso)) return formatTime(iso);
    if (dayKey(iso) === dayKey(Date.now() - 864e5)) return "Yesterday";
    return formatDate(iso);
};

const GRID =
    "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 md:grid-cols-[8rem_12rem_minmax(0,1fr)_4rem]";

export default function AdminAudit() {
    const [data, setData] = useState(null);
    const [saving, setSaving] = useState(false);
    const { state, patch, reset, apply } = useListState("audit", DEFAULTS);
    const { family, actor, from, to } = state;
    const location = useLocation();

    useEffect(() => {
        if (location.state?.savedFilter) apply(location.state.savedFilter);
    }, [location.state, apply]);

    useArrivingFilter(["family"], (next) => patch(next));
    const dropArriving = useClearArrivingFilter(["family"]);

    const params = useMemo(
        () => ({
            ...(family ? { action: family } : {}),
            ...(from ? { date_from: new Date(from).toISOString() } : {}),
            ...(to ? { date_to: endOfDay(new Date(to)).toISOString() } : {}),
        }),
        [family, from, to],
    );

    const ask = useLatest();
    const load = useCallback(async () => {
        const current = ask();
        setData(null);
        try {
            const { data: d } = await api.get("/admin/audit", {
                params: { limit: 200, ...params },
            });
            if (!current()) return;
            setData(d);
        } catch (e) {
            if (!current()) return;
            notifyError(e);
            setData([]);
        }
    }, [params, ask]);

    useEffect(() => {
        load();
    }, [load]);

    const people = useMemo(
        () =>
            [...new Set((data || []).map((r) => r.actor_name).filter(Boolean))]
                .sort()
                .map((name) => ({ value: name, label: name })),
        [data],
    );
    const rows = (data || []).filter((r) => !actor || r.actor_name === actor);
    const filtered = Boolean(family || actor || from || to);

    const clearAll = () => {
        reset();
        dropArriving();
    };

    const download = async () => {
        setSaving(true);
        try {
            const query = new URLSearchParams(params).toString();
            await downloadCsv(
                `/admin/exports/audit${query ? `?${query}` : ""}`,
                `activity-${dayKey(new Date())}.csv`,
            );
        } catch (e) {
            notifyError(e, { fallback: "That couldn't be downloaded." });
        } finally {
            setSaving(false);
        }
    };

    return (
        <section data-testid={IDS.section}>
            <PageHead title="Activity log">
                <FilterSelect
                    label="Everyone"
                    value={actor}
                    onChange={(v) => patch({ actor: v })}
                    options={people}
                    testid={IDS.filterActor}
                />
                <FilterSelect
                    label="Any action"
                    value={family}
                    onChange={(v) => patch({ family: v })}
                    options={FAMILY_OPTIONS}
                    testid={IDS.filterAction}
                />
                <DateFilter
                    label="From"
                    value={asDate(from)}
                    onChange={(d) => patch({ from: d ? d.toISOString() : null })}
                    testid={IDS.filterDateFrom}
                />
                <DateFilter
                    label="To"
                    value={asDate(to)}
                    onChange={(d) => patch({ to: d ? d.toISOString() : null })}
                    testid={IDS.filterDateTo}
                />
                {filtered && (
                    <Button
                        variant="ghost"
                        onClick={clearAll}
                        data-testid={IDS.filterClear}
                        className="h-11"
                    >
                        Clear
                    </Button>
                )}
                <Button variant="outline" onClick={download} disabled={saving} className="h-11 px-6">
                    Download
                </Button>
            </PageHead>

            {data && rows.length === 0 ? (
                <ListEmptyState
                    Icon={ScrollText}
                    testid={IDS.empty}
                    filtered={filtered}
                    onClearFilters={clearAll}
                    emptyTitle="Nothing here yet."
                    emptyBody="Every decision your team makes is listed here with who made it."
                    filteredTitle="Nothing matches."
                    filteredBody="Pick other dates, or clear the filters."
                />
            ) : (
                <div className="app-card" data-testid={IDS.table}>
                    <div className={`${GRID} hidden pb-3 text-meta text-muted-foreground md:grid`}>
                        <span>When</span>
                        <span>Who</span>
                        <span>What</span>
                    </div>
                    {!data ? (
                        <div data-testid={IDS.skeleton} className="space-y-3">
                            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                                <Skeleton key={i} className="h-10" />
                            ))}
                        </div>
                    ) : (
                        <ul>
                            {rows.map((r) => (
                                <li
                                    key={r.id}
                                    data-testid={IDS.row(r.id)}
                                    className={`${GRID} items-baseline border-t border-border py-3.5 text-body max-md:first:border-t-0`}
                                >
                                    <span
                                        title={formatDateTime(r.created_at)}
                                        className="order-2 text-right max-md:text-meta max-md:text-muted-foreground md:order-none md:text-left"
                                    >
                                        {when(r.created_at)}
                                    </span>
                                    <span
                                        data-testid={IDS.rowActor(r.id)}
                                        className="order-3 truncate max-md:text-meta max-md:text-muted-foreground md:order-none"
                                    >
                                        {(r.actor_role || "").startsWith("system")
                                            ? "Automatic"
                                            : r.actor_name || "Automatic"}
                                    </span>
                                    <span className="order-1 min-w-0 md:order-none">
                                        <span
                                            data-testid={IDS.rowAction(r.id)}
                                            className="block font-semibold"
                                        >
                                            {sentence(r)}
                                        </span>
                                        {r.note && (
                                            <span
                                                data-testid={IDS.rowReason(r.id)}
                                                title={r.note}
                                                className="line-clamp-2 text-meta text-muted-foreground"
                                            >
                                                {r.note}
                                            </span>
                                        )}
                                    </span>
                                    <span className="order-4 text-right">
                                        {r.href && (
                                            <Link
                                                to={r.href}
                                                className={`rounded-sm underline underline-offset-4 ${CALM} hover:text-muted-foreground ${FOCUS}`}
                                            >
                                                Open
                                                <span className="sr-only"> {r.subject_name}</span>
                                            </Link>
                                        )}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
}
