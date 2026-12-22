// The creator profile builder.
//
// Signup asks for a name and a WhatsApp number and stops. Everything a brand
// actually shortlists on gets built here instead, and the two rules that shape
// this page follow from that:
//
//   1. Nothing is required to save. Somebody filling this in on a phone
//      between two things should be able to put down what they have and come
//      back — a form that refuses half an answer just gets abandoned with
//      nothing saved at all.
//   2. Saving is not submitting. The team only sees a profile when the creator
//      says it's ready, which the server only allows at 100%. That is why the
//      progress ring is the loudest thing on the page: it is the actual gate,
//      not decoration.
//
// The percentage and the missing list both come from the server, so the submit
// button and the rule behind it can never disagree.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { readNext } from "@/lib/nextPath";
import { notifySuccess } from "@/lib/feedback";
import { PAYOUT_METHODS } from "@/lib/payout";
import { motion, useReducedMotion } from "framer-motion";
import {
    ArrowRight,
    Check,
    Facebook,
    Instagram,
    Loader2,
    MapPin,
    Save,
    ShieldCheck,
    Upload,
    Users,
    Wallet,
    X,
    Youtube,
    IndianRupee,
    Image as ImageIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, formatApiError, mediaUrl } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import ConfirmEmailNotice from "@/components/ConfirmEmailNotice";
import { Navbar } from "@/components/Navbar";
import { CREATOR_ONBOARDING as IDS } from "@/constants/testIds";
import InstagramConnect from "@/components/creator/InstagramConnect";
import AddressPicker from "@/components/AddressPicker";
import TagEditor from "@/components/tags/TagEditor";
import { CREATOR_TAXONOMY, INDIAN_CITIES } from "@/lib/taxonomy";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

// Suggestions come from the shared taxonomy, which spans every category we
// accept. This file used to carry its own food-only list — cafe, brunch,
// bakery, brewery, home chef — which told a fashion or gaming creator the
// platform was not for them before they had typed anything.

const PLATFORMS = [
    { value: "instagram", label: "Instagram", Icon: Instagram },
    { value: "youtube", label: "YouTube", Icon: Youtube },
];

const normalise = (v) => v.trim().toLowerCase().replace(/\s+/g, " ");

// Mirrors MAX_UPLOAD_MB on the server; checked here only to fail fast.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

const RADIUS = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const Ring = ({ percent }) => {
    const still = useReducedMotion();
    const offset = CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, percent)) / 100);
    return (
        <div
            data-testid={IDS.ring}
            role="img"
            aria-label={`Profile ${percent}% complete`}
            className="relative h-16 w-16 flex-none"
        >
            <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                <circle cx="32" cy="32" r={RADIUS} fill="none" strokeWidth="3" className="stroke-border" />
                <motion.circle
                    cx="32"
                    cy="32"
                    r={RADIUS}
                    fill="none"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={CIRCUMFERENCE}
                    className="stroke-primary"
                    initial={false}
                    animate={{ strokeDashoffset: offset }}
                    transition={{ duration: still ? 0 : 0.6, ease: [0.22, 1, 0.36, 1] }}
                />
            </svg>
            <span
                data-testid={IDS.percent}
                className="absolute inset-0 grid place-items-center font-bold text-body"
            >
                {percent}%
            </span>
        </div>
    );
};

const Section = ({ id, title, note, children }) => (
    <section data-testid={IDS.section(id)} className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-label text-muted-foreground">{title}</p>
            {note && <span className="text-meta text-muted-foreground/80">{note}</span>}
        </div>
        {children}
    </section>
);

/** A chip editor for a free-text list with suggestions under it. */
const ChipList = ({ values, onChange, suggestions, editorId, inputId, chipId, suggestId, placeholder }) => {
    const [draft, setDraft] = useState("");

    const add = (raw) => {
        const value = normalise(raw);
        if (!value) return;
        if (!values.includes(value)) onChange([...values, value]);
        setDraft("");
    };
    const remove = (value) => onChange(values.filter((v) => v !== value));

    const onKeyDown = (e) => {
        if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(draft);
        } else if (e.key === "Backspace" && draft === "" && values.length > 0) {
            remove(values[values.length - 1]);
        }
    };

    const groups = (suggestions || [])
        .map(([name, terms]) => [name, terms.filter((t) => !values.includes(t))])
        .filter(([, terms]) => terms.length > 0);

    return (
        <div className="space-y-3">
            <div
                data-testid={editorId}
                className="rounded-md border border-border bg-card/60 p-3 focus-within:border-primary/50"
            >
                <div className="flex flex-wrap gap-2">
                    {values.map((v) => (
                        <span
                            key={v}
                            data-testid={chipId(v)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-label text-primary"
                        >
                            {v}
                            <button
                                type="button"
                                onClick={() => remove(v)}
                                aria-label={`Remove ${v}`}
                                className="-mr-1 grid h-9 w-9 place-items-center rounded-full opacity-70 transition-opacity duration-200 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:-mr-0.5 md:h-5 md:w-5"
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </span>
                    ))}
                    <input
                        data-testid={inputId}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={onKeyDown}
                        onBlur={() => draft.trim() && add(draft)}
                        className="min-h-[2.75rem] min-w-[140px] flex-1 bg-transparent px-2 py-1 text-body outline-none placeholder:text-muted-foreground md:min-h-0 md:text-meta"
                        placeholder={values.length === 0 ? placeholder : "Add another…"}
                    />
                </div>
            </div>
            {/* Grouped by category rather than one flat run. Eighty-seven chips
                in a row is a wall; fifteen headings you can skim to your own
                is a list. A group whose every term is already picked
                disappears rather than sitting there empty. */}
            {groups.length > 0 && (
                <div className="space-y-3">
                    {groups.map(([groupName, terms]) => (
                        <div key={groupName}>
                            <p className="text-label text-muted-foreground/70">
                                {groupName}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-2">
                                {terms.map((s) => (
                                    <button
                                        type="button"
                                        key={s}
                                        onClick={() => add(s)}
                                        data-testid={suggestId(s.replace(/\s+/g, "-"))}
                                        className="inline-flex min-h-[2.75rem] items-center rounded-full border border-border bg-transparent px-4 py-1 text-label text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background md:min-h-0 md:px-3"
                                    >
                                        + {s}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const Field = ({ id, label, hint, children }) => (
    <div>
        <Label htmlFor={id} className="text-label text-muted-foreground">
            {label}
        </Label>
        {children}
        {hint && <p className="mt-2 text-meta text-muted-foreground">{hint}</p>}
    </div>
);

const inputClass = "mt-2 h-12 border-border bg-card/60 focus-visible:ring-primary";

// ---------------------------------------------------------------------------

export default function CreatorOnboarding() {
    const { user, refresh } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    // Where they were headed when they were sent here to build a profile.
    const backTo = readNext(location.search);
    const still = useReducedMotion();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [completeness, setCompleteness] = useState(null);
    const [verificationStatus, setVerificationStatus] = useState("pending");
    const [submittedAt, setSubmittedAt] = useState(null);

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
        setForm({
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
        });
        setProfileImageUrl(data.profile_image_url || null);
        setVerificationStatus(data.verification_status || "pending");
        setSubmittedAt(data.submitted_for_review_at || null);
        setCompleteness(data.profile_completeness || null);
    }, []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const { data } = await api.get("/creator/profile");
                if (cancelled) return;
                applyProfile({ ...data, name: data.name || user?.name || "" });
            } catch (e) {
                if (!cancelled) setError(formatApiError(e));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [user, applyProfile]);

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

    /** Everything on the form, as the API wants it. Blanks are explicit nulls
     *  so clearing a field actually clears it. */
    const payload = useMemo(
        () => ({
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
        }),
        [form],
    );

    const save = async ({ quiet = false } = {}) => {
        setError("");
        setSaving(true);
        try {
            const { data } = await api.put("/creator/profile", payload);
            applyProfile({ ...data, profile_image_url: data.profile_image_url ?? profileImageUrl });
            await refresh(); // pick up any name change in the navbar
            if (!quiet) notifySuccess("Saved — come back any time");
            return true;
        } catch (err) {
            setError(formatApiError(err));
            return false;
        } finally {
            setSaving(false);
        }
    };

    const submit = async () => {
        // Save first: submitting what's on screen rather than what was last
        // written is the only behaviour that isn't a trap.
        if (!(await save({ quiet: true }))) return;
        setSubmitting(true);
        setError("");
        try {
            await api.post("/creator/profile/submit-for-review");
            notifySuccess("Sent to the WeAre team — we'll come back within 48 hours");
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

    const percent = completeness?.percent ?? 0;
    const missing = completeness?.missing || [];
    const canSubmit = Boolean(completeness?.complete) && verificationStatus !== "verified";
    const onInstagram = form.platforms.includes("instagram");
    const onYouTube = form.platforms.includes("youtube");

    if (loading) {
        return (
            <div data-testid={IDS.page} className="min-h-screen bg-background grain-page">
                <Navbar />
                <main data-testid={IDS.skeleton} className="mx-auto max-w-3xl space-y-8 px-5 py-12 md:px-6 md:py-16">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-10 w-2/3" />
                    <Skeleton className="h-24 w-full rounded-md" />
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="space-y-3">
                            <Skeleton className="h-3 w-24" />
                            <Skeleton className="h-12 w-full rounded-md" />
                            <Skeleton className="h-12 w-full rounded-md" />
                        </div>
                    ))}
                </main>
            </div>
        );
    }

    return (
        <div data-testid={IDS.page} className="min-h-screen bg-background grain-page">
            <Navbar />
            <main className="mx-auto max-w-3xl px-5 py-12 md:px-6 md:py-16">
                <p className="text-label text-primary">
                    Creator · Your profile
                </p>
                <ConfirmEmailNotice className="my-6" />
                <h1 className="app-title mt-4">
                    Tell us about you.
                </h1>
                <p className="mt-6 max-w-xl text-body leading-relaxed text-muted-foreground">
                    {verificationStatus === "verified"
                        ? "You're verified, so you stay live while you edit. Changing your name, handle or city means we'll take another look — you won't drop off the directory in the meantime."
                        : "Fill in as much as you like and save. Nothing here is required to save, and nobody sees it until you send it to us."}
                </p>

                {/* The gate, made visible. The ring is what decides whether the
                    submit button works, so it sits above the form rather than
                    at the end of it. */}
                <div className="mt-10 flex flex-col gap-5 rounded-md border border-border bg-card p-6 sm:flex-row sm:items-center grain-surface">
                    <Ring percent={percent} />
                    <div className="min-w-0 flex-1">
                        {completeness?.complete ? (
                            <p className="font-bold text-h3 leading-tight">
                                That's everything — send it over when you're ready.
                            </p>
                        ) : (
                            <>
                                <p className="font-bold text-h3 leading-tight">
                                    {percent === 0
                                        ? "Let's get you on the directory."
                                        : "Nearly there."}
                                </p>
                                <ul data-testid={IDS.missing} className="mt-3 flex flex-wrap gap-2">
                                    {missing.map((row) => (
                                        <li
                                            key={row.field}
                                            data-testid={IDS.missingItem(row.field)}
                                            className="rounded-full border border-border bg-background/60 px-3 py-1 text-meta text-muted-foreground"
                                        >
                                            {row.label}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                        {submittedAt && verificationStatus === "pending" && (
                            <p data-testid={IDS.statusNote} className="mt-3 text-meta text-primary">
                                Already with the team — reviews usually finish within 48 hours.
                            </p>
                        )}
                    </div>
                </div>

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        save();
                    }}
                    noValidate
                    className="mt-12 space-y-12"
                >
                    <Section id="you" title="You">
                        <div className="flex flex-wrap items-center gap-5">
                            <div
                                data-testid={IDS.photoPreview}
                                className="media-frame grid aspect-square h-20 w-20 flex-none place-items-center rounded-md border border-border"
                            >
                                {profileImageUrl ? (
                                    <img src={mediaUrl(profileImageUrl)} alt="Your profile" className="h-full w-full object-cover" />
                                ) : (
                                    <ImageIcon className="h-6 w-6 text-muted-foreground" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <Label className="text-label text-muted-foreground">
                                    Profile photo
                                </Label>
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/gif"
                                        onChange={onPickImage}
                                        data-testid={IDS.photoInput}
                                        className="hidden"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={imageBusy}
                                        data-testid={IDS.photoUpload}
                                        onClick={() => fileInputRef.current?.click()}
                                        className="h-11 rounded-full border-input bg-transparent hover:bg-muted"
                                    >
                                        {imageBusy ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Uploading…
                                            </>
                                        ) : (
                                            <>
                                                <Upload className="mr-2 h-4 w-4" />
                                                {profileImageUrl ? "Replace photo" : "Upload photo"}
                                            </>
                                        )}
                                    </Button>
                                    {profileImageUrl && (
                                        <button
                                            type="button"
                                            disabled={imageBusy}
                                            onClick={onRemoveImage}
                                            data-testid={IDS.photoRemove}
                                            className="text-label text-muted-foreground transition-colors duration-200 hover:text-state-rejected disabled:opacity-40"
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>
                                <p className="mt-2 text-meta text-muted-foreground">
                                    JPEG, PNG, WebP or GIF, up to 5MB. Saves on its own.
                                </p>
                                {imageError && (
                                    <p data-testid={IDS.photoError} className="mt-2 text-meta text-destructive">
                                        {imageError}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="grid gap-5 md:grid-cols-2">
                            <Field id="name" label="Full name">
                                <Input
                                    id="name"
                                    data-testid={IDS.name}
                                    value={form.name}
                                    onChange={setText("name")}
                                    maxLength={120}
                                    className={inputClass}
                                    placeholder="e.g. Priya Rao"
                                />
                            </Field>
                            <Field id="email" label="Email">
                                <Input
                                    id="email"
                                    data-testid={IDS.email}
                                    type="email"
                                    value={form.email}
                                    onChange={setText("email")}
                                    className={inputClass}
                                    placeholder="you@studio.in"
                                />
                            </Field>
                        </div>
                    </Section>

                    <Section id="where" title="Where you are">
                        <div className="grid gap-5 md:grid-cols-2">
                            <Field
                                id="city"
                                label="City"
                                hint="Brands filter on this, so it has to be one we recognise."
                            >
                                <Select
                                    value={form.city || undefined}
                                    onValueChange={(v) => setForm((f) => ({ ...f, city: v }))}
                                >
                                    <SelectTrigger
                                        id="city"
                                        data-testid={IDS.city}
                                        className={inputClass}
                                    >
                                        <SelectValue placeholder="Pick your city" />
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
                                hint="Indiranagar, Bandra, Koramangala — helps us pick who's nearby for a shoot. Skip it if you'd rather not say."
                            >
                                <div className="relative mt-2">
                                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        id="address"
                                        data-testid={IDS.address}
                                        value={form.address}
                                        onChange={setText("address")}
                                        maxLength={500}
                                        className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                        placeholder="e.g. Indiranagar"
                                    />
                                </div>
                            </Field>
                        </div>
                        {/* **Optional, and it says so now.** It was counted
                            towards completeness, which made the most
                            invasive question on the form a condition of
                            being reviewed at all — including for a creator
                            who shoots nothing but venue work and will never
                            be sent anything. It is asked where it bites
                            instead: a delivery brief says a creator cannot
                            be shortlisted without one. The note under the
                            picker is the other half — why we are asking, and
                            who sees it. */}
                        <Field id="full-address" label="Full address (optional)">
                            <AddressPicker
                                address={form.full_address}
                                lat={form.location_lat}
                                lng={form.location_lng}
                                placeId={form.location_place_id}
                                onChange={(patch) =>
                                    setForm((f) => ({
                                        ...f,
                                        ...("address" in patch
                                            ? { full_address: patch.address }
                                            : {}),
                                        ...("lat" in patch ? { location_lat: patch.lat } : {}),
                                        ...("lng" in patch ? { location_lng: patch.lng } : {}),
                                        ...("placeId" in patch
                                            ? { location_place_id: patch.placeId }
                                            : {}),
                                    }))
                                }
                            />
                        </Field>
                    </Section>

                    <Section id="make" title="What you make" note="Your own work">
                        <ChipList
                            values={form.genres}
                            onChange={set("genres")}
                            suggestions={CREATOR_TAXONOMY}
                            editorId={IDS.genres}
                            inputId={IDS.genresInput}
                            chipId={IDS.genreChip}
                            suggestId={IDS.genreSuggest}
                            placeholder="e.g. food, travel — press Enter"
                        />
                    </Section>

                    <Section id="cover" title="What you cover for brands" note="How briefs find you">
                        <ChipList
                            values={form.niches}
                            onChange={set("niches")}
                            suggestions={CREATOR_TAXONOMY}
                            editorId={IDS.niches}
                            inputId={IDS.nichesInput}
                            chipId={IDS.nicheChip}
                            suggestId={IDS.nicheSuggest}
                            placeholder="e.g. streetwear, home workouts — press Enter"
                        />
                    </Section>

                    {/* **Tags from one vocabulary**, which is what matching
                        reads. With Instagram connected, the model suggests
                        them from your captions; without it, this is where a
                        creator picks them. Saved on its own button — a tag
                        set is not part of the profile's completeness. */}
                    <TagEditor endpoint="/creator/tags" decide title="Tags briefs are matched on" />

                    <Section id="platforms" title="Where you post">
                        <div className="grid gap-3 sm:grid-cols-2">
                            {PLATFORMS.map(({ value, label, Icon }) => {
                                const on = form.platforms.includes(value);
                                return (
                                    <button
                                        type="button"
                                        key={value}
                                        data-testid={IDS.platform(value)}
                                        aria-pressed={on}
                                        onClick={() =>
                                            set("platforms")(
                                                on
                                                    ? form.platforms.filter((p) => p !== value)
                                                    : [...form.platforms, value],
                                            )
                                        }
                                        className={
                                            "flex min-h-[3.5rem] items-center gap-3 rounded-md border px-4 text-left transition-colors duration-200 " +
                                            (on
                                                ? "border-primary bg-primary/10 text-primary"
                                                : "border-border bg-card/60 text-muted-foreground hover:border-tint/30")
                                        }
                                    >
                                        <Icon className="h-4 w-4 flex-none" />
                                        <span className="text-meta">{label}</span>
                                        {on && <Check className="ml-auto h-4 w-4 flex-none" />}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Only the channels they actually picked get asked for.
                            Demanding a YouTube link from somebody who only posts
                            on Instagram would put 100% permanently out of reach,
                            and with it the ability to submit at all. */}
                        {onInstagram && (
                            <motion.div
                                initial={still ? false : { opacity: 0, y: -6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.25 }}
                                className="grid gap-5 md:grid-cols-2"
                            >
                                <Field id="ig-handle" label="Instagram handle">
                                    <div className="relative mt-2">
                                        <Instagram className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="ig-handle"
                                            data-testid={IDS.igHandle}
                                            value={form.instagram_handle}
                                            onChange={setText("instagram_handle")}
                                            className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                            placeholder="@your.handle"
                                        />
                                    </div>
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
                            </motion.div>
                        )}

                        {/* Official stats, when Instagram is one of them. The
                            self-reported figure below stays as the fallback. */}
                        {onInstagram && (
                            <InstagramConnect onChanged={refreshCompleteness} />
                        )}

                        {onYouTube && (
                            <motion.div
                                initial={still ? false : { opacity: 0, y: -6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.25 }}
                            >
                                <Field id="yt-url" label="YouTube channel link">
                                    <div className="relative mt-2">
                                        <Youtube className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="yt-url"
                                            data-testid={IDS.youtube}
                                            type="url"
                                            value={form.youtube_url}
                                            onChange={setText("youtube_url")}
                                            className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                            placeholder="https://youtube.com/@yourchannel"
                                        />
                                    </div>
                                </Field>
                            </motion.div>
                        )}

                        {/* Facebook is not one of the platforms completeness
                            asks about, so it is here unconditionally and
                            optional. Some creators' audience is on Facebook
                            and nowhere else; not asking loses them, asking
                            costs a line. */}
                        <Field
                            id="fb-url"
                            label="Facebook profile or page (optional)"
                        >
                            <div className="relative mt-2">
                                <Facebook className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    id="fb-url"
                                    data-testid={IDS.facebook}
                                    type="url"
                                    value={form.facebook_url}
                                    onChange={setText("facebook_url")}
                                    className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                    placeholder="https://facebook.com/yourpage"
                                />
                            </div>
                        </Field>
                    </Section>

                    <Section
                        id="about"
                        title="About you"
                        note="In your own words"
                    >
                        <Field
                            id="about"
                            label="Tell us about yourself"
                            hint="What you make, who watches it, what you're good at. Brands read this, and it's the part of your profile that isn't a dropdown."
                        >
                            <Textarea
                                id="about"
                                data-testid={IDS.about}
                                value={form.about}
                                onChange={setText("about")}
                                rows={5}
                                maxLength={1500}
                                className="mt-2 border-border bg-card/60 focus-visible:ring-primary"
                                placeholder="What you make, who watches it, and the kind of work you want more of…"
                            />
                            <p className="mt-1.5 text-right text-meta text-muted-foreground">
                                {(form.about || "").length}/1500
                            </p>
                        </Field>
                    </Section>

                    {/* Consent to being featured publicly.
                        **Off unless they say otherwise**, and said in the
                        plainest sentence available — a consent control that
                        needs interpreting is one somebody agrees to without
                        knowing what they agreed to. The second line says what
                        appears and what does not, because "your profile" on a
                        page like this could mean anything and the thing
                        people worry about is their number. */}
                    <Section
                        id="featuring"
                        title="Being featured"
                        note="Your choice, and reversible"
                    >
                        <label
                            htmlFor={IDS.homepageOptIn}
                            className="flex cursor-pointer items-start gap-4 rounded-lg border border-border bg-card/60 p-5"
                        >
                            <Switch
                                id={IDS.homepageOptIn}
                                data-testid={IDS.homepageOptIn}
                                checked={form.homepage_opt_in}
                                onCheckedChange={set("homepage_opt_in")}
                                className="mt-0.5 data-[state=checked]:bg-primary"
                            />
                            <span className="text-meta">
                                <span className="block text-foreground">
                                    Show my profile on the WeAre Creators homepage.
                                </span>
                                <span className="mt-1.5 block text-meta leading-relaxed text-muted-foreground">
                                    Your name, photo, Instagram handle, city and what you
                                    cover — never your number, your rate or your follower
                                    count. Turn it off any time and you come off straight
                                    away.
                                </span>
                            </span>
                        </label>
                    </Section>

                    <Section id="rates" title="Your rate">
                        <div className="grid gap-5 md:grid-cols-2">
                            <Field id="base-rate" label="Base rate per collab">
                                <div className="relative mt-2">
                                    <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        id="base-rate"
                                        data-testid={IDS.baseRate}
                                        type="number"
                                        min="0"
                                        step="100"
                                        value={form.base_rate}
                                        onChange={setText("base_rate")}
                                        className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                        placeholder="e.g. 5000"
                                    />
                                </div>
                            </Field>
                            <Field
                                id="followers"
                                label="Followers"
                                hint="Your own figure. Connect Instagram above and the real one takes over — this stays as the fallback."
                            >
                                <div className="relative mt-2">
                                    <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        id="followers"
                                        data-testid={IDS.followers}
                                        type="number"
                                        min="0"
                                        step="100"
                                        value={form.follower_count}
                                        onChange={setText("follower_count")}
                                        className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                        placeholder="e.g. 12400"
                                    />
                                </div>
                            </Field>
                        </div>
                    </Section>

                    <Section id="payout" title="Getting paid" note="Not needed to be reviewed">
                        <p className="text-body leading-relaxed text-muted-foreground">
                            {/* Said plainly so nobody thinks bank details are the
                                price of being looked at. They aren't. */}
                            We can't release a payment without these, but you don't
                            need them to submit your profile. Only the WeAre team ever
                            sees this — brands never do.
                        </p>
                        {/* **The method first, then only the fields it needs.**
                            Showing both sets at once asks everybody to ignore
                            half a form, and leaves a half-typed bank account
                            sitting beside a UPI ID with nothing saying which
                            one we should actually pay. */}
                        <Field id="payout-method" label="How would you like to be paid?">
                            <div className="mt-2 grid gap-3 sm:grid-cols-2">
                                {PAYOUT_METHODS.map((m) => (
                                    <button
                                        key={m.value}
                                        type="button"
                                        aria-pressed={form.payout_method === m.value}
                                        data-testid={IDS.payoutMethod(m.value)}
                                        onClick={() => set("payout_method")(m.value)}
                                        className={
                                            "min-h-[3.5rem] rounded-md border px-4 py-3 text-left transition-colors duration-200 " +
                                            (form.payout_method === m.value
                                                ? "border-primary bg-primary/10 text-primary"
                                                : "border-border text-muted-foreground hover:border-tint/30")
                                        }
                                    >
                                        <span className="block text-meta">{m.label}</span>
                                        <span className="mt-0.5 block text-meta opacity-70">
                                            {m.hint}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </Field>

                        {form.payout_method === "upi" && (
                            <div className="grid gap-5 md:grid-cols-2">
                                <Field id="payout-upi" label="UPI ID">
                                    <div className="relative mt-2">
                                        <Wallet className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="payout-upi"
                                            data-testid={IDS.upi}
                                            value={form.payout_upi}
                                            onChange={setText("payout_upi")}
                                            maxLength={120}
                                            className="h-12 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                            placeholder="e.g. priya@okhdfcbank"
                                        />
                                    </div>
                                </Field>
                            </div>
                        )}

                        {form.payout_method === "bank" && (
                            <div className="grid gap-5 md:grid-cols-2">
                                <Field id="payout-name" label="Name on the account">
                                    <Input
                                        id="payout-name"
                                        data-testid={IDS.payoutName}
                                        value={form.payout_account_name}
                                        onChange={setText("payout_account_name")}
                                        maxLength={140}
                                        className={inputClass}
                                        placeholder="As it appears on your bank account"
                                    />
                                </Field>
                                <Field id="payout-account" label="Account number">
                                    <Input
                                        id="payout-account"
                                        inputMode="numeric"
                                        data-testid={IDS.payoutAccount}
                                        value={form.payout_account_number}
                                        onChange={setText("payout_account_number")}
                                        maxLength={20}
                                        className={inputClass}
                                        placeholder="From your passbook or statement"
                                    />
                                </Field>
                                <Field
                                    id="payout-ifsc"
                                    label="IFSC"
                                    hint="Eleven characters — it names your branch."
                                >
                                    <Input
                                        id="payout-ifsc"
                                        data-testid={IDS.payoutIfsc}
                                        value={form.payout_ifsc}
                                        onChange={(e) => set("payout_ifsc")(e.target.value.toUpperCase())}
                                        maxLength={11}
                                        className={inputClass + " uppercase"}
                                        placeholder="HDFC0001234"
                                    />
                                </Field>
                            </div>
                        )}
                        <div className="grid gap-5 md:grid-cols-2">
                            <Field id="payout-pan" label="PAN" hint="Required for TDS on your payout.">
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
                            <Field id="payout-gstin" label="GSTIN" hint="Only if you're GST-registered.">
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
                    </Section>

                    {error && (
                        <p data-testid={IDS.error} className="text-meta text-destructive">
                            {error}
                        </p>
                    )}

                    <div className="space-y-4 border-t border-border pt-8">
                        <div className="flex items-center gap-2 text-meta text-muted-foreground">
                            <ShieldCheck className="h-4 w-4 flex-none text-primary" />
                            {verificationStatus === "verified"
                                ? "You stay live while we review any changes."
                                : "Nothing is shared with brands until the team has reviewed your profile."}
                        </div>

                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                            <Button
                                type="submit"
                                variant="outline"
                                data-testid={IDS.save}
                                disabled={saving || submitting}
                                className="h-12 rounded-full border-input bg-transparent hover:bg-muted"
                            >
                                {saving ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Saving…
                                    </>
                                ) : (
                                    <>
                                        <Save className="mr-2 h-4 w-4" />
                                        Save progress
                                    </>
                                )}
                            </Button>

                            {verificationStatus !== "verified" && (
                                <Button
                                    type="button"
                                    onClick={submit}
                                    data-testid={IDS.submit}
                                    disabled={!canSubmit || saving || submitting}
                                    className="group h-12 rounded-full bg-primary px-7 text-primary-foreground hover:bg-primary-hover disabled:opacity-40"
                                >
                                    {submitting ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            Sending…
                                        </>
                                    ) : (
                                        <>
                                            {submittedAt ? "Send again" : "Submit for review"}
                                            <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                                        </>
                                    )}
                                </Button>
                            )}

                            <Link
                                to="/dashboard"
                                data-testid={IDS.later}
                                className="inline-flex min-h-[3rem] items-center text-meta text-muted-foreground transition-colors duration-200 hover:text-primary"
                            >
                                Finish later
                            </Link>
                        </div>

                        {!canSubmit && verificationStatus !== "verified" && (
                            <p data-testid={IDS.submitBlocked} className="text-meta text-muted-foreground">
                                {/* The button being dead needs a reason next to
                                    it, or it just reads as broken. */}
                                {missing.length} still to go before you can send this
                                over: {missing.map((m) => m.label).join(", ")}.
                            </p>
                        )}
                    </div>
                </form>
            </main>
        </div>
    );
}
