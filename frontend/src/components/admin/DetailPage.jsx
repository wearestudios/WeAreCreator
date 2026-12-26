// The furniture every admin detail page shares.
//
// Four pages fetch one record by id and draw it. Without this they would each
// solve the same four things — the loading shape, the failure, the 404, and the
// way back — and would each solve them slightly differently, which is how a
// console starts feeling like four consoles.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronRight } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DetailHero, PersonHero } from "@/components/admin/console/ListDetail";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ADMIN_DETAIL as IDS, BREADCRUMBS } from "@/constants/testIds";

/**
 * Where you are, and every step back.
 *
 * The back link alone answers "how do I leave" but not "what am I inside" —
 * and a collaboration reached from a campaign reached from a brand is three
 * levels deep with nothing on screen saying so. Every crumb but the last is a
 * link, so any level can be jumped to directly.
 *
 * `crumbs` is [{ key, label, to? }]. The last one is the current page and is
 * never a link, even if it carries a `to`.
 */
export const Breadcrumbs = ({ crumbs }) => (
    <nav data-testid={BREADCRUMBS.nav} aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-label text-muted-foreground">
            {crumbs.filter(Boolean).map((c, i, all) => {
                const last = i === all.length - 1;
                return (
                    <li key={c.key} className="inline-flex min-w-0 items-center gap-1.5">
                        {i > 0 && (
                            <ChevronRight
                                aria-hidden="true"
                                className="h-3 w-3 flex-none opacity-50"
                            />
                        )}
                        {last || !c.to ? (
                            <span
                                data-testid={BREADCRUMBS.crumb(c.key)}
                                aria-current={last ? "page" : undefined}
                                className={
                                    "max-w-[14rem] truncate " + (last ? "text-foreground" : "")
                                }
                            >
                                {c.label}
                            </span>
                        ) : (
                            <Link
                                to={c.to}
                                data-testid={BREADCRUMBS.crumb(c.key)}
                                className="max-w-[14rem] truncate transition-colors duration-150 hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                            >
                                {c.label}
                            </Link>
                        )}
                    </li>
                );
            })}
        </ol>
    </nav>
);

/**
 * A titled block. The console is read by scanning for the section you want, so
 * every one of them carries the same eyebrow at the same size, and the count
 * sits in the header rather than being something you work out by counting rows.
 */
export const Section = ({ id, title, count, action, children, className = "" }) => (
    <section data-testid={IDS.section(id)} className={"min-w-0 " + className}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 className="app-name">
                {title}
                {typeof count === "number" && (
                    <span className="ml-2 tabular-nums text-muted-foreground">{count}</span>
                )}
            </h2>
            {action}
        </div>
        {/* Every panel on every detail page is boxed off here rather than at
         * the twenty-odd call sites. A detail page is several independent
         * endpoints stacked up — applicants, notes, performance, the audit
         * trail — and one of them returning a row nobody expected should cost
         * that panel, not the page. Doing it in the shared primitive is also
         * the only version that stays true: a panel added next month is
         * covered by using Section at all.
         *
         * The heading stays outside, so a broken panel still says which one. */}
        <ErrorBoundary variant="section" name={`detail-${id}`} label={`${title} couldn't load`}>
            <div className="mt-4">{children}</div>
        </ErrorBoundary>
    </section>
);

/** A label over a value. The unit of a detail page. */
export const Field = ({ label, children, testid, className = "" }) => (
    <div className={"min-w-0 " + className}>
        <dt className="text-label text-muted-foreground">{label}</dt>
        <dd data-testid={testid} className="mt-1.5 break-words text-meta">
            {children ?? "—"}
        </dd>
    </div>
);

/** A number worth its own box. */
export const Stat = ({ label, value, sub, testid, highlight }) => (
    <div
        data-testid={testid}
        className={
            "app-card flex min-w-0 flex-col " +
            (highlight ? "!bg-primary !text-primary-foreground" : "")
        }
    >
        <p className="text-body font-semibold">{label}</p>
        <p className="app-figure mt-auto break-words pt-4 text-[clamp(1.5rem,2.2vw,1.875rem)] leading-tight">
            {value}
        </p>
        {sub && <p className="mt-1 text-body">{sub}</p>}
    </div>
);

/**
 * The parts of a record somebody goes looking for, one at a time.
 *
 * `tabs` is [{ key, label, count?, node }]. A tab with no `node` is left out,
 * and only the open one is in the page, so a page is as long as what is being
 * read rather than as long as everything we hold.
 */
export function DetailTabs({ tabs, label, value, onChange, boxed = false }) {
    const shown = tabs.filter((t) => t && t.node);
    // The page holds which tab is open only where something outside the strip
    // opens one.
    const [own, setOwn] = useState(null);
    const open = value ?? own;
    const setOpen = onChange || setOwn;
    const current = shown.find((t) => t.key === open) || shown[0];
    if (!current) return null;
    return (
        <div className={boxed ? "min-w-0 rounded-xl border border-border bg-card" : "min-w-0"}>
            <div
                role="tablist"
                aria-label={label}
                className={`flex gap-6 overflow-x-auto border-b border-divider ${boxed ? "px-5" : ""}`}
            >
                {shown.map((t) => {
                    const on = t.key === current.key;
                    return (
                        <button
                            key={t.key}
                            type="button"
                            role="tab"
                            aria-selected={on}
                            data-testid={IDS.tab(t.key)}
                            onClick={() => setOpen(t.key)}
                            className={`relative h-12 flex-none whitespace-nowrap text-body transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                                on
                                    ? "font-semibold text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            {t.label}
                            {t.count != null && (
                                <span className="ml-1 tabular-nums">({t.count})</span>
                            )}
                            {on && (
                                <span
                                    aria-hidden
                                    className="absolute inset-x-0 bottom-0 h-[3px] bg-primary"
                                />
                            )}
                        </button>
                    );
                })}
            </div>
            <div
                role="tabpanel"
                aria-label={current.label}
                className={`space-y-8 ${boxed ? "p-5" : "pt-5"}`}
            >
                {current.node}
            </div>
        </div>
    );
}

/** What is done to a record now and then, behind one button. */
export function MoreMenu({ items, className }) {
    const shown = items.filter(Boolean);
    if (shown.length === 0) return null;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" data-testid={IDS.moreActions} className={className}>
                    More
                    <ChevronDown className="h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                className="min-w-[12rem] rounded-lg border-border bg-card p-2"
            >
                {shown.map(({ key, label, Icon, to, danger, ...rest }) => (
                    <DropdownMenuItem
                        key={key}
                        asChild={Boolean(to)}
                        data-testid={IDS.action(key)}
                        className={`gap-2.5 rounded-md px-3 py-2.5 text-body ${danger ? "text-destructive" : ""}`}
                        {...rest}
                    >
                        {to ? (
                            <Link to={to}>
                                {Icon && <Icon className="h-4 w-4" />}
                                {label}
                            </Link>
                        ) : (
                            <>
                                {Icon && <Icon className="h-4 w-4" />}
                                {label}
                            </>
                        )}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** A bordered surface. Cards on a dark ground are a hairline and a tint, never
 *  and the console's one soft shadow. */
export const Panel = ({ children, className = "", ...rest }) => (
    <div {...rest} className={"app-card " + className}>
        {children}
    </div>
);

/**
 * The shell: back link, title, and the three states before the content.
 *
 * `backTo` is a real link rather than history.back() — arriving from a pasted
 * URL has no history to go back to, and a dead button in that case is worse
 * than one that always goes to the list.
 */
const HERO_COLUMNS = {
    two: "lg:grid-cols-[minmax(0,1.82fr)_minmax(0,1fr)]",
    three: "lg:grid-cols-[minmax(0,1.9fr)_minmax(0,0.9fr)_minmax(0,1fr)]",
    person: "lg:grid-cols-[minmax(0,1.34fr)_minmax(0,1.56fr)_minmax(0,1fr)]",
};

const CARD_COLUMNS = "grid items-start gap-4 xl:grid-cols-[19rem_minmax(0,1fr)]";

export function DetailShell({
    backTo,
    backLabel,
    crumbs,
    kicker,
    title,
    // A mark beside the name — a brand's logo, a creator's photo. Optional, and
    // sized so its absence changes nothing: the fallback monogram occupies the
    // same box, so a record with no picture does not lay out differently.
    avatar,
    // A page that opens on a picture: `{ src, over }`, with the page's name
    // set over it, `tiles` beside it and `side` after them. A person
    // has no picture to open on: `hero.person` is their name card instead.
    hero,
    // A record drawn as one tall card down the left, with everything else
    // beside it. The card carries the page's name and its actions.
    card,
    wide,
    tiles,
    side,
    subtitle,
    aside,
    loading,
    error,
    notFound,
    notFoundMessage,
    testid,
    children,
}) {
    return (
        <div data-testid={testid} className="min-w-0">
            {/* Both, and they do different jobs: the crumbs say what you are
                inside, the back link is the one-tap way out on a phone where
                a crumb is a small target. */}
            {crumbs && (
                <div className="hidden pb-4 md:block">
                    <Breadcrumbs crumbs={crumbs} />
                </div>
            )}
            <Link
                to={backTo}
                data-testid={IDS.back}
                className={
                    "inline-flex min-h-[2.75rem] items-center gap-1.5 text-label text-muted-foreground transition-colors duration-150 hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:min-h-0 " +
                    (crumbs ? "md:hidden" : "")
                }
            >
                <ArrowLeft className="h-3.5 w-3.5" />
                {backLabel}
            </Link>

            {loading ? (
                // Shaped like the header it replaces, so nothing moves when the
                // record arrives.
                <div data-testid={IDS.skeleton} aria-hidden="true">
                    {wide ? (
                        <div className={CARD_COLUMNS}>
                            <Skeleton className="h-[44rem] rounded-xl" />
                            <div className="space-y-4">
                                <Skeleton className="h-[4.25rem] rounded-xl" />
                                <Skeleton className="h-[36rem] rounded-xl" />
                            </div>
                        </div>
                    ) : hero ? (
                        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.82fr)_minmax(0,1fr)]">
                            <Skeleton className="h-[16.25rem] rounded-xl lg:h-[20.625rem]" />
                            <div className="grid grid-cols-2 gap-4">
                                <Skeleton className="col-span-2 min-h-[8rem] rounded-xl" />
                                <Skeleton className="min-h-[8rem] rounded-xl" />
                                <Skeleton className="min-h-[8rem] rounded-xl" />
                            </div>
                        </div>
                    ) : (
                        <Skeleton className="h-12 w-2/3 max-w-md rounded-lg" />
                    )}
                    {!wide && <Skeleton className="mt-5 h-64 rounded-xl" />}
                </div>
            ) : notFound ? (
                <div
                    data-testid={IDS.notFound}
                    className="mt-10 rounded-md border border-border bg-card px-6 py-12"
                >
                    <p className="font-bold text-h3">Not found</p>
                    <p className="mt-3 max-w-md text-body leading-relaxed text-muted-foreground">
                        {notFoundMessage ||
                            "This record doesn't exist, or it was removed."}
                    </p>
                    <Link to={backTo} className="mt-6 inline-block">
                        <Button variant="outline">{backLabel}</Button>
                    </Link>
                </div>
            ) : error ? (
                <div
                    data-testid={IDS.error}
                    className="mt-10 rounded-md border border-destructive/30 bg-destructive/10 px-6 py-8"
                >
                    <p className="text-meta text-destructive">{error}</p>
                </div>
            ) : card ? (
                <div className={CARD_COLUMNS}>
                    {card}
                    <div className="min-w-0 space-y-4">{children}</div>
                </div>
            ) : (
                <>
                    {hero ? (
                        <>
                            <div
                                className={`grid gap-4 ${HERO_COLUMNS[hero.person ? "person" : side ? "three" : "two"]}`}
                            >
                                {hero.person ? (
                                    <PersonHero
                                        testid={IDS.title}
                                        title={title}
                                        actions={aside}
                                        {...hero.person}
                                    />
                                ) : (
                                    <DetailHero
                                        as="h1"
                                        testid={IDS.title}
                                        src={hero.src}
                                        over={hero.over}
                                        badge={hero.badge}
                                        line={hero.line}
                                        title={title}
                                        className="rounded-xl lg:min-h-[20.625rem]"
                                    />
                                )}
                                {tiles && (
                                    <div
                                        className={`grid min-w-0 grid-cols-2 gap-4 ${side && !hero.person ? "lg:grid-cols-1" : ""}`}
                                    >
                                        {tiles}
                                    </div>
                                )}
                                {side}
                            </div>
                            {(subtitle || (aside && !hero.person)) && (
                                <div className="mt-4 flex flex-wrap items-center gap-2">
                                    {!hero.person && aside}
                                    {subtitle}
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                            <div className="min-w-0">
                                {kicker && (
                                    <p className="text-meta text-muted-foreground">{kicker}</p>
                                )}
                                <div className="mt-1 flex items-center gap-4">
                                    {avatar}
                                    <h1 data-testid={IDS.title} className="app-title min-w-0">
                                        {title}
                                    </h1>
                                </div>
                                {subtitle && (
                                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-body text-muted-foreground">
                                        {subtitle}
                                    </div>
                                )}
                            </div>
                            {aside && (
                                <div className="flex flex-wrap items-center gap-2">{aside}</div>
                            )}
                        </div>
                    )}
                    <div className="mt-5 space-y-8">{children}</div>
                </>
            )}
        </div>
    );
}

/**
 * The audit trail, drawn the same way on all four pages.
 *
 * `before`/`after` are rendered only where they differ — an entry that lists
 * every field of a record, unchanged ones included, is how a log becomes
 * something nobody reads.
 */
export const AuditTrail = ({ rows, emptyMessage, formatWhen }) => {
    if (!rows) return null;
    if (rows.length === 0) {
        return (
            <p
                data-testid={IDS.timelineEmpty}
                className="rounded-md border border-border bg-card px-6 py-8 text-meta text-muted-foreground"
            >
                {emptyMessage || "No activity yet."}
            </p>
        );
    }
    return (
        <ol
            data-testid={IDS.timeline}
            className="divide-y divide-divider rounded-md border border-border bg-card"
        >
            {rows.map((e) => (
                <li
                    key={e.id}
                    data-testid={IDS.auditRow(e.id)}
                    className="flex flex-col gap-1.5 px-5 py-4 md:flex-row md:items-baseline md:gap-6"
                >
                    <span className="w-40 flex-none text-meta text-muted-foreground">
                        {formatWhen(e.created_at)}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="text-meta text-foreground">{e.action}</span>
                        {e.note && (
                            <span
                                title={e.note}
                                className="mt-1 block line-clamp-2 text-body leading-relaxed text-muted-foreground"
                            >
                                {e.note}
                            </span>
                        )}
                    </span>
                    <span className="flex-none text-meta text-muted-foreground">
                        {e.actor_name || "—"}
                        {e.actor_role ? ` · ${e.actor_role}` : ""}
                    </span>
                </li>
            ))}
        </ol>
    );
};
