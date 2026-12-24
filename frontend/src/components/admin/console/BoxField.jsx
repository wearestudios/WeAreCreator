// A form field drawn as one box: the small label and the value share it.
import React from "react";

export const BOX =
    "block min-w-0 rounded-lg border border-border bg-card px-5 py-3 transition-colors duration-150 focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground";

// The box is the outline, so what sits inside it draws none of its own.
export const BARE =
    "mt-0.5 block w-full min-w-0 bg-transparent p-0 text-body-lg font-medium text-foreground outline-none focus-visible:!outline-none placeholder:font-normal placeholder:text-muted-foreground";

export default function BoxField({ label, hint, className = "", children, ...input }) {
    return (
        <label className={`${BOX} ${className}`}>
            <span className="block text-meta text-muted-foreground">
                {label}
                {hint && <span>, {hint}</span>}
            </span>
            {children || <input {...input} className={BARE} />}
        </label>
    );
}

/** One of a few choices, each a card. The picked one is black. */
export function ChoiceCard({ name, sub, on, onPick, testid }) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={on}
            onClick={onPick}
            data-testid={testid}
            className={`rounded-lg border px-5 py-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                on
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card hover:bg-muted"
            }`}
        >
            <span className="block text-body-lg font-semibold">{name}</span>
            {sub && <span className="block text-meta">{sub}</span>}
        </button>
    );
}
