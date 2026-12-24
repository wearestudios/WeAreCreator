// Where a campaign has got to, in the five steps a person would name.
//
// The server's statuses are the record; this only orders them for the status
// bar and says what each one means. `upcoming` is a live campaign: it takes
// applications and its share link works before its start date.
const STAGES = [
    { key: "draft", label: "Draft" },
    { key: "review", label: "In review" },
    { key: "live", label: "Live" },
    { key: "in_progress", label: "In progress" },
    { key: "completed", label: "Completed" },
];

const STAGE_OF = {
    draft: "draft",
    pending_review: "review",
    upcoming: "live",
    open: "live",
    in_progress: "in_progress",
    completed: "completed",
    closed: "completed",
};

const NOTES = {
    draft: "Creators can't see it until it goes live.",
    pending_review: "Waiting for WeAre to approve it.",
    upcoming: "Creators can apply now. It hasn't started yet.",
    open: "Creators can see it and apply.",
    in_progress: "Every place is filled. The creators are making their posts.",
    paused: "It takes no applications until it is resumed.",
    completed: "Its dates are over.",
    closed: "It was closed and takes no more applications.",
};

/**
 * The steps, the current one, and a sentence about it. A campaign WeAre posted
 * is never reviewed, so it has no review step. A paused one stands on the step
 * it was paused from.
 */
export function campaignStages(campaign) {
    const status = campaign?.status;
    const paused = status === "paused";
    const current =
        STAGE_OF[paused ? campaign.paused_from_status : status] || (paused ? "live" : "draft");
    const steps = STAGES.filter(
        (s) => s.key !== "review" || current === "review" || !campaign?.posted_by_weare,
    ).map((s) =>
        s.key === "completed" && status === "closed" ? { ...s, label: "Closed" } : s,
    );
    const at = steps.findIndex((s) => s.key === current);
    return {
        steps,
        at,
        paused,
        label: paused ? "Paused" : steps[at].label,
        note: NOTES[status] || "",
    };
}

const FINISHED = ["completed", "closed"];

export const isFinished = (campaign) => FINISHED.includes(campaign?.status);
