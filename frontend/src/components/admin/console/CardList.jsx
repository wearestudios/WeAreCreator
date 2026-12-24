// The console's one list.
//
// Every list here is something somebody picks from: one record per card, its
// name, two or three facts, and the thing to do about it. What this owns is
// everything that has to be the same on all of them: the row's id, its place
// in the keyboard order, the settle when the set changes, the skeleton, and
// how a picked card looks. What a card *says* is the screen's own, through
// `card(row, { selected, index })`.
//
// The same cards render at every width, so a phone never has less on a row
// than a laptop does, and an action is never off the right-hand edge.
import React from "react";

import { CALM, FOCUS } from "@/components/admin/console/tokens";
import { ADMIN_TABLE as IDS } from "@/constants/testIds";
import { settleDelay } from "@/lib/motion";

/**
 * Sort rows by one of the screen's sorts, stably and without mutating.
 *
 * `sorts` are `{ key, value(row) }`: a list sorts on the value, never on what
 * the card prints, or "9k" lands above "24k". Nullish sorts last in both
 * directions: a row with no value is not "the smallest", it is a row we know
 * nothing about.
 */
export function sortRows(rows, sorts, sort) {
    if (!sort?.key) return rows;
    const col = sorts.find((c) => c.key === sort.key);
    if (!col) return rows;
    const read = col.value || ((r) => r[col.key]);
    const dir = sort.dir === "desc" ? -1 : 1;
    return [...rows].sort((a, b) => {
        const x = read(a);
        const y = read(b);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
        return String(x).localeCompare(String(y), "en") * dir;
    });
}

export function CardList({
    rows,
    rowKey = (r, i) => r.id ?? r._id ?? i,
    rowTestId,
    card,
    // The `rowKey` of the row whose detail is open beside the list.
    selectedKey,
    // The row the keyboard is on, or -1.
    focused = -1,
    onFocus,
    onOpen,
    sort,
    loading = false,
    empty = null,
    testid = IDS.root,
    className = "grid gap-3",
    // From `useListState`: puts the page back where it was on the way back
    // from a record. It fires when the rows exist to scroll past.
    listRef,
    // What "the set was replaced" means here: a tab name, a query string. A
    // CSS animation fires when an element is created, and React reuses a row's
    // node, so without it a filter change swaps the words in cards that never
    // move.
    settleKey,
    // A mutation that failed puts its row back; this is what marks it.
    rowClass,
}) {
    if (loading) return <CardsSkeleton className={className} testid={testid} />;
    if (!rows.length && empty) return empty;

    // Identity *within* a set is preserved, so an optimistic patch updates a
    // card in place; changing the set remounts them and they settle.
    const stamp = [settleKey, sort?.key, sort?.dir].join("|");

    return (
        <ul ref={listRef} className={className} data-testid={testid}>
            {rows.map((row, index) => {
                const key = rowKey(row, index);
                const selected = selectedKey != null && key === selectedKey;
                return (
                    <li
                        key={`${stamp}:${key}`}
                        data-row-index={index}
                        style={settleDelay(index)}
                        data-testid={rowTestId ? rowTestId(row, index) : IDS.row(key)}
                        tabIndex={0}
                        aria-current={selected || undefined}
                        // A mouse press focuses too, and is not somebody
                        // walking the list with the keyboard.
                        onFocus={(e) => e.target.matches(":focus-visible") && onFocus?.(index)}
                        onClick={() => onOpen?.(index)}
                        onKeyDown={(e) => {
                            // Only the card's own keys: a button inside it
                            // answers for itself.
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                // The page's own Enter opens the focused row
                                // too, and one press is one opening.
                                e.stopPropagation();
                                onOpen?.(index);
                            }
                        }}
                        className={`weare-settle min-w-0 scroll-my-4 cursor-pointer overflow-hidden rounded-xl border ${CALM} ${FOCUS} ${rowClass?.(row) || ""} ${
                            focused === index && !selected ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : ""
                        } ${
                            selected
                                ? "border-foreground bg-foreground text-background"
                                : "border-border bg-card hover:border-input"
                        }`}
                    >
                        {card(row, { selected, index })}
                    </li>
                );
            })}
        </ul>
    );
}

/** Cards the height of the ones that are coming. */
function CardsSkeleton({ className, testid }) {
    return (
        <ul className={className} aria-hidden data-testid={testid ? `${testid}-skeleton` : undefined}>
            {Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className="h-24 rounded-xl border border-border bg-card" />
            ))}
        </ul>
    );
}

export default CardList;
