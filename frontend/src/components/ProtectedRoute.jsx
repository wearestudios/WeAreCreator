import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth, homePathFor } from "@/context/AuthContext";
import { hereAsNext, withNext } from "@/lib/nextPath";

export const ProtectedRoute = ({ children, roles }) => {
    const { user } = useAuth();
    const location = useLocation();

    if (user === null) {
        return (
            <div
                data-testid="auth-loading"
                className="flex min-h-screen items-center justify-center bg-background text-muted-foreground grain-page"
            >
                <div className="animate-pulse text-meta tracking-[0.2em] uppercase">
                    Loading…
                </div>
            </div>
        );
    }

    // **Where they were going travels with them.** This used to be a bare
    // `/login`, so `Login`'s own `location.state?.from` was dead code and
    // every signed-out visitor was dropped on their dashboard having lost the
    // page they asked for — which, for a creator opening a brief we sent them,
    // is the entire point of the link. It goes in the query rather than in
    // router state because a sign-in is often a fresh page load.
    if (user === false) {
        return <Navigate to={withNext("/login", hereAsNext(location))} replace />;
    }

    if (roles && !roles.includes(user.role)) {
        // Straight to the role's own home, not via /dashboard — an admin bounced
        // there would only be redirected again.
        return <Navigate to={homePathFor(user.role)} replace />;
    }
    return children;
};
