// "Continue with Google", on log in, sign up and the page Google returns to.
import React, { useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthError, WHITE_BUTTON } from "@/components/auth/Fields";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { useAuth } from "@/context/AuthContext";

/** Absent where Google is not set up. `or` sits on the side the email form is. */
export default function GoogleButton({ available, role, next, or = null }) {
    const { startGoogle } = useAuth();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    if (!available) return null;

    const go = async () => {
        setError("");
        setBusy(true);
        const res = await startGoogle({ role, next });
        // On success the browser is leaving, so the button stays busy.
        if (res.ok) window.location.assign(res.url);
        else {
            setBusy(false);
            setError(res.error);
        }
    };

    const divider = (
        <div className="flex items-center gap-4 text-body text-muted-foreground">
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
            or
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
        </div>
    );
    return (
        <div className="mt-6 space-y-4">
            {or === "above" && divider}
            <button
                type="button"
                data-testid={IDS.google}
                onClick={go}
                disabled={busy}
                className={WHITE_BUTTON}
            >
                {busy ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                    <img src="/img/google-g.svg" alt="" width="20" height="20" className="h-5 w-5" />
                )}
                Continue with Google
            </button>
            <AuthError>{error}</AuthError>
            {or === "below" && divider}
        </div>
    );
}
