// Where a job has got to, as one line of eight and the words for it.
//
// The stages and which one is current are the server's (`process.stages`).
// This only draws them: ink behind, red where it stands, grey ahead. `brief`
// drops the line of words, where the row already says what is next.
import React from "react";

import { APPLICATION } from "@/constants/testIds";
import { cn } from "@/lib/utils";

export default function StageBar({ stages = [], brief = false, className }) {
    const at = stages.findIndex((s) => s.current);
    const current = stages[at];
    return (
        <div className={cn("min-w-0", className)}>
            <ol aria-label="Application process" className="flex gap-1">
                {stages.map((stage) => (
                    <li
                        key={stage.key}
                        data-testid={APPLICATION.processStage(stage.key)}
                        data-state={stage.current ? "current" : stage.done ? "done" : "todo"}
                        aria-current={stage.current ? "step" : undefined}
                        className={cn(
                            "h-1 flex-1 rounded-full",
                            stage.current ? "bg-primary" : stage.done ? "bg-foreground" : "bg-chart-quiet",
                        )}
                    >
                        <span className="sr-only">{stage.label}</span>
                    </li>
                ))}
            </ol>
            {current && !brief && (
                <p aria-hidden="true" className="mt-2 text-meta">
                    {current.label}, step {at + 1} of {stages.length}
                </p>
            )}
        </div>
    );
}
