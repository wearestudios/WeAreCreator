// The landing screen: one list of everything waiting on us, whatever kind of
// thing it is. Five queues used to be five places to look, which is how a
// creator ends up waiting a week for a decision nobody knew was theirs.
//
// Ordered by what it costs to leave it: money owed first, then work already in
// flight that has stalled, then people who cannot start until we act. Age is
// the tie-break inside each band, and anything past two days is marked so it
// stops blending in.
import React, { useCallback, useEffect, useMemo, useState } from "react";

import { useOptimisticRows } from "@/lib/useOptimistic";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useArrivingFilter, useClearArrivingFilter } from "@/lib/arrivingFilter";
import { ADMIN_PEEK, ADMIN_QUEUE as IDS } from "@/constants/testIds";
import { ListEmptyState } from "@/components/data/DenseView";
import { AdvanceDialog, ConfirmDialog } from "./dialogs";
import CardList, { sortRows } from "./console/CardList";
import {
    DecisionButton,
    DecisionDetail,
    DecisionRow,
    detailOf,
    instagramLink,
    waited,
} from "./console/Decision";
import { ListDetail, usePair } from "./console/ListDetail";
import PeekPanel from "./console/PeekPanel";
import StatusTag from "./console/StatusTag";
import { TimeAgo } from "./console/format";
import { CALM, DENSITY, FOCUS, PANEL, TEXT } from "./console/tokens";
import useListState from "./console/useListState";
import useTableKeys from "./console/useTableKeys";
import { ADVANCE_VERB, PageHead, PillTabs, SortSelect, formatDate, formatRupees } from "./shared";

import SuspensionPrompts from "./SuspensionPrompts";

/**
 * The public site promises payment within 7 days of approval. The server
 * flags a row once it has gone five of them unpaid (`payout_at_risk`) and
 * says when it falls due; this only puts it in words. Nothing here works the
 * date out — a second definition of "late" is how the queue and the health
 * panel came to disagree before.
 */
const payoutPromiseNote = (row) =>
    row.payout_at_risk
        ? `${row.payout_unpaid_days} days since approval. Payment was promised by ${formatDate(row.payout_due_at)}`
        : null;

// What each step is actually called when you're the one doing it:
// `ADVANCE_VERB`, shared with the collaboration page so the queue and the
// page name one button the same way — including the barter close.

// Money first, then somebody waiting on a reply, then stalled work, then people
// who cannot start until we answer.
const KIND_META = {
    payment: { plural: "Payments", band: 0 },
    // Above the pipeline work: a creator is literally waiting on a reply, and
    // a question aged three days answers itself — they went elsewhere.
    question: { plural: "Questions", band: 0.5 },
    collaboration: { plural: "In progress", band: 1 },
    campaign: { plural: "Campaigns", band: 2 },
    brand: { plural: "Brands", band: 3 },
    creator: { plural: "Creators", band: 4 },
};

const KINDS = ["payment", "question", "collaboration", "campaign", "brand", "creator"];

// The queue's own order is the point of the screen, so "priority" is the
// default sort rather than a column somebody has to find.
const DEFAULTS = { sort: { key: "kind", dir: "asc" } };

/**
 * How much of its allowance a row has used, which is the only figure that
 * compares two different targets: 1.0 is exactly at the target. A payment eight
 * days into a seven-day target has used 1.14; a campaign review five days into
 * a one-day target has used 5.0, and it is the one to look at first.
 *
 * **One scale, not two.** A row with no target cannot be measured against one,
 * so it sorts below everything that has one, ordered by age among its own.
 */
const allowanceUsed = (i) => {
    const a = i.ageing;
    if (a?.sla_hours) return a.hours / a.sla_hours;
    const hours = (Date.now() - new Date(i.since || 0).getTime()) / 3600000;
    return Number.isFinite(hours) ? -1 / (hours + 1) : null;
};

const SORTS = [
    { key: "kind", header: "Priority", sortable: true, value: (i) => KIND_META[i.kind].band },
    { key: "since", header: "Most overdue", sortable: true, dir: "desc", value: allowanceUsed },
    { key: "primary", header: "Name", sortable: true, value: (i) => String(i.primary || "") },
];

export default function ActionQueue({ onChanged, feePercent, allAccess = true }) {
    const [items, setItems] = useState(null);
    // The band above the queue, loaded with it rather than beside it.
    const [suspensions, setSuspensions] = useState(null);
    const [waiting, setWaiting] = useState([]);
    const [kind, setKind] = useState("");
    // **Arrived here from a figure on the Overview.** "₹2.4L owed across 9
    // approvals" is a count of exactly the payment rows below, so the link
    // that offers it lands on them rather than on the whole queue and a
    // narrowing somebody has to repeat by hand.
    useArrivingFilter(["kind"], ({ kind: k }) => {
        if (KINDS.includes(k)) setKind(k);
    });
    const dropArriving = useClearArrivingFilter(["kind"]);
    // Clearing has to take the query parameter with it: the reader dismissed
    // the filter, the address bar did not, and the address bar wins on the
    // next reload.
    const clearKind = () => {
        setKind("");
        dropArriving();
    };
    const [showWaiting, setShowWaiting] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [confirm, setConfirm] = useState(null);
    const [advance, setAdvance] = useState(null);
    const [focused, setFocused] = useState(-1);
    const [peekId, setPeekId] = useState(null);
    const { state, patch, listRef } = useListState("queue", DEFAULTS);
    const { sort } = state;
    const navigate = useNavigate();

    const load = useCallback(async () => {
        setItems(null);
        try {
            // **The creator queues are the platform's, not a brand's.**
            // Verifying a creator is a decision about somebody who applies
            // everywhere, so it stays admin-only on the server — a team member
            // is not asked for it, because one 403 in this `Promise.all` would
            // empty a queue that is otherwise entirely theirs to work.
            // Everything else here comes back already scoped.
            const none = Promise.resolve({ data: [] });
            const [brands, campaigns, creators, changed, board, questions, suspensions] =
                await Promise.all([
                    api.get("/admin/brands/pending"),
                    api.get("/admin/campaigns/pending"),
                    allAccess ? api.get("/admin/creators/pending") : none,
                    // Verified creators who edited something material — still live
                    // to brands, still a decision waiting on us.
                    allAccess ? api.get("/admin/creators/changed") : none,
                    api.get("/admin/collaborations"),
                    // Threads whose last word is a creator's.
                    api.get("/questions/unanswered"),
                    // **Fetched here rather than by the band itself**, so it lands
                    // in the same commit as the rows underneath it. On its own
                    // fetch it appeared a beat later and pushed the whole queue
                    // down — measured at 0.055 CLS, all of it that one push. A
                    // band that renders nothing most of the time cannot reserve
                    // height, so the fix is to arrive at the same moment.
                    allAccess
                        ? api.get("/admin/suspension-prompts")
                        : Promise.resolve({ data: {} }),
                ]);
            setSuspensions(suspensions.data || {});

            const rows = [];

            for (const q of questions.data) {
                rows.push({
                    id: `question-${q.campaign_id}-${q.creator_id}`,
                    kind: "question",
                    since: q.asked_at,
                    ageing: q.ageing,
                    primary: q.creator_name || "A creator",
                    secondary: `Asked about ${q.campaign_title}`,
                    link: `/admin/campaigns/${q.campaign_id}`,
                    raw: q,
                });
            }

            for (const b of brands.data) {
                // A brand we already refused is not waiting on us.
                if (b.verification_state === "rejected") continue;
                rows.push({
                    id: `brand-${b.user_id}`,
                    kind: "brand",
                    since: b.signed_up_at || b.created_at,
                    ageing: b.ageing,
                    primary: b.business_name || b.name || "Unnamed brand",
                    secondary: "New brand",
                    note:
                        b.campaigns_awaiting_review > 0
                            ? "Their campaigns cannot go live until you verify them"
                            : null,
                    raw: b,
                });
            }

            for (const c of campaigns.data) {
                rows.push({
                    id: `campaign-${c.id}`,
                    kind: "campaign",
                    since: c.submitted_for_review_at || c.created_at,
                    ageing: c.ageing,
                    primary: c.title,
                    secondary: c.auto_published
                        ? `Already live, from ${c.brand_name || "a brand"}`
                        : `Campaign from ${c.brand_name || "a brand"}`,
                    note: c.auto_published
                        ? "This brand's campaigns go live without approval. This one has not been checked yet."
                        : c.brand_verified
                          ? null
                          : "Verify the brand before this can go live",
                    blocked: !c.brand_verified && !c.auto_published,
                    raw: c,
                });
            }

            for (const c of [...creators.data, ...changed.data]) {
                const edited = changed.data.includes(c);
                rows.push({
                    id: `creator-${c.user_id}`,
                    note: edited ? "They changed their profile after we verified them" : null,
                    kind: "creator",
                    since: c.created_at,
                    ageing: c.ageing,
                    primary: c.name || "Unnamed creator",
                    secondary: edited ? "Changed their profile" : "New creator",
                    raw: c,
                });
            }

            const byState = board.data.by_state || {};
            const stillWaiting = [];
            for (const [state, list] of Object.entries(byState)) {
                for (const row of list) {
                    const isPayout = state === "in_payment" && row.payment?.state === "pending";
                    if (isPayout) {
                        rows.push({
                            id: `payment-${row.payment.id}`,
                            kind: "payment",
                            since: row.updated_at || row.created_at,
                            ageing: row.ageing,
                            primary: `${row.creator?.name || "Creator"}, ₹${formatRupees(
                                row.payment.creator_payout,
                            )}`,
                            secondary: "To be paid",
                            note: payoutPromiseNote(row),
                            urgent: Boolean(row.payout_at_risk),
                            raw: row,
                        });
                        continue;
                    }
                    // Whose move it is depends on who runs the campaign, so the
                    // server says. The badge counts the same rows.
                    if (row.ours_to_move) {
                        rows.push({
                            id: `collab-${row.id}`,
                            kind: "collaboration",
                            since: row.updated_at || row.created_at,
                            ageing: row.ageing,
                            primary: row.creator?.name || "Creator",
                            secondary: [
                                ADVANCE_VERB[row.next_state] || "Move forward",
                                row.campaign?.title,
                            ]
                                .filter(Boolean)
                                .join(", "),
                            state,
                            note: payoutPromiseNote(row),
                            urgent: Boolean(row.payout_at_risk),
                            raw: row,
                        });
                        continue;
                    }
                    // Everything else in flight: not ours to move, but losing
                    // sight of it entirely is how a collaboration stalls.
                    if (!["closed", "declined", "cancelled"].includes(state)) {
                        stillWaiting.push({ ...row, state });
                    }
                }
            }

            rows.sort((a, b) => {
                // A payout five days into a seven-day promise goes first,
                // whatever kind of row it is: it is the one item here with a
                // public commitment about to break.
                const urgent = Number(Boolean(b.urgent)) - Number(Boolean(a.urgent));
                if (urgent !== 0) return urgent;
                const band = KIND_META[a.kind].band - KIND_META[b.kind].band;
                if (band !== 0) return band;
                return new Date(a.since || 0) - new Date(b.since || 0);
            });
            stillWaiting.sort((a, b) => new Date(a.updated_at || 0) - new Date(b.updated_at || 0));

            setItems(rows);
            setWaiting(stillWaiting);
        } catch (e) {
            notifyError(e);
            setItems([]);
            setWaiting([]);
        }
    }, [allAccess]);

    useEffect(() => {
        load();
    }, [load]);

    /**
     * **The row leaves on the click, not on the response.**
     *
     * Working the queue is "decide, next, decide, next", and the old shape put
     * a network round trip between those two words: the button went busy, the
     * row sat there looking undecided, and only after a refetch did it go. On
     * a slow connection that is indistinguishable from nothing having
     * happened, which is how a decision gets made twice.
     *
     * `settled` is the patch, and the filter below drops it. A failure rolls
     * the patch back — the row returns — *and* marks it failed, which is what
     * the flash on the row reads, because a row that silently reappears is a
     * decision somebody believes they made.
     *
     * Declared above `run`, which names `apply` in its dependency array: a
     * `const` read before its declaration is a ReferenceError on render.
     */
    const { rows: patched, failed, apply } = useOptimisticRows(items || []);

    const run = useCallback(
        async (item, fn, successMessage) => {
            setBusyId(item.id);
            setSubmitting(true);
            // `settled` takes the row out of the list on this frame. The
            // refetch below replaces the whole array, which is what drops the
            // patch — an override that outlived its refetch would pin a row
            // off screen forever.
            const ok = await apply(item.id, { settled: true }, fn, {
                onError: async (e) => {
                    notifyError(e);
                    // A 409 means somebody else moved it. The rollback puts
                    // the row back, which would be a lie — it is gone. The
                    // list is stale either way, so refetch.
                    if (e?.response?.status === 409) await load();
                },
            });
            if (ok) {
                notifySuccess(successMessage);
                setConfirm(null);
                setAdvance(null);
                await load();
                onChanged?.();
            }
            setBusyId(null);
            setSubmitting(false);
        },
        [apply, load, onChanged],
    );

    // --- the actions themselves -------------------------------------------

    const approve = useCallback(
        (item) => {
            const { kind: k, raw } = item;
            if (k === "brand") {
                return run(
                    item,
                    () => api.post(`/admin/brands/${raw.user_id}/verify`),
                    "Brand verified",
                );
            }
            if (k === "creator") {
                return run(
                    item,
                    () => api.post(`/admin/creators/${raw.user_id}/approve`),
                    "Creator verified",
                );
            }
            if (k === "campaign") {
                // Already live, so there is nothing to approve: this records the read.
                if (raw.auto_published) {
                    return run(
                        item,
                        () => api.post(`/admin/campaigns/${raw.id}/spot-check`),
                        "Marked as checked",
                    );
                }
                return run(
                    item,
                    () => api.post(`/admin/campaigns/${raw.id}/approve`),
                    "Campaign approved and live",
                );
            }
            if (k === "collaboration") {
                const next = raw.next_state;
                // Three steps need a number or a date first; the rest are a click.
                if (["commercial_agreed", "in_payment", "slot_booked"].includes(next)) {
                    setAdvance({ item, mode: next });
                    return undefined;
                }
                return run(
                    item,
                    () =>
                        api.post(`/admin/collaborations/${raw.id}/advance`, {
                            from_state: raw.state,
                        }),
                    "Moved forward",
                );
            }
            if (k === "payment") {
                setConfirm({
                    item,
                    kicker: "Release payout",
                    title: `Record ₹${formatRupees(raw.payment.creator_payout)} as paid?`,
                    description:
                        "Confirm that the money has left the bank. This records the payment, closes the collaboration and tells the creator.",
                    reasonLabel: "Note",
                    placeholder: "For example: paid in the 4 pm batch",
                    confirmLabel: "Record payout",
                    // **The same two fields as the collaboration page.** This is
                    // the door most payouts actually go through — working the
                    // queue is the fast path — so a withholding field on the
                    // detail page alone would mean TDS was recordable in theory
                    // and unrecorded in practice.
                    extras: [
                        {
                            name: "payment_reference",
                            label: "Payment reference",
                            placeholder: "UTR or transaction ID",
                            required: true,
                        },
                        {
                            name: "tds_amount",
                            label: "TDS withheld",
                            type: "number",
                            hint: "Leave blank if none applies. The platform records the amount you enter and does not calculate it.",
                            placeholder: "For example: 800",
                        },
                    ],
                    onSubmit: (body) =>
                        run(
                            item,
                            () =>
                                api.post(`/admin/payments/${raw.payment.id}/mark_paid`, {
                                    payment_reference: body.payment_reference,
                                    // A figure means it applies, blank means none
                                    // does; "nobody has looked" is the state the
                                    // payment is in before this dialog.
                                    tds_applicable: body.tds_amount != null,
                                    tds_amount: body.tds_amount,
                                }),
                            "Payout recorded. Collaboration closed.",
                        ),
                });
            }
            return undefined;
        },
        [run],
    );

    const reject = useCallback(
        (item) => {
            const { kind: k, raw } = item;
            const config = {
                brand: {
                    kicker: "Reject brand",
                    title: `Reject ${raw.business_name || "this brand"}?`,
                    description:
                        "The brand is told why. Any campaigns waiting for review return to draft, and it can't submit new ones until it is verified.",
                    confirmLabel: "Reject brand",
                    request: (body) => api.post(`/admin/brands/${raw.user_id}/reject`, body),
                    success: "Brand rejected",
                },
                creator: {
                    kicker: "Reject creator",
                    title: `Reject ${raw.name || "this creator"}?`,
                    description:
                        "The creator is told why, and can't apply to campaigns until approved.",
                    confirmLabel: "Reject creator",
                    request: (body) => api.post(`/admin/creators/${raw.user_id}/reject`, body),
                    success: "Creator rejected",
                },
                campaign: {
                    kicker: "Return to brand",
                    title: `Return “${raw.title}” to the brand?`,
                    description:
                        "It returns to the brand as a draft with your reason, so they can correct it and resubmit.",
                    confirmLabel: "Request changes",
                    request: (body) => api.post(`/admin/campaigns/${raw.id}/reject`, body),
                    success: "Returned to the brand",
                },
                collaboration: {
                    kicker: "End collaboration",
                    title: "Cancel this collaboration?",
                    description:
                        "The creator is told, and any pending payout is voided. To redo only the last step, use “Undo last step” instead.",
                    confirmLabel: "Cancel collaboration",
                    request: (body) => api.post(`/admin/collaborations/${raw.id}/cancel`, body),
                    success: "Collaboration cancelled",
                },
            }[k];
            if (!config) return;
            setConfirm({
                item,
                destructive: true,
                placeholder: "Message to the creator",
                ...config,
                onSubmit: (body) => run(item, () => config.request(body), config.success),
            });
        },
        [run],
    );

    const revert = useCallback(
        (item) => {
            const { raw } = item;
            setConfirm({
                item,
                kicker: "Undo last step",
                title: `Return to the step before ${(raw.state || "").replace(/_/g, " ")}?`,
                description:
                    "The collaboration goes back one step so it can be redone. A pending payout is voided and created again when you move forward.",
                confirmLabel: "Revert one step",
                placeholder: "For example: the wrong fee was entered",
                onSubmit: (body) =>
                    run(
                        item,
                        () => api.post(`/admin/collaborations/${raw.id}/revert`, body),
                        "Moved back one step",
                    ),
            });
        },
        [run],
    );

    // --- rendering ---------------------------------------------------------

    const counts = useMemo(() => {
        const out = {};
        for (const k of KINDS) out[k] = 0;
        for (const i of items || []) out[i.kind] += 1;
        return out;
    }, [items]);

    const visible = useMemo(
        () => patched.filter((i) => !i.settled && (!kind || i.kind === kind)),
        [patched, kind],
    );

    const rows = useMemo(() => sortRows(visible, SORTS, sort), [visible, sort]);
    const pair = usePair();
    const peek = useMemo(
        () => rows.find((i) => i.id === peekId) || (pair ? rows[0] : null) || null,
        [rows, peekId, pair],
    );

    const openPeek = useCallback(
        (i) => {
            setFocused(i);
            setPeekId(rows[i]?.id ?? null);
        },
        [rows],
    );

    useTableKeys({
        count: rows.length,
        focused,
        setFocused,
        onOpen: openPeek,
        // A on a question would be an approval of something nobody approves;
        // the row's own action is a link, and the keyboard follows it.
        onApprove: (i) => {
            const item = rows[i];
            if (!item || item.blocked) return;
            if (item.kind === "question") navigate(item.link);
            else if (needsItsPage(item)) navigate(hrefFor(item));
            else approve(item);
        },
        onReject: (i) => {
            const item = rows[i];
            if (item && item.kind !== "payment" && item.kind !== "question") reject(item);
        },
        onEscape: () => (peekId ? setPeekId(null) : setFocused(-1)),
        enabled: !confirm && !advance,
    });

    const total = items?.length ?? 0;
    const busy = peek && busyId === peek.id;

    const open = peek && {
        detail: {
            ...detailOf(peek.kind, peek.raw),
            ...(peek.kind === "creator" && {
                link: instagramLink(peek.raw),
            }),
        },
        note: peek.note,
        href: hrefFor(peek),
    };

    const answers =
        peek &&
        (peek.kind === "question" ? (
            // The reply box lives with the campaign's other questions.
            <Link
                to={peek.link}
                data-testid={IDS.row(peek.id) + "-answer"}
                className={`inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-control bg-primary px-6 text-body-lg font-semibold text-primary-foreground hover:bg-primary/90 ${CALM} ${FOCUS}`}
            >
                Answer
                <ArrowRight aria-hidden className="h-5 w-5" />
            </Link>
        ) : (
            <>
                {(peek.kind === "collaboration" || peek.kind === "payment") && (
                    <DecisionButton
                        disabled={busy}
                        onClick={() => revert(peek)}
                        data-testid={ADMIN_PEEK.action("revert")}
                    >
                        Undo last step
                    </DecisionButton>
                )}
                {peek.kind !== "payment" && (
                    <DecisionButton
                        disabled={busy}
                        onClick={() => reject(peek)}
                        data-testid={IDS.rowSecondaryAction(peek.id)}
                    >
                        {NO_WORD[peek.kind]}
                    </DecisionButton>
                )}
                {needsItsPage(peek) ? (
                    <Link
                        to={hrefFor(peek)}
                        data-testid={IDS.rowPrimaryAction(peek.id)}
                        className={`inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-control bg-primary px-6 text-body-lg font-semibold text-primary-foreground hover:bg-primary/90 ${CALM} ${FOCUS}`}
                    >
                        {nextLabelFor(peek)}
                        <ArrowRight aria-hidden className="h-5 w-5" />
                    </Link>
                ) : (
                    <DecisionButton
                        loud
                        disabled={busy || peek.blocked}
                        onClick={() => approve(peek)}
                        title={peek.blocked ? "Verify the brand first" : undefined}
                        data-testid={IDS.rowPrimaryAction(peek.id)}
                    >
                        {nextLabelFor(peek)}
                    </DecisionButton>
                )}
            </>
        ));

    return (
        <section data-testid={IDS.section}>
            {/* **Above the queue, not in it.** A suspension is a decision
                about a creator who works across every brand rather than a row
                somebody approves, so it does not belong among the rows — and
                it is admin's rather than a scoped console's for the same
                reason the two creator queues are. It renders nothing when
                nobody is over the line. */}
            {allAccess && <SuspensionPrompts data={suspensions} />}

            <PageHead title={total === 0 && items ? "No tasks" : "Tasks"}>
                <PillTabs
                    label="Filter tasks"
                    value={kind}
                    onChange={(k) => {
                        setPeekId(null);
                        if (!k || kind === k) clearKind();
                        else setKind(k);
                    }}
                    testid={(k) => IDS.filter(k || "all")}
                    tabs={[
                        { key: "", label: "All", count: items ? total : undefined },
                        ...KINDS.filter((k) => counts[k] > 0).map((k) => ({
                            key: k,
                            label: KIND_META[k].plural,
                            count: counts[k],
                        })),
                    ]}
                />
                <SortSelect
                    sorts={SORTS}
                    value={sort}
                    onChange={(s) => patch({ sort: s })}
                    testid={IDS.sort}
                />
            </PageHead>

            <ListDetail
                testid={ADMIN_PEEK.beside}
                detail={pair && peek ? <DecisionDetail {...open} actions={answers} /> : null}
            >
                <CardList
                    rows={rows}
                    rowKey={(i) => i.id}
                    rowTestId={(i) => IDS.row(i.id)}
                    // The rollback, made visible. A row that failed comes back
                    // tinted for `ROLLBACK_FLASH_MS`.
                    rowClass={(i) =>
                        failed[i.id]
                            ? "bg-destructive/10 ring-1 ring-inset ring-destructive/40"
                            : ""
                    }
                    settleKey={kind || "all"}
                    sort={sort}
                    focused={focused}
                    onFocus={setFocused}
                    onOpen={openPeek}
                    loading={!items}
                    listRef={listRef}
                    testid={IDS.list}
                    selectedKey={pair ? peek?.id : undefined}
                    card={(i, { selected }) => (
                        <DecisionRow
                            kind={i.kind}
                            title={i.primary}
                            sub={i.secondary}
                            // The server's verdict, against the target an admin set.
                            wait={waited(i.ageing, i.since)}
                            late={i.urgent || Boolean(i.ageing?.overdue)}
                            selected={selected}
                            ids={{
                                kind: IDS.rowKind(i.id),
                                primary: IDS.rowPrimary(i.id),
                                secondary: IDS.rowSecondary(i.id),
                                age: IDS.rowAge(i.id),
                            }}
                        />
                    )}
                    empty={
                        <ListEmptyState
                            Icon={CheckCircle2}
                            testid={IDS.empty}
                            filtered={Boolean(kind)}
                            onClearFilters={clearKind}
                            emptyTitle="No open tasks."
                            emptyBody="There is nothing to review right now."
                            filteredTitle="No tasks of this type."
                            filteredBody="Show all tasks to see the rest."
                            clearLabel="Show all"
                        />
                    }
                />

                {/* In flight, waiting on somebody else. Folded shut because it is
                not a to-do list — but kept, because losing sight of a stalled
                collaboration entirely is how one stalls for a fortnight. */}
                {waiting.length > 0 && (
                    <div className="mt-6">
                        <button
                            type="button"
                            onClick={() => setShowWaiting((v) => !v)}
                            aria-expanded={showWaiting}
                            data-testid={IDS.showWaiting}
                            className={`${TEXT.meta} ${CALM} text-muted-foreground hover:text-primary-ink ${FOCUS}`}
                        >
                            {showWaiting ? "Hide" : "Show"} {waiting.length} waiting for others
                        </button>

                        {showWaiting && (
                            <ul
                                data-testid={IDS.waitingList}
                                className={`mt-2 divide-y divide-divider ${PANEL}`}
                            >
                                {waiting.map((row) => (
                                    <li
                                        key={row.id}
                                        className={`flex items-center justify-between gap-4 ${DENSITY.cell}`}
                                    >
                                        <span className="min-w-0">
                                            <span className={`block truncate ${TEXT.body}`}>
                                                {row.creator?.name || "Creator"}
                                            </span>
                                            <span
                                                className={`block truncate ${TEXT.meta} text-muted-foreground`}
                                            >
                                                {row.campaign?.title || "—"}
                                                {row.brand_name ? ` · ${row.brand_name}` : ""}
                                            </span>
                                        </span>
                                        <span className="flex flex-none items-center gap-3">
                                            <span className={`${TEXT.meta} text-muted-foreground`}>
                                                <TimeAgo iso={row.updated_at} />
                                            </span>
                                            <StatusTag state={row.state} />
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </ListDetail>

            {/* Where there is no room beside the list, the same detail opens
                over it. */}
            <PeekPanel
                open={!pair && Boolean(peekId && peek)}
                onOpenChange={(o) => !o && setPeekId(null)}
                title={peek ? String(peek.primary) : "Waiting"}
                href={open?.href}
                actions={answers}
                flush
            >
                {peek && <DecisionDetail detail={open.detail} note={open.note} over />}
            </PeekPanel>

            <ConfirmDialog
                open={Boolean(confirm)}
                onOpenChange={(v) => !v && setConfirm(null)}
                submitting={submitting}
                kicker={confirm?.kicker}
                title={confirm?.title || ""}
                description={confirm?.description}
                reasonLabel={confirm?.reasonLabel}
                placeholder={confirm?.placeholder}
                confirmLabel={confirm?.confirmLabel}
                destructive={confirm?.destructive}
                // **Both, because the configs above use both.** The reject
                // paths carry a single `extra`; the payout carries `extras`.
                // Forwarding only one silently drops every field of the other
                // — which for the payout meant the reference field vanished
                // and the server answered 422 on a field the form thought it
                // was filling in.
                extra={confirm?.extra}
                extras={confirm?.extras}
                onSubmit={(body) => confirm?.onSubmit(body)}
            />

            <AdvanceDialog
                open={Boolean(advance)}
                onOpenChange={(v) => !v && setAdvance(null)}
                mode={advance?.mode}
                collab={advance?.item?.raw}
                submitting={submitting}
                feePercent={feePercent}
                onSubmit={(body) =>
                    run(
                        advance.item,
                        () =>
                            api.post(`/admin/collaborations/${advance.item.raw.id}/advance`, {
                                ...body,
                                from_state: advance.item.raw.state,
                            }),
                        "Moved forward",
                    )
                }
            />
        </section>
    );
}

const NO_WORD = {
    brand: "Decline",
    creator: "Decline",
    campaign: "Request changes",
    collaboration: "Cancel",
};

/**
 * Ours to decide, but not in one press: taking somebody on, and approving a
 * draft or the live post, are made on the application's own page, where the
 * pitch, the links and the disclosure box are.
 */
const needsItsPage = ({ kind, raw }) => kind === "collaboration" && !raw.can_advance;

/** What the button that says yes is called. */
function nextLabelFor(item) {
    const { kind, raw } = item;
    const first = String(raw.name || "").split(" ")[0];
    if (kind === "collaboration") return ADVANCE_VERB[raw.next_state] || "Move forward";
    if (kind === "payment") return "Record payout";
    if (kind === "creator") return first ? `Verify ${first}` : "Verify";
    if (kind === "brand") return "Verify brand";
    return raw.auto_published ? "Mark as checked" : "Approve and publish";
}

/** The record's own page. */
function hrefFor({ kind, raw, link }) {
    if (kind === "brand") return `/admin/brands/${raw.user_id}`;
    if (kind === "creator") return `/admin/creators/${raw.user_id}`;
    if (kind === "campaign") return `/admin/campaigns/${raw.id}`;
    if (kind === "question") return link;
    return `/admin/collaborations/${raw.id}`;
}
