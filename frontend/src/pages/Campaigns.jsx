import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    MapPin,
    IndianRupee,
    ArrowRight,
    Filter,
    Lock,
    Sparkles,
    Search,
    ArrowDownUp,
} from "lucide-react";
import { DeliverableSummary } from "@/components/Deliverables";
import { deliverablesText } from "@/lib/deliverables";
import { Navbar } from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
    CardGridSkeleton,
    FilterChips,
    ListEmptyState,
    ResultCount,
    StickyBar,
} from "@/components/data/DenseView";
import { STICKY_BAR, VISIBILITY } from "@/constants/testIds";
import { api, formatApiError } from "@/lib/api";
import Settle from "@/components/motion/Settle";
import { formatCompensation, isBarter } from "@/lib/compensation";
import { isPrivate } from "@/lib/visibility";
import ExecutionBadge from "@/components/ExecutionBadge";
import ShareButton from "@/components/ShareButton";
import BrandName from "@/components/BrandName";
import CampaignCover from "@/components/CampaignCover";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

import { useAuth } from "@/context/AuthContext";
import BarterLabel from "@/components/BarterLabel";
import BarterFeedToggle from "@/components/creator/BarterFeedToggle";
const ANY = "__any__";
const CAT_LABEL = {
    fnb: "F&B",
    hospitality: "Hospitality",
    retail: "Retail",
    real_estate: "Real Estate",
    fashion: "Fashion",
    travel: "Travel",
    wellness: "Wellness",
    lifestyle: "Lifestyle",
};

// Editorial budget buckets — always relevant regardless of live data.
// The words for the two enums the filters now cover. The API sends the raw
// value; a creator should not have to read "personal_table".
const TYPE_LABEL = {
    launch: "Launch",
    group_event: "Group event",
    personal_table: "Your own slot",
};
const COMPENSATION_LABEL = {
    fixed: "Fixed fee",
    negotiated: "Negotiable",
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
    { value: "relevant", label: "Matches your niche" },
    { value: "newest", label: "Newest first" },
    { value: "budget_desc", label: "Budget: high to low" },
    { value: "budget_asc", label: "Budget: low to high" },
];

const TagBadge = ({ status }) => {
    const isLive = status === "open";
    return (
        <span
            data-testid={`status-tag-${status}`}
            className={
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-label " +
                (isLive
                    ? "bg-primary/15 text-primary"
                    : "border border-input bg-muted text-muted-foreground")
            }
        >
            <span
                className={
                    "inline-block h-1.5 w-1.5 rounded-full " +
                    (isLive ? "bg-primary animate-pulse" : "bg-muted-foreground")
                }
            />
            {isLive ? "Live" : "Upcoming"}
        </span>
    );
};

// Told only to people who can already see the brief — for a creator that
// means they were invited, which is worth saying out loud on the card.
const InviteOnlyPill = ({ campaign }) =>
    isPrivate(campaign) ? (
        <span
            data-testid={VISIBILITY.badge(campaign.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-label text-primary"
        >
            <Lock className="h-3 w-3" />
            Invite-only
        </span>
    ) : null;

/**
 * **The shared CSS settle, not this file's own framer-motion one.**
 *
 * It used to run 500ms with a 40ms stagger, which is outside the band the rest
 * of the product now uses and long enough that the feed assembles rather than
 * arrives. Worse, it never replayed: the wrapper was keyed on the campaign id,
 * so React reused the node and a filter change swapped the contents of cards
 * that never moved — the one moment a reader most needs to be told the set in
 * front of them is different.
 *
 * `Settle` takes `settleKey` for exactly that, and being CSS it also takes
 * framer-motion off the path for the brief feed, which is the screen most
 * likely to be opened on mobile data.
 */
const CampaignCard = ({ c, index, settleKey }) => (
    <Settle index={index} settleKey={settleKey}>
        {/* An <article>, not a <Link>. The brand's name inside it is a link of
            its own now, and an anchor inside an anchor is invalid markup that
            browsers resolve however they like. The card stays clickable
            edge-to-edge through the stretched overlay on the title below —
            one hit area, two destinations, and valid HTML. */}
        <article
            data-testid={`campaign-card-${c.id}`}
            className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card/60 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-card-elevated"
        >
            {/* editorial accent line */}
            <span className="absolute inset-x-0 top-0 z-10 h-px origin-left scale-x-0 bg-gradient-to-r from-primary via-primary-hover to-transparent transition-transform duration-500 group-hover:scale-x-100" />

            {/* The box is reserved, so a list of twenty briefs does not reflow
                as their covers arrive. **16:7 on a phone, not 16:9.** At 390px
                a 16:9 strip is 200px of tint with a monogram in it, which put
                the title of the first brief at the fold and the second brief
                two screens down — the card is a brief to read, and the picture
                is the setting rather than the point. The work card made the
                same trade at 16:5. Three columns from `md`, where the cards are
                a third as wide, so 16:9 costs ~130px and the photograph is
                worth having. */}
            <CampaignCover
                campaign={c}
                ratio="aspect-[16/7] md:aspect-[16/9]"
                rounded="rounded-none"
                className="border-0 border-b"
            />

            <div className="flex flex-1 flex-col p-7">
                <div className="flex items-start justify-between gap-3">
                    <BrandName
                        brand={c}
                        avatarSize="h-7 w-7"
                        lift
                        className="text-label text-muted-foreground"
                    />
                    <span className="flex flex-none items-center gap-1.5">
                        <BarterLabel campaign={c} />
                        <InviteOnlyPill campaign={c} />
                        <TagBadge status={c.status} />
                    </span>
                </div>

                {/* One line about the brand, under its name. A card carrying
                    only a name makes every unfamiliar business look the same,
                    which is most of them to most creators. Absent when the
                    brand hasn't written one — a blank line would be worse
                    than none. */}
                {c.brand_tagline && (
                    <p
                        data-testid={`campaign-card-tagline-${c.id}`}
                        className="mt-2 line-clamp-1 text-xs leading-relaxed text-muted-foreground/80"
                    >
                        {c.brand_tagline}
                    </p>
                )}

                <h3 className="mt-5 text-h3 font-bold leading-tight text-foreground">
                    {/* The stretched link: this is the card's click target, and
                        `after:absolute after:inset-0` is what makes it cover
                        the whole card without wrapping anything. */}
                    <Link
                        to={`/campaigns/${c.id}`}
                        data-testid={`campaign-card-open-${c.id}`}
                        className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                        {c.title}
                    </Link>
                </h3>

                <DeliverableSummary
                    campaign={c}
                    className="mt-3 line-clamp-2 block text-sm leading-relaxed text-muted-foreground"
                />

                <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {c.area && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1">
                            <MapPin className="h-3 w-3" />
                            {c.area}
                        </span>
                    )}
                    {c.category && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-label">
                            {CAT_LABEL[c.category] || c.category}
                        </span>
                    )}
                    {/* Who you'd be dealing with, on the card — it changes whose
                        WhatsApp answers on the day, which is worth knowing before
                        you open the brief, not after you apply. */}
                    <ExecutionBadge campaign={c} audience="creator" />
                </div>

                <div className="mt-auto flex items-end justify-between border-t border-border pt-6">
                    <div>
                        <div className="text-label text-muted-foreground">
                            {isBarter(c) ? "What you get" : "Budget / creator"}
                        </div>
                        {/* A barter brief carries whatever budget it was posted
                          * with, so the rupee figure has to be suppressed rather
                          * than trusted — see lib/compensation.js. */}
                        <div className="app-figure mt-1 flex items-baseline gap-1 text-[32px] leading-none text-foreground">
                            {isBarter(c) ? (
                                "Barter"
                            ) : (
                                <>
                                    <IndianRupee className="h-5 w-5 text-primary" />
                                    {formatCompensation(c).amount ?? "—"}
                                </>
                            )}
                        </div>
                        {formatCompensation(c).suffix && (
                            <div className="mt-1 text-label text-primary">
                                {formatCompensation(c).suffix}
                            </div>
                        )}
                    </div>
                    <div className="flex flex-none items-center gap-2">
                        {/* A private brief has no public page — /c/{id} 404s
                            by design — so a share button on it would copy a
                            dead link. Absent, not disabled. */}
                        {!isPrivate(c) && (
                            <ShareButton
                                campaignId={c.id}
                                title={c.title}
                                summary={deliverablesText(c)}
                                variant="icon"
                                className="relative z-10"
                            />
                        )}
                        <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 group-hover:text-primary" />
                    </div>
                </div>
            </div>
        </article>
    </Settle>
);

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
    // **Four controls in the bar, six behind a button.** Eleven filters across
    // the top of a feed is a form standing between a creator and the briefs,
    // and the four left out are what a creator opens the page with: what,
    // where, what kind, and in what order. The other six are real and stay one
    // tap away — a filter removed is not a filter simplified.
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
    // Open on arrival whenever one of the six is already on, so a chip never
    // names a control that is not on the screen.
    const hiddenActive =
        area !== ANY ||
        campaignType !== ANY ||
        compensation !== ANY ||
        budget !== ANY ||
        nicheOnly;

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
    }, [city, area, category, campaignType, compensation, budget, sort, debouncedQ, feedKey, nicheOnly]);

    const hasFilters =
        city !== ANY ||
        campaignType !== ANY ||
        compensation !== ANY ||
        area !== ANY ||
        category !== ANY ||
        budget !== ANY ||
        debouncedQ.length > 0 ||
        sort !== "relevant";

    // **What "the set was replaced" means on this screen.** Every filter plus
    // the order, so the feed settles again when any of them moves. The
    // *debounced* query rather than the live one: a settle per keystroke is
    // the flicker this layer exists to remove.
    const settleStamp = [
        city, area, category, campaignType, compensation, budget, sort, debouncedQ,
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
            label: "Pays",
            value:
                compensation === ANY
                    ? ""
                    : COMPENSATION_LABEL[compensation] || compensation,
            onRemove: () => setCompensation(ANY),
        },
        {
            key: "category",
            label: "Category",
            value: category === ANY ? "" : CAT_LABEL[category] || category,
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
        setSort("newest");
        setQ("");
    };

    return (
        <div
            data-testid="campaigns-page"
            className="min-h-screen bg-background text-foreground grain-page"
        >
            <Navbar />
            <main
                className={
                    "mx-auto max-w-7xl px-6 py-8 md:py-12"
                }
            >
                {/* Masthead */}
                <div className="grid gap-8 md:grid-cols-12 md:items-end">
                    <div className="md:col-span-8">
                        {/* **No pitch on a page you have to sign in to
                            read.** The eyebrow and the lead argued that the
                            briefs are real and paid — the argument the public
                            site makes — and this route is
                            `ProtectedRoute roles={["creator", "admin"]}`, so
                            the only people who ever read it already knew. On a
                            390px phone that was a screenful of copy between a
                            creator and the list they came for. The heading
                            stays: a page with no name is not a tidier page. */}
                        <h1 data-testid="campaigns-heading" className="app-title">
                            Paid briefs, <span className="italic">open</span> to apply.
                        </h1>
                    </div>
                </div>

                {/* Filters bar. Sticky, so the thing you filtered by is still
                    on screen thirty cards down the list. */}
                <StickyBar level="headerFromMd"
                    testid={STICKY_BAR.campaigns}
                    bleed="-mx-6 px-6"
                    className="mt-12"
                >
                <div
                    data-testid="campaigns-filters"
                    className="flex flex-wrap items-center gap-3"
                >
                    <div className="flex items-center gap-2 pl-2 text-label text-muted-foreground">
                        <Filter className="h-3.5 w-3.5" />
                        Filter
                    </div>

                    {/* Keyword search */}
                    <div className="relative w-full flex-1 md:min-w-[220px] md:max-w-[280px]">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            data-testid="filter-search-input"
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder="Search briefs…"
                            className="h-11 md:h-10 border-border bg-background pl-8 focus-visible:ring-primary"
                        />
                    </div>

                    <Select value={city} onValueChange={setCity}>
                        <SelectTrigger
                            data-testid="filter-city-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-40"
                        >
                            <SelectValue placeholder="Any city" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ANY} data-testid="filter-city-any">
                                Any city
                            </SelectItem>
                            {(filters.cities || []).map((c) => (
                                <SelectItem value={c} key={c} data-testid={`filter-city-${c}`}>
                                    {c}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>




                    <Select value={category} onValueChange={setCategory}>
                        <SelectTrigger
                            data-testid="filter-category-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-40"
                        >
                            <SelectValue placeholder="Any category" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ANY} data-testid="filter-category-any">
                                Any category
                            </SelectItem>
                            {filters.categories.map((c) => (
                                <SelectItem
                                    value={c}
                                    key={c}
                                    data-testid={`filter-category-${c}`}
                                >
                                    {CAT_LABEL[c] || c}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>


                    <Select value={sort} onValueChange={setSort}>
                        <SelectTrigger
                            data-testid="filter-sort-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-52"
                        >
                            <ArrowDownUp className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {SORT_OPTIONS.map((s) => (
                                <SelectItem
                                    value={s.value}
                                    key={s.value}
                                    data-testid={`filter-sort-${s.value}`}
                                >
                                    {s.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <button
                        type="button"
                        data-testid="filter-more-toggle"
                        aria-expanded={showMore || hiddenActive}
                        onClick={() => setShowMore((v) => !v)}
                        className="h-11 rounded-md border border-border bg-background px-3 text-meta text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-primary md:h-10"
                    >
                        {showMore || hiddenActive ? "Fewer filters" : "More filters"}
                    </button>

                    {hasFilters && (
                        <button
                            type="button"
                            onClick={resetAll}
                            data-testid="clear-filters-btn"
                            className="ml-auto rounded-full border border-border bg-transparent px-3 py-1 text-label text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-primary"
                        >
                            Clear all
                        </button>
                    )}
                </div>

                {(showMore || hiddenActive) && (
                    <div
                        data-testid="campaigns-filters-more"
                        className="mt-3 flex flex-wrap items-center gap-3"
                    >
                    <Select value={area} onValueChange={setArea}>
                        <SelectTrigger
                            data-testid="filter-area-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-44"
                        >
                            <SelectValue placeholder="Any area" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ANY} data-testid="filter-area-any">
                                Any area
                            </SelectItem>
                            {filters.areas.map((a) => (
                                <SelectItem
                                    value={a}
                                    key={a}
                                    data-testid={`filter-area-${a}`}
                                >
                                    {a}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={campaignType} onValueChange={setCampaignType}>
                        <SelectTrigger
                            data-testid="filter-type-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-40"
                        >
                            <SelectValue placeholder="Any format" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ANY} data-testid="filter-type-any">
                                Any format
                            </SelectItem>
                            {(filters.campaign_types || []).map((t) => (
                                <SelectItem value={t} key={t} data-testid={`filter-type-${t}`}>
                                    {TYPE_LABEL[t] || t}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={compensation} onValueChange={setCompensation}>
                        <SelectTrigger
                            data-testid="filter-compensation-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-40"
                        >
                            <SelectValue placeholder="Any pay" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ANY} data-testid="filter-compensation-any">
                                Any pay
                            </SelectItem>
                            {(filters.compensation_types || []).map((t) => (
                                <SelectItem
                                    value={t}
                                    key={t}
                                    data-testid={`filter-compensation-${t}`}
                                >
                                    {COMPENSATION_LABEL[t] || t}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={budget} onValueChange={setBudget}>
                        <SelectTrigger
                            data-testid="filter-budget-trigger"
                            className="h-11 md:h-10 w-full border-border bg-background md:w-44"
                        >
                            <SelectValue placeholder="Any budget" />
                        </SelectTrigger>
                        <SelectContent>
                            {BUDGET_BUCKETS.map((b) => (
                                <SelectItem
                                    value={b.value}
                                    key={b.value}
                                    data-testid={`filter-budget-${b.value}`}
                                >
                                    {b.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
{/* **Barter is opt-in for a creator's feed.** The switch is
                    here because this is where the choice is made; the rule is
                    the server's. Creators only — an admin browsing the feed
                    sees everything. */}
                {user?.role === "creator" && (
                    <BarterFeedToggle
                        className="mt-3 pl-2"
                        onChanged={() => {
                            setCompensation(ANY);
                            setFeedKey((k) => k + 1);
                        }}
                    />
                )}

{user?.role === "creator" && (
                    <label className="mt-2 inline-flex items-center gap-2 pl-2 text-meta">
                        <input
                            type="checkbox"
                            checked={nicheOnly}
                            onChange={(e) => setNicheOnly(e.target.checked)}
                            data-testid="feed-niche-only"
                            className="h-4 w-4 rounded border-input"
                        />
                        Only briefs that match your niche
                    </label>
                )}

                    </div>
                )}

                                
                {/* What you are looking at, and why. Both stay in the sticky
                    bar: a count you have to scroll up to read is a count you
                    stop reading. */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <FilterChips chips={chips} onClearAll={resetAll} />
                    {Array.isArray(items) && (
                        <ResultCount
                            shown={items.length}
                            // The server's count of what matched, which is not
                            // the same as what came back — the list is capped,
                            // and "40 of 137" is the honest way to say so.
                            total={total ?? undefined}
                            noun="campaign"
                            testid="campaigns-count"
                            className="ml-auto"
                        />
                    )}
                </div>
                </StickyBar>

                {/* Grid */}
                <section
                    data-testid="campaigns-grid"
                    className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3"
                >
                    {items === null && (
                        <div className="col-span-full">
                            <CardGridSkeleton
                                cards={6}
                                columns="md:grid-cols-2 lg:grid-cols-3"
                                // The cards carry covers now, and a skeleton
                                // without one shifts the whole grid by the
                                // height of a 16:9 box when they arrive.
                                cover
                                testid="campaigns-skeleton"
                            />
                        </div>
                    )}
                    {Array.isArray(items) && items.length === 0 && (
                        <div className="col-span-full">
                            <ListEmptyState
                                Icon={Sparkles}
                                testid="campaigns-empty"
                                filtered={hasFilters}
                                onClearFilters={resetAll}
                                emptyTitle="No briefs are open right now."
                                emptyBody="Live campaigns from verified brands appear here the moment they are approved. We are onboarding brands now — check back in a day or two."
                                filteredTitle="Nothing matches those filters."
                                filteredBody="Try a wider area, category or budget. New briefs go live every week."
                            />
                        </div>
                    )}
                    {Array.isArray(items) &&
                        items.map((c, i) => (
                            <CampaignCard
                                c={c}
                                key={c.id}
                                index={i}
                                settleKey={settleStamp}
                            />
                        ))}
                </section>

                {error && (
                    <p data-testid="campaigns-error" className="mt-6 text-sm text-destructive">
                        {error}
                    </p>
                )}
            </main>

            <Footer />
        </div>
    );
}
