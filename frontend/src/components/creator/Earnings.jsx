// Money, by campaign.
//
// Paid and pending in one list rather than two, because the question a creator
// arrives with is "what happened to the Blue Tokai one?" — a question that has
// to be answerable without first knowing which of two tables to look in. Both
// figures are what actually lands: our fee is the brand's to pay.
import React from "react";
import { Wallet } from "lucide-react";
import { CREATOR_EARNINGS as IDS } from "@/constants/testIds";
import { formatInr } from "@/lib/compensation";
import { EmptyState, StatePill, formatDate } from "./shared";

const Figure = ({ label, testid, className = "", children }) => (
    <div className={`p-4 md:p-5 ${className}`}>
        <dt className="text-meta text-muted-foreground">{label}</dt>
        <dd data-testid={testid} className="app-figure mt-2 text-[1.625rem] leading-none md:text-[1.75rem]">
            {children}
        </dd>
    </div>
);

const Group = ({ title, rows }) =>
    rows.length === 0 ? null : (
        <section>
            <h2 className="text-h3">{title}</h2>
            <ul className="mt-3 divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card">
                {rows.map((p) => (
                    <li
                        key={p.id}
                        data-testid={IDS.row(p.id)}
                        className="flex items-center gap-4 px-4 py-3.5 md:px-5"
                    >
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-body font-semibold">
                                {p.campaign_title || "Untitled campaign"}
                            </p>
                            <p className="mt-0.5 truncate text-meta text-muted-foreground">
                                {p.brand_name || "Brand"}
                                {p.paid_at ? `, paid ${formatDate(p.paid_at)}` : ""}
                            </p>
                        </div>
                        <div className="flex flex-none flex-col items-end gap-1.5">
                            <span
                                data-testid={IDS.rowAmount(p.id)}
                                className="app-figure text-body-lg leading-none"
                            >
                                {formatInr(p.amount)}
                            </span>
                            {/* A paid row sits under a heading that says so. */}
                            {p.state !== "paid" && (
                                <StatePill state={p.state} testid={IDS.rowState(p.id)} />
                            )}
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );

export default function Earnings({ payments, inPaymentCollabs, earnings }) {
    const rows = [
        ...(payments || []).map((p) => ({
            id: p.id,
            campaign_title: p.campaign_title,
            brand_name: p.brand_name,
            amount: p.creator_payout ?? p.agreed_amount,
            state: p.state,
            paid_at: p.paid_at,
        })),
        // A collaboration in payment before its row exists still has money
        // attached to it, and leaving it out reads as the money vanishing.
        ...(inPaymentCollabs || []).map((c) => ({
            id: c.id,
            campaign_title: c.campaign_title,
            brand_name: c.brand_name,
            amount: c.agreed_amount ?? c.quoted_rate,
            state: "in_payment",
            paid_at: null,
        })),
    ];

    const coming = rows.filter((r) => r.state !== "paid" && r.state !== "refunded");
    const done = rows.filter((r) => r.state === "paid" || r.state === "refunded");

    return (
        <div className="space-y-6">
            <section>
                <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card md:grid-cols-3">
                    <Figure label="Payments due" testid={IDS.pendingTotal}>
                        {formatInr(earnings?.pending_earnings ?? 0)}
                    </Figure>
                    <Figure label="Paid to date" testid={IDS.paidTotal} className="border-l border-divider">
                        {formatInr(earnings?.lifetime_earned ?? 0)}
                    </Figure>
                    <Figure
                        label="Campaigns completed"
                        className="col-span-2 border-t border-divider md:col-span-1 md:border-l md:border-t-0"
                    >
                        {earnings?.campaigns_completed ?? 0}
                    </Figure>
                </dl>
                <p className="mt-3 max-w-measure text-meta leading-relaxed text-muted-foreground">
                    Payments due includes every agreed fee not yet paid. Our commission is charged to the brand and never deducted from your fee.
                </p>
            </section>

            {rows.length === 0 ? (
                <EmptyState testid={IDS.empty} Icon={Wallet} title="No payments yet">
                    Once your content is approved, the payment appears here with its date.
                </EmptyState>
            ) : (
                <div
                    data-testid={IDS.list}
                    className="grid grid-cols-1 gap-6 md:grid-cols-2 md:items-start"
                >
                    <Group title="Due" rows={coming} />
                    <Group title="Paid" rows={done} />
                </div>
            )}
        </div>
    );
}
