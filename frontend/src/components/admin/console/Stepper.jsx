// A number somebody sets: minus, the figure, plus.
//
// The figure is also a box, because walking 48 hours up to 336 one tap at a
// time is not an improvement on typing it.
import React from "react";
import { Minus, Plus } from "lucide-react";

const ROUND =
    "flex h-11 w-11 flex-none items-center justify-center rounded-control bg-muted text-foreground transition-colors duration-150 hover:bg-border disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export default function Stepper({ label, value, onChange, min, max, step = 1, disabled, testid }) {
    const n = Number(value);
    const move = (by) => {
        // Land on the step's own marks, so 50 goes to 60 and not to 62.
        const next = by > 0 ? (Math.floor(n / step) + 1) * step : (Math.ceil(n / step) - 1) * step;
        onChange(String(Math.min(max, Math.max(min, next))));
    };
    return (
        <div className="flex flex-none items-center gap-1">
            <button
                type="button"
                aria-label={`Lower: ${label}`}
                disabled={disabled || !(n > min)}
                onClick={() => move(-1)}
                className={ROUND}
            >
                <Minus className="h-4 w-4" />
            </button>
            <input
                type="number"
                inputMode="numeric"
                aria-label={label}
                min={min}
                max={max}
                disabled={disabled}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                data-testid={testid}
                className="app-figure stepper-input h-11 w-16 rounded-md bg-transparent text-center text-[1.375rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button
                type="button"
                aria-label={`Raise: ${label}`}
                disabled={disabled || !(n < max)}
                onClick={() => move(1)}
                className={ROUND}
            >
                <Plus className="h-4 w-4" />
            </button>
        </div>
    );
}
