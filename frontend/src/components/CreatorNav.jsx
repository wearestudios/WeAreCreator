import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BriefcaseBusiness, House, Search, User } from "lucide-react";

import CreatorAvatarMenu from "@/components/CreatorAvatarMenu";
import { NotificationBell } from "@/components/NotificationBell";
import Logo from "@/components/brand/Logo";
import { NAV } from "@/constants/testIds";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * The creator's four places, and the only navigation they have.
 *
 * On a phone it is a bar under the thumb rather than a menu button in the far
 * corner: a creator opens this standing up, with one hand. On a laptop the
 * same places sit in the middle of the top bar. One list feeds both, so a
 * phone cannot find a different set from a laptop.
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
        label: "Briefs",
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

const FOCUS =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const ROUND = cn(
    "grid h-11 w-11 flex-none place-items-center rounded-pill border border-border bg-card text-foreground transition-colors duration-150 hover:bg-muted md:h-[3.25rem] md:w-[3.25rem]",
    FOCUS,
);

export default function CreatorNav({ user, onLogout }) {
    const { pathname } = useLocation();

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
        <>
            <header
                data-testid="site-navbar"
                className="sticky top-0 z-40 w-full bg-background/85 backdrop-blur-xl"
            >
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 md:h-[5.25rem] md:px-7">
                    <Link
                        to="/dashboard"
                        data-testid="nav-logo"
                        className={cn("flex min-h-[2.75rem] items-center rounded-md", FOCUS)}
                    >
                        <Logo variant="horizontal" height={34} />
                    </Link>

                    <nav
                        aria-label="Main"
                        className="hidden items-center gap-1 rounded-pill border border-border bg-card p-1 md:flex"
                    >
                        {PLACES.map((place) => {
                            const here = place.here(pathname);
                            return (
                                <Link
                                    key={place.to}
                                    to={place.to}
                                    data-testid={place.testId}
                                    aria-current={here ? "page" : undefined}
                                    className={cn(
                                        "flex h-11 items-center rounded-pill px-5 text-body font-medium transition-colors duration-150",
                                        FOCUS,
                                        here
                                            ? "bg-foreground text-background"
                                            : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    {place.label}
                                </Link>
                            );
                        })}
                    </nav>

                    <div className="flex items-center gap-2.5">
                        <NotificationBell className={ROUND} />
                        {/* On a phone, Me is in the bar below and holds
                            everything this menu does. */}
                        <div className="hidden md:block">
                            <CreatorAvatarMenu
                                user={user}
                                profileImageUrl={avatar}
                                onLogout={onLogout}
                                className={ROUND}
                            />
                        </div>
                    </div>
                </div>
            </header>

            {!OWN_BOTTOM_ACTION.test(pathname) && (
                <nav
                    data-bottom-bar
                    data-testid={NAV.bottomBar}
                    aria-label="Main"
                    className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-1 rounded-pill border border-border bg-card p-1.5 shadow-lg md:hidden"
                >
                    {PLACES.map((place) => {
                        const here = place.here(pathname);
                        const Icon = place.icon;
                        return (
                            <Link
                                key={place.to}
                                to={place.to}
                                data-testid={`${place.testId}-mobile`}
                                aria-label={place.label}
                                aria-current={here ? "page" : undefined}
                                className={cn(
                                    "flex h-[3.25rem] min-w-[3.25rem] flex-1 items-center justify-center gap-2 rounded-pill text-body font-semibold transition-colors duration-150",
                                    FOCUS,
                                    here
                                        ? "flex-[1.7] bg-foreground text-background"
                                        : "text-muted-foreground",
                                )}
                            >
                                <Icon className="h-5 w-5 flex-none" aria-hidden="true" />
                                {here && <span>{place.label}</span>}
                            </Link>
                        );
                    })}
                </nav>
            )}
        </>
    );
}
