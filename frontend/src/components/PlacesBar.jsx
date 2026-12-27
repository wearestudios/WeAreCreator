import React from "react";
import { Link, useLocation } from "react-router-dom";

import { NotificationBell } from "@/components/NotificationBell";
import Logo from "@/components/brand/Logo";
import { NAV } from "@/constants/testIds";
import { cn } from "@/lib/utils";

const FOCUS =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** The round buttons at the right of the bar: bell, account, a phone's "new". */
export const ROUND = cn(
    "grid h-11 w-11 flex-none place-items-center rounded-control border border-line bg-card text-foreground transition-colors duration-150 hover:bg-muted lg:h-[3.25rem] lg:w-[3.25rem]",
    FOCUS,
);

/**
 * The navigation a creator, a brand and a campaign manager all get: a few
 * places, in the middle of the top bar on a laptop and under the thumb on a
 * phone. One list feeds both, so a phone cannot find a different set from a
 * laptop.
 *
 * `ownBottomAction` matches the paths that carry their own button along the
 * bottom of a phone. Two bars stacked there is one covering the other.
 */
export default function PlacesBar({ places, home, ownBottomAction, action, account }) {
    const { pathname } = useLocation();

    return (
        <>
            <header
                data-testid="site-navbar"
                className="sticky top-0 z-40 w-full bg-background/85 backdrop-blur-xl"
            >
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 md:h-[5.25rem] md:px-7 lg:gap-6">
                    <Link
                        to={home}
                        data-testid="nav-logo"
                        className={cn("flex min-h-[2.75rem] flex-none items-center rounded-md", FOCUS)}
                    >
                        <Logo variant="horizontal" height={34} />
                    </Link>

                    <nav
                        aria-label="Main"
                        className="hidden items-center gap-1 rounded-control border border-line bg-card p-1 md:flex"
                    >
                        {places.map((place) => {
                            const here = place.here(pathname);
                            return (
                                <Link
                                    key={place.to}
                                    to={place.to}
                                    data-testid={place.testId}
                                    aria-current={here ? "page" : undefined}
                                    className={cn(
                                        "flex h-11 items-center rounded-control px-3.5 text-body font-medium transition-colors duration-150 lg:px-5",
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

                    <div className="flex items-center gap-2 lg:gap-2.5">
                        {action}
                        <NotificationBell className={ROUND} />
                        {account}
                    </div>
                </div>
            </header>

            {!ownBottomAction.test(pathname) && (
                <nav
                    data-bottom-bar
                    data-testid={NAV.bottomBar}
                    aria-label="Main"
                    className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-1 rounded-control border border-line bg-card p-1.5 shadow-lg md:hidden"
                >
                    {places.map((place) => {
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
                                    "flex h-[3.25rem] min-w-[3.25rem] flex-1 items-center justify-center gap-2 rounded-control text-body font-semibold transition-colors duration-150",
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
