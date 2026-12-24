import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { notifySuccess } from "@/lib/feedback";
import { homePathFor, useAuth } from "@/context/AuthContext";
import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
import OtpForm from "@/components/OtpForm";
import {
    AuthError,
    AuthField,
    MethodSwitch,
    PasswordField,
    SubmitButton,
} from "@/components/auth/Fields";
import { LOGIN as IDS } from "@/constants/testIds";
import GoogleButton from "@/components/auth/GoogleButton";
import useSignInMethods from "@/lib/useSignInMethods";
import { readNext, withNext } from "@/lib/nextPath";

export default function Login() {
    const { login, requestOtp, verifyOtp } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    // Email first; WhatsApp is offered only where a code can be sent.
    const [method, setMethod] = useState("email");
    const { whatsapp, google } = useSignInMethods();

    // The query first, because a sign-in is usually a fresh page load and
    // router state does not survive one. The state is kept as a fallback for
    // any caller still passing it.
    const next = readNext(location.search) || location.state?.from || null;

    const welcome = (user) => {
        notifySuccess(`Welcome back, ${user.name}`);
        navigate(next || homePathFor(user.role), { replace: true });
    };

    const submit = async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        const res = await login(email.trim(), password);
        setBusy(false);
        if (res.ok) welcome(res.user);
        else setError(res.error);
    };

    return (
        <AuthFrame
            testId="login-page"
            photo="auth-login"
            line="Good to see you again."
            title="Sign in"
            lead={
                <>
                    New here?{" "}
                    <Link
                        to={withNext("/signup", next)}
                        data-testid="link-to-signup"
                        className={`${AUTH_LINK} text-body-lg text-foreground`}
                    >
                        Create an account
                    </Link>
                </>
            }
        >
            <GoogleButton available={google} next={next} or="below" />
            {method === "email" ? (
                <form onSubmit={submit} className="mt-6 space-y-3.5">
                    <AuthField
                        id="login-email"
                        label="Email"
                        testId={IDS.emailInput}
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={setEmail}
                    />
                    <PasswordField
                        id="login-password"
                        label="Password"
                        testId={IDS.passwordInput}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={setPassword}
                    />
                    <AuthError>{error}</AuthError>
                    <SubmitButton
                        data-testid={IDS.submitButton}
                        busy={busy}
                        busyLabel="Signing in…"
                        >
                        Sign in
                    </SubmitButton>
                </form>
            ) : (
                <OtpForm
                    phone={phone}
                    setPhone={setPhone}
                    onRequest={(p) => requestOtp({ phone: p, purpose: "login" })}
                    onVerify={(code) =>
                        verifyOtp({
                            phone: phone.trim().replace(/[\s\-()]/g, ""),
                            code,
                            purpose: "login",
                        })
                    }
                    onVerified={welcome}
                    hint="Use the WhatsApp number linked to your account."
                />
            )}
            <MethodSwitch available={whatsapp} method={method} setMethod={setMethod} />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6">
                <Link
                    to={withNext("/forgot-password", next)}
                    state={{ email }}
                    data-testid={IDS.forgotPasswordLink}
                    className={AUTH_LINK}
                >
                    Forgot your password?
                </Link>
                <Link
                    to="/admin/login"
                    data-testid="link-to-admin-login"
                    className={`${AUTH_LINK} font-normal text-muted-foreground`}
                >
                    WeAre team
                </Link>
            </div>
        </AuthFrame>
    );
}
