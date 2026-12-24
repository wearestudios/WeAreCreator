// What is on its way, what has been paid, and where it goes.
import React from "react";
import { Link } from "react-router-dom";
import { Landmark, Wallet } from "lucide-react";

import { SafeSection } from "@/components/ErrorBoundary";
import CreatorPage, { BackLink, ErrorNote } from "@/components/creator/CreatorPage";
import Earnings from "@/components/creator/Earnings";
import { Reveal } from "@/components/creator/shared";
import useCreatorDashboard from "@/components/creator/useCreatorDashboard";
import { Skeleton } from "@/components/ui/skeleton";
import { CREATOR_EARNINGS, CREATOR_PAYMENTS as IDS } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";

/** The account the money goes to, or that there isn't one yet. */
const Method = ({ profile }) => {
    const ready = Boolean(profile?.payout_ready);
    const Icon = ready ? Landmark : Wallet;
    return (
        <div
            data-testid={IDS.method}
            className="flex items-center gap-4 rounded-xl bg-card p-4 shadow-card"
        >
            <span
                aria-hidden="true"
                className={
                    "grid h-12 w-12 flex-none place-items-center rounded-lg " +
                    (ready ? "bg-muted" : "bg-primary text-primary-foreground")
                }
            >
                <Icon className="h-5 w-5" />
            </span>
            <p className="min-w-0 flex-1 text-body font-semibold">
                {ready ? "Your payout details are in" : "Tell us where to pay you"}
            </p>
            <Link
                to={ready ? "/profile/pay" : "/onboarding/creator?step=pay"}
                state={ready ? undefined : { back: "/dashboard/payments" }}
                className="inline-flex min-h-[2.75rem] flex-none items-center rounded-pill border border-border px-5 text-meta font-semibold transition-colors duration-150 hover:bg-muted"
            >
                {ready ? "See them" : "Add"}
            </Link>
        </div>
    );
};

export default function CreatorPayments() {
    const { user } = useAuth();
    const { data, error, loading } = useCreatorDashboard(user);

    return (
        <CreatorPage testid={IDS.page}>
            <header className="mb-5 flex items-center gap-4">
                <BackLink to="/profile" label="Back to your account" />
                <h1 className="app-title">Payments</h1>
            </header>

            {loading && (
                <div aria-hidden="true" className="space-y-6">
                    <Skeleton className="h-[13rem] rounded-[1.75rem]" />
                    <Skeleton className="h-20 rounded-xl" />
                    <Skeleton className="h-20 rounded-xl" />
                </div>
            )}
            {error && !data && <ErrorNote>{error}</ErrorNote>}

            {data && (
                <Reveal className="space-y-6">
                    <SafeSection name="earnings">
                        <div data-testid={CREATOR_EARNINGS.section}>
                            <Earnings
                                payments={data.payments}
                                inPaymentCollabs={data.in_payment_collaborations}
                                earnings={data.earnings}
                            />
                        </div>
                    </SafeSection>
                    <Method profile={data.profile} />
                </Reveal>
            )}
        </CreatorPage>
    );
}
