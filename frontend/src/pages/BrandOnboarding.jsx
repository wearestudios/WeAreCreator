// Brand onboarding, and the verification that follows it.
//
// What a reviewer needs is on top: the business, the person and one paper. The
// button that sends it stays beside them, naming what is still missing.
// Everything a brand may answer some other day is folded underneath.
//
// It is one page rather than two because checking is invisible otherwise: an unverified brand can draft all day and only discovers the wall
// when it tries to publish. Saving is partial (`PUT /brand/profile` writes only
// what you send), so it can be filled in on different days;
// submitting is the thing that demands the full set, and it names what is
// missing rather than greying out a button.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { notifySuccess } from "@/lib/feedback";
import { ExternalLink, Plus, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError } from "@/lib/api";
import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import AppPage, { ErrorNote, FOCUS } from "@/components/app/AppPage";
import { More } from "@/components/app/Choices";
import { CARD, FIELD, FieldCard } from "@/components/admin/console/FieldCard";
import { SelectCard } from "@/components/admin/console/SelectCard";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import VerificationDocuments, {
    VerificationDocumentsSkeleton,
} from "@/components/brand/VerificationDocuments";
import { BRAND_LOGO, BRAND_PAGE, BRAND_VERIFICATION as IDS } from "@/constants/testIds";
import AddressPicker from "@/components/AddressPicker";
import VerificationExpiry from "@/components/VerificationExpiry";
import { brandPageUrl } from "@/lib/brandPage";
import { INDIAN_CITIES } from "@/lib/taxonomy";
// Fallbacks only: the server ships these lists on the profile response, so a
// dropdown can never offer a value the API refuses. These stand in for the
// first paint, before that response lands.
import {
    ANY_TIER,
    BUDGET_BANDS,
    CONTENT_TYPES,
    FOLLOWER_TIERS,
} from "@/lib/followerTiers";
import ImageUploadField, {
    FALLBACK_IMAGE_MIMES,
    FALLBACK_MAX_IMAGE_BYTES,
} from "@/components/ImageUploadField";
import { formatDate } from "@/lib/time";
// The full set the server accepts (CATEGORY_LITERAL), from the one list. This
// form used to name four of the eight, so a fashion, travel, wellness or
// real-estate brand had to file itself as "Lifestyle" — and that is the word
// its public page then prints.
import { CATEGORY_OPTIONS } from "@/lib/categories";
import { BUSINESS_TYPE_OPTIONS } from "@/lib/businessTypes";
import DeleteAccount from "@/components/account/DeleteAccount";
import HomepageLogoConsent from "@/components/brand/HomepageLogoConsent";

const FOLLOWER_TIER_OPTIONS = [...FOLLOWER_TIERS, ANY_TIER];

const SUGGESTED_AREAS = [
    "Bengaluru",
    "Mumbai",
    "Delhi NCR",
    "Hyderabad",
    "Pune",
    "Chennai",
    "Kolkata",
    "Goa",
    "Ahmedabad",
    "Jaipur",
    "Chandigarh",
    "Kochi",
];

const normalise = (v) => v.trim().replace(/\s+/g, " ");

/** Loose on purpose — the server has the authoritative EmailStr check, and a
 *  clever regex here only ever rejects somebody's real address. */
const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

const BIG_PILL = `h-[3.25rem] rounded-pill px-6 text-body font-semibold transition-colors duration-150 disabled:opacity-50 ${FOCUS}`;
const RED = "bg-primary text-primary-foreground hover:bg-primary/90";
const QUIET = "bg-muted hover:bg-border";

/** How the four verification states read to the person in them. */
const STATE_PRESENTATION = {
    unsubmitted: {
        title: "What happens next",
        body: "We check it, usually within 48 hours. You can write briefs meanwhile.",
    },
    pending_verification: {
        title: "We are checking it",
        body: "You can write briefs meanwhile. They go out once this clears.",
    },
    verified: {
        title: "You are checked",
        body: "Your briefs can go live.",
    },
    rejected: {
        title: "We couldn't check this yet",
        body: "Fix this and send it again.",
    },
};

function StateBanner({ state, reason, submittedAt }) {
    const p = STATE_PRESENTATION[state] || STATE_PRESENTATION.unsubmitted;
    return (
        <div data-testid={IDS.stateBanner} data-state={state}>
            <p className="text-h3 font-semibold">{p.title}</p>
            {/* The reason we refused, quoted. "Not verified" on its own just
                generates a support email. */}
            {state === "rejected" && reason && (
                <p
                    data-testid={IDS.rejectionReason}
                    className="mt-3 rounded-lg bg-state-rejected-wash p-4 text-body"
                >
                    {reason}
                </p>
            )}
            <p className="mt-2 text-body text-muted-foreground">{p.body}</p>
            {state === "pending_verification" && submittedAt && (
                <p className="mt-1 text-meta text-muted-foreground">
                    Sent {formatDate(submittedAt)}
                </p>
            )}
        </div>
    );
}

/** One question on its own card, with its error line once it's been left. */
function Field({ name, label, value, onChange, onBlur, problem, hint, multiline = false, className = "", ...rest }) {
    const Control = multiline ? "textarea" : "input";
    return (
        <label className={`${CARD} ${problem ? "border-state-danger" : ""} ${className}`}>
            <span className="block text-meta text-muted-foreground">{label}</span>
            <Control
                data-testid={IDS.field(name)}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onBlur={onBlur}
                aria-invalid={problem ? "true" : undefined}
                aria-describedby={problem ? `bv-${name}-error` : undefined}
                className={`${FIELD} mt-0.5 block disabled:opacity-100 ${multiline ? "resize-none" : ""}`}
                {...rest}
            />
            {problem ? (
                <span
                    id={`bv-${name}-error`}
                    data-testid={IDS.fieldError(name)}
                    className="mt-1 block text-meta text-state-danger"
                >
                    {problem}
                </span>
            ) : (
                hint && <span className="mt-1 block text-meta text-muted-foreground">{hint}</span>
            )}
        </label>
    );
}

export default function BrandOnboarding() {
    const { user, refresh } = useAuth();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [submitError, setSubmitError] = useState("");
    const [verification, setVerification] = useState(null);

    // Basics
    const [businessName, setBusinessName] = useState("");
    const [category, setCategory] = useState("");
    const [areas, setAreas] = useState([]);
    const [areaInput, setAreaInput] = useState("");

    // The business, as a reviewer has to be able to match it to a document.
    const [legalName, setLegalName] = useState("");
    const [businessType, setBusinessType] = useState("");
    const [registeredAddress, setRegisteredAddress] = useState("");
    const [gstNumber, setGstNumber] = useState("");
    const [website, setWebsite] = useState("");

    // The person asking on its behalf.
    const [contactName, setContactName] = useState("");
    const [contactDesignation, setContactDesignation] = useState("");
    const [contactEmail, setContactEmail] = useState("");
    // The logo uploads against its own route the moment it is picked, rather
    // than riding on Save — it is a file, not a field, and there is no partial
    // save of half a picture.
    const [logoUrl, setLogoUrl] = useState(null);
    const [uploads, setUploads] = useState(null);
    // The creator-facing half. None of it is evidence of anything, so none of
    // it is locked once verified and none of it is required to submit — it is
    // what a creator reads on the brand's public page.
    const [tagline, setTagline] = useState("");
    // Permission for the logo on the public home page, plus the block the
    // server decides it from — approval, campaigns finished, eligibility and
    // the consent text itself. Held together so the control cannot work any
    // of it out for itself.
    const [logoOptIn, setLogoOptIn] = useState(false);
    const [logoBlock, setLogoBlock] = useState(null);
    const [about, setAbout] = useState("");
    const [city, setCity] = useState("");
    const [outlets, setOutlets] = useState([]);
    // What they're looking for. A standing preference rather than a line on
    // one brief — it feeds the ranking on every campaign this brand posts.
    // None of it is required to submit for verification: it is what we rank
    // on, not evidence of anything.
    const [contentTypes, setContentTypes] = useState([]);
    const [followerTier, setFollowerTier] = useState("");
    const [budgetBand, setBudgetBand] = useState("");
    // The option lists come from the server on the same response, so a
    // dropdown can never offer a value the API refuses.
    const [prefOptions, setPrefOptions] = useState(null);

    const [touched, setTouched] = useState({});
    const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));

    const addOutlet = () =>
        setOutlets((rows) => [
            ...rows,
            { name: "", address: "", area: "", city: city || "", lat: null, lng: null },
        ]);
    const patchOutlet = (i, patch) =>
        setOutlets((rows) => rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
    const removeOutlet = (i) => setOutlets((rows) => rows.filter((_, n) => n !== i));

    // True only when this is a genuinely empty profile. It decides where Save
    // goes: a brand arriving from signup expects to land on the dashboard,
    // while one who came back to fix its address expects to stay put and see
    // the rest of the screen.
    const firstRun = useRef(false);

    const applyProfile = useCallback(
        (data, { seedFirstRun = false } = {}) => {
            if (seedFirstRun) firstRun.current = !data.business_name;
            setBusinessName(data.business_name || user?.name || "");
            setCategory(data.category || "");
            setAreas(data.areas || []);
            setLegalName(data.legal_entity_name || "");
            setBusinessType(data.business_type || "");
            setRegisteredAddress(data.registered_address || "");
            setGstNumber(data.gst_number || "");
            setWebsite(data.website || "");
            setContactName(data.contact_person_name || user?.name || "");
            setContactDesignation(data.contact_person_designation || "");
            setContactEmail(data.contact_email || "");
            setLogoUrl(data.logo_url || null);
            setUploads(data.uploads || null);
            setTagline(data.tagline || "");
            setLogoOptIn(!!data.homepage_logo?.opted_in);
            setLogoBlock(data.homepage_logo || null);
            setAbout(data.about || "");
            setCity(data.city || "");
            setOutlets(data.outlets || []);
            setContentTypes(data.content_types || []);
            setFollowerTier(data.preferred_follower_tier || "");
            setBudgetBand(data.typical_budget_band || "");
            setPrefOptions(data.preferences || null);
            setVerification(data.verification || null);
        },
        [user],
    );

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const { data } = await api.get("/brand/profile");
                if (cancelled) return;
                applyProfile(data, { seedFirstRun: true });
            } catch (e) {
                if (!cancelled) setLoadError(formatApiError(e));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [applyProfile]);

    /** Refetch after an upload or a delete, so the count and `can_submit`
     *  come from the server rather than being guessed at locally. */
    const reloadVerification = useCallback(async () => {
        try {
            const { data } = await api.get("/brand/profile");
            setVerification(data.verification || null);
        } catch {
            /* the list on screen is still the last known good one */
        }
    }, []);

    const addArea = useCallback((raw) => {
        const value = normalise(raw);
        if (!value) return;
        setAreas((prev) => (prev.includes(value) ? prev : [...prev, value]));
        setAreaInput("");
    }, []);

    const removeArea = (v) => setAreas((prev) => prev.filter((a) => a !== v));

    const onAreaKeyDown = (e) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            addArea(areaInput);
        } else if (e.key === "Backspace" && areaInput === "" && areas.length > 0) {
            removeArea(areas[areas.length - 1]);
        }
    };

    const suggestions = useMemo(
        () => SUGGESTED_AREAS.filter((s) => !areas.includes(s)),
        [areas],
    );

    const emailProblem =
        contactEmail.trim() && !looksLikeEmail(contactEmail)
            ? "That doesn't look like an email address."
            : null;

    const state = verification?.state || "unsubmitted";
    const isVerified = state === "verified";
    const isPending = state === "pending_verification";
    // Pending is not frozen — a brand that spots a typo while we're reading
    // should fix it, and editing keeps working in every state but verified.
    const fieldsLocked = isVerified;

    /** Every required value as it stands on screen, keyed the way the server
     *  names it. The checklist is filtered through this, because a list that
     *  only reads the last save tells somebody who has just filled seven boxes
     *  that seven boxes are empty. */
    const liveValues = {
        business_name: businessName,
        legal_entity_name: legalName,
        business_type: businessType,
        category,
        registered_address: registeredAddress,
        contact_person_name: contactName,
        contact_person_designation: contactDesignation,
        contact_email: contactEmail,
    };

    /**
     * Write what is on screen.
     *
     * One implementation, two callers: the Save button, and `Send for
     * verification`, which has to persist the boxes before a route that reads
     * the stored profile can judge them. Returns false when it refused, so
     * the submit can stop rather than sending a half-filled profile.
     */
    const saveProfile = async ({ silent = false } = {}) => {
        setError("");
        if (!businessName.trim()) {
            touch("business_name");
            setError("Please enter your business name.");
            return false;
        }
        if (!category) {
            setError("Please pick a category.");
            return false;
        }
        if (areas.length === 0) {
            setError("Add at least one area or city you operate in.");
            return false;
        }
        if (emailProblem) {
            touch("contact_email");
            setError(emailProblem);
            return false;
        }
        setSaving(true);
        try {
            // A partial save: every key here is one the person could see on
            // screen, and an empty one is an explicit "I have not filled this
            // in", not an accidental blanking of something else.
            const { data } = await api.put("/brand/profile", {
                business_name: businessName,
                category,
                areas,
                tagline: tagline.trim() || null,
                about: about.trim() || null,
                city: city || null,
                // Blank rows are dropped server-side; sending them is how a
                // repeater with an empty last row normally behaves.
                outlets,
                content_types: contentTypes,
                // "" means the question is unanswered, which is not the same
                // as "any" — a brand that said "any" told us it doesn't mind.
                preferred_follower_tier: followerTier || null,
                typical_budget_band: budgetBand || null,
                legal_entity_name: legalName.trim() || null,
                business_type: businessType || null,
                registered_address: registeredAddress.trim() || null,
                gst_number: gstNumber.trim() || null,
                website: website.trim() || null,
                contact_person_name: contactName.trim() || null,
                contact_person_designation: contactDesignation.trim() || null,
                contact_email: contactEmail.trim() || null,
                // Sent on every save, which is safe because the handler
                // writes the consent record *once* — re-saving with the box
                // still ticked must not move the timestamp that says when
                // permission was actually given.
                homepage_logo_opt_in: logoOptIn,
            });
            await refresh();
            setVerification(data?.verification || null);
            setLogoBlock(data?.homepage_logo || null);
            if (!silent) notifySuccess("Brand profile saved");
            if (!silent && firstRun.current) {
                navigate("/dashboard", {
                    replace: true,
                    state: { justOnboarded: true },
                });
            }
            return true;
        } catch (err) {
            setError(formatApiError(err));
            return false;
        } finally {
            setSaving(false);
        }
    };

    const onSave = async (e) => {
        if (e) e.preventDefault();
        await saveProfile();
    };

    const onSubmitForVerification = async () => {
        setSubmitError("");
        setSubmitting(true);
        try {
            // **Save what is on screen first.** The submit route judges the
            // stored profile, so a person who filled the boxes and pressed the
            // button they were looking at used to be told the boxes were
            // empty. The Save button is two hundred pixels up the page in a
            // different section; noticing it is not the price of submitting.
            if (!(await saveProfile({ silent: true }))) {
                setSubmitError("Fix the details above, then send it.");
                return;
            }
            // The route answers with the verification block itself.
            const { data } = await api.post("/brand/verification/submit");
            setVerification(data || null);
            notifySuccess("Sent for verification");
        } catch (err) {
            // The server names what is still missing; that sentence is more
            // use than anything this screen could reconstruct.
            setSubmitError(formatApiError(err));
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <AppPage testid="brand-onboarding-loading">
                <LoadingAnnouncement>Loading your brand…</LoadingAnnouncement>
                <div
                    data-testid={IDS.skeleton}
                    aria-hidden="true"
                    className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
                >
                    <div className="space-y-3">
                        <Skeleton className="mb-5 h-11 w-72 rounded-md" />
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {[0, 1, 2, 3, 4, 5].map((n) => (
                                <Skeleton key={n} className="h-[4.75rem] rounded-xl" />
                            ))}
                        </div>
                        <VerificationDocumentsSkeleton />
                    </div>
                    <Skeleton className="hidden h-64 rounded-xl lg:mt-16 lg:block" />
                </div>
            </AppPage>
        );
    }

    // **The server names what is required; the screen knows what is in the
    // boxes.** Keeping the labels from the server means the vocabulary stays
    // one vocabulary; filtering on the live value means a field disappears
    // from the list the moment it is filled rather than the moment it is
    // saved. The two were the same thing only if you pressed Save between
    // filling a box and looking down — which is exactly the trap this was.
    const required = verification?.missing_fields || [];
    const unfilled = required.filter((m) => !String(liveValues[m.field] ?? "").trim());
    // Saving needs a place too, so it is on the list before they press Send
    // rather than an error after it.
    const missing = areas.length
        ? unfilled
        : [...unfilled, { field: "areas", label: "Where you work" }];
    // Filled on screen, not yet on the server. `Send for verification` saves
    // these first rather than refusing on their account.
    const unsavedCount = required.length - unfilled.length;
    const canSubmit =
        missing.length === 0 &&
        (verification?.document_count || 0) > 0 &&
        !isVerified &&
        !saving &&
        !submitting;

    const papers = verification?.document_count || 0;
    const needed = Object.keys(liveValues).length + 2;
    const done = needed - missing.length - (papers > 0 ? 0 : 1);

    return (
        <AppPage testid="brand-onboarding-page">
            <ConfirmEmailNotice className="mb-5" />
            <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <h1 className="app-title">{isVerified ? "Your brand" : "Set up your brand"}</h1>
                {!isVerified && (
                    <span className="text-body text-muted-foreground">
                        {done} of {needed} done
                    </span>
                )}
                {/* The page exists only once we have checked the business, so the
                    link appears only then. */}
                {isVerified && user?.id && (
                    <a
                        href={brandPageUrl(user.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={BRAND_PAGE.preview}
                        className="inline-flex h-12 sm:ml-auto items-center gap-2 self-center rounded-pill border border-border bg-card px-5 text-body font-semibold transition-colors duration-150 hover:bg-muted"
                    >
                        <ExternalLink aria-hidden="true" className="h-4 w-4" />
                        View your public page
                    </a>
                )}
            </div>

            {loadError && <ErrorNote>{loadError}</ErrorNote>}

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
                <div className="min-w-0 space-y-5">
                    <form id="brand-form" onSubmit={onSave} noValidate className="space-y-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field
                                name="business_name"
                                label="Business name"
                                value={businessName}
                                onChange={setBusinessName}
                                onBlur={() => touch("business_name")}
                                problem={
                                    touched.business_name && !businessName.trim()
                                        ? "Your business name is required."
                                        : null
                                }
                                maxLength={140}
                                disabled={fieldsLocked}
                                placeholder="The name on your door"
                            />
                            <Field
                                name="legal_entity_name"
                                label="Registered name"
                                value={legalName}
                                onChange={setLegalName}
                                maxLength={200}
                                disabled={fieldsLocked}
                                placeholder="The name on your papers"
                            />
                            <SelectCard
                                label="Category"
                                value={category}
                                onChange={setCategory}
                                disabled={fieldsLocked}
                                placeholder="Choose"
                                testid="brand-onb-category-trigger"
                                optionTestid={(v) => `brand-onb-category-${v}`}
                                options={CATEGORY_OPTIONS}
                            />
                            <SelectCard
                                label="Business type"
                                value={businessType}
                                onChange={setBusinessType}
                                disabled={fieldsLocked}
                                placeholder="Choose"
                                testid={IDS.field("business_type")}
                                optionTestid={(v) => `brand-verification-business-type-${v}`}
                                options={BUSINESS_TYPE_OPTIONS}
                            />
                            <Field
                                name="registered_address"
                                label="Registered address"
                                hint="Private. Creators never see it."
                                value={registeredAddress}
                                onChange={setRegisteredAddress}
                                multiline
                                rows={2}
                                maxLength={500}
                                disabled={fieldsLocked}
                                placeholder="The address on your papers"
                                className="sm:col-span-2"
                            />
                            <Field
                                name="contact_person_name"
                                label="Your name"
                                value={contactName}
                                onChange={setContactName}
                                maxLength={140}
                                disabled={fieldsLocked}
                            />
                            <Field
                                name="contact_person_designation"
                                label="Your role"
                                value={contactDesignation}
                                onChange={setContactDesignation}
                                maxLength={140}
                                disabled={fieldsLocked}
                                placeholder="Marketing lead"
                            />
                            <Field
                                name="contact_email"
                                label="Work email"
                                type="email"
                                inputMode="email"
                                value={contactEmail}
                                onChange={setContactEmail}
                                onBlur={() => touch("contact_email")}
                                problem={touched.contact_email ? emailProblem : null}
                                disabled={fieldsLocked}
                                placeholder="you@yourbusiness.com"
                            />
                            <Field
                                name="website"
                                label="Website (optional)"
                                value={website}
                                onChange={setWebsite}
                                maxLength={300}
                                disabled={fieldsLocked}
                                placeholder="https://"
                            />
                            <Field
                                name="gst_number"
                                label="GST number (optional)"
                                value={gstNumber}
                                onChange={setGstNumber}
                                maxLength={15}
                                disabled={fieldsLocked}
                                placeholder="15 characters"
                            />
                            {/* A closed list, the same one creators and campaigns
                                use: "Bangalore" and "Bengaluru" are two cities to
                                a filter. */}
                            <SelectCard
                                label="Home city"
                                value={city}
                                onChange={setCity}
                                placeholder="Choose"
                                testid={BRAND_PAGE.city}
                                options={INDIAN_CITIES.map((c) => ({ value: c, label: c }))}
                            />
                        </div>

                        <div data-testid="brand-onb-areas-editor" className={CARD}>
                            <label htmlFor="brand-areas" className="block text-meta text-muted-foreground">
                                Where you work
                            </label>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                {areas.map((a) => (
                                    <span
                                        key={a}
                                        data-testid={`brand-onb-area-chip-${a}`}
                                        className="inline-flex h-11 items-center gap-1 rounded-pill bg-foreground pl-4 pr-1.5 text-body text-background"
                                    >
                                        {a}
                                        {!fieldsLocked ? (
                                            <button
                                                type="button"
                                                onClick={() => removeArea(a)}
                                                aria-label={`Remove ${a}`}
                                                className={`grid h-8 w-8 place-items-center rounded-pill ${FOCUS}`}
                                            >
                                                <X aria-hidden="true" className="h-4 w-4" />
                                            </button>
                                        ) : (
                                            <span className="w-2" />
                                        )}
                                    </span>
                                ))}
                                {!fieldsLocked && (
                                    <input
                                        id="brand-areas"
                                        data-testid="brand-onb-areas-input"
                                        value={areaInput}
                                        onChange={(e) => setAreaInput(e.target.value)}
                                        onKeyDown={onAreaKeyDown}
                                        onBlur={() => areaInput.trim() && addArea(areaInput)}
                                        className="h-11 min-w-[9rem] flex-1 border-0 bg-transparent text-body-lg outline-none focus-visible:!outline-none placeholder:text-muted-foreground"
                                        placeholder={
                                            areas.length === 0 ? "Type a city, press Enter" : "Add another"
                                        }
                                    />
                                )}
                            </div>
                            {/* Suggestions only until there is an answer: after the
                                first one they are ten buttons nobody needs. */}
                            {areas.length === 0 && suggestions.length > 0 && !fieldsLocked && (
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {suggestions.slice(0, 6).map((s) => (
                                        <button
                                            key={s}
                                            type="button"
                                            onClick={() => addArea(s)}
                                            data-testid={`brand-onb-area-suggest-${s.replace(/\s+/g, "-")}`}
                                            className={`h-11 rounded-pill bg-muted px-4 text-body transition-colors duration-150 hover:bg-border ${FOCUS}`}
                                        >
                                            {s}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </form>

                    {/* Outside the form: each paper goes up the moment it is
                        chosen, so it is not waiting for a Save button. */}
                    {verification ? (
                        <VerificationDocuments
                            verification={verification}
                            onChanged={reloadVerification}
                            readOnly={isVerified}
                        />
                    ) : (
                        <VerificationDocumentsSkeleton />
                    )}

                    <div className="space-y-3 pt-2">
                        <h2 className="px-1 text-h3 font-semibold">Extra, whenever you like</h2>

                        <More
                            title="What creators see"
                            now={
                                logoUrl && tagline
                                    ? "Logo, one line and your places"
                                    : "Add your logo and one line about you"
                            }
                            testid="brand-onb-more-page"
                        >
                            {/* Never locked: a logo is how a brand is recognised,
                                not evidence of who it is. */}
                            <ImageUploadField
                                label="Logo"
                                shape="square"
                                value={logoUrl}
                                onChange={setLogoUrl}
                                endpoint="/brand/profile/logo"
                                responseKey="logo_url"
                                maxBytes={uploads?.max_image_bytes || FALLBACK_MAX_IMAGE_BYTES}
                                acceptedMimes={
                                    uploads?.accepted_image_mime_types || FALLBACK_IMAGE_MIMES
                                }
                                testids={{
                                    input: BRAND_LOGO.input,
                                    choose: BRAND_LOGO.choose,
                                    remove: BRAND_LOGO.remove,
                                    preview: BRAND_LOGO.preview,
                                    error: BRAND_LOGO.error,
                                }}
                            />
                            <FieldCard
                                label="In one line"
                                hint={
                                    <span className="flex justify-between gap-3">
                                        <span>On every campaign card you post.</span>
                                        <span className="flex-none">{tagline.length}/90</span>
                                    </span>
                                }
                            >
                                <input
                                    data-testid="brand-onb-tagline-input"
                                    maxLength={90}
                                    value={tagline}
                                    onChange={(e) => setTagline(e.target.value)}
                                    className={FIELD}
                                    placeholder="Independent running store and a weekly club run"
                                />
                            </FieldCard>
                            <FieldCard label="About your business">
                                <textarea
                                    data-testid={BRAND_PAGE.about}
                                    rows={4}
                                    maxLength={1500}
                                    value={about}
                                    onChange={(e) => setAbout(e.target.value)}
                                    className={`${FIELD} resize-y`}
                                    placeholder="What you make, and what you're known for"
                                />
                            </FieldCard>

                            {outlets.map((o, i) => (
                                <div
                                    key={i}
                                    data-testid={BRAND_PAGE.outlet(i)}
                                    className="space-y-3 rounded-lg bg-muted p-4"
                                >
                                    <div className="flex items-center gap-2">
                                        <FieldCard label="Name of this place" className="flex-1">
                                            <input
                                                data-testid={BRAND_PAGE.outletName(i)}
                                                value={o.name || ""}
                                                maxLength={140}
                                                onChange={(e) => patchOutlet(i, { name: e.target.value })}
                                                className={FIELD}
                                                placeholder="Indiranagar"
                                            />
                                        </FieldCard>
                                        <button
                                            type="button"
                                            data-testid={BRAND_PAGE.outletRemove(i)}
                                            onClick={() => removeOutlet(i)}
                                            aria-label={`Remove outlet ${i + 1}`}
                                            className={`grid h-11 w-11 flex-none place-items-center rounded-pill transition-colors duration-150 hover:bg-border ${FOCUS}`}
                                        >
                                            <X aria-hidden="true" className="h-4 w-4" />
                                        </button>
                                    </div>
                                    {/* The same control the creator's address uses:
                                        autocomplete plus a draggable pin, or a plain
                                        box when there is no maps key. */}
                                    <AddressPicker
                                        address={o.address || ""}
                                        lat={o.lat ?? null}
                                        lng={o.lng ?? null}
                                        placeId={o.place_id || null}
                                        testid={BRAND_PAGE.outletAddress(i)}
                                        note="Shown on your public page, so creators know where to turn up."
                                        onChange={(patch) =>
                                            patchOutlet(i, {
                                                ...("address" in patch ? { address: patch.address } : {}),
                                                ...("lat" in patch ? { lat: patch.lat } : {}),
                                                ...("lng" in patch ? { lng: patch.lng } : {}),
                                                ...("placeId" in patch ? { place_id: patch.placeId } : {}),
                                            })
                                        }
                                    />
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <FieldCard label="Neighbourhood">
                                            <input
                                                value={o.area || ""}
                                                maxLength={120}
                                                onChange={(e) => patchOutlet(i, { area: e.target.value })}
                                                className={FIELD}
                                            />
                                        </FieldCard>
                                        <SelectCard
                                            label="City"
                                            value={o.city || ""}
                                            onChange={(v) => patchOutlet(i, { city: v })}
                                            placeholder="Choose"
                                            options={INDIAN_CITIES.map((c) => ({ value: c, label: c }))}
                                        />
                                    </div>
                                </div>
                            ))}
                            <button
                                type="button"
                                data-testid={BRAND_PAGE.outletAdd}
                                onClick={addOutlet}
                                className={`flex h-12 items-center gap-2 rounded-pill bg-muted px-5 text-body font-semibold transition-colors duration-150 hover:bg-border ${FOCUS}`}
                            >
                                <Plus aria-hidden="true" className="h-4 w-4" /> Add a place creators visit
                            </button>
                        </More>

                        {/* Not evidence of anything and never required: it is what
                            the ranking uses on every brief this brand posts. */}
                        <More
                            title="Creators you look for"
                            now={
                                contentTypes.length || followerTier || budgetBand
                                    ? "We use this to rank who we show you"
                                    : "Tell us and we match better"
                            }
                            testid="brand-onb-more-creators"
                        >
                            <div>
                                <p className="text-meta text-muted-foreground">What you need made</p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {(prefOptions?.content_types || CONTENT_TYPES).map((c) => {
                                        const on = contentTypes.includes(c.value);
                                        return (
                                            <button
                                                key={c.value}
                                                type="button"
                                                role="switch"
                                                aria-checked={on}
                                                data-testid={`brand-onb-content-${c.value}`}
                                                onClick={() =>
                                                    setContentTypes((prev) =>
                                                        on
                                                            ? prev.filter((v) => v !== c.value)
                                                            : [...prev, c.value],
                                                    )
                                                }
                                                className={
                                                    `h-11 rounded-pill px-5 text-body font-medium transition-colors duration-150 ${FOCUS} ` +
                                                    (on
                                                        ? "bg-foreground text-background"
                                                        : "bg-muted hover:bg-border")
                                                }
                                            >
                                                {c.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <SelectCard
                                    label="Creator size"
                                    value={followerTier}
                                    onChange={setFollowerTier}
                                    placeholder="No preference yet"
                                    testid="brand-onb-tier-trigger"
                                    optionTestid={(v) => `brand-onb-tier-${v}`}
                                    options={(prefOptions?.follower_tiers || FOLLOWER_TIER_OPTIONS).map(
                                        (t) => ({
                                            value: t.value,
                                            label: t.range ? `${t.label}, ${t.range}` : t.label,
                                        }),
                                    )}
                                />
                                {/* A band, not a number: a figure here would read as
                                    a commitment and get argued about. */}
                                <SelectCard
                                    label="Usual fee for each creator"
                                    value={budgetBand}
                                    onChange={setBudgetBand}
                                    placeholder="Not sure yet"
                                    testid="brand-onb-budget-trigger"
                                    optionTestid={(v) => `brand-onb-budget-${v}`}
                                    options={prefOptions?.budget_bands || BUDGET_BANDS}
                                />
                            </div>
                        </More>

                        {/* Permission to use the brand's mark on our own site is a
                            different kind of ask, so it stands on its own. */}
                        <More
                            title="Your logo on our website"
                            now={logoOptIn ? "You said yes" : "Off"}
                            testid="brand-onb-more-logo"
                        >
                            <HomepageLogoConsent
                                block={logoBlock}
                                checked={logoOptIn}
                                onChange={setLogoOptIn}
                            />
                        </More>

                        {/* Last: a right that has to be reachable, and not
                            something to put in front of a brand halfway through. */}
                        <More title="Close your account" testid="brand-onb-more-delete">
                            <DeleteAccount />
                        </More>
                    </div>
                </div>

                <aside className="min-w-0 space-y-3.5 lg:sticky lg:top-5">
                    <div className="space-y-4 rounded-xl border border-border bg-card p-6">
                        <StateBanner
                            state={state}
                            reason={verification?.verification_reason}
                            submittedAt={verification?.submitted_at}
                        />

                        {/* Named, not implied. A greyed-out button with no
                            explanation is how a form becomes a support ticket. */}
                        {!isVerified && missing.length > 0 && (
                            <div data-testid={IDS.missingList}>
                                <p className="text-meta text-muted-foreground">Still needed</p>
                                <ul className="mt-2 flex flex-wrap gap-1.5">
                                    {missing.map((m) => (
                                        <li
                                            key={m.field}
                                            data-testid={IDS.missingField(m.field)}
                                            className="rounded-pill bg-state-pending-wash px-3 py-1 text-meta"
                                        >
                                            {m.label}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        {!isVerified && missing.length === 0 && papers === 0 && (
                            <p data-testid={IDS.submitBlocked} className="text-body">
                                Add one paper and you can send it.
                            </p>
                        )}
                        {/* Filled on screen, not yet on the server. */}
                        {!isVerified && unsavedCount > 0 && (
                            <p data-testid={IDS.unsavedNote} className="text-meta text-muted-foreground">
                                {unsavedCount === 1
                                    ? "One answer is not saved yet."
                                    : `${unsavedCount} answers are not saved yet.`}{" "}
                                Sending saves them.
                            </p>
                        )}

                        {error && <ErrorNote testid={IDS.saveError}>{error}</ErrorNote>}
                        {submitError && <ErrorNote testid={IDS.submitError}>{submitError}</ErrorNote>}

                        <div className="grid gap-2.5">
                            {!isVerified && (
                                <button
                                    type="button"
                                    data-testid={IDS.submitBtn}
                                    onClick={onSubmitForVerification}
                                    disabled={!canSubmit}
                                    className={`${BIG_PILL} ${isPending ? QUIET : RED}`}
                                >
                                    {submitting ? "Sending…" : isPending ? "Send again" : "Send for checking"}
                                </button>
                            )}
                            {/* Here for a checked brand too: its papers are locked,
                                its logo line, places and preferences are not. */}
                            <button
                                type="submit"
                                form="brand-form"
                                data-testid={IDS.saveBtn}
                                disabled={saving}
                                className={`${BIG_PILL} ${isVerified || isPending ? RED : QUIET}`}
                            >
                                {saving && !submitting ? "Saving…" : isVerified || isPending ? "Save" : "Save for later"}
                            </button>
                        </div>
                    </div>

                    {/* The ask is a confirmation, not a resubmission. Renders
                        nothing until the window opens. */}
                    <VerificationExpiry
                        verification={verification}
                        kind="brand"
                        onConfirmed={reloadVerification}
                    />
                </aside>
            </div>
        </AppPage>
    );
}
