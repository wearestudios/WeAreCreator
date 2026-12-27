// "Describe your campaign in two lines" — the top of Post a brief.
//
// The draft fills the form below and **posts nothing**: the brand reads it,
// changes what is wrong, and posts through the ordinary button. Whether it is
// shown at all is the server's answer (`brief_writer.available` on the brand
// profile), so with AI off there is no textarea and no button, not a broken
// one. Twenty seconds, then the brand fills the brief in themselves.
import React, { useState } from "react";
import { Sparkles } from "lucide-react";

import { api, apiErrorCode, formatApiError } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

const FAILED = "A draft couldn't be written. Please fill in the form below.";
// A little over the server's own twenty, so its answer arrives first.
const CLIENT_TIMEOUT_MS = 22000;

export default function BriefWriter({ status, hasDraft, onDraft }) {
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notices, setNotices] = useState([]);
    const [remaining, setRemaining] = useState(status?.remaining);

    if (!status?.available) return null;
    const left = remaining ?? status.remaining;
    const spent = left === 0;

    const draft = async () => {
        setBusy(true);
        setError("");
        try {
            const { data } = await api.post(
                "/brand/campaigns/brief-writer",
                { text: text.trim() },
                { timeout: CLIENT_TIMEOUT_MS },
            );
            setRemaining(data.remaining);
            setNotices(data.notices || []);
            onDraft(data.fields || {});
        } catch (e) {
            const code = apiErrorCode(e);
            if (code === "draft_limit") {
                setRemaining(0);
                setError(formatApiError(e));
            } else {
                setError(FAILED);
            }
        } finally {
            setBusy(false);
        }
    };

    return (
        <section
            data-testid="brief-writer"
            className="rounded-xl border border-border bg-card p-4"
        >
            <div className="flex flex-wrap items-center gap-3.5">
                <span
                    aria-hidden="true"
                    className="grid h-12 w-12 flex-none place-items-center rounded-md bg-foreground text-background"
                >
                    <Sparkles className="h-5 w-5" />
                </span>
                <div className="min-w-[12rem] flex-1">
                    <label htmlFor="brief-writer-input" className="block text-meta text-muted-foreground">
                        Describe the campaign in a line or two and we fill in the form
                    </label>
                    <textarea
                        id="brief-writer-input"
                        data-testid="brief-writer-input"
                        rows={text.length > 70 ? 3 : 1}
                        maxLength={1200}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        disabled={busy}
                        placeholder="What you want made, for whom and when"
                        className="mt-0.5 block w-full resize-none border-0 bg-transparent p-0 text-[1.125rem] outline-none focus-visible:!outline-none placeholder:text-muted-foreground"
                    />
                </div>
                <button
                    type="button"
                    onClick={draft}
                    disabled={busy || spent || text.trim().length < 8}
                    data-testid="brief-writer-submit"
                    className="h-11 w-full flex-none rounded-control bg-muted px-5 text-body font-semibold transition-colors duration-150 hover:bg-border disabled:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-auto"
                >
                    {busy ? "Drafting…" : hasDraft ? "Regenerate" : "Fill the form"}
                </button>
            </div>
            <p className="mt-3 text-meta text-muted-foreground">
                Write in English, Kannada or Hinglish. You review everything before it is sent.{" "}
                <span data-testid="brief-writer-remaining">
                    {spent ? "No drafts left today" : `${left} of ${status.limit} drafts left today`}
                </span>
            </p>
            {busy ? (
                <div data-testid="brief-writer-skeleton" aria-hidden className="mt-5 space-y-3">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                </div>
            ) : null}
            {busy ? (
                <p role="status" className="sr-only">
                    Writing your draft
                </p>
            ) : null}
            {error ? (
                <p data-testid="brief-writer-error" role="alert" className="mt-4 text-meta text-state-danger">
                    {error}
                </p>
            ) : null}
            {notices.length && !busy ? (
                <ul data-testid="brief-writer-notices" className="mt-4 space-y-1.5">
                    {notices.map((n) => (
                        <li key={n} className="rounded-lg bg-state-warn-wash px-3 py-2 text-meta text-state-warn">
                            {n}
                        </li>
                    ))}
                </ul>
            ) : null}
        </section>
    );
}

/** The marker beside a field the draft filled and nobody has changed yet. */
export function AiMark({ on, testid }) {
    if (!on) return null;
    return (
        <span
            data-testid={testid}
            className="ml-2 inline-flex items-center gap-1 rounded-chip bg-muted px-2 py-0.5 align-middle text-meta normal-case tracking-normal text-muted-foreground"
        >
            <Sparkles className="h-3 w-3" aria-hidden />
            AI draft
        </span>
    );
}
