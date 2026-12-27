// Pitches made before we had finished checking them.
//
// Verification used to gate pitching, so a creator browsed, found something
// they were right for, and hit a wall. They came back two days later to a
// brief that had filled. The wait was ours and the cost was theirs.
//
// Now the pitch is taken and held. The whole value of that is in what this
// panel says: **it is in, you do not have to come back, and here is the one
// thing still outstanding.** A held pitch the creator has to remember to
// re-send is the wall again with an extra step.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Loader2, X } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { HELD as IDS, HELD_RESOLVED as RESOLVED_IDS } from "@/constants/testIds";
import { formatDate } from "@/lib/time";
import { SectionHead } from "./shared";

// Why a held pitch came off the table, by the state it was resolved to.
const RESOLVED_LABEL = {
    withdrawn: "Not submitted",
    declined: "Withdrawn",
    lapsed: "Expired",
};

/**
 * Held pitches that did not become applications, with the reason on each.
 *
 * The reason was always written — the brief filled while we checked them, it
 * closed, or the profile was not approved — and the home page read only the
 * rows still held, so a pitch that came off the table just vanished.
 */
function ResolvedHeld({ rows }) {
    if (!rows?.length) return null;
    return (
        <div data-testid={RESOLVED_IDS.panel} className="mt-6">
            <p className="text-label text-muted-foreground">Applications not submitted</p>
            <ul className="mt-3 divide-y divide-divider overflow-hidden rounded-xl bg-card shadow-card">
                {rows.map((row) => (
                    <li
                        key={row.id}
                        data-testid={RESOLVED_IDS.row(row.id)}
                        className="px-5 py-4 sm:px-6"
                    >
                        <span className="flex flex-wrap items-baseline justify-between gap-2">
                            <Link
                                to={`/campaigns/${row.campaign_id}`}
                                className="min-w-0 truncate text-meta transition-colors duration-150 hover:underline"
                            >
                                {row.campaign_title || "A campaign"}
                            </Link>
                            <span className="text-label text-muted-foreground">
                                {RESOLVED_LABEL[row.state] || "Closed"}
                                {row.resolved_at ? ` · ${formatDate(row.resolved_at)}` : ""}
                            </span>
                        </span>
                        <span className="mt-1 block text-body leading-relaxed text-muted-foreground">
                            {row.reason}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default function HeldApplications({ held, resolved, outstanding, onChanged }) {
    const [busy, setBusy] = useState(null);

    // Renders nothing when there is nothing waiting — which is almost always,
    // because a verified creator's pitches go straight in.
    if (!held?.length) {
        return resolved?.length ? <ResolvedHeld rows={resolved} /> : null;
    }

    const cancel = async (row) => {
        setBusy(row.id);
        try {
            await api.delete(`/creator/held-applications/${row.id}`);
            notifySuccess("Application withdrawn");
            onChanged?.();
        } catch (err) {
            notifyError(err, { fallback: "The application couldn't be withdrawn." });
        } finally {
            setBusy(null);
        }
    };

    return (
        <section data-testid={IDS.panel}>
            <SectionHead
                title={`${held.length} ${held.length === 1 ? "application" : "applications"} on hold`}
            />

            {/* **The reassurance first, and it is the point.** Somebody looking
                at this is asking one question — do I need to do this again —
                and the answer is at the top rather than inferable from the
                rows. */}
            <p
                data-testid={IDS.outstanding}
                className="mt-4 rounded-lg bg-muted p-4 text-body leading-relaxed text-foreground"
            >
                {outstanding?.message}
                {outstanding?.waiting_on === "you" && outstanding?.missing?.length > 0 && (
                    <>
                        {" "}
                        Still needed:{" "}
                        <span className="text-foreground">
                            {outstanding.missing.map((m) => m.label).join(", ")}
                        </span>
                        .{" "}
                        <Link
                            to="/onboarding/creator"
                            className="underline underline-offset-4 hover:no-underline"
                        >
                            Complete your profile
                        </Link>
                    </>
                )}
            </p>

            <ul className="mt-4 space-y-3">
                {held.map((row) => (
                    <li
                        key={row.id}
                        data-testid={IDS.row(row.id)}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-card px-5 py-4 shadow-card"
                    >
                        <span className="min-w-0 flex-1">
                            <Link
                                to={`/campaigns/${row.campaign_id}`}
                                className="block truncate text-body-lg font-semibold hover:underline"
                            >
                                {row.campaign_title || "A campaign"}
                            </Link>
                            <span className="mt-0.5 block text-meta text-muted-foreground">
                                {row.brand_name}
                                {row.created_at ? `, applied ${formatDate(row.created_at)}` : ""}
                            </span>
                        </span>

                        <span className="inline-flex flex-none items-center gap-1.5 text-label text-muted-foreground">
                            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                            On hold
                        </span>

                        {/* Theirs to take back, for the same reason an
                            application is withdrawable up to acceptance:
                            nobody has committed to them, so changing their
                            mind costs nobody anything. */}
                        <button
                            type="button"
                            onClick={() => cancel(row)}
                            disabled={busy === row.id}
                            data-testid={IDS.cancel(row.id)}
                            className="inline-flex min-h-[2.75rem] flex-none items-center gap-1.5 text-label text-muted-foreground transition-colors duration-150 hover:text-foreground disabled:opacity-50 sm:min-h-0"
                        >
                            {busy === row.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <X className="h-3.5 w-3.5" />
                            )}
                            Withdraw
                        </button>
                    </li>
                ))}
            </ul>
            <ResolvedHeld rows={resolved} />
        </section>
    );
}
