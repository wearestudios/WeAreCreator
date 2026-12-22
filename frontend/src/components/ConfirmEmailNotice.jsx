// "Confirm your email", for an account that has an address nobody has proved.
//
// It blocks nothing, and says why it is worth doing. It does not say an email
// has been sent, because it cannot know: one may have failed. Pressing the
// button is what produces an answer about delivery.
import React, { useEffect, useState } from "react";
import { MailCheck } from "lucide-react";

import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

export default function ConfirmEmailNotice({ className = "" }) {
    const { user, resendVerification, readOnly } = useAuth();
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [answer, setAnswer] = useState("");
    const needed = Boolean(user && user.email && user.email_verified === false && !confirmed);

    // The link opens in another tab, so coming back to this one is when it is
    // worth asking again. Kept to this component: refreshing the whole session
    // would reload the form this usually sits above.
    useEffect(() => {
        if (!needed) return undefined;
        const check = () =>
            api
                .get("/auth/me")
                .then(({ data }) => data?.email_verified && setConfirmed(true))
                .catch(() => {});
        window.addEventListener("focus", check);
        return () => window.removeEventListener("focus", check);
    }, [needed]);

    if (!needed) return null;

    const send = async () => {
        setAnswer("");
        setBusy(true);
        const res = await resendVerification();
        setBusy(false);
        if (!res.ok) return setAnswer(res.error);
        if (res.already_verified) return setConfirmed(true);
        return setAnswer(
            res.delivery === "sent" || res.delivery === "simulated"
                ? "Sent. Check your inbox, and your spam folder too."
                : "We couldn't send that email just now. Please try again later.",
        );
    };

    return (
        <div
            data-testid={IDS.confirmNotice}
            className={`flex flex-col gap-3 rounded-md border border-state-pending/30 bg-state-pending-wash p-4 text-meta text-state-pending sm:flex-row sm:items-center ${className}`}
        >
            <MailCheck className="h-4 w-4 flex-none" aria-hidden="true" />
            <div className="min-w-0 flex-1 leading-relaxed">
                <p className="break-words">
                    Confirm your email address, {user.email}, with the link in our email. It's how
                    you get back in if you forget your password.
                </p>
                {answer && (
                    <p role="status" data-testid={IDS.confirmAnswer} className="mt-1 text-foreground">
                        {answer}
                    </p>
                )}
            </div>
            <button
                type="button"
                data-testid={IDS.confirmResend}
                onClick={send}
                disabled={busy || readOnly}
                className="min-h-[2.75rem] flex-none self-start text-left underline underline-offset-4 disabled:opacity-60 sm:self-auto"
            >
                {busy ? "Sending…" : "Send the link again"}
            </button>
        </div>
    );
}
