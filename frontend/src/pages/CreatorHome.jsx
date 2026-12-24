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

import CampaignCover from "@/components/CampaignCover";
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
import { focusFor, jobLink } from "@/components/creator/focus";
import { HomeSkeleton, Reveal } from "@/components/creator/shared";
import useCreatorDashboard from "@/components/creator/useCreatorDashboard";
import {
    CREATOR_BLOCK as BLOCK_IDS,
    CREATOR_COMPLETENESS as COMPLETENESS_IDS,
    CREATOR_HERO as HERO_IDS,
    CREATOR_HOME as IDS,
} from "@/constants/testIds";
import { formatInr } from "@/lib/compensation";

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
                    Until it&apos;s lifted you can&apos;t pitch for new briefs or book a new
                    slot. Work you&apos;re already booked on carries on as normal. Reply to
                    our WhatsApp or write in through{" "}
                    <Link to="/contact" className="underline underline-offset-4 hover:no-underline">
                        the contact page
                    </Link>{" "}
                    and we&apos;ll go through it with you.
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
                Your profile is finished but we haven't seen it yet.{" "}
                <Link
                    to="/onboarding/creator"
                    data-testid="profile-ready-link"
                    className="underline underline-offset-4 hover:no-underline"
                >
                    Send it for review
                </Link>{" "}
                and we'll come back within 48 hours.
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
                Thanks — your profile is with the WeAre team. Reviews usually finish
                within 48 hours, and briefs open up to you the moment you're approved.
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
                Your profile is under review. You'll be able to pitch on briefs as
                soon as the team approves it — usually within 48 hours.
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
                Your profile wasn't approved yet.{" "}
                <Link to="/onboarding/creator" className="underline underline-offset-4 hover:no-underline">
                    Update it
                </Link>{" "}
                and we'll take another look.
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
                You're still live and visible to brands. We're just taking a second
                look at the details you changed
                {/* **Which ones, on the home page too.** The names were on
                    the payload and only `/profile` printed them. */}
                {profile?.pending_review_fields?.length > 0 ? (
                    <span data-testid={BLOCK_IDS.recheckFields}>
                        {": "}
                        {profile.pending_review_fields.join(", ")}
                    </span>
                ) : null}
                . New pitches wait until we&apos;ve looked; work you&apos;re already on
                carries on.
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
                Add your UPI ID and PAN so we can pay you — we can't release a payout
                without them.{" "}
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
        <Button tabIndex={-1} asChild className={PRIMARY_BUTTON + " md:w-auto md:min-w-[15rem]"}>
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

const Focus = ({ focus }) => (
    <section
        data-testid={IDS.focus}
        className={
            "relative flex flex-col justify-end overflow-hidden rounded-[1.75rem] bg-foreground " +
            // With no photograph to show, a tall card is an empty one.
            (focus.campaign ? "min-h-[26rem] lg:min-h-[32rem]" : "min-h-[15rem] lg:min-h-[20rem]")
        }
    >
        {focus.campaign && (
            <div className="absolute inset-0">
                <CampaignCover
                    campaign={focus.campaign}
                    ratio="h-full"
                    rounded="rounded-none"
                    className="border-0"
                    priority
                />
            </div>
        )}
        <div aria-hidden="true" className="shoot-shade absolute inset-0" />
        <div className="relative p-5 md:p-8">
            <h1 className="app-title !text-brand-white">{focus.title}</h1>
            <p className="mt-1.5 max-w-xl text-body-lg text-brand-white">{focus.line}</p>
            <div className="mt-5">
                <FocusAction focus={focus} />
            </div>
        </div>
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
                title: "Asked to take a post down",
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
                line: row.dispute?.state === "open" ? "On hold while we look into it" : row.next_action?.label,
            }),
        );

    const invited = (data.invitations || []).filter((i) => i.open && i.id !== focus.id);
    if (invited.length > 0) {
        rows.push({
            key: "invitations",
            to: "/dashboard/work?tab=waiting",
            Icon: Mail,
            urgent: true,
            title: "You're invited",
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
            title: pitches + pending === 1 ? "Your pitch is in" : "Your pitches are in",
            line:
                pending > 0
                    ? "Waiting for us to finish checking your profile"
                    : "We'll tell you as soon as there's an answer",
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

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
                        <SafeSection name="focus" label="What's next couldn't load">
                            <Reveal index={0} className="min-w-0">
                                <Focus focus={focus} />
                            </Reveal>
                        </SafeSection>

                        <div className="min-w-0 space-y-4">
                            <Reveal index={1} className="grid grid-cols-2 gap-4">
                                <Tile
                                    to="/dashboard/payments"
                                    label="On its way"
                                    value={formatInr(data.earnings?.pending_earnings ?? 0)}
                                    testid={HERO_IDS.pending}
                                />
                                <Tile
                                    to="/campaigns"
                                    label="Briefs for you"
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
                    </div>
                </div>
            )}
        </CreatorPage>
    );
}
