// The marketing site's own map, in one place.
//
// The footer is on every page a signed-out person can land on, and the list
// below is the only definition of where anything is. `FOOTER_COLUMNS` is mirrored by `FOOTER_COLUMNS` in
// `backend/server.py`, which builds the sitemap from it, and a unit test fails
// if the two drift: the same arrangement `followerTiers.js` and
// `shootWindows.js` use, for the same reason.
//
// Paths only — no origin.

export const CONTACT_EMAIL = "creators@wearemonk.in";

/**
 * The two partners, as one list.
 *
 * **Written once because two surfaces render it** — the contact page and the
 * footer — and a number written twice is a number that moves once. The stored
 * form is bare E.164, which is what a `tel:` and a `wa.me` href both want;
 * `formatPhone` builds the spaced reading form from it rather than a second
 * spelling being kept beside the first.
 *
 * **Both get a WhatsApp link as well as a phone one.** This business runs on
 * WhatsApp — every OTP and every notification in this product is delivered
 * there — so a contact page offering only a voice call is offering the wrong
 * door.
 */
export const CONTACT_PEOPLE = [
    { name: "Renukesh", role: "Co-founder", phone: "+919916154048" },
    { name: "Vinay Nagaraju", role: "Co-founder", phone: "+919686500765" },
];

/** `+919916154048` → `+91 99161 54048`. Display only; hrefs take the raw value. */
export function formatPhone(e164) {
    const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
    return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** What a `wa.me` link wants: the digits, no `+`. */
export function whatsappHref(e164) {
    return `https://wa.me/${e164.replace(/\D/g, "")}`;
}

/**
 * The case-study shelf.
 *
 * **Server-rendered by the backend**, like `/c/{id}` and `/brands/{id}`, so
 * everything that points at it uses a plain `<a>` rather than a `<Link>` — a
 * router link is swallowed by the SPA and answered with the catch-all. Named
 * here because three places link to it (the footer and both proof strips) and
 * a path written out three times is a path that moves twice.
 *
 * Mirrors `CASE_STUDY_PATH` in `server.py`.
 */
export const WORK_PATH = "/work";

// `external` marks a destination the router must not handle — today only the
// mailto. The audience pages used to be marked too, back when the backend
// rendered them and a <Link> would have been swallowed by the SPA's
// catch-all. They are ordinary routes now.
export const FOOTER_COLUMNS = [
    {
        heading: "Product",
        links: [
            { label: "For brands", to: "/for-brands" },
            { label: "For creators", to: "/for-creators" },
            // **`external`, and not because it leaves the site.** `/work` is
            // server-rendered by the backend like `/c/{id}` (see PREVIEW.md),
            // so a `<Link>` would be answered by the router's catch-all.
            { label: "Our work", to: WORK_PATH, external: true },
        ],
    },
    {
        heading: "Company",
        links: [
            // **The only link to `/about`, on purpose.** It is the studio's
            // story rather than the product's argument, so it is not in the
            // menu (`MARKETING_LINKS`).
            { label: "About", to: "/about" },
            { label: "Contact", to: "/contact" },
        ],
    },
    {
        heading: "Legal",
        links: [
            { label: "Terms", to: "/terms" },
            { label: "Privacy", to: "/privacy" },
        ],
    },
];

/**
 * The logged-out menu, in the order somebody reads it: which audience am I,
 * then how to reach a person. How it works and why us are sections of
 * home and `/for-brands` rather than pages of their own.
 *
 * `components/marketing/MarketingNavbar.jsx` renders these. The shared
 * `components/Navbar.jsx` keeps its own copy of the same links, deliberately —
 * it is on nineteen authenticated surfaces and is out of scope for marketing
 * changes, so it is left alone rather than edited to import this. A unit test
 * compares the two lists, because two copies is exactly how one of them ends
 * up pointing at a page that moved.
 */
export const MARKETING_LINKS = [
    { to: "/for-brands", label: "For brands", testId: "nav-for-brands" },
    { to: "/for-creators", label: "For creators", testId: "nav-for-creators" },
    { to: "/contact", label: "Contact", testId: "nav-contact" },
];

/** The marketing pages, for the sitemap and for tests that walk them all. */
export const MARKETING_PATHS = ["/", "/for-brands", "/for-creators", "/about"];

/**
 * Paths that used to be pages, and where each one lives now.
 *
 * `/how-it-works` lands on the homepage's "How it works" section, which shows
 * the four steps from both sides as the old page did; `/why-weare` was folded
 * into `/for-brands`. The anchor is the section's `id`, and `Home` scrolls to
 * it on arrival, because a client-side redirect renders the page after the
 * browser has already looked for the hash.
 * The audience pages kept their `/for-` paths, because changing a path breaks
 * every link and search result pointing at it. **Both retired paths redirect
 * rather than 404**: they are in the footers of old WhatsApp forwards and in
 * search indexes, and a link that used to work landing on "not found" is the
 * site looking abandoned. App.js renders these as `<Navigate replace>`, and
 * `vercel.json` carries the same list as 301s, which is what a crawler and a
 * pasted link actually meet. A test keeps the three in step.
 */
export const RETIRED_MARKETING_PATHS = [
    ["/how-it-works", "/#how-it-works"],
    ["/why-weare", "/for-brands"],
];

/** The year the copyright line prints. Read at render, not hardcoded — a
 *  stale year is the cheapest possible signal that a site is unmaintained. */
export const copyrightYear = () => new Date().getFullYear();
