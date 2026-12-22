import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";

import AuthCard, { AUTH_LINK } from "@/components/auth/AuthCard";
import { AuthError, AuthField, SubmitButton } from "@/components/auth/Fields";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { readNext, withNext } from "@/lib/nextPath";
import { emailProblem } from "@/lib/passwords";
import { rememberResetNext } from "@/lib/resetNext";

export default function ForgotPassword() {
    const { requestPasswordReset } = useAuth();
    const location = useLocation();
    const next = readNext(location.search);
    const [email, setEmail] = useState(location.state?.email || "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState("");
    const problem = emailProblem(email);

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        const res = await requestPasswordReset(email.trim());
        setBusy(false);
        if (!res.ok) return setError(res.error);
        rememberResetNext(next);
        return setSent(res.message);
    };

    return (
        <AuthCard
            testId={IDS.forgotPage}
            eyebrow="Your account"
            title={sent ? "Check your email" : "Reset your password"}
            lead={
                sent ||
                "Enter the email address you signed up with and we'll send you a link to set a new password."
            }
        >
            {!sent && (
                <form onSubmit={submit} noValidate className="mt-8 space-y-5">
                    <AuthField
                        id="forgot-email"
                        label="Email"
                        testId={IDS.forgotEmail}
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={setEmail}
                        problem={problem}
                    />
                    <AuthError>{error}</AuthError>
                    <SubmitButton
                        data-testid={IDS.forgotSubmit}
                        busy={busy}
                        busyLabel="Sending…"
                        disabled={Boolean(problem)}
                    >
                        Send reset link
                    </SubmitButton>
                </form>
            )}
            <div className="mt-6 flex flex-wrap gap-x-6">
                {sent && (
                    <button
                        type="button"
                        data-testid={IDS.forgotAgain}
                        onClick={() => setSent("")}
                        className={AUTH_LINK}
                    >
                        Try a different address
                    </button>
                )}
                <Link to={withNext("/login", next)} className={AUTH_LINK}>
                    Back to log in
                </Link>
            </div>
        </AuthCard>
    );
}
