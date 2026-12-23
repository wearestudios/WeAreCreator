// What a brief actually offers, and how to say it.
//
// Four kinds, all of them a brand's to choose:
//
//   fixed       the budget is the fee
//   negotiated  the budget is a guide; the number is agreed offline
//   travel      no fee, a set travel allowance for each creator
//   barter      no money — a meal, a stay, a product
//
// **Barter was WeAre-only and is not any more.** It was refused on every brand
// write path, because it is the arrangement most easily used to get a shoot out
// of a creator for nothing \u2014 and the creator survey is the strongest evidence
// for that rule there has ever been. It opened because a brand that cannot post
// barter posts it as "negotiated" and settles the truth over WhatsApp, which is
// the same arrangement with none of the record. See `BRAND_COMPENSATION_TYPES`
// in server.py for the full reasoning and the mitigations that shipped with it.
//
// So BRAND_COMPENSATION_OPTIONS now carries all four. The option is genuinely
// present rather than present and disabled \u2014 a disabled control is a thing
// somebody re-enables from devtools, and the server is the enforcement either
// way. What a brand still cannot do is post barter without saying what is on
// offer, which the form collects and the server refuses without.

/** The full set. Admin-facing only. */
export const ALL_COMPENSATION_OPTIONS = [
    {
        value: "fixed",
        label: "Fixed fee",
        blurb: "The budget below is what each creator is paid.",
    },
    {
        value: "negotiated",
        label: "Negotiated",
        blurb: "A guide price. You agree the real number with each creator.",
    },
    {
        value: "travel",
        label: "Travel allowance",
        blurb: "No fee — each creator is paid a set amount for getting there.",
    },
    {
        value: "barter",
        label: "Barter",
        blurb: "No fee — a meal, a stay or a product. Say what it is below.",
    },
];

/**
 * What a brand may post. Derived from the full list rather than written out
 * again, so another kind added above cannot silently appear here — it has to
 * be named in BRAND_ALLOWED first, which is a decision about who can post it.
 *
 * All four today. Mirrors `BRAND_COMPENSATION_TYPES` in server.py and a unit
 * test fails if the two drift.
 */
const BRAND_ALLOWED = ["fixed", "negotiated", "travel", "barter"];
export const BRAND_COMPENSATION_OPTIONS = ALL_COMPENSATION_OPTIONS.filter((o) =>
    BRAND_ALLOWED.includes(o.value),
);

export const DEFAULT_COMPENSATION_TYPE = "fixed";

/** Campaigns written before the field existed were all paid, fixed-fee briefs. */
export const compensationType = (campaign) =>
    campaign?.compensation_type || DEFAULT_COMPENSATION_TYPE;

export const isBarter = (campaign) => compensationType(campaign) === "barter";

/**
 * A brief that pays a travel allowance and no fee. The amount is real and
 * goes through payment like any other; what it must never be called is a fee.
 */
export const isTravelOnly = (campaign) => compensationType(campaign) === "travel";

/**
 * **The one rupee formatter in the app.** There were seven, written into seven
 * files, and they disagreed: three rounded to the rupee, two printed paise to
 * three places, one returned `null` where the rest drew a dash. A fee shown
 * as 12,000 on one screen and 12,000.5 on the next is two answers to "what
 * was agreed". `test_money_display.py` fails a second definition.
 *
 * Digits only, grouped the Indian way (lakh, crore), paise only when there
 * are any. `formatInr` adds the sign. A missing figure is the `fallback` —
 * `—` by default, because an unknown amount drawn as `0` reads as "agreed,
 * nothing", which is the barter mistake this module exists to prevent.
 */
export const formatRupees = (n, { fallback = "—" } = {}) => {
    const value = typeof n === "string" && n.trim() !== "" ? Number(n) : n;
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};

/** The same figure with the rupee sign, for a slot that shows nothing else. */
export const formatInr = (n, { fallback = "—" } = {}) => {
    const digits = formatRupees(n, { fallback: null });
    return digits == null ? fallback : `₹${digits}`;
};

/**
 * **A fee, where zero is not a fee.**
 *
 * `formatRupees` is right to print `0` as `0` — a total, a count and a
 * balance can all legitimately be zero. A *fee* cannot: this platform has
 * exactly one way to say "no money", and it is barter, which carries a
 * description of what the creator gets instead. So a brief whose
 * `budget_per_creator` is `0` is a brief nobody put a figure on, and
 * `₹0` beside an Apply button reads as "they are paying me nothing" —
 * which is a different claim, and one no brand made.
 *
 * It arrives as `0` rather than as `null` because the brief form posts
 * `Number(budget)` and `Number("")` is `0`, and because
 * `PostCampaignPayload.budget_per_creator` is a required `float`. The form
 * now refuses an empty fee on a fixed brief; a *negotiated* brief with no
 * guide price is a real and ordinary thing, and this is how it reads.
 */
export const feeFigure = (n) => {
    const value = typeof n === "string" && n.trim() !== "" ? Number(n) : n;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
    return value;
};

/** A fee with its sign, blank where no figure was ever named. */
export const formatFee = (n, { fallback = "—" } = {}) =>
    formatInr(feeFigure(n), { fallback });

/**
 * What a collaboration is worth, said truthfully for its kind of money.
 *
 * A barter collaboration has no amount — `agreed_amount` is `null` on purpose
 * — so falling back to the creator's quote (which is what the creator's card
 * did) printed a rupee figure nobody agreed, on a brief that pays a dinner.
 * Barter reads as barter, with the terms beside it when the server sent them.
 */
export function formatCollabMoney({ compensationType: kind, agreed, quoted, barterTerms } = {}) {
    if (kind === "barter") {
        return { text: barterTerms ? `Barter · ${barterTerms}` : "Barter", isBarter: true };
    }
    const figure = agreed ?? quoted;
    if (kind === "travel") {
        return { text: `${formatInr(figure)} travel allowance`, isBarter: false, isTravel: true, quoted: false };
    }
    return { text: formatInr(figure), isBarter: false, quoted: agreed == null && quoted != null };
}

/**
 * The fee as a creator should read it.
 *
 * A barter brief still carries whatever budget it was posted with — an admin
 * converting a paid campaign doesn't erase the figure, so that reverting isn't
 * lossy. That makes rendering `budget_per_creator` unconditionally a lie, which
 * is exactly the failure this whole feature exists to prevent. Every surface
 * that shows money goes through here.
 *
 * @returns {{ text: string, amount: string|null, suffix: string|null, isBarter: boolean }}
 *   `text` is the whole thing for a one-line slot. `amount`/`suffix` are for
 *   the places that set the rupee figure in a larger type size.
 */
export function formatCompensation(campaign, { per = null } = {}) {
    const kind = compensationType(campaign);
    const tail = per ? ` ${per}` : "";

    if (kind === "barter") {
        return { text: "Barter", amount: null, suffix: null, isBarter: true };
    }

    const rupees = formatRupees(feeFigure(campaign?.budget_per_creator), { fallback: null });
    if (rupees == null) {
        // Nobody named a figure. On a negotiated brief that is the ordinary
        // state and worth saying — the fee is agreed per creator, so a
        // dash would read as a brief with something missing. On a fixed
        // brief it is a brief that should not exist, and a dash is the
        // honest answer rather than inventing one.
        const text = kind === "negotiated" ? "Fee negotiable" : "—";
        return { text, amount: null, suffix: null, isBarter: false };
    }
    // "up to" rather than a bare figure: on a negotiated brief the budget is a
    // ceiling somebody will argue about, and showing it as a fee sets up the
    // conversation to feel like a cut.
    const suffix =
        kind === "negotiated" ? "negotiable" : kind === "travel" ? "travel allowance" : null;
    return {
        text: `₹${rupees}${tail}${suffix ? ` · ${suffix}` : ""}`,
        amount: rupees,
        suffix,
        isBarter: false,
    };
}

/** The short label for a chip or a meta row. */
export const compensationLabel = (campaign) =>
    ALL_COMPENSATION_OPTIONS.find((o) => o.value === compensationType(campaign))?.label ||
    "Fixed fee";
