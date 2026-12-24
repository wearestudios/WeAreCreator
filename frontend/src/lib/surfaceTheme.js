/**
 * Which surface a route is on.
 *
 *   PRODUCT     light — the default, and the absence of the attribute
 *   MARKETING   navy (`data-theme="dark"`) — everything a signed-out
 *               stranger can land on, which was drawn for the navy set and is
 *               deliberately not redrawn by the move to light
 *
 * **The line is authentication, and it is drawn on the path rather than on
 * the session.** The session is not known at first paint, and the one thing
 * this has to get right is the first paint — a dashboard that flashes navy
 * before turning light is the exact failure the pre-paint script exists to
 * prevent. Every product route requires auth anyway, so the path is a
 * faithful proxy and is available synchronously.
 *
 * **The attribute goes on `<html>`.** A wrapper `<div data-theme>` is the
 * obvious version and does not work: Radix portals every dialog, sheet,
 * popover, the command palette and every toast into `document.body`, so a
 * wrapper-scoped surface would leave all of them on the wrong one.
 *
 * Three places have to agree and do:
 *   - `public/index.html` applies it before first paint;
 *   - `SurfaceGuard` in `App.js` re-applies it on every navigation;
 *   - `index.css` defines what the attribute means.
 *
 * This replaced `consoleTheme.js`, which did the same job pointing the other
 * way — light was an admin's opt-in and everything else was dark. It has now
 * turned a second time: **light is `:root`, and dark is something a route or
 * an account has to ask for.** Nothing reaches it by default — not an unset
 * attribute, not a failed script, and not an operating system set to dark.
 */

export const THEMES = ["dark", "light"];

/** The one key, spelled once. */
export const THEME_STORAGE_KEY = "weare:console-theme";

/** Where an admin's own choice still applies. */
export const CONSOLE_PATH_PREFIX = "/admin";

export const isConsolePath = (pathname) =>
    String(pathname || "").startsWith(CONSOLE_PATH_PREFIX);

/**
 * The authenticated product, by path prefix.
 *
 * `/admin/login` is in here on purpose: it is a staff doorway, not an
 * acquisition surface, and nobody lands on it from a search. `/login` and
 * `/signup` are deliberately *not* — those are the end of the marketing
 * journey, and a stranger arriving there has been reading navy for three
 * pages.
 */
export const PRODUCT_PREFIXES = [
    "/dashboard",
    "/onboarding",
    "/profile",
    "/admin",
    "/manager",
    "/calendar",
    "/check-in",
    // **The brief feed and a brief's page are in here now, and that reverses
    // the split below.** They were marketing because a creator can browse
    // them signed out, which is true and was the wrong thing to decide on:
    // the creator who matters is the one who is signed in, and finding a
    // brief and pitching for it is the core of what they came to do. Sending
    // them from a Geist dashboard to an Inter Tight navy feed, mid-task,
    // made one product read as two — which is the complaint this whole
    // makeover started from.
    //
    // It is done on the path for everybody rather than on the session,
    // because the session is not known at first paint and a feed that
    // flashes navy is the failure the pre-paint script exists to prevent. A
    // signed-out stranger therefore gets the app surface here too, which is
    // the honest reading of what the page is: a list of jobs, not an
    // argument for the product. The pages that *are* the argument — home,
    // `/for-brands`, `/for-creators` — are untouched, and so is the
    // server-rendered `/c/{id}`, which is the link we send on WhatsApp and
    // never reaches this script.
    //
    // This subsumes the `/campaigns/new` and `/campaigns/{id}/edit` special
    // cases that used to sit in `isProductPath`, which existed only to pull
    // the brand's authoring screens out of a marketing prefix.
    "/campaigns",
    // The trailing slash matters, the way it does in robots.txt: this is the
    // brand's own console, and `/brands/{id}` — the public brand page — must
    // stay on marketing.
    "/brand/",
];

/**
 * The public pages drawn on the light set.
 *
 * Home, `/for-brands` and `/for-creators` were rebuilt on a light ground with exactly
 * one navy band each — the inversion is what marks that band as the one that
 * matters, and it only works if the page around it is light. The rest of the
 * marketing surface (contact, the legal pages, sign-in, the 404, the brief
 * feed) keeps the navy set it was drawn for. `/about` is light because it is
 * home's "Who built it" section moved to a page of its own, drawn for the
 * light ground it left. **Exact paths, not prefixes**:
 * `/brands/{id}` is the server-rendered brand page and is not one of these.
 */
export const LIGHT_MARKETING_PATHS = ["/", "/for-brands", "/for-creators", "/about"];

export function isLightMarketingPath(pathname) {
    const path = String(pathname || "/");
    const bare = path.length > 1 ? path.replace(/\/+$/, "") : path;
    return LIGHT_MARKETING_PATHS.includes(bare);
}

/**
 * Whether a path is a product screen.
 *
 * **The whole `/campaigns` prefix is product now** — see the note on it in
 * `PRODUCT_PREFIXES`. It used to be split, with the feed and a brief's page
 * on marketing because they are readable signed out and the two authoring
 * routes carved back out by name; the carve-outs are gone with the split.
 */
export function isProductPath(pathname) {
    const path = String(pathname || "/");
    return PRODUCT_PREFIXES.some(
        (p) => path === p.replace(/\/$/, "") || path.startsWith(p),
    );
}

/**
 * The console theme this admin has chosen, or `null` if they never have.
 *
 * **`null` is a real answer** — the difference between "follow this machine"
 * and "they picked light", and only the first should change when somebody
 * switches their OS at dusk.
 */
export function storedTheme() {
    try {
        const value = window.localStorage?.getItem(THEME_STORAGE_KEY);
        return THEMES.includes(value) ? value : null;
    } catch {
        // Private windows and blocked site data throw on access rather than
        // returning null. The console still has to render.
        return null;
    }
}

/**
 * The local cache of the account's choice.
 *
 * The account is the record — see `PUT /auth/me/console-theme` — and this is
 * what lets the pre-paint script know the answer before any request has been
 * made.
 */
export function rememberTheme(theme) {
    try {
        if (theme === null) window.localStorage?.removeItem(THEME_STORAGE_KEY);
        else if (THEMES.includes(theme))
            window.localStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch {
        // Not being able to remember it is a worse experience, not a broken
        // one: the server still has the choice and the next `/auth/me`
        // brings it back.
    }
}

/**
 * **The signed-in app, as opposed to the light surface.** Every product path
 * is light, but the console's own sign-in screen is an auth screen and keeps
 * the public site's type, so it is the one product path outside the app.
 * Inside it Geist is the one sans and Bricolage Grotesque is reachable only through
 * `.app-title` — see "The app's type" in index.css.
 *
 * **This must agree with the pre-paint script in `public/index.html`**, the
 * same arrangement `isProductPath` keeps; `test_app_type.py` holds both.
 */
export const APP_SURFACE = "app";
export const APP_EXCLUDED_PATHS = ["/admin/login"];

export function isAppPath(pathname) {
    const path = String(pathname || "/");
    const bare = path.length > 1 ? path.replace(/\/+$/, "") : path;
    if (APP_EXCLUDED_PATHS.includes(bare)) return false;
    return isProductPath(path);
}

/** Write the app scope onto the document — on `<html>`, so a dialog Radix
 * portals into `<body>` is inside it too. The only writer besides the
 * pre-paint script, and it never touches a `data-surface` it did not set. */
export function applyAppScope(pathname) {
    const root = document?.documentElement;
    if (!root) return;
    if (isAppPath(pathname)) root.setAttribute("data-surface", APP_SURFACE);
    else if (root.getAttribute("data-surface") === APP_SURFACE) root.removeAttribute("data-surface");
}

/** Write it onto the document. The only place the attribute is set. */
export function applyTheme(theme) {
    const root = document?.documentElement;
    if (!root) return;
    if (theme === "dark") root.setAttribute("data-theme", "dark");
    // Light is the absence of the attribute, so the default state of the
    // document is the app — and a bug that fails to set anything fails to
    // light, which is legible everywhere.
    else root.removeAttribute("data-theme");
    // Native controls — scrollbars, form widgets, the spinner inside a
    // `datetime-local` — take their cue from this and nothing else. Without
    // it a light product keeps dark scrollbars, which is the tell that a
    // surface was painted on rather than applied.
    root.style.colorScheme = theme === "light" ? "light" : "dark";
}

/**
 * The surface for a path, given what the account says about the console.
 *
 * One reader, so the pre-paint script, the guard and the account menu cannot
 * disagree. Marketing is never overridable — an admin's console preference is
 * a preference about *their console*, not a licence to repaint the home page.
 */
export function surfaceFor(pathname, accountTheme) {
    if (!isProductPath(pathname)) return isLightMarketingPath(pathname) ? "light" : "dark";
    if (!isConsolePath(pathname)) return "light";
    // Inside the console only: an explicit choice wins, then this browser's
    // cache of one, then light. **The operating system is not consulted** —
    // it used to be, which meant every admin on a dark-mode laptop got the
    // navy console without ever choosing it. Dark is an opt-in now.
    if (THEMES.includes(accountTheme)) return accountTheme;
    return storedTheme() || "light";
}

/** Back-compat for the account menu, which only ever asks about the console. */
export function resolveTheme(accountTheme) {
    if (THEMES.includes(accountTheme)) return accountTheme;
    return storedTheme() || "light";
}
