/**
 * The public pages' words, in one place.
 *
 * The pages hold layout and this holds every sentence, so a claim can be read
 * and checked without walking JSX. The tests evaluate this module in node:
 * `test_site_claims.py` and `test_site_promises.py` hold what it says against
 * the code that makes it true, and `test_marketing_pages.py` holds how much of
 * it there may be.
 *
 * **One idea to a card.** A card is a title and at most one line. A second
 * point is a second card, and it has to earn its place on the page.
 *
 * Invented names only (Tanvi, Meera, Dev). No client, no creator and nobody at
 * WeAre is named here.
 */

/**
 * The AI features the public site may talk about, one switch each.
 *
 * - A switch is flipped to `true` **only in the PR that ships that feature to
 *   brands or creators** — the route, its module and the screen together. A
 *   line on a public page about something a visitor cannot use yet is a claim
 *   the product does not keep.
 * - **Every AI line on the public site renders only while its switch is
 *   `true`**, through `aiLive(key)`. No page reads this object directly.
 * - **If `AI_ENABLED` is ever set to `false` in production, flip these off
 *   too.** The server hides the features when its switch is off; this file is
 *   built into the bundle and cannot read the server's environment, so the
 *   public site would keep advertising a feature that has gone dark.
 *
 * `test_ai_switches.py` fails CI when a switch is `true` and the backend
 * capability it names (the route and its module) does not exist.
 */
export const AI_FEATURES = {
    campaignSummary: true,
    nicheMatching: true,
    briefWriter: true,
};

/** Whether the site may mention this AI feature. Unknown keys are off. */
export function aiLive(key) {
    return AI_FEATURES[key] === true;
}

/** The one WhatsApp door on the public pages. A link, not a name. */
const WHATSAPP_NUMBER = "+919916154048";
const WHATSAPP_TEXT = "Hi, I'd like to talk about a creator campaign.";
export const WHATSAPP_HREF = `https://wa.me/${WHATSAPP_NUMBER.replace(/\D/g, "")}?text=${encodeURIComponent(
    WHATSAPP_TEXT,
)}`;

/** The asks, spelled once each. `cta` is the id `cta_click` reports. */
export const ASK = {
    postBrief: { label: "Post a brief", to: "/signup?role=brand", cta: "post-brief" },
    joinFree: { label: "Join free", to: "/signup?role=creator", cta: "join-free" },
    chatWhatsapp: { label: "Chat on WhatsApp", href: WHATSAPP_HREF, cta: "talk-whatsapp" },
};

export const HOME = {
    meta: {
        title: "Influencer marketing, minus the chasing",
        description:
            "Verified creators, every fee agreed in writing, and the work approved before anyone is paid. Free to post a brief, and no retainer.",
    },
    hero: {
        title: "Creator campaigns, minus the chasing.",
        // Paid, not published: a draft is only reviewed before it goes live
        // on a brief that asks for one, and every brief is approved before
        // the money moves.
        lead: "Verified creators, the fee agreed in writing, and the work approved before anyone is paid.",
    },
    doors: {
        brands: { label: "For brands", title: "Tell us who you want in the room." },
        creators: { label: "For creators", title: "Keep 100% of the fee you agree." },
    },
    steps: {
        title: "From the brief to the results",
        items: [
            { title: "Post a brief", line: "Tell us the place, the budget and the day." },
            { title: "Get a shortlist", line: "We check who applies and agree the fee." },
            { title: "Shoot", line: "They come to you, on a time they booked." },
            { title: "Approve", line: "You see the content and ask for changes." },
            { title: "See the numbers", line: "Views and shares, creator by creator." },
        ],
    },
    promises: [
        {
            key: "writing",
            title: "Every fee in writing",
            line: "Both sides see the same number before anyone shoots.",
        },
        {
            key: "paid",
            title: "Paid within 7 days",
            line: "Counted from the day the content is approved.",
        },
    ],
    // Drawn under the counted figures, and only once a city has been counted.
    proof: { deepest: (city) => `More of our creators are in ${city} than anywhere else.` },
};

export const BRANDS = {
    meta: {
        title: "Influencer campaigns for brands",
        description:
            "Post a brief for free. We find verified creators, agree every fee in writing and run the campaign with you. Our fee sits on top of the creator's, with no retainer.",
    },
    hero: {
        title: "Fill the room with the right people.",
        lead: "Tell us the place and the day. We find the creators, agree the fees and run it with you.",
    },
    shortlist: {
        label: "Your shortlist",
        note: "An example",
        rows: [
            { name: "Tanvi", detail: "34K, food", fee: 8000 },
            { name: "Meera", detail: "61K, skincare", fee: 8000 },
            { name: "Dev", detail: "23K, cafés", fee: 8000 },
        ],
    },
    free: { title: "Free to post", line: "No retainer." },
    promises: [
        {
            key: "fee",
            title: "Our fee is on top",
            line: "The creator keeps all of theirs, so good ones come back.",
        },
        {
            // `_refund_reckoning`: the fee stands only where accepting
            // everybody we shortlisted would have filled the brief.
            key: "refund",
            title: "We cannot fill it? Money back",
            line: "The campaign fee is refunded, unless the creators we shortlisted would have filled it.",
        },
        {
            key: "approve",
            title: "You approve the work",
            line: "Changes are agreed up front, so nobody argues later.",
        },
    ],
    result: {
        title: "Know what it did.",
        label: "Example campaign",
        views: 184200,
        line: "views from six creators",
    },
};

export const CREATORS = {
    meta: {
        title: "Paid briefs for creators",
        description:
            "Real briefs from checked brands. The fee is agreed before you shoot, you keep 100% of it, and it is paid within 7 days of approval. Free to join.",
    },
    hero: {
        title: "Get paid for the table you'd post anyway.",
        lead: "Real briefs from checked brands, with the fee agreed before you shoot.",
    },
    money: { agreed: "You agreed", get: "You get", amount: 12500 },
    protections: [
        {
            key: "number",
            title: "Your number stays yours",
            line: "A brand never gets your phone, email or address.",
        },
        {
            key: "paid",
            title: "Paid within 7 days",
            line: "Counted from the day your content is approved.",
        },
        {
            // Drawn only while the matching behind it is on.
            key: "fit",
            aiKey: "nicheMatching",
            title: "Pick briefs that fit",
            line: "Matched to what you post, your language and your area.",
        },
    ],
    record: {
        title: "Good work follows you",
        line: "Every campaign you finish on time builds your record here.",
    },
};

export const ABOUT = {
    meta: {
        title: "About WeAre Studios, who built it",
        description:
            "WeAre Creators is the tool WeAre Studios built for its own creator campaigns, and the team that runs every brief posted on it.",
    },
    hero: {
        title: "Built by a studio that runs shoots.",
        // Read after the studio's name, which links out when it has an address.
        lead: "made this for its own campaigns first.",
    },
    studio: {
        title: "What the studio does",
        line: "Plans, shoots and runs creator campaigns for brands. This is the tool we use to do it.",
    },
    ask: { title: "Have something in mind?" },
};

export const NOT_FOUND = {
    title: "This table isn't taken.",
    line: "The page has moved, or that brief has closed.",
};
