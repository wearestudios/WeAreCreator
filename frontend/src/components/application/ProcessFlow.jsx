// One application, as one process.
//
// **Eight friendly stages over twelve internal states.** The states are the
// machine — they are what transitions are checked against and what a 409 is
// about — and they are unreadable: "commercial agreed", "draft approved",
// "in payment" are twelve boxes describing our bookkeeping, and nobody reading
// them can tell which of the twelve means "nearly done".
//
// **The same eight everywhere**, on the creator's view, the brand's applicant
// view and the admin's collaboration page, because they are three people
// talking about one thing. Before this each side had its own bar — the creator
// saw six stages, the console saw the raw ladder — so "where is this" had two
// answers depending on who you asked.
//
// The stages come from the server (`process.stages`). Rebuilding the mapping
// here would be a second copy of it, and the whole reason this component
// exists is that two surfaces disagreed about what one state meant. The server
// also picks the *voice* of the next-action line: the party who has to act
// reads an instruction, everybody else reads the wait. So this component never
// asks who is looking, which is the rule the shared application screen holds.
import React, { useState } from "react";
import { AlertTriangle, Check, ChevronDown, CircleSlash } from "lucide-react";

import { APPLICATION } from "@/constants/testIds";
import useWide from "@/lib/useWide";

const OWNER = { admin: "WeAre", brand: "The brand", creator: "The creator" };

const BANNER_TONE = {
    // An exit. Deliberately quiet: a brand picking somebody else is not a
    // verdict on the creator, and a red band implying otherwise is how you
    // lose one.
    ended: {
        icon: CircleSlash,
        className: "border-border bg-card text-muted-foreground",
        iconClass: "text-muted-foreground",
    },
    // Something came back. This one *is* a call to action.
    attention: {
        icon: AlertTriangle,
        className: "bg-state-pending-wash text-state-pending",
        iconClass: "text-state-pending",
    },
};

/** One step of the strip. A red line is where it stands; a tick is behind it. */
const Stage = ({ stage, index, wide }) => (
    <li
        data-testid={APPLICATION.processStage(stage.key)}
        data-state={stage.current ? "current" : stage.done ? "done" : "todo"}
        aria-current={stage.current ? "step" : undefined}
        className={
            "relative flex min-w-0 bg-card " +
            (wide ? "flex-col gap-1 px-4 py-3 " : "items-center gap-3 px-4 py-3 ") +
            (stage.done || stage.current ? "text-foreground" : "text-muted-foreground")
        }
    >
        <span aria-hidden="true" className="w-5 text-meta font-semibold tabular-nums">
            {stage.done ? <Check className="h-4 w-4" /> : index + 1}
        </span>
        <span className="text-meta font-semibold leading-tight">{stage.label}</span>
        {stage.current && (
            <span
                aria-hidden="true"
                className={
                    "absolute bg-primary " +
                    (wide ? "inset-x-0 bottom-0 h-[3px]" : "inset-y-0 left-0 w-[3px]")
                }
            />
        )}
    </li>
);

/**
 * The creator's own reading of the same stages: down the card, not across it.
 *
 * Four at a time — the one behind, the one they are on, the two ahead — since
 * on a phone the other four answer a question nobody asked. All eight are one
 * tap away. The current step carries the next line, in the creator's voice.
 */
const Steps = ({ stages, next, className }) => {
    const [all, setAll] = useState(false);
    const at = Math.max(0, stages.findIndex((s) => s.current));
    const from = all ? 0 : Math.min(Math.max(0, at - 1), Math.max(0, stages.length - 4));
    const shown = all ? stages : stages.slice(from, from + 4);
    return (
        <div data-testid={APPLICATION.process} className={"min-w-0 " + className}>
            <ol aria-label="Application process">
                {shown.map((stage, i) => (
                    <li
                        key={stage.key}
                        data-testid={APPLICATION.processStage(stage.key)}
                        data-state={stage.current ? "current" : stage.done ? "done" : "todo"}
                        aria-current={stage.current ? "step" : undefined}
                        className="relative flex gap-4 pb-4 last:pb-0"
                    >
                        {i < shown.length - 1 && (
                            <span
                                aria-hidden="true"
                                className="absolute bottom-0 left-[1.0625rem] top-9 w-px bg-border"
                            />
                        )}
                        <span
                            aria-hidden="true"
                            className={
                                "grid h-9 w-9 flex-none place-items-center rounded-full text-meta font-semibold " +
                                (stage.current
                                    ? "bg-primary text-primary-foreground"
                                    : stage.done
                                    ? "bg-foreground text-background"
                                    : "border border-border text-muted-foreground")
                            }
                        >
                            {stage.done ? <Check className="h-4 w-4" /> : from + i + 1}
                        </span>
                        <span className="min-w-0 flex-1 pt-1.5">
                            <span
                                className={
                                    "block text-body leading-tight " +
                                    (stage.current ? "font-semibold" : "text-muted-foreground")
                                }
                            >
                                {stage.label}
                            </span>
                            {stage.current && next?.label && (
                                <span
                                    data-testid={APPLICATION.processNext}
                                    className="mt-1 block text-body"
                                >
                                    {next.label}
                                </span>
                            )}
                        </span>
                    </li>
                ))}
            </ol>
            {stages.length > 4 && (
                <button
                    type="button"
                    aria-expanded={all}
                    onClick={() => setAll((v) => !v)}
                    data-testid={APPLICATION.processToggle}
                    className="mt-1 inline-flex min-h-[2.75rem] items-center text-meta font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
                >
                    {all ? "Show fewer" : `See all ${stages.length} steps`}
                </button>
            )}
        </div>
    );
};

const Banner = ({ banner }) => {
    const tone = BANNER_TONE[banner.tone] || BANNER_TONE.attention;
    const BannerIcon = tone.icon;
    return (
        <div
            data-testid={APPLICATION.processBanner}
            className={"mt-4 flex items-start gap-3 rounded-lg border px-5 py-4 " + tone.className}
        >
            <BannerIcon
                aria-hidden="true"
                className={"mt-0.5 h-4 w-4 flex-none " + tone.iconClass}
            />
            <span className="min-w-0 text-meta">
                <span className="font-medium">{banner.title}</span>
                {banner.detail ? (
                    <span className="mt-0.5 block text-meta opacity-80">{banner.detail}</span>
                ) : null}
            </span>
        </div>
    );
};

export default function ProcessFlow({ process, layout = "line", className = "" }) {
    // **Read synchronously**, so a phone never mounts the eight-across form
    // even for a frame — the other way round, a row of eight boxes appears and
    // vanishes on the device least able to lay it out.
    const wide = useWide();
    const [open, setOpen] = useState(false);

    if (!process) return null;

    const {
        stages = [],
        next_action: next,
        banner,
        stage_number: number,
        stage_count: count,
    } = process;
    const owner = OWNER[next?.owner];
    const current = stages.find((s) => s.current);

    if (layout === "steps") {
        return (
            <div className={className}>
                <Steps stages={stages} next={banner ? null : next} className="" />
                {banner && <Banner banner={banner} />}
            </div>
        );
    }

    return (
        <div data-testid={APPLICATION.process} className={"min-w-0 " + className}>
            {/* Above `md` the whole line, so the shape of the process is
                visible at a glance. Below it, the current stage and a count, because eight
                columns on a 390px screen are eight illegible columns. */}
            {wide ? (
                <ol
                    className="grid auto-cols-fr grid-flow-col gap-px overflow-hidden rounded-xl border border-border bg-divider"
                    aria-label="Application process"
                >
                    {stages.map((stage, i) => (
                        <Stage key={stage.key} stage={stage} index={i} wide />
                    ))}
                </ol>
            ) : (
                <div>
                    <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpen((v) => !v)}
                        data-testid={APPLICATION.processToggle}
                        className="flex min-h-[2.75rem] w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors duration-150"
                    >
                        <span className="min-w-0 flex-1">
                            <span className="block text-label text-muted-foreground">
                                {number ? `Step ${number} of ${count}` : "Ended"}
                            </span>
                            <span className="mt-0.5 block truncate text-body-lg font-semibold">
                                {current?.label || "—"}
                            </span>
                        </span>
                        <ChevronDown
                            aria-hidden="true"
                            className={
                                "h-4 w-4 flex-none transition-transform duration-150 " +
                                (open ? "rotate-180" : "")
                            }
                        />
                    </button>
                    {open && (
                        <ol className="mt-2 flex flex-col gap-px overflow-hidden rounded-xl border border-border bg-divider" aria-label="Application process">
                            {stages.map((stage, i) => (
                                <Stage key={stage.key} stage={stage} index={i} />
                            ))}
                        </ol>
                    )}
                </div>
            )}

            {/* A banner takes the place of the next action, not of the line:
                the work still has a position on it, and an exit that erased
                the stepper would lose the record of how far it got. */}
            {banner ? (
                <Banner banner={banner} />
            ) : next ? (
                <p data-testid={APPLICATION.processNext} className="mt-4 text-body-lg">
                    {owner && (
                        <span data-testid={APPLICATION.processOwner} className="font-semibold">
                            {owner} next:{" "}
                        </span>
                    )}
                    {next.label}
                </p>
            ) : null}
        </div>
    );
}
