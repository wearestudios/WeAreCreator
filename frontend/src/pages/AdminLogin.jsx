import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { notifySuccess } from "@/lib/feedback";
import { useAuth } from "@/context/AuthContext";
import { FIELD, FieldCard } from "@/components/admin/console/FieldCard";
import { FOCUS } from "@/components/admin/console/tokens";
import { PLACEHOLDER_PHOTOS } from "@/content/photoSlots";
import { LOGIN } from "@/constants/testIds";
import Logo from "@/components/brand/Logo";

const PHOTO = PLACEHOLDER_PHOTOS["auth-login"];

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
        <div
            data-testid="admin-login-page"
            className="grid min-h-screen grid-cols-1 bg-background md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-6 md:p-5"
        >
            <aside className="relative hidden overflow-hidden rounded-[1.875rem] bg-foreground md:block">
                {/* Lazy: below `md` this is never drawn, and an eager picture in
                    a hidden box is still downloaded. */}
                <img
                    src={PHOTO.src}
                    srcSet={PHOTO.srcSet}
                    sizes="50vw"
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover"
                />
                <span aria-hidden className="shoot-shade absolute inset-0" />
                <Link to="/" className={`absolute left-8 top-8 rounded-sm ${FOCUS}`}>
                    <Logo variant="horizontal" height={38} tone="white" />
                </Link>
                <p className="app-name absolute inset-x-8 bottom-8 text-[2.75rem] leading-[1.05] text-brand-white lg:text-[3.5rem]">
                    Good to see you again.
                </p>
            </aside>

            <main className="mx-auto flex w-full max-w-[29rem] flex-col justify-center px-4 py-10 md:px-0">
                <Link to="/" className={`mb-10 self-start rounded-sm md:hidden ${FOCUS}`}>
                    <Logo variant="horizontal" height={36} />
                </Link>
                <h1 className="app-title">Sign in</h1>
                <p className="mt-2 text-body-lg text-muted-foreground">For the WeAre team.</p>

                <form onSubmit={onSubmit} className="mt-6 space-y-3.5">
                    <FieldCard label="Email">
                        <input
                            data-testid="admin-login-email-input"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className={FIELD}
                        />
                    </FieldCard>
                    <FieldCard label="Password">
                        <input
                            data-testid="admin-login-password-input"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={FIELD}
                        />
                    </FieldCard>

                    {error && (
                        <p
                            role="alert"
                            data-testid="admin-login-error"
                            className="px-1 text-body text-state-danger"
                        >
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        data-testid="admin-login-submit-btn"
                        disabled={submitting}
                        className={`h-14 w-full rounded-pill bg-primary text-body-lg font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 disabled:opacity-60 ${FOCUS}`}
                    >
                        {submitting ? "Signing in…" : "Sign in"}
                    </button>
                </form>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6">
                    <Link
                        to="/forgot-password"
                        state={{ email }}
                        data-testid={LOGIN.forgotPasswordLink}
                        className={`inline-flex min-h-[2.75rem] items-center rounded-sm text-body text-muted-foreground hover:text-foreground ${FOCUS}`}
                    >
                        Forgot password?
                    </Link>
                    <Link
                        to="/login"
                        data-testid="link-to-login"
                        className={`inline-flex min-h-[2.75rem] items-center rounded-sm text-body font-medium underline underline-offset-4 ${FOCUS}`}
                    >
                        Creators and brands
                    </Link>
                </div>
            </main>
        </div>
    );
}
