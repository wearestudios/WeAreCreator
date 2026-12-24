// The status bar and the share link, rendered for every state a campaign can
// be in. The share link once rendered nothing on some of them.
import React, { act } from "react";
import { createRoot } from "react-dom/client";

import CampaignStatusBar from "@/components/campaign/CampaignStatusBar";
import ShareLink from "@/components/campaign/ShareLink";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

// Radix positions the window with an observer jsdom does not have.
globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const show = (el) => act(() => root.render(el));
const find = (id) => document.querySelector(`[data-testid="${id}"]`);
const openShare = (c) => {
    show(<ShareLink campaign={c} />);
    act(() => find("share-link-open").click());
};
const campaign = (status, over = {}) => ({
    id: "a1",
    reference: "CM12345678",
    visibility: "public",
    status,
    ...over,
});

const STATUSES = [
    "draft", "pending_review", "upcoming", "open", "in_progress", "paused", "completed", "closed",
];

describe("ShareLink", () => {
    test.each(STATUSES)("shows the link on a %s campaign", (status) => {
        openShare(campaign(status));
        const live = ["open", "upcoming"].includes(status);
        expect(find("share-link-url").value).toMatch(/\/c\/CM12345678$/);
        expect(find("share-link-copy").disabled).toBe(!live);
        expect(Boolean(find("share-link-unavailable"))).toBe(!live);
        if (!live) expect(find("share-link-unavailable").textContent).not.toBe("");
    });

    test("is only a button until it is pressed", () => {
        show(<ShareLink campaign={campaign("open")} />);
        expect(find("share-link-open")).not.toBeNull();
        expect(find("share-link-url")).toBeNull();
    });

    test("an invite-only campaign says so and shows no address", () => {
        openShare(campaign("open", { visibility: "private" }));
        expect(find("share-link-url")).toBeNull();
        expect(find("share-link-unavailable").textContent).toMatch(/invite-only/);
    });
});

describe("CampaignStatusBar", () => {
    test.each([
        ["draft", "draft"],
        ["pending_review", "review"],
        ["upcoming", "live"],
        ["open", "live"],
        ["in_progress", "in_progress"],
        ["completed", "completed"],
        ["closed", "completed"],
    ])("%s stands on %s", (status, stage) => {
        show(<CampaignStatusBar campaign={campaign(status)} />);
        expect(find("campaign-status-bar").dataset.stage).toBe(stage);
        expect(container.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    });

    test("a paused campaign stays on the step it was paused from", () => {
        show(<CampaignStatusBar campaign={campaign("paused", { paused_from_status: "in_progress" })} />);
        expect(find("campaign-status-bar").dataset.stage).toBe("in_progress");
        expect(container.textContent).toMatch(/Status: Paused/);
    });

    test("a campaign we posted has no review step", () => {
        show(<CampaignStatusBar campaign={campaign("open", { posted_by_weare: true })} />);
        expect(find("campaign-status-step-review")).toBeNull();
    });
});
