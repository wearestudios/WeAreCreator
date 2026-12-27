// What the creator's home leads with, worked out from the dashboard payload.
//
// The server says what each job needs next (`next_action`); this only picks
// which job is the one to show, and says it in three or four words.
import { daysFromToday, formatDate, formatTime } from "@/lib/time";

const TITLES = {
    book_slot: ["Choose a time for your shoot", "Book a time"],
    confirm_address: ["Confirm your address", "Confirm address"],
    confirm_received: ["Has your parcel arrived?", "Mark as received"],
    submit_draft: ["Submit your draft", "Submit your draft"],
    submit_content: ["Submit your content", "Submit your content"],
    resubmit_content: ["Your content is in review", "View details"],
    resubmit_draft: ["Your draft is in review", "View details"],
    add_payout_details: ["Add your payout details", "Add payout details"],
};

/** "Today", "Tomorrow", "Saturday", then a date once a weekday is ambiguous. */
export const dayWord = (iso) => {
    const away = daysFromToday(iso);
    if (away === 0) return "Today";
    if (away === 1) return "Tomorrow";
    if (away > 1 && away < 7) return formatDate(iso, { weekday: "long", day: undefined, month: undefined, year: undefined });
    return formatDate(iso, { day: "numeric", month: "long", year: undefined });
};

/** My work, opened on one job. */
export const jobLink = (collab) => `/dashboard/work?job=${collab.id}`;

const coverOf = (row) => ({
    id: row.campaign_id,
    cover_image_url: row.cover_image_url,
    brand_name: row.brand_name,
    title: row.campaign_title,
});

const isComing = (row) =>
    row.next_action?.action === "attend" &&
    row.slot_starts_at &&
    daysFromToday(row.slot_starts_at) >= 0;

/** Today's shoot, then what this creator has to do, then the next shoot. */
const rank = (row) => {
    if (isComing(row)) return daysFromToday(row.slot_starts_at) <= 1 ? 0 : 2;
    if (row.next_action?.waiting_on === "you") return 1;
    return 3;
};

const jobFocus = (row) => {
    const title = row.campaign_title || "Untitled campaign";
    if (isComing(row)) {
        const address = row.venue?.address;
        return {
            id: row.id,
            campaign: coverOf(row),
            title: dayWord(row.slot_starts_at),
            line: `${title}, ${formatTime(row.slot_starts_at)}`,
            action: address ? "Get directions" : "View details",
            directions: address
                ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
                : null,
            to: jobLink(row),
        };
    }
    const [headline, action] = TITLES[row.next_action?.action] || [title, "View details"];
    return {
        id: row.id,
        campaign: coverOf(row),
        title: headline,
        line: headline === title ? row.next_action?.label : `${title}, ${row.brand_name || "the brand"}`,
        action,
        to: jobLink(row),
        booking: row.next_action?.action === "book_slot",
    };
};

export const focusFor = (data) => {
    const active = data.collaborations?.active || [];
    if (active.length > 0) {
        const [first] = [...active].sort(
            (a, b) =>
                rank(a) - rank(b) ||
                String(a.slot_starts_at || "9").localeCompare(String(b.slot_starts_at || "9")),
        );
        return jobFocus(first);
    }

    const invitation = (data.invitations || []).find((i) => i.open);
    if (invitation) {
        return {
            id: invitation.id,
            campaign: { ...coverOf(invitation), title: invitation.campaign_title || invitation.title },
            title: "You have an invitation",
            line: [invitation.campaign_title || invitation.title, invitation.brand_name]
                .filter(Boolean)
                .join(", "),
            action: "View invitation",
            to: "/dashboard/work?tab=waiting",
        };
    }

    // Nobody can pitch until we have checked them, so a brief is the wrong
    // thing to send somebody to while their profile is still theirs to finish.
    const profile = data.profile || {};
    if (profile.verification_status === "pending" && !profile.submitted_for_review_at) {
        const ready = Boolean(data.profile_completeness?.complete);
        return {
            id: null,
            campaign: null,
            title: ready ? "Submit your profile" : "Complete your profile",
            line: ready
                ? "Your profile is complete. Submit it for review so that you can apply to campaigns."
                : "Brands can see you once your profile is complete and approved.",
            action: ready ? "Submit for review" : "Continue",
            to: "/onboarding/creator",
        };
    }

    const [brief] = data.suggested_campaigns || [];
    if (brief) {
        return {
            id: null,
            campaign: brief,
            title: "Recommended campaign",
            line: [brief.title, brief.brand_name].filter(Boolean).join(", "),
            action: "View campaign",
            to: `/campaigns/${brief.id}`,
        };
    }

    return {
        id: null,
        campaign: null,
        title: "Find your next campaign",
        line: "Each campaign shows the fee and the shoot dates.",
        action: "Browse campaigns",
        to: "/campaigns",
    };
};
