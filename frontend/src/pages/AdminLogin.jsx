import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { notifySuccess } from "@/lib/feedback";
import { useAuth } from "@/context/AuthContext";
import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
import { AuthError, AuthField, PasswordField, SubmitButton } from "@/components/auth/Fields";
import { LOGIN } from "@/constants/testIds";

export default function AdminLogin() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const from = location.state?.from || "/admin";

    const onSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSubmitting(true);
        const res = await login(email, password);
        setSubmitting(false);
        if (res.ok) {
            notifySuccess(`Welcome, ${res.user.name}`);
            navigate(from, { replace: true });
        } else {
            setError(res.error);
        }
    };

    return (
        <AuthFrame
            testId="admin-login-page"
            photo="auth-login"
            line="Good to see you again."
            title="Sign in"
            lead="For the WeAre team."
        >
            <form onSubmit={onSubmit} className="mt-6 space-y-3.5">
                <AuthField
                    id="admin-login-email"
                    label="Email"
                    testId="admin-login-email-input"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={setEmail}
                />
                <PasswordField
                    id="admin-login-password"
                    label="Password"
                    testId="admin-login-password-input"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={setPassword}
                />
                {error && (
                    <div data-testid="admin-login-error">
                        <AuthError>{error}</AuthError>
                    </div>
                )}
                <SubmitButton
                    data-testid="admin-login-submit-btn"
                    busy={submitting}
                    busyLabel="Signing in…"
                >
                    Sign in
                </SubmitButton>
            </form>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6">
                <Link
                    to="/forgot-password"
                    state={{ email }}
                    data-testid={LOGIN.forgotPasswordLink}
                    className={AUTH_LINK}
                >
                    Forgot your password?
                </Link>
                <Link to="/login" data-testid="link-to-login" className={AUTH_LINK}>
                    Creators and brands
                </Link>
            </div>
        </AuthFrame>
    );
}
