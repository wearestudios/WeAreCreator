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
import {
    ArrowRight,
    BadgeCheck,
    Building2,
    CheckCircle2,
    IndianRupee,
    MessageCircleQuestion,
    Sparkles,
    Undo2,
    Users,
    Wallet,
    XCircle,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useArrivingFilter, useClearArrivingFilter } from "@/lib/arrivingFilter";
import { ADMIN_PEEK, ADMIN_QUEUE as IDS } from "@/constants/testIds";
import { ListEmptyState } from "@/components/data/DenseView";
import { AdvanceDialog, ConfirmDialog } from "./dialogs";
import DataTable, { sortRows } from "./console/DataTable";
import PeekPanel, { PeekField } from "./console/PeekPanel";
import { PeekButton, RowButton } from "./console/RowActions";
import StatusTag from "./console/StatusTag";
import { TimeAgo } from "./console/format";
import { CALM, DENSITY, FOCUS, PANEL, ROW_H, TEXT } from "./console/tokens";
import useListState from "./console/useListState";
import useTableKeys from "./console/useTableKeys";
import { ADVANCE_VERB, feeFigure, formatDate, formatRupees } from "./shared";

import AgeBadge from "@/components/AgeBadge";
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
        ? `Day ${row.payout_unpaid_days} since approval — the 7-day promise is due ${formatDate(row.payout_due_at)}`
        : null;

// Collaboration states where the next move is ours. Mirrors ADMIN_ACTION_STATES
// on the server; anything else is waiting on the brand or the creator.
const ADMIN_ACTION_STATES = [
    "applied",
    "accepted",
    "commercial_agreed",
    "slot_booked",
    "content_approved",
];

// What each step is actually called when you're the one doing it:
// `ADVANCE_VERB`, shared with the collaboration page so the queue and the
// page name one button the same way — including the barter close.

const KIND_META = {
    payment: { label: "Payout", Icon: Wallet, band: 0 },
    // Above the pipeline work: a creator is literally waiting on a reply, and
    // a question aged three days answers itself — they went elsewhere.
    question: { label: "Question", Icon: MessageCircleQuestion, band: 0.5 },
    collaboration: { label: "Collaboration", Icon: Users, band: 1 },
    campaign: { label: "Campaign", Icon: Sparkles, band: 2 },
    brand: { label: "Brand", Icon: Building2, band: 3 },
    creator: { label: "Creator", Icon: BadgeCheck, band: 4 },
};

const KINDS = ["payment", "question", "collaboration", "campaign", "brand", "creator"];

// The queue's own order is the point of the screen, so "priority" is the
// default sort rather than a column somebody has to find.
const DEFAULTS = { sort: { key: "kind", dir: "asc" } };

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
    const { state, patch, scrollRef } = useListState("queue", DEFAULTS);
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
                allAccess ? api.get("/admin/suspension-prompts") : Promise.resolve({ data: {} }),
            ]);
            setSuspensions(suspensions.data || {});

            const rows = [];

            for (const q of questions.data) {
                rows.push({
                    id: `question-${q.campaign_id}-${q.creator_id}`,
                    kind: "question",
                    since: q.asked_at,
                    ageing: q.ageing,
                    primary: `“${q.body?.length > 120 ? q.body.slice(0, 120) + "…" : q.body}”`,
                    secondary: [q.creator_name, q.campaign_title, q.brand_name]
                        .filter(Boolean)
                        .join(" · "),
                    note: q.execution_owner === "weare" ? "Ours to answer" : "Brand-run — nudge or answer",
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
                    secondary: [b.category, b.email || b.phone].filter(Boolean).join(" · "),
                    note:
                        b.campaigns_awaiting_review > 0
                            ? `${b.campaigns_awaiting_review} brief(s) queued behind this`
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
                    secondary: [
                        c.brand_name || "Unknown brand",
                        feeFigure(c.budget_per_creator) != null ? `₹${formatRupees(c.budget_per_creator)}` : null,
                        c.area,
                    ]
                        .filter(Boolean)
                        .join(" · "),
                    note: c.brand_verified ? null : "Brand isn't verified — approve them first",
                    blocked: !c.brand_verified,
                    raw: c,
                });
            }

            for (const c of [...creators.data, ...changed.data]) {
                const edited = changed.data.includes(c);
                rows.push({
                    id: `creator-${c.user_id}`,
                    note: edited ? "Edited since approval — re-check what changed" : null,
                    kind: "creator",
                    since: c.created_at,
                    ageing: c.ageing,
                    primary: c.name || "Unnamed creator",
                    secondary: [
                        c.instagram_handle ? `@${c.instagram_handle}` : null,
                        c.city,
                        typeof c.follower_count === "number"
                            ? `${c.follower_count.toLocaleString("en-IN")} followers`
                            : null,
                    ]
                        .filter(Boolean)
                        .join(" · "),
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
                            primary: `₹${formatRupees(row.payment.creator_payout)} to ${
                                row.creator?.name || "creator"
                            }`,
                            secondary: [row.campaign?.title, row.brand_name]
                                .filter(Boolean)
                                .join(" · "),
                            note: payoutPromiseNote(row),
                            urgent: Boolean(row.payout_at_risk),
                            raw: row,
                        });
                        continue;
                    }
                    if (ADMIN_ACTION_STATES.includes(state) && row.can_advance) {
                        rows.push({
                            id: `collab-${row.id}`,
                            kind: "collaboration",
                            since: row.updated_at || row.created_at,
                            ageing: row.ageing,
                            primary: row.creator?.name || "Creator",
                            secondary: [row.campaign?.title, row.brand_name]
                                .filter(Boolean)
                                .join(" · "),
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
            stillWaiting.sort(
                (a, b) => new Date(a.updated_at || 0) - new Date(b.updated_at || 0),
            );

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

    const approve = useCallback((item) => {
        const { kind: k, raw } = item;
        if (k === "brand") {
            return run(item, () => api.post(`/admin/brands/${raw.user_id}/verify`), "Brand verified");
        }
        if (k === "creator") {
            return run(
                item,
                () => api.post(`/admin/creators/${raw.user_id}/approve`),
                "Creator verified",
            );
        }
        if (k === "campaign") {
            return run(
                item,
                () => api.post(`/admin/campaigns/${raw.id}/approve`),
                "Campaign approved — it's live",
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
                    "This asserts the money already left the bank — it doesn't move it. The collaboration closes and the creator is told.",
                reasonLabel: "Note",
                placeholder: "e.g. Paid in the 4pm batch",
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
                        placeholder: "UTR or transaction id",
                        required: true,
                    },
                    {
                        name: "tds_amount",
                        label: "TDS withheld",
                        type: "number",
                        hint: "Leave blank if none applies. The platform records what you enter — it doesn't work the rate out.",
                        placeholder: "e.g. 800",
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
                        "Payout recorded — collaboration closed",
                    ),
            });
        }
        return undefined;
    }, [run]);

    const reject = useCallback((item) => {
        const { kind: k, raw } = item;
        const config = {
            brand: {
                kicker: "Reject brand",
                title: `Reject ${raw.business_name || "this brand"}?`,
                description:
                    "They're told why, any briefs of theirs waiting for review go back to draft, and they can't submit until we verify them.",
                confirmLabel: "Reject brand",
                request: (body) => api.post(`/admin/brands/${raw.user_id}/reject`, body),
                success: "Brand rejected",
            },
            creator: {
                kicker: "Reject creator",
                title: `Reject ${raw.name || "this creator"}?`,
                description: "They're told why, and briefs stay closed to them until we approve.",
                confirmLabel: "Reject creator",
                request: (body) => api.post(`/admin/creators/${raw.user_id}/reject`, body),
                success: "Creator rejected",
            },
            campaign: {
                kicker: "Send back",
                title: `Send “${raw.title}” back?`,
                description:
                    "It returns to the brand as a draft with your reason attached, so they can fix it and resubmit.",
                confirmLabel: "Send back",
                request: (body) => api.post(`/admin/campaigns/${raw.id}/reject`, body),
                success: "Sent back to the brand",
            },
            collaboration: {
                kicker: "End collaboration",
                title: "Cancel this collaboration?",
                description:
                    "The creator is told, and any pending payout is voided. Use Revert instead if you only need to redo the last step.",
                confirmLabel: "Cancel collaboration",
                request: (body) => api.post(`/admin/collaborations/${raw.id}/cancel`, body),
                success: "Collaboration cancelled",
            },
        }[k];
        if (!config) return;
        setConfirm({
            item,
            destructive: true,
            placeholder: "What should they know?",
            ...config,
            onSubmit: (body) => run(item, () => config.request(body), config.success),
        });
    }, [run]);

    const revert = useCallback((item) => {
        const { raw } = item;
        setConfirm({
            item,
            kicker: "Step back",
            title: `Move back to ${(raw.state || "").replace(/_/g, " ")}'s previous step?`,
            description:
                "The collaboration goes back one state so the last step can be redone. A pending payout is voided and recreated when you move forward again.",
            confirmLabel: "Revert one step",
            placeholder: "e.g. Agreed the wrong fee",
            onSubmit: (body) =>
                run(item, () => api.post(`/admin/collaborations/${raw.id}/revert`, body), "Stepped back"),
        });
    }, [run]);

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

    /**
     * The columns.
     *
     * The queue is already ordered by what it costs to leave a thing — money,
     * then a creator waiting on a reply, then stalled work, then people who
     * cannot start. That order is the screen's argument, so it is the default
     * sort and the "Priority" column is what expresses it; sorting by age is
     * still one click away when the question is "what is oldest".
     */
    const columns = useMemo(
        () => [
            {
                key: "kind",
                mobile: "meta",
                header: "Kind",
                sortable: true,
                width: "w-40",
                value: (i) => KIND_META[i.kind].band,
                cell: (i) => {
                    const meta = KIND_META[i.kind];
                    return (
                        <span
                            data-testid={IDS.rowKind(i.id)}
                            className="inline-flex items-center gap-2 whitespace-nowrap text-muted-foreground"
                        >
                            <meta.Icon className="h-3.5 w-3.5 shrink-0" />
                            {meta.label}
                        </span>
                    );
                },
            },
            {
                key: "primary",
                mobile: "primary",
                header: "Waiting on you",
                sortable: true,
                value: (i) => String(i.primary || ""),
                cell: (i) => (
                    <span className="flex min-w-0 flex-col">
                        <span data-testid={IDS.rowPrimary(i.id)} className="truncate">
                            {i.primary}
                        </span>
                        {/* The note is why this row is not simply "approve" —
                            a blocked campaign, a re-check, briefs queued behind
                            a brand. It belongs on the row, not in a panel
                            somebody has to open to find out. */}
                        {i.note && (
                            <span className={`truncate ${TEXT.meta} text-primary-ink`}>{i.note}</span>
                        )}
                    </span>
                ),
            },
            {
                key: "secondary",
                header: "Detail",
                hideBelow: true,
                cell: (i) => (
                    <span
                        data-testid={IDS.rowSecondary(i.id)}
                        className="block truncate text-muted-foreground"
                    >
                        {i.secondary}
                    </span>
                ),
            },
            {
                key: "state",
                mobile: "meta",
                header: "State",
                width: "w-36",
                hideBelow: true,
                cell: (i) => (i.state ? <StatusTag state={i.state} /> : null),
            },
            {
                key: "since",
                mobile: "meta",
                header: "Age",
                sortable: true,
                numeric: true,
                width: "w-28",
                // **How much of its allowance this row has used**, which is
                // the only figure that compares two different targets: 1.0 is
                // exactly at the target, 5.0 is five times over. A payment
                // eight days into a seven-day target has used 1.14; a campaign
                // review five days into a one-day target has used 5.0, and it
                // is the one to look at first. Sorting the raw age puts them
                // the other way round.
                //
                // **One scale, not two.** The first version returned
                // `1e12 + overdueHours` for overdue rows and a millisecond
                // timestamp for the rest — and a timestamp is ~1.76e12, so
                // every un-overdue row outranked every overdue one. Rows with
                // no target cannot be measured against one, so they sort below
                // everything that has one, ordered among themselves by age.
                value: (i) => {
                    const a = i.ageing;
                    if (a?.sla_hours) return a.hours / a.sla_hours;
                    const hours = (Date.now() - new Date(i.since || 0).getTime()) / 3600000;
                    return Number.isFinite(hours) ? -1 / (hours + 1) : null;
                },
                cell: (i) =>
                    // **The server's verdict, against the SLA an admin set.**
                    // This used to be a flat 48 hours in the browser, which
                    // disagreed with every one of the nine real targets — it
                    // called a payment overdue on day three of seven and a
                    // campaign review fine on day two of one.
                    i.ageing ? (
                        <AgeBadge ageing={i.ageing} testid={IDS.rowAge(i.id)} />
                    ) : (
                        <span data-testid={IDS.rowAge(i.id)} className="whitespace-nowrap">
                            <TimeAgo iso={i.since} />
                        </span>
                    ),
            },
            {
                key: "decision",
                mobile: "action",
                header: "",
                width: "w-44",
                cell: (i) => (
                    <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        {i.kind === "question" ? (
                            // Not an approve/reject: the reply box lives on the
                            // campaign page's threads panel, one click away.
                            <Link
                                to={i.link}
                                data-testid={IDS.row(i.id) + "-answer"}
                                className={`inline-flex items-center gap-1 whitespace-nowrap rounded border border-primary/40 bg-primary/10 px-2 py-0.5 ${TEXT.meta} text-primary-ink ${CALM} hover:bg-primary/20 ${FOCUS}`}
                            >
                                Answer
                                <ArrowRight className="h-3 w-3" />
                            </Link>
                        ) : (
                            <>
                                {i.kind !== "payment" && (
                                    <RowButton
                                        tone="bad"
                                        disabled={busyId === i.id}
                                        onClick={() => reject(i)}
                                        testid={IDS.rowSecondaryAction(i.id)}
                                    >
                                        {i.kind === "collaboration" ? "Cancel" : "Reject"}
                                    </RowButton>
                                )}
                                <RowButton
                                    tone="primary"
                                    disabled={busyId === i.id || i.blocked}
                                    onClick={() => approve(i)}
                                    testid={IDS.rowPrimaryAction(i.id)}
                                    title={i.blocked ? "Verify the brand first" : undefined}
                                >
                                    {nextLabelFor(i)}
                                </RowButton>
                            </>
                        )}
                    </span>
                ),
            },
        ],
        [approve, reject, busyId],
    );

    const rows = useMemo(() => sortRows(visible, columns, sort), [visible, columns, sort]);
    const peek = useMemo(() => rows.find((i) => i.id === peekId) || null, [rows, peekId]);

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

    return (
        <section data-testid={IDS.section}>
            {/* **Above the queue, not in it.** A suspension is a decision
                about a creator who works across every brand rather than a row
                somebody approves, so it does not belong among the rows — and
                it is admin's rather than a scoped console's for the same
                reason the two creator queues are. It renders nothing when
                nobody is over the line. */}
            {allAccess && <SuspensionPrompts data={suspensions} />}

            <header className="mb-3">
                <h1 className={TEXT.heading}>
                    {total === 0 && items ? "Nothing waiting on you." : "Waiting on you"}
                </h1>
                <p data-testid={IDS.count} className={`${TEXT.meta} text-muted-foreground`}>
                    {items ? `${rows.length} of ${total} · most costly first` : "Loading…"}
                </p>
            </header>

            {items && total > 0 && (
                <div
                    data-testid={IDS.stats}
                    className={`mb-section flex flex-wrap items-center gap-1.5 ${PANEL} ${DENSITY.row}`}
                >
                    <KindChip
                        on={!kind}
                        onClick={clearKind}
                        testid={IDS.filter("all")}
                        label={`All ${total}`}
                    />
                    {KINDS.filter((k) => counts[k] > 0).map((k) => (
                        <KindChip
                            key={k}
                            on={kind === k}
                            onClick={() => setKind(kind === k ? "" : k)}
                            testid={IDS.filter(k)}
                            Icon={KIND_META[k].Icon}
                            label={`${KIND_META[k].label} ${counts[k]}`}
                        />
                    ))}
                </div>
            )}

            <DataTable
                columns={columns}
                rows={rows}
                rowKey={(i) => i.id}
                rowTestId={(i) => IDS.row(i.id)}
                // The rollback, made visible. A row that failed comes back
                // tinted for `ROLLBACK_FLASH_MS` — destructive rather than
                // ember, because ember is the primary action in this console
                // and a row wearing it reads as something to press.
                rowClass={(i) =>
                    failed[i.id] ? "bg-destructive/10 ring-1 ring-inset ring-destructive/40" : ""
                }
                settleKey={kind || "all"}
                sort={sort}
                onSortChange={(s) => patch({ sort: s })}
                focused={focused}
                onFocus={setFocused}
                onOpen={openPeek}
                loading={!items}
                scrollRef={scrollRef}
                testid={IDS.list}
                empty={
                    <ListEmptyState
                        Icon={CheckCircle2}
                        testid={IDS.empty}
                        filtered={Boolean(kind)}
                        onClearFilters={clearKind}
                        emptyTitle="Inbox zero."
                        emptyBody="Nothing is waiting on a decision from you."
                        filteredTitle="Nothing of that kind is waiting."
                        filteredBody="Clear the filter to see the rest of the queue."
                        clearLabel="Show everything"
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
                        {showWaiting ? "Hide" : "Show"} {waiting.length} in flight, waiting on
                        somebody else
                    </button>

                    {showWaiting && (
                        <ul
                            data-testid={IDS.waitingList}
                            className={`mt-2 divide-y divide-divider ${PANEL}`}
                        >
                            {waiting.map((row) => (
                                <li
                                    key={row.id}
                                    className={`flex items-center justify-between gap-4 ${DENSITY.cell} ${ROW_H}`}
                                >
                                    <span className="min-w-0">
                                        <span className={`block truncate ${TEXT.body}`}>
                                            {row.creator?.name || "Creator"}
                                        </span>
                                        <span className={`block truncate ${TEXT.meta} text-muted-foreground`}>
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

            <PeekPanel
                open={Boolean(peek)}
                onOpenChange={(o) => !o && setPeekId(null)}
                title={peek ? String(peek.primary) : "Waiting"}
                subtitle={peek?.secondary}
                href={peek?.link}
                actions={
                    peek && peek.kind !== "question" ? (
                        <>
                            {(peek.kind === "collaboration" || peek.kind === "payment") && (
                                <PeekButton
                                    disabled={busyId === peek.id}
                                    onClick={() => revert(peek)}
                                    testid={ADMIN_PEEK.action("revert")}
                                >
                                    <Undo2 className="h-3.5 w-3.5" />
                                    Revert
                                </PeekButton>
                            )}
                            {peek.kind !== "payment" && (
                                <PeekButton
                                    tone="bad"
                                    disabled={busyId === peek.id}
                                    onClick={() => reject(peek)}
                                    testid={ADMIN_PEEK.action("reject")}
                                >
                                    <XCircle className="h-3.5 w-3.5" />
                                    {peek.kind === "collaboration" ? "Cancel" : "Reject"}
                                </PeekButton>
                            )}
                            <PeekButton
                                tone="primary"
                                disabled={busyId === peek.id || peek.blocked}
                                onClick={() => approve(peek)}
                                testid={ADMIN_PEEK.action("approve")}
                            >
                                {peek.kind === "payment" ? (
                                    <IndianRupee className="h-3.5 w-3.5" />
                                ) : (
                                    <ArrowRight className="h-3.5 w-3.5" />
                                )}
                                {nextLabelFor(peek)}
                            </PeekButton>
                        </>
                    ) : null
                }
            >
                {peek && (
                    <div>
                        <PeekField label="Kind">{KIND_META[peek.kind].label}</PeekField>
                        {peek.state && (
                            <PeekField label="State">
                                <StatusTag state={peek.state} chip />
                            </PeekField>
                        )}
                        <PeekField label="Waiting">
                            {peek.ageing ? (
                                <AgeBadge ageing={peek.ageing} />
                            ) : (
                                <TimeAgo iso={peek.since} />
                            )}
                        </PeekField>
                        <PeekField label="Detail">{peek.secondary}</PeekField>
                        {peek.note && (
                            <p className={`mt-3 rounded border border-primary/25 bg-primary/5 p-3 ${TEXT.body} text-primary-ink`}>
                                {peek.note}
                            </p>
                        )}
                    </div>
                )}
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

/** What the primary action on this row is actually called. */
function nextLabelFor(item) {
    if (item.kind === "collaboration") {
        return ADVANCE_VERB[item.raw.next_state] || "Move forward";
    }
    return item.kind === "payment" ? "Record payout" : "Approve";
}

/** One kind of thing, and how many of them are waiting. */
function KindChip({ on, onClick, testid, Icon, label }) {
    return (
        <button
            type="button"
            aria-pressed={on}
            onClick={onClick}
            data-testid={testid}
            className={
                `inline-flex h-7 items-center gap-1.5 rounded border px-2 ${TEXT.meta} ${CALM} ${FOCUS} ` +
                (on
                    ? "border-primary bg-primary/10 text-primary-ink"
                    : "border-border text-muted-foreground hover:border-tint/25 hover:text-foreground")
            }
        >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {label}
        </button>
    );
}
