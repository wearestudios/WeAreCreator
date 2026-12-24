// Checking yourself in, from the QR on the manager's screen.
//
// This page is opened by a camera, at a venue, on whatever signal the building
// has — so it does one thing on arrival and says the outcome in a sentence.
// There is no form: the code is in the URL and the identity is the session.
//
// **Every check is on the server.** The code is the only part a phone could
// tamper with, so the code is the only part it holds: which slot, signed, and
// valid for ninety seconds. Whether *this* creator has a booking on that slot,
// and whether now is anywhere near it, are answered from the database.
//
// The manager's manual button is untouched and is named here, because the
// honest thing to tell somebody whose scan failed is that a person standing
// ten feet away can do it for them.
import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Loader2, X } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Navbar } from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { PRIMARY_BUTTON } from "@/components/creator/CreatorPage";
import { CHECKIN as IDS } from "@/constants/testIds";
import { formatTime } from "@/lib/time";

const DARK_BUTTON =
    "h-[3.25rem] w-full rounded-pill bg-foreground text-body-lg font-semibold text-background hover:bg-foreground/90";

/** The words, held in the middle, so the button lands under a thumb. */
const Middle = ({ children }) => (
    <div className="flex flex-1 flex-col justify-center py-10">{children}</div>
);

export default function SelfCheckIn() {
    const { user } = useAuth();
    const [params] = useSearchParams();
    const code = params.get("code") || "";
    const [state, setState] = useState("idle");
    const [message, setMessage] = useState("");
    const [checkedInAt, setCheckedInAt] = useState(null);
    const firstName = (user?.name || "").trim().split(/\s+/)[0];

    const submit = useCallback(async () => {
        if (!code) {
            setState("failed");
            setMessage("That link is missing its code. Scan the screen again.");
            return;
        }
        setState("sending");
        setMessage("");
        try {
            const { data } = await api.post("/creator/check-in", { code });
            setCheckedInAt(data?.checked_in_at || null);
            setState("done");
        } catch (e) {
            setState("failed");
            setMessage(formatApiError(e));
        }
    }, [code]);

    useEffect(() => {
        // Only once signed in: an anonymous scan has no creator to check in,
        // and firing anyway would spend the code on a 401.
        if (user && user !== false) submit();
    }, [user, submit]);

    const signedIn = Boolean(user);
    const waiting = signedIn && (state === "sending" || state === "idle");

    return (
        <div data-testid={IDS.page} className="flex min-h-[100dvh] flex-col bg-background">
            <Navbar />
            <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                {!signedIn ? (
                    <>
                        <Middle>
                            <h1 className="app-title">Sign in to check yourself in.</h1>
                            <p className="mt-4 text-body-lg leading-relaxed text-muted-foreground">
                                We need to know which booking is yours.
                            </p>
                            {/* Deliberately no "we'll bring you back here": the
                                code lives ninety seconds and signing in takes
                                longer, so carrying it through would land
                                somebody on an expired one. */}
                            <p className="mt-3 text-body-lg leading-relaxed text-muted-foreground">
                                Then scan the screen again. The code refreshes every minute, so
                                there will be a fresh one waiting.
                            </p>
                        </Middle>
                        <Button asChild className={PRIMARY_BUTTON}>
                            <Link to="/login">Sign in</Link>
                        </Button>
                    </>
                ) : waiting ? (
                    <Middle>
                        <p
                            data-testid={IDS.pending}
                            role="status"
                            className="flex items-center gap-3 text-body-lg"
                        >
                            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
                            Checking you in…
                        </p>
                    </Middle>
                ) : state === "done" ? (
                    <div data-testid={IDS.success} className="flex flex-1 flex-col">
                        <Middle>
                            <Check aria-hidden="true" strokeWidth={3.5} className="h-16 w-16" />
                            <h1 className="app-title mt-6">
                                {firstName ? `You're in, ${firstName}.` : "You're in."}
                            </h1>
                            <p className="mt-4 text-body-lg leading-relaxed">
                                {checkedInAt && `${formatTime(checkedInAt)}. `}Have a good shoot.
                            </p>
                        </Middle>
                        <Button asChild className={DARK_BUTTON}>
                            <Link to="/dashboard/work">See your work</Link>
                        </Button>
                    </div>
                ) : (
                    <div data-testid={IDS.failure} className="flex flex-1 flex-col">
                        <Middle>
                            <X aria-hidden="true" strokeWidth={3.5} className="h-16 w-16" />
                            <h1 className="app-title mt-6">That didn't work.</h1>
                            <p className="mt-4 text-body-lg leading-relaxed">{message}</p>
                            {/* Naming the fallback rather than leaving somebody
                                tapping: the person with the clipboard is standing
                                right there and can do this in one tap. */}
                            <p className="mt-3 text-body-lg leading-relaxed text-muted-foreground">
                                The campaign manager can check you in from their screen. It takes
                                them a second.
                            </p>
                        </Middle>
                        <Button
                            type="button"
                            data-testid={IDS.retry}
                            onClick={submit}
                            className={PRIMARY_BUTTON}
                        >
                            Try again
                        </Button>
                    </div>
                )}
            </main>
        </div>
    );
}
