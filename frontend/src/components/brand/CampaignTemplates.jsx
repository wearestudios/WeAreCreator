// Briefing the same thing again.
//
// A brand's second campaign was as much work as its first: every field went
// back in by hand, including the twelve that were identical. A café running a
// tasting every month retyped its own brief twelve times a year.
//
// **Above the form, not beside it.** A template picker below the fields is one
// somebody finds after they have already filled them in, which is the one
// moment it is worth nothing. It renders nothing when a brand has no templates
// yet, because an empty box headed "Start from a template" is a feature
// advertising itself at somebody who has none.
import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CAMPAIGN_TEMPLATES as IDS } from "@/constants/testIds";
import { formatCompensation } from "@/lib/compensation";
import { DeliverableSummary } from "@/components/Deliverables";

/**
 * The picker.
 *
 * @param {(fields: object) => void} onUse  Called with the brief block. The
 *   parent fills its own form in — this component knows nothing about the
 *   shape of that form, which is what stops it becoming a second version of it.
 */
const SECOND_PILL =
    "rounded-pill border border-border text-body font-semibold transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export default function CampaignTemplates({ onUse }) {
    const [templates, setTemplates] = useState(null);
    const [busy, setBusy] = useState(null);
    const [open, setOpen] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/brand/campaign-templates");
            setTemplates(data.templates || []);
        } catch {
            // A shortcut, not the page. Failing to read it must not stop
            // somebody posting a campaign the ordinary way.
            setTemplates([]);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    if (!templates || templates.length === 0) return null;

    const use = async (template) => {
        setBusy(template.id);
        try {
            // The counter is a separate call because applying a template is a
            // form prefill: the campaign is created by the ordinary POST, with
            // the ordinary validation behind it.
            await api.post(`/brand/campaign-templates/${template.id}/used`);
        } catch {
            // A missed count is not worth losing the prefill over.
        } finally {
            setBusy(null);
        }
        onUse?.(template.brief_fields || {});
        setOpen(false);
        notifySuccess(`Started from “${template.name}”`);
    };

    const remove = async (template) => {
        setBusy(template.id);
        try {
            await api.delete(`/brand/campaign-templates/${template.id}`);
            notifySuccess("Template removed");
            await load();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be removed." });
        } finally {
            setBusy(null);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                data-testid={IDS.open}
                className={`${SECOND_PILL} h-12 bg-card px-5`}
            >
                Use an old brief
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent data-testid={IDS.picker} className="rounded-xl">
                    <DialogHeader>
                        <DialogTitle className="text-h3">Your old briefs</DialogTitle>
                        <DialogDescription className="text-body">
                            Pick one and the form fills itself, all but the dates.
                        </DialogDescription>
                    </DialogHeader>
                    <ul className="max-h-[60vh] space-y-2.5 overflow-y-auto">
                        {templates.map((t) => (
                            <li
                                key={t.id}
                                data-testid={IDS.option(t.id)}
                                className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-4"
                            >
                                <div className="min-w-[10rem] flex-1">
                                    <p className="truncate text-body font-semibold">{t.name}</p>
                                    <p className="mt-0.5 truncate text-meta text-muted-foreground">
                                        {/* Enough to tell two alike briefs apart,
                                            and never the fee without its word. */}
                                        <DeliverableSummary campaign={t} />
                                        {" · "}
                                        {/* `.text`: the formatter returns a block, and
                                            rendering the object takes the page down. */}
                                        {formatCompensation(t).text}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => use(t)}
                                    disabled={busy === t.id}
                                    data-testid={IDS.use(t.id)}
                                    className="h-11 rounded-pill bg-foreground px-5 text-body font-semibold text-background transition-colors duration-150 hover:bg-foreground/85 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                                >
                                    Use
                                </button>
                                <button
                                    type="button"
                                    onClick={() => remove(t)}
                                    disabled={busy === t.id}
                                    data-testid={IDS.remove(t.id)}
                                    aria-label={`Remove ${t.name}`}
                                    className="grid h-11 w-11 place-items-center rounded-pill transition-colors duration-150 hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * Keeping a brief to use again, under a name.
 *
 * @param {object|null} campaign  The brief being kept; `null` closes the box.
 */
export function SaveAsTemplate({ campaign, onClose }) {
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (campaign) setName((campaign.title || "").slice(0, 80));
    }, [campaign]);

    const save = async (event) => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        try {
            await api.post(`/brand/campaigns/${campaign.id}/save-as-template`, {
                name: name.trim(),
            });
            notifySuccess("Saved. You'll find it under old briefs when you post the next one.");
            onClose();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be saved." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={Boolean(campaign)} onOpenChange={(open) => !open && onClose()}>
            <DialogContent data-testid={IDS.save} className="rounded-xl">
                <form onSubmit={save} className="space-y-5">
                    <DialogHeader>
                        <DialogTitle className="text-h3">Keep this brief to use again</DialogTitle>
                        <DialogDescription className="text-body">
                            Everything but the dates is kept. Give it a name you'll recognise.
                        </DialogDescription>
                    </DialogHeader>
                    <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        aria-label="Name"
                        placeholder="e.g. Monthly in-store shoot"
                        maxLength={80}
                        data-testid={IDS.saveName}
                        className="h-12 rounded-lg text-body md:h-12 md:text-body"
                    />
                    <DialogFooter>
                        <Button
                            type="submit"
                            disabled={busy || !name.trim()}
                            data-testid={IDS.saveSubmit}
                            className="h-12 rounded-pill px-6 text-body font-semibold"
                        >
                            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                            Save
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
