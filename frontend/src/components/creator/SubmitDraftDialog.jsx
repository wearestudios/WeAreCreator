// Sending a cut up for review, before any of it is public.
//
// Two ways in, because one of them fails on the phone this is being used on:
// a finished reel is often 200–400MB, and a creator on mobile data will
// simply publish it rather than watch a bar crawl. So an unlisted link — a
// private YouTube upload, a Drive file — is a first-class option rather than
// a fallback, and the server accepts either.
//
// The file goes to private storage. That is the whole point of the stage: an
// unpublished draft is the one thing on this platform that must not be a
// guessed URL away from the internet.
import React, { useEffect, useState } from "react";
import { FileVideo, Link as LinkIcon, Loader2 } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { api, formatApiError } from "@/lib/api";
import { notifySuccess } from "@/lib/feedback";
import { PRIMARY_BUTTON } from "./CreatorPage";
import { DropBox, LabelReminder, WhatWasAsked } from "@/components/collab/SendWork";
import { CREATOR_DRAFT as IDS } from "@/constants/testIds";

const MODES = [
    { key: "file", label: "Upload a file", Icon: FileVideo, testid: IDS.modeFile },
    { key: "link", label: "Share a link", Icon: LinkIcon, testid: IDS.modeLink },
];

export default function SubmitDraftDialog({ open, onOpenChange, collab, onSubmitted }) {
    const [mode, setMode] = useState("file");
    const [file, setFile] = useState(null);
    const [url, setUrl] = useState("");
    const [note, setNote] = useState("");
    const [err, setErr] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!open) return;
        setMode("file");
        setFile(null);
        setUrl("");
        setNote("");
        setErr("");
    }, [open, collab]);

    const submit = async (e) => {
        e.preventDefault();
        setErr("");

        if (mode === "link" && !/^https?:\/\/.+\..+/i.test(url.trim())) {
            setErr("The link must start with https://");
            return;
        }
        if (mode === "file" && !file) {
            setErr("Add the video or photo first.");
            return;
        }

        setBusy(true);
        try {
            if (mode === "file") {
                const body = new FormData();
                body.append("file", file);
                if (note.trim()) body.append("note", note.trim());
                await api.post(`/drafts/${collab.id}/file`, body, {
                    // Let the browser set the multipart boundary; the client's
                    // JSON default would make this unparseable.
                    headers: { "Content-Type": undefined },
                });
            } else {
                await api.post(`/drafts/${collab.id}/link`, {
                    draft_url: url.trim(),
                    note: note.trim() || null,
                });
            }
            notifySuccess("Submitted. We will tell you once it has been reviewed.");
            onOpenChange(false);
            onSubmitted?.();
        } catch (e2) {
            setErr(formatApiError(e2));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent data-testid={IDS.dialog} className="max-w-lg">
                <DialogHeader className="text-left">
                    <DialogTitle className="text-h2">Submit draft</DialogTitle>
                    <DialogDescription className="text-body text-muted-foreground">
                        {collab?.campaign_title}. Please don't publish until the draft is approved.
                    </DialogDescription>
                </DialogHeader>

                {/* The note from the last round, where there was one. It is the
                    reason this dialog is open a second time, so it goes above
                    the fields rather than below them. */}
                {collab?.draft?.revision_note && (
                    <p className="rounded-xl bg-card p-5 text-body shadow-card leading-relaxed text-foreground">
                        <span className="font-semibold">Changes requested:</span> {collab.draft.revision_note}
                    </p>
                )}

                <form onSubmit={submit} noValidate className="space-y-4">
                    <WhatWasAsked collab={collab} />

                    <div className="grid grid-cols-2 gap-1 rounded-control bg-muted p-1">
                        {MODES.map(({ key, label, Icon, testid }) => (
                            <button
                                key={key}
                                type="button"
                                data-testid={testid}
                                aria-pressed={mode === key}
                                onClick={() => {
                                    setMode(key);
                                    setErr("");
                                }}
                                className={
                                    "inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-control px-3 text-meta font-semibold transition-colors duration-150 " +
                                    (mode === key
                                        ? "bg-foreground text-background"
                                        : "text-muted-foreground hover:text-foreground")
                                }
                            >
                                <Icon className="h-4 w-4" />
                                {label}
                            </button>
                        ))}
                    </div>

                    {mode === "file" ? (
                        <div>
                            <input
                                id="draft-file"
                                data-testid={IDS.file}
                                type="file"
                                accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp"
                                onChange={(e) => setFile(e.target.files?.[0] || null)}
                                className="peer sr-only"
                            />
                            <DropBox
                                htmlFor="draft-file"
                                title={file ? file.name : "Add your video or photo"}
                                line={
                                    file
                                        ? "Tap to choose a different file"
                                        : "MP4, MOV or WebM. Only the reviewer can see it."
                                }
                            />
                        </div>
                    ) : (
                        <div className="space-y-2 rounded-xl bg-card p-5 shadow-card">
                            <Label
                                htmlFor="draft-url"
                                className="text-body font-semibold"
                            >
                                Unlisted link
                            </Label>
                            <div className="relative">
                                <LinkIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    id="draft-url"
                                    data-testid={IDS.url}
                                    type="url"
                                    inputMode="url"
                                    value={url}
                                    onChange={(e) => setUrl(e.target.value)}
                                    placeholder="https://youtu.be/…"
                                    className="h-12 rounded-lg bg-card pl-9"
                                />
                            </div>
                            <p className="text-meta text-muted-foreground">
                                Keep it unlisted. It should not be public yet.
                            </p>
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label
                            htmlFor="draft-note"
                            className="text-body font-semibold"
                        >
                            Notes for the reviewer (optional)
                        </Label>
                        <Textarea
                            id="draft-note"
                            data-testid={IDS.note}
                            rows={2}
                            maxLength={1000}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="For example: the music is a placeholder."
                            className="min-h-[5rem] rounded-lg bg-card p-4"
                        />
                    </div>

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
