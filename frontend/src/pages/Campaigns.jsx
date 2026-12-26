// The brief feed: a photograph each, what it pays and when on the picture.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Lock, Search, SlidersHorizontal, Sparkles } from "lucide-react";

import BarterLabel from "@/components/BarterLabel";
import BrandName from "@/components/BrandName";
import { DeliverableSummary } from "@/components/Deliverables";
import ShareButton from "@/components/ShareButton";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import BarterFeedToggle from "@/components/creator/BarterFeedToggle";
import CreatorPage, { ErrorNote } from "@/components/creator/CreatorPage";
import { FilterChips, ListEmptyState, ResultCount } from "@/components/data/DenseView";
import Settle from "@/components/motion/Settle";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { VISIBILITY } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError } from "@/lib/api";
import { categoryLabel } from "@/lib/categories";
import { formatCompensation } from "@/lib/compensation";
import { deliverablesText } from "@/lib/deliverables";
import { shareCode } from "@/lib/shareLink";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { isPrivate } from "@/lib/visibility";

const ANY = "__any__";

// Editorial budget buckets — always relevant regardless of live data.
// The words for the two enums the filters now cover. The API sends the raw
// value; a creator should not have to read "personal_table".
const TYPE_LABEL = {
    launch: "Launch",
    group_event: "Group event",
    personal_table: "Choose your time",
};
const COMPENSATION_LABEL = {
    fixed: "Fixed fee",
    negotiated: "Negotiable",
    travel: "Travel allowance",
    barter: "Barter",
};

const BUDGET_BUCKETS = [
    { value: ANY, label: "Any budget", min: null, max: null },
    { value: "u5", label: "Under ₹5,000", min: null, max: 4999 },
    { value: "5_15", label: "₹5k – ₹15k", min: 5000, max: 15000 },
    { value: "15_50", label: "₹15k – ₹50k", min: 15001, max: 50000 },
    { value: "50p", label: "₹50k+", min: 50001, max: null },
];

// "Most relevant" is the server ranking briefs against this creator's own
// profile — niches, city, neighbourhood. For a profile that matches nothing it
// degrades to newest-first, so the option is never worse than the old default.
const SORT_OPTIONS = [
    // Ranked on the brief's confirmed tags against what you post, then on
    // niche words, city and neighbourhood — "matches your niche" first.
    { value: "relevant", label: "Recommended" },
    { value: "newest", label: "Newest first" },
    { value: "budget_desc", label: "Highest budget" },
    { value: "budget_asc", label: "Lowest budget" },
];

const DAY = { day: "numeric", month: "short", year: undefined };

/** The day it happens, or how long there is. */
const whenOf = (c) => {
    if (c.event_date) return formatDate(c.event_date, DAY);
    if (c.end_date) return `Until ${formatDate(c.end_date, DAY)}`;
    return null;
};

const CampaignCard = ({ c, index, settleKey }) => (
    <Settle index={index} settleKey={settleKey} className="h-full">
        {/* An <article>, not a <Link>. The brand's name inside it is a link of
            its own, and an anchor inside an anchor is invalid markup. The card
            stays clickable edge to edge through the stretched overlay on the
            title: one hit area, two destinations. */}
        <article data-testid={`campaign-card-${c.id}`} className="group h-full">
            <BriefPhoto
                campaign={c}
                fee={formatCompensation(c).text}
                when={whenOf(c)}
                plainRatio="min-h-[12rem]"
                className="h-full"
            >
                <div className="flex flex-wrap items-center gap-2 empty:hidden">
                    <BarterLabel campaign={c} />
                    {/* Told only to people who can already see the brief: for a
                        creator that means they were invited. */}
                    {isPrivate(c) && (
                        <span
                            data-testid={VISIBILITY.badge(c.id)}
                            className="inline-flex items-center gap-1.5 rounded-chip bg-muted px-2.5 py-1 text-label text-foreground"
                        >
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Invite-only
                        </span>
                    )}
                    {c.status === "upcoming" && (
                        <span
                            data-testid={`status-tag-${c.status}`}
                            className="rounded-chip bg-muted px-2.5 py-1 text-label text-foreground"
                        >
                            Opens soon
                        </span>
                    )}
                </div>
                <h2 className="app-name mt-2">
                    <Link
                        to={`/campaigns/${c.id}`}
                        data-testid={`campaign-card-open-${c.id}`}
                        className="after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                    >
                        {c.title}
                    </Link>
                </h2>
                <DeliverableSummary campaign={c} className="mt-1 line-clamp-1 block text-meta" />
                <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-1.5 text-meta font-medium">
                        <BrandName brand={c} avatar={false} lift />
                        {c.area && <span className="min-w-0 truncate">in {c.area}</span>}
                    </span>
                    {/* A private brief has no public page, so a share button on
                        it would copy a dead link. Absent, not disabled. */}
                    {!isPrivate(c) && (
                        <ShareButton
                            code={shareCode(c)}
                            title={c.title}
                            summary={deliverablesText(c)}
                            variant="icon"
                            className="relative z-10"
                        />
                    )}
                </div>
            </BriefPhoto>
        </article>
    </Settle>
);

/** One tap, one filter. Black is on. */
const Pill = ({ on, onClick, testid, children }) => (
    <button
        type="button"
        aria-pressed={on}
        onClick={onClick}
        data-testid={testid}
        className={cn(
            "h-11 flex-none whitespace-nowrap rounded-control first-letter:uppercase px-5 text-body font-semibold transition-colors duration-150",
            on ? "bg-foreground text-background" : "bg-card shadow-card hover:bg-muted",
        )}
    >
        {children}
    </button>
);

/** One of the filters behind the button. */
const Choice = ({ name, value, onChange, any, options }) => (
    <Select value={value} onValueChange={onChange}>
        <SelectTrigger
            data-testid={`filter-${name}-trigger`}
            className="h-12 w-full rounded-control border-0 bg-muted px-5"
        >
            <SelectValue placeholder={any} />
        </SelectTrigger>
        <SelectContent>
            {any && (
                <SelectItem value={ANY} data-testid={`filter-${name}-any`}>
                    {any}
                </SelectItem>
            )}
            {options.map((o) => (
                <SelectItem value={o.value} key={o.value} data-testid={`filter-${name}-${o.value}`}>
                    {o.label}
                </SelectItem>
            ))}
        </SelectContent>
    </Select>
);

const plain = (values) => (values || []).map((v) => ({ value: v, label: v }));

export default function Campaigns() {
    const { user } = useAuth();
    // Bumped when the creator turns barter on or off, so the list and the
    // filter options are read again under the new setting.
    const [feedKey, setFeedKey] = useState(0);
    const [items, setItems] = useState(null);
    const [error, setError] = useState("");
    // Every filter starts at ANY: the page opens showing everything live and
    // the creator narrows from there, rather than being handed a slice
    // somebody else chose.
    const [city, setCity] = useState(ANY);
    const [area, setArea] = useState(ANY);
    const [category, setCategory] = useState(ANY);
    const [campaignType, setCampaignType] = useState(ANY);
    const [compensation, setCompensation] = useState(ANY);
    const [budget, setBudget] = useState(ANY);
    const [sort, setSort] = useState("relevant");
    // Only briefs whose confirmed niche is one of yours. The barter setting
    // below still applies on top — this narrows, it never widens.
    const [nicheOnly, setNicheOnly] = useState(false);
    // What to make is a row of pills; everything else is behind one button. A
    // filter removed is not a filter simplified, so all of them are there.
    const [showMore, setShowMore] = useState(false);
    const [q, setQ] = useState("");
    const [debouncedQ, setDebouncedQ] = useState("");
    const [filters, setFilters] = useState({
        cities: [],
        areas: [],
        categories: [],
        campaign_types: [],
        compensation_types: [],
    });
    const [total, setTotal] = useState(null);
    // Debounce keyword search input.
    useEffect(() => {
        const t = setTimeout(() => setDebouncedQ(q.trim()), 250);
        return () => clearTimeout(t);
    }, [q]);

    // Load filter options once.
    useEffect(() => {
        api.get("/campaigns/filters")
            .then(({ data }) => setFilters(data))
            .catch(() =>
                setFilters({
                    cities: [],
                    areas: [],
                    categories: [],
                    campaign_types: [],
                    compensation_types: [],
                }),
            );
    }, [feedKey]);

    // Load list whenever filters change.
    useEffect(() => {
        let cancelled = false;
        setItems(null);
        const params = {};
        if (city !== ANY) params.city = city;
        if (area !== ANY) params.area = area;
        if (category !== ANY) params.category = category;
        if (campaignType !== ANY) params.campaign_type = campaignType;
        if (compensation !== ANY) params.compensation_type = compensation;
        const bucket = BUDGET_BUCKETS.find((b) => b.value === budget);
        if (bucket && bucket.min !== null) params.budget_min = bucket.min;
        if (bucket && bucket.max !== null) params.budget_max = bucket.max;
        // "relevant" is the server's default, so it travels as an absence.
        if (sort && sort !== "relevant") params.sort = sort;
        if (debouncedQ) params.q = debouncedQ;
        if (nicheOnly) params.niche_match = true;
        api.get("/campaigns", { params })
            .then(({ data, headers }) => {
                if (cancelled) return;
                setItems(data);
                // The server says how many matched, which is not the same as
                // how many came back — the list is capped.
                const seen = Number(headers?.["x-total-count"]);
                setTotal(Number.isFinite(seen) ? seen : data.length);
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(formatApiError(err));
                    setItems([]);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [
        city,
        area,
        category,
        campaignType,
        compensation,
        budget,
        sort,
        debouncedQ,
        feedKey,
        nicheOnly,
    ]);

    const hasFilters =
        city !== ANY ||
        campaignType !== ANY ||
        compensation !== ANY ||
        area !== ANY ||
        category !== ANY ||
        budget !== ANY ||
        nicheOnly ||
        debouncedQ.length > 0;

    // **What "the set was replaced" means on this screen.** Every filter plus
    // the order, so the feed settles again when any of them moves. The
    // *debounced* query rather than the live one: a settle per keystroke is
    // the flicker this layer exists to remove.
    const settleStamp = [
        city,
        area,
        category,
        campaignType,
        compensation,
        budget,
        sort,
        debouncedQ,
        nicheOnly,
    ].join("|");

    // One chip per filter that is actually doing something. `sort` is left out
    // on purpose: it changes the order, not the set, so calling it a filter
    // would misdescribe what removing it does.
    const chips = [
        {
            key: "search",
            label: "Search",
            value: debouncedQ,
            onRemove: () => setQ(""),
        },
        {
            key: "city",
            label: "City",
            value: city === ANY ? "" : city,
            onRemove: () => setCity(ANY),
        },
        {
            key: "area",
            label: "Area",
            value: area === ANY ? "" : area,
            onRemove: () => setArea(ANY),
        },
        {
            key: "campaign_type",
            label: "Type",
            value: campaignType === ANY ? "" : TYPE_LABEL[campaignType] || campaignType,
            onRemove: () => setCampaignType(ANY),
        },
        {
            key: "compensation",
            label: "Compensation",
            value: compensation === ANY ? "" : COMPENSATION_LABEL[compensation] || compensation,
            onRemove: () => setCompensation(ANY),
        },
        {
            key: "category",
            label: "Category",
            value: category === ANY ? "" : categoryLabel(category),
            onRemove: () => setCategory(ANY),
        },
        {
            key: "budget",
            label: "Budget",
            value:
                budget === ANY
                    ? ""
                    : (BUDGET_BUCKETS.find((b) => b.value === budget) || {}).label || "",
            onRemove: () => setBudget(ANY),
        },
    ];

    const resetAll = () => {
        setCity(ANY);
        setCampaignType(ANY);
        setCompensation(ANY);
        setArea(ANY);
        setCategory(ANY);
        setBudget(ANY);
        setSort("relevant");
        setNicheOnly(false);
        setQ("");
    };

    const isCreator = user?.role === "creator";
    // The pills already say which category is on, so it gets no chip.
    const behind = chips.filter((c) => c.value && !["search", "category"].includes(c.key));

    return (
        <CreatorPage testid="campaigns-page">
            <h1 data-testid="campaigns-heading" className="app-title">
                {isCreator ? "Recommended campaigns" : "Live campaigns"}
            </h1>

            <div data-testid="campaigns-filters" className="mt-5 space-y-4">
                <div className="flex gap-3">
                    <div className="relative min-w-0 flex-1 md:max-w-md">
                        <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                        />
                        <Input
                            data-testid="filter-search-input"
                            aria-label="Search campaigns"
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder="Search campaigns"
                            className="h-[3.25rem] rounded-control border border-input bg-card pl-12 text-body"
                        />
                    </div>
                    <button
                        type="button"
                        data-testid="filter-more-toggle"
                        aria-expanded={showMore}
                        aria-label={showMore ? "Hide filters" : "More filters"}
                        onClick={() => setShowMore((v) => !v)}
                        className={cn(
                            "grid h-[3.25rem] w-[3.25rem] flex-none place-items-center rounded-control transition-colors duration-150",
                            showMore || behind.length > 0
                                ? "bg-foreground text-background"
                                : "bg-card shadow-card hover:bg-muted",
                        )}
                    >
                        <SlidersHorizontal aria-hidden="true" className="h-5 w-5" />
                    </button>
                </div>

                {/* Bleeds to the screen's edge on a phone, so a pill cut in half
                    says there are more of them. */}
                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                    <Pill
                        on={category === ANY && !nicheOnly}
                        testid="filter-category-any"
                        onClick={() => {
                            setCategory(ANY);
                            setNicheOnly(false);
                        }}
                    >
                        All
                    </Pill>
                    {isCreator && (
                        <Pill
                            on={nicheOnly}
                            testid="feed-niche-only"
                            onClick={() => setNicheOnly((v) => !v)}
                        >
                            Recommended
                        </Pill>
                    )}
                    {filters.categories.map((c) => (
                        <Pill
                            key={c}
                            on={category === c}
                            testid={`filter-category-${c}`}
                            onClick={() => setCategory(category === c ? ANY : c)}
                        >
                            {categoryLabel(c)}
                        </Pill>
                    ))}
                </div>

                {showMore && (
                    <div
                        data-testid="campaigns-filters-more"
                        className="rounded-xl bg-card p-5 shadow-card"
                    >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Choice
                                name="city"
                                value={city}
                                onChange={setCity}
                                any="Any city"
                                options={plain(filters.cities)}
                            />
                            <Choice
                                name="area"
                                value={area}
                                onChange={setArea}
                                any="Any area"
                                options={plain(filters.areas)}
                            />
                            <Choice
                                name="type"
                                value={campaignType}
                                onChange={setCampaignType}
                                any="Any type"
                                options={(filters.campaign_types || []).map((t) => ({
                                    value: t,
                                    label: TYPE_LABEL[t] || t,
                                }))}
                            />
                            <Choice
                                name="compensation"
                                value={compensation}
                                onChange={setCompensation}
                                any="Any compensation"
                                options={(filters.compensation_types || []).map((t) => ({
                                    value: t,
                                    label: COMPENSATION_LABEL[t] || t,
                                }))}
                            />
                            <Choice
                                name="budget"
                                value={budget}
                                onChange={setBudget}
                                options={BUDGET_BUCKETS}
                            />
                            <Choice
                                name="sort"
                                value={sort}
                                onChange={setSort}
                                options={SORT_OPTIONS}
                            />
                        </div>
                        {/* **Barter is opt-in for a creator's feed.** The switch
                            is here because this is where the choice is made; the
                            rule is the server's. Creators only: an admin
                            browsing the feed sees everything. */}
                        {isCreator && (
                            <BarterFeedToggle
                                className="mt-5"
                                onChanged={() => {
                                    setCompensation(ANY);
                                    setFeedKey((k) => k + 1);
                                }}
                            />
                        )}
                    </div>
                )}

                {hasFilters && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <FilterChips chips={behind} onClearAll={resetAll} />
                        {Array.isArray(items) && (
                            <ResultCount
                                shown={items.length}
                                // The server's count of what matched, which is
                                // not the same as what came back: the list is
                                // capped, and "40 of 137" is the honest way to
                                // say so.
                                total={total ?? undefined}
                                noun="brief"
                                testid="campaigns-count"
                                className="ml-auto"
                            />
                        )}
                    </div>
                )}
            </div>

            <section
                data-testid="campaigns-grid"
                className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
            >
                {items === null &&
                    Array.from({ length: 6 }, (_, i) => (
                        <Skeleton
                            key={i}
                            aria-hidden="true"
                            data-testid="campaigns-skeleton"
                            className="aspect-[5/4] rounded-xl"
                        />
                    ))}
                {Array.isArray(items) && items.length === 0 && !error && (
                    <div className="col-span-full">
                        <ListEmptyState
                            Icon={Sparkles}
                            testid="campaigns-empty"
                            filtered={hasFilters}
                            onClearFilters={resetAll}
                            emptyTitle="No live campaigns right now."
                            emptyBody="New campaigns appear here as soon as they go live."
                            filteredTitle="No matching campaigns."
                            filteredBody="Try a wider area or another type, or clear the filters."
                        />
                    </div>
                )}
                {Array.isArray(items) &&
                    items.map((c, i) => (
                        <CampaignCard c={c} key={c.id} index={i} settleKey={settleStamp} />
                    ))}
            </section>

            {error && (
                <div data-testid="campaigns-error" className="mt-4">
                    <ErrorNote>{error}</ErrorNote>
                </div>
            )}
        </CreatorPage>
    );
}
