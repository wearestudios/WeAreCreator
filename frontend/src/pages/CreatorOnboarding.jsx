/**
 * The profile builder: one question per screen.
 *
 * It was one 7,000px form. Now each screen asks one thing, Next saves it, and
 * the last screen is the whole profile as a list, with whatever is still
 * needed marked and the button that sends it to us.
 *
 * What did not change:
 *
 *   - **Nothing is required to move on.** Next saves whatever is there. Only
 *     sending for review asks for the set, and the server decides that set.
 *   - **Saving is not submitting.** Nobody goes in a queue for pressing Next.
 *   - **Payout, address and being featured are not on the way.** None of them
 *     is needed to be reviewed, so they sit on the last screen as things to do
 *     whenever. The Me pages open the same screens one at a time.
 *
 * Which screen is up lives in the URL (`?step=`), so the phone's own back
 * button goes back one question rather than out of the builder.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
    ArrowLeft,
    Camera,
    Check,
    ChevronRight,
    Facebook,
    Instagram,
    Loader2,
    Plus,
    X,
    Youtube,
} from "lucide-react";

import AddressPicker from "@/components/AddressPicker";
import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import Logo from "@/components/brand/Logo";
import InstagramConnect from "@/components/creator/InstagramConnect";
import { FOCUS, PRIMARY_BUTTON } from "@/components/creator/CreatorPage";
import TagEditor from "@/components/tags/TagEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CREATOR_ONBOARDING as IDS } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError, mediaUrl } from "@/lib/api";
import { notifySuccess } from "@/lib/feedback";
import { readNext } from "@/lib/nextPath";
import { PAYOUT_METHODS } from "@/lib/payout";
import { CREATOR_TAXONOMY, INDIAN_CITIES } from "@/lib/taxonomy";
import { cn } from "@/lib/utils";

const PLATFORMS = [
    { value: "instagram", label: "Instagram", Icon: Instagram },
    { value: "youtube", label: "YouTube", Icon: Youtube },
];

const normalise = (v) => v.trim().toLowerCase().replace(/\s+/g, " ");

// Mirrors MAX_UPLOAD_MB on the server; checked here only to fail fast.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * The questions, in order. `fields` are the server's names for what each one
 * collects, which is how a missing field finds its screen.
 */
const STEPS = [
    {
        key: "you",
        name: "Photo and name",
        title: "Your name and photo",
        fields: ["profile_image_url", "email"],
    },
    { key: "where", name: "City", title: "Which city are you in?", fields: ["city"] },
    { key: "make", name: "Your topics", title: "Which topics do you post about?", fields: ["genres"] },
    {
        key: "cover",
        name: "Types of campaign",
        title: "What type of work do you want from brands?",
        fields: ["niches"],
    },
    {
        key: "platforms",
        name: "Platforms",
        title: "Which platforms do you use?",
        fields: ["platforms", "instagram_handle", "instagram_profile_url", "youtube_url"],
    },
    { key: "match", name: "Languages and areas", title: "Which languages and areas do you cover?", fields: [] },
    { key: "rate", name: "Your fee", title: "What is your usual fee?", fields: ["base_rate"] },
    { key: "about", name: "About you", title: "Describe your work", fields: [] },
];

/** Not needed to be reviewed, so never in the way. */
const EXTRAS = [
    {
        key: "pay",
        name: "Payout details",
        title: "How should we pay you?",
        line: "Needed before your first payment",
    },
    {
        key: "address",
        name: "Delivery address",
        title: "Your delivery address",
        line: "Needed only for campaigns that send you a product",
    },
    {
        key: "featuring",
        name: "Home page",
        title: "Show your profile on our home page?",
        line: "Optional, and you can change it at any time",
    },
];

const REVIEW = "review";
const ALL_STEPS = [...STEPS, ...EXTRAS];
const stepFor = (field) => STEPS.find((s) => s.fields.includes(field))?.key || "you";

/** Everything on the form, as the API wants it. Blanks are explicit nulls so
 *  clearing a field actually clears it. */
const toPayload = (form) => ({
    name: form.name.trim() || null,
    email: form.email.trim() || null,
    city: form.city.trim() || null,
    address: form.address.trim() || null,
    full_address: form.full_address.trim() || null,
    genres: form.genres,
    niches: form.niches,
    platforms: form.platforms,
    instagram_handle: form.instagram_handle.trim() || null,
    instagram_profile_url: form.instagram_profile_url.trim() || null,
    youtube_url: form.youtube_url.trim() || null,
    facebook_url: form.facebook_url.trim() || null,
    about: form.about.trim() || null,
    homepage_opt_in: form.homepage_opt_in,
    // Sent as a set. A coordinate without its pair is a point in the
    // sea; the picker only ever writes them together.
    location_lat: form.location_lat,
    location_lng: form.location_lng,
    location_place_id: form.location_place_id,
    base_rate: form.base_rate === "" ? null : Number(form.base_rate),
    follower_count: form.follower_count === "" ? null : Number(form.follower_count),
    payout_method: form.payout_method || null,
    payout_upi: form.payout_upi.trim() || null,
    payout_account_name: form.payout_account_name.trim() || null,
    payout_account_number: form.payout_account_number.trim() || null,
    payout_ifsc: form.payout_ifsc.trim() || null,
    pan: form.pan.trim() || null,
    gstin: form.gstin.trim() || null,
});

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

const Bars = ({ at }) => (
    <div className="flex gap-1.5" role="img" aria-label={`Question ${at + 1} of ${STEPS.length}`}>
        {STEPS.map((s, i) => (
            <span
                key={s.key}
                className={cn("h-1.5 flex-1 rounded-full", i <= at ? "bg-foreground" : "bg-chart-quiet")}
            />
        ))}
    </div>
);

const chipClass = (on) =>
    cn(
        "inline-flex min-h-[3rem] items-center gap-2 rounded-control px-5 text-body font-medium transition-colors duration-150",
        FOCUS,
        on ? "border border-foreground bg-foreground text-background" : "border border-line bg-card text-foreground hover:bg-muted",
    );

/**
 * Tap what fits, or type your own.
 *
 * One group open at a time below the picks: every group at once is ninety
 * chips, which is a wall rather than a question.
 */
const ChipList = ({
    values,
    onChange,
    suggestions,
    editorId,
    inputId,
    chipId,
    suggestId,
    placeholder,
}) => {
    const [draft, setDraft] = useState("");
    const [open, setOpen] = useState(suggestions[0][0]);

    const add = (raw) => {
        const value = normalise(raw);
        if (value && !values.includes(value)) onChange([...values, value]);
        setDraft("");
    };
    const remove = (value) => onChange(values.filter((v) => v !== value));

    const group = suggestions.find(([name]) => name === open)?.[1] || [];

    return (
        <div data-testid={editorId} className="space-y-6">
            {values.length > 0 && (
                <ul className="flex flex-wrap gap-2.5">
                    {values.map((value) => (
                        <li key={value}>
                            <button
                                type="button"
                                data-testid={chipId(value)}
                                onClick={() => remove(value)}
                                aria-label={`Remove ${value}`}
                                className={cn(chipClass(true), "first-letter:uppercase")}
                            >
                                <span className="first-letter:uppercase">{value}</span>
                                <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
                {suggestions.map(([name]) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={open === name}
                        onClick={() => setOpen(name)}
                        className={cn(
                            "min-h-[2.75rem] flex-none whitespace-nowrap rounded-control px-4 text-meta font-semibold transition-colors duration-150",
                            FOCUS,
                            open === name
                                ? "bg-foreground text-background"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {name}
                    </button>
                ))}
            </div>

            <div className="flex flex-wrap gap-2.5">
                {group
                    .filter((value) => !values.includes(value))
                    .map((value) => (
                        <button
                            key={value}
                            type="button"
                            data-testid={suggestId(value)}
                            onClick={() => add(value)}
                            className={chipClass(false)}
                        >
                            <span className="first-letter:uppercase">{value}</span>
                        </button>
                    ))}
            </div>

            <div className="flex gap-2.5">
                <Input
                    data-testid={inputId}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => add(draft)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === ",") {
                            e.preventDefault();
                            add(draft);
                        }
                    }}
                    aria-label="Add your own"
                    placeholder={placeholder}
                    className={inputClass}
                />
                <button
                    type="button"
                    onClick={() => add(draft)}
                    aria-label="Add"
                    className={cn(
                        "grid w-14 flex-none place-items-center rounded-lg border border-line bg-card text-foreground hover:bg-muted",
                        FOCUS,
                    )}
                >
                    <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};

const Field = ({ id, label, hint, children }) => (
    <div>
        <Label htmlFor={id} className="text-body font-semibold text-foreground">
            {label}
        </Label>
        <div className="mt-2">{children}</div>
        {hint && <p className="mt-2 text-meta text-muted-foreground">{hint}</p>}
    </div>
);

const inputClass = "h-14 rounded-lg border-input bg-card px-4 text-body-lg";

/** One of two or three, as a card. Selected is black, like everywhere else. */
const Choice = ({ on, testid, onClick, Icon, label, hint }) => (
    <button
        type="button"
        aria-pressed={on}
        data-testid={testid}
        onClick={onClick}
        className={cn(
            "flex min-h-[4.5rem] w-full items-center gap-4 rounded-xl px-5 py-4 text-left transition-colors duration-150",
            FOCUS,
            on ? "border border-foreground bg-foreground text-background" : "border border-line bg-card text-foreground hover:bg-muted",
        )}
    >
        {Icon && <Icon className="h-6 w-6 flex-none" aria-hidden="true" />}
        <span className="min-w-0 flex-1">
            <span className="block text-body-lg font-semibold">{label}</span>
            {hint && <span className="block text-meta opacity-80">{hint}</span>}
        </span>
        {on && <Check className="h-5 w-5 flex-none" aria-hidden="true" />}
    </button>
);

/** One line of the last screen: a question, whether it is done, a way in. */
const ReviewRow = ({ step, need, line, onOpen, testid }) => (
    <li>
        <button
            type="button"
            data-testid={testid}
            onClick={onOpen}
            className={cn(
                "flex min-h-[4.25rem] w-full items-center gap-4 px-5 py-3 text-left transition-colors duration-150 hover:bg-muted",
                FOCUS,
            )}
        >
            <span className="min-w-0 flex-1">
                <span className="block text-body-lg font-semibold">{step.name}</span>
                {(need || line) && (
                    <span className="block text-meta text-muted-foreground">{need || line}</span>
                )}
            </span>
            {need && (
                <span className="flex-none rounded-chip bg-state-pending-wash px-3 py-1 text-label font-semibold text-state-pending">
                    Needed
                </span>
            )}
            <ChevronRight className="h-5 w-5 flex-none text-muted-foreground" aria-hidden="true" />
        </button>
    </li>
);

// ---------------------------------------------------------------------------

export default function CreatorOnboarding() {
    const { user, refresh } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    // The brief they were sent, carried from sign-up. See lib/nextPath.js.
    const backTo = readNext(location.search);
    const wanted = new URLSearchParams(location.search).get("step");
    const step = wanted === REVIEW || ALL_STEPS.some((s) => s.key === wanted) ? wanted : null;
    // Set when one question was opened on its own, from the last screen or
    // from a Me page: saving goes back there rather than on to the next one.
    const returnTo =
        location.state?.back ||
        (EXTRAS.some((s) => s.key === step) ? "/onboarding/creator?step=review" : null);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [completeness, setCompleteness] = useState(null);
    const [verificationStatus, setVerificationStatus] = useState("pending");
    const [submittedAt, setSubmittedAt] = useState(null);
    // The tag editor keeps its own set; Next has to save that too, or picking
    // three languages and pressing Next would drop them.
    const saveTags = useRef(null);
    // The profile as the server last had it, to send only what differs.
    const saved = useRef({});

    const [form, setForm] = useState({
        name: "",
        email: "",
        city: "",
        address: "",
        full_address: "",
        genres: [],
        niches: [],
        platforms: [],
        instagram_handle: "",
        instagram_profile_url: "",
        youtube_url: "",
        facebook_url: "",
        about: "",
        // Consent to being featured on the homepage. **Off**, and the default
        // is the whole point: everything else on this form is shown to brands
        // the creator chose to work with, and the homepage is shown to
        // everybody.
        homepage_opt_in: false,
        location_lat: null,
        location_lng: null,
        location_place_id: null,
        base_rate: "",
        follower_count: "",
        payout_method: "",
        payout_upi: "",
        payout_account_name: "",
        payout_account_number: "",
        payout_ifsc: "",
        pan: "",
        gstin: "",
    });
    const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
    const setText = (key) => (e) => set(key)(e.target.value);

    const [profileImageUrl, setProfileImageUrl] = useState(null);
    const [imageBusy, setImageBusy] = useState(false);
    const [imageError, setImageError] = useState("");
    const fileInputRef = useRef(null);

    const applyProfile = useCallback((data) => {
        const next = {
            name: data.name || "",
            email: data.email || "",
            city: data.city || "",
            address: data.address || "",
            full_address: data.full_address || "",
            genres: data.genres || [],
            niches: data.niches || [],
            platforms: data.platforms || [],
            instagram_handle: data.instagram_handle || "",
            instagram_profile_url: data.instagram_profile_url || "",
            youtube_url: data.youtube_url || "",
            facebook_url: data.facebook_url || "",
            about: data.about || "",
            homepage_opt_in: Boolean(data.homepage_opt_in),
            location_lat: data.location_lat ?? null,
            location_lng: data.location_lng ?? null,
            location_place_id: data.location_place_id || null,
            base_rate: data.base_rate ?? "",
            follower_count: data.follower_count ?? "",
            payout_method: data.payout_method || "",
            payout_upi: data.payout_upi || "",
            payout_account_name: data.payout_account_name || "",
            payout_account_number: data.payout_account_number || "",
            payout_ifsc: data.payout_ifsc || "",
            pan: data.pan || "",
            gstin: data.gstin || "",
        };
        setForm(next);
        saved.current = toPayload(next);
        setProfileImageUrl(data.profile_image_url || null);
        setVerificationStatus(data.verification_status || "pending");
        setSubmittedAt(data.submitted_for_review_at || null);
        setCompleteness(data.profile_completeness || null);
    }, []);

    // **Loaded once.** Keyed on the user, saving a changed name refetched the
    // profile and wrote it over whatever was being typed on the next question.
    const firstName = useRef(user?.name || "");
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const { data } = await api.get("/creator/profile");
                if (cancelled) return;
                applyProfile({ ...data, name: data.name || firstName.current });
            } catch (e) {
                if (!cancelled) setError(formatApiError(e));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [applyProfile]);

    const urlFor = useCallback(
        (key) => {
            const params = new URLSearchParams(location.search);
            params.set("step", key);
            return `/onboarding/creator?${params}`;
        },
        [location.search],
    );

    // Arriving with no question named: the first one still unanswered, or the
    // whole list once there is nothing left to ask.
    useEffect(() => {
        if (loading || step) return;
        const first = completeness?.missing?.[0]
            ? STEPS.find((s) => completeness.missing.some((m) => s.fields.includes(m.field)))?.key
            : null;
        navigate(urlFor(first || (completeness ? REVIEW : "you")), {
            replace: true,
            state: location.state,
        });
    }, [loading, step, completeness, navigate, urlFor, location.state]);

    // A new question starts at its top, and a screen reader hears it.
    const titleRef = useRef(null);
    useEffect(() => {
        if (!step || loading) return;
        window.scrollTo(0, 0);
        titleRef.current?.focus({ preventScroll: true });
        setError("");
    }, [step, loading]);

    // The photo saves on its own, not with the form — a file upload is a
    // different kind of write, and it shouldn't be lost if the form is
    // abandoned. It counts towards completeness, so re-read after it lands.
    const refreshCompleteness = useCallback(async () => {
        try {
            const { data } = await api.get("/creator/profile");
            setCompleteness(data.profile_completeness || null);
        } catch {
            // The ring going stale is not worth an error message.
        }
    }, []);

    const onPickImage = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = ""; // let the same file be re-picked after an error
        if (!file) return;
        setImageError("");
        if (!file.type.startsWith("image/")) {
            setImageError("Please choose an image file.");
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            setImageError("That image is over 5MB. Try a smaller one.");
            return;
        }
        const body = new FormData();
        body.append("file", file);
        setImageBusy(true);
        try {
            const { data } = await api.post("/creator/profile/image", body, {
                headers: { "Content-Type": undefined },
            });
            setProfileImageUrl(data.profile_image_url);
            notifySuccess("Photo updated");
            refreshCompleteness();
        } catch (err) {
            setImageError(formatApiError(err));
        } finally {
            setImageBusy(false);
        }
    };

    const onRemoveImage = async () => {
        setImageError("");
        setImageBusy(true);
        try {
            await api.delete("/creator/profile/image");
            setProfileImageUrl(null);
            refreshCompleteness();
        } catch (err) {
            setImageError(formatApiError(err));
        } finally {
            setImageBusy(false);
        }
    };

    const save = async () => {
        setError("");
        setSaving(true);
        try {
            if (saveTags.current && !(await saveTags.current())) return false;
            // **Only what changed.** Sending the whole form made one old value
            // the server no longer accepts refuse every question after it, on
            // a screen that does not show the field at fault.
            const now = toPayload(form);
            const changed = Object.fromEntries(
                Object.entries(now).filter(
                    ([key, value]) => JSON.stringify(value) !== JSON.stringify(saved.current[key]),
                ),
            );
            // A pin is one thing in three fields; half of one is a point in the sea.
            if ("location_lat" in changed || "location_lng" in changed) {
                changed.location_lat = now.location_lat;
                changed.location_lng = now.location_lng;
                changed.location_place_id = now.location_place_id;
            }
            if (Object.keys(changed).length === 0) return true;
            const { data } = await api.put("/creator/profile", changed);
            applyProfile({ ...data, profile_image_url: data.profile_image_url ?? profileImageUrl });
            // Pick up a new name in the menu, and only then: this is a round
            // trip nobody should wait for between two questions.
            if (changed.name) refresh();
            return true;
        } catch (err) {
            setError(formatApiError(err));
            return false;
        } finally {
            setSaving(false);
        }
    };

    const missing = completeness?.missing || [];
    const verified = verificationStatus === "verified";
    const at = STEPS.findIndex((s) => s.key === step);
    const current = ALL_STEPS.find((s) => s.key === step);

    // Back to the entry it was opened from, rather than a second copy of it, or
    // the phone's back button would reopen the question just saved.
    const leave = () =>
        location.state?.back ? navigate(-1) : navigate(returnTo, { replace: true });

    const goOn = async () => {
        if (!(await save())) return;
        if (returnTo) {
            notifySuccess("Saved");
            leave();
            return;
        }
        navigate(urlFor(at >= 0 ? STEPS[at + 1]?.key || REVIEW : REVIEW));
    };

    const goBack = () => {
        if (returnTo) leave();
        else navigate(urlFor(at > 0 ? STEPS[at - 1].key : REVIEW));
    };

    const later = async () => {
        // The last screen has nothing unsaved on it.
        if (step !== REVIEW) {
            if (!(await save())) return;
            notifySuccess("Saved. You can continue at any time.");
        }
        navigate(backTo || (verified ? "/profile/about" : "/dashboard"));
    };

    const openFromReview = (key) => navigate(urlFor(key), { state: { back: urlFor(REVIEW) } });

    const submit = async () => {
        // Save first: submitting what's on screen rather than what was last
        // written is the only behaviour that isn't a trap.
        if (!(await save())) return;
        setSubmitting(true);
        setError("");
        try {
            await api.post("/creator/profile/submit-for-review");
            notifySuccess("Submitted. We will reply within 48 hours.");
            // Back to the brief they arrived from, where the page already says
            // a pitch will be held until we have approved them. The dashboard
            // is right for somebody who came here under their own steam and
            // has nothing in particular to go back to.
            navigate(backTo || "/dashboard", {
                replace: true,
                state: { justOnboarded: true },
            });
        } catch (err) {
            setError(formatApiError(err));
            refreshCompleteness();
        } finally {
            setSubmitting(false);
        }
    };

    const canSubmit = Boolean(completeness?.complete) && !verified;
    const onInstagram = form.platforms.includes("instagram");
    const onYouTube = form.platforms.includes("youtube");
    const busy = saving || submitting;

    if (loading || !step) {
        return (
            <div data-testid={IDS.skeleton} className="min-h-screen bg-background">
                <main className="mx-auto max-w-2xl px-4 pt-[6.25rem]" aria-hidden="true">
                    <Skeleton className="h-1.5 w-full rounded-full" />
                    <Skeleton className="mt-7 h-11 w-3/4" />
                    <Skeleton className="mt-8 h-14 w-full rounded-lg" />
                    <Skeleton className="mt-4 h-14 w-full rounded-lg" />
                </main>
            </div>
        );
    }

    const screens = {
        you: () => (
            <>
                <div className="flex items-center gap-5">
                    <div
                        data-testid={IDS.photoPreview}
                        className="media-frame grid h-28 w-28 flex-none place-items-center overflow-hidden rounded-xl"
                    >
                        {profileImageUrl ? (
                            <img
                                src={mediaUrl(profileImageUrl)}
                                alt="Your profile"
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <Camera className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                        )}
                    </div>
                    <div className="min-w-0">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            onChange={onPickImage}
                            data-testid={IDS.photoInput}
                            className="hidden"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                disabled={imageBusy}
                                data-testid={IDS.photoUpload}
                                onClick={() => fileInputRef.current?.click()}
                                className={cn(
                                    "min-h-[2.75rem] rounded-control border border-line bg-card px-5 text-body font-semibold text-foreground hover:bg-muted disabled:opacity-60",
                                    FOCUS,
                                )}
                            >
                                {imageBusy
                                    ? "Uploading…"
                                    : profileImageUrl
                                      ? "Change photo"
                                      : "Add a photo"}
                            </button>
                            {profileImageUrl && (
                                <button
                                    type="button"
                                    disabled={imageBusy}
                                    onClick={onRemoveImage}
                                    data-testid={IDS.photoRemove}
                                    className={cn(
                                        "min-h-[2.75rem] rounded-control px-3 text-body font-medium text-muted-foreground hover:text-foreground disabled:opacity-60",
                                        FOCUS,
                                    )}
                                >
                                    Remove
                                </button>
                            )}
                        </div>
                        {imageError ? (
                            <p
                                data-testid={IDS.photoError}
                                role="alert"
                                className="mt-2 text-meta text-destructive"
                            >
                                {imageError}
                            </p>
                        ) : (
                            <p className="mt-2 text-meta text-muted-foreground">Up to 5MB</p>
                        )}
                    </div>
                </div>
                <Field id="name" label="Full name">
                    <Input
                        id="name"
                        data-testid={IDS.name}
                        value={form.name}
                        onChange={setText("name")}
                        maxLength={120}
                        autoComplete="name"
                        className={inputClass}
                    />
                </Field>
                <Field id="email" label="Email">
                    <Input
                        id="email"
                        data-testid={IDS.email}
                        type="email"
                        value={form.email}
                        onChange={setText("email")}
                        autoComplete="email"
                        className={inputClass}
                    />
                </Field>
            </>
        ),

        where: () => (
            <>
                <Field id="city" label="City">
                    <Select value={form.city || undefined} onValueChange={set("city")}>
                        <SelectTrigger id="city" data-testid={IDS.city} className={inputClass}>
                            <SelectValue placeholder="Choose your city" />
                        </SelectTrigger>
                        <SelectContent>
                            {INDIAN_CITIES.map((c) => (
                                <SelectItem key={c} value={c}>
                                    {c}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
                <Field
                    id="address"
                    label="Neighbourhood (optional)"
                    hint="Used to suggest shoots near you."
                >
                    <Input
                        id="address"
                        data-testid={IDS.address}
                        value={form.address}
                        onChange={setText("address")}
                        maxLength={500}
                        className={inputClass}
                    />
                </Field>
            </>
        ),

        make: () => (
            <ChipList
                values={form.genres}
                onChange={set("genres")}
                suggestions={CREATOR_TAXONOMY}
                editorId={IDS.genres}
                inputId={IDS.genresInput}
                chipId={IDS.genreChip}
                suggestId={IDS.genreSuggest}
                placeholder="Other"
            />
        ),

        cover: () => (
            <>
                {form.genres.some((g) => !form.niches.includes(g)) && (
                    <button
                        type="button"
                        data-testid={IDS.nichesCopy}
                        onClick={() =>
                            set("niches")([...new Set([...form.niches, ...form.genres])])
                        }
                        className={cn(
                            "min-h-[3rem] rounded-control border border-line bg-card px-5 text-body font-semibold text-foreground hover:bg-muted",
                            FOCUS,
                        )}
                    >
                        Same as my topics
                    </button>
                )}
                <ChipList
                    values={form.niches}
                    onChange={set("niches")}
                    suggestions={CREATOR_TAXONOMY}
                    editorId={IDS.niches}
                    inputId={IDS.nichesInput}
                    chipId={IDS.nicheChip}
                    suggestId={IDS.nicheSuggest}
                    placeholder="Other"
                />
            </>
        ),

        platforms: () => (
            <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {PLATFORMS.map(({ value, label, Icon }) => {
                        const on = form.platforms.includes(value);
                        return (
                            <Choice
                                key={value}
                                on={on}
                                Icon={Icon}
                                label={label}
                                testid={IDS.platform(value)}
                                onClick={() =>
                                    set("platforms")(
                                        on
                                            ? form.platforms.filter((p) => p !== value)
                                            : [...form.platforms, value],
                                    )
                                }
                            />
                        );
                    })}
                </div>

                {/* Only the channels they actually picked get asked for.
                    Demanding a YouTube link from somebody who only posts on
                    Instagram would put sending this permanently out of reach. */}
                {onInstagram && (
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <Field id="ig-handle" label="Instagram handle">
                            <Input
                                id="ig-handle"
                                data-testid={IDS.igHandle}
                                value={form.instagram_handle}
                                onChange={setText("instagram_handle")}
                                className={inputClass}
                                placeholder="@your.handle"
                            />
                        </Field>
                        <Field id="ig-url" label="Instagram profile link">
                            <Input
                                id="ig-url"
                                data-testid={IDS.igUrl}
                                type="url"
                                value={form.instagram_profile_url}
                                onChange={setText("instagram_profile_url")}
                                className={inputClass}
                                placeholder="https://instagram.com/…"
                            />
                        </Field>
                    </div>
                )}
                {onYouTube && (
                    <Field id="yt-url" label="YouTube channel link">
                        <Input
                            id="yt-url"
                            data-testid={IDS.youtube}
                            type="url"
                            value={form.youtube_url}
                            onChange={setText("youtube_url")}
                            className={inputClass}
                            placeholder="https://youtube.com/@yourchannel"
                        />
                    </Field>
                )}
                {/* Never required: completeness does not ask about Facebook, and
                    somebody whose audience is only there still gets to say so. */}
                <Field id="fb-url" label="Facebook page (optional)">
                    <div className="relative">
                        <Facebook
                            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <Input
                            id="fb-url"
                            data-testid={IDS.facebook}
                            type="url"
                            value={form.facebook_url}
                            onChange={setText("facebook_url")}
                            className={cn(inputClass, "pl-12")}
                            placeholder="https://facebook.com/yourpage"
                        />
                    </div>
                </Field>
                {onInstagram && <InstagramConnect onChanged={refreshCompleteness} />}
            </>
        ),

        match: () => (
            <TagEditor
                endpoint="/creator/tags"
                decide
                title="Tags used to match you with campaigns"
                saveRef={saveTags}
            />
        ),

        rate: () => (
            <>
                <Field id="base-rate" label="For one collaboration">
                    <div className="flex h-24 items-center gap-2 rounded-xl bg-card px-5 shadow-card focus-within:ring-2 focus-within:ring-ring">
                        <span className="app-figure text-h1" aria-hidden="true">
                            ₹
                        </span>
                        <input
                            id="base-rate"
                            data-testid={IDS.baseRate}
                            type="number"
                            inputMode="numeric"
                            min="0"
                            value={form.base_rate}
                            onChange={setText("base_rate")}
                            placeholder="5000"
                            className="app-figure w-full min-w-0 bg-transparent text-h1 outline-none [appearance:textfield] placeholder:text-muted-foreground/50 focus-visible:outline-none focus-visible:ring-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                    </div>
                </Field>
                <Field
                    id="followers"
                    label="Followers"
                    hint="Replaced by Instagram's figure once your account is connected."
                >
                    <Input
                        id="followers"
                        data-testid={IDS.followers}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={form.follower_count}
                        onChange={setText("follower_count")}
                        className={inputClass}
                        placeholder="12400"
                    />
                </Field>
            </>
        ),

        about: () => (
            <Field id="about" label="About you (optional)">
                <Textarea
                    id="about"
                    data-testid={IDS.about}
                    value={form.about}
                    onChange={setText("about")}
                    rows={8}
                    maxLength={1500}
                    className="rounded-xl border-input bg-card p-5 text-body-lg"
                    placeholder="What you make, who follows you and the work you want more of"
                />
                <p className="mt-2 text-right text-meta text-muted-foreground">
                    {(form.about || "").length}/1500
                </p>
            </Field>
        ),

        pay: () => (
            <>
                {/* Said plainly so nobody thinks bank details are the price of
                    being looked at. They aren't. */}
                <p className="text-body-lg text-muted-foreground">
                    Not required for review. Only the WeAre team sees it, never a brand.
                </p>
                {/* **The method first, then only the fields it needs.** Both
                    sets at once leaves a half-typed bank account beside a UPI
                    ID with nothing saying which one to pay. */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {PAYOUT_METHODS.map((m) => (
                        <Choice
                            key={m.value}
                            on={form.payout_method === m.value}
                            label={m.label}
                            hint={m.hint}
                            testid={IDS.payoutMethod(m.value)}
                            onClick={() => set("payout_method")(m.value)}
                        />
                    ))}
                </div>

                {form.payout_method === "upi" && (
                    <Field id="payout-upi" label="UPI ID">
                        <Input
                            id="payout-upi"
                            data-testid={IDS.upi}
                            value={form.payout_upi}
                            onChange={setText("payout_upi")}
                            maxLength={120}
                            className={inputClass}
                            placeholder="name@bank"
                        />
                    </Field>
                )}

                {form.payout_method === "bank" && (
                    <>
                        <Field id="payout-name" label="Name on the account">
                            <Input
                                id="payout-name"
                                data-testid={IDS.payoutName}
                                value={form.payout_account_name}
                                onChange={setText("payout_account_name")}
                                maxLength={140}
                                className={inputClass}
                            />
                        </Field>
                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                            <Field id="payout-account" label="Account number">
                                <Input
                                    id="payout-account"
                                    inputMode="numeric"
                                    data-testid={IDS.payoutAccount}
                                    value={form.payout_account_number}
                                    onChange={setText("payout_account_number")}
                                    maxLength={20}
                                    className={inputClass}
                                />
                            </Field>
                            <Field id="payout-ifsc" label="IFSC">
                                <Input
                                    id="payout-ifsc"
                                    data-testid={IDS.payoutIfsc}
                                    value={form.payout_ifsc}
                                    onChange={(e) =>
                                        set("payout_ifsc")(e.target.value.toUpperCase())
                                    }
                                    maxLength={11}
                                    className={inputClass + " uppercase"}
                                    placeholder="HDFC0001234"
                                />
                            </Field>
                        </div>
                    </>
                )}
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <Field
                        id="payout-pan"
                        label="PAN"
                        hint="Required for tax (TDS) on your payments."
                    >
                        <Input
                            id="payout-pan"
                            data-testid={IDS.pan}
                            value={form.pan}
                            onChange={(e) => set("pan")(e.target.value.toUpperCase())}
                            maxLength={10}
                            className={inputClass + " uppercase"}
                            placeholder="ABCDE1234F"
                        />
                    </Field>
                    <Field
                        id="payout-gstin"
                        label="GSTIN (optional)"
                        hint="Only if you're registered for GST."
                    >
                        <Input
                            id="payout-gstin"
                            data-testid={IDS.gstin}
                            value={form.gstin}
                            onChange={(e) => set("gstin")(e.target.value.toUpperCase())}
                            maxLength={15}
                            className={inputClass + " uppercase"}
                            placeholder="29ABCDE1234F1Z5"
                        />
                    </Field>
                </div>
            </>
        ),

        // **Optional.** Counting it towards completeness made the most invasive
        // question here a condition of being reviewed at all. A delivery brief
        // asks for it where it matters. The note under the picker says why we
        // ask and who sees it.
        address: () => (
            <Field id="full-address" label="Full address (optional)">
                <AddressPicker
                    address={form.full_address}
                    lat={form.location_lat}
                    lng={form.location_lng}
                    placeId={form.location_place_id}
                    onChange={(patch) =>
                        setForm((f) => ({
                            ...f,
                            ...("address" in patch ? { full_address: patch.address } : {}),
                            ...("lat" in patch ? { location_lat: patch.lat } : {}),
                            ...("lng" in patch ? { location_lng: patch.lng } : {}),
                            ...("placeId" in patch ? { location_place_id: patch.placeId } : {}),
                        }))
                    }
                />
            </Field>
        ),

        // **Off unless they say otherwise**, in the plainest sentence there is.
        // The second line says what appears and what does not, because the
        // thing people worry about is their number.
        featuring: () => (
            <label
                htmlFor={IDS.homepageOptIn}
                className="flex cursor-pointer items-start gap-5 rounded-xl bg-card p-5 shadow-card md:p-6"
            >
                <span className="min-w-0 flex-1">
                    <span className="block text-body-lg font-semibold">
                        Show my profile on the WeAre Creators home page.
                    </span>
                    <span className="mt-2 block text-body text-muted-foreground">
                        Shows your name, photo, Instagram handle, city and topics. Never your number, fee or follower count. You can turn it off at any time and you are removed immediately.
                    </span>
                </span>
                <Switch
                    id={IDS.homepageOptIn}
                    data-testid={IDS.homepageOptIn}
                    checked={form.homepage_opt_in}
                    onCheckedChange={set("homepage_opt_in")}
                    className="mt-1 flex-none"
                />
            </label>
        ),

        [REVIEW]: () => (
            <>
                <ConfirmEmailNotice />
                {submittedAt && verificationStatus === "pending" && (
                    <p
                        data-testid={IDS.statusNote}
                        className="rounded-xl bg-card p-5 text-body-lg shadow-card"
                    >
                        Your profile is in review, usually for up to 48 hours.
                    </p>
                )}
                <ul
                    data-testid={IDS.missing}
                    className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card"
                >
                    {STEPS.map((s) => {
                        const gaps = missing.filter((m) => stepFor(m.field) === s.key);
                        return (
                            <ReviewRow
                                key={s.key}
                                step={s}
                                need={gaps.map((m) => m.label).join(", ")}
                                testid={
                                    gaps[0] ? IDS.missingItem(gaps[0].field) : IDS.section(s.key)
                                }
                                onOpen={() => openFromReview(s.key)}
                            />
                        );
                    })}
                </ul>
                <div>
                    <h2 className="text-h3">Optional</h2>
                    <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
                        {EXTRAS.map((s) => (
                            <ReviewRow
                                key={s.key}
                                step={s}
                                line={s.line}
                                testid={IDS.section(s.key)}
                                onOpen={() => openFromReview(s.key)}
                            />
                        ))}
                    </ul>
                </div>
            </>
        ),
    };

    const reviewing = step === REVIEW;
    const title = reviewing
        ? verified
            ? "Your profile"
            : completeness?.complete
              ? submittedAt
                  ? "In review"
                  : "Ready to submit"
              : "Profile not complete"
        : current.title;

    return (
        <div data-testid={IDS.page} className="min-h-screen bg-background">
            <header className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-4 px-4">
                {(returnTo || at > 0) && !reviewing ? (
                    <button
                        type="button"
                        onClick={goBack}
                        disabled={busy}
                        aria-label="Back"
                        className={cn(
                            "grid h-11 w-11 place-items-center rounded-control border border-line bg-card text-foreground hover:bg-muted",
                            FOCUS,
                        )}
                    >
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                ) : (
                    <Logo variant="horizontal" height={30} />
                )}
                {!returnTo && (
                    <button
                        type="button"
                        onClick={later}
                        disabled={busy}
                        data-testid={IDS.later}
                        className={cn(
                            "min-h-[2.75rem] rounded-control px-4 text-body font-semibold hover:bg-muted",
                            FOCUS,
                        )}
                    >
                        {reviewing ? "Close" : "Save and exit"}
                    </button>
                )}
            </header>

            <main className="mx-auto max-w-2xl px-4 pb-36 pt-2 md:pb-16">
                {at >= 0 && !returnTo && <Bars at={at} />}
                <h1
                    ref={titleRef}
                    tabIndex={-1}
                    className="app-title mt-6 outline-none focus-visible:outline-none"
                >
                    {title}
                </h1>
                {reviewing && verified && (
                    <p className="mt-3 text-body-lg text-muted-foreground">
                        Your profile stays live while you edit. Changing your name, handle, city or payment details means we review it again.
                    </p>
                )}

                <form
                    noValidate
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!reviewing) goOn();
                    }}
                    className="mt-7"
                >
                    <div
                        key={step}
                        data-testid={reviewing ? undefined : IDS.section(step)}
                        className="weare-settle space-y-6"
                    >
                        {screens[step]()}
                    </div>

                    {error && (
                        <p
                            data-testid={IDS.error}
                            role="alert"
                            className="mt-6 rounded-lg bg-state-rejected-wash px-5 py-4 text-body text-state-rejected"
                        >
                            {error}
                        </p>
                    )}

                    {/* Nothing here can be reviewed twice, so a verified creator
                        gets no button to send. */}
                    {!(reviewing && verified) && (
                        <div className="fixed inset-x-0 bottom-0 z-30 bg-background px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:static md:mt-8 md:p-0">
                            {reviewing ? (
                                <>
                                    <Button
                                        type="button"
                                        onClick={submit}
                                        data-testid={IDS.submit}
                                        disabled={!canSubmit || busy}
                                        className={PRIMARY_BUTTON}
                                    >
                                        {busy && (
                                            <Loader2
                                                className="mr-2 h-5 w-5 animate-spin"
                                                aria-hidden="true"
                                            />
                                        )}
                                        {busy
                                            ? "Sending…"
                                            : submittedAt
                                              ? "Resubmit"
                                              : "Submit for review"}
                                    </Button>
                                    {/* A dead button needs its reason beside it,
                                        or it just reads as broken. */}
                                    <p
                                        data-testid={canSubmit ? undefined : IDS.submitBlocked}
                                        className="mt-2 text-center text-meta text-muted-foreground"
                                    >
                                        {canSubmit
                                            ? "Brands can't see your profile until it is approved."
                                            : `Required: ${missing.map((m) => m.label).join(", ")}.`}
                                    </p>
                                </>
                            ) : (
                                <Button
                                    type="submit"
                                    data-testid={IDS.save}
                                    disabled={busy || imageBusy}
                                    className={PRIMARY_BUTTON}
                                >
                                    {saving ? "Saving…" : returnTo ? "Save" : "Next"}
                                </Button>
                            )}
                        </div>
                    )}
                </form>
            </main>
        </div>
    );
}
