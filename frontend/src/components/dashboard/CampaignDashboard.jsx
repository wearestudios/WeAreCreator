// A campaign's results, for the brand that ran it — and the same screen for
// an admin looking at any campaign.
//
// The order is the order a business owner asks in: how many people saw it and
// how that built up (one card, one very large number), shares and who posted,
// then the posts themselves, then who drove it and the rest of the numbers.
// Everything is read from `GET /brand/campaigns/{id}/analytics`'s
// `dashboard` block; nothing here works out a total for itself.
//
// **Indian grouping everywhere** (`formatIN`), short forms only on the chart
// axes and end labels, tabular figures throughout. **Motion once per load**:
// the entrance classes go on the first render only, so the five-minute
// background refresh updates the numbers in place and never replays it.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Download, Layers, Play } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError } from "@/lib/feedback";
import { downloadCsv } from "@/lib/download";
import { formatIN, formatPercent, shortIN } from "@/lib/indianNumber";
import { formatDate, timeAgo } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { DASHBOARD as IDS } from "@/constants/testIds";

import SummaryLine from "./SummaryLine";
import { useCountUp } from "./useCountUp";
import {
    ChartCard,
    TableToggle,
    ViewsByCreator,
    ViewsByCreatorTable,
    ViewsOverTime,
    ViewsOverTimeTable,
} from "./charts";

const REFRESH_MS = 5 * 60 * 1000;
const FORMAT_LABEL = {
    reel: "Reels",
    carousel: "Carousels",
    image: "Photos",
    story: "Stories",
    post: "Posts",
};

const rise = (animate, i) =>
    animate ? { className: "dash-rise", style: { "--i": i } } : { className: "", style: undefined };

function Count({ value, format = formatIN, animate, className = "", testid }) {
    const ref = useCountUp(value, format, { animate });
    return (
        <span ref={ref} data-testid={testid} className={`tabular-nums ${className}`}>
            {format(value)}
        </span>
    );
}

function Card({ children, className = "", animate, index, testid }) {
    const r = rise(animate, index);
    return (
        <section
            data-testid={testid}
            className={`app-card min-w-0 p-5 md:p-7 ${r.className} ${className}`}
            style={r.style}
        >
            {children}
        </section>
    );
}

function Delta({ block }) {
    if (!block || block.change_percent === null || block.change_percent === undefined) return null;
    const up = block.change_percent >= 0;
    const Icon = up ? ArrowUpRight : ArrowDownRight;
    return (
        <p data-testid={IDS.delta} className="mt-3 inline-flex items-center gap-1.5 text-meta">
            <Icon
                className={`h-4 w-4 ${up ? "text-state-good" : "text-state-danger"}`}
                aria-hidden
            />
            <span className="tabular-nums font-medium">
                {up ? "+" : ""}
                {formatPercent(block.change_percent)}
            </span>
            <span className="text-muted-foreground">
                vs your last campaign{block.title ? `, ${block.title}` : ""}
            </span>
        </p>
    );
}

function FormatSplit({ formats: all }) {
    const formats = (all || []).filter((f) => f.views !== null && f.views !== undefined);
    if (!formats.length) return null;
    return (
        <dl data-testid={IDS.split} className="mt-4 flex flex-wrap gap-2">
            {formats.map((f) => (
                <div
                    key={f.format}
                    className="flex items-baseline gap-2 rounded-pill bg-muted px-4 py-2 text-meta"
                >
                    <dt className="text-muted-foreground">{FORMAT_LABEL[f.format] || f.format}</dt>
                    <dd className="font-semibold tabular-nums">{formatIN(f.views)}</dd>
                </div>
            ))}
        </dl>
    );
}

/** A big figure in a card of its own, sat at the foot of it. */
function BigTile({ label, sublabel, value, testid, animate, index }) {
    return (
        <Card
            animate={animate}
            index={index}
            testid={testid}
            className="flex min-h-[9rem] flex-1 flex-col justify-between"
        >
            <p className="text-body font-medium">{label}</p>
            <div>
                <p className="app-figure text-[2.5rem] leading-none md:text-[3.25rem]">
                    <Count value={value} animate={animate} />
                </p>
                {sublabel ? <p className="mt-2 text-body">{sublabel}</p> : null}
            </div>
        </Card>
    );
}

/** One of the other numbers: a line, not a card. */
function Line({ id, label, sublabel, children }) {
    return (
        <div data-testid={id} className="flex items-baseline justify-between gap-4 py-3.5">
            <dt className="min-w-0 text-body">
                {label}
                {sublabel ? (
                    <span className="block text-meta text-muted-foreground">{sublabel}</span>
                ) : null}
            </dt>
            <dd className="app-figure text-h3 leading-none">{children}</dd>
        </div>
    );
}

/** A tile on the wall of posts. A thumbnail that fails to load — Instagram's
 *  media URLs are signed and expire — becomes a plain tile, never a broken
 *  image. */
function PostTile({ post, index, animate }) {
    const [broken, setBroken] = useState(!post.thumbnail_url);
    const r = animate
        ? { className: "dash-thumb", style: { "--i": index } }
        : { className: "", style: undefined };
    const Tag = post.permalink ? "a" : "div";
    const linkProps = post.permalink
        ? { href: post.permalink, target: "_blank", rel: "noopener noreferrer" }
        : {};
    return (
        <li className={r.className} style={r.style}>
            <Tag
                {...linkProps}
                data-testid={IDS.post(post.key)}
                aria-label={`${post.creator_name}'s ${post.media_type}: ${formatIN(post.views)} views, ${formatIN(post.shares)} shares`}
                className="group block overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
                <div className="relative aspect-[4/5] bg-foreground sm:aspect-[5/4]">
                    {broken ? (
                        <div
                            data-testid={IDS.postFallback(post.key)}
                            className="absolute inset-0 flex items-center justify-center text-background/40"
                            aria-hidden
                        >
                            {post.media_type === "carousel" ? (
                                <Layers className="h-6 w-6" />
                            ) : (
                                <Play className="h-6 w-6" />
                            )}
                        </div>
                    ) : (
                        <img
                            src={post.thumbnail_url}
                            alt=""
                            loading="lazy"
                            onError={() => setBroken(true)}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                    )}
                    {post.media_type === "reel" ? (
                        <span className="absolute right-2 top-2 rounded-pill bg-brand-navy/80 p-1.5 text-brand-white">
                            <Play className="h-3 w-3 fill-current" aria-hidden />
                            <span className="sr-only">Reel</span>
                        </span>
                    ) : null}
                    {post.media_type === "carousel" && post.carousel_count ? (
                        <span className="absolute right-2 top-2 rounded-pill bg-brand-navy/80 px-2 py-0.5 text-xs font-medium tabular-nums text-brand-white">
                            1/{post.carousel_count}
                        </span>
                    ) : null}
                    <div className="shoot-shade absolute inset-0" aria-hidden />
                    <div className="absolute inset-x-0 bottom-0 p-4 text-brand-white md:p-5">
                        {post.views === null || post.views === undefined ? null : (
                            <p className="app-figure mb-2 text-[1.75rem] leading-none md:text-[2.5rem]">
                                {shortIN(post.views)}
                            </p>
                        )}
                        <p className="truncate text-body">
                            {post.views === null || post.views === undefined ? "" : "views, "}
                            {post.creator_name}
                        </p>
                        {post.source === "manual" ? (
                            <p className="text-meta text-brand-white/80">Entered by hand</p>
                        ) : null}
                    </div>
                </div>
            </Tag>
        </li>
    );
}

function EmptyState({ creators }) {
    return (
        <section data-testid={IDS.empty} className="app-card p-5 md:p-7">
            <h2 className="app-name text-[1.75rem]">Nothing is live yet</h2>
            <p className="mt-1 text-body text-muted-foreground">
                Results show up here as posts go live.
            </p>
            <ul className="mt-4 divide-y divide-divider">
                {creators.map((c, i) => (
                    <li
                        key={`${c.name}-${i}`}
                        data-testid={IDS.emptyCreator(i)}
                        className="flex items-center justify-between gap-4 py-4"
                    >
                        <span className="text-body font-medium">{c.name}</span>
                        <span className="rounded-pill bg-muted px-3 py-1.5 text-meta">
                            {c.status}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function Skeleton() {
    return (
        <div data-testid={IDS.loading} aria-hidden className="space-y-4">
            <div className="h-12 w-2/3 rounded-pill bg-muted" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
                <div className="h-[27rem] rounded-xl bg-muted" />
                <div className="flex flex-col gap-4">
                    <div className="min-h-[9rem] flex-1 rounded-xl bg-muted" />
                    <div className="min-h-[9rem] flex-1 rounded-xl bg-muted" />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="aspect-[5/4] rounded-xl bg-muted" />
                ))}
            </div>
        </div>
    );
}

/** The headline: how many views, and the line that got there. */
function ViewsCard({ data, live, animate }) {
    const { totals, creators, by_format: byFormat, timeseries, markers } = data;
    const [asTable, setAsTable] = useState(false);
    const known = totals.views !== null && totals.views !== undefined;
    return (
        <Card animate={animate} index={0} className="flex flex-col">
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-body font-medium">Views since going live</p>
                {timeseries.length ? (
                    <TableToggle
                        chart="line"
                        shown={asTable}
                        onToggle={() => setAsTable((v) => !v)}
                    />
                ) : null}
            </div>
            {known ? (
                <p className="mt-2 app-figure text-[clamp(3rem,7vw,5.25rem)] leading-none">
                    <Count value={totals.views} animate={animate} testid={IDS.totalViews} />
                </p>
            ) : (
                <p className="mt-2 app-name text-[1.75rem]">No numbers yet</p>
            )}
            <p data-testid={IDS.across} className="mt-3 text-body text-muted-foreground">
                across {formatIN(live)} {live === 1 ? "post" : "posts"} from{" "}
                {formatIN(creators.posted)} {creators.posted === 1 ? "creator" : "creators"}
            </p>
            <Delta block={data.versus_last_campaign} />
            {timeseries.length ? (
                <div className="mt-4">
                    {asTable ? (
                        <ViewsOverTimeTable series={timeseries} />
                    ) : (
                        <ViewsOverTime series={timeseries} markers={markers} animate={animate} />
                    )}
                </div>
            ) : null}
            <FormatSplit formats={byFormat} />
        </Card>
    );
}

export default function CampaignDashboard({ campaignId, backTo, backLabel = "Back" }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState(false);
    // **The entrance plays on the first render that has data, and never
    // again.** Background refreshes render the same nodes without the
    // classes, so nothing replays.
    const [animate, setAnimate] = useState(true);
    const firstLoad = useRef(true);

    const load = useCallback(async () => {
        try {
            const res = await api.get(`/brand/campaigns/${campaignId}/analytics`);
            setData(res.data.dashboard);
            setError(false);
        } catch (e) {
            if (firstLoad.current) {
                setError(true);
                notifyError(e);
            }
        } finally {
            if (!firstLoad.current) setAnimate(false);
            firstLoad.current = false;
        }
    }, [campaignId]);

    useEffect(() => {
        load();
        const timer = setInterval(load, REFRESH_MS);
        return () => clearInterval(timer);
    }, [load, campaignId]);

    // Once the entrance has had time to finish, no later render carries it.
    useEffect(() => {
        if (!data || !animate) return undefined;
        const done = setTimeout(() => setAnimate(false), 3000);
        return () => clearTimeout(done);
    }, [data, animate]);

    if (error && !data) {
        return (
            <p data-testid={IDS.error} className="text-body text-muted-foreground">
                The results couldn't load. Try again in a moment.
            </p>
        );
    }
    if (!data) return <Skeleton />;

    const { campaign, totals, creators, posts, by_creator: byCreator } = data;
    const live = posts.live;
    // Posts can be up before anybody has read their numbers. A page of dashes
    // says nothing, so the cards that would hold only dashes wait.
    const measured = Object.values(totals).some((v) => typeof v === "number");
    const liveLine =
        live === 0
            ? "No posts live yet"
            : live >= posts.total
              ? `All ${formatIN(live)} posts live`
              : `${formatIN(live)} of ${formatIN(posts.total)} posts live`;
    const exportCsv = () => {
        downloadCsv(
            `/brand/analytics/export?campaign_id=${campaignId}`,
            `${campaign.title || "campaign"}-results.csv`,
        ).catch(notifyError);
    };

    return (
        <div data-testid={IDS.root} className="space-y-4">
            <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                    {backTo ? (
                        <Link
                            to={backTo}
                            className="mb-3 inline-flex items-center gap-1.5 text-meta text-muted-foreground hover:text-foreground"
                        >
                            <ArrowLeft className="h-4 w-4" /> {backLabel}
                        </Link>
                    ) : null}
                    <h1 data-testid={IDS.title} className="app-title">
                        {campaign.title || "Campaign results"}
                    </h1>
                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-body text-muted-foreground">
                        {campaign.start_date ? (
                            <span data-testid={IDS.dates}>
                                {formatDate(campaign.start_date)}
                                {campaign.end_date && campaign.end_date !== campaign.start_date
                                    ? ` – ${formatDate(campaign.end_date)}`
                                    : ""}
                            </span>
                        ) : null}
                        {data.updated_at ? (
                            <span data-testid={IDS.updated}>
                                updated {timeAgo(data.updated_at)}
                            </span>
                        ) : null}
                        <span data-testid={IDS.live} className="font-medium text-foreground">
                            {liveLine}
                        </span>
                    </p>
                </div>
                <Button
                    variant="outline"
                    onClick={exportCsv}
                    data-testid={IDS.export}
                    className="h-12 self-start rounded-pill border-border bg-card px-6 font-semibold hover:bg-muted"
                >
                    <Download className="mr-2 h-4 w-4" /> Download
                </Button>
            </header>

            <SummaryLine campaignId={campaignId} />

            {live === 0 ? (
                <EmptyState creators={creators.list} />
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
                        <ViewsCard data={data} live={live} animate={animate} />
                        <div className="flex gap-4 lg:flex-col">
                            {measured ? (
                                <BigTile
                                    testid={IDS.tile("shares")}
                                    label="Shares"
                                    value={totals.shares}
                                    animate={animate}
                                    index={1}
                                />
                            ) : null}
                            <BigTile
                                testid={IDS.creators}
                                label="Creators"
                                value={creators.posted}
                                sublabel={
                                    creators.posted >= creators.total
                                        ? "all posted"
                                        : `of ${formatIN(creators.total)} posted`
                                }
                                animate={animate}
                                index={2}
                            />
                        </div>
                    </div>

                    <ul
                        data-testid={IDS.wall}
                        aria-label="Every post"
                        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
                    >
                        {posts.items.map((p, i) => (
                            <PostTile key={p.key} post={p} index={i} animate={animate} />
                        ))}
                    </ul>

                    {measured ? (
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            <ChartCard
                                title="Views by creator"
                                chart="bars"
                                className={animate ? "dash-rise" : ""}
                                style={animate ? { "--i": 9 } : undefined}
                                table={<ViewsByCreatorTable rows={byCreator} />}
                            >
                                <ViewsByCreator rows={byCreator} animate={animate} />
                            </ChartCard>
                            <Card animate={animate} index={10}>
                                <h2 className="app-name text-[1.5rem]">More numbers</h2>
                                <dl className="mt-2 divide-y divide-divider">
                                    <Line
                                        id={IDS.tile("reach")}
                                        label="People reached"
                                        sublabel="added across posts"
                                    >
                                        <Count value={totals.reach_sum} animate={animate} />
                                    </Line>
                                    <Line
                                        id={IDS.engagement}
                                        label="Engagement rate"
                                        sublabel="likes, comments, shares and saves, out of people reached"
                                    >
                                        <Count
                                            value={totals.engagement_rate}
                                            format={formatPercent}
                                            animate={animate}
                                        />
                                    </Line>
                                    <Line id={IDS.tile("likes")} label="Likes">
                                        <Count value={totals.likes} animate={animate} />
                                    </Line>
                                    <Line id={IDS.tile("comments")} label="Comments">
                                        <Count value={totals.comments} animate={animate} />
                                    </Line>
                                    <Line id={IDS.tile("saves")} label="Saves">
                                        <Count value={totals.saves} animate={animate} />
                                    </Line>
                                </dl>
                            </Card>
                        </div>
                    ) : null}
                </>
            )}
        </div>
    );
}
