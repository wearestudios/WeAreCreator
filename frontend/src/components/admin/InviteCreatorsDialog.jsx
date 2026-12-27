// Inviting creators to a campaign. Sourcing is a manual job — someone reads the
// brief and picks people — so this is a searchable multi-select over the roster,
// and it reports what actually happened per creator rather than one verdict for
// the batch. A WhatsApp send can fail for one number and land for the next.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/feedback";
import { AlertCircle, Check, Loader2, Search, Send, UserCheck } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ADMIN_INVITE as IDS } from "@/constants/testIds";
import { CreatorAvatar, feeFigure, formatCompact, formatRupees } from "./shared";

// One page of candidates is enough to pick from by eye; past that, search.
const PAGE_SIZE = 50;

const RESULT_META = {
    invited: {
        label: "Invited",
        tone: "text-state-approved",
        Icon: Check,
    },
    already_invited: {
        label: "Already invited",
        tone: "text-muted-foreground",
        Icon: UserCheck,
    },
    // The invite is on their dashboard even when WhatsApp could not go.
    dashboard_only: {
        label: "Invited, WhatsApp message not delivered",
        tone: "text-foreground",
        Icon: Check,
    },
    failed: {
        label: "Not invited",
        tone: "text-state-rejected",
        Icon: AlertCircle,
    },
};

/** An invitation id means the row was written, so the creator can see and
 *  answer it. "Failed" beside one is about WhatsApp alone. */
export const inviteOutcome = (r) =>
    r.status === "failed" && r.invitation_id ? "dashboard_only" : r.status;

export const countOutcomes = (report) => {
    const of = (kind) => report.results.filter((r) => inviteOutcome(r) === kind).length;
    return { invited: of("invited"), quiet: of("dashboard_only"), failed: of("failed") };
};

export default function InviteCreatorsDialog({ campaign, open, onOpenChange, onSent }) {
    const [q, setQ] = useState("");
    const [search, setSearch] = useState("");
    const [rows, setRows] = useState(null);
    const [selected, setSelected] = useState([]);
    const [note, setNote] = useState("");
    const [sending, setSending] = useState(false);
    const [report, setReport] = useState(null);

    // A fresh dialog every time — a leftover selection from the last campaign
    // is how the wrong creator gets messaged.
    useEffect(() => {
        if (open) {
            setQ("");
            setSearch("");
            setSelected([]);
            setNote("");
            setReport(null);
        }
    }, [open, campaign?.id]);

    useEffect(() => {
        const t = setTimeout(() => setSearch(q.trim()), 300);
        return () => clearTimeout(t);
    }, [q]);

    const load = useCallback(async () => {
        if (!open) return;
        setRows(null);
        try {
            // Only verified creators can apply, so only they can usefully be
            // invited — the server refuses the rest anyway.
            const { data } = await api.get("/admin/creators", {
                params: {
                    verification_status: "verified",
                    page_size: PAGE_SIZE,
                    ...(search ? { q: search } : {}),
                },
            });
            setRows(data.creators || []);
        } catch (e) {
            notifyError(e);
            setRows([]);
        }
    }, [open, search]);

    useEffect(() => {
        load();
    }, [load]);

    // Someone selected on page one must stay selected after the list is
    // re-searched, so the chosen rows are tracked whole, not as ids into `rows`.
    const toggle = (creator) => {
        setSelected((prev) =>
            prev.some((c) => c.user_id === creator.user_id)
                ? prev.filter((c) => c.user_id !== creator.user_id)
                : [...prev, creator],
        );
    };

    const selectedIds = useMemo(
        () => new Set(selected.map((c) => c.user_id)),
        [selected],
    );

    const send = async () => {
        if (selected.length === 0) return;
        setSending(true);
        try {
            const { data } = await api.post(`/admin/campaigns/${campaign.id}/invite`, {
                creator_ids: selected.map((c) => c.user_id),
                note: note.trim() || null,
            });
            setReport(data);
            const { invited, quiet, failed } = countOutcomes(data);
            const reached = invited + quiet;
            const who = `${reached} creator${reached === 1 ? "" : "s"}`;
            if (reached > 0 && quiet === 0 && failed === 0) {
                notifySuccess(`Invited ${who}`);
            } else if (reached > 0) {
                // Partial sends are the reason this screen exists — say so
                // rather than showing a green tick over a half-failure.
                notifyWarning(
                    failed > 0
                        ? `Invited ${who}, ${failed} not invited`
                        : `Invited ${who}. The WhatsApp message was not delivered.`,
                );
            } else {
                notifyError("No one was invited. See the details below.");
            }
            onSent?.();
        } catch (e) {
            notifyError(e);
        } finally {
            setSending(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-testid={IDS.dialog}
                className="flex max-h-[85vh] max-w-lg flex-col rounded-md border border-border bg-card"
            >
                <DialogHeader className="text-left">
                    <p className="text-label text-primary-ink">
                        Invite creators
                    </p>
                    <DialogTitle className="mt-3 font-bold text-h3 leading-tight">
                        {campaign?.title}
                    </DialogTitle>
                    <DialogDescription className="mt-2 text-meta text-muted-foreground">
                        {[
                            campaign?.brand_name,
                            feeFigure(campaign?.budget_per_creator) != null
                                ? `₹${formatRupees(campaign.budget_per_creator)} per creator`
                                : null,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                        . They get a WhatsApp message and a note in their dashboard.
                    </DialogDescription>
                </DialogHeader>

                {report ? (
                    <div data-testid={IDS.report} className="mt-2 min-h-0 flex-1 overflow-y-auto">
                        <p className="text-meta text-muted-foreground">
                            {countOutcomes(report).invited + countOutcomes(report).quiet} invited ·{" "}
                            {countOutcomes(report).failed} not invited ·{" "}
                            {report.already_invited} already invited.
                        </p>
                        <ul className="mt-4 divide-y divide-divider">
                            {report.results.map((r) => {
                                const meta = RESULT_META[inviteOutcome(r)] || RESULT_META.failed;
                                const { Icon } = meta;
                                return (
                                    <li
                                        key={r.creator_id}
                                        data-testid={IDS.reportRow(r.creator_id)}
                                        className="flex items-start gap-3 py-3"
                                    >
                                        <Icon className={`mt-0.5 h-4 w-4 flex-none ${meta.tone}`} />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-meta">
                                                {r.name || r.creator_id}{" "}
                                                <span className={`text-meta ${meta.tone}`}>
                                                    · {meta.label}
                                                </span>
                                            </p>
                                            {r.reason && (
                                                <p className="mt-1 text-body leading-relaxed text-muted-foreground">
                                                    {r.reason}
                                                </p>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ) : (
                    <>
                        <div className="relative mt-2">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={q}
                                onChange={(e) => setQ(e.target.value)}
                                data-testid={IDS.search}
                                placeholder="Search verified creators"
                                aria-label="Search verified creators"
                                className="h-11 md:h-10 rounded-md border-border bg-background/60 pl-9 focus-visible:ring-ring"
                            />
                        </div>

                        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border bg-background/40">
                            {rows === null ? (
                                <div data-testid={IDS.skeleton} className="divide-y divide-divider">
                                    {[0, 1, 2, 3].map((i) => (
                                        <div key={i} className="flex items-center gap-3 px-4 py-3">
                                            <Skeleton className="h-9 w-9 flex-none rounded-md" />
                                            <div className="flex-1 space-y-2">
                                                <Skeleton className="h-3 w-1/2" />
                                                <Skeleton className="h-3 w-1/3" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : rows.length === 0 ? (
                                <p
                                    data-testid={IDS.empty}
                                    className="px-4 py-8 text-center text-meta text-muted-foreground"
                                >
                                    {search
                                        ? "No matching verified creators."
                                        : "No verified creators to invite yet."}
                                </p>
                            ) : (
                                <ul data-testid={IDS.list} className="divide-y divide-divider">
                                    {rows.map((c) => {
                                        const isOn = selectedIds.has(c.user_id);
                                        return (
                                            <li key={c.user_id}>
                                                <button
                                                    type="button"
                                                    onClick={() => toggle(c)}
                                                    aria-pressed={isOn}
                                                    data-testid={IDS.option(c.user_id)}
                                                    className={
                                                        "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 " +
                                                        (isOn ? "bg-primary/10" : "hover:bg-tint/5")
                                                    }
                                                >
                                                    <CreatorAvatar creator={c} size="h-9 w-9" />
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-meta">{c.name}</p>
                                                        <p className="truncate text-meta text-muted-foreground">
                                                            {c.instagram_handle
                                                                ? `@${c.instagram_handle}`
                                                                : "No handle"}
                                                            {typeof c.follower_count === "number"
                                                                ? ` · ${formatCompact(c.follower_count)}`
                                                                : ""}
                                                            {c.city ? ` · ${c.city}` : ""}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={
                                                            "grid h-5 w-5 flex-none place-items-center rounded border transition-colors duration-150 " +
                                                            (isOn
                                                                ? "border-primary bg-primary text-primary-foreground"
                                                                : "border-input")
                                                        }
                                                    >
                                                        {isOn && <Check className="h-3.5 w-3.5" />}
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>

                        {rows?.length === PAGE_SIZE && (
                            <p className="text-meta text-muted-foreground">
                                Showing the first {PAGE_SIZE}. Search to narrow it down.
                            </p>
                        )}

                        <div>
                            <Label
                                htmlFor="invite-note"
                                className="text-label text-muted-foreground"
                            >
                                Note (internal)
                            </Label>
                            <Input
                                id="invite-note"
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                data-testid={IDS.note}
                                maxLength={500}
                                placeholder="Why these creators. Kept on the record and not sent"
                                className="mt-2 h-11 md:h-10 rounded-md border-border bg-background/60 focus-visible:ring-ring"
                            />
                        </div>
                    </>
                )}

                <DialogFooter className="gap-2">
                    {report ? (
                        <DialogClose asChild>
                            <Button
                                type="button"
                                data-testid={IDS.reportDone}
                                className="rounded-control bg-primary text-primary-foreground hover:bg-primary-hover"
                            >
                                Done
                            </Button>
                        </DialogClose>
                    ) : (
                        <>
                            <span
                                data-testid={IDS.selectedCount}
                                className="mr-auto self-center text-label text-muted-foreground"
                            >
                                {selected.length} selected
                            </span>
                            <DialogClose asChild>
                                <Button
                                    type="button"
                                    variant="outline"
                                    data-testid={IDS.cancel}
                                    className="rounded-control border-line bg-transparent hover:bg-tint/5"
                                >
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button
                                type="button"
                                onClick={send}
                                disabled={sending || selected.length === 0}
                                data-testid={IDS.submit}
                                className="rounded-control bg-primary text-primary-foreground hover:bg-primary-hover"
                            >
                                {sending ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Sending…
                                    </>
                                ) : (
                                    <>
                                        <Send className="mr-2 h-4 w-4" />
                                        Send invites
                                    </>
                                )}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
