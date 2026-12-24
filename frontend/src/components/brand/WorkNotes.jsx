// The work notes thread on one application.
//
// Negotiation happens offline — on WhatsApp, on the phone, at the venue. This
// is where what was said gets written down, so the reasoning behind a fee
// outlives whoever had the call. Creators never see it; the API refuses them
// outright, and this component is only ever rendered on brand and staff pages.
//
// Collapsed by default. A thread is something you open when you are deciding
// about a person, not a wall of text on every row of a list.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { notifyError } from "@/lib/feedback";
import { Loader2, MessageSquare, Send } from "lucide-react";

import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { WORK_NOTES } from "@/constants/testIds";
import { IST } from "@/lib/time";

import { formatRupees } from "@/lib/compensation";
const ROLE_LABEL = {
    brand: "Brand",
    brand_manager: "Brand",
    admin: "WeAre",
    campaign_manager: "WeAre manager",
};

function formatWhen(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: IST,
    });
}

/**
 * `card` is the application page's form of it: always open, a card of its own,
 * and without the fee, which that page already says beside it.
 */
export function WorkNotes({
    collaborationId,
    agreedAmount,
    quotedRate,
    defaultOpen = false,
    card = false,
}) {
    const [open, setOpen] = useState(defaultOpen || card);
    const [loading, setLoading] = useState(false);
    const [thread, setThread] = useState(null);
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    // The newest note is the one you came to read.
    const listRef = useRef(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await api.get(`/collaborations/${collaborationId}/notes`);
            setThread(data);
        } catch (err) {
            notifyError(err, { onRetry: () => load() });
        } finally {
            setLoading(false);
        }
    }, [collaborationId]);

    useEffect(() => {
        if (open && thread === null) load();
    }, [open, thread, load]);

    useEffect(() => {
        if (open && thread?.notes?.length && listRef.current) {
            // The list, never the page: opening this must not move the reader.
            listRef.current.scrollTop = listRef.current.scrollHeight;
        }
    }, [open, thread]);

    const submit = async (e) => {
        e.preventDefault();
        const body = draft.trim();
        if (!body || sending) return;
        setSending(true);
        try {
            const { data } = await api.post(`/collaborations/${collaborationId}/notes`, {
                body,
            });
            // Append locally rather than refetching: the thread is ordered and
            // the server just told us exactly what was written.
            setThread((t) => ({ ...(t || {}), notes: [...(t?.notes || []), data] }));
            setDraft("");
        } catch (err) {
            notifyError(err);
        } finally {
            setSending(false);
        }
    };

    const notes = thread?.notes || [];
    // The freshly-loaded thread is authoritative about the number; until then
    // use what the row already knew, so the figure never blinks.
    const agreed = thread ? thread.agreed_amount : agreedAmount;
    const quoted = thread ? thread.quoted_rate : quotedRate;

    const bubbles =
        loading && thread === null ? (
            <div
                data-testid={WORK_NOTES.loading(collaborationId)}
                className="flex items-center gap-2 py-4 text-meta text-muted-foreground"
            >
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading the notes
            </div>
        ) : notes.length === 0 ? (
            <p
                data-testid={WORK_NOTES.empty(collaborationId)}
                className="py-2 text-body text-muted-foreground"
            >
                No notes yet. Write down what was said on the call.
            </p>
        ) : (
            <ol
                ref={listRef}
                data-testid={WORK_NOTES.thread(collaborationId)}
                className="flex max-h-72 flex-col gap-4 overflow-y-auto pr-1"
            >
                {notes.map((n) => (
                    <li
                        key={n.id}
                        data-testid={WORK_NOTES.note(n.id)}
                        className="flex items-end gap-3"
                    >
                        <span
                            aria-hidden="true"
                            className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-muted text-body font-semibold"
                        >
                            {(n.author_name || "?").trim().charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                            <p
                                data-testid={WORK_NOTES.noteAuthor(n.id)}
                                className="mb-1 text-label text-muted-foreground"
                            >
                                {n.author_name || "Someone"}, {ROLE_LABEL[n.author_role] || "WeAre"}
                                , {formatWhen(n.created_at)}
                            </p>
                            <p
                                data-testid={WORK_NOTES.noteBody(n.id)}
                                className="w-fit whitespace-pre-wrap break-words rounded-lg bg-muted px-4 py-2.5 text-body"
                            >
                                {n.body}
                            </p>
                        </div>
                    </li>
                ))}
            </ol>
        );

    const form = (
        <form onSubmit={submit} className="mt-4 flex items-end gap-2">
            <Textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={card ? 1 : 2}
                maxLength={4000}
                placeholder="Add a note"
                data-testid={WORK_NOTES.input(collaborationId)}
                aria-label="Add a work note"
                className="min-h-[3rem] flex-1"
            />
            <Button
                type="submit"
                size="icon"
                aria-label="Add note"
                disabled={!draft.trim() || sending}
                data-testid={WORK_NOTES.submit(collaborationId)}
                className="h-12 w-12 flex-none"
            >
                {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                    <Send className="h-4 w-4" />
                )}
            </Button>
        </form>
    );

    if (card) {
        return (
            <section
                data-testid={WORK_NOTES.section(collaborationId)}
                className="app-card flex min-w-0 flex-col"
            >
                <h2 className="text-body-lg font-semibold">Notes</h2>
                <p className="mb-4 text-meta text-muted-foreground">The creator can't see these.</p>
                {bubbles}
                <div className="mt-auto">{form}</div>
            </section>
        );
    }

    return (
        <div
            data-testid={WORK_NOTES.section(collaborationId)}
            className="rounded-md border border-border bg-background/40"
        >
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                data-testid={WORK_NOTES.toggle(collaborationId)}
                aria-expanded={open}
                className="flex min-h-[2.75rem] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-200 hover:bg-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            >
                <span className="inline-flex items-center gap-2 text-label text-muted-foreground">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Work notes
                    {notes.length > 0 && <span className="text-foreground">{notes.length}</span>}
                </span>
                <span className="text-meta text-muted-foreground">{open ? "Hide" : "Open"}</span>
            </button>

            {open && (
                <div className="border-t border-border px-4 py-4">
                    {/* The number sits above the conversation that produced it. */}
                    <div
                        data-testid={WORK_NOTES.agreed(collaborationId)}
                        className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1"
                    >
                        <span className="text-label text-muted-foreground">
                            {agreed != null ? "Agreed" : "They quoted"}
                        </span>
                        <span className="text-h3 font-bold">₹{formatRupees(agreed ?? quoted)}</span>
                        {agreed != null && quoted != null && agreed !== quoted && (
                            <span className="text-meta text-muted-foreground">
                                from ₹{formatRupees(quoted)} quoted
                            </span>
                        )}
                    </div>
                    {bubbles}
                    {form}
                    {/* Said once, plainly, rather than as a warning banner. */}
                    <p className="mt-2 text-label text-muted-foreground">
                        Only you and the WeAre team can see these.
                    </p>
                </div>
            )}
        </div>
    );
}

export default WorkNotes;
