// The controls a long form is made of: a choice drawn as a card, a choice drawn
// as pills, a number with its two buttons, a yes or no, and the part of a form
// most people never open.
//
// The picked one is black, everywhere. Red stays for the one button to press.
import React from "react";
import { ChevronDown } from "lucide-react";

import { CARD } from "@/components/admin/console/FieldCard";
import Stepper from "@/components/admin/console/Stepper";
import { FOCUS } from "@/components/app/AppPage";
import { cn } from "@/lib/utils";

/** One of a few, each a card with a line under its name. */
export const ChoiceCard = ({ on, onPick, label, line, testid, disabled }) => (
    <button
        type="button"
        role="radio"
        aria-checked={on}
        disabled={disabled}
        onClick={onPick}
        data-testid={testid}
        className={cn(
            "min-w-0 rounded-xl border px-5 py-4 text-left transition-colors duration-150 disabled:cursor-not-allowed",
            FOCUS,
            on
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card hover:bg-muted disabled:opacity-50",
        )}
    >
        <span className="block text-body-lg font-semibold">{label}</span>
        {line && <span className="mt-0.5 block text-meta">{line}</span>}
    </button>
);

/** One of a few short words. The line under them explains the picked one. */
export function PillChoice({ label, options, value, onChange, testid, optionTestid, className }) {
    const picked = options.find((o) => o.value === value);
    return (
        <div className={cn(CARD, className)}>
            <p className="text-meta text-muted-foreground">{label}</p>
            <div
                role="radiogroup"
                aria-label={typeof label === "string" ? label : undefined}
                data-testid={testid}
                className="mt-2 flex flex-wrap gap-2"
            >
                {options.map((o) => {
                    const on = o.value === value;
                    return (
                        <button
                            key={String(o.value)}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => onChange(o.value)}
                            data-testid={optionTestid?.(o.value)}
                            className={cn(
                                "min-h-[2.75rem] rounded-pill px-5 text-body font-medium transition-colors duration-150",
                                FOCUS,
                                on
                                    ? "bg-foreground text-background"
                                    : "bg-muted text-foreground hover:bg-border",
                            )}
                        >
                            {o.label}
                        </button>
                    );
                })}
            </div>
            {(picked?.line || picked?.blurb || picked?.hint) && (
                <p className="mt-2.5 text-meta text-muted-foreground">
                    {picked.line || picked.blurb || picked.hint}
                </p>
            )}
        </div>
    );
}

/** A number with a minus and a plus, its name on the left. */
export const StepCard = ({ label, name, ...stepper }) => (
    <div className={cn(CARD, "flex items-center justify-between gap-3 py-2.5")}>
        <span className="min-w-0 text-body-lg font-semibold">{label}</span>
        <Stepper label={name || label} {...stepper} />
    </div>
);

/** A yes or no, with what yes means. */
export const ToggleCard = ({ id, label, line, checked, onChange, testid }) => (
    <label
        htmlFor={id}
        className="flex min-h-[2.75rem] cursor-pointer items-start justify-between gap-5 rounded-lg bg-muted p-5"
    >
        <span className="min-w-0">
            <span className="block text-body font-semibold">{label}</span>
            <span className="mt-1 block text-meta text-muted-foreground">{line}</span>
        </span>
        <input
            id={id}
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            data-testid={testid}
            className="mt-0.5 h-6 w-6 flex-none accent-foreground"
        />
    </label>
);

/**
 * The part of a form that already has a sensible answer. Closed, it says what
 * that answer is, so nobody has to open it to know what they are agreeing to.
 */
export const More = ({ title, now, testid, open, children }) => (
    <details
        data-testid={testid}
        open={open}
        className="group rounded-xl border border-border bg-card"
    >
        <summary
            className={cn(
                "flex min-h-[4.25rem] cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-5 py-3.5 transition-colors duration-150 hover:bg-muted [&::-webkit-details-marker]:hidden",
                FOCUS,
            )}
        >
            <span className="min-w-0">
                <span className="block text-body-lg font-semibold">{title}</span>
                {now && <span className="block text-meta text-muted-foreground">{now}</span>}
            </span>
            <ChevronDown
                aria-hidden="true"
                className="h-5 w-5 flex-none transition-transform duration-150 group-open:rotate-180"
            />
        </summary>
        <div className="space-y-5 px-5 pb-5 pt-2">{children}</div>
    </details>
);
