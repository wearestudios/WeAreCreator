// Applications: waiting, and not this time.
//
// Two lists rather than one, because they are read in completely different
// moods. The declined list is deliberately quiet — a brand picking somebody
// else is not a verdict on the creator, and a red row implying otherwise is
// the fastest way to lose one. It ends with somewhere to go next.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Hourglass, X } from "lucide-react";
import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import BrandAvatar from "@/components/BrandAvatar";
import AgeBadge from "@/components/AgeBadge";
import Shortfall from "@/components/Shortfall";
import TakedownPanel from "@/components/TakedownPanel";
import { SHORTFALL } from "@/constants/testIds";
import { formatCollabMoney } from "@/lib/compensation";
import { CREATOR_APPLICATIONS as IDS } from "@/constants/testIds";
import {
    categoryLabel,
    EmptyState,
    StatePill,
    formatDate,
} from "./shared";

// Up to acceptance, which is the same line the server draws. After that a
// change of mind is a cancellation — there is a venue booked and a commitment
// on both sides — and the button is absent rather than present and refused.
const WITHDRAWABLE = new Set(["applied", "verified"]);

const Row = ({ row, testid, muted, onWithdraw, onRefresh }) => {
    const money = formatCollabMoney({
        compensationType: row.compensation_type,
        agreed: row.agreed_amount,
        quoted: row.quoted_rate,
        barterTerms: row.barter_terms,
    });
    return (
        <li
            data-testid={testid}
            className="flex flex-col gap-3 rounded-xl bg-card p-5 shadow-card sm:flex-row sm:items-center sm:gap-6"
        >
            <Link to={`/campaigns/${row.campaign_id}`} className="group min-w-0 flex-1">
                <span className="flex items-center gap-2 text-label text-muted-foreground">
                    <BrandAvatar brand={row} size="h-5 w-5" />
                    <span className="truncate">
                        {row.brand_name || "Brand"}
                        {row.area ? `, ${row.area}` : ""}
                        {row.category ? `, ${categoryLabel(row.category)}` : ""}
                    </span>
                </span>
                <span
                    className={
                        "mt-1 block truncate text-body-lg font-semibold group-hover:underline " +
                        (muted ? "text-muted-foreground" : "")
                    }
                >
                    {row.campaign_title || "Untitled campaign"}
                </span>
                <span className="mt-2 block text-meta text-muted-foreground">
                    Applied {formatDate(row.created_at)}
                </span>
                {row.exit_reason && (
                    <span
                        data-testid={IDS.note(row.id)}
                        className="mt-2 block text-meta leading-relaxed text-muted-foreground"
                    >
                        {row.exit_reason}
                    </span>
                )}
            </Link>

            <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                {/* **Barter as barter**, the way the live card draws it. A barter
                collaboration has no agreed amount on purpose, so falling back
                to the quote printed the creator's own number as a fee on a
                brief that pays a dinner. */}
                <span
                    data-testid={IDS.amount(row.id)}
                    data-barter={money.isBarter ? "true" : undefined}
                    className={`max-w-[14rem] sm:text-right ${
                        money.isBarter
                            ? "text-meta text-muted-foreground"
                            : "text-body font-semibold"
                    }`}
                >
                    {money.text}
                </span>
                <StatePill state={row.state} testid={IDS.state(row.id)} />
                {/* **The age, and no verdict.** The server sends this row no SLA
                target on purpose: an SLA is the standard WeAre holds itself
                to internally, not a promise made to the creator, and telling
                them "the brand is 4 days over" would turn one into the other.
                How long they have been waiting is simply a fact, and a useful
                one. */}
                <AgeBadge ageing={row.ageing} testid={IDS.ageing(row.id)} />
                {/* **Said to them, and not only to the brand.** A shortfall is a
                judgement about the creator, and finding out from a smaller
                payment than expected is the version of this that costs
                somebody. */}
                <Shortfall
                    shortfall={row.shortfall}
                    note={row.partial_note}
                    testid={SHORTFALL.block(row.id)}
                />
                {/* **Here as well as on the live card**, because delivered work
                keeps moving down this list: a takedown lands on a
                collaboration that is `closed` as often as one still running,
                and the card above only shows what is in flight. Renders
                nothing when there is no request. */}
                <TakedownPanel
                    collaborationId={row.id}
                    takedown={row.takedown}
                    canRespond={Boolean(row.can_respond_takedown)}
                    onChanged={onRefresh}
                />
                {onWithdraw && WITHDRAWABLE.has(row.state) && (
                    <button
                        type="button"
                        onClick={() => onWithdraw(row)}
                        data-testid={IDS.withdraw(row.id)}
                        className="inline-flex min-h-[2.75rem] items-center gap-1.5 text-label text-muted-foreground transition-colors duration-150 hover:text-foreground sm:min-h-0"
                    >
                        <X className="h-3.5 w-3.5" />
                        Withdraw
                    </button>
                )}
            </div>
        </li>
    );
};

/**
 * Taking an application back.
 *
 * **The exit the creator did not have.** Every other way out was somebody
 * else's move, so a creator who had changed their mind could only go quiet —
 * and a brand then shortlisted somebody who was never going to turn up.
 *
 * The reason is required because it is the half that makes this actionable for
 * whoever runs the campaign: "one of your three applicants is gone" is not
 * something anybody can do anything with on its own.
 */
function WithdrawDialog({ row, onClose, onDone }) {
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (row) {
            setReason("");
            setError("");
        }
    }, [row]);

    const submit = async () => {
        if (reason.trim().length < 3) {
            setError("A line is enough — it goes to whoever is running the campaign.");
            return;
        }
        setBusy(true);
        try {
            await api.post(`/creator/collaborations/${row.id}/withdraw`, {
                reason: reason.trim(),
            });
            notifySuccess("Withdrawn — they've been told");
            onClose();
            await onDone?.();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be withdrawn." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={Boolean(row)} onOpenChange={(v) => !v && onClose()}>
            <DialogContent data-testid={IDS.withdrawDialog} className="sm:max-w-md">
                <DialogHeader className="text-left">
                    <DialogTitle>Withdraw from {row?.campaign_title}?</DialogTitle>
                    <DialogDescription className="text-body leading-relaxed text-muted-foreground">
                        {/* Said plainly, because a creator worrying that pulling
                            out counts against them is a creator who goes quiet
                            instead — which is the behaviour this replaces. */}
                        This takes your pitch off their board. It doesn't count against you, and you
                        can apply to anything else.
                    </DialogDescription>
                </DialogHeader>
                <Textarea
                    rows={3}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    data-testid={IDS.withdrawReason}
                    placeholder="e.g. I've got a clashing shoot that week"
                    className="rounded-md border-border bg-card text-body focus-visible:ring-primary"
                />
                {error && (
                    <p data-testid={IDS.withdrawError} className="text-meta text-destructive">
                        {error}
                    </p>
                )}
                <DialogFooter className="gap-2">
                    <Button variant="ghost" onClick={onClose} data-testid={IDS.withdrawCancel}>
                        Keep it
                    </Button>
                    <Button onClick={submit} disabled={busy} data-testid={IDS.withdrawSubmit}>
                        {busy ? "Withdrawing…" : "Withdraw"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function Applications({ applied, declined, quiet = false, onChanged }) {
    const [withdrawing, setWithdrawing] = useState(null);
    const waiting = applied || [];
    const notThisTime = declined || [];
    const total = waiting.length + notThisTime.length;

    return (
        <>
            <WithdrawDialog
                row={withdrawing}
                onClose={() => setWithdrawing(null)}
                onDone={onChanged}
            />

            <div className="space-y-8">
                {/* With an invitation or a held pitch above, "nothing here" would
                    be false. */}
                {total === 0 ? (
                    quiet ? null : (
                        <EmptyState
                            testid={IDS.empty}
                            Icon={Hourglass}
                            title="Nothing waiting"
                            action={
                                <Link to="/campaigns" data-testid={IDS.browse} className="mt-2">
                                    <Button className="h-12 rounded-pill bg-primary text-primary-foreground hover:bg-primary/90">
                                        Find a brief
                                    </Button>
                                </Link>
                            }
                        >
                            Pick a brief that fits your work, tell the brand why in a line or two,
                            and name your rate.
                        </EmptyState>
                    )
                ) : (
                    <>
                        {waiting.length > 0 && (
                            <section>
                                <h2 className="text-h2">Your pitches</h2>
                                <ul data-testid={IDS.list} className="mt-4 space-y-3">
                                    {waiting.map((row) => (
                                        <Row
                                            key={row.id}
                                            row={row}
                                            testid={IDS.row(row.id)}
                                            onWithdraw={setWithdrawing}
                                            onRefresh={onChanged}
                                        />
                                    ))}
                                </ul>
                            </section>
                        )}

                        {notThisTime.length > 0 && (
                            <section>
                                <h2 className="text-h2">Not this time</h2>
                                <ul data-testid={IDS.declinedList} className="mt-4 space-y-3">
                                    {notThisTime.map((row) => (
                                        <Row
                                            key={row.id}
                                            row={row}
                                            testid={IDS.declinedRow(row.id)}
                                            onRefresh={onChanged}
                                            muted
                                        />
                                    ))}
                                </ul>
                                <Link
                                    to="/campaigns"
                                    data-testid={IDS.declinedBrowse}
                                    className="group mt-4 inline-flex min-h-[2.75rem] items-center gap-2 text-body font-semibold hover:underline"
                                >
                                    See what else is open
                                    <ArrowRight className="h-4 w-4" />
                                </Link>
                            </section>
                        )}
                    </>
                )}
            </div>
        </>
    );
}
