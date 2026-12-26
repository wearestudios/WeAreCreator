// How many of today's creators are here: one piece of the line for each, and
// the same thing in words. Past a dozen the pieces are too thin to count, so
// it becomes one line filling up.
import React from "react";

import { cn } from "@/lib/utils";

export default function Arrivals({ here, total, onPhoto = false, className }) {
    if (!(total > 0)) return null;
    const done = Math.min(here, total);
    const on = onPhoto ? "bg-brand-white" : "bg-foreground";
    const off = onPhoto ? "bg-brand-white/40" : "bg-chart-quiet";
    return (
        <span aria-hidden="true" className={cn("flex h-1.5 gap-1", className)}>
            {total <= 12 ? (
                Array.from({ length: total }, (_, i) => (
                    <span key={i} className={cn("flex-1 rounded-full", i < done ? on : off)} />
                ))
            ) : (
                <span className={cn("flex-1 overflow-hidden rounded-full", off)}>
                    <span
                        className={cn("block h-full", on)}
                        style={{ width: `${(done / total) * 100}%` }}
                    />
                </span>
            )}
        </span>
    );
}
