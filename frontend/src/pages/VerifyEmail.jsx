import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import AuthFrame, { AUTH_LINK } from "@/components/auth/AuthFrame";
import { SubmitButton } from "@/components/auth/Fields";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { homePathFor, useAuth } from "@/context/AuthContext";

const FRAME = { testId: IDS.verifyPage, photo: "auth-signup", line: "Good to meet you." };

/**
 * Where the link in the confirmation email lands.
 *
 * The link works once. The ref is what stops an effect that runs twice from
 * spending it and then reporting its own success as a failure.
 */
export default function VerifyEmail() {
    const { user, verifyEmail, refresh } = useAuth();
    const [params] = useSearchParams();
    const token = params.get("token") || "";
    const [state, setState] = useState(token ? "checking" : "spent");
    const [attempt, setAttempt] = useState(0);
    const asked = useRef(-1);

    useEffect(() => {
        if (!token || asked.current === attempt) return;
        asked.current = attempt;
        setState("checking");
        verifyEmail(token).then((res) => {
            if (res.ok) {
                setState("done");
                refresh();
            } else setState(res.offline || res.status >= 500 ? "unreached" : "spent");
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, attempt]);

    const signedIn = Boolean(user);
    const confirmed = signedIn && user.email && user.email_verified;
    const onward = (
        <div className="mt-6">
            <Link
                to={signedIn ? homePathFor(user.role) : "/login"}
                data-testid={IDS.verifyContinue}
                className={AUTH_LINK}
            >
                {signedIn ? "Continue" : "Sign in"}
            </Link>
        </div>
    );

    if (state === "checking") {
        return (
            <AuthFrame {...FRAME} title="Confirming your email">
                <p role="status" className="mt-4 text-body text-muted-foreground">
                    One moment…
                </p>
            </AuthFrame>
        );
    }
    if (state === "unreached") {
        return (
            <AuthFrame
                {...FRAME}
                title="That didn't reach us"
                lead="Check your connection and try again. Your link still works."
            >
                <form
                    className="mt-8"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setAttempt((n) => n + 1);
                    }}
                >
                    <SubmitButton data-testid={IDS.verifyRetry}>Try again</SubmitButton>
                </form>
            </AuthFrame>
        );
    }
    if (state === "done" || confirmed) {
        return (
            <AuthFrame
                {...FRAME}
                title="Email confirmed"
                lead="If you ever forget your password, this is the address we'll use to let you back in."
            >
                {onward}
            </AuthFrame>
        );
    }
    return (
        <AuthFrame
            {...FRAME}
            title="This link has run out"
            lead="Confirmation links work once, so if you've already opened it your email may be confirmed. Sign in and we'll offer you a new link if you still need one."
        >
            {onward}
        </AuthFrame>
    );
}
