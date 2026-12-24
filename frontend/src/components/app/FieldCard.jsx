// A box to fill in, drawn as a card: a small label over its value, and the
// whole card is what you press.
import React from "react";

export const FIELD =
    "w-full min-w-0 border-0 bg-transparent p-0 text-body-lg font-medium text-foreground outline-none focus-visible:!outline-none sm:text-[1.125rem] placeholder:font-normal placeholder:text-muted-foreground";
/** The card's own look, without its padding. */
export const BOX =
    "min-w-0 rounded-xl border border-border bg-card transition-colors duration-150 focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground";
export const CARD = `block px-4 py-3.5 sm:px-5 ${BOX}`;

/** A small label over its value, on a card that is one big target. */
export const FieldCard = ({ label, hint, className = "", children }) => (
    <label className={`${CARD} ${className}`}>
        <span className="block text-meta text-muted-foreground">{label}</span>
        <span className="mt-0.5 block">{children}</span>
        {hint ? <span className="mt-1 block text-meta text-muted-foreground">{hint}</span> : null}
    </label>
);
