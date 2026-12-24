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

const Group = ({ title, rows }) =>
    rows.length === 0 ? null : (
        <section>
            <h2 className="text-h2">{title}</h2>
            <ul className="mt-3 space-y-3">
                {rows.map((p) => (
                    <li
                        key={p.id}
                        data-testid={IDS.row(p.id)}
                        className="flex items-center gap-4 rounded-xl bg-card px-5 py-4 shadow-card"
                    >
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-body-lg font-semibold">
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
                                className="app-figure text-h3 leading-none"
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
            <section className="rounded-[1.75rem] bg-card p-6 shadow-card md:p-8">
                <p className="text-body font-medium text-muted-foreground">On its way</p>
                <p
                    data-testid={IDS.pendingTotal}
                    className="app-figure mt-2 text-[2.75rem] leading-none md:text-[3.5rem]"
                >
                    {formatInr(earnings?.pending_earnings ?? 0)}
                </p>
                <p className="mt-3 text-meta text-muted-foreground">
                    Everything agreed and not paid yet, including work you still have to send.
                </p>
                <p className="mt-4 text-body">
                    <span data-testid={IDS.paidTotal} className="font-semibold">
                        {formatInr(earnings?.lifetime_earned ?? 0)}
                    </span>{" "}
                    paid to you so far, from {earnings?.campaigns_completed ?? 0}{" "}
                    {earnings?.campaigns_completed === 1 ? "campaign" : "campaigns"}. Our fee is
                    charged to the brand, never taken out of yours.
                </p>
            </section>

            {rows.length === 0 ? (
                <EmptyState testid={IDS.empty} Icon={Wallet} title="No payments yet">
                    Once your content is approved, the payment shows up here with the date it went
                    out.
                </EmptyState>
            ) : (
                <div
                    data-testid={IDS.list}
                    className="grid grid-cols-1 gap-6 md:grid-cols-2 md:items-start"
                >
                    <Group title="Coming" rows={coming} />
                    <Group title="Paid" rows={done} />
                </div>
            )}
        </div>
    );
}
