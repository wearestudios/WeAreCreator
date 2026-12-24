// Every brand, as a wall of them: who is active, who is waiting on our check
// and who has gone quiet. A card opens the brand's own page, which is where its
// papers are and so where the verify and reject buttons are.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Building2, Plus, Search, SlidersHorizontal } from "lucide-react";

import { notifyError } from "@/lib/feedback";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    ADMIN_BRANDS as IDS,
    ADMIN_CREATE as CREATE_IDS,
    ADMIN_TABLE as TABLE_IDS,
} from "@/constants/testIds";
import { FilterChips, ListEmptyState } from "@/components/data/DenseView";

import { CreateBrandDialog } from "./CreateDialogs";
import DataTable, { sortRows } from "./console/DataTable";
import SaveFilter from "./console/SaveFilter";
import { Thumb } from "./console/ListDetail";
import { rupees } from "./console/format";
import { CARD_GRID, FOCUS } from "./console/tokens";
import useListState from "./console/useListState";
import useTableKeys from "./console/useTableKeys";
import { PageHead, PillTabs, SortSelect } from "./shared";

const toVerify = (b) => b.verification_state === "pending_verification";

const TABS = [
    { key: "active", label: "Active", match: (b) => b.verified && !b.quiet },
    { key: "verify", label: "To verify", match: toVerify },
    { key: "quiet", label: "Gone quiet", match: (b) => b.quiet },
];

const SORTS = [
    { key: "business_name", header: "Name", sortable: true, value: (b) => b.business_name || "" },
    { key: "active_campaign_count", header: "Most live", sortable: true, dir: "desc", value: (b) => b.active_campaign_count ?? null },
    { key: "to_collect", header: "Most to collect", sortable: true, dir: "desc", value: (b) => b.to_collect ?? null },
    { key: "total_spend", header: "Most spent", sortable: true, dir: "desc", value: (b) => b.total_spend ?? null },
    { key: "created_at", header: "Newest", sortable: true, dir: "desc", value: (b) => new Date(b.created_at || 0).getTime() },
    { key: "reference", header: "ID", sortable: true, value: (r) => r.reference || "" },
];

const DEFAULTS = { q: "", status: "active", sort: { key: "business_name", dir: "asc" } };

/** One brand: its latest picture, its name, what is live and what it owes. */
function BrandCard({ brand: b, onViewCampaigns }) {
    return (
        <div>
            <Thumb
                src={b.cover_image_url || b.logo_url}
                name={b.business_name}
                className="h-40 w-full rounded-t-xl text-[5rem] md:h-[11.875rem]"
            />
            <div className="p-[1.375rem]">
                <Link
                    to={`/admin/brands/${b.user_id}`}
                    onClick={(e) => e.stopPropagation()}
                    data-testid={IDS.open(b.user_id)}
                    className={`app-figure block truncate text-[1.625rem] leading-tight ${FOCUS}`}
                >
                    {b.business_name || "Unnamed brand"}
                </Link>
                <div className="mt-3 flex min-h-8 items-center justify-between gap-3">
                    {toVerify(b) ? (
                        <>
                            <span className="text-body text-muted-foreground">Papers sent</span>
                            <span className="text-body font-semibold">Check papers</span>
                        </>
                    ) : !b.verified ? (
                        <span data-testid={IDS.rowStatus(b.user_id)} className="text-body text-muted-foreground">
                            {b.verification_state === "rejected" ? "Sent back" : "No papers yet"}
                        </span>
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onViewCampaigns?.(b.user_id);
                                }}
                                data-testid={IDS.viewCampaigns(b.user_id)}
                                className={`h-8 rounded-pill bg-muted px-3 text-meta font-medium ${FOCUS}`}
                            >
                                {b.active_campaign_count || 0} live
                            </button>
                            <span data-testid={IDS.collect(b.user_id)} className="truncate text-body text-muted-foreground">
                                {b.to_collect > 0 ? `${rupees(b.to_collect)} to collect` : "Nothing owed"}
                            </span>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function AdminBrands({ onViewCampaigns, allAccess = true }) {
    const [creating, setCreating] = useState(false);
    const [data, setData] = useState(null);
    const [focused, setFocused] = useState(-1);
    const [more, setMore] = useState(false);
    const navigate = useNavigate();
    const { state, patch, reset, scrollRef, saved, save, apply } = useListState(
        "brands",
        DEFAULTS,
    );
    const { q, status, sort } = state;
    const [typed, setTyped] = useState(q);
    const location = useLocation();

    useEffect(() => {
        if (location.state?.savedFilter) apply(location.state.savedFilter);
    }, [location.state, apply]);

    useEffect(() => {
        const t = setTimeout(() => {
            if (typed.trim() !== q) patch({ q: typed.trim() });
        }, 250);
        return () => clearTimeout(t);
    }, [typed, q, patch]);

    const load = useCallback(async () => {
        setData(null);
        try {
            // /admin/brands carries the counts and spend; /admin/brands/pending
            // carries the rejection reasons. One merged list, one mental model.
            const { data: rows } = await api.get("/admin/brands");
            setData(rows);
        } catch (e) {
            notifyError(e);
            setData([]);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const filtered = Boolean(q || status);
    // A saved filter may hold one of the three old statuses.
    const tab = TABS.find((t) => t.key === status);

    const matched = useMemo(() => {
        const term = q.trim().toLowerCase();
        return (data || []).filter((b) => {
            if (tab && !tab.match(b)) return false;
            if (!term) return true;
            return [b.business_name, b.reference, b.email, b.phone]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(term));
        });
    }, [data, q, tab]);

    const rows = useMemo(() => sortRows(matched, SORTS, sort), [matched, sort]);

    const open = useCallback(
        (i) => rows[i] && navigate(`/admin/brands/${rows[i].user_id}`),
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

    const clearFilters = () => {
        setTyped("");
        reset();
        patch({ status: "" });
    };

    return (
        <section data-testid={IDS.section}>
            <PageHead title="Brands">
                <PillTabs
                    label="Brands by state"
                    value={status}
                    onChange={(key) => patch({ status: status === key ? "" : key })}
                    testid={IDS.tab}
                    tabs={TABS.map((t) => ({ ...t, count: data?.filter(t.match).length }))}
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
                {/* Only an admin: this makes a *verified* brand, which is a
                    statement about a check somebody made. The server holds
                    the line; the button is absent rather than refused. */}
                {allAccess && (
                    <Button
                        variant="outline"
                        data-testid={CREATE_IDS.brandOpen}
                        onClick={() => setCreating(true)}
                    >
                        <Plus className="h-4 w-4" />
                        Add brand
                    </Button>
                )}
            </PageHead>

            <CreateBrandDialog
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
                            data-testid={IDS.search}
                            placeholder="Business name, email or phone"
                            aria-label="Search brands"
                            className="pl-10"
                        />
                    </div>
                    <SortSelect sorts={SORTS} value={sort} onChange={(v) => patch({ sort: v })} testid={IDS.sort} />
                    <SaveFilter onSave={save} disabled={!filtered} savedNames={saved.map((x) => x.name)} />
                </div>
            )}

            {q && (
                <div className="mb-4">
                    <FilterChips
                        chips={[{ key: "search", label: "Search", value: q, onRemove: () => { setTyped(""); patch({ q: "" }); } }]}
                        onClearAll={clearFilters}
                    />
                </div>
            )}

            <DataTable
                card={(b) => <BrandCard brand={b} onViewCampaigns={onViewCampaigns} />}
                cardsClassName={CARD_GRID}
                rows={rows}
                rowKey={(b) => b.user_id}
                rowTestId={(b) => IDS.row(b.user_id)}
                sort={sort}
                onSortChange={(s) => patch({ sort: s })}
                focused={focused}
                onFocus={setFocused}
                onOpen={open}
                loading={!data}
                scrollRef={scrollRef}
                testid={IDS.list}
                empty={
                    <ListEmptyState
                        Icon={Building2}
                        testid={IDS.empty}
                        filtered={filtered}
                        onClearFilters={clearFilters}
                        emptyTitle="No brands yet."
                        emptyBody="Every business that signs up appears here with its verification state and what it has actually paid out."
                        filteredTitle="No brand matches that."
                        filteredBody="Clear the search, or look at all brands."
                    />
                }
            />
        </section>
    );
}
