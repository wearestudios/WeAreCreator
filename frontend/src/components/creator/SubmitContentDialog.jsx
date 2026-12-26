// Submitting published links, and the screenshots that stand in for the ones
// that will not still be there.
//
// Several URLs rather than one, because a deliverable is usually a reel plus
// a story set plus a carousel, and making a creator pick which one "counts"
// only produces a follow-up message.
//
// **Whether a link is required at all is the server's answer, not this
// form's.** On a stories-only brief the URL is dead before anybody reads it,
// so `proof.link_optional` says the screenshots are the delivery — and a
// client that decided otherwise would demand a field whose value is known to
// be useless, which is how somebody ends up pasting something that is not the
// work.
import React, { useEffect, useState } from "react";
import { notifySuccess } from "@/lib/feedback";
import { Link as LinkIcon, Loader2, Plus as PlusIcon, X as XIcon } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, formatApiError } from "@/lib/api";
import { CREATOR_SUBMIT_CONTENT as IDS } from "@/constants/testIds";
import { PRIMARY_BUTTON } from "./CreatorPage";
import { LabelReminder, WhatWasAsked } from "@/components/collab/SendWork";
import { StoryProofUpload } from "@/components/collab/StoryProof";

export default function SubmitContentDialog({ open, onOpenChange, collab, onSubmitted }) {
    const [urls, setUrls] = useState([""]);
    const [err, setErr] = useState("");
    const [busy, setBusy] = useState(false);
    // The server's block, re-read after every upload and removal so the
    // refusal below and the route agree about what is attached.
    const [proof, setProof] = useState(null);

    useEffect(() => {
        if (!open) return;
        setProof(collab?.proof || null);
        const initial =
            collab?.content_urls && collab.content_urls.length > 0
                ? [...collab.content_urls]
                : collab?.content_url
                ? [collab.content_url]
                : [""];
        setUrls(initial.length ? initial : [""]);
        setErr("");
    }, [open, collab]);

    const setAt = (i, v) => setUrls((prev) => prev.map((u, j) => (j === i ? v : u)));
    const addRow = () => setUrls((prev) => [...prev, ""]);
    const removeAt = (i) =>
        setUrls((prev) => (prev.length <= 1 ? [""] : prev.filter((_, j) => j !== i)));

    const submit = async (e) => {
        e.preventDefault();
        setErr("");
        const clean = [];
        for (const raw of urls) {
            const u = (raw || "").trim();
            if (!u) continue;
            if (!/^https?:\/\/.+\..+/i.test(u)) {
                setErr("Each link must start with https://");
                return;
            }
            if (!clean.includes(u)) clean.push(u);
        }
        const proofCount = (proof?.items || []).length;
        if (proof?.required && proofCount === 0) {
            setErr(
                "Add a screenshot of each story first. Story links expire " +
                    "after 24 hours, so the screenshots are what we review."
            );
            return;
        }
        // A link is required unless the screenshots *are* the delivery.
        if (clean.length === 0 && !(proof?.link_optional && proofCount > 0)) {
            setErr("Add at least one link to your published post or reel.");
            return;
        }
        if (clean.length > 25) {
            setErr("You can submit up to 25 links at a time.");
            return;
        }
        setBusy(true);
        try {
            await api.post(`/creator/collaborations/${collab.id}/submit_content`, {
                content_urls: clean,
            });
            notifySuccess(
                clean.length === 1
                    ? "Submitted. We will tell you once it has been reviewed."
                    : "Submitted. We will tell you once they have been reviewed.",
            );
            onOpenChange(false);
            onSubmitted?.();
        } catch (e) {
            setErr(formatApiError(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent data-testid={IDS.dialog} className="max-w-lg">
                <DialogHeader className="text-left">
                    <DialogTitle className="text-h2">Submit content</DialogTitle>
                    <DialogDescription className="text-body text-muted-foreground">
                        {collab?.campaign_title}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} noValidate className="space-y-4">
                    <WhatWasAsked collab={collab} />

                    <div className="space-y-3 rounded-xl bg-card p-5 shadow-card">
                        {urls.map((u, i) => (
                            <div key={i} className="space-y-1">
                                <Label
                                    htmlFor={`sc-url-${i}`}
                                    className="text-body font-semibold"
                                >
                                    {i === 0 ? "Link to your post" : `Link ${i + 1}`}
                                </Label>
                                <div className="relative">
                                    <LinkIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        id={`sc-url-${i}`}
                                        data-testid={i === 0 ? IDS.url : IDS.urlAt(i)}
                                        type="url"
                                        inputMode="url"
                                        value={u}
                                        onChange={(e) => setAt(i, e.target.value)}
                                        className="h-12 rounded-lg bg-card pl-9 pr-12"
                                        placeholder="https://instagram.com/p/..."
                                    />
                                    {urls.length > 1 && (
                                        <button
                                            type="button"
                                            aria-label={`Remove link ${i + 1}`}
                                            data-testid={IDS.remove(i)}
                                            onClick={() => removeAt(i)}
                                            className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-control text-muted-foreground transition-colors duration-150 hover:bg-muted"
                                        >
                                            <XIcon className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                        <button
                            type="button"
                            data-testid={IDS.add}
                            onClick={addRow}
                            disabled={urls.length >= 25}
                            className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-control bg-muted px-4 text-meta font-semibold transition-colors duration-150 hover:bg-border disabled:opacity-40"
                        >
                            <PlusIcon aria-hidden="true" className="h-4 w-4" />
                            Add another link
                        </button>
                    </div>

                    {/* Below the links rather than above them: the link is what
                        most briefs want, and a screenshot picker at the top
                        reads as the main event on a brief that needs none. */}
                    <StoryProofUpload
                        collabId={collab?.id}
                        proof={proof}
                        onChanged={setProof}
                    />

                    <LabelReminder collab={collab} />

                    {err && (
                        <p data-testid={IDS.error} className="text-meta text-destructive">
                            {err}
                        </p>
                    )}

                    <Button
                        type="submit"
                        data-testid={IDS.submit}
                        disabled={busy}
                        className={PRIMARY_BUTTON}
                    >
                        {busy && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                        {busy ? "Sending…" : "Submit for review"}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}
