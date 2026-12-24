// WeAre: *"when manager from my team login he see things based on where he is
// campaign manager"*. The bands already answered that — the summary is scoped
// to the briefs assigned to them — but every row of "waiting on you" linked to
// the page it was drawn on, so the one control they had on the
// thing they had just been told about did nothing. That is the health panel's
// dead-link fault in another file, and it is invisible to a source sweep that
// only asks whether a row has a `to`.
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import { AwaitingBand, AWAITING_ROWS } from "@/components/manager/DayBands";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const draw = (node) =>
    act(() => root.render(<MemoryRouter initialEntries={["/manager"]}>{node}</MemoryRouter>));
const testid = (id) => container.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

describe("a row waiting on this manager goes to the briefs it counts", () => {
    const all = Object.fromEntries(AWAITING_ROWS.map((r) => [r.key, 2]));

    it("carries its own key, never the page it is drawn on", () => {
        draw(<AwaitingBand awaiting={all} />);
        for (const row of AWAITING_ROWS) {
            const href = testid(`manager-home-awaiting-row-${row.key}`).getAttribute("href");
            expect(href).toBe(`/manager/campaigns?waiting=${row.key}`);
        }
    });

    it("opens the campaign itself when only one is waiting", () => {
        draw(<AwaitingBand awaiting={all} campaigns={{ slots_to_answer: ["c1"] }} />);
        expect(
            testid("manager-home-awaiting-row-slots_to_answer").getAttribute("href"),
        ).toBe("/manager/campaigns/c1");
    });

    it("draws only the rows with something in them", () => {
        // A list headed "waiting on you" whose rows are all nought is a list
        // that stops being read.
        draw(<AwaitingBand awaiting={{ ...all, drafts_to_review: 0 }} />);
        expect(testid("manager-home-awaiting-row-drafts_to_review")).toBeNull();
        expect(testid("manager-home-awaiting-row-slots_to_answer")).not.toBeNull();
    });

    // The tile above it says "Nothing waiting"; an empty list would say it twice.
    it("draws no list when nothing waits", () => {
        draw(<AwaitingBand awaiting={{}} />);
        expect(container.textContent).toBe("");
    });
});
