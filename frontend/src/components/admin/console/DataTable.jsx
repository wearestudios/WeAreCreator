// The console's one table.
//
// Every list view — creators, campaigns, brands, collaborations, audit — was a
// grid of cards. Cards are right when each item is a thing you look *at* and
// wrong when they are rows you look *across*: you cannot compare a follower
// count in card three with the one in card eleven, and a screen that fits nine
// cards fits about thirty rows.
//
// What a table has to get right to be worth it:
//
//   - **Sortable columns**, because the first thing anybody does with a list
//     of forty is ask which is the biggest or the oldest.
//   - **A sticky header**, because a column you have scrolled past is a column
//     you are guessing at.
//   - **Right-aligned numerics, tabular figures**, because digits that do not
//     line up cannot be compared down a column, which is the whole point.
//   - **A fixed row height** (44px), so the eye tracks a rhythm down the left
//     edge — and so virtualisation needs no measurement.
//   - **A visible focused row**, because the keyboard flow is half the point
//     and focus you cannot see is focus you do not trust.
//
// **Virtualised past a threshold, and not before.** Windowing forty rows costs
// more than it saves and breaks ⌘F; past a few hundred it is the difference
// between a list that scrolls and one that stutters. The switch is automatic
// so no call site has to decide.
//
// **Below `md` it is not a table at all.** A table earns its keep by letting
// you read *across* — and on a 390px screen there is no across: six columns
// become two, and the rest, including every action, sit behind a sideways
// scroll nobody finds. Measured on the action queue, whose entire purpose is
// the approve/reject pair: both were off-screen.
//
// So the phone gets a stacked list of the same rows — identity, then the two
// or three facts worth carrying, then the actions — and the table appears at
// `md`. Which fact goes where is the call site's decision, declared per column
// as `mobile: "primary" | "meta" | "trailing" | "action"`. A column with no
// hint is desktop-only, which is the honest default: most of them are there to
// be compared, and comparison is the thing a phone cannot do.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

import {
    CALM,
    DENSITY,
    FOCUS,
    PANEL,
    ROW_H,
    ROW_PX,
    TEXT,
} from "@/components/admin/console/tokens";
import { useDensity } from "@/components/admin/console/density";
import { ADMIN_TABLE as IDS } from "@/constants/testIds";
import useWide from "@/lib/useWide";
import { settleDelay } from "@/lib/motion";

/** Rows past which the body is windowed. Below it, everything is in the DOM. */
const VIRTUALISE_ABOVE = 150;

// Where the table starts, and whether there is room for one. Both live in
// `lib/useWide.js` now — the application process flow asks the same question
// on the creator's dashboard, and a component there importing out of the
// console kit would be a dependency in the wrong direction.
/** Rows rendered beyond the viewport, so a fast scroll does not show gaps. */
const OVERSCAN = 8;

/**
 * A column.
 *
 * @typedef {object} Column
 * @property {string}   key     unique, and the sort key
 * @property {string}   header  the column label
 * @property {Function} cell    (row) => node
 * @property {boolean} [numeric] right-align and use tabular figures
 * @property {boolean} [sortable]
 * @property {Function} [value] (row) => comparable, for sorting
 * @property {string}  [width]  a Tailwind width, for columns that must not flex
 * @property {boolean} [hideBelow] hide under `lg` — secondary columns
 * @property {string}  [mobile] where the phone puts it: "primary" | "meta" |
 *   "trailing" | "action". Unset means desktop-only.
 * @property {Function} [mobileCell] (row) => node, when the phone has room to
 *   say something the column's width could not — an escape hatch, used once.
 */

function SortIcon({ dir }) {
    const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
    return (
        <Icon
            className={`h-3 w-3 shrink-0 ${dir ? "text-primary-ink" : "text-muted-foreground/50"}`}
        />
    );
}

/**
 * Sort rows by a column, stably and without mutating the input.
 *
 * Nullish sorts last in both directions — a row with no value is not "the
 * smallest", it is a row we know nothing about, and burying it under the real
 * data in both orders is the honest placement.
 */
export function sortRows(rows, columns, sort) {
    if (!sort?.key) return rows;
    const col = columns.find((c) => c.key === sort.key);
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

export function DataTable({
    columns,
    rows,
    rowKey = (r, i) => r.id ?? r._id ?? i,
    // A screen that already had a row id keeps it. The card grids each had
    // one, and "the element for creator X on the creator list" is a promise a
    // test id makes — changing the layout is not a reason to break it.
    rowTestId,
    sort,
    onSortChange,
    focused = -1,
    onFocus,
    onOpen,
    loading = false,
    empty = null,
    testid = IDS.root,
    maxHeight = "max-h-[calc(100vh-16rem)]",
    // **A floor, under which the table scrolls sideways rather than squashing.**
    // `table-fixed` honours the sized columns first, so on a 390px screen the
    // numerics took everything and the name column collapsed to nothing —
    // measured: the creator list showed two overlapping headers and no names.
    // With a minimum the container scrolls instead, which is the same thing
    // `ScrollTable` does elsewhere in the app, and the identity column is
    // leftmost so it is what you see before scrolling.
    minWidth = "min-w-[52rem]",
    scrollRef,
    // **What "the set was replaced" means for this list.** A caller passes
    // whatever its filters amount to — a tab name, a query string — and the
    // rows settle again when it changes. Without it the rows would animate on
    // first mount only: React reuses a row's DOM node across a re-render, and
    // a CSS animation fires when an element is created, so a filter change
    // would silently swap the contents of rows that never move.
    settleKey,
    // **A card per row, at every width.** `(row, { selected }) => node`. For a
    // list somebody picks from rather than reads across: the row keeps its id,
    // its place in the keyboard order and its settle, and the columns are left
    // to say how the list sorts.
    card,
    // The `rowKey` of the row whose detail is open beside a list of cards.
    selectedKey,
    cardsClassName = "grid gap-3",
    // **Per-row state the table itself knows nothing about.** Used for the
    // rollback flash: a mutation that failed puts its row back, and a row
    // silently reappearing is a decision somebody believes they made. One
    // function rather than a `failed` set, so the next thing that needs to
    // mark a row does not add a second prop.
    rowClass,
}) {
    const localRef = useRef(null);
    const bodyRef = scrollRef || localRef;
    const [range, setRange] = useState({ start: 0, end: 60 });
    const wide = useWide();
    // **The row height is the stylesheet's, read off the element.** It is
    // `--row-h` — 70px comfortable, 42px compact — and the windowing below
    // multiplies by it, so a second copy of the number here would be wrong
    // the moment somebody retuned the CSS. Re-read when the density changes.
    const { density } = useDensity();
    const [rowPx, setRowPx] = useState(ROW_PX);
    useLayoutEffect(() => {
        const el = bodyRef.current;
        if (!el) return;
        const read = parseFloat(window.getComputedStyle(el).getPropertyValue("--row-h"));
        if (read > 0) setRowPx(read);
    }, [density, bodyRef, wide]);

    // **Windowing is a desktop-only concern here**, because the phone list is
    // not its own scroll container — the page scrolls, which is what a phone
    // expects, and a fixed-height box inside a short viewport is worse than
    // the problem it solves. The lists that can get long are paginated at 50
    // or capped at 200 anyway.
    const virtual = wide && rows.length > VIRTUALISE_ABOVE;

    // **Never on a windowed table.** Rows mount as you scroll into them, so a
    // settle there is not content arriving — it is every row fading in under
    // the reader's eye as they move, which is the "popping in" this whole
    // layer exists to remove. Past 150 rows the list is a data set being
    // scanned rather than a screen being read.
    const settles = !virtual;
    // Row identity *within* a set is preserved, so an optimistic patch
    // updates a row in place; changing the set remounts them and they settle.
    const stamp = settles
        ? [settleKey, sort?.key, sort?.dir].join("|")
        : "";

    const recompute = useCallback(() => {
        const el = bodyRef.current;
        if (!el || !virtual) return;
        const start = Math.max(0, Math.floor(el.scrollTop / rowPx) - OVERSCAN);
        const visible = Math.ceil(el.clientHeight / rowPx) + OVERSCAN * 2;
        setRange({ start, end: Math.min(rows.length, start + visible) });
    }, [bodyRef, virtual, rows.length, rowPx]);

    useEffect(() => {
        if (!virtual) return undefined;
        recompute();
        const el = bodyRef.current;
        if (!el) return undefined;
        el.addEventListener("scroll", recompute, { passive: true });
        window.addEventListener("resize", recompute);
        return () => {
            el.removeEventListener("scroll", recompute);
            window.removeEventListener("resize", recompute);
        };
    }, [virtual, recompute, bodyRef]);

    const slice = useMemo(
        () => (virtual ? rows.slice(range.start, range.end) : rows),
        [virtual, rows, range.start, range.end],
    );
    const padTop = virtual ? range.start * rowPx : 0;
    const padBottom = virtual ? Math.max(0, (rows.length - range.end) * rowPx) : 0;

    const toggleSort = (col) => {
        if (!col.sortable || !onSortChange) return;
        onSortChange(
            sort?.key === col.key
                ? { key: col.key, dir: sort.dir === "asc" ? "desc" : "asc" }
                : // First click on a numeric column sorts biggest-first, which
                  // is what somebody asking "who is the biggest" wants; text
                  // starts A–Z.
                  { key: col.key, dir: col.numeric ? "desc" : "asc" },
        );
    };

    if (loading && card) return <CardsSkeleton className={cardsClassName} testid={testid} />;
    if (loading) return <TableSkeleton columns={columns} testid={testid} wide={wide} />;
    if (!rows.length && empty) return empty;

    if (card) {
        return (
            <ul className={cardsClassName} data-testid={testid}>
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
                            onFocus={() => onFocus?.(index)}
                            onClick={() => onOpen?.(index)}
                            onKeyDown={(e) => {
                                // Only the card's own keys: a button inside
                                // it answers for itself.
                                if (e.target !== e.currentTarget) return;
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    onOpen?.(index);
                                }
                            }}
                            className={`weare-settle min-w-0 cursor-pointer overflow-hidden rounded-xl border ${CALM} ${FOCUS} ${rowClass?.(row) || ""} ${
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

    if (!wide) {
        return (
            <MobileList
                columns={columns}
                rows={rows}
                rowKey={rowKey}
                rowTestId={rowTestId}
                focused={focused}
                onFocus={onFocus}
                onOpen={onOpen}
                testid={testid}
                stamp={stamp}
                rowClass={rowClass}
            />
        );
    }

    return (
        <div className={`${PANEL} overflow-hidden`} data-testid={testid}>
            <div ref={bodyRef} className={`overflow-auto ${maxHeight}`}>
                {/* **`table-fixed`, not auto.** With auto layout a cell's
                    `truncate` does nothing — the table just grows to fit the
                    longest string, and the columns on the right go off the
                    edge. Measured on the action queue: the decision column,
                    which is the only reason that screen exists, was scrolled
                    out of sight. Fixed layout gives the sized columns their
                    width and splits the rest evenly, so a long title
                    ellipsises instead of pushing the buttons away. */}
                <table className={`w-full table-fixed border-collapse text-left ${minWidth}`}>
                    <thead className="sticky top-0 z-10 bg-card">
                        <tr className="border-b border-border">
                            {columns.map((col) => (
                                <th
                                    key={col.key}
                                    scope="col"
                                    // On the header cell, where ARIA allows
                                    // it: a `button` has no sort state, and a
                                    // screen reader reads it off the column.
                                    aria-sort={
                                        !col.sortable
                                            ? undefined
                                            : sort?.key === col.key
                                              ? sort.dir === "asc"
                                                  ? "ascending"
                                                  : "descending"
                                              : "none"
                                    }
                                    // A screen whose sort control already had an
                                    // id keeps it: the control moved into the
                                    // header, it did not stop existing.
                                    data-testid={col.testid || IDS.header(col.key)}
                                    className={`${DENSITY.row} text-label text-muted-foreground ${
                                        col.numeric ? "text-right" : "text-left"
                                    } ${col.width || ""} ${col.hideBelow ? "hidden lg:table-cell" : ""}`}
                                >
                                    {col.sortable ? (
                                        <button
                                            type="button"
                                            onClick={() => toggleSort(col)}
                                            // The case and tracking are repeated
                                            // here rather than inherited from the
                                            // `th`: the UA stylesheet sets
                                            // `text-transform: none` on a button,
                                            // which won — measured as a header row
                                            // where the sortable columns read
                                            // "Followers" and the rest "NICHES".
                                            className={`inline-flex items-center gap-1.5 rounded ${CALM} hover:text-foreground ${FOCUS} ${
                                                col.numeric ? "flex-row-reverse" : ""
                                            }`}
                                        >
                                            {col.header}
                                            <SortIcon
                                                dir={sort?.key === col.key ? sort.dir : null}
                                            />
                                        </button>
                                    ) : (
                                        col.header
                                    )}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {padTop > 0 && (
                            <tr aria-hidden style={{ height: padTop }}>
                                <td colSpan={columns.length} />
                            </tr>
                        )}
                        {slice.map((row, i) => {
                            const index = (virtual ? range.start : 0) + i;
                            const isFocused = index === focused;
                            return (
                                <tr
                                    key={`${stamp}:${rowKey(row, index)}`}
                                    data-row-index={index}
                                    style={settles ? settleDelay(i) : undefined}
                                    data-testid={
                                        rowTestId
                                            ? rowTestId(row, index)
                                            : IDS.row(rowKey(row, index))
                                    }
                                    tabIndex={0}
                                    onFocus={() => onFocus?.(index)}
                                    onClick={() => onOpen?.(index)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            onOpen?.(index);
                                        }
                                    }}
                                    className={`${settles ? "weare-settle " : ""}${ROW_H} cursor-pointer border-b border-divider ${CALM} ${FOCUS} ${rowClass?.(row) || ""} ${
                                        isFocused
                                            ? // The focused row is a left rule
                                              // plus a lift in the surface, not
                                              // a colour — it has to be legible
                                              // beside a status colour without
                                              // competing with it.
                                              "bg-tint/[0.06] shadow-[inset_2px_0_0_0_hsl(var(--primary))]"
                                            : "hover:bg-tint/[0.03]"
                                    }`}
                                >
                                    {columns.map((col) => (
                                        <td
                                            key={col.key}
                                            // `overflow-hidden` so a cell that
                                            // overruns is clipped at its own
                                            // edge rather than printed over the
                                            // next column — measured on the
                                            // queue, where a brand name ran
                                            // into the state beside it.
                                            className={`${DENSITY.cell} ${TEXT.body} overflow-hidden align-middle ${
                                                col.numeric
                                                    ? "text-right tabular-nums"
                                                    : "text-left"
                                            } ${col.hideBelow ? "hidden lg:table-cell" : ""}`}
                                        >
                                            {col.cell(row, index)}
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                        {padBottom > 0 && (
                            <tr aria-hidden style={{ height: padBottom }}>
                                <td colSpan={columns.length} />
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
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

/** The columns a phone shows, in the three places it has for them. */
const pick = (columns, where) => columns.filter((c) => c.mobile === where);

/**
 * The same rows, stacked.
 *
 * One row is two lines and its actions: what it is, what you need to know
 * about it, and what you can do — in that order, because on a phone you are
 * checking one thing rather than comparing forty. Tapping it opens the same
 * peek panel the table's row does.
 */
function MobileList({
    columns, rows, rowKey, rowTestId, focused, onFocus, onOpen, testid, stamp = "",
    rowClass,
}) {
    const primary = pick(columns, "primary");
    const meta = pick(columns, "meta");
    const trailing = pick(columns, "trailing");
    const actions = pick(columns, "action");

    return (
        <ul className={`${PANEL} divide-y divide-divider`} data-testid={testid}>
            {rows.map((row, index) => (
                <li
                    key={`${stamp}:${rowKey(row, index)}`}
                    data-row-index={index}
                    style={settleDelay(index)}
                    data-testid={rowTestId ? rowTestId(row, index) : IDS.row(rowKey(row, index))}
                    tabIndex={0}
                    onFocus={() => onFocus?.(index)}
                    onClick={() => onOpen?.(index)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onOpen?.(index);
                        }
                    }}
                    className={`weare-settle flex items-start gap-3 ${DENSITY.cell} ${CALM} ${FOCUS} ${rowClass?.(row) || ""} ${
                        index === focused ? "bg-tint/[0.06]" : ""
                    }`}
                >
                    <div className="min-w-0 flex-1">
                        <div className={`flex min-w-0 items-center gap-2 ${TEXT.body}`}>
                            {primary.map((col) => (
                                <React.Fragment key={col.key}>{col.cell(row, index)}</React.Fragment>
                            ))}
                        </div>
                        {meta.length > 0 && (
                            <div className={`mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 ${TEXT.meta} text-muted-foreground`}>
                                {meta.map((col) => {
                                    // A column that renders nothing for this
                                    // row leaves no gap: the queue's state is
                                    // absent on a payout, and an empty span
                                    // between two dots reads as missing data.
                                    const render = col.mobileCell || col.cell;
                                    const node = render(row, index);
                                    if (node == null || node === false) return null;
                                    return (
                                        <span key={col.key} className="min-w-0 max-w-full truncate">
                                            {node}
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {trailing.map((col) => (
                            <span key={col.key} className={`${TEXT.body} tabular-nums`}>
                                {col.cell(row, index)}
                            </span>
                        ))}
                        {actions.map((col) => (
                            <React.Fragment key={col.key}>{col.cell(row, index)}</React.Fragment>
                        ))}
                    </div>
                </li>
            ))}
        </ul>
    );
}

/**
 * The loading state: the table's own shape.
 *
 * Same columns, same row height, same header — so the swap when data arrives
 * costs no layout shift and the eye is already where the first row will be.
 */
export function TableSkeleton({ columns, rows = 10, testid, wide = true, minWidth = "min-w-[52rem]" }) {
    if (!wide) {
        // Two lines and a value on the right, which is the mobile row.
        return (
            <ul
                className={`${PANEL} divide-y divide-divider`}
                aria-hidden
                data-testid={testid ? `${testid}-skeleton` : undefined}
            >
                {Array.from({ length: rows }).map((_, r) => (
                    <li key={r} className={`flex items-start gap-3 ${DENSITY.cell}`}>
                        <div className="min-w-0 flex-1">
                            <div className="h-3.5 w-2/5 rounded bg-muted" />
                            <div className="mt-2 h-3 w-3/5 rounded bg-muted" />
                        </div>
                        <div className="h-3.5 w-12 shrink-0 rounded bg-muted" />
                    </li>
                ))}
            </ul>
        );
    }
    return (
        <div className={`${PANEL} overflow-hidden`} data-testid={testid ? `${testid}-skeleton` : undefined}>
            {/* The same overflow container, the same `table-fixed`, the same
                minimum width. A skeleton whose shape differs from the table it
                stands in for is a layout shift with extra steps. */}
            <div className="overflow-hidden">
            <table className={`w-full table-fixed border-collapse ${minWidth}`}>
                <thead className="bg-card">
                    <tr className="border-b border-border">
                        {columns.map((col) => (
                            <th
                                key={col.key}
                                className={`${DENSITY.row} text-left text-label text-muted-foreground ${
                                    col.hideBelow ? "hidden lg:table-cell" : ""
                                }`}
                            >
                                {col.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody aria-hidden>
                    {Array.from({ length: rows }).map((_, r) => (
                        <tr key={r} className={`${ROW_H} border-b border-divider`}>
                            {columns.map((col) => (
                                <td key={col.key} className={`${DENSITY.cell} ${col.hideBelow ? "hidden lg:table-cell" : ""}`}>
                                    <div
                                        className={`h-3 rounded bg-muted ${
                                            col.numeric ? "ml-auto w-12" : "w-3/4"
                                        }`}
                                    />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
            </div>
        </div>
    );
}

export default DataTable;
