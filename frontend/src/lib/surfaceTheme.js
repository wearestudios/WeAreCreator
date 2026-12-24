/**
 * Light or dark, by route.
 *
 * Every page is light, signed in or not, and light is the absence of the
 * attribute. Dark is an admin's own choice and only applies inside `/admin`.
 * Nothing else reaches it: not a failed script, and not an operating system
 * set to dark.
 *
 * **The attribute goes on `<html>`.** Radix portals every dialog, sheet,
 * popover and toast into `document.body`, so a wrapper would leave all of them
 * on the wrong surface.
 *
 * Three places have to agree and do: `public/index.html` applies it before
 * first paint, `SurfaceGuard` in `App.js` re-applies it on every navigation,
 * and `index.css` defines what it means. The look itself is
 * `data-surface="app"`, written on `<html>` in `public/index.html`: there is
 * one look, so nothing has to decide it.
 */

export const THEMES = ["dark", "light"];

/** The one key, spelled once. */
export const THEME_STORAGE_KEY = "weare:console-theme";

/** Where an admin's own choice still applies. */
export const CONSOLE_PATH_PREFIX = "/admin";

export const isConsolePath = (pathname) =>
    String(pathname || "").startsWith(CONSOLE_PATH_PREFIX);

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
