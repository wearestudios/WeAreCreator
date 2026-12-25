import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
import { AuthError, PasswordField, SubmitButton } from "@/components/auth/Fields";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { homePathFor, useAuth } from "@/context/AuthContext";
import { notifySuccess } from "@/lib/feedback";
import { passwordProblem } from "@/lib/passwords";
import { takeResetNext } from "@/lib/resetNext";

const FRAME = { testId: IDS.resetPage, photo: "auth-login", line: "Account access" };

export default function ResetPassword() {
    const { resetPassword } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const token = params.get("token") || "";
    // Somebody's first password rather than a new one. It changes the words and
    // nothing else: the server decides what the link is.
    const invited = params.get("invite") === "1";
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
            notifySuccess(
                invited ? "Your account is ready. You are signed in." : "Password changed. You are signed in.",
            );
            navigate((!invited && takeResetNext()) || homePathFor(res.user.role), { replace: true });
            return;
        }
        // The link is what failed, so another password will not help.
        if (res.code === "invalid_token") setSpent(true);
        else setError(res.error);
    };

    if (spent) {
        return (
            <AuthFrame
                {...FRAME}
                title="This link has expired"
                lead={
                    invited
                        ? "Invitation links work once and only for a few days. If you have already chosen a password, sign in with it. If not, ask for a new link with the same email address."
                        : "Reset links work once and only for a short time. Ask for a new one and use the latest email."
                }
            >
                <div className="mt-6">
                    <Link to="/forgot-password" data-testid={IDS.resetAskAgain} className={AUTH_LINK}>
                        Send a new link
                    </Link>
                </div>
            </AuthFrame>
        );
    }

    return (
        <AuthFrame
            {...FRAME}
            title={invited ? "Choose your password" : "Choose a new password"}
            lead={
                invited
                    ? "Your WeAre team account is ready. Choose a password, then sign in with your email address and this password."
                    : "You will be signed out everywhere else."
            }
        >
            <form onSubmit={submit} noValidate className="mt-7 space-y-3.5">
                <PasswordField
                    id="reset-password"
                    label={invited ? "Password" : "New password"}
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
        </AuthFrame>
    );
}
