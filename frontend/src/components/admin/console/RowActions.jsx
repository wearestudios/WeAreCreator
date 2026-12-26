// The two sizes of an action in a list view.
//
// `RowButton` sits in a table cell: small, quiet, and identical in every row,
// because forty loud buttons down a column compete with the data they are
// attached to. `PeekButton` is the same action in the slide-over, where there
// is room for an icon and a full label.
//
// Both are here rather than per screen so the approve on the review queue and
// the verify on the brand list look like the same kind of act — and so ember
// stays where the tokens say it belongs: on the primary action and nowhere
// else. A destructive action is outlined in rose and never filled, because a
// filled red button beside a filled ember one is two primaries.
import React from "react";

import { CALM, FOCUS, TEXT } from "@/components/admin/console/tokens";

const TONES = {
    bad: "border-input bg-card text-foreground hover:bg-muted",
    primary: "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
    plain: "border-transparent bg-muted text-foreground hover:bg-chart-quiet",
};

export function RowButton({ children, onClick, disabled, testid, tone = "plain", title }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            title={title}
            data-testid={testid}
            className={`h-9 whitespace-nowrap rounded-control border px-3.5 font-medium ${TEXT.meta} ${CALM} disabled:opacity-40 ${FOCUS} ${
                TONES[tone] || TONES.plain
            }`}
        >
            {children}
        </button>
    );
}

export function PeekButton({ children, onClick, disabled, testid, tone = "plain" }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            data-testid={testid}
            className={`inline-flex items-center h-11 gap-1.5 whitespace-nowrap rounded-control border px-[1.125rem] font-medium ${TEXT.body} ${CALM} disabled:opacity-40 ${FOCUS} ${
                TONES[tone] || TONES.plain
            }`}
        >
            {children}
        </button>
    );
}

export default RowButton;
