import React from "react";
import { CalendarDays, Clapperboard, House } from "lucide-react";

import AccountMenu from "@/components/AccountMenu";
import PlacesBar, { ROUND } from "@/components/PlacesBar";

/** A campaign manager's places: the day, everything they run, and the month. */
const PLACES = [
    {
        to: "/manager",
        label: "Today",
        testId: "nav-manager",
        icon: House,
        here: (path) => path === "/manager",
    },
    {
        to: "/manager/campaigns",
        label: "Campaigns",
        testId: "nav-manager-campaigns",
        icon: Clapperboard,
        here: (path) => /^\/manager\/(campaigns|applications)/.test(path),
    },
    {
        to: "/calendar",
        label: "Calendar",
        testId: "nav-calendar",
        icon: CalendarDays,
        here: (path) => path === "/calendar",
    },
];

/** One campaign carries its own buttons along the bottom at the door. */
const OWN_BOTTOM_ACTION = /^\/manager\/campaigns\/.+/;

export default function ManagerNav({ user, onLogout }) {
    return (
        <PlacesBar
            places={PLACES}
            home="/manager"
            ownBottomAction={OWN_BOTTOM_ACTION}
            account={<AccountMenu user={user} onLogout={onLogout} className={ROUND} />}
        />
    );
}
