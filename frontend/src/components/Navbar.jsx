import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu } from "lucide-react";
import { useAuth, homePathFor, isBrandSide } from "@/context/AuthContext";
import { isAllAccess, isConsoleRole } from "@/lib/consoleScope";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/NotificationBell";
import CreatorAvatarMenu from "@/components/CreatorAvatarMenu";
import AdminAccountMenu from "@/components/admin/AdminAccountMenu";
import { EMAIL_AUTH } from "@/constants/testIds";
import { api } from "@/lib/api";
import Logo from "@/components/brand/Logo";
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";

/**
 * The role-specific links, defined once so the desktop bar and the mobile
 * sheet can't drift apart.
 *
 * Each role gets its own branch and returns from it. Admin used to share the
 * creator branch for the `/campaigns` link, which put the creator's brief feed
 * — a page for deciding what to apply to — in an admin's navigation, next to
 * the console that already lists every campaign with far more on it. Staff
 * navigate to staff tools.
 */
const linksFor = (role) => {
    if (isConsoleRole(role)) {
        // The console's own sections, so the work is one tap from anywhere
        // rather than a tap to /admin and another to the right tab.
        // `secondary` holds the section shortcuts back to wide screens — four
        // links plus the bell and Log out do not fit beside the wordmark at
        // 640px. They are all in the mobile sheet and in the console's own tab
        // strip regardless, so nothing is only reachable here.
        //
        // A `weare_team` member gets the same navigation minus Creators: the
        // global directory is the platform's, not a brand's, and a link that
        // opens on a 403 is worse than one that is absent. Everything else
        // here comes back scoped to the brands they run.
        return [
            // "Action queue" rather than "Queue": the console's own sidebar
            // has called it that since it was built, and a nav item that
            // names the same screen differently is a second vocabulary for
            // one thing. "Queue" alone is also internal shorthand — it says
            // what the data structure is rather than what the screen is for.
            { to: "/admin/queue", label: "Action queue", testId: "nav-admin-queue", secondary: true },
            { to: "/admin/campaigns", label: "Campaigns", testId: "nav-admin-campaigns", secondary: true },
            ...(isAllAccess(role)
                ? [{ to: "/admin/creators", label: "Creators", testId: "nav-admin-creators", secondary: true }]
                : []),
            { to: "/calendar", label: "Calendar", testId: "nav-calendar", secondary: true },
            { to: "/admin", label: isAllAccess(role) ? "Admin" : "Console", testId: "nav-admin", accent: true },
        ];
    }
    if (role === "campaign_manager") {
        // The campaign list is home; the calendar is the same work seen by
        // date, which is how a manager plans and how a brand asks.
        return [
            { to: "/calendar", label: "Calendar", testId: "nav-calendar" },
            { to: "/manager", label: "My campaigns", testId: "nav-manager", accent: true },
        ];
    }
    if (isBrandSide(role)) {
        // No "Creators" link: there is no browsable roster for a brand. The
        // creators a brand may see are the ones on its own briefs, so they are
        // reached from a campaign — the applicant board and the suggestions
        // panel — rather than from the navigation.
        return [
            { to: "/calendar", label: "Calendar", testId: "nav-calendar" },
            { to: "/campaigns/new", label: "Post a campaign", testId: "nav-post-campaign" },
            { to: homePathFor(role), label: "Dashboard", testId: "nav-dashboard" },
        ];
    }
    return [
        { to: "/campaigns", label: "Campaigns", testId: "nav-campaigns" },
        { to: homePathFor(role), label: "Dashboard", testId: "nav-dashboard" },
    ];
};

// The pitch, for people who have not signed up. "How it works" and "For brands"
// are conversion copy; showing them to a signed-in admin clearing a review
// queue is noise, and showing "For brands" to a brand is worse than noise.
// The stored role is a wire value; `brand_manager` is not a word anybody says.
const ROLE_LABEL = {
    creator: "Creator",
    brand: "Brand",
    brand_manager: "Brand",
    admin: "WeAre admin",
    campaign_manager: "WeAre manager",
};

// The marketing site's pages, in the order somebody reads them: which
// audience am I, then how to reach a person. How it works and why us became
// sections of /for-brands; their old paths redirect.
//
// **All of them are ordinary routes.** They used to be two in-page anchors
// (`#how-it-works`, `#why`) that only resolved on the landing page, plus one
// real <a> to a page the backend rendered. The pages are in the SPA and these
// are <Link>s. `lib/siteNav.js` holds the same list and a test compares them.
const MARKETING_LINKS = [
    { to: "/for-brands", label: "For brands", testId: "nav-for-brands" },
    { to: "/for-creators", label: "For creators", testId: "nav-for-creators" },
    { to: "/contact", label: "Contact", testId: "nav-contact" },
];

export const Navbar = () => {
    const { user, logout } = useAuth();
    // The creator's own photo, for the avatar. Fetched here rather than
    // threaded down because the navbar is on every page and nothing else on
    // most of them knows it.
    const [avatar, setAvatar] = useState(null);
    useEffect(() => {
        if (user?.role !== "creator") return;
        let cancelled = false;
        api.get("/creator/profile")
            .then(({ data }) => !cancelled && setAvatar(data?.profile_image_url || null))
            // A missing photo is the ordinary case, not a failure: the menu
            // falls back to initials and the navbar says nothing about it.
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [user?.role]);
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);

    // **The account's stored choice, or `null` for "never chosen".** The
    // distinction is the whole reason this is not a boolean: `null` means
    // follow the operating system, which is what should change when somebody
    // switches their machine at dusk. `/auth/me` carries it, so a second
    // browser or a new device arrives already set.
    const [consoleTheme, setConsoleTheme] = useState(
        user?.console_theme ?? null,
    );
    useEffect(() => {
        setConsoleTheme(user?.console_theme ?? null);
    }, [user?.console_theme]);

    // null while /auth/me is in flight, false once we know nobody is signed in.
    const checking = user === null;
    const signedIn = Boolean(user) && user !== false;

    const handleLogout = async () => {
        setMenuOpen(false);
        navigate("/", { replace: true });
        await logout();
    };

    // **The section shortcuts are for everywhere except the console.** The
    // reasoning above — one tap from anywhere rather than a tap to /admin and
    // another to the section — is true on the calendar or a creator's page and
    // false inside /admin, where the sidebar lists every section permanently,
    // those three included. There it was a second navigation offering a subset
    // of what was already on screen, in a different order and a different
    // treatment, so "Campaigns" in the bar and "Campaigns" in the rail read as
    // two destinations. `secondary` is already the flag for "a section
    // shortcut", and the `/admin` prefix is what says the sidebar has it.
    //
    // **Calendar is deliberately kept**, which is the half worth stating: it
    // is a shortcut too, and it is not a console section — it is in no
    // sidebar — so dropping it would make it unreachable from the console.
    // Matching on the prefix rather than importing ADMIN_SECTIONS keeps the
    // console's chunk out of the shell, which is eager on every page.
    const inConsole = useLocation().pathname.startsWith("/admin");
    const roleLinks = signedIn
        ? linksFor(user.role).filter(
              (l) => !(inConsole && l.secondary && l.to.startsWith("/admin")),
          )
        : [];

    // **The bar reads `--background`, not black.** It carried `bg-black/60`,
    // which on a light console is a mid-grey band with mid-grey text on it —
    // measured at 1.05:1, the worst contrast anywhere in the product.
    // Translucent over the page's own colour is what it was always trying to
    // be; on dark the two are within a couple of sRGB points, verified by
    // measurement rather than by eye.
    return (
        <header
            data-testid="site-navbar"
            className="sticky top-0 z-40 w-full border-b border-border bg-background/70 backdrop-blur-xl"
        >
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
                <div className="flex items-center gap-3">
                    <Link
                        to="/"
                        data-testid="nav-logo"
                        className="-my-1 flex min-h-[2.75rem] items-center gap-2 py-1 transition-colors duration-200 hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:min-h-0"
                    >
                        <Logo variant="horizontal" height={30} />
                    </Link>
                </div>

                {/* Only for people we are still pitching to. A signed-in user
                    has a job in here; "Why WeAre" is not part of it. Hidden
                    while `checking` too, so it doesn't flash in and out once
                    /auth/me answers. */}
                <nav className="hidden items-center gap-7 md:flex">
                    {(checking || signedIn ? [] : MARKETING_LINKS).map((l) => (
                        <Link
                            key={l.testId}
                            to={l.to}
                            data-testid={l.testId}
                            className="text-meta text-muted-foreground transition-colors duration-200 hover:text-foreground"
                        >
                            {l.label}
                        </Link>
                    ))}
                </nav>

                <div className="flex items-center gap-3">
                    {/* Until /auth/me resolves we don't know who this is. Showing
                        "Log in" here made every signed-in user flash logged-out on
                        load, so hold the space instead of guessing. */}
                    {checking ? (
                        <div
                            data-testid="nav-auth-loading"
                            aria-hidden
                            className="h-9 w-28 animate-pulse rounded-full bg-muted"
                        />
                    ) : signedIn ? (
                        <>
                            {roleLinks.map((l) => (
                                <Link
                                    key={l.testId}
                                    to={l.to}
                                    data-testid={l.testId}
                                    className={
                                        "hidden text-meta transition-colors duration-200 " +
                                        (l.secondary ? "lg:inline " : "sm:inline ") +
                                        (l.accent
                                            ? "text-primary-ink hover:text-primary-ink"
                                            : "text-muted-foreground hover:text-foreground")
                                    }
                                >
                                    {l.label}
                                </Link>
                            ))}
                            <NotificationBell />
                            {/* Creators get a face and a menu; everyone else
                                keeps the plain button. An admin's navigation
                                is the console and a brand's is its dashboard —
                                neither has a profile this would open onto. */}
                            {user.role === "creator" ? (
                                <CreatorAvatarMenu
                                    user={user}
                                    profileImageUrl={avatar}
                                    onLogout={handleLogout}
                                />
                            ) : isConsoleRole(user.role) ? (
                                /* **The theme control lives here, not in the
                                   console layout.** A toggle floating over a
                                   dense working surface is a control somebody
                                   hits reaching for a table; an appearance
                                   preference belongs with the account it is
                                   stored against. */
                                <AdminAccountMenu
                                    user={user}
                                    theme={consoleTheme}
                                    onThemeChange={setConsoleTheme}
                                    onLogout={handleLogout}
                                />
                            ) : (
                                <>
                                {user.has_password && (
                                    <Link
                                        to="/account/password"
                                        data-testid={EMAIL_AUTH.changeLink}
                                        className="hidden text-meta text-muted-foreground transition-colors duration-200 hover:text-foreground lg:inline"
                                    >
                                        Password
                                    </Link>
                                )}
                                <Button
                                    data-testid="nav-logout-btn"
                                    onClick={handleLogout}
                                    variant="outline"
                                    className="hidden border-border bg-transparent text-foreground hover:bg-tint/5 sm:inline-flex"
                                >
                                    Log out
                                </Button>
                                </>
                            )}
                        </>
                    ) : (
                        <>
                            <Link
                                to="/login"
                                data-testid="nav-login-link"
                                className="hidden text-meta text-muted-foreground transition-colors duration-200 hover:text-foreground sm:inline"
                            >
                                Log in
                            </Link>
                            {/* The primary action stays in the bar at every
                                width, and it is deliberately not audience-
                                specific: the site addresses two audiences by
                                name in the menu beside it, so a "Sign up as a
                                creator" button there would tell a brand the
                                bar is not for them. /signup carries a role
                                picker and defaults to creator, so nobody who
                                wanted the old button loses a step.

                                **"Sign up" rather than "Join".** One word
                                against "Log in" beside it, in the same
                                register: "Join" is the shorter and more casual
                                of the two, and a pair where one half is
                                clipped reads as a pair somebody stopped
                                proof-reading. */}
                            <Link to="/signup" data-testid="nav-signup-link">
                                <Button className="rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary-hover">
                                    Sign up
                                </Button>
                            </Link>
                        </>
                    )}

                    {/* Everything above collapses below md; this is the way in. */}
                    <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                        <SheetTrigger asChild>
                            <button
                                type="button"
                                data-testid="nav-mobile-menu-btn"
                                aria-label="Open menu"
                                className="grid h-11 w-11 place-items-center rounded-md text-muted-foreground transition-colors duration-200 hover:bg-tint/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:hidden"
                            >
                                <Menu className="h-5 w-5" />
                            </button>
                        </SheetTrigger>
                        <SheetContent
                            side="right"
                            data-testid="nav-mobile-menu"
                            // A menu needs no description; opting out explicitly
                            // keeps Radix from warning about a missing one.
                            aria-describedby={undefined}
                            className="w-[86%] border-l border-border bg-background p-0 sm:max-w-sm"
                        >
                            <SheetTitle className="sr-only">Menu</SheetTitle>

                            <div className="flex h-full flex-col">
                                <div className="flex flex-col gap-1 border-b border-border px-6 py-5">
                                    <Logo variant="horizontal" height={30} />
                                </div>

                                <nav className="flex-1 overflow-y-auto px-6 py-7">
                                    {signedIn && (
                                        <>
                                            <p
                                                data-testid="nav-mobile-role"
                                                className="text-eyebrow uppercase tracking-eyebrow text-muted-foreground"
                                            >
                                                {ROLE_LABEL[user.role] || user.role}
                                            </p>
                                            <div className="mt-4 flex flex-col">
                                                {roleLinks.map((l) => (
                                                    <SheetClose asChild key={l.testId}>
                                                        <Link
                                                            to={l.to}
                                                            data-testid={`${l.testId}-mobile`}
                                                            className={
                                                                "border-b border-border py-3.5 font-serif text-h3 leading-tight transition-colors duration-200 " +
                                                                (l.accent
                                                                    ? "text-primary-ink hover:text-primary-ink"
                                                                    : "text-foreground hover:text-primary-ink")
                                                            }
                                                        >
                                                            {l.label}
                                                        </Link>
                                                    </SheetClose>
                                                ))}
                                            </div>
                                        </>
                                    )}

                                    {/* The same four pages as the desktop bar,
                                        in the same order. The sheet is the
                                        only navigation below md, so anything
                                        missing here is unreachable on a
                                        phone — which is where most of these
                                        links are opened from. */}
                                    {!signedIn && (
                                        <>
                                            <p className="text-eyebrow uppercase tracking-eyebrow text-muted-foreground">
                                                Explore
                                            </p>
                                            <div className="mt-4 flex flex-col">
                                                {MARKETING_LINKS.map((l) => (
                                                    <SheetClose asChild key={l.testId}>
                                                        <Link
                                                            to={l.to}
                                                            data-testid={`${l.testId}-mobile`}
                                                            className="border-b border-border py-3.5 font-serif text-h3 leading-tight text-foreground transition-colors duration-200 hover:text-primary-ink"
                                                        >
                                                            {l.label}
                                                        </Link>
                                                    </SheetClose>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </nav>

                                <div className="border-t border-border px-6 py-6">
                                    {checking ? (
                                        <div
                                            aria-hidden
                                            className="h-11 w-full animate-pulse rounded-full bg-muted"
                                        />
                                    ) : signedIn ? (
                                        <>
                                        {user.has_password && (
                                            <SheetClose asChild>
                                                <Link
                                                    to="/account/password"
                                                    data-testid={`${EMAIL_AUTH.changeLink}-mobile`}
                                                    className="mb-3 flex min-h-[2.75rem] items-center text-meta text-muted-foreground transition-colors duration-200 hover:text-foreground"
                                                >
                                                    Change password
                                                </Link>
                                            </SheetClose>
                                        )}
                                        <Button
                                            data-testid="nav-logout-btn-mobile"
                                            onClick={handleLogout}
                                            variant="outline"
                                            className="h-11 w-full rounded-full border-border bg-transparent text-foreground hover:bg-tint/5"
                                        >
                                            Log out
                                        </Button>
                                        </>
                                    ) : (
                                        <div className="flex flex-col gap-3">
                                            <SheetClose asChild>
                                                <Link
                                                    to="/signup"
                                                    data-testid="nav-signup-link-mobile"
                                                >
                                                    <Button className="h-11 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover">
                                                        Sign up
                                                    </Button>
                                                </Link>
                                            </SheetClose>
                                            <SheetClose asChild>
                                                <Link
                                                    to="/login"
                                                    data-testid="nav-login-link-mobile"
                                                    className="py-2 text-center text-meta text-muted-foreground transition-colors duration-200 hover:text-foreground"
                                                >
                                                    Log in
                                                </Link>
                                            </SheetClose>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </SheetContent>
                    </Sheet>
                </div>
            </div>
        </header>
    );
};
