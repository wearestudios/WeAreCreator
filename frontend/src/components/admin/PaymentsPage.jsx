// Every payment: what creators are owed, what they were paid, and what brands
// owe us.
//
// Payments used to be reachable one at a time, through a queue or a
// collaboration's own page, so "what is outstanding" was a figure with no
// list behind it.
import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { formatRupees } from "@/lib/compensation";
import { downloadCsv } from "@/lib/download";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { dayKey, formatDate } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_PAYMENTS as IDS } from "@/constants/testIds";
import { ConfirmDialog } from "./dialogs";
import { CreatorAvatar, PageHead, PillTabs } from "./shared";
import BrandFilter, { CampaignFilter, usePicked } from "./console/BrandFilter";
import { DueLine } from "./console/OverviewBands";
import { CALM, FOCUS } from "./console/tokens";
import { useLatest } from "@/lib/useLatest";

const TABS = ["due", "paid", "from_brands"];
const shortDate = (iso) => formatDate(iso, { day: "numeric", year: undefined });
const plural = (n) => `${n} ${n === 1 ? "payment" : "payments"}`;

function Tile({ id, label, amount, note, onClick }) {
    return (
        <button
            type="button"
            onClick={onClick}
            data-testid={IDS.tile(id)}
            className={`app-card flex min-w-0 flex-col text-left ${CALM} ${FOCUS}`}
        >
            <span className="text-body-lg font-semibold">{label}</span>
            <span className="app-figure mt-auto truncate pt-10 text-[clamp(2.25rem,4.2vw,3.75rem)] leading-none">
                ₹{formatRupees(amount)}
            </span>
            <span className="mt-3 text-body">{note}</span>
        </button>
    );
}

/** One person, what for, when, how much, and the one thing to do about it. */
function Row({ row, when, sub, children }) {
    return (
        <li
            data-testid={IDS.row(row.id)}
            className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2 border-t border-border py-3 md:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_7rem_6rem]"
        >
            <CreatorAvatar
                creator={{ name: row.creator_name, profile_image_url: row.profile_image_url }}
            />
            <Link
                to={`/admin/collaborations/${row.collaboration_id}`}
                className={`min-w-0 rounded-sm ${CALM} hover:text-muted-foreground ${FOCUS}`}
            >
                <span className="block truncate text-body-lg font-semibold">
                    {row.creator_name}
                </span>
                <span className="block truncate text-meta text-muted-foreground">
                    {[row.campaign_title, row.brand_name].filter(Boolean).join(", ")}
                </span>
            </Link>
            <div className="col-start-2 row-start-2 min-w-0 md:col-start-auto md:row-start-auto">
                <span className="block truncate text-body font-medium">{when}</span>
                <span className="block text-meta text-muted-foreground">{sub}</span>
            </div>
            <span className="app-figure text-right text-h3">₹{formatRupees(row.amount)}</span>
            <div className="col-start-3 row-start-2 flex justify-end md:col-start-auto md:row-start-auto ">
                {children}
            </div>
        </li>
    );
}

const dueWhen = (row) => {
    if (!row.since) return row.kill_fee ? "Cancelled" : "Approved";
    return `${row.kill_fee ? "Cancelled" : "Approved"} ${shortDate(row.since)}`;
};

const EMPTY = {
    due: "No payments due.",
    paid: "No payments made yet.",
    from_brands: "No invoices outstanding.",
};

export default function PaymentsPage({ onChanged }) {
    const [params, setParams] = useSearchParams();
    const { brand, campaign } = usePicked();
    const tab = TABS.includes(params.get("tab")) ? params.get("tab") : "due";
    const [data, setData] = useState(null);
    const [paying, setPaying] = useState(null);
    const [busy, setBusy] = useState(false);
    const [saving, setSaving] = useState(false);

    const ask = useLatest();
    const load = useCallback(async () => {
        const current = ask();
        try {
            const { data: d } = await api.get("/admin/payments", {
                params: {
                    ...(brand ? { brand_id: brand } : {}),
                    ...(campaign ? { campaign_id: campaign } : {}),
                },
            });
            if (!current()) return d;
            setData(d);
            return d;
        } catch (e) {
            if (!current()) return null;
            notifyError(e);
            return null;
        }
    }, [brand, campaign, ask]);

    useEffect(() => {
        load();
    }, [load]);

    const setTab = (key) => {
        const next = new URLSearchParams(params);
        if (key === "due") next.delete("tab");
        else next.set("tab", key);
        setParams(next, { replace: true });
    };

    const pay = async (body) => {
        const row = paying;
        setBusy(true);
        try {
            let paymentId = row.payment_id;
            if (row.to_raise) {
                // Approved work with no payment raised yet: raising it is
                // what checks the creator can be paid at all, and its refusal
                // names the detail that is missing.
                await api.post(`/admin/collaborations/${row.collaboration_id}/advance`, {
                    from_state: row.state,
                });
                const fresh = await load();
                paymentId = fresh?.due.find(
                    (r) => r.collaboration_id === row.collaboration_id,
                )?.payment_id;
                if (!paymentId) return;
            }
            await api.post(`/admin/payments/${paymentId}/mark_paid`, {
                payment_reference: body.payment_reference,
                tds_applicable: body.tds_amount != null,
                tds_amount: body.tds_amount,
            });
            notifySuccess(`${row.creator_name} is marked as paid`);
            setPaying(null);
            onChanged?.();
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
            load();
        }
    };

    const download = async () => {
        setSaving(true);
        try {
            const q = new URLSearchParams();
            if (brand) q.set("brand_id", brand);
            const query = q.toString();
            await downloadCsv(
                `/admin/exports/payments${query ? `?${query}` : ""}`,
                `payments-${dayKey(new Date())}.csv`,
            );
        } catch (e) {
            notifyError(e);
        } finally {
            setSaving(false);
        }
    };

    const t = data?.totals;
    const rows = data?.[tab] || [];

    return (
        <section data-testid={IDS.page}>
            <PageHead title="Payments">
                <BrandFilter testid={IDS.brandFilter} />
                <CampaignFilter testid={IDS.campaignFilter} />
            </PageHead>

            <div className="grid gap-4 md:grid-cols-3">
                {!t ? (
                    [0, 1, 2].map((i) => <Skeleton key={i} className="h-[13rem] rounded-xl" />)
                ) : (
                    <>
                        <Tile
                            id="over"
                            label={`Over ${t.over_after_days} days`}
                            amount={t.over}
                            note={plural(t.over_count)}
                            onClick={() => setTab("due")}
                        />
                        <Tile
                            id="due"
                            label="Due"
                            amount={t.due}
                            note={plural(t.due_count)}
                            onClick={() => setTab("due")}
                        />
                        <Tile
                            id="paid"
                            label={`Paid in ${t.paid_days} days`}
                            amount={t.paid}
                            note={plural(t.paid_count)}
                            onClick={() => setTab("paid")}
                        />
                    </>
                )}
            </div>

            <div className="app-card mt-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                    <PillTabs
                        label="Which payments"
                        value={tab}
                        onChange={setTab}
                        testid={IDS.tab}
                        tabs={[
                            { key: "due", label: "Due", count: t?.due_count },
                            { key: "paid", label: "Paid", count: t?.paid_all_count },
                            { key: "from_brands", label: "From brands", count: t?.from_brands_count },
                        ]}
                    />
                    <Button
                        type="button"
                        variant="outline"
                        onClick={download}
                        disabled={saving}
                        data-testid={IDS.download}
                        className="h-11 px-6 text-body font-semibold"
                    >
                        Download
                    </Button>
                </div>
                {!data && (
                    <div aria-hidden="true" className="space-y-3">
                        {[0, 1, 2, 3].map((i) => (
                            <Skeleton key={i} className="h-16 rounded-md" />
                        ))}
                    </div>
                )}
                {data && rows.length === 0 && (
                    <p className="app-figure border-t border-border py-12 text-h2">{EMPTY[tab]}</p>
                )}
                {rows.length > 0 && (
                    <ul>
                        {tab === "due" &&
                            rows.map((row) => (
                                <Row
                                    key={row.id}
                                    row={row}
                                    when={dueWhen(row)}
                                    sub={
                                        row.over && !row.frozen ? (
                                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                                                <span
                                                    aria-hidden
                                                    className="h-2 w-2 flex-none rounded-full bg-primary"
                                                />
                                                {row.days} days ago
                                            </span>
                                        ) : (
                                            <DueLine row={row} overAfter={t.over_after_days} />
                                        )
                                    }
                                >
                                    {!row.frozen && (
                                        <Button
                                            type="button"
                                            onClick={() => setPaying(row)}
                                            data-testid={IDS.pay(row.id)}
                                            className="h-11 px-7 text-body font-semibold"
                                        >
                                            Pay
                                        </Button>
                                    )}
                                </Row>
                            ))}
                        {tab === "paid" &&
                            rows.map((row) => (
                                <Row
                                    key={row.id}
                                    row={row}
                                    when={`Paid ${shortDate(row.paid_at)}`}
                                    sub={row.reference || ""}
                                />
                            ))}
                        {tab === "from_brands" &&
                            rows.map((row) => (
                                <Row
                                    key={row.id}
                                    row={row}
                                    when={
                                        row.invoice_state === "pending"
                                            ? "Invoice not sent"
                                            : "Invoice sent"
                                    }
                                    sub={
                                        row.due_at
                                            ? `${row.overdue ? "Was due" : "Due"} ${shortDate(row.due_at)}`
                                            : ""
                                    }
                                />
                            ))}
                    </ul>
                )}
            </div>

            <ConfirmDialog
                open={Boolean(paying)}
                onOpenChange={(open) => !open && setPaying(null)}
                title={
                    paying
                        ? `Mark ₹${formatRupees(paying.amount)} to ${paying.creator_name} as paid?`
                        : ""
                }
                description={
                    paying
                        ? "Make the bank transfer first. This records the payment, closes the collaboration and tells the creator."
                        : ""
                }
                confirmLabel="Mark as paid"
                requireReason={false}
                reasonLabel={null}
                submitting={busy}
                extras={[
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
                        hint: "Leave blank if none.",
                        placeholder: "For example: 800",
                    },
                ]}
                onSubmit={pay}
            />
        </section>
    );
}
