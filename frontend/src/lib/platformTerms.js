// Keeping the work on the platform, and what a creator gets for it.
//
// Mirrors `CIRCUMVENTION_TERMS`, `CIRCUMVENTION_REASONS`,
// `CIRCUMVENTION_REASON_LABELS` and `PLATFORM_PROTECTIONS` in
// `backend/server.py`; a unit test fails if they drift — the same arrangement
// `followerTiers.js` and `shootWindows.js` use, for the same reason: the
// clause appears on the signup screen *before* any account exists to fetch a
// profile for, so it cannot be served, and two copies with nothing holding
// them together is how a rule ends up worded one way in the thing somebody
// agreed to and another way in the thing they are held to.
//
// `PLATFORM_PROTECTIONS` is here as a fallback only — the creator dashboard
// receives it from the server, which is the authority.

export const CIRCUMVENTION_TERMS =
    "Work introduced through WeAre Creators must stay on WeAre Creators. " +
    "If a brand you met through a campaign here asks you to arrange " +
    "payment or scheduling directly with them, outside the platform, " +
    "decline and tell us. Taking a collaboration off-platform means " +
    "losing your account, and with it the paid campaigns, the fee agreed " +
    "in writing before you shoot, the payment protection, the dispute " +
    "cover and your delivery record.";

// What somebody flagging a suspected off-platform deal is reporting. A short
// list rather than free text, because the reason is what the review queue
// sorts on; the evidence note beside it is where the detail goes.
export const CIRCUMVENTION_REASONS = [
    { value: "direct_payment", label: "Payment arranged directly with the brand" },
    { value: "direct_scheduling", label: "Shoot arranged directly with the brand" },
    { value: "asked_to_go_offline", label: "Asked the brand to work outside the platform" },
    { value: "brand_reports_it", label: "The brand reported off-platform work" },
    { value: "other", label: "Other" },
];

export const PLATFORM_PROTECTIONS = [
    {
        key: "fee_in_writing",
        title: "Your fee, agreed before you shoot",
        detail:
            "The fee is recorded on the collaboration with a name and a " +
            "date, so both sides see the same amount.",
    },
    {
        key: "payment_protection",
        title: "Payment after approval",
        detail:
            "Once your content is approved, we collect the payment from the " +
            "brand. You keep 100% of the fee.",
    },
    {
        key: "dispute_cover",
        title: "Dispute support",
        detail:
            "If a brand refuses delivered work or a payment stalls, you can " +
            "raise a dispute. A person on our team decides it, using the " +
            "messages and dates on record.",
    },
    {
        key: "reliability_record",
        title: "Your delivery record",
        detail:
            "Every campaign you finish on time adds to a record that brands " +
            "can see.",
    },
    {
        key: "brief_flow",
        title: "Regular campaigns",
        detail:
            "Paid work from verified brands, matched to your profile.",
    },
];

export function circumventionReasonLabel(value) {
    return (CIRCUMVENTION_REASONS.find((r) => r.value === value) || {}).label || value;
}
