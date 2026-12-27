// The creator's own page: who they are, what they have earned, and a short list
// of everything about the account.
//
// `/profile` is the hub and `/profile/:section` is each thing it lists, so
// checking an account number and checking what a brand sees are two pages
// rather than two ends of one. All of it is read-only except the switches in
// Settings and the tags: editing is the builder, reached from here.
//
// It also carries the re-check notice. A creator who changes their handle or
// their UPI can't pitch on anything new until we have looked again, and the
// page about them is where they are certain to see that.
import React, { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
    AlertTriangle,
    ArrowRight,
    BadgeCheck,
    Facebook,
    Instagram,
    LogOut,
    SlidersHorizontal,
    Youtube,
} from "lucide-react";

import DeleteAccount from "@/components/account/DeleteAccount";
import { SafeSection } from "@/components/ErrorBoundary";
import CreatorPage, { BackLink, ErrorNote, Tile } from "@/components/creator/CreatorPage";
import PlatformProtections from "@/components/creator/PlatformProtections";
import { Reveal, formatCompact } from "@/components/creator/shared";
import useCreatorDashboard from "@/components/creator/useCreatorDashboard";
import TagEditor from "@/components/tags/TagEditor";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ADDRESS, CREATOR_HERO as HERO_IDS, CREATOR_PROFILE as IDS } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError, mediaUrl } from "@/lib/api";
import { categoryLabel } from "@/lib/categories";
import { formatInr } from "@/lib/compensation";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { formatLatLng, googleMapsLink, staticMapUrl } from "@/lib/googleMaps";
import { payoutMethodLabel } from "@/lib/payout";

const Row = ({ label, children, testid }) => (
    <div>
        <dt className="text-meta text-muted-foreground">{label}</dt>
        <dd data-testid={testid} className="mt-1 text-body font-medium">
            {children || <span className="text-muted-foreground">Not added</span>}
        </dd>
    </div>
);

const Chips = ({ values, testid }) =>
    values?.length ? (
        <div data-testid={testid} className="flex flex-wrap gap-2">
            {values.map((v) => (
                <span key={v} className="rounded-chip bg-muted px-3.5 py-1.5 text-meta font-medium">
                    {categoryLabel(v)}
                </span>
            ))}
        </div>
    ) : null;

const Section = ({ title, children, testid }) => (
    <section data-testid={testid} className="rounded-xl bg-card p-5 shadow-card md:p-6">
        <h2 className="text-h3">{title}</h2>
        <div className="mt-4">{children}</div>
    </section>
);

/** One place to go, in the list on the hub. */
const Place = ({ to, title, line, testid }) => (
    <li>
        <Link
            to={to}
            data-testid={testid}
            className="flex min-h-[4.5rem] items-center gap-4 px-5 py-3 transition-colors duration-150 hover:bg-muted"
        >
            <span className="min-w-0 flex-1">
                <span className="block text-body-lg font-semibold">{title}</span>
                <span className="mt-0.5 block truncate text-meta text-muted-foreground">
                    {line}
                </span>
            </span>
            <ArrowRight aria-hidden="true" className="h-5 w-5 flex-none" />
        </Link>
    </li>
);

/**
 * Consent to being featured on the homepage, withdrawable in one tap.
 *
 * **Optimistic, with a rollback.** The switch moves under the finger and the
 * request follows; if it fails the switch goes back and says so. The other
 * order — waiting on the network before the control moves — is what makes a
 * toggle feel broken on the connection this product is actually used on.
 *
 * `PUT /creator/profile` writes only the keys it is sent, so a body carrying
 * one boolean touches one field. That is the whole reason this can be its own
 * control rather than a form.
 */
function FeaturingToggle({ value, onSaved }) {
    const [on, setOn] = useState(Boolean(value));
    const [saving, setSaving] = useState(false);

    // The server is the truth: a save elsewhere, or a reload, resets this.
    useEffect(() => setOn(Boolean(value)), [value]);

    const change = async (next) => {
        setOn(next);
        setSaving(true);
        try {
            await api.put("/creator/profile", { homepage_opt_in: next });
            onSaved?.(next);
            notifySuccess(next ? "Home page listing turned on" : "Removed from the home page");
        } catch (err) {
            setOn(!next);
            notifyError(err, { fallback: "The setting couldn't be saved." });
        } finally {
            setSaving(false);
        }
    };

    return (
        <label htmlFor={IDS.homepageOptIn} className="flex cursor-pointer items-start gap-4">
            <Switch
                id={IDS.homepageOptIn}
                data-testid={IDS.homepageOptIn}
                checked={on}
                disabled={saving}
                onCheckedChange={change}
                className="mt-0.5"
            />
            <span className="text-body">
                <span className="block font-semibold">
                    Show my profile on the WeAre Creators home page.
                </span>
                <span
                    data-testid={IDS.homepageOptInState}
                    className="mt-1.5 block text-meta leading-relaxed text-muted-foreground"
                >
                    {on
                        ? "Your name, photo, Instagram handle, city and topics can appear on our home page. Your number, fee and follower count never do. Turn this off and you are removed immediately."
                        : "You are not shown on the home page. If you turn this on, your name, photo, handle, city and topics can appear there."}
                </span>
            </span>
        </label>
    );
}

/** Changed something worth checking again: what, and what it holds up. */
const RecheckNotice = ({ profile }) => {
    // Verified *and* waiting on us to look again: they keep their place, but
    // new pitches wait. The server decides this; the page is reading it back.
    if (profile.verification_status !== "verified" || !profile.pending_review) return null;
    return (
        <div data-testid={IDS.recheckNotice} className="rounded-xl bg-state-pending-wash p-5">
            <p className="flex items-center gap-2 text-body-lg font-semibold">
                <AlertTriangle aria-hidden="true" className="h-5 w-5 flex-none" />
                Changes in review
            </p>
            <p className="mt-2 text-body leading-relaxed">
                You changed{" "}
                <span data-testid={IDS.recheckFields}>
                    {(profile.pending_review_fields || []).join(", ") ||
                        "some details"}
                </span>
                . We are reviewing them, usually within 48 hours, before you can apply to new campaigns. Work you are already accepted for is not affected.
            </p>
        </div>
    );
};

const BADGE = {
    verified: "Verified",
    pending: "In review",
    rejected: "Not verified",
};

/** Pending means two things: ours to check, or theirs to finish and send. */
const standing = (profile) => {
    if (profile.verification_status === "pending" && !profile.submitted_for_review_at) {
        return "Not submitted yet";
    }
    return BADGE[profile.verification_status] || BADGE.pending;
};

/** Who they are, where they stand, and the way into settings. */
const NameCard = ({ profile }) => {
    const photo = profile.profile_image_url;
    const name = profile.name || "Your name";
    const verified = profile.verification_status === "verified";
    const about = [
        profile.follower_count != null && `${formatCompact(profile.follower_count)} followers`,
        profile.city,
    ]
        .filter(Boolean)
        .join(", ");
    return (
        <section
            data-testid={HERO_IDS.section}
            className="flex items-start gap-4 rounded-xl border border-border bg-card p-4 md:p-5"
        >
            <span className="grid h-20 w-20 flex-none place-items-center overflow-hidden rounded-lg bg-muted">
                {photo ? (
                    <img
                        src={mediaUrl(photo)}
                        alt=""
                        width={80}
                        height={80}
                        data-testid={HERO_IDS.photo}
                        className="h-full w-full object-cover"
                    />
                ) : (
                    <span
                        aria-hidden="true"
                        data-testid={HERO_IDS.monogram}
                        className="text-h2 font-semibold text-muted-foreground"
                    >
                        {name.charAt(0).toUpperCase()}
                    </span>
                )}
            </span>
            <div className="min-w-0 flex-1">
                <h1 className="app-title break-words">
                    <span data-testid={IDS.name}>{name}</span>
                </h1>
                {about && <p className="mt-1 text-body text-muted-foreground">{about}</p>}
                <span
                    data-testid={IDS.status}
                    className={
                        "mt-2.5 inline-flex items-center gap-1.5 rounded-chip px-2.5 py-1 text-meta font-semibold " +
                        (verified ? "bg-state-approved-wash text-state-approved" : "bg-muted text-foreground")
                    }
                >
                    {verified && <BadgeCheck aria-hidden="true" className="h-4 w-4" />}
                    {standing(profile)}
                </span>
            </div>
            <Link
                to="/profile/settings"
                data-testid={IDS.settings}
                aria-label="Settings"
                className="grid h-11 w-11 flex-none place-items-center rounded-control border border-line text-foreground transition-colors duration-150 hover:bg-muted"
            >
                <SlidersHorizontal aria-hidden="true" className="h-5 w-5" />
            </Link>
        </section>
    );
};

const Hub = ({ profile }) => {
    const { user } = useAuth();
    const { data } = useCreatorDashboard(user);
    const paid = (data?.payments || []).filter((p) => p.state === "paid").length;
    const niches = (profile.niches || []).slice(0, 3).map(categoryLabel).join(", ");

    return (
        <Reveal className="space-y-4">
            <RecheckNotice profile={profile} />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
                <div className="space-y-4">
                    <NameCard profile={profile} />
                    <div className="grid grid-cols-2 gap-4">
                        <Tile
                            to="/dashboard/payments"
                            label="Payments due"
                            value={formatInr(data?.earnings?.pending_earnings ?? 0)}
                            testid={HERO_IDS.pending}
                        />
                        <Tile
                            to="/dashboard/payments"
                            label="Earned"
                            value={formatInr(data?.earnings?.lifetime_earned ?? 0)}
                            testid={HERO_IDS.lifetime}
                        />
                    </div>
                </div>
                <ul className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card">
                    <Place
                        to="/profile/about"
                        title="Your profile"
                        line={niches ? `What brands see: ${niches}` : "What a brand sees"}
                        testid={IDS.row("about")}
                    />
                    <Place
                        to="/profile/pay"
                        title="Payout details"
                        line={payoutMethodLabel(profile.payout_method) || "Not added yet"}
                        testid={IDS.row("pay")}
                    />
                    <Place
                        to="/profile/address"
                        title="Address"
                        line="Visible to our team only, never to a brand"
                        testid={IDS.row("address")}
                    />
                    <Place
                        to="/dashboard/payments"
                        title="Payments"
                        line={paid === 0 ? "None yet" : `${paid} so far`}
                        testid={IDS.row("payments")}
                    />
                    <Place
                        to="/profile/settings"
                        title="Settings"
                        line="Password, home page, log out"
                        testid={IDS.row("settings")}
                    />
                </ul>
            </div>
            <SafeSection name="protections">
                <PlatformProtections protections={data?.platform_protections} />
            </SafeSection>
        </Reveal>
    );
};

const About = ({ profile }) => (
    <>
        {profile.about && (
            <Section title="About you" testid={IDS.about}>
                <p className="whitespace-pre-line text-body leading-relaxed">{profile.about}</p>
            </Section>
        )}

        <Section title="Platforms" testid={IDS.channels}>
            <dl className="grid gap-5 sm:grid-cols-2">
                <Row label="Instagram" testid={IDS.instagram}>
                    {profile.instagram_handle && (
                        <a
                            href={
                                profile.instagram_profile_url ||
                                `https://instagram.com/${profile.instagram_handle}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 transition-colors duration-150 hover:underline"
                        >
                            <Instagram className="h-3.5 w-3.5" />@{profile.instagram_handle}
                        </a>
                    )}
                </Row>
                <Row label="Followers" testid={IDS.followers}>
                    {profile.follower_count != null
                        ? profile.follower_count.toLocaleString("en-IN")
                        : null}
                </Row>
                <Row label="YouTube" testid={IDS.youtube}>
                    {profile.youtube_url && (
                        <a
                            href={profile.youtube_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 break-all transition-colors duration-150 hover:underline"
                        >
                            <Youtube className="h-3.5 w-3.5 flex-none" />
                            {profile.youtube_url}
                        </a>
                    )}
                </Row>
                <Row label="Facebook" testid={IDS.facebook}>
                    {profile.facebook_url && (
                        <a
                            href={profile.facebook_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 break-all transition-colors duration-150 hover:underline"
                        >
                            <Facebook className="h-3.5 w-3.5 flex-none" />
                            {profile.facebook_url}
                        </a>
                    )}
                </Row>
            </dl>
        </Section>

        <Section title="Your work" testid={IDS.work}>
            <dl className="space-y-5">
                <Row label="Genres">
                    <Chips values={profile.genres} testid={IDS.genres} />
                </Row>
                <Row label="Types of campaign">
                    <Chips values={profile.niches} testid={IDS.niches} />
                </Row>
                <Row label="Platforms">
                    <Chips values={profile.platforms} />
                </Row>
                <Row label="Your usual fee" testid={IDS.rate}>
                    {profile.base_rate != null ? formatInr(profile.base_rate) : null}
                </Row>
            </dl>
        </Section>

        {/* The tags briefs are matched on, editable here because suggestions
            from Instagram arrive after onboarding, and this is where they are
            kept or removed. */}
        <TagEditor endpoint="/creator/tags" decide title="Tags used to match you with campaigns" />
    </>
);

const Pay = ({ profile }) => (
    <>
        <Section
            title={payoutMethodLabel(profile.payout_method) || "Not added yet"}
            testid={IDS.payout}
        >
            <dl className="grid gap-5 sm:grid-cols-2">
                {/* The creator's own screen, so these are the
                    real values — they are theirs, and checking
                    a digit against a passbook is the reason
                    this page exists. Everywhere else they are
                    masked. */}
                {profile.payout_upi && (
                    <Row label="UPI ID" testid={IDS.upi}>
                        {profile.payout_upi}
                    </Row>
                )}
                {profile.payout_account_name && (
                    <Row label="Account name">{profile.payout_account_name}</Row>
                )}
                {profile.payout_account_number && (
                    <>
                        <Row label="Account number">{profile.payout_account_number}</Row>
                        <Row label="IFSC">{profile.payout_ifsc}</Row>
                    </>
                )}
                <Row label="PAN">{profile.pan}</Row>
                <Row label="GSTIN">{profile.gstin}</Row>
            </dl>
            <p className="mt-4 text-meta text-muted-foreground">
                If you change any of these, we review your profile again before you can apply to new campaigns.
            </p>
        </Section>
    </>
);

const Address = ({ profile }) => {
    const mapsHref = googleMapsLink({
        lat: profile.location_lat,
        lng: profile.location_lng,
        placeId: profile.location_place_id,
        address: profile.full_address,
    });
    const staticMap = staticMapUrl({
        lat: profile.location_lat,
        lng: profile.location_lng,
        height: 180,
    });
    return (
        <>
            <Section title="Contact and address" testid={IDS.location}>
                <dl className="grid gap-5 sm:grid-cols-2">
                    <Row label="City">{profile.city}</Row>
                    <Row label="Neighbourhood">{profile.address}</Row>
                    <Row label="Email">{profile.email}</Row>
                </dl>
                <div className="mt-5 border-t border-border pt-5">
                    <Row label="Full address" testid={IDS.address}>
                        <span className="whitespace-pre-line">{profile.full_address}</span>
                    </Row>
                    <p className="mt-2 text-meta text-muted-foreground">
                        Visible to the WeAre team only. Used for deliveries and invitations.
                    </p>
                    {/* The saved pin, read-only — a static image, so
                        this page never loads a map script. */}
                    {staticMap && (
                        <img
                            src={staticMap}
                            alt="Your saved location"
                            width={640}
                            height={180}
                            data-testid={ADDRESS.miniMap}
                            className="mt-4 w-full rounded-md border border-border media-frame"
                        />
                    )}
                    {profile.location_lat != null && (
                        <p className="mt-2 text-meta text-muted-foreground">
                            Pin at{" "}
                            <span className="text-foreground/70">
                                {formatLatLng(profile.location_lat, profile.location_lng)}
                            </span>
                            {mapsHref && (
                                <>
                                    {" · "}
                                    <a
                                        href={mapsHref}
                                        target="_blank"
                                        rel="noreferrer"
                                        data-testid={ADDRESS.openInMaps}
                                        className="font-semibold underline underline-offset-4 transition-colors duration-150 hover:underline"
                                    >
                                        Open in Google Maps
                                    </a>
                                </>
                            )}
                        </p>
                    )}
                </div>
            </Section>
        </>
    );
};

const Settings = ({ profile, onProfile }) => {
    const { logout } = useAuth();
    const navigate = useNavigate();
    const leave = async () => {
        navigate("/", { replace: true });
        await logout();
    };
    return (
        <>
            {/* **Consent, one tap and saved on the switch.** Somebody who wants
                off the homepage wants off it now; opening a form, finding the
                section and pressing Save is three chances to give up. */}
            <Section title="Home page" testid={IDS.featuring}>
                <FeaturingToggle
                    value={profile.homepage_opt_in}
                    onSaved={(next) => onProfile((p) => ({ ...p, homepage_opt_in: next }))}
                />
            </Section>

            <ul className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card">
                <Place
                    to="/account/password"
                    title="Password"
                    line="Change your sign-in password"
                    testid={IDS.password}
                />
                <Place to="/terms" title="Terms" line="Your agreement with us" />
                <Place to="/privacy" title="Privacy" line="What we store, and for how long" />
            </ul>

            <Button
                type="button"
                variant="outline"
                onClick={leave}
                data-testid={IDS.logout}
                className="h-[3.25rem] w-full rounded-control text-body-lg font-semibold"
            >
                <LogOut className="mr-2 h-5 w-5" />
                Log out
            </Button>

            {/* Last, deliberately: a right that has to be reachable, not a thing
                to put in front of somebody who came to change a password. */}
            <DeleteAccount />
        </>
    );
};

// Each opened from the hub. `edit` is what the button beside the title says,
// and `step` the builder screen it opens.
const PAGES = {
    about: { title: "Your profile", edit: "Edit", step: "review", Body: About },
    pay: { title: "Payout details", edit: "Change", step: "pay", Body: Pay },
    address: { title: "Address", edit: "Change", step: "address", Body: Address },
    settings: { title: "Settings", Body: Settings },
};

export default function CreatorProfile() {
    const { section } = useParams();
    const [profile, setProfile] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/creator/profile");
            setProfile(data);
            setError("");
        } catch (err) {
            setError(formatApiError(err));
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const page = section ? PAGES[section] : null;
    if (section && !page) return <Navigate to="/profile" replace />;

    return (
        <CreatorPage testid={IDS.page} narrow={Boolean(page)}>
            {page && (
                <header className="mb-5 flex items-center gap-4">
                    <BackLink to="/profile" label="Back to your account" />
                    <h1 className="app-title min-w-0 flex-1">{page.title}</h1>
                    {page.edit && (
                        <Button
                            asChild
                            variant="outline"
                            className="h-11 flex-none rounded-control px-5 text-body font-semibold"
                        >
                            <Link
                                to={`/onboarding/creator?step=${page.step}`}
                                state={page.step === "review" ? undefined : { back: `/profile/${section}` }}
                                data-testid={IDS.edit}
                            >
                                {page.edit}
                            </Link>
                        </Button>
                    )}
                </header>
            )}

            {error && !profile ? (
                <ErrorNote>{error}</ErrorNote>
            ) : !profile ? (
                <div aria-hidden="true" className="space-y-4">
                    <Skeleton className="h-[15rem] rounded-xl" />
                    <Skeleton className="h-[8.5rem] rounded-xl" />
                    <Skeleton className="h-[18rem] rounded-xl" />
                </div>
            ) : page ? (
                <Reveal className="space-y-4">
                    <RecheckNotice profile={profile} />
                    <page.Body profile={profile} onProfile={setProfile} />
                </Reveal>
            ) : (
                <Hub profile={profile} />
            )}
        </CreatorPage>
    );
}
