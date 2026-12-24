// The three review queues: creators, campaigns, brands.
//
// Same shape each time — a table of things waiting, each opening a panel with
// whatever you need to make the call, with approve and reject on the row and in
// the panel, and on the A and R keys. They are separate
// tabs rather than one list because the three decisions need different things
// in front of you: a creator's Instagram, a campaign's brief, a brand's
// paperwork.
//
// Approving is one tap. Rejecting always opens a dialog and always requires a
// reason, because the person on the other end is told what it said — and that
// stays true of the A and R keys, which reach these same two handlers.
//
// **The expanding card became a row and a panel.** A queue is worked one item
// at a time: read, decide, next. Expanding in place pushed everything below it
// down, so the next row was never where it had just been; the panel opens
// beside the list and leaves the queue exactly where it was.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import { ADMIN_PEEK, ADMIN_REVIEWS as IDS, BULK, TRUST } from "@/constants/testIds";
import { Button } from "@/components/ui/button";
import { ListEmptyState } from "@/components/data/DenseView";
import { ConfirmDialog } from "./dialogs";
import { useOptimisticList } from "./useOptimistic";
import DataTable, { sortRows } from "./console/DataTable";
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
import { TEXT } from "./console/tokens";
import useListState from "./console/useListState";
import useTableKeys from "./console/useTableKeys";
import { PageHead, SortSelect } from "./shared";

const DEFAULTS = { sort: { key: "since", dir: "asc" } };

/**
 * One review queue. The three tabs differ only in what they fetch, what each
 * row says, and what the two buttons call — so that is all `config` carries.
 */
function ReviewQueue({ config, onChanged }) {
    const { rows: raw, setRows, removeOptimistically, isBusy } = useOptimisticList(null);
    const [confirm, setConfirm] = useState(null);
    // Ids ticked for a bulk decision. A Set because the only two
    // questions asked of it are "is this one in" and "how many".
    const [selected, setSelected] = useState(new Set());
    const [bulk, setBulk] = useState(null);
    const [bulkBusy, setBulkBusy] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [focused, setFocused] = useState(-1);
    const [peekId, setPeekId] = useState(null);
    // The queues carry no filters, but sort and scroll are worth keeping
    // across a trip to somebody's page and back.
    const { state, patch, scrollRef } = useListState(`reviews:${config.kind}`, DEFAULTS);
    const { sort } = state;

    const load = useCallback(async () => {
        setRows(null);
        try {
            const { data } = await api.get(config.endpoint);
            setRows(config.filter ? data.filter(config.filter) : data);
        } catch (e) {
            notifyError(e);
            setRows([]);
        }
    }, [config, setRows]);

    useEffect(() => {
        load();
    }, [load]);

    /**
     * The primary action for one row, which is not always "approve".
     *
     * **A queue can hold rows whose approve cannot succeed.** The campaign
     * queue returns two kinds: a brief awaiting a decision, and a trusted
     * brand's brief that is *already live* and awaiting a look. Approve
     * writes with `status == pending_review` as its precondition, so on the
     * second kind it answered 409 "This just moved — reload and try again" —
     * a refusal that describes a race that did not happen and sends somebody
     * to reload a list that was never stale.
     *
     * `config.altPrimary(row)` returns the action that *can* succeed, or null
     * for an ordinary row. Offering approve and letting the server refuse is
     * the thing this replaces, so there is no row where both are drawn.
     */
    const primaryFor = useCallback(
        (row) => (row ? config.altPrimary?.(row) || null : null),
        [config],
    );

    const approve = useCallback(
        (row) => {
            if (!row) return;
            const alt = primaryFor(row);
            setPeekId(null);
            removeOptimistically(
                config.idOf(row),
                () => api.post(alt ? alt.path : config.approvePath(row)),
                {
                    successMessage: alt ? alt.message : config.approvedMessage(row),
                    onDone: () => onChanged?.(),
                },
            );
        },
        [config, onChanged, removeOptimistically, primaryFor],
    );

    const reject = useCallback(
        (row) => {
            if (!row) return;
            const id = config.idOf(row);
            setConfirm({
                row,
                onSubmit: async (body) => {
                    setSubmitting(true);
                    const ok = await removeOptimistically(
                        id,
                        () => api.post(config.rejectPath(row), body),
                        {
                            successMessage: config.rejectedMessage(row),
                            onDone: () => onChanged?.(),
                        },
                    );
                    setSubmitting(false);
                    if (ok) {
                        setConfirm(null);
                        setPeekId(null);
                    }
                },
            });
        },
        [config, onChanged, removeOptimistically],
    );

    const sorts = useMemo(
        () => [
            {
                key: "since",
                header: "Longest wait",
                sortable: true,
                value: (r) => new Date(config.since(r) || 0).getTime() || null,
            },
            {
                key: "primary",
                header: "Name",
                sortable: true,
                value: (r) => String(config.primary(r) || ""),
            },
        ],
        [config],
    );

    const rows = useMemo(() => sortRows(raw || [], sorts, sort), [raw, sorts, sort]);

    // **Cleared whenever the list changes.** A selection that survives a
    // reload is a set of ids that may no longer be on screen, and acting on
    // one of those is the bulk version of pressing a button you cannot see.
    useEffect(() => {
        setSelected(new Set());
    }, [raw]);
    const pair = usePair();
    const peek = useMemo(
        () => rows.find((r) => config.idOf(r) === peekId) || (pair ? rows[0] : null) || null,
        [rows, peekId, pair, config],
    );

    const openPeek = useCallback(
        (i) => {
            setFocused(i);
            setPeekId(rows[i] ? config.idOf(rows[i]) : null);
        },
        [rows, config],
    );

    useTableKeys({
        count: rows.length,
        focused,
        setFocused,
        onOpen: openPeek,
        onApprove: (i) => approve(rows[i]),
        onReject: (i) => reject(rows[i]),
        onEscape: () => (peekId ? setPeekId(null) : setFocused(-1)),
        enabled: !confirm,
    });

    /**
     * Send the batch, then reload rather than patching the list.
     *
     * **Partial success is the normal case, not an error.** A row that moved
     * since the list was drawn comes back in `failed` and the rest still went
     * through; reporting "it failed" over one stale row would be a lie about
     * forty-nine real decisions.
     */
    /**
     * Which of the ticked rows this batch may actually be sent for.
     *
     * **A row whose approve cannot succeed is excluded from approving, not
     * from selecting.** `POST /admin/bulk/campaigns` loops the real handler,
     * so an auto-published brief in an approve batch comes back in `failed`
     * with the same 409 the single row gave — forty-nine real decisions
     * reported beside a refusal that was predictable before it was sent.
     * Rejecting them in bulk is a different matter and stays allowed: pulling
     * live briefs off the feed together is a real thing to want.
     */
    const approvableIds = useMemo(
        () =>
            [...selected].filter((id) => {
                const row = (raw || []).find((r) => config.idOf(r) === id);
                return !(row && primaryFor(row));
            }),
        [selected, raw, config, primaryFor],
    );

    const bulkIds = bulk === "approve" ? approvableIds : [...selected];
    const bulkSkipped = selected.size - approvableIds.length;

    const runBulk = async (body) => {
        setBulkBusy(true);
        try {
            const { data } = await api.post(`/admin/bulk/${config.bulkKind}`, {
                ids: bulkIds,
                action: bulk,
                reason: (body?.reason || "").trim() || null,
            });
            const done = data.done?.length || 0;
            const failed = data.failed?.length || 0;
            notifySuccess(
                failed
                    ? `${done} done, ${failed} couldn't be — ${data.failed[0].error}`
                    : `${done} ${bulk === "approve" ? "approved" : "rejected"}`,
            );
            setSelected(new Set());
            setBulk(null);
            await load();
            onChanged?.();
        } catch (err) {
            notifyError(err, { fallback: "That batch couldn't be sent." });
        } finally {
            setBulkBusy(false);
        }
    };

    const count = raw?.length ?? 0;
    const id = peek && config.idOf(peek);
    const alt = primaryFor(peek);

    const answers = peek && (
        <>
            <DecisionButton
                disabled={isBusy(id)}
                onClick={() => reject(peek)}
                data-testid={IDS.reject(id)}
            >
                {alt?.rejectLabel || config.rejectLabel}
            </DecisionButton>
            <DecisionButton
                loud
                disabled={isBusy(id)}
                onClick={() => approve(peek)}
                data-testid={alt ? alt.testid(id) : IDS.approve(id)}
            >
                {alt ? alt.label : config.approveLabel}
            </DecisionButton>
        </>
    );

    const detail = peek && {
        testid: IDS.detail(id),
        detail: { ...detailOf(config.decision, peek), ...config.extra?.(peek) },
        note: config.noteFor?.(peek),
    };

    return (
        <section data-testid={IDS.section(config.kind)}>
            <PageHead title={count === 0 && raw ? config.clearTitle : config.title}>
                {count > 1 && (
                    <SortSelect
                        sorts={sorts}
                        value={sort}
                        onChange={(s) => patch({ sort: s })}
                        testid={IDS.sort(config.kind)}
                    />
                )}
            </PageHead>

            {/* **Only when something is picked.** A permanently visible bulk
                bar is chrome above every queue for the one visit in ten where
                it is used, and it pushes the rows down on a phone. */}
            {config.bulkKind && selected.size > 0 && (
                <div
                    data-testid={BULK.bar}
                    className="app-card mb-4 flex flex-wrap items-center gap-2.5 !p-3 !pl-6"
                >
                    <span className="mr-2 text-body font-semibold">{selected.size} selected</span>
                    {/* **Disabled rather than absent, with the reason in the
                        title.** The bar itself is absent until something is
                        picked, which is the rule for chrome; this button has
                        been picked *for* and cannot run, so vanishing it would
                        read as the bar being broken. */}
                    <Button
                        onClick={() => setBulk("approve")}
                        disabled={approvableIds.length === 0}
                        title={
                            approvableIds.length === 0
                                ? "Everything selected is already live and awaiting a spot check — clear those one at a time."
                                : undefined
                        }
                        data-testid={BULK.approve}
                    >
                        {config.approveLabel}
                        {approvableIds.length === selected.size
                            ? " all"
                            : ` ${approvableIds.length}`}
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => setBulk("reject")}
                        data-testid={BULK.reject}
                    >
                        {config.rejectLabel} all
                    </Button>
                    <button
                        type="button"
                        onClick={() => setSelected(new Set())}
                        className={`${TEXT.meta} text-muted-foreground underline-offset-4 hover:underline`}
                    >
                        Clear
                    </button>
                    <button
                        type="button"
                        data-testid={BULK.selectAll}
                        onClick={() => setSelected(new Set(rows.map(config.idOf)))}
                        className={`${TEXT.meta} text-muted-foreground underline-offset-4 hover:underline`}
                    >
                        Select all {rows.length}
                    </button>
                </div>
            )}

            <ListDetail
                testid={ADMIN_PEEK.beside}
                detail={
                    pair && peek ? (
                        <DecisionDetail
                            {...detail}
                            href={config.href(peek)}
                            hrefId={IDS.open(id)}
                            actions={answers}
                        />
                    ) : null
                }
            >
                <DataTable
                    columns={sorts}
                    rows={rows}
                    rowKey={(r) => config.idOf(r)}
                    rowTestId={(r) => IDS.row(config.idOf(r))}
                    sort={sort}
                    focused={focused}
                    onFocus={setFocused}
                    onOpen={openPeek}
                    loading={!raw}
                    scrollRef={scrollRef}
                    testid={IDS.list(config.kind)}
                    selectedKey={pair ? id : undefined}
                    card={(r, { selected: isOpen }) => {
                        const rowId = config.idOf(r);
                        return (
                            <DecisionRow
                                kind={config.decision}
                                title={config.primary(r)}
                                sub={config.secondary(r)}
                                wait={waited(r.ageing, config.since(r))}
                                late={Boolean(r.ageing?.overdue)}
                                selected={isOpen}
                                // Marks only the row that is not what the queue
                                // implies: the one somebody would otherwise
                                // approve by reflex.
                                badge={config.rowBadge?.(r)}
                                before={
                                    config.bulkKind && (
                                        // The label is the target, so a thumb
                                        // that misses the box still ticks it.
                                        <label
                                            onClick={(e) => e.stopPropagation()}
                                            className="-my-3 -mr-2 grid h-11 w-9 flex-none cursor-pointer place-items-center"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={selected.has(rowId)}
                                                aria-label={`Select ${config.primary(r)}`}
                                                data-testid={BULK.select(rowId)}
                                                onChange={(e) => {
                                                    const next = new Set(selected);
                                                    if (e.target.checked) next.add(rowId);
                                                    else next.delete(rowId);
                                                    setSelected(next);
                                                }}
                                                className="h-5 w-5 accent-primary"
                                            />
                                        </label>
                                    )
                                }
                            />
                        );
                    }}
                    empty={
                        <ListEmptyState
                            Icon={CheckCircle2}
                            testid={IDS.empty(config.kind)}
                            filtered={false}
                            emptyTitle={config.clearTitle}
                            emptyBody={config.emptyText}
                        />
                    }
                />
            </ListDetail>

            {/* Where there is no room beside the list, the same detail opens
                over it. */}
            <PeekPanel
                open={!pair && Boolean(peekId && peek)}
                onOpenChange={(o) => !o && setPeekId(null)}
                title={peek ? String(config.primary(peek)) : "Review"}
                href={peek ? config.href(peek) : undefined}
                actions={answers}
                flush
            >
                {peek && <DecisionDetail {...detail} over />}
            </PeekPanel>

            {/* **The summary is the point of the confirmation.** "Are you
                sure?" over fifty records is a question nobody can answer;
                naming the number and the outcome is. The reason is required
                on a rejection, exactly as it is one at a time, and everybody
                in the batch is told the same one. */}
            <ConfirmDialog
                open={Boolean(bulk)}
                onOpenChange={(v) => !v && setBulk(null)}
                submitting={bulkBusy}
                destructive={bulk === "reject"}
                kicker={bulk === "reject" ? config.rejectKicker : "Confirm"}
                title={
                    bulk === "reject"
                        ? `${config.rejectLabel} ${selected.size}?`
                        : `${config.approveLabel} ${bulkIds.length}?`
                }
                description={
                    bulk === "reject"
                        ? `All ${selected.size} are told the same reason, and each decision is recorded separately.`
                        : // **The skipped ones are named, not silently dropped.**
                          // Ticking six and being told six went through when
                          // four did is the shape of this that costs somebody
                          // an afternoon of believing the queue is clear.
                          [
                              `All ${bulkIds.length} go through one at a time, each one recorded and each person told.`,
                              bulkSkipped
                                  ? `${bulkSkipped} of the ${selected.size} selected ${
                                        bulkSkipped === 1 ? "is" : "are"
                                    } already live and awaiting a spot check — ${
                                        bulkSkipped === 1 ? "it is" : "they are"
                                    } left out, because approving ${
                                        bulkSkipped === 1 ? "it" : "them"
                                    } is not a thing that can happen. Clear ${
                                        bulkSkipped === 1 ? "it" : "them"
                                    } one at a time.`
                                  : null,
                          ]
                              .filter(Boolean)
                              .join(" ")
                }
                requireReason={bulk === "reject"}
                placeholder="What should they all know?"
                confirmLabel={bulk === "reject" ? config.rejectLabel : config.approveLabel}
                onSubmit={runBulk}
            />

            <ConfirmDialog
                open={Boolean(confirm)}
                onOpenChange={(v) => !v && setConfirm(null)}
                submitting={submitting}
                destructive
                kicker={config.rejectKicker}
                title={confirm ? config.rejectTitle(confirm.row) : ""}
                // **A string on two queues and a function on the third.** What
                // rejecting *does* depends on the row where one queue holds
                // two kinds: sending a draft back to its brand and pulling a
                // brief creators can currently see are not the same warning.
                description={
                    typeof config.rejectDescription === "function"
                        ? config.rejectDescription(confirm?.row)
                        : config.rejectDescription
                }
                placeholder="What should they know?"
                confirmLabel={config.rejectLabel}
                onSubmit={(body) => confirm?.onSubmit(body)}
            />
        </section>
    );
}

// --- Creators ---------------------------------------------------------------

export function CreatorReviews({ onChanged }) {
    return (
        <ReviewQueue
            onChanged={onChanged}
            config={{
                kind: "creators",
                decision: "creator",
                bulkKind: "creators",
                endpoint: "/admin/creators/pending",
                title: "New creators",
                clearTitle: "No new creators",
                emptyText: "Every creator who finished signing up has an answer.",
                idOf: (r) => r.user_id,
                // **Where the whole record is.** A queue row is a summary and
                // a peek is a preview; neither carries everything a decision
                // needs, and an admin who could only see the preview was
                // approving on a fraction of what we hold.
                href: (r) => `/admin/creators/${r.user_id}`,
                since: (r) => r.created_at,
                primary: (r) => r.name || "Unnamed creator",
                secondary: () => "New creator",
                // You cannot check a creator without looking at their feed.
                extra: (r) => ({ link: instagramLink(r, IDS.instagram(r.user_id)) }),
                approveLabel: "Verify",
                rejectLabel: "Turn down",
                approvePath: (r) => `/admin/creators/${r.user_id}/approve`,
                rejectPath: (r) => `/admin/creators/${r.user_id}/reject`,
                approvedMessage: (r) => `${r.name || "Creator"} verified`,
                rejectedMessage: (r) => `${r.name || "Creator"} rejected`,
                rejectKicker: "Turn down creator",
                rejectTitle: (r) => `Turn down ${r.name || "this creator"}?`,
                rejectDescription:
                    "They're told why, and campaigns stay closed to them until we approve. They can fix their profile and come back.",
            }}
        />
    );
}

// --- Campaigns --------------------------------------------------------------

export function CampaignReviews({ onChanged }) {
    return (
        <ReviewQueue
            onChanged={onChanged}
            config={{
                kind: "campaigns",
                decision: "campaign",
                bulkKind: "campaigns",
                endpoint: "/admin/campaigns/pending",
                title: "Campaigns to check",
                clearTitle: "No campaigns to check",
                emptyText: "Nothing submitted for review.",
                idOf: (r) => r.id,
                href: (r) => `/admin/campaigns/${r.id}`,
                since: (r) => r.submitted_for_review_at || r.created_at,
                primary: (r) => r.title,
                secondary: (r) =>
                    `${r.auto_published ? "Already live, from" : "Campaign from"} ${
                        r.brand_name || "a brand"
                    }`,
                // What changes the answer, said above the brief.
                noteFor: (r) =>
                    r.auto_published
                        ? "This brand's campaigns go live on their own. Nobody has read this one yet."
                        : r.brand_verified
                          ? null
                          : "Verify the brand first, then this can go live",
                // **Two kinds of row, so the badge has to read the row.** It
                // was hardcoded to `pending_review`, which labelled a brief
                // that creators could already see "Pending review" — the one
                // word for it that is false.
                rowBadge: (r) =>
                    r.auto_published ? (
                        <span
                            data-testid={TRUST.autoBadge(r.id)}
                            className="flex-none"
                            title="This brand publishes on submission. The brief is live; this is the read after the fact."
                        >
                            <StatusTag state="open" label="Live" chip />
                        </span>
                    ) : null,
                // **The action that can succeed on an auto-published row.**
                // Approve's write precondition is `status == pending_review`,
                // which these do not have and never will: they are live. So
                // approve is not offered on them at all — see `primaryFor` in
                // `ReviewQueue` for why offering it and letting the server
                // refuse is the thing this replaces.
                altPrimary: (r) =>
                    r.auto_published
                        ? {
                              label: "Looks fine",
                              path: `/admin/campaigns/${r.id}/spot-check`,
                              message: `“${r.title}” spot-checked`,
                              testid: TRUST.spotCheck,
                              // Reject still works and is the right door, but
                              // on this row it does something different from
                              // what "Send back" means on the others: it takes
                              // a brief off the feed that creators can see now.
                              rejectLabel: "Pull it down",
                          }
                        : null,
                approveLabel: "Approve and publish",
                rejectLabel: "Send back",
                approvePath: (r) => `/admin/campaigns/${r.id}/approve`,
                rejectPath: (r) => `/admin/campaigns/${r.id}/reject`,
                approvedMessage: (r) => `“${r.title}” is live`,
                rejectedMessage: (r) => `“${r.title}” sent back to the brand`,
                rejectKicker: "Send back",
                rejectTitle: (r) =>
                    r?.auto_published
                        ? `Pull “${r.title}” off the feed?`
                        : `Send “${r.title}” back?`,
                rejectDescription: (r) =>
                    r?.auto_published
                        ? // Said plainly, because this is the one row where
                          // the button's ordinary meaning understates it:
                          // creators can see this brief right now, and some
                          // may already have pitched on it.
                          "This campaign is live. Pulling it down takes it off the feed and returns it to the brand as a draft with your reason attached. Anyone looking at it will stop seeing it."
                        : "It returns to the brand as a draft with your reason attached, so they can fix it and submit again.",
            }}
        />
    );
}

// --- Brands -----------------------------------------------------------------

export function BrandReviews({ onChanged }) {
    return (
        <ReviewQueue
            onChanged={onChanged}
            config={{
                kind: "brands",
                decision: "brand",
                bulkKind: "brands",
                endpoint: "/admin/brands/pending",
                // Somebody we already refused is not waiting on us.
                filter: (r) => r.verification_state !== "rejected",
                title: "New brands",
                clearTitle: "No new brands",
                emptyText: "Every brand that signed up has an answer.",
                idOf: (r) => r.user_id,
                // The GST number, the registered address and the documents
                // themselves all live on the brand's page. Deciding without
                // them is deciding on the business name alone, which is what
                // this queue used to make an admin do.
                href: (r) => `/admin/brands/${r.user_id}`,
                since: (r) => r.signed_up_at || r.created_at,
                primary: (r) => r.business_name || r.name || "Unnamed brand",
                secondary: () => "New brand",
                noteFor: (r) =>
                    r.campaigns_awaiting_review > 0
                        ? "Their campaigns cannot go live until you verify them"
                        : null,
                approveLabel: "Verify",
                rejectLabel: "Turn down",
                approvePath: (r) => `/admin/brands/${r.user_id}/verify`,
                rejectPath: (r) => `/admin/brands/${r.user_id}/reject`,
                approvedMessage: (r) => `${r.business_name || "Brand"} verified`,
                rejectedMessage: (r) => `${r.business_name || "Brand"} rejected`,
                rejectKicker: "Turn down brand",
                rejectTitle: (r) => `Turn down ${r.business_name || "this brand"}?`,
                rejectDescription:
                    "They're told why, and any campaigns of theirs waiting for review go back to draft. They can fix it and reapply.",
            }}
        />
    );
}
