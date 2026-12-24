import React, { useMemo, useState } from "react";
import { CIRCUMVENTION, EMAIL_AUTH, SIGNUP } from "@/constants/testIds";
import { CIRCUMVENTION_TERMS } from "@/lib/platformTerms";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { notifySuccess } from "@/lib/feedback";
import { Camera, Building2 } from "lucide-react";
import { useAuth, isBrandSide } from "@/context/AuthContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import OtpForm, { normalizePhone, validatePhone } from "@/components/OtpForm";
import {
    AuthError,
    AuthField,
    MethodSwitch,
    PasswordField,
    SubmitButton,
} from "@/components/auth/Fields";
import { emailProblem, passwordProblem } from "@/lib/passwords";
import GoogleButton from "@/components/auth/GoogleButton";
import useSignInMethods from "@/lib/useSignInMethods";
import PlaceholderImage from "@/components/marketing/PlaceholderImage";
import useWide from "@/lib/useWide";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { CONTACT_ROLES, OTHER_ROLE } from "@/lib/contactRoles";
import Logo from "@/components/brand/Logo";
import { NEXT_PARAM, safeNext, withNext } from "@/lib/nextPath";

const ROLE_OPTIONS = [
    {
        value: "creator",
        title: "I'm a Creator",
        subtitle: "Storytellers across F&B, retail, real estate, fashion, travel and lifestyle.",
        Icon: Camera,
    },
    {
        value: "brand",
        title: "I'm a Brand",
        subtitle: "Café, restaurant, hotel, retail, real estate, fashion or travel brand.",
        Icon: Building2,
    },
];

export default function Signup() {
    const { register, registerWithGoogle, requestOtp, verifyOtp } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const initialRole = useMemo(() => {
        const r = params.get("role");
        return r === "brand" ? "brand" : "creator";
    }, [params]);

    // Where they were headed before they were asked to sign up — the brief
    // they opened from a WhatsApp link, most of the time. It is carried into
    // the builder rather than followed now: a brand-new creator with an empty
    // profile cannot pitch yet, so dropping them straight back on the brief
    // would be a page telling them to go somewhere else. The builder sends
    // them on when they submit.
    const next = useMemo(() => safeNext(params.get(NEXT_PARAM)), [params]);

    const [role, setRole] = useState(initialRole);
    // Somebody Google has just introduced: the address is settled and there is
    // no password to choose. Router state, so a reload asks Google again.
    const location = useLocation();
    const [google, setGoogle] = useState(location.state?.google || null);
    const wide = useWide();
    const [name, setName] = useState(
        initialRole === "creator" ? google?.name || "" : "",
    );
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    // Email first; WhatsApp is offered only where a code can be sent.
    const [method, setMethod] = useState("email");
    const byEmail = method === "email";
    const methods = useSignInMethods();
    // A brand registers one named person, who becomes its only login. Asked
    // here rather than later because the audit log should say a name from the
    // first action, and because verification asks for exactly these three.
    const [managerName, setManagerName] = useState(google?.name || "");
    // A picked role, plus the box "Other" opens. What gets sent is one
    // string either way — the server keeps this free text, so an unusual role
    // is still a role rather than a value the form has no slot for.
    const [roleOption, setRoleOption] = useState("");
    const [roleOther, setRoleOther] = useState("");
    const managerDesignation =
        roleOption === OTHER_ROLE ? roleOther : roleOption;
    const [managerEmail, setManagerEmail] = useState("");
    const isBrand = role === "brand";
    // Consent is recorded against the account, so it has to be an actual act.
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    // Which fields the person has finished with. Validation appears on blur,
    // not on the first keystroke: flagging "P" as too short while somebody is
    // still typing "Priya" is correct and useless.
    const [touched, setTouched] = useState({});
    const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));

    const nameProblem = !name.trim()
        ? `${role === "brand" ? "Brand name" : "Your name"} is required.`
        : name.trim().length < 2
          ? "That looks too short."
          : null;
    const managerNameProblem =
        isBrand && !managerName.trim() ? "We need the name of the person running this." : null;
    // Advice, not a refusal: the server does not require a work email, and a
    // café on Gmail is a real business.
    const managerEmailProblem =
        isBrand && !byEmail && managerEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(managerEmail.trim())
            ? "That doesn't look like an email address."
            : null;
    const termsProblem = !acceptedTerms ? "Accept the terms to continue." : null;

    // What to tell somebody whose Send button is off. First unmet thing only —
    // a list of four problems at once reads as a wall.
    const blockedReason =
        [nameProblem, managerNameProblem, managerEmailProblem, termsProblem].find(Boolean) || null;

    // Sent on both OTP steps, so a code requested and verified minutes apart
    // still lands the contact. Empty for creators, who have no such concept.
    const brandContact = isBrand
        ? {
              manager_name: managerName.trim() || undefined,
              manager_designation: managerDesignation.trim() || undefined,
              // On the email door the address they sign in with is the one.
              manager_email: (!byEmail && managerEmail.trim()) || undefined,
          }
        : {};

    const enter = (user) => {
        notifySuccess(
            user.verification_email === "sent"
                ? "Account created. We've emailed you a link to confirm your address."
                : "Account created — welcome to WeAre.",
        );
        const home =
            user?.role === "creator"
                ? "/onboarding/creator"
                : isBrandSide(user?.role)
                ? "/onboarding/brand"
                : "/dashboard";
        navigate(withNext(home, next), { replace: true });
    };

    // In the order the boxes are on the page. The number is required here and
    // not by the server, because the operation runs on WhatsApp and this is
    // the one moment everybody is asked for it.
    const emailBlockedReason =
        [
            nameProblem,
            managerNameProblem,
            google ? null : emailProblem(email),
            google ? null : passwordProblem(password),
            validatePhone(phone),
            termsProblem,
        ].find(Boolean) || null;

    const submitEmail = async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        const fields = {
            name: name.trim(),
            role,
            phone: normalizePhone(phone),
            accept_terms: acceptedTerms,
            ...brandContact,
        };
        const res = google
            ? await registerWithGoogle(fields)
            : await register({ ...fields, email: email.trim(), password });
        setBusy(false);
        if (res.ok) enter(res.user);
        else {
            // The half hour is up. Back to the ordinary form, Google's button
            // on it, with everything they typed still there.
            if (res.code === "google_expired") setGoogle(null);
            setError(res.error);
        }
    };

    // Who they are, and what they agree to. The same on both doors; what sits
    // between them is the email boxes or the WhatsApp number.
    const whoFields = (
        <>
            <div>
                <Label htmlFor="name" className="text-xs uppercase tracking-[0.15em] text-muted-foreground">
                    {role === "brand" ? "Brand name" : "Full name"}
                </Label>
                <Input
                    id="name"
                    data-testid={SIGNUP.nameInput}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => touch("name")}
                    aria-invalid={(touched.name && Boolean(nameProblem)) || undefined}
                    className={
                        "mt-2 h-11 bg-card/60 focus-visible:ring-primary " +
                        (touched.name && nameProblem
                            ? "border-destructive/60"
                            : "border-border")
                    }
                    placeholder={isBrand ? "e.g. Toit Brewpub" : "e.g. Priya Rao"}
                />
                {touched.name && nameProblem && (
                    <p
                        data-testid={SIGNUP.nameError}
                        className="mt-2 text-xs text-destructive"
                    >
                        {nameProblem}
                    </p>
                )}
            </div>

            {isBrand && (
                <div
                    data-testid="signup-brand-contact"
                    className="flex flex-col gap-4 rounded-md border border-border bg-card/40 p-4"
                >
                    <p className="text-xs leading-relaxed text-muted-foreground">
                        One person runs the account. These details are their
                        login, and their name is what creators and our
                        team see on your campaigns.
                    </p>
                    <div>
                        <Label
                            htmlFor="manager-name"
                            className="text-xs uppercase tracking-[0.15em] text-muted-foreground"
                        >
                            Your full name
                        </Label>
                        <Input
                            id="manager-name"
                            data-testid={SIGNUP.managerNameInput}
                            value={managerName}
                            onChange={(e) => setManagerName(e.target.value)}
                            onBlur={() => touch("managerName")}
                            aria-invalid={
                                (touched.managerName &&
                                    Boolean(managerNameProblem)) ||
                                undefined
                            }
                            className={
                                "mt-2 h-11 bg-card/60 focus-visible:ring-primary " +
                                (touched.managerName && managerNameProblem
                                    ? "border-destructive/60"
                                    : "border-border")
                            }
                            placeholder="e.g. Priya Rao"
                        />
                        {touched.managerName && managerNameProblem && (
                            <p
                                data-testid={SIGNUP.managerNameError}
                                className="mt-2 text-xs text-destructive"
                            >
                                {managerNameProblem}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label
                            htmlFor="manager-designation"
                            className="text-xs uppercase tracking-[0.15em] text-muted-foreground"
                        >
                            Your role there
                        </Label>
                        <Select
                            value={roleOption}
                            onValueChange={setRoleOption}
                        >
                            <SelectTrigger
                                id="manager-designation"
                                data-testid="signup-manager-designation-input"
                                className="mt-2 h-11 border-border bg-card/60 focus:ring-primary"
                            >
                                <SelectValue placeholder="Pick one" />
                            </SelectTrigger>
                            <SelectContent>
                                {CONTACT_ROLES.map((r) => (
                                    <SelectItem
                                        key={r}
                                        value={r}
                                        data-testid={`signup-role-${r
                                            .toLowerCase()
                                            .replace(/\s+/g, "-")}`}
                                    >
                                        {r}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {/* "Other" stored as the word
                            "Other" tells a reviewer
                            nothing, so it opens a box
                            instead of ending the
                            question. */}
                        {roleOption === OTHER_ROLE && (
                            <Input
                                data-testid="signup-manager-role-other"
                                value={roleOther}
                                onChange={(e) => setRoleOther(e.target.value)}
                                className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                placeholder="e.g. Head of Partnerships"
                            />
                        )}
                    </div>
                    {!byEmail && (
                        <div>
                            <Label
                                htmlFor="manager-email"
                                className="text-xs uppercase tracking-[0.15em] text-muted-foreground"
                            >
                                Work email
                            </Label>
                            <Input
                                id="manager-email"
                                type="email"
                                inputMode="email"
                                autoComplete="email"
                                data-testid={SIGNUP.managerEmailInput}
                                value={managerEmail}
                                onChange={(e) => setManagerEmail(e.target.value)}
                                onBlur={() => touch("managerEmail")}
                                aria-invalid={
                                    (touched.managerEmail &&
                                        Boolean(managerEmailProblem)) ||
                                    undefined
                                }
                                className={
                                    "mt-2 h-11 bg-card/60 focus-visible:ring-primary " +
                                    (touched.managerEmail && managerEmailProblem
                                        ? "border-destructive/60"
                                        : "border-border")
                                }
                                placeholder="e.g. priya@toit.in"
                            />
                            {touched.managerEmail && managerEmailProblem && (
                                <p
                                    data-testid={SIGNUP.managerEmailError}
                                    className="mt-2 text-xs text-destructive"
                                >
                                    {managerEmailProblem}
                                </p>
                            )}
                        </div>
                    )}
                </div>
            )}
        </>
    );
    const agreement = (
        <>
            {/* **The one rule that ends an account, above
                the box that agrees to it.** It is the
                heaviest consequence on this platform, so
                burying it behind a link to /terms would
                make it a rule somebody only meets when it
                is applied to them — which is a rule they
                can fairly say they never read. Creators
                only: a brand leaving loses very little
                and nothing here is enforced against them.
                Mirrored from `CIRCUMVENTION_TERMS`, with
                a drift test, because this screen renders
                before any account exists to fetch for. */}
            {!isBrand && (
                <p
                    data-testid={CIRCUMVENTION.terms}
                    className="rounded-lg border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground"
                >
                    <span className="mb-1.5 block text-[10px] uppercase tracking-[0.2em] text-primary">
                        One rule worth reading
                    </span>
                    {CIRCUMVENTION_TERMS}
                </p>
            )}
            <label
                htmlFor="accept-terms"
                className="-my-2 flex min-h-[2.75rem] cursor-pointer items-start gap-3 py-2 text-xs leading-relaxed text-muted-foreground"
            >
                <Checkbox
                    id="accept-terms"
                    data-testid="signup-terms-checkbox"
                    checked={acceptedTerms}
                    onCheckedChange={(v) => setAcceptedTerms(v === true)}
                    className="mt-0.5 h-5 w-5 flex-none border-input focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                />
                <span>
                    I agree to the{" "}
                    <Link
                        to="/terms"
                        data-testid="signup-terms-link"
                        className="text-primary underline-offset-4 hover:underline"
                    >
                        terms
                    </Link>{" "}
                    and{" "}
                    <Link
                        to="/privacy"
                        data-testid="signup-privacy-link"
                        className="text-primary underline-offset-4 hover:underline"
                    >
                        privacy policy
                    </Link>
                    , including how WeAre stores my contact details.
                </span>
            </label>
        </>
    );

    return (
        <div data-testid="signup-page" className="grid min-h-screen grid-cols-1 md:grid-cols-2">
            <div className="relative hidden md:block">
                <PlaceholderImage
                    // PLACEHOLDER IMAGE: Creator setting up a shot on location, portrait crop for the auth aside.
                    slot="auth-signup"
                    fill
                    sizes="50vw"
                    // The first thing on screen from `md`, and not on screen
                    // at all below it: the aside is `hidden` there, and an
                    // eager image inside `display: none` is still fetched —
                    // a phone would download a picture it never draws. Lazy
                    // on a phone is the one way not to.
                    eager={wide}
                    className="opacity-60"
                />
                <div className="absolute inset-0 bg-gradient-to-br from-background/40 via-background/60 to-background" />
                <div className="relative flex h-full flex-col justify-between p-12">
                    <Link to="/" className="-my-2 min-h-[2.75rem] py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background md:my-0 md:min-h-0 md:py-0 inline-flex items-center transition-opacity duration-200 hover:opacity-80">
                        <Logo variant="horizontal" height={32} />
                    </Link>
                    <div className="relative">
                        {/* The text's own ground — see `Login.jsx`: the red
                            eyebrow needs navy under it to reach 4.5:1. */}
                        <div
                            aria-hidden
                            data-testid="auth-aside-scrim"
                            className="absolute -inset-x-12 -bottom-12 -top-40 bg-[linear-gradient(to_top,hsl(var(--background))_calc(100%_-_10rem),transparent)]"
                        />
                        <div className="relative max-w-md">
                            {/* Was "Invite-only" over "Get on the list", which
                                describes a product we do not have: signup is open,
                                there is no waitlist and no invite gate. What is
                                true is the review — a creator is checked before
                                they can apply to a brief — so that is what it
                                says. Telling somebody they are queueing for
                                admission at the moment they are filling in the
                                form is also the worst possible place to say it. */}
                            <p className="text-xs uppercase tracking-[0.2em] text-primary">Free to join</p>
                            <p className="mt-4 font-serif text-4xl leading-tight">
                                Sign up in a minute. Every profile is reviewed by our team
                                before you can apply to a brief.
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-center bg-background p-6 md:p-12">
                <div className="w-full max-w-md">
                    <Link to="/" className="mb-10 -my-2 inline-flex min-h-[2.75rem] items-center py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background md:hidden">
                        <Logo variant="stacked" height={72} />
                    </Link>
                    <p className="text-xs uppercase tracking-[0.22em] text-primary">
                        <span className="mr-2 inline-block h-px w-6 translate-y-[-3px] bg-primary/80 align-middle" />
                        Create account
                    </p>
                    <h1 className="mt-5 font-serif text-fluid-5xl leading-[0.95] tracking-tight">
                        Join <span className="italic">WeAre</span> Creators
                    </h1>
                    <p className="mt-4 text-sm text-muted-foreground">
                        Already a member?{" "}
                        <Link
                            to={withNext("/login", next)}
                            data-testid="link-to-login"
                            className="text-primary underline-offset-4 hover:underline"
                        >
                            Log in
                        </Link>
                    </p>

                    <div className="mt-8">
                        <p className="mb-3 text-xs uppercase tracking-[0.15em] text-muted-foreground">I am a</p>
                        <div className="grid grid-cols-2 gap-3">
                            {ROLE_OPTIONS.map(({ value, title, subtitle, Icon }) => {
                                const active = role === value;
                                return (
                                    <button
                                        type="button"
                                        key={value}
                                        data-testid={`role-option-${value}`}
                                        onClick={() => setRole(value)}
                                        aria-pressed={active}
                                        className={
                                            "group relative rounded-md border p-4 text-left transition-colors duration-200 " +
                                            (active
                                                ? "border-primary bg-primary/10"
                                                : "border-border bg-card grain-surface hover:border-tint/30")
                                        }
                                    >
                                        <Icon className={"h-5 w-5 " + (active ? "text-primary" : "text-muted-foreground")} />
                                        <div className="mt-3 text-sm font-medium text-foreground">{title}</div>
                                        <div className="mt-1 text-xs text-muted-foreground">{subtitle}</div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {google ? (
                        <div
                            data-testid={EMAIL_AUTH.googleIdentity}
                            className="mt-8 flex flex-wrap items-center justify-between gap-x-4 rounded-md border border-border bg-card px-4 py-2 text-meta"
                        >
                            <span className="min-w-0 break-words">
                                Signing up with Google as {google.email}
                            </span>
                            <button
                                type="button"
                                data-testid={EMAIL_AUTH.googleClear}
                                onClick={() => setGoogle(null)}
                                className="min-h-[2.75rem] text-primary underline-offset-4 hover:underline"
                            >
                                Use another email
                            </button>
                        </div>
                    ) : (
                        byEmail && (
                            <GoogleButton
                                available={methods.google}
                                role={role}
                                next={next}
                                or="below"
                            />
                        )
                    )}

                    {byEmail ? (
                        <form onSubmit={submitEmail} noValidate className="mt-8 space-y-5">
                            {whoFields}
                            {!google && (
                                <>
                                    <AuthField
                                        id="signup-email"
                                        label="Email"
                                        testId={SIGNUP.emailInput}
                                        type="email"
                                        autoComplete="email"
                                        value={email}
                                        onChange={setEmail}
                                        problem={emailProblem(email)}
                                    />
                                    <PasswordField
                                        id="signup-password"
                                        label="Password"
                                        testId={SIGNUP.passwordInput}
                                        autoComplete="new-password"
                                        value={password}
                                        onChange={setPassword}
                                        problem={passwordProblem(password)}
                                        hint="At least 8 characters."
                                    />
                                </>
                            )}
                            <AuthField
                                id="signup-phone"
                                label="WhatsApp number"
                                testId={SIGNUP.phoneInput}
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                placeholder="+91 98765 43210"
                                value={phone}
                                onChange={setPhone}
                                problem={validatePhone(phone)}
                                hint="So our team can reach you about a campaign."
                            />
                            {agreement}
                            <AuthError>{error}</AuthError>
                            {emailBlockedReason && (
                                <p
                                    data-testid={SIGNUP.blockedReason}
                                    className="text-meta leading-relaxed text-muted-foreground"
                                >
                                    {emailBlockedReason}
                                </p>
                            )}
                            <SubmitButton
                                data-testid={SIGNUP.submitButton}
                                busy={busy}
                                busyLabel="Creating your account…"
                                disabled={Boolean(emailBlockedReason)}
                            >
                                Create account
                            </SubmitButton>
                        </form>
                    ) : (
                        <OtpForm
                            phone={phone}
                            setPhone={setPhone}
                            canSubmitPhoneStep={!blockedReason}
                            blockedReason={blockedReason}
                            onRequest={(p) =>
                                requestOtp({
                                    phone: p,
                                    purpose: "signup",
                                    name: name.trim(),
                                    role,
                                    accept_terms: acceptedTerms,
                                    ...brandContact,
                                })
                            }
                            onVerify={(code) => verifyOtp({
                                phone: phone.trim().replace(/[\s\-()]/g, ""),
                                code,
                                purpose: "signup",
                                name: name.trim(),
                                role,
                                ...brandContact,
                                accept_terms: acceptedTerms,
                            })}
                            onVerified={enter}
                            hint="We'll WhatsApp a 6-digit code to verify this number."
                            extraTop={<>{whoFields}{agreement}</>}
                        />
                    )}
                    <MethodSwitch available={methods.whatsapp && !google} method={method} setMethod={setMethod} />

                    <p className="mt-8 text-xs text-muted-foreground">
                        We record when you accepted, so you always know what you agreed to.
                    </p>
                </div>
            </div>
        </div>
    );
}
