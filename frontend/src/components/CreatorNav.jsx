import React, { useEffect, useState } from "react";
import { BriefcaseBusiness, House, Search, User } from "lucide-react";

import CreatorAvatarMenu from "@/components/CreatorAvatarMenu";
import PlacesBar, { ROUND } from "@/components/PlacesBar";
import { api } from "@/lib/api";

/**
 * The creator's four places, and the only navigation they have.
 *
 * On a phone it is a bar under the thumb rather than a menu button in the far
 * corner: a creator opens this standing up, with one hand. `PlacesBar` draws
 * it, for the brand and the campaign manager too.
 */
const PLACES = [
    {
        to: "/dashboard",
        label: "Home",
        testId: "nav-dashboard",
        icon: House,
        here: (path) => path === "/dashboard",
    },
    {
        to: "/campaigns",
        label: "Campaigns",
        testId: "nav-campaigns",
        icon: Search,
        here: (path) => path.startsWith("/campaigns"),
    },
    {
        to: "/dashboard/work",
        label: "Work",
        testId: "nav-work",
        icon: BriefcaseBusiness,
        here: (path) => path.startsWith("/dashboard/work"),
    },
    {
        to: "/profile",
        label: "Me",
        testId: "nav-me",
        icon: User,
        // Payments and the profile builder are both reached from Me.
        here: (path) => /^\/(profile|onboarding|dashboard\/payments|account)/.test(path),
    },
];

/**
 * Screens that carry their own button along the bottom of a phone. Two bars
 * stacked there is one covering the other, and the button is the point.
 */
const OWN_BOTTOM_ACTION = /^\/(campaigns\/.+|onboarding|check-in)/;

export default function CreatorNav({ user, onLogout }) {
    // The creator's own photo, for the avatar. Fetched here because this is on
    // every page and nothing else on most of them knows it.
    const [avatar, setAvatar] = useState(null);
    useEffect(() => {
        let cancelled = false;
        api.get("/creator/profile")
            .then(({ data }) => !cancelled && setAvatar(data?.profile_image_url || null))
            // A missing photo is the ordinary case, not a failure: the menu
            // falls back to initials.
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <PlacesBar
            places={PLACES}
            home="/dashboard"
            ownBottomAction={OWN_BOTTOM_ACTION}
            account={
                // On a phone, Me is in the bar below and holds everything this
                // menu does.
                <div className="hidden md:block">
                    <CreatorAvatarMenu
                        user={user}
                        profileImageUrl={avatar}
                        onLogout={onLogout}
                        className={ROUND}
                    />
                </div>
            }
        />
    );
}
