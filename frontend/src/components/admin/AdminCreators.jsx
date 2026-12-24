// The creator roster: everyone on the platform, whatever their verification
// status. The verification queue is a to-do list; this is the address book —
// you come here to look somebody up, not to act on them.
//
// **It was a grid of cards.** Cards are right when each item is a thing you
// look *at*, and wrong when they are rows you look *across*: you could not
// compare a follower count in card three with the one in card eleven, and a
// screen that fit nine cards fits about thirty rows. It is a table now, with
// the console's shared machinery behind it — sortable columns, a sticky
// header, a peek panel, keyboard navigation, and filters that survive a trip
// to a detail page.
//
// This screen is the reference implementation for the other list views: the
// shape here is the shape they take.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Plus, Search, SlidersHorizontal, Users } from "lucide-react";

import { notifyError } from "@/lib/feedback";
import { api } from "@/lib/api";
import { CITY_OPTIONS, CREATOR_TAXONOMY_TERMS } from "@/lib/taxonomy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    ADMIN_CREATE as CREATE_IDS,
    ADMIN_CREATORS as IDS,
    ADMIN_TABLE as TABLE_IDS,
} from "@/constants/testIds";
import { CreateCreatorDialog } from "./CreateDialogs";
import { FilterChips, ListEmptyState } from "@/components/data/DenseView";

import CardList, { sortRows } from "./console/CardList";
import { labelOf, optionsFor } from "@/lib/niches";
import SaveFilter from "./console/SaveFilter";
import { compact } from "./console/format";
import { CARD_GRID, FOCUS } from "./console/tokens";
import useListState from "./console/useListState";
import useTableKeys from "./console/useTableKeys";
import { FilterSelect, PageHead, SortSelect } from "./shared";
import { useLatest } from "@/lib/useLatest";

const PAGE_SIZE = 50;

const STATUS_OPTIONS = [
    { value: "verified", label: "Verified" },
    { value: "pending", label: "Pending" },
    { value: "rejected", label: "Rejected" },
];

// Drawn from the shared taxonomy rather than a hand-kept copy. The niche
// filter used to be food and nothing but food, so an admin could not filter
// for a fashion or gaming creator at all — the option did not exist.
const NICHE_OPTIONS = CREATOR_TAXONOMY_TERMS.map((n) => ({ value: n, label: n }));

const LANGUAGE_OPTIONS = optionsFor("languages").map(([value, label]) => ({ value, label }));
const AREA_OPTIONS = optionsFor("areas").map(([value, label]) => ({ value, label }));

// What the list can be put in order of. A sort reads the figure, never the
// words on the card: "9k" is not above "24k".
const SORTS = [
    { key: "name", header: "Name", sortable: true, value: (c) => c.name || "" },
    { key: "follower_count", header: "Most followers", sortable: true, dir: "desc", value: (c) => c.follower_count ?? null },
    { key: "campaigns_completed", header: "Most campaigns", sortable: true, dir: "desc", value: (c) => c.campaigns_completed ?? null },
    { key: "total_earned", header: "Most earned", sortable: true, dir: "desc", value: (c) => c.total_earned ?? null },
    { key: "base_rate", header: "Lowest rate", sortable: true, value: (c) => c.base_rate ?? null },
    { key: "created_at", header: "Newest", sortable: true, dir: "desc", value: (c) => new Date(c.created_at || 0).getTime() },
    { key: "reference", header: "ID", sortable: true, value: (r) => r.reference || "" },
];

/** One creator: who, how many campaigns, how many followers, what and where. */
function CreatorCard({ creator: c }) {
    const where = (c.tag_areas || []).slice(0, 1).map((a) => labelOf("areas", a))[0] || c.city;
    return (
        <div className="flex min-h-[13rem] flex-col p-[1.375rem] md:min-h-[15.25rem]">
            <div className="flex items-start justify-between gap-3">
                <Link
                    to={`/admin/creators/${c.user_id}`}
                    onClick={(e) => e.stopPropagation()}
                    data-testid={IDS.open(c.user_id)}
                    className={`app-figure line-clamp-2 min-w-0 break-words text-[1.625rem] leading-tight ${FOCUS}`}
                >
                    {c.name || "Unnamed"}
                </Link>
                <span className="flex-none pt-1 text-body">
                    {c.verification_status === "verified" ? (
                        `${c.campaigns_completed || 0} done`
                    ) : (
                        <span
                            data-testid={IDS.rowStatus(c.user_id)}
                            className={c.ageing ? "font-semibold" : "text-muted-foreground"}
                        >
                            {c.ageing ? "To verify" : c.verification_status === "rejected" ? "Rejected" : "Not finished"}
                        </span>
                    )}
                </span>
            </div>
            <div className="mt-auto pt-6">
                <p className="app-figure text-[2.75rem] leading-none">
                    {c.follower_count != null ? compact(c.follower_count) : "—"}
                </p>
                <p className="mt-2 truncate text-body-lg first-letter:uppercase">
                    {(c.niches || []).slice(0, 2).join(", ") || "No niche yet"}
                </p>
                <p className="truncate text-body-lg text-muted-foreground">{where || "No area yet"}</p>
            </div>
        </div>
    );
}

const DEFAULTS = {
    q: "",
    status: "",
    niche: "",
    // A campaign category, resolved server-side through
    // `CAMPAIGN_CATEGORY_SYNONYMS` — the bridge the analytics supply panel
    // counted with, so the link it offers lands on the people it counted.
    // Set by arriving from there; there is no control for it, because a
    // category is not how an admin thinks about a creator's own words.
    category: "",
    area: "",
    language: "",
    locality: "",
    page: 1,
    sort: { key: "name", dir: "asc" },
};

export default function AdminCreators() {
    const [creating, setCreating] = useState(false);
    const [data, setData] = useState(null);
    const [focused, setFocused] = useState(-1);
    const [more, setMore] = useState(false);
    const navigate = useNavigate();
    const { state, patch, reset, listRef, saved, save, apply } = useListState(
        "creators",
        DEFAULTS,
    );
    const { q, status, niche, category, area, language, locality, page, sort } = state;
    const [typed, setTyped] = useState(q);
    const location = useLocation();

    // A saved set arrives through the sidebar as router state rather than a
    // prop, because the sidebar has no way to reach into this screen.
    useEffect(() => {
        if (location.state?.savedFilter) apply(location.state.savedFilter);
    }, [location.state, apply]);

    // Typing shouldn't fire a request per keystroke.
    useEffect(() => {
        const t = setTimeout(() => {
            if (typed.trim() !== q) patch({ q: typed.trim(), page: 1 });
        }, 300);
        return () => clearTimeout(t);
    }, [typed, q, patch]);

    const ask = useLatest();
    const load = useCallback(async () => {
        const current = ask();
        setData(null);
        try {
            const { data: d } = await api.get("/admin/creators", {
                params: {
                    page,
                    page_size: PAGE_SIZE,
                    ...(q ? { q } : {}),
                    ...(status ? { verification_status: status } : {}),
                    ...(niche ? { niche } : {}),
                    ...(category ? { category } : {}),
                    ...(area ? { area } : {}),
                    ...(language ? { language } : {}),
                    ...(locality ? { locality } : {}),
                },
            });
            if (!current()) return;
            setData(d);
        } catch (e) {
            if (!current()) return;
            notifyError(e);
            setData({ creators: [], total: 0, pages: 0 });
        }
    }, [page, q, status, niche, category, area, language, locality, ask]);

    useEffect(() => {
        load();
    }, [load]);

    const raw = useMemo(() => data?.creators || [], [data]);

    const rows = useMemo(() => sortRows(raw, SORTS, sort), [raw, sort]);

    const open = useCallback(
        (i) => rows[i] && navigate(`/admin/creators/${rows[i].user_id}`),
        [rows, navigate],
    );

    useTableKeys({
        count: rows.length,
        focused,
        setFocused,
        onOpen: open,
        onEscape: () => setFocused(-1),
        enabled: true,
    });

    const filtered = Boolean(
        q || status || niche || category || area || language || locality,
    );
    // Only what is not already said by a pill in the header.
    const chips = [
        { key: "search", label: "Search", value: q, onRemove: () => { setTyped(""); patch({ q: "", page: 1 }); } },
        { key: "status", label: "Status", value: status, onRemove: () => patch({ status: "", page: 1 }) },
        { key: "category", label: "Category", value: category, onRemove: () => patch({ category: "", page: 1 }) },
        { key: "area", label: "City", value: area, onRemove: () => patch({ area: "", page: 1 }) },
    ];
    const hidden = chips.some((c) => c.value);

    const pages = data?.pages ?? 0;

    return (
        <section data-testid={IDS.section}>
            <PageHead title="Creators">
                <FilterSelect
                    label="Niche"
                    value={niche}
                    onChange={(v) => patch({ niche: v, page: 1 })}
                    options={NICHE_OPTIONS}
                    testid={IDS.filterNiche}
                />
                <FilterSelect
                    label="Language"
                    value={language}
                    onChange={(v) => patch({ language: v, page: 1 })}
                    options={LANGUAGE_OPTIONS}
                    testid={IDS.filterLanguage}
                />
                <FilterSelect
                    label="Area"
                    value={locality}
                    onChange={(v) => patch({ locality: v, page: 1 })}
                    options={AREA_OPTIONS}
                    testid={IDS.filterLocality}
                />
                <Button
                    variant="outline"
                    aria-expanded={more}
                    onClick={() => setMore((v) => !v)}
                    data-testid={IDS.more}
                >
                    <SlidersHorizontal className="h-4 w-4" />
                    Filters
                </Button>
                {/* This section is admin-only in the first place, so there is
                    no role check here to get wrong. */}
                <Button
                    variant="outline"
                    data-testid={CREATE_IDS.creatorOpen}
                    onClick={() => setCreating(true)}
                >
                    <Plus className="h-4 w-4" />
                    Add creator
                </Button>
                {data?.to_verify > 0 && (
                    <Button asChild variant="secondary">
                        <Link to="/admin/creator-reviews" data-testid={IDS.toVerify}>
                            {data.to_verify} to verify
                        </Link>
                    </Button>
                )}
            </PageHead>

            <CreateCreatorDialog
                open={creating}
                onOpenChange={setCreating}
                onCreated={() => load()}
            />

            {more && (
                <div
                    data-testid={TABLE_IDS.toolbar}
                    className="app-card mb-5 flex flex-wrap items-center gap-2 !p-3"
                >
                    <div className="relative min-w-[12rem] flex-1">
                        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={typed}
                            onChange={(e) => setTyped(e.target.value)}
                            placeholder="Name, handle, phone"
                            aria-label="Search creators"
                            data-testid={IDS.search}
                            className="pl-10"
                        />
                    </div>
                    <FilterSelect
                        dense
                        label="Any status"
                        value={status}
                        onChange={(v) => patch({ status: v, page: 1 })}
                        options={STATUS_OPTIONS}
                        testid={IDS.filterStatus}
                    />
                    <FilterSelect
                        dense
                        label="Any city"
                        value={area}
                        onChange={(v) => patch({ area: v, page: 1 })}
                        options={CITY_OPTIONS}
                        testid={IDS.filterArea}
                    />
                    <SortSelect sorts={SORTS} value={sort} onChange={(v) => patch({ sort: v })} testid={IDS.sort} />
                    <SaveFilter
                        onSave={save}
                        disabled={!filtered}
                        savedNames={saved.map((s) => s.name)}
                    />
                </div>
            )}

            {hidden && (
                <div className="mb-4">
                    <FilterChips
                        chips={chips}
                        onClearAll={() => {
                            setTyped("");
                            reset();
                        }}
                    />
                </div>
            )}

            <CardList
                card={(c) => <CreatorCard creator={c} />}
                className={CARD_GRID}
                rows={rows}
                rowKey={(c) => c.user_id}
                rowTestId={(c) => IDS.tile(c.user_id)}
                sort={sort}
                focused={focused}
                onFocus={setFocused}
                onOpen={open}
                loading={!data}
                listRef={listRef}
                testid={IDS.table}
                empty={
                    <ListEmptyState
                        Icon={Users}
                        testid={IDS.empty}
                        filtered={filtered}
                        emptyTitle="No creators yet"
                        emptyBody="Creators appear here as soon as they sign up."
                        filteredTitle="No creators match those filters."
                        filteredBody="Widen the search, or clear them to see the roster."
                        onClearFilters={() => {
                            setTyped("");
                            reset();
                        }}
                    />
                }
            />

            {pages > 1 && (
                <div
                    data-testid={IDS.pagination}
                    className={"mt-5 flex items-center justify-between text-body text-muted-foreground"}
                >
                    <span data-testid={IDS.pageLabel}>
                        Page {page} of {pages}
                    </span>
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            disabled={page <= 1}
                            onClick={() => patch({ page: page - 1 })}
                            data-testid={IDS.pagePrev}
                        >
                            Previous
                        </Button>
                        <Button
                            variant="outline"
                            disabled={page >= pages}
                            onClick={() => patch({ page: page + 1 })}
                            data-testid={IDS.pageNext}
                        >
                            Next
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
