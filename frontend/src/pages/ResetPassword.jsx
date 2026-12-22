import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import AuthCard, { AUTH_LINK } from "@/components/auth/AuthCard";
import { AuthError, PasswordField, SubmitButton } from "@/components/auth/Fields";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { homePathFor, useAuth } from "@/context/AuthContext";
import { notifySuccess } from "@/lib/feedback";
import { passwordProblem } from "@/lib/passwords";
import { takeResetNext } from "@/lib/resetNext";

export default function ResetPassword() {
    const { resetPassword } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const token = params.get("token") || "";
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    // A link with no token in it is as spent as one that has been used.
    const [spent, setSpent] = useState(!token);
    const problem = passwordProblem(password);

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        const res = await resetPassword(token, password);
        setBusy(false);
        if (res.ok) {
            notifySuccess("Password changed. You're signed in.");
            navigate(takeResetNext() || homePathFor(res.user.role), { replace: true });
            return;
        }
        // The link is what failed, so another password will not help.
        if (res.code === "invalid_token") setSpent(true);
        else setError(res.error);
    };

    if (spent) {
        return (
            <AuthCard
                testId={IDS.resetPage}
                eyebrow="Your account"
                title="This link has run out"
                lead="Reset links work once and only for a short while. Ask for a new one and use the latest email."
            >
                <div className="mt-6">
                    <Link to="/forgot-password" data-testid={IDS.resetAskAgain} className={AUTH_LINK}>
                        Send me a new link
                    </Link>
                </div>
            </AuthCard>
        );
    }

    return (
        <AuthCard
            testId={IDS.resetPage}
            eyebrow="Your account"
            title="Choose a new password"
            lead="This signs you in here and signs you out everywhere else."
        >
            <form onSubmit={submit} noValidate className="mt-8 space-y-5">
                <PasswordField
                    id="reset-password"
                    label="New password"
                    testId={IDS.resetPassword}
                    autoComplete="new-password"
                    value={password}
                    onChange={setPassword}
                    problem={problem}
                    hint="At least 8 characters."
                />
                <AuthError>{error}</AuthError>
                <SubmitButton
                    data-testid={IDS.resetSubmit}
                    busy={busy}
                    busyLabel="Saving…"
                    disabled={Boolean(problem)}
                >
                    Save and sign in
                </SubmitButton>
            </form>
        </AuthCard>
    );
}
