// An invite whose WhatsApp did not go is still an invite: the creator has it on
// their dashboard and can answer it. The window used to say nothing was sent.
import { countOutcomes, inviteOutcome } from "@/components/admin/InviteCreatorsDialog";

const row = (status, invitation_id) => ({ status, invitation_id });

test("a written invitation counts as invited even when WhatsApp failed", () => {
    expect(inviteOutcome(row("failed", "6b2d"))).toBe("dashboard_only");
    expect(inviteOutcome(row("failed"))).toBe("failed");
    expect(inviteOutcome(row("invited", "6b2d"))).toBe("invited");
});

test("the counts keep the three outcomes apart", () => {
    const results = [row("invited", "a"), row("failed", "b"), row("failed"), row("already_invited")];
    expect(countOutcomes({ results })).toEqual({ invited: 1, quiet: 1, failed: 1 });
});
