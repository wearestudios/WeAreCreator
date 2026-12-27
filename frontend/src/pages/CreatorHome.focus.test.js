import { focusFor } from "@/components/creator/focus";

const BRIEF = { id: "c1", title: "A tasting", brand_name: "Lotus Lane" };
const home = (profile, extra = {}) => ({
    profile,
    collaborations: { active: [] },
    invitations: [],
    suggested_campaigns: [BRIEF],
    profile_completeness: { percent: 60, complete: false },
    ...extra,
});

test("a profile nobody has sent us leads to the builder, not to a brief", () => {
    const focus = focusFor(home({ verification_status: "pending" }));
    expect(focus.title).toBe("Complete your profile");
    expect(focus.to).toBe("/onboarding/creator");
});

test("a finished one asks to be sent", () => {
    const focus = focusFor(
        home({ verification_status: "pending" }, { profile_completeness: { complete: true } }),
    );
    expect(focus.action).toBe("Submit for review");
});

test("one that is with us, or checked, goes to a brief", () => {
    const sent = { verification_status: "pending", submitted_for_review_at: "2026-12-20T00:00:00Z" };
    expect(focusFor(home(sent)).to).toBe("/campaigns/c1");
    expect(focusFor(home({ verification_status: "verified" })).to).toBe("/campaigns/c1");
});
