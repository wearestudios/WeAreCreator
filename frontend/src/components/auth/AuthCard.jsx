// The one-card screens around a password: forgot, reset, confirm, change.
import React from "react";
import { Link } from "react-router-dom";

import Logo from "@/components/brand/Logo";

export default function AuthCard({ testId, eyebrow, title, lead, children }) {
    return (
        <div
            data-testid={testId}
            className="grid min-h-screen place-items-center bg-background p-6 grain-page"
        >
            <main className="w-full max-w-md">
                <Link to="/" className="-my-2 mb-6 inline-flex min-h-[2.75rem] items-center py-2">
                    <Logo variant="horizontal" height={30} />
                </Link>
                <p className="text-eyebrow uppercase tracking-eyebrow text-muted-foreground">
                    {eyebrow}
                </p>
                <h1 className="mt-3 font-serif text-h1 leading-none tracking-tight">{title}</h1>
                {lead && (
                    <p className="mt-4 text-body leading-relaxed text-muted-foreground">{lead}</p>
                )}
                {children}
            </main>
        </div>
    );
}

export const AUTH_LINK =
    "inline-flex min-h-[2.75rem] items-center text-meta text-primary underline-offset-4 hover:underline";
