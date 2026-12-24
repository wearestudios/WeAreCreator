// The WhatsApp sign-in form, shared by Login and Signup.
//
// This is the front door: it is the first thing every creator and every brand
// meets, and the only screen where a confusing failure costs you the user
// entirely. So every branch it can land in has a specific thing to say and a
// specific thing to offer, and the two are chosen from the server's error
// **code** rather than from its prose — a copy edit to a message must never
// change what a button does.
//
// The three rules underneath it:
//
//   1. Validation is inline and live. Telling somebody their number is wrong
//      only after they press Send is telling them late.
//   2. The cooldown is seeded from the server's `retry_after`, never guessed.
//      Before this the form set a flat 30s locally, so a rejection that said
//      "wait 23s" left the resend button enabled and it failed again.
//   3. Advice matches the failure. "Didn't get it? Resend" is right for a
//      missing code and wrong for a mistyped one — they got it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

import { AuthField, SubmitButton } from "@/components/auth/Fields";
import { AUTH as IDS } from "@/constants/testIds";

/**
 * E.164, with an Indian number treated as the common case.
 *
 * Returns a message or null. Deliberately not a boolean: the caller shows what
 * comes back, so there is one place that decides both whether a number is
 * usable and how to say that it isn't.
 */
export function validatePhone(raw) {
    const v = normalizePhone(raw);
    if (!v) return "Enter your WhatsApp number.";
    if (!v.startsWith("+")) {
        // The single most common mistake, and the one worth naming precisely:
        // people type the number they dial, not the one the world routes.
        return "Start with the country code, like +91 for India.";
    }
    if (!/^\+[1-9]\d{7,14}$/.test(v)) return "That doesn't look like a complete number.";
    // +91 then exactly ten digits, first of which is 6–9. Checked as advice
    // rather than as a refusal, because the field is open to every country.
    if (v.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(v)) {
        return "An Indian mobile number is +91 followed by 10 digits starting 6–9.";
    }
    return null;
}

/**
 * The number as the server stores it.
 *
 * Ten digits starting 6–9 is how everybody in India writes their own mobile,
 * so it is read as one rather than refused for want of a prefix.
 */
export function normalizePhone(raw) {
    const v = (raw || "").trim().replace(/[\s\-()]/g, "");
    return /^[6-9]\d{9}$/.test(v) ? `+91${v}` : v;
}

/**
 * What to say and what to offer, per failure.
 *
 * One table rather than a chain of ifs across the component, so "what happens
 * when the code expires" is answerable by reading six lines.
 *
 *   backToPhone — send them to the number step; the code step is a dead end now
 *   offerResend — put a resend in the error itself, not just at the bottom
 *   coolsDown   — the failure carries a wait; seed the countdown from it
 */
const FAILURES = {
    cooldown:       { coolsDown: true },
    hourly_limit:   { backToPhone: true },
    send_failed:    { offerResend: true },
    expired:        { offerResend: true, clearCode: true },
    no_active_code: { offerResend: true, clearCode: true },
    locked_out:     { backToPhone: true, clearCode: true, offerResend: true },
    wrong_code:     { clearCode: true },
    no_account:     { backToPhone: true },
    already_registered: { backToPhone: true },
    admin_uses_password: { backToPhone: true },
    use_password: { backToPhone: true },
};

export default function OtpForm({
    phone,
    setPhone,
    onRequest,
    onVerify,
    onVerified,
    canSubmitPhoneStep = true,
    blockedReason = null,
    hint = "We'll WhatsApp a 6-digit code to this number.",
    extraTop = null,
}) {
    const [step, setStep] = useState("phone");
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(null); // "sending" | "verifying" | null
    const [failure, setFailure] = useState(null); // { message, code, offerResend }
    const [notice, setNotice] = useState("");
    const [cooldown, setCooldown] = useState(0);
    // Validation shows once the field has been left, not on the first
    // keystroke — flagging "+9" as invalid while somebody is still typing it
    // is technically true and useless.
    const codeRef = useRef(null);

    const normalized = useMemo(() => normalizePhone(phone), [phone]);
    const phoneProblem = validatePhone(phone);

    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
        return () => clearTimeout(t);
    }, [cooldown]);

    useEffect(() => {
        if (step === "code") codeRef.current?.focus();
    }, [step]);

    const applyFailure = useCallback((res) => {
        const rule = FAILURES[res.code] || {};
        setNotice("");
        setFailure({
            message: res.offline
                ? "That didn't reach us. Check your connection and try again."
                : res.error || "Something went wrong. Try again.",
            code: res.code,
            // A network failure is always worth retrying; a refusal is only
            // worth retrying when the rule says so.
            offerResend: res.offline || Boolean(rule.offerResend),
        });
        if (rule.coolsDown && res.retryAfter) setCooldown(res.retryAfter);
        if (rule.clearCode) setCode("");
        if (rule.backToPhone) {
            setStep("phone");
        }
    }, []);

    const send = useCallback(
        async ({ isResend = false } = {}) => {
            setFailure(null);
            setNotice("");
            if (phoneProblem) return;
            setBusy("sending");
            const res = await onRequest(normalized);
            setBusy(null);
            if (!res.ok) return applyFailure(res);
            setStep("code");
            // The server's number, not ours.
            setCooldown(res.resend_available_in || 30);
            setNotice(
                // Most specific first. `test_mode` implies simulation, so the
                // plain simulation notice would otherwise win and send somebody
                // to the log to read a code they were told at setup.
                res.test_mode
                    ? "Test mode — this environment issues one fixed code. Never enabled in production."
                    : res.mode === "simulation"
                      ? "Simulation mode — the code is in the server log, not on WhatsApp."
                      : isResend
                        ? "New code sent."
                        : "Code sent.",
            );
        },
        [applyFailure, normalized, onRequest, phoneProblem],
    );

    const verify = useCallback(
        async (e) => {
            e?.preventDefault();
            setFailure(null);
            if (!/^\d{6}$/.test(code)) {
                setFailure({ message: "Enter all 6 digits.", code: "short_code" });
                return;
            }
            setBusy("verifying");
            const res = await onVerify(code);
            setBusy(null);
            if (!res.ok) return applyFailure(res);
            onVerified?.(res.user);
        },
        [applyFailure, code, onVerify, onVerified],
    );

    const sending = busy === "sending";
    const verifying = busy === "verifying";

    const Failure = () =>
        failure && (
            <div
                data-testid={IDS.error}
                role="alert"
                className="flex items-start gap-2.5 rounded-lg bg-destructive/10 p-4"
            >
                <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-destructive" />
                <div className="min-w-0 text-body leading-relaxed text-destructive">
                    {failure.message}
                    {/* The way out, in the same breath as the problem. Only
                        where it is actually the right next move. */}
                    {failure.offerResend && (
                        <button
                            type="button"
                            onClick={() => send({ isResend: true })}
                            disabled={cooldown > 0 || sending}
                            data-testid={IDS.errorResend}
                            className="ml-2 whitespace-nowrap underline underline-offset-4 transition-colors duration-200 hover:text-destructive/80 disabled:no-underline disabled:opacity-60"
                        >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : "Send a new code"}
                        </button>
                    )}
                </div>
            </div>
        );

    return (
        <div>
            {step === "phone" && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        send();
                    }}
                    noValidate
                    className="mt-6 space-y-3.5"
                    data-testid={IDS.phoneStep}
                >
                    {extraTop}
                    <AuthField
                        id="phone"
                        label="WhatsApp number"
                        testId={IDS.phoneInput}
                        problemTestId={IDS.phoneError}
                        hintTestId={IDS.phoneHint}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="+91 98765 43210"
                        value={phone}
                        onChange={setPhone}
                        problem={phoneProblem}
                        hint={hint}
                        required
                    />

                    <Failure />

                    {/* Why the button is off, when it is off for a reason the
                        person can fix. A disabled control with no explanation
                        is the most common dead end in a signup form. */}
                    {blockedReason && !canSubmitPhoneStep && (
                        <p
                            data-testid={IDS.blockedReason}
                            className="text-meta leading-relaxed text-muted-foreground"
                        >
                            {blockedReason}
                        </p>
                    )}

                    <SubmitButton
                        data-testid={IDS.sendBtn}
                        busy={sending}
                        busyLabel="Sending code…"
                        disabled={!canSubmitPhoneStep || Boolean(phoneProblem)}
                    >
                        Send WhatsApp code
                    </SubmitButton>
                </form>
            )}

            {step === "code" && (
                <form onSubmit={verify} noValidate className="mt-6 space-y-3.5" data-testid={IDS.codeStep}>
                    {/* Which number it went to, so a typo is caught here
                        rather than being blamed on WhatsApp. */}
                    <div className="rounded-lg bg-muted px-5 py-3 text-body">
                        <span className="text-muted-foreground">Code sent to </span>
                        <span data-testid={IDS.sentTo} className="text-foreground">
                            {normalized}
                        </span>
                        <button
                            type="button"
                            data-testid={IDS.changePhone}
                            onClick={() => {
                                setStep("phone");
                                setCode("");
                                setFailure(null);
                                setNotice("");
                            }}
                            className="ml-2 min-h-[2.75rem] font-medium underline underline-offset-4"
                        >
                            Change
                        </button>
                    </div>

                    <AuthField
                        id="code"
                        ref={codeRef}
                        label="6-digit code"
                        testId={IDS.codeInput}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="••••••"
                        className="tracking-[0.35em]"
                        value={code}
                        onChange={(value) => {
                            setCode(value.replace(/\D/g, "").slice(0, 6));
                            // Clearing on edit: leaving "that code isn't
                            // right" above the digits they are currently
                            // fixing reads as a verdict on the new ones.
                            if (failure) setFailure(null);
                        }}
                    />

                    {notice && !failure && (
                        <p data-testid={IDS.notice} className="text-meta text-muted-foreground">
                            {notice}
                        </p>
                    )}

                    <Failure />

                    <SubmitButton
                        data-testid={IDS.verifyBtn}
                        busy={verifying}
                        busyLabel="Checking…"
                        disabled={code.length !== 6}
                    >
                        Verify and continue
                    </SubmitButton>

                    <button
                        type="button"
                        data-testid={IDS.resendBtn}
                        onClick={() => send({ isResend: true })}
                        disabled={cooldown > 0 || sending || verifying}
                        className="inline-flex min-h-[2.75rem] w-full items-center justify-center gap-2 text-body font-medium text-foreground underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline"
                    >
                        {sending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                            <RefreshCw className="h-4 w-4" />
                        )}
                        {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                    </button>
                </form>
            )}
        </div>
    );
}
