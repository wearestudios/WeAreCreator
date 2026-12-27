// The public pages' menu.
//
// Its own component rather than a mode of the shared `Navbar`, which carries
// role links, the bell and the account menu on every signed-in screen. This
// one has one audience and takes no session.

import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import Logo from "@/components/brand/Logo";
import { FOCUS } from "@/components/app/AppPage";
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";
import { MARKETING as IDS } from "@/constants/testIds";
import { ASK } from "@/content/marketing";
import { MARKETING_LINKS } from "@/lib/siteNav";
import { cn } from "@/lib/utils";

const LINK = `inline-flex min-h-[2.75rem] items-center rounded-control px-3.5 text-body font-medium transition-colors duration-150 hover:bg-muted ${FOCUS}`;

/** The page being read, as the signed-in menu marks it: on grey, and heavier. */
const HERE = "bg-muted font-semibold";

const JOIN = `inline-flex items-center justify-center rounded-control bg-primary font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 ${FOCUS}`;

export function MarketingNavbar() {
    const [open, setOpen] = useState(false);
    const { pathname, hash } = useLocation();

    // Any change of page closes the sheet, the browser's back button included.
    useEffect(() => {
        setOpen(false);
    }, [pathname, hash]);

    const here = (to) => (pathname === to ? "page" : undefined);
    // The one button asks for what the page being read asks for.
    const ask = pathname === "/for-creators" ? ASK.joinFree : ASK.postBrief;

    return (
        <header data-testid={IDS.navbar} className="sticky top-0 z-40 border-b border-border bg-background">
            <div className="mx-auto flex h-[4.25rem] w-full max-w-[96rem] items-center justify-between px-4 md:justify-start md:px-8">
                <Link
                    to="/"
                    data-testid={IDS.navLogo}
                    className={`inline-flex min-h-[2.75rem] items-center rounded-sm ${FOCUS}`}
                >
                    <Logo variant="horizontal" height={34} />
                </Link>

                <nav aria-label="Main" className="hidden items-center gap-1 md:ml-auto md:flex">
                    {MARKETING_LINKS.map((l) => (
                        <Link
                            key={l.to}
                            to={l.to}
                            data-testid={l.testId}
                            aria-current={here(l.to)}
                            className={cn(LINK, here(l.to) && HERE)}
                        >
                            {l.label}
                        </Link>
                    ))}
                </nav>

                <div className="hidden items-center gap-1 md:flex">
                    <Link to="/login" data-testid={IDS.navSignIn} className={LINK}>
                        Sign in
                    </Link>
                    <Link to={ask.to} data-testid={IDS.navJoin} className={`${JOIN} ml-3 min-h-[2.75rem] px-5 text-body`}>
                        {ask.label}
                    </Link>
                </div>

                {/* The only menu on a phone, so everything above is in it. */}
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger asChild>
                        <button
                            type="button"
                            data-testid={IDS.navMenuButton}
                            className={`inline-flex min-h-[2.75rem] items-center rounded-control border border-line bg-card px-5 text-body font-medium md:hidden ${FOCUS}`}
                        >
                            Menu
                        </button>
                    </SheetTrigger>
                    <SheetContent
                        side="right"
                        data-testid={IDS.navMenu}
                        aria-describedby={undefined}
                        className="flex w-full flex-col border-0 bg-background p-4 sm:max-w-sm"
                    >
                        <SheetTitle className="sr-only">Menu</SheetTitle>
                        <div className="flex h-9 items-center">
                            <Logo variant="horizontal" height={34} />
                        </div>
                        <nav aria-label="Main" className="app-card mt-6 flex flex-col py-2">
                            {[...MARKETING_LINKS, { to: "/login", label: "Sign in", testId: IDS.navSignIn }].map((l) => (
                                <SheetClose asChild key={l.to}>
                                    <Link
                                        to={l.to}
                                        data-testid={`${l.testId}-mobile`}
                                        aria-current={here(l.to)}
                                        className={cn(
                                            `flex min-h-[3.75rem] items-center rounded-sm border-b border-border text-xl font-semibold last:border-b-0 ${FOCUS}`,
                                            here(l.to) && "text-muted-foreground",
                                        )}
                                    >
                                        {l.label}
                                    </Link>
                                </SheetClose>
                            ))}
                        </nav>
                        <SheetClose asChild>
                            <Link
                                to={ask.to}
                                data-testid={`${IDS.navJoin}-mobile`}
                                className={`${JOIN} mt-4 min-h-[3.75rem] w-full text-body-lg`}
                            >
                                {ask.label}
                            </Link>
                        </SheetClose>
                    </SheetContent>
                </Sheet>
            </div>
        </header>
    );
}

export default MarketingNavbar;
