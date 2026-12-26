import React from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Plus, Store } from "lucide-react";

import AccountMenu from "@/components/AccountMenu";
import PlacesBar, { ACCOUNT, ROUND } from "@/components/PlacesBar";
import { cn } from "@/lib/utils";

/**
 * A brand's four places, and the one thing it comes here to start.
 *
 * There is no "Creators" place: a brand has no roster to browse. The people it
 * may see are the ones on its own briefs, and Shortlist is where they are.
 */
const PLACES = [
    {
        to: "/dashboard",
        label: "Home",
        testId: "nav-dashboard",
        here: (path) => path === "/dashboard",
    },
    {
        to: "/brand/shortlist",
        label: "Shortlist",
        testId: "nav-shortlist",
        here: (path) => /^\/brand\/(shortlist|campaigns\/[^/]+\/applicants|applications)/.test(path),
    },
    {
        to: "/brand/campaigns",
        label: "Campaigns",
        testId: "nav-brand-campaigns",
        here: (path) => path === "/brand/campaigns" || /^\/campaigns\/(?!new$)/.test(path),
    },
    {
        to: "/brand/results",
        label: "Results",
        testId: "nav-results",
        here: (path) => /^\/brand\/(results|campaigns\/[^/]+\/results)/.test(path),
    },
];

const LINKS = [
    { to: "/onboarding/brand", label: "Brand details", testId: "nav-brand-details", icon: Store },
    { to: "/calendar", label: "Calendar", testId: "nav-calendar", icon: CalendarDays },
];

const OWN_BOTTOM_ACTION = /^\/(campaigns\/(new|[^/]+\/edit)|onboarding)/;

export default function BrandNav({ user, onLogout }) {
    return (
        <PlacesBar
            places={PLACES}
            home="/dashboard"
            ownBottomAction={OWN_BOTTOM_ACTION}
            action={
                <Link
                    to="/campaigns/new"
                    data-testid="nav-post-campaign"
                    aria-label="Create campaign"
                    className={cn(
                        ROUND,
                        "bg-primary text-primary-foreground hover:bg-primary/90 lg:flex lg:w-auto lg:items-center lg:px-5",
                    )}
                >
                    <Plus className="h-5 w-5 flex-none lg:hidden" aria-hidden="true" />
                    <span className="hidden text-body font-semibold lg:inline">Create campaign</span>
                </Link>
            }
            account={<AccountMenu user={user} links={LINKS} onLogout={onLogout} className={ACCOUNT} />}
        />
    );
}
