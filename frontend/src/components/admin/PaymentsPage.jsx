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
import { CreatorAvatar, Figure, FigureStrip, PageHead, PillTabs } from "./shared";
import BrandFilter, { CampaignFilter, usePicked } from "./console/BrandFilter";
import { DueLine } from "./console/OverviewBands";
import { CALM, FOCUS } from "./console/tokens";
import { useLatest } from "@/lib/useLatest";

const STRIP = "grid-cols-2 xl:grid-cols-4";
const TABS = ["due", "paid", "from_brands"];
const shortDate = (iso) => formatDate(iso, { day: "numeric", year: undefined });
const plural = (n) => `${n} ${n === 1 ? "payment" : "payments"}`;

/** The columns, shared by the heading and every row. */
const COLUMNS =
    "md:grid-cols-[2.5rem_minmax(0,1.2fr)_minmax(0,1.2fr)_7rem_minmax(0,1fr)_10rem]";

const HEAD = {
    due: ["Creator", "Campaign", "Amount", "Approved"],
    paid: ["Creator", "Campaign", "Amount", "Paid"],
    from_brands: ["Creator", "Campaign", "Amount", "Invoice"],
};

/** One person, what for, how much, when, and the one thing to do about it. */
function Row({ row, when, sub, children }) {
    return (
        <li
            data-testid={IDS.row(row.id)}
            className={`grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1.5 border-t border-divider px-4 py-3 ${COLUMNS}`}
        >
            <CreatorAvatar
                size="h-10 w-10"
                creator={{ name: row.creator_name, profile_image_url: row.profile_image_url }}
            />
            <Link
                to={`/admin/collaborations/${row.collaboration_id}`}
                className={`flex min-h-[2.75rem] min-w-0 items-center rounded-sm font-semibold ${CALM} hover:underline ${FOCUS}`}
            >
                <span className="truncate">{row.creator_name}</span>
            </Link>
            <span className="col-span-2 col-start-2 row-start-2 min-w-0 md:col-span-1 md:col-start-auto md:row-start-auto">
                <span className="block truncate">{row.campaign_title}</span>
                <span className="block truncate text-meta text-muted-foreground">
                    {row.brand_name}
                </span>
            </span>
            <span className="col-start-3 row-start-1 text-right font-semibold tabular-nums md:col-start-auto md:row-start-auto">
                ₹{formatRupees(row.amount)}
            </span>
            <span className="col-start-2 row-start-3 min-w-0 md:col-start-auto md:row-start-auto md:pl-4">
                <span className="block text-meta md:truncate md:text-body">{when}</span>
                <span className="block text-meta text-muted-foreground">{sub}</span>
            </span>
            <span className="col-start-3 row-start-3 flex justify-end self-center md:col-start-auto md:row-start-auto">
                {children}
            </span>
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

            <FigureStrip columns={STRIP}>
                {!t ? (
                    [0, 1, 2, 3].map((i) => (
                        <div key={i} aria-hidden="true" className="bg-card px-4 py-3.5">
                            <Skeleton className="h-[5.25rem] rounded-sm" />
                        </div>
                    ))
                ) : (
                    <>
                        <Figure
                            testid={IDS.tile("due")}
                            label="Payments due"
                            value={`₹${formatRupees(t.due)}`}
                            note={plural(t.due_count)}
                            onClick={() => setTab("due")}
                        />
                        <Figure
                            testid={IDS.tile("over")}
                            label={`Unpaid over ${t.over_after_days} days`}
                            value={`₹${formatRupees(t.over)}`}
                            late={t.over_count > 0}
                            note={plural(t.over_count)}
                            onClick={() => setTab("due")}
                        />
                        <Figure
                            testid={IDS.tile("paid")}
                            label={`Paid in ${t.paid_days} days`}
                            value={`₹${formatRupees(t.paid)}`}
                            note={plural(t.paid_count)}
                            onClick={() => setTab("paid")}
                        />
                        <Figure
                            testid={IDS.tile("from-brands")}
                            label="Due from brands"
                            value={`₹${formatRupees(t.from_brands)}`}
                            note={`${t.from_brands_count} ${t.from_brands_count === 1 ? "invoice" : "invoices"}`}
                            onClick={() => setTab("from_brands")}
                        />
                    </>
                )}
            </FigureStrip>

            <div className="mt-5 overflow-hidden rounded-xl border border-border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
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
                        className="h-11 px-5 text-body font-semibold"
                    >
                        Download
                    </Button>
                </div>
                {rows.length > 0 && (
                    <div
                        aria-hidden="true"
                        className={`hidden gap-x-3.5 border-t border-divider px-4 py-2 text-meta text-muted-foreground md:grid ${COLUMNS}`}
                    >
                        <span className="col-span-2">{HEAD[tab][0]}</span>
                        <span>{HEAD[tab][1]}</span>
                        <span className="text-right">{HEAD[tab][2]}</span>
                        <span className="pl-4">{HEAD[tab][3]}</span>
                        <span />
                    </div>
                )}
                {!data && (
                    <div aria-hidden="true" className="space-y-3 px-4 pb-4">
                        {[0, 1, 2, 3].map((i) => (
                            <Skeleton key={i} className="h-16 rounded-md" />
                        ))}
                    </div>
                )}
                {data && rows.length === 0 && (
                    <p className="border-t border-divider px-4 py-10 text-body text-muted-foreground">{EMPTY[tab]}</p>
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
                                            <span className="inline-flex rounded-chip bg-state-rejected-wash px-2 py-0.5 text-label text-state-rejected">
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
                                            // Red is for the ones that have
                                            // waited too long. Twenty red
                                            // buttons point at nothing.
                                            variant={row.over ? "default" : "outline"}
                                            onClick={() => setPaying(row)}
                                            data-testid={IDS.pay(row.id)}
                                            className="h-11 px-4 text-body font-semibold"
                                        >
                                            Record payment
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
