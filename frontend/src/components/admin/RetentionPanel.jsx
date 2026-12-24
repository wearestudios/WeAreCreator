// What we keep, for how long, and what is still with a lawyer.
//
// **Served rather than only documented.** The privacy page and the code have
// to agree about this, and the only way to be sure of that is for one of them
// to come from the other — so this screen and `Legal.jsx` both quote
// `RETENTION_DAYS` rather than each stating a number somebody typed.
//
// The honest half is on screen too. Some of these periods are a considered
// reading of the statutory minimums and some are genuinely unsettled, and an
// operator answering "how long do you keep my PAN" needs to know which kind of
// answer they are giving.
import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { RETENTION as IDS } from "@/constants/testIds";
import { PageHead } from "./shared";
import { CALM, FOCUS } from "./console/tokens";

/**
 * The keys the server sends, in words. The server sends machine names and a
 * number of days; turning `brand_documents_after_decision` into a sentence is
 * presentation, and putting the sentence in the API would make the policy
 * harder to compare with the code that enforces it.
 */
const LABELS = {
    brand_documents_after_decision: { label: "Brand papers", after: "after checking" },
    drafts_after_close: { label: "Unposted drafts", after: "after the campaign" },
    personal_data_after_erasure: { label: "Personal details of a deleted account" },
    payment_records: { label: "Payment records" },
    audit_records: { label: "Activity log" },
    contact_enquiries: { label: "Website enquiries" },
    // Nobody can be identified from these, so the period is housekeeping:
    // long enough to compare one wave against the next.
    survey_responses: { label: "Survey answers" },
};

/**
 * The two lists an erasure works from, in words. The server's own names are
 * field names; anything it adds that is not here prints as it was sent, so a
 * new field shows up rather than going missing.
 */
const ERASURE_WORDS = {
    full_address: "address",
    location_lat: "map pin",
    location_lng: "map pin",
    profile_image_url: "photo",
    "Instagram token": "Instagram connection",
    "collaboration records and their states": "the work they did",
    "audit lines, with the actor id kept and the name gone": "activity log lines",
    "campaign and performance figures": "campaign results",
};
const sentence = (list = []) => {
    const words = [...new Set(list.map((w) => ERASURE_WORDS[w] || w))].join(", ");
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Days, said the way somebody thinks about them. */
const inWords = (days) => {
    if (days === 0) return "Not kept";
    if (days % 365 === 0) {
        const years = days / 365;
        return `${years} ${years === 1 ? "year" : "years"}`;
    }
    if (days > 90 && days % 30 === 0) {
        const months = days / 30;
        return months % 12 === 0 ? `${months / 12} years` : `${months} months`;
    }
    return `${days} days`;
};

export default function RetentionPanel() {
    const [data, setData] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data: payload } = await api.get("/admin/retention");
            setData(payload);
        } catch (err) {
            notifyError(err, { fallback: "The retention policy couldn't load." });
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const purge = async () => {
        setBusy(true);
        try {
            const { data: report } = await api.post("/admin/jobs/retention");
            notifySuccess(
                report?.purged
                    ? `${report.purged} document${report.purged === 1 ? "" : "s"} removed`
                    : "Nothing was past its date",
            );
        } catch (err) {
            notifyError(err, { fallback: "The purge couldn't run." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid={IDS.page}>
            <PageHead title="How long we keep data">
                <button
                    type="button"
                    onClick={purge}
                    disabled={busy}
                    data-testid={IDS.purge}
                    className={`inline-flex h-11 items-center justify-center gap-2 rounded-pill border border-border bg-card px-5 text-meta font-semibold hover:bg-muted disabled:opacity-60 ${CALM} ${FOCUS}`}
                >
                    {busy && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                    Clear out what is past its date
                </button>
            </PageHead>

            {!data ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[3fr_2fr]" aria-hidden="true">
                    <Skeleton className="h-[26rem] rounded-xl" />
                    <Skeleton className="h-64 rounded-xl" />
                </div>
            ) : (
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
                    <ul className="app-card min-w-0 divide-y divide-divider">
                        {Object.entries(data.periods || {}).map(([key, days]) => {
                            const meta = LABELS[key] || { label: key };
                            return (
                                <li
                                    key={key}
                                    data-testid={IDS.row(key)}
                                    className="flex items-baseline justify-between gap-4 py-3.5 text-body first:pt-0 last:pb-0"
                                >
                                    <span className="min-w-0 font-medium">{meta.label}</span>
                                    <span className="flex-none text-right">
                                        {inWords(days)}
                                        {days > 0 && meta.after ? ` ${meta.after}` : ""}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>

                    <div className="min-w-0 space-y-4">
                        {/* Both halves, because "deleted" does not mean
                            everything vanishes, and finding that out later is
                            the surprise the right exists to prevent. */}
                        <div className="app-card">
                            <h2 className="app-name">When somebody deletes their account</h2>
                            <h3 className="mt-4 text-meta font-semibold">Removed</h3>
                            <p className="mt-1 text-meta text-muted-foreground">
                                {sentence(data.purged_on_erasure)}
                            </p>
                            <h3 className="mt-4 text-meta font-semibold">
                                Kept, with no name on it
                            </h3>
                            <p className="mt-1 text-meta text-muted-foreground">
                                {sentence(data.kept_anonymised)}
                            </p>
                        </div>

                        {/* **Flagged, never invented.** Where the two duties
                            conflict the code keeps the log line and erases
                            the name. */}
                        {data.needs_legal_review && (
                            <div
                                data-testid={IDS.legal}
                                className="rounded-xl bg-state-pending-wash p-5 text-meta text-state-pending"
                            >
                                <p className="font-semibold">
                                    A lawyer has not checked these periods
                                </p>
                                <p className="mt-1">
                                    Two questions are open: how long we may hold a rejected brand's
                                    papers, and whether a log line that names somebody must be kept
                                    or erased.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
