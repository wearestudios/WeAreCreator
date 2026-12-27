// The creator's home: what is next, and nothing else.
//
// One card says what the day holds and carries the one button that moves it.
// Two tiles answer "is my money coming" and "is there work". Below them, only
// what is waiting on this creator. The work itself, the pitches and the ledger
// each have a screen of their own a tap away, so nothing here is a drawer.
//
// Status banners lead: a blocked account is not a section, it is the
// situation.
import React from "react";
import { Link, Navigate } from "react-router-dom";
import {
    Ban,
    Clock,
    Hourglass,
    Mail,
    MapPin,
    Send,
    Sparkles,
    TriangleAlert,
    Wallet,
    XCircle,
} from "lucide-react";

import BriefPhoto from "@/components/campaign/BriefPhoto";
import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import { SafeSection } from "@/components/ErrorBoundary";
import VerificationExpiry from "@/components/VerificationExpiry";
import { Button } from "@/components/ui/button";
import Completeness from "@/components/creator/Completeness";
import CreatorPage, {
    ErrorNote,
    PRIMARY_BUTTON,
    RowLink,
    Tile,
} from "@/components/creator/CreatorPage";
import QuickTimes from "@/components/creator/QuickTimes";
import { focusFor, jobLink } from "@/components/creator/focus";
import { HomeSkeleton, Reveal } from "@/components/creator/shared";
import useCreatorDashboard from "@/components/creator/useCreatorDashboard";
import {
    CREATOR_BLOCK as BLOCK_IDS,
    CREATOR_COMPLETENESS as COMPLETENESS_IDS,
    CREATOR_HERO as HERO_IDS,
    CREATOR_HOME as IDS,
} from "@/constants/testIds";
import { formatCompensation, formatInr } from "@/lib/compensation";

// ---------------------------------------------------------------------------
// Banners
// ---------------------------------------------------------------------------

const Banner = ({ Icon, testid, children }) => (
    <div
        data-testid={testid}
        className="flex items-start gap-4 rounded-xl bg-card p-5 text-body leading-relaxed shadow-card"
    >
        <span
            aria-hidden="true"
            className="grid h-10 w-10 flex-none place-items-center rounded-lg bg-muted"
        >
            <Icon className="h-5 w-5" />
        </span>
        <p className="min-w-0 self-center">{children}</p>
    </div>
);

/**
 * The things that stop a creator earning, said out loud.
 *
 * Both of these used to be silent: an unverified profile that couldn't apply,
 * and a finished campaign that couldn't be paid out. Neither is discoverable
 * from anywhere else on the page.
 */
const StatusBanners = ({ profile, completeness, justOnboarded }) => {
    const status = profile?.verification_status;
    const items = [];

    // **A suspended account is the situation, so it goes first and full
    // width.** `_creator_block` refused the act at the apply route and the
    // home page said nothing, so a creator found out from a 403 on a brief
    // they had just chosen. The message is the server's — the reason the
    // admin recorded — and what to do next follows it. Apply and booking
    // are disabled by the flags the server sends with each of them.
    if (profile?.block?.code === "suspended") {
        items.push(
            <div
                key="suspended"
                data-testid={BLOCK_IDS.banner}
                role="alert"
                className="rounded-xl bg-state-rejected-wash p-6 text-state-rejected"
            >
                <p className="flex items-center gap-2 font-medium">
                    <Ban className="h-4 w-4 flex-none" />
                    Your account is on hold
                </p>
                <p className="mt-2 text-body leading-relaxed">{profile.block.message}</p>
                <p className="mt-2 text-body leading-relaxed">
                    You can&apos;t apply to campaigns or book times until this is lifted. Work already booked is not affected. Reply to our WhatsApp message or write to us through{" "}
                    <Link to="/contact" className="underline underline-offset-4 hover:no-underline">
                        the contact page
                    </Link>{" "}
                    to discuss it.
                </p>
            </div>,
        );
    }

    // Finished but never sent. Without this a creator can sit at 100% forever
    // waiting on a review nobody was asked for — the completeness panel hides
    // itself at 100%, so this is the only thing left to say it.
    if (
        status !== "verified" &&
        completeness?.complete &&
        !profile?.submitted_for_review_at
    ) {
        items.push(
            <Banner
                key="ready"
                testid="profile-ready-banner"
                Icon={Send}
                            >
                Your profile is complete but has not been submitted.{" "}
                <Link
                    to="/onboarding/creator"
                    data-testid="profile-ready-link"
                    className="underline underline-offset-4 hover:no-underline"
                >
                    Submit it for review
                </Link>{" "}
                and we will reply within 48 hours.
            </Banner>,
        );
    }

    if (justOnboarded) {
        items.push(
            <Banner
                key="onboarded"
                testid="just-onboarded-banner"
                Icon={Sparkles}
                            >
                Your profile is in review, usually for up to 48 hours. You can apply to campaigns as soon as it is approved.
            </Banner>,
        );
    }
    if (status === "pending" && profile?.submitted_for_review_at) {
        items.push(
            <Banner
                key="pending"
                testid="verification-pending-banner"
                Icon={Clock}
                            >
                Your profile is in review, usually for up to 48 hours. You can apply to campaigns as soon as it is approved.
            </Banner>,
        );
    }
    if (status === "rejected") {
        items.push(
            <Banner
                key="rejected"
                testid="verification-rejected-banner"
                Icon={XCircle}
                            >
                Your profile was not approved.{" "}
                <Link to="/onboarding/creator" className="underline underline-offset-4 hover:no-underline">
                    Update it
                </Link>{" "}
                and submit it again.
            </Banner>,
        );
    }
    if (status === "verified" && profile?.pending_review) {
        items.push(
            <Banner
                key="changes"
                testid="verification-changes-banner"
                Icon={Clock}
                            >
                Your profile is still visible to brands. We are reviewing the details you changed
                {/* **Which ones, on the home page too.** The names were on
                    the payload and only `/profile` printed them. */}
                {profile?.pending_review_fields?.length > 0 ? (
                    <span data-testid={BLOCK_IDS.recheckFields}>
                        {": "}
                        {profile.pending_review_fields.join(", ")}
                    </span>
                ) : null}
                . You can apply to new campaigns once that is done. Work under way is not affected.
            </Banner>,
        );
    }
    if (status === "verified" && !profile?.payout_ready) {
        items.push(
            <Banner
                key="payout"
                testid="payout-missing-banner"
                Icon={Wallet}
                            >
                Add your UPI ID and PAN. We can't pay you without them.{" "}
                <Link
                    to="/onboarding/creator?step=pay"
                    state={{ back: "/dashboard" }}
                    data-testid="payout-missing-link"
                    className="underline underline-offset-4 hover:no-underline"
                >
                    Add payout details
                </Link>
            </Banner>,
        );
    }

    if (items.length === 0) return null;
    return <div className="space-y-3">{items}</div>;
};

// ---------------------------------------------------------------------------
// The one thing
// ---------------------------------------------------------------------------

const FocusAction = ({ focus }) => {
    const label = (
        <Button tabIndex={-1} asChild className={PRIMARY_BUTTON}>
            <span>
                {focus.directions && <MapPin aria-hidden="true" />}
                {focus.action}
            </span>
        </Button>
    );
    // Outside the venue, "where exactly" is a question the phone's own map
    // answers better than we can.
    return focus.directions ? (
        <a
            href={focus.directions}
            target="_blank"
            rel="noreferrer"
            data-testid={IDS.focusAction}
            className="block"
        >
            {label}
        </a>
    ) : (
        <Link to={focus.to} data-testid={IDS.focusAction} className="block">
            {label}
        </Link>
    );
};

const Focus = ({ focus, onBooked }) => (
    <section data-testid={IDS.focus}>
        <BriefPhoto
            campaign={focus.campaign}
            ratio="min-h-[26rem] lg:min-h-[32rem]"
            // With no photograph to show, a tall card is an empty one.
            plainRatio=""
            dim={Boolean(focus.booking)}
            priority
            className="p-5 md:p-7"
        >
            <p className="max-w-xl text-body">{focus.line}</p>
            <h1 className="app-title mt-1">{focus.title}</h1>
            <div className="mt-5 max-w-xl">
                {focus.booking ? (
                    <QuickTimes
                        job={focus.id}
                        campaignId={focus.campaign.id}
                        moreTo={focus.to}
                        onBooked={onBooked}
                        fallback={<FocusAction focus={focus} />}
                    />
                ) : (
                    <FocusAction focus={focus} />
                )}
            </div>
        </BriefPhoto>
    </section>
);

/** A few of the briefs that suit this creator, each opening its own page. */
const Recommended = ({ campaigns }) => (
    <section data-testid={IDS.recommended} className="min-w-0 lg:col-start-1 lg:row-start-2">
        <div className="flex items-center justify-between gap-3">
            <h2 className="text-h3">Recommended campaigns</h2>
            <Link
                to="/campaigns"
                className="inline-flex min-h-[2.75rem] items-center text-meta font-medium underline underline-offset-4"
            >
                View all
            </Link>
        </div>
        <ul className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {campaigns.map((c) => (
                <li key={c.id}>
                    <Link
                        to={`/campaigns/${c.id}`}
                        data-testid={IDS.recommendedCard(c.id)}
                        className="group block rounded-xl"
                    >
                        <BriefPhoto
                            campaign={c}
                            ratio="min-h-[13rem]"
                            plainRatio="min-h-[9rem]"
                            fee={formatCompensation(c).text}
                        >
                            <span className="app-name block group-hover:underline">{c.title}</span>
                            <span className="mt-1 block truncate text-meta">
                                {[c.brand_name, c.area].filter(Boolean).join(", ")}
                            </span>
                        </BriefPhoto>
                    </Link>
                </li>
            ))}
        </ul>
    </section>
);

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

/** Everything else that is waiting, in the order it costs something. */
const needsFor = (data, focus) => {
    const groups = data.collaborations || {};
    const rows = [];

    (groups.completed || [])
        .filter((row) => row.can_respond_takedown)
        .forEach((row) =>
            rows.push({
                key: `takedown-${row.id}`,
                to: "/dashboard/work?tab=finished",
                Icon: TriangleAlert,
                urgent: true,
                title: "Takedown requested",
                line: row.campaign_title,
            }),
        );

    (groups.active || [])
        .filter((row) => row.id !== focus.id)
        .forEach((row) =>
            rows.push({
                key: row.id,
                to: jobLink(row),
                campaign: {
                    id: row.campaign_id,
                    cover_image_url: row.cover_image_url,
                    brand_name: row.brand_name,
                    title: row.campaign_title,
                },
                title: row.campaign_title || "Untitled campaign",
                stages: row.process?.stages,
                line: row.dispute?.state === "open" ? "On hold during review" : row.next_action?.label,
            }),
        );

    const invited = (data.invitations || []).filter((i) => i.open && i.id !== focus.id);
    if (invited.length > 0) {
        rows.push({
            key: "invitations",
            to: "/dashboard/work?tab=waiting",
            Icon: Mail,
            urgent: true,
            title: "New invitation",
            line: invited.map((i) => i.campaign_title || i.title).filter(Boolean).join(", "),
            count: invited.length,
        });
    }

    const pitches = (groups.applied || []).length;
    const pending = (data.held_applications || []).length;
    if (pitches + pending > 0) {
        rows.push({
            key: "pitches",
            to: "/dashboard/work?tab=waiting",
            Icon: Hourglass,
            title: pitches + pending === 1 ? "Application sent" : "Applications sent",
            line:
                pending > 0
                    ? "Waiting for your profile to be approved"
                    : "We will tell you as soon as there is a decision",
            count: pitches + pending,
        });
    }
    return rows;
};

export default function CreatorHome({ user, justOnboarded }) {
    const { data, error, loading, load } = useCreatorDashboard(user);

    // First login after signup: signup collects a name and a number and
    // nothing else, so a creator who has filled in none of their profile has
    // no dashboard worth reading yet — send them to the builder instead.
    // Once per browser session, so "Finish later" actually works and somebody
    // who just wants to browse isn't bounced back every time.
    const untouched =
        Boolean(data) &&
        (data.profile_completeness?.percent ?? 0) === 0 &&
        !data.profile?.submitted_for_review_at;
    const alreadySteered =
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem("weare.builder-steered") === "1";
    if (untouched && !alreadySteered) {
        // **The redirect is built before the steer is claimed, and that order
        // is the whole lesson of the bug this block shipped with.** `Navigate`
        // was never imported, so evaluating it threw a ReferenceError — and
        // because the flag was written first, the one-shot steer had already
        // been spent by the time the throw happened. The reload that followed
        // the crash therefore saw `alreadySteered` and dropped the creator on
        // an empty dashboard, having never once seen the builder. With the
        // import fixed nothing here throws, so the ordering is no longer
        // load-bearing — it stays this way round because "steered" claiming a
        // steer that did not happen is the one state this flag must not reach,
        // and the next person to add a line above the return should not be the
        // one who rediscovers that.
        const steer = <Navigate to="/onboarding/creator" replace />;
        try {
            sessionStorage.setItem("weare.builder-steered", "1");
        } catch {
            // Private mode. Worst case they get steered again next load.
        }
        return steer;
    }

    const completeness = data?.profile_completeness;
    // At 100% there is nothing to say, and an empty wrapper would leave a gap.
    const showCompleteness = Boolean(
        completeness && !completeness.complete && (completeness.missing || []).length > 0,
    );
    const focus = data ? focusFor(data) : null;
    const needs = data ? needsFor(data, focus) : [];
    const recommended = (data?.suggested_campaigns || [])
        .filter((c) => c.id !== focus.campaign?.id)
        .slice(0, 4);

    return (
        <CreatorPage testid={IDS.page}>
            {loading && <HomeSkeleton testid={IDS.skeleton} />}
            {error && !data && <ErrorNote testid={IDS.error}>{error}</ErrorNote>}

            {data && (
                <div className="space-y-4">
                    <SafeSection name="banners">
                        <StatusBanners
                            profile={data.profile}
                            completeness={completeness}
                            justOnboarded={justOnboarded}
                        />
                    </SafeSection>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start">
                        <SafeSection name="focus" label="This section couldn't load">
                            <Reveal index={0} className="min-w-0">
                                <Focus focus={focus} onBooked={load} />
                            </Reveal>
                        </SafeSection>

                        <div className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                            <Reveal index={1} className="grid grid-cols-2 gap-4">
                                <Tile
                                    to="/dashboard/payments"
                                    label="Payments due"
                                    value={formatInr(data.earnings?.pending_earnings ?? 0)}
                                    testid={HERO_IDS.pending}
                                />
                                <Tile
                                    to="/campaigns"
                                    label="Recommended campaigns"
                                    value={(data.suggested_campaigns || []).length}
                                    testid={IDS.briefsTile}
                                />
                            </Reveal>

                            {needs.length > 0 && (
                                <SafeSection name="needs">
                                    <Reveal index={2}>
                                        <ul data-testid={IDS.needs} className="space-y-3">
                                            {needs.map(({ key, ...row }) => (
                                                <li key={key}>
                                                    <RowLink testid={IDS.need(key)} {...row} />
                                                </li>
                                            ))}
                                        </ul>
                                    </Reveal>
                                </SafeSection>
                            )}

                            <ConfirmEmailNotice />

                            {/* A check that is about to run out is told here:
                                the profile form is the one screen a verified
                                creator has no reason to open. */}
                            <SafeSection name="revalidate">
                                <VerificationExpiry
                                    verification={data.profile?.verification}
                                    kind="creator"
                                    onConfirmed={load}
                                />
                            </SafeSection>

                            {showCompleteness && (
                                <SafeSection name="completeness">
                                    <Reveal index={3} data-testid={COMPLETENESS_IDS.section}>
                                        <Completeness completeness={completeness} />
                                    </Reveal>
                                </SafeSection>
                            )}
                        </div>

                        {recommended.length > 0 && (
                            <SafeSection name="recommended">
                                <Recommended campaigns={recommended} />
                            </SafeSection>
                        )}
                    </div>
                </div>
            )}
        </CreatorPage>
    );
}
