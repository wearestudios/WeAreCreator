import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
import { AuthError, PasswordField, SubmitButton } from "@/components/auth/Fields";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { homePathFor, useAuth } from "@/context/AuthContext";
import { notifySuccess } from "@/lib/feedback";
import { passwordProblem } from "@/lib/passwords";

const FRAME = { testId: IDS.changePage, photo: "auth-login", line: "Account security" };

export default function ChangePassword() {
    const { user, changePassword, readOnly } = useAuth();
    const navigate = useNavigate();
    const [current, setCurrent] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const home = homePathFor(user?.role);
    const problem = passwordProblem(password);

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        const res = await changePassword(current, password);
        setBusy(false);
        if (!res.ok) return setError(res.error);
        notifySuccess("Password changed.");
        return navigate(home, { replace: true });
    };

    return (
        <AuthFrame
            {...FRAME}
            title="Change your password"
            lead={
                user?.has_password
                    ? "You stay signed in here and are signed out everywhere else."
                    : "This account signs in with WhatsApp, so there is no password to change."
            }
        >
            {user?.has_password && (
                <form onSubmit={submit} noValidate className="mt-7 space-y-3.5">
                    <PasswordField
                        id="current-password"
                        label="Current password"
                        testId={IDS.changeCurrent}
                        autoComplete="current-password"
                        value={current}
                        onChange={setCurrent}
                    />
                    <PasswordField
                        id="new-password"
                        label="New password"
                        testId={IDS.changeNew}
                        autoComplete="new-password"
                        value={password}
                        onChange={setPassword}
                        problem={problem}
                        hint="At least 8 characters."
                    />
                    <AuthError>{error}</AuthError>
                    <SubmitButton
                        data-testid={IDS.changeSubmit}
                        busy={busy}
                        busyLabel="Saving…"
                        disabled={readOnly || !current || Boolean(problem)}
                    >
                        Change password
                    </SubmitButton>
                </form>
            )}
            <div className="mt-6">
                <Link to={home} className={AUTH_LINK}>
                    Back
                </Link>
            </div>
        </AuthFrame>
    );
}
