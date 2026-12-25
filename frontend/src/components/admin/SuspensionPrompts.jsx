// Accounts worth a person's attention.
//
// **A prompt, never an action.** Three no-shows is a strong signal and it is
// not a verdict: it might be somebody who stopped turning up, or one venue
// that marked a whole week absent by mistake, or a creator whose phone broke
// on the day of three shoots in a fortnight. Suspending automatically on a
// count would take a decision about somebody's livelihood away from the person
// who can ring them up and ask.
//
// So this sits above the queue, names the account and the numbers, and links
// to the page where the decision — and the reason it requires — actually gets
// made. It renders nothing when nobody is over the line, because a permanent
// empty box headed "possible suspensions" is a heading that stops being read.
import React from "react";
import { Link } from "react-router-dom";

import { SUSPENSION as IDS } from "@/constants/testIds";
import { TimeAgo } from "./console/format";
import { CALM, TEXT } from "./console/tokens";

/**
 * @param {object} [props.data]  `{threshold, prompts}` from
 *   `GET /admin/suspension-prompts`. **Fetched by the queue, not here.** On its
 *   own fetch this band landed a beat after the rows below it and pushed the
 *   whole page down; a band that renders nothing most of the time cannot
 *   reserve height, so arriving in the same commit is the fix.
 */
export default function SuspensionPrompts({ data }) {
    const prompts = data?.prompts || [];
    if (prompts.length === 0) return null;

    return (
        <section data-testid={IDS.panel} className="app-card mb-5">
            <h2 className="app-name">Repeated no-shows</h2>
            <p className="mt-0.5 text-body text-muted-foreground">
                {prompts.length} {prompts.length === 1 ? "creator has" : "creators have"} missed{" "}
                {data?.threshold ?? 3} or more shoots. Their accounts are not affected until you decide.
            </p>

            <ul className="mt-3">
                {prompts.map((p) => (
                    <li
                        key={p.user_id}
                        data-testid={IDS.row(p.user_id)}
                        className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border py-3"
                    >
                        <Link
                            to={p.href}
                            data-testid={IDS.suspend(p.user_id)}
                            className={`min-w-0 flex-1 basis-40 truncate rounded-sm text-body-lg font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${CALM}`}
                        >
                            {p.name}
                            {p.reference ? (
                                <span className={`ml-2 ${TEXT.meta} text-muted-foreground`}>
                                    {p.reference}
                                </span>
                            ) : null}
                        </Link>

                        {/* **The denominator, always.** Three no-shows out of
                            four is a different account from three out of
                            forty, and a row that omits the second number is
                            asking somebody to decide blind. */}
                        <span className="text-body font-medium tabular-nums">
                            {p.no_shows} missed
                            {typeof p.completed === "number" ? `, ${p.completed} completed` : ""}
                        </span>

                        {p.last_no_show_at && (
                            <span className={`${TEXT.meta} text-muted-foreground`}>
                                last <TimeAgo iso={p.last_no_show_at} />
                            </span>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
