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
    postBrief: { label: "Create campaign", to: "/signup?role=brand", cta: "post-brief" },
    joinFree: { label: "Apply as a creator", to: "/signup?role=creator", cta: "join-free" },
    chatWhatsapp: { label: "Chat on WhatsApp", href: WHATSAPP_HREF, cta: "talk-whatsapp" },
};

export const HOME = {
    meta: {
        title: "Influencer marketing, managed end to end",
        description:
            "Verified creators, every fee agreed in writing, and the work approved before anyone is paid. Free to post a campaign, with no retainer.",
    },
    hero: {
        title: "Creator campaigns for brands, managed end to end",
        // Paid, not published: a draft is only reviewed before it goes live
        // on a brief that asks for one, and every brief is approved before
        // the money moves.
        lead: "WeAre finds and verifies the creators, agrees each fee in writing, runs the shoot and reports the results.",
    },
    // One campaign at each stage of the board every running campaign stands
    // on. The names are invented, and the note under them says it is an example.
    board: {
        note: "Example campaigns",
        stages: [
            {
                stage: "Finding creators",
                chip: "4 to review",
                tone: "quiet",
                name: "Winter menu launch",
                brand: "Corner Table",
                bar: [3, 8, "places filled"],
            },
            {
                stage: "Shoot",
                chip: "Saturday, 9:00 am",
                tone: "good",
                name: "Weekend brunch",
                brand: "Third Street Coffee",
                bar: [8, 8, "places filled"],
            },
            {
                stage: "Content review",
                chip: "1 to review",
                tone: "quiet",
                name: "Dessert counter",
                brand: "Corner Table",
                bar: [3, 4, "submitted"],
            },
            {
                stage: "Payment",
                chip: "2 due",
                tone: "waiting",
                name: "Six cocktails",
                brand: "Copper & Clay",
                bar: [8, 10, "paid"],
            },
        ],
    },
    steps: {
        title: "How a campaign runs",
        items: [
            { title: "Create the campaign", line: "Add the venue, the budget and the date." },
            { title: "Review the shortlist", line: "We verify each creator and agree the fee." },
            { title: "Host the shoot", line: "Creators arrive at the time they booked." },
            { title: "Content is reviewed", line: "Changes are requested where they are needed." },
            { title: "See the results", line: "Views and shares for each creator." },
        ],
    },
    creators: "For creators",
    promises: [
        {
            // `COMMISSION_TERMS`: charged to the brand on top of the fee.
            key: "fee",
            title: "You keep your full fee",
            line: "Our commission is charged to the brand.",
        },
        {
            key: "writing",
            title: "Terms are in writing",
            line: "Both sides see the same fee before the shoot.",
        },
        {
            key: "paid",
            title: "Payment within 7 days",
            line: "Counted from the day the content is approved.",
        },
    ],
    // Drawn under the counted figures, and only once a city has been counted.
    proof: { deepest: (city) => `${city} has more of our verified creators than any other city.` },
};

export const BRANDS = {
    meta: {
        title: "Influencer campaigns for brands",
        description:
            "Post a campaign for free. We find verified creators, agree every fee in writing and run the campaign with you. Our commission is added to the creator's fee, with no retainer.",
    },
    hero: {
        title: "Verified creators for your next campaign",
        lead: "Add the venue and the date. We find the creators, agree the fees and manage the campaign.",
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
    free: { key: "free", title: "Free to post", line: "No retainer." },
    promises: [
        {
            key: "fee",
            title: "Commission is added on top",
            line: "The creator receives the full fee they agreed.",
        },
        {
            // `_refund_reckoning`: the fee stands only where accepting
            // everybody we shortlisted would have filled the brief.
            key: "refund",
            title: "Refund if we cannot fill it",
            line: "The campaign fee is refunded, unless the creators we shortlisted would have filled the campaign.",
        },
        {
            key: "approve",
            title: "You approve the work",
            line: "The number of revisions is agreed before the shoot.",
        },
    ],
    result: {
        title: "Results for every campaign",
        label: "Example campaign",
        views: 184200,
        line: "views from six creators",
    },
};

export const CREATORS = {
    meta: {
        title: "Paid campaigns for creators",
        description:
            "Paid campaigns from verified brands. The fee is agreed before you shoot, you keep 100% of it, and it is paid within 7 days of approval. Free to join.",
    },
    hero: {
        title: "Paid campaigns from verified brands",
        lead: "Apply for free, agree the fee before you shoot and keep all of it.",
    },
    money: { agreed: "You agreed", get: "You receive", amount: 12500 },
    protections: [
        {
            key: "number",
            title: "Your contact details stay private",
            line: "A brand never sees your phone number, email or address.",
        },
        {
            key: "paid",
            title: "Payment within 7 days",
            line: "Counted from the day your content is approved.",
        },
        {
            // Drawn only while the matching behind it is on.
            key: "fit",
            aiKey: "nicheMatching",
            title: "Campaigns that suit you",
            line: "Matched to what you post, your language and your area.",
        },
    ],
    record: {
        title: "Your record grows with you",
        line: "Each campaign completed on time is added to your record.",
    },
};

export const ABOUT = {
    meta: {
        title: "About WeAre Studios",
        description:
            "WeAre Creators is the platform WeAre Studios built for its own creator campaigns, and the team that manages every campaign posted on it.",
    },
    hero: {
        title: "Built by a studio that runs campaigns",
        // Read after the studio's name, which links out when it has an address.
        lead: "built this platform for its own campaigns.",
    },
    studio: {
        title: "What the studio does",
        line: "Plans and runs creator campaigns for brands, using this platform.",
    },
    ask: { title: "Plan a campaign with us" },
};

export const NOT_FOUND = {
    title: "Page not found",
    line: "The page may have moved, or the campaign may have closed.",
};
