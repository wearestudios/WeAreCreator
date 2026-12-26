import React, { useEffect, useState } from "react";

import CreatorAvatarMenu from "@/components/CreatorAvatarMenu";
import PlacesBar, { ACCOUNT } from "@/components/PlacesBar";
import { api } from "@/lib/api";

/**
 * The creator's five places, and the only navigation they have.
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
        here: (path) => path === "/dashboard",
    },
    {
        to: "/campaigns",
        label: "Campaigns",
        testId: "nav-campaigns",
        here: (path) => path.startsWith("/campaigns"),
    },
    {
        to: "/dashboard/work",
        label: "My work",
        testId: "nav-work",
        here: (path) => path.startsWith("/dashboard/work"),
    },
    {
        to: "/dashboard/payments",
        label: "Payments",
        testId: "nav-payments",
        here: (path) => path.startsWith("/dashboard/payments"),
    },
    {
        to: "/profile",
        label: "Account",
        testId: "nav-me",
        // The profile builder is reached from Account.
        here: (path) => /^\/(profile|onboarding|account)/.test(path),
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
                // On a phone, Account is in the bar below and holds everything this
                // menu does.
                <div className="hidden md:block">
                    <CreatorAvatarMenu
                        user={user}
                        profileImageUrl={avatar}
                        onLogout={onLogout}
                        className={ACCOUNT}
                    />
                </div>
            }
        />
    );
}
