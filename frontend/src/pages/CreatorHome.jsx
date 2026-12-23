// The creator's home.
//
// Its own file since the app was split by route: `/dashboard` is two surfaces
// behind one path, and while this lived in `Dashboard.jsx` beside the
// dispatcher, a brand opening their own home downloaded the whole creator
// dashboard to get there — and vice versa.
//
// Above the fold, without scrolling: who am I (a photo big enough to say so),
// what I've earned, what I'm working on and what I do next. Everything else —
// briefs that might suit them, past pitches, the money ledger — lives in tabs
// below the live work. The first version stacked all of it vertically and the
// page was mostly scrolling; the one thing that must never go behind a tab is
// the active work, because a venue address in a drawer is a creator lost on a
// footpath. Status banners and the completeness nudge also stay outside the
// tabs: a blocked account is not a section, it is the situation.
//
// Motion is entrance-only and functional. Nothing on this page keeps moving
// once it has arrived, and every piece of it checks prefers-reduced-motion.
import React, { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Ban, Clock, RotateCw, Send, Sparkles, Wallet, XCircle } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import { Navbar } from "@/components/Navbar";
import { api, formatApiError } from "@/lib/api";
import {
    CREATOR_ACTIVE as ACTIVE_IDS,
    CREATOR_APPLICATIONS as APPLICATIONS_IDS,
    CREATOR_BLOCK as BLOCK_IDS,
    CREATOR_COMPLETENESS as COMPLETENESS_IDS,
    CREATOR_EARNINGS as EARNINGS_IDS,
    CREATOR_HOME as IDS,
    CREATOR_SUGGESTED as SUGGESTED_IDS,
} from "@/constants/testIds";
import { HomeSkeleton, Reveal } from "@/components/creator/shared";
import { SafeSection } from "@/components/ErrorBoundary";
import Hero from "@/components/creator/Hero";
import Completeness from "@/components/creator/Completeness";
import VerificationExpiry from "@/components/VerificationExpiry";
import HeldApplications from "@/components/creator/HeldApplications";
import ActiveCampaigns from "@/components/creator/ActiveCampaigns";
import Suggested from "@/components/creator/Suggested";
import Applications from "@/components/creator/Applications";
import Earnings from "@/components/creator/Earnings";
import Finished from "@/components/creator/Finished";
import PlatformProtections from "@/components/creator/PlatformProtections";

// ---------------------------------------------------------------------------
// Banners
// ---------------------------------------------------------------------------

const Banner = ({ Icon, tone, testid, children }) => (
    <div
        data-testid={testid}
        className={"flex items-start gap-3 rounded-md border p-4 text-body leading-relaxed " + tone}
    >
        <Icon className="mt-0.5 h-4 w-4 flex-none" />
        <p>{children}</p>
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
                className="rounded-md border border-state-rejected/30 bg-state-rejected-wash p-5 text-state-rejected"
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
                tone="border-primary/30 bg-primary/10 text-primary"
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
                tone="border-primary/30 bg-primary/10 text-primary"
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
                tone="border-state-pending/30 bg-state-pending-wash text-state-pending"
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
                tone="border-state-rejected/30 bg-state-rejected-wash text-state-rejected"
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
                tone="border-state-progress/30 bg-state-progress-wash text-state-progress"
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
                tone="border-primary/30 bg-primary/10 text-primary"
            >
                Add your UPI ID and PAN so we can pay you — we can't release a payout
                without them.{" "}
                <Link
                    to="/onboarding/creator"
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
// The page
// ---------------------------------------------------------------------------

export default function CreatorHome({ user, justOnboarded }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    // Distinct from `!data`: a refresh after booking keeps the page on screen
    // rather than replacing everything the creator was reading with skeletons.
    const [refreshing, setRefreshing] = useState(false);

    const load = useCallback(async () => {
        setRefreshing(true);
        try {
            const res = await api.get("/creator/dashboard");
            setData(res.data);
            setError("");
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const groups = data?.collaborations || {};
    const loading = !data && !error;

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

    // Completeness can drop out — at 100% there is nothing to say, and an
    // empty wrapper would leave a gap where a panel used to be.
    const completeness = data?.profile_completeness;
    const showCompleteness = Boolean(
        completeness &&
            !completeness.complete &&
            (completeness.missing || []).length > 0,
    );
    // **The page leads with whatever the creator opened it for.** Measured on
    // a 390px phone, the live work began 1,257px down — a screen and a half of
    // identity and notices first — and the first button a creator could press
    // was at 2,182px, against this page's own rule that status, active work and
    // the next action are visible without scrolling. So the order follows the
    // state rather than being fixed: with work on, the work leads and the
    // header follows it; with none, the header leads, which is right for the
    // creator whose next move is to finish a profile and go and find a brief.
    // A blocking banner is neither — it is the situation, and leads both.
    const hasLiveWork = (groups.active || []).length > 0;
    const suggestedCount = (data?.suggested_campaigns || []).length;
    // Invitations sit in this tab and count toward its badge: an invitation
    // the creator has not answered is the most actionable thing in there, and
    // a badge that ignores it is a badge that says "nothing for you".
    const applicationsCount =
        (groups.applied || []).length +
        (groups.declined || []).length +
        (data?.invitations || []).filter((i) => i.open).length;

    // Built once and placed by the flag below: naming the runs is what lets
    // the order change without either arrangement remounting the other's
    // subtree, and keeps one copy of each panel rather than two.
    const banners = data ? (
        <>
                        <SafeSection name="banners" className="mt-8">
                            <StatusBanners
                                profile={data.profile}
                                completeness={data.profile_completeness}
                                justOnboarded={justOnboarded}
                            />
                        </SafeSection>
        </>
    ) : null;
    const hero = data ? (
        <>
{/* Six panels off one payload, each rendering a
                            different slice of it. A creator whose earnings row
                            has an unexpected shape should still see what they
                            are booked on this week — before this, that one bad
                            row blanked the page and the creator's evidence was
                            "the app is broken". */}
                        <SafeSection name="hero" label="Your header couldn't load">
                            <Reveal index={0}>
                                <Hero
                                    user={user}
                                    profile={data.profile}
                                    earnings={data.earnings}
                                />
                            </Reveal>
                        </SafeSection>
        </>
    ) : null;
    const notices = data ? (
        <>
<ConfirmEmailNotice className="mt-8" />
                        

                        {/* **Outside the tabs, like every other status.** A
                            check that is about to run out is the situation
                            rather than a section, and the profile form is the
                            one screen a verified creator has no reason to
                            open — so telling them there would be telling them
                            nowhere. Renders nothing until the window opens. */}
                        <SafeSection name="revalidate" className="mt-4">
                            <VerificationExpiry
                                verification={data.profile?.verification}
                                kind="creator"
                                onConfirmed={load}
                            />
                        </SafeSection>

                        {showCompleteness && (
                            <SafeSection name="completeness" className="mt-10 md:mt-12">
                                <Reveal index={1} data-testid={COMPLETENESS_IDS.section}>
                                    <Completeness completeness={completeness} />
                                </Reveal>
                            </SafeSection>
                        )}
        </>
    ) : null;
    const liveWork = data ? (
        <>
{/* **Above the live work, and outside the tabs.** A
                            creator with held pitches has one question — do I
                            have to do this again — and burying the answer in
                            a drawer is answering it with "look for it". */}
                        <SafeSection name="held" className="mt-10 md:mt-12">
                            <HeldApplications
                                held={data.held_applications}
                                resolved={data.held_resolved}
                                outstanding={data.verification_outstanding}
                                onChanged={load}
                            />
                        </SafeSection>

                        {/* The live work stays outside the tabs, always. This
                            is the reason the page gets opened, and a venue
                            address in a drawer is a creator lost on a
                            footpath. */}
                        <SafeSection name="active" className="mt-10 md:mt-12">
                            <Reveal index={2} data-testid={ACTIVE_IDS.section}>
                                <ActiveCampaigns
                                    collaborations={groups.active}
                                    onRefresh={load}
                                />
                            </Reveal>
                        </SafeSection>
        </>
    ) : null;

    return (
        <div data-testid={IDS.page} className="min-h-screen bg-background grain-page">
            <Navbar />

            <main className="mx-auto max-w-6xl px-5 py-8 md:px-6 md:py-14">
                {loading && <HomeSkeleton testid={IDS.skeleton} />}

                {error && !data && (
                    <p
                        data-testid={IDS.error}
                        className="rounded-md border border-state-rejected/25 bg-state-rejected-wash px-4 py-3 text-meta text-state-rejected"
                    >
                        {error}
                    </p>
                )}

                {data && (
                    <>
                                                {banners}
                        {hasLiveWork ? (
                            <>
                                {liveWork}
                                {hero}
                                {notices}
                            </>
                        ) : (
                            <>
                                {hero}
                                {notices}
                                {liveWork}
                            </>
                        )}

                        {/* Everything a creator consults rather than acts on,
                            one drawer each. Radix tabs, so arrow keys walk the
                            strip and the panels stay in the accessibility
                            tree's good books. */}
                        <SafeSection name="drawers" className="mt-10 md:mt-14">
                            <Reveal index={3}>
                                <Tabs defaultValue="suggested" data-testid={IDS.tabs}>
                                    <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-full border border-border bg-card/60 p-1.5">
                                        {[
                                            {
                                                value: "suggested",
                                                label: "For you",
                                                count: suggestedCount,
                                            },
                                            {
                                                value: "applications",
                                                label: "Applications",
                                                count: applicationsCount,
                                            },
                                            {
                                                value: "finished",
                                                label: "Finished",
                                                // A takedown waiting on them is
                                                // the one thing in here to act on.
                                                count: (groups.completed || []).filter(
                                                    (r) => r.can_respond_takedown,
                                                ).length,
                                            },
                                            { value: "earnings", label: "Earnings" },
                                        ].map((t) => (
                                            <TabsTrigger
                                                key={t.value}
                                                value={t.value}
                                                data-testid={IDS.tab(t.value)}
                                                className="min-h-[2.5rem] flex-none rounded-full px-4 text-label text-muted-foreground transition-colors duration-200 data-[state=active]:bg-primary/15 data-[state=active]:text-primary"
                                            >
                                                {t.label}
                                                {t.count > 0 && (
                                                    <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-label tabular-nums text-foreground/70">
                                                        {t.count}
                                                    </span>
                                                )}
                                            </TabsTrigger>
                                        ))}
                                    </TabsList>

                                    <TabsContent value="suggested" className="mt-8">
                                        <SafeSection name="suggested">
                                            <div data-testid={SUGGESTED_IDS.section}>
                                                <Suggested campaigns={data.suggested_campaigns} />
                                            </div>
                                        </SafeSection>
                                    </TabsContent>
                                    <TabsContent value="applications" className="mt-8">
                                        <SafeSection name="applications">
                                            <div data-testid={APPLICATIONS_IDS.section}>
                                                <Applications
                                                    applied={groups.applied}
                                                    declined={groups.declined}
                                                    invitations={data?.invitations}
                                                    onChanged={load}
                                                />
                                            </div>
                                        </SafeSection>
                                    </TabsContent>
                                    <TabsContent value="finished" className="mt-8">
                                        <SafeSection name="finished">
                                            <Finished
                                                rows={groups.completed}
                                                onChanged={load}
                                            />
                                        </SafeSection>
                                    </TabsContent>
                                    <TabsContent value="earnings" className="mt-8">
                                        <SafeSection name="earnings">
                                            <div data-testid={EARNINGS_IDS.section}>
                                                <Earnings
                                                    payments={data.payments}
                                                    inPaymentCollabs={data.in_payment_collaborations}
                                                    earnings={data.earnings}
                                                />
                                            </div>
                                        </SafeSection>
                                    </TabsContent>
                                </Tabs>
                            </Reveal>
                        </SafeSection>

                        {/* **Below the tabs, and outside them.** It is not
                            something a creator acts on, so it has no business
                            competing with the live work — but it is also not
                            something to go looking for in a drawer, because
                            the moment it matters is the moment somebody is
                            deciding whether to answer a brand's DM. */}
                        <SafeSection name="protections" className="mt-12 md:mt-16">
                            <Reveal index={4}>
                                <PlatformProtections
                                    protections={data.platform_protections}
                                />
                            </Reveal>
                        </SafeSection>

                        <footer className="mt-16 flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-card/40 p-6 text-meta text-muted-foreground">
                            <p>
                                <span className="text-foreground">Signed in as</span>{" "}
                                {/* Accounts created over WhatsApp have no email. */}
                                {data.profile?.email || user.phone || user.name} ·{" "}
                                <span className="text-label text-primary">
                                    {user.role}
                                </span>
                            </p>
                            <button
                                type="button"
                                onClick={load}
                                disabled={refreshing}
                                data-testid={IDS.refresh}
                                className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-full border border-border px-4 text-label transition-colors duration-200 hover:border-primary/40 hover:text-primary disabled:opacity-50"
                            >
                                <RotateCw
                                    className={"h-3.5 w-3.5 " + (refreshing ? "animate-spin" : "")}
                                />
                                Refresh
                            </button>
                        </footer>
                    </>
                )}
            </main>
        </div>
    );
}
