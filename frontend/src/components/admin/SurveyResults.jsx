// The anonymous creator survey, read back.
//
// `GET /admin/survey/creator` had existed since the survey did and nothing
// called it: the CSV export was the only way to see a single answer, so
// "what are creators telling us" meant opening a spreadsheet. This is the
// screen — a count per closed question in the wording it was asked, and the
// open answers underneath.
//
// **Admin-only, like the export.** A respondent is not a creator we know and
// is attached to no brand, so a scoped console has nothing to be scoped to.
//
// **The rows stay intact on the server and in the export.** This screen draws
// the aggregates and the open text because that is what a person reads on a
// screen; cross-tabulating within one response — the reason the rows are kept
// whole — is what the CSV is for, and the download is one tap from here.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, Loader2 } from "lucide-react";

import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/download";
import { notifyError } from "@/lib/feedback";
import { dayKey } from "@/lib/time";
import { Skeleton } from "@/components/ui/skeleton";
import { ListEmptyState } from "@/components/data/DenseView";
import { ADMIN_SURVEY as IDS } from "@/constants/testIds";
import { PageHead } from "./shared";
import { CALM, FOCUS } from "./console/tokens";

// How many open answers to show per question before folding. They are the
// slowest thing on the page to read and the export carries every one.
const OPEN_VISIBLE = 12;

const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);

function ClosedQuestion({ field, block, question }) {
    const entries = Object.entries(block.counts || {});
    const top = Math.max(...entries.map(([, n]) => n), 1);
    const label = (value) => question?.options?.[value] ?? value;
    return (
        <div data-testid={IDS.question(field)} className="app-card min-w-0">
            <h2 className="text-body font-semibold">{question?.text || field}</h2>
            <p className="mt-0.5 text-meta text-muted-foreground">
                {block.answered} answered
                {block.multi_select ? " · multiple answers allowed, so the total exceeds" : ""}
            </p>
            {entries.length === 0 ? (
                <p className="mt-3 text-meta text-muted-foreground">No answers yet.</p>
            ) : (
                <ul className="mt-3 space-y-2">
                    {entries.map(([value, n]) => (
                        <li
                            key={value}
                            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3"
                        >
                            <span className="min-w-0 truncate text-meta">{label(value)}</span>
                            <span className="text-meta tabular-nums text-muted-foreground">
                                {n} · {pct(n, block.answered)}%
                            </span>
                            <span className="col-span-2 h-2.5">
                                <span
                                    className={`block h-full rounded-full ${n === top ? "bg-foreground" : "bg-chart-quiet"}`}
                                    style={{ width: `${pct(n, block.answered)}%` }}
                                />
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function OpenQuestion({ field, question, answers }) {
    const [all, setAll] = useState(false);
    const shown = all ? answers : answers.slice(0, OPEN_VISIBLE);
    return (
        <div data-testid={IDS.open(field)} className="app-card min-w-0">
            <h2 className="text-body font-semibold">{question?.text || field}</h2>
            <p className="mt-0.5 text-meta text-muted-foreground">{answers.length} answered</p>
            {answers.length > 0 && (
                <ul className="mt-3 divide-y divide-divider">
                    {shown.map((a) => (
                        <li
                            key={a.id}
                            className="whitespace-pre-line py-2.5 text-body leading-relaxed"
                        >
                            {a.text}
                            <span className="ml-2 text-meta text-muted-foreground">{a.on}</span>
                        </li>
                    ))}
                </ul>
            )}
            {answers.length > OPEN_VISIBLE && (
                <button
                    type="button"
                    onClick={() => setAll((v) => !v)}
                    className="mt-2 text-meta text-muted-foreground underline underline-offset-4 hover:text-primary-ink"
                >
                    {all ? "Show fewer" : `Show all ${answers.length}`}
                </button>
            )}
        </div>
    );
}

export default function SurveyResults() {
    const [data, setData] = useState(null);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data: payload } = await api.get("/admin/survey/creator");
            setData(payload);
            setError(false);
        } catch (err) {
            notifyError(err, { fallback: "The survey results couldn't load." });
            setError(true);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const byField = useMemo(
        () => Object.fromEntries((data?.questions || []).map((q) => [q.field, q])),
        [data],
    );
    const openAnswers = useMemo(() => {
        const out = {};
        for (const field of data?.open_text_fields || []) {
            out[field] = (data.responses || [])
                .filter((r) => (r[field] || "").trim())
                .map((r) => ({ id: r.id, text: r[field].trim(), on: r.submitted_on }));
        }
        return out;
    }, [data]);

    const download = async () => {
        setBusy(true);
        try {
            await downloadCsv("/admin/exports/survey", `survey-${dayKey(new Date())}.csv`);
        } catch (e) {
            notifyError(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid={IDS.page}>
            <PageHead title="Creator survey">
                <button
                    type="button"
                    onClick={download}
                    disabled={busy}
                    data-testid={IDS.export}
                    className={`inline-flex h-12 items-center gap-2 rounded-control bg-foreground px-6 text-meta font-semibold text-background disabled:opacity-60 ${CALM} ${FOCUS}`}
                >
                    {busy && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                    Download answers
                </button>
            </PageHead>
            <p className="-mt-2 mb-5 text-body text-muted-foreground" data-testid={IDS.total}>
                {data?.total
                    ? `${data.total} ${data.total === 1 ? "person" : "people"} answered. No names are stored.`
                    : "Anonymous answers. No names are stored."}
            </p>

            {error && !data && (
                <ListEmptyState
                    Icon={ClipboardList}
                    testid={IDS.error}
                    emptyTitle="The survey results couldn't load"
                    emptyBody="Reload to try again."
                />
            )}

            {!data && !error && (
                <div
                    aria-hidden="true"
                    className="grid grid-cols-1 items-start gap-4 md:grid-cols-2"
                >
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-56 rounded-xl" />
                    ))}
                </div>
            )}

            {data && data.total === 0 && (
                <ListEmptyState
                    Icon={ClipboardList}
                    testid={IDS.empty}
                    emptyTitle="No responses yet"
                    emptyBody="Answers appear here as they arrive. No information about the sender is stored."
                />
            )}

            {data && data.total > 0 && (
                <>
                    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
                        {Object.entries(data.aggregates || {}).map(([field, block]) => (
                            <ClosedQuestion
                                key={field}
                                field={field}
                                block={block}
                                question={byField[field]}
                            />
                        ))}
                    </div>

                    <div className="mt-10 space-y-4">
                        <h2 className="app-name text-[1.375rem]">Written answers</h2>
                        {/* Said where the text is read: these are the one part
                            of a response that may carry a name somebody typed. */}
                        <p data-testid={IDS.warning} className="text-meta text-muted-foreground">
                            {data.open_text_warning}
                        </p>
                        {(data.open_text_fields || []).map((field) => (
                            <OpenQuestion
                                key={field}
                                field={field}
                                question={byField[field]}
                                answers={openAnswers[field] || []}
                            />
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
