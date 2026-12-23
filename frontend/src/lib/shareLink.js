// Whether a campaign has a public page to share right now.
//
// The mirror of the checks in `public_campaign_page` (backend/server.py): it
// serves a brief that is live and public, and answers 404 for anything else.
// Offering a link outside those states copies a dead one, so every owner-side
// surface asks here. `test_share_link.py` fails if the statuses drift.
import { isPrivate } from "@/lib/visibility";

export const SHAREABLE_STATUSES = ["open", "upcoming"];

export const canShare = (campaign) =>
    Boolean(campaign) && !isPrivate(campaign) && SHAREABLE_STATUSES.includes(campaign.status);

/**
 * What the public address ends in: the campaign's `CM` id. Creator and brand
 * responses carry it as `share_code`, staff ones as `reference`; a record with
 * neither falls back to its own id, which the page also answers to.
 */
export const shareCode = (campaign) =>
    [campaign?.share_code, campaign?.reference].find((c) => /^CM\d{8}$/.test(c || "")) ||
    campaign?.id;

/** Why there is no link, in words, or null when the state needs no explaining. */
export function whyNoShareLink(campaign) {
    if (!campaign || canShare(campaign)) return null;
    if (["closed", "completed"].includes(campaign.status)) return null;
    if (isPrivate(campaign)) {
        return "This campaign is invite-only, so it has no public link.";
    }
    if (campaign.status === "in_progress") {
        return "This campaign is full, so its public link is off.";
    }
    if (campaign.status === "paused") {
        return "The public link is off while this campaign is paused.";
    }
    return "The link to share appears here once this campaign is live.";
}
