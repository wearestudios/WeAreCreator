import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
import GoogleButton from "@/components/auth/GoogleButton";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { homePathFor, useAuth } from "@/context/AuthContext";
import { notifySuccess } from "@/lib/feedback";
import { safeNext, withNext } from "@/lib/nextPath";

const FRAME = { testId: IDS.googlePage, photo: "auth-signup", line: "Google sign-in" };

/**
 * Where Google sends somebody back.
 *
 * The code works once. The ref is what stops an effect that runs twice from
 * spending it and then reporting its own success as a failure.
 */
export default function GoogleReturn() {
    const { finishGoogle } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const code = params.get("code") || "";
    const state = params.get("state") || "";
    // `error` is what comes back when somebody presses Cancel at Google.
    const [failed, setFailed] = useState(
        code && state ? null : { error: "Google sign-in was cancelled." },
    );
    const asked = useRef(false);

    useEffect(() => {
        if (!code || !state || asked.current) return;
        asked.current = true;
        finishGoogle({ code, state }).then((res) => {
            if (!res.ok) return setFailed(res);
            const next = safeNext(res.next);
            if (!res.user) {
                const role = res.role === "brand" ? "brand" : "creator";
                return navigate(withNext(`/signup?role=${role}`, next), {
                    replace: true,
                    state: { google: res.signup },
                });
            }
            notifySuccess(
                res.password_removed
                    ? "Signed in with Google. Your old password no longer works, because that email address was never confirmed."
                    : `Welcome back, ${res.user.name}`,
            );
            return navigate(next || homePathFor(res.user.role), { replace: true });
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [code, state]);

    if (!failed) {
        return (
            <AuthFrame {...FRAME} title="Signing you in">
                <p role="status" className="mt-4 text-body text-muted-foreground">
                    One moment…
                </p>
            </AuthFrame>
        );
    }
    return (
        <AuthFrame
            {...FRAME}
            title="Google sign-in was not completed"
            lead={failed.error}
        >
            <GoogleButton available />
            <div className="mt-4">
                <Link to="/login" data-testid={IDS.googleLogin} className={AUTH_LINK}>
                    Sign in another way
                </Link>
            </div>
        </AuthFrame>
    );
}
