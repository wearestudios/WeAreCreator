// The frame every sign-in screen shares: a photograph with one line on it,
// and the form beside it. On a phone the photograph goes and the form stays.
import React from "react";
import { Link } from "react-router-dom";

import Logo from "@/components/brand/Logo";
import { FOCUS } from "@/components/app/AppPage";
import { PhotoCard } from "@/components/marketing/PublicParts";
import useWide from "@/lib/useWide";

export default function AuthFrame({ testId, photo = "auth-login", line, title, lead, children }) {
    const wide = useWide();
    return (
        <div
            data-testid={testId}
            className="grid min-h-screen grid-cols-1 bg-background text-foreground md:grid-cols-2"
        >
            {/* Eager only where it is on screen: a picture inside
                `display: none` is still downloaded if it is eager. It sticks,
                because the sign-up form is taller than the screen. */}
            <PhotoCard
                photo={photo}
                sizes="50vw"
                shade={false}
                eager={wide}
                className="hidden rounded-none p-10 md:sticky md:top-0 md:flex md:h-screen"
            >
                <span aria-hidden="true" className="shoot-shade absolute inset-0 -z-10" />
                <Link to="/" data-testid="auth-logo" className={`absolute left-10 top-10 rounded-sm ${FOCUS}`}>
                    <Logo variant="horizontal" height={38} tone="white" />
                </Link>
                <p className="site-h2 max-w-[12ch] text-brand-white">{line}</p>
            </PhotoCard>

            <main className="mx-auto flex w-full max-w-[27rem] flex-col justify-center px-4 py-8 md:px-6 md:py-10">
                <Link
                    to="/"
                    className={`mb-10 inline-flex min-h-[2.75rem] items-center self-start rounded-sm md:hidden ${FOCUS}`}
                >
                    <Logo variant="horizontal" height={36} />
                </Link>
                <h1 className="site-h2">{title}</h1>
                {lead && <p className="mt-3 text-body-lg leading-snug text-muted-foreground">{lead}</p>}
                {children}
            </main>
        </div>
    );
}

/** A quiet way on, under the button. */
export const AUTH_LINK = `inline-flex min-h-[2.75rem] items-center rounded-sm text-body font-medium underline underline-offset-4 ${FOCUS}`;
