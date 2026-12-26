import React from "react";
import { Link, useLocation } from "react-router-dom";

import { NotificationBell } from "@/components/NotificationBell";
import Logo from "@/components/brand/Logo";
import { NAV } from "@/constants/testIds";
import { cn } from "@/lib/utils";

const FOCUS =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** The buttons at the right of the bar: the bell, and a phone's "new". */
export const ROUND = cn(
    "grid h-11 w-11 flex-none place-items-center rounded-control text-foreground transition-colors duration-150 hover:bg-muted",
    FOCUS,
);

/** The account button: the one circle in the bar, because it is a person. */
export const ACCOUNT = cn(ROUND, "rounded-full bg-muted hover:bg-chart-quiet");

/**
 * The navigation a creator, a brand and a campaign manager all get: a few
 * places beside the logo on a laptop, and along the foot of a phone. One list
 * feeds both, so a phone cannot find a different set from a laptop. It is the
 * same bar the console has: white, slim, words rather than icons.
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
                className="sticky top-0 z-40 w-full border-b border-border bg-background"
            >
                <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 md:px-7">
                    <Link
                        to={home}
                        data-testid="nav-logo"
                        className={cn("flex min-h-[2.75rem] flex-none items-center rounded-sm", FOCUS)}
                    >
                        <Logo variant="horizontal" height={32} />
                    </Link>

                    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
                        {places.map((place) => {
                            const here = place.here(pathname);
                            return (
                                <Link
                                    key={place.to}
                                    to={place.to}
                                    data-testid={place.testId}
                                    aria-current={here ? "page" : undefined}
                                    className={cn(
                                        "flex h-11 items-center rounded-sm px-3 text-body transition-colors duration-150 lg:px-3.5",
                                        FOCUS,
                                        here
                                            ? "bg-muted font-semibold text-foreground"
                                            : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                                    )}
                                >
                                    {place.label}
                                </Link>
                            );
                        })}
                    </nav>

                    <div className="ml-auto flex items-center gap-1.5">
                        <NotificationBell className={ROUND} />
                        {account}
                        {action}
                    </div>
                </div>
            </header>

            {!ownBottomAction.test(pathname) && (
                <nav
                    data-bottom-bar
                    data-testid={NAV.bottomBar}
                    aria-label="Main"
                    className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
                >
                    {places.map((place) => {
                        const here = place.here(pathname);
                        return (
                            <Link
                                key={place.to}
                                to={place.to}
                                data-testid={`${place.testId}-mobile`}
                                aria-current={here ? "page" : undefined}
                                className={cn(
                                    "relative flex h-14 min-w-0 flex-1 items-center justify-center text-label transition-colors duration-150",
                                    FOCUS,
                                    here
                                        ? "font-semibold text-foreground"
                                        : "font-medium text-muted-foreground",
                                )}
                            >
                                {here && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute inset-x-2 top-[-1px] h-[3px] bg-primary"
                                    />
                                )}
                                {place.label}
                            </Link>
                        );
                    })}
                </nav>
            )}
        </>
    );
}
