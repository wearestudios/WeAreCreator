// The queue draws what the server says is ours, and sends a decision that needs
// its own page there instead of pressing Advance, which refuses it.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import { api } from "@/lib/api";
import ActionQueue from "@/components/admin/ActionQueue";
import { ADMIN_QUEUE as IDS } from "@/constants/testIds";

jest.mock("@/lib/api", () => ({
    api: { get: jest.fn(), post: jest.fn() },
    formatApiError: (e) => String(e),
}));
jest.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));

const row = (id, over) => ({
    id,
    creator: { name: "Dev Rao" },
    campaign: { title: "Tasting" },
    updated_at: "2026-12-25T10:00:00+00:00",
    ...over,
});

it("lists a decision of ours that Advance cannot take, and links to its page", async () => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    api.get.mockImplementation(async (url) => ({
        data: url.startsWith("/admin/collaborations")
            ? {
                  by_state: {
                      content_submitted: [
                          row("ours", {
                              state: "content_submitted",
                              next_state: "content_approved",
                              can_advance: false,
                              ours_to_move: true,
                          }),
                          row("theirs", {
                              state: "content_submitted",
                              next_state: "content_approved",
                              can_advance: false,
                              ours_to_move: false,
                          }),
                      ],
                  },
              }
            : [],
    }));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
        root.render(
            <MemoryRouter>
                <ActionQueue />
            </MemoryRouter>,
        ),
    );
    const find = (id) => host.querySelector(`[data-testid="${id}"]`);
    expect(find(IDS.row("collab-ours"))).not.toBeNull();
    expect(find(IDS.row("collab-theirs"))).toBeNull();
    const button = find(IDS.rowPrimaryAction("collab-ours"));
    expect(button.getAttribute("href")).toBe("/admin/collaborations/ours");
    expect(button.textContent).toContain("Approve content");
    await act(async () => root.unmount());
});
