import React, { useMemo, useState } from "react";
import { CIRCUMVENTION, EMAIL_AUTH, SIGNUP } from "@/constants/testIds";
import { CIRCUMVENTION_TERMS } from "@/lib/platformTerms";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { notifySuccess } from "@/lib/feedback";
import { useAuth, isBrandSide } from "@/context/AuthContext";
import { Checkbox } from "@/components/ui/checkbox";
import { FOCUS } from "@/components/app/AppPage";
import { BOX } from "@/components/app/FieldCard";
import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { CONTACT_ROLES, OTHER_ROLE } from "@/lib/contactRoles";
import { NEXT_PARAM, safeNext, withNext } from "@/lib/nextPath";

const ROLE_OPTIONS = [
    { value: "creator", title: "I create", line: "Find paid briefs" },
    { value: "brand", title: "I'm a brand", line: "Post a brief" },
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
            <AuthField
                id="name"
                label={isBrand ? "Brand name" : "Your name"}
                testId={SIGNUP.nameInput}
                problemTestId={SIGNUP.nameError}
                autoComplete={isBrand ? "organization" : "name"}
                placeholder={isBrand ? "The name people know you by" : "Priya Rao"}
                value={name}
                onChange={setName}
                problem={nameProblem}
                required
            />

            {isBrand && (
                <div data-testid="signup-brand-contact" className="space-y-3.5">
                    <AuthField
                        id="manager-name"
                        label="Your full name"
                        testId={SIGNUP.managerNameInput}
                        problemTestId={SIGNUP.managerNameError}
                        autoComplete="name"
                        placeholder="Priya Rao"
                        value={managerName}
                        onChange={setManagerName}
                        problem={managerNameProblem}
                        hint="One person runs the account. Creators and our team see this name."
                        required
                    />
                    <div className={BOX}>
                        <label
                            htmlFor="manager-designation"
                            className="block px-5 pt-3 text-meta text-muted-foreground"
                        >
                            Your role there
                        </label>
                        <Select value={roleOption} onValueChange={setRoleOption}>
                            <SelectTrigger
                                id="manager-designation"
                                data-testid="signup-manager-designation-input"
                                className="h-auto rounded-xl border-0 bg-transparent px-5 pb-3 pt-0.5 text-body-lg font-medium focus:ring-0 focus:ring-offset-0 sm:text-[1.125rem]"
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
                    </div>
                    {/* "Other" stored as the word "Other" tells a reviewer
                        nothing, so it opens a box instead of ending the
                        question. */}
                    {roleOption === OTHER_ROLE && (
                        <AuthField
                            id="manager-role-other"
                            label="What is your role?"
                            testId="signup-manager-role-other"
                            placeholder="Head of Partnerships"
                            value={roleOther}
                            onChange={setRoleOther}
                        />
                    )}
                    {!byEmail && (
                        <AuthField
                            id="manager-email"
                            label="Work email"
                            testId={SIGNUP.managerEmailInput}
                            problemTestId={SIGNUP.managerEmailError}
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            value={managerEmail}
                            onChange={setManagerEmail}
                            problem={managerEmailProblem}
                        />
                    )}
                </div>
            )}
        </>
    );
    const agreement = (
        <>
            {/* **The one rule that ends an account, above the box that agrees
                to it.** Behind a link to /terms it would be a rule somebody
                only meets when it is applied to them. Creators only: nothing
                here is enforced against a brand. Mirrored from
                `CIRCUMVENTION_TERMS`, with a drift test, because this screen
                renders before any account exists to fetch for. */}
            {!isBrand && (
                <p
                    data-testid={CIRCUMVENTION.terms}
                    className="rounded-lg bg-muted p-5 text-meta leading-relaxed text-muted-foreground"
                >
                    <span className="mb-1 block text-body font-semibold text-foreground">
                        One rule worth reading
                    </span>
                    {CIRCUMVENTION_TERMS}
                </p>
            )}
            <label
                htmlFor="accept-terms"
                className="flex min-h-[2.75rem] cursor-pointer items-start gap-3 px-1 py-2 text-body leading-relaxed"
            >
                <Checkbox
                    id="accept-terms"
                    data-testid="signup-terms-checkbox"
                    checked={acceptedTerms}
                    onCheckedChange={(v) => setAcceptedTerms(v === true)}
                    className="mt-0.5 h-5 w-5 flex-none rounded border-input data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background"
                />
                <span>
                    I agree to the{" "}
                    <Link to="/terms" data-testid="signup-terms-link" className="font-medium underline underline-offset-4">
                        terms
                    </Link>{" "}
                    and{" "}
                    <Link to="/privacy" data-testid="signup-privacy-link" className="font-medium underline underline-offset-4">
                        privacy policy
                    </Link>
                    , including how WeAre stores my contact details.
                </span>
            </label>
        </>
    );

    return (
        <AuthFrame
            testId="signup-page"
            photo="auth-signup"
            line="Work that's agreed before it starts."
            title="Join WeAre"
            lead={
                <>
                    Already a member?{" "}
                    <Link
                        to={withNext("/login", next)}
                        data-testid="link-to-login"
                        className={`${AUTH_LINK} text-body-lg text-foreground`}
                    >
                        Sign in
                    </Link>
                </>
            }
        >
            <div className="mt-6 grid grid-cols-2 gap-3" role="group" aria-label="I am joining as">
                {ROLE_OPTIONS.map(({ value, title, line }) => {
                    const active = role === value;
                    return (
                        <button
                            type="button"
                            key={value}
                            data-testid={`role-option-${value}`}
                            onClick={() => setRole(value)}
                            aria-pressed={active}
                            className={
                                `rounded-xl border p-4 text-left transition-colors duration-150 sm:p-5 ${FOCUS} ` +
                                (active
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-border bg-card hover:bg-muted")
                            }
                        >
                            <span className="app-name block">{title}</span>
                            <span
                                className={
                                    "mt-1 block text-body " +
                                    (active ? "text-background/75" : "text-muted-foreground")
                                }
                            >
                                {line}
                            </span>
                        </button>
                    );
                })}
            </div>

                    {google ? (
                        <div
                            data-testid={EMAIL_AUTH.googleIdentity}
                            className="mt-6 flex flex-wrap items-center justify-between gap-x-4 rounded-lg bg-muted px-5 py-2 text-body"
                        >
                            <span className="min-w-0 break-words">
                                Signing up with Google as {google.email}
                            </span>
                            <button
                                type="button"
                                data-testid={EMAIL_AUTH.googleClear}
                                onClick={() => setGoogle(null)}
                                className="min-h-[2.75rem] font-medium underline underline-offset-4"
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
                        <form onSubmit={submitEmail} noValidate className="mt-6 space-y-3.5">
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
                                    className="px-1 text-meta leading-relaxed text-muted-foreground"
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

                    <p className="mt-6 px-1 text-meta text-muted-foreground">
                        It's free to join. Every profile is read by a person before a pitch reaches a
                        brand.
                    </p>
        </AuthFrame>
    );
}
