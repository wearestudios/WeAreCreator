// Where somebody was going before they were asked to sign in.
//
// A creator opens a campaign link we sent them on WhatsApp, signs up, and ends
// up in the profile builder with no idea what happened to the brief. The
// destination has to survive three hops — the server-rendered `/c/{id}` page,
// the sign-up screen, and the builder — and two of those are full page loads
// from different origins, so `location.state` cannot carry it. A query
// parameter can.
//
// **It is validated as an internal path, not merely read.** A `next` taken off
// the address bar and handed to `navigate()` is an open redirect: a link to
// `/signup?next=https://evil.example` phishes somebody through our own domain,
// and the one place it would be clicked is the one place people have been told
// to expect a link from us. So the only shape accepted is a path on this site.

/** The query key. One spelling, because four files read it. */
export const NEXT_PARAM = "next";

/**
 * A safe internal destination from a query string, or null.
 *
 * Accepts a root-relative path and nothing else. Rejected, in order of how
 * likely each is to be an attack rather than a mistake:
 *
 * - anything with a scheme (`https:`, and `javascript:` above all);
 * - `//host`, which a browser reads as protocol-relative and therefore as
 *   another origin, while looking like an ordinary path;
 * - a backslash, which some browsers normalise to `/` — so `/\evil.example`
 *   is `//evil.example` by the time it is followed;
 * - anything not starting with `/`, which would resolve against the current
 *   path and so cannot be reasoned about.
 */
export function readNext(search) {
    let raw;
    try {
        raw = new URLSearchParams(search || "").get(NEXT_PARAM);
    } catch {
        return null;
    }
    return safeNext(raw);
}

/** The same validation, for a value from anywhere else. */
export function safeNext(raw) {
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (!value.startsWith("/")) return null;
    if (value.startsWith("//")) return null;
    if (value.includes("\\")) return null;
    // A control character in a path is never something we generated, and
    // `\n` in particular is how a value gets split across a header.
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f]/.test(value)) return null;
    return value;
}

/**
 * `path` with `next` attached, or `path` unchanged when there is nothing to
 * carry. Keeps whatever query `path` already has — `/signup?role=creator` is
 * the shape the share page links with.
 */
export function withNext(path, next) {
    const safe = safeNext(next);
    if (!safe) return path;
    const joiner = path.includes("?") ? "&" : "?";
    return `${path}${joiner}${NEXT_PARAM}=${encodeURIComponent(safe)}`;
}

/** The current location as a destination to come back to. */
export function hereAsNext(location) {
    const path = `${location?.pathname || ""}${location?.search || ""}`;
    return safeNext(path);
}
