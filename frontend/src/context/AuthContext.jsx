import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, apiErrorCode, formatApiError } from "@/lib/api";
import { setLogContext } from "@/lib/errorLog";

/**
 * Tell the error log who is on screen — the *role*, never the person.
 *
 * Published to a module rather than passed down through context because the
 * two window-level handlers in `lib/globalErrors.js` run outside React
 * entirely and still have to be able to say whose session this was.
 */
const publishLogContext = (user) =>
    setLogContext({
        role: user && user !== false ? user.role || "unknown" : "anonymous",
        impersonating: Boolean(user && user !== false && user.impersonation),
    });

/** A refused request, in the one shape every sign-in form reads. */
const refused = (e) => ({
    ok: false,
    error: formatApiError(e),
    // The form branches on this rather than on the prose. A copy edit to a
    // server message must not change what a button does.
    code: apiErrorCode(e),
    // Structured extras travel too: retry_after seeds the cooldown, remaining
    // says how many tries are left.
    retryAfter: e?.response?.data?.detail?.retry_after ?? null,
    remaining: e?.response?.data?.detail?.remaining ?? null,
    // No response at all means the request never landed — a different thing
    // from the server refusing it.
    offline: Boolean(e && !e.response),
    status: e?.response?.status,
});

const AuthContext = createContext(null);

/**
 * The two role names a brand's own login can hold.
 *
 * `brand_manager` is the named person a brand registers behind and its only
 * login; `brand` is what that role used to be called, and accounts created
 * before the rename still carry it. Every route guard and role check on the
 * brand side spreads this rather than naming a string, because naming one
 * string is how a whole role gets locked out of its own product.
 */
export const BRAND_ROLES = ["brand", "brand_manager"];

export const isBrandSide = (role) => BRAND_ROLES.includes(role);

/**
 * Where a signed-in user belongs after login, or when they land somewhere their
 * role can't see. Admins have no dashboard — the console is their only surface —
 * so sending them to /dashboard just bounced them straight back out.
 *
 * Exported from here so the navbar, the route guard and the dashboard root all
 * agree; three copies of this rule is how you get a redirect loop.
 */
// `weare_team` lands in the console like an admin does — it *is* the console,
// with a scope around it, and sending them to a creator dashboard they have no
// account for would be the same bug the admin branch of `linksFor` used to
// have the other way round.
export const homePathFor = (role) =>
    role === "admin" || role === "weare_team"
        ? "/admin"
        : role === "campaign_manager"
          ? "/manager"
          : "/dashboard";

export const AuthProvider = ({ children }) => {
    // null = checking, false = anonymous, object = authenticated
    const [user, setUser] = useState(null);

    const fetchMe = useCallback(async () => {
        try {
            const { data } = await api.get("/auth/me");
            // Before setUser, not after, and not in an effect. React runs
            // effects after a commit — and a child that throws during the very
            // render this state change causes never reaches one, so the effect
            // below has not fired yet when its boundary logs. That crash would
            // be filed against "anonymous", which is exactly the crash you most
            // want the role for.
            publishLogContext(data);
            setUser(data);
        } catch {
            publishLogContext(false);
            setUser(false);
        }
    }, []);

    useEffect(() => {
        fetchMe();
    }, [fetchMe]);

    // A backstop for the paths that change `user` without going through
    // fetchMe — logging out, stopping an impersonation.
    useEffect(() => {
        publishLogContext(user);
    }, [user]);

    // Email and password, for anybody who has set one: staff, and every
    // creator or brand that signed up with an address.
    const login = async (email, password) => {
        try {
            const { data } = await api.post("/auth/login", { email, password });
            setUser(data);
            return { ok: true, user: data };
        } catch (e) {
            return refused(e);
        }
    };

    const register = async (fields) => {
        try {
            const { data } = await api.post("/auth/register", fields);
            setUser(data);
            return { ok: true, user: data };
        } catch (e) {
            return refused(e);
        }
    };

    // Google, in three steps: the address to go to, what came back, and the
    // rest of the sign-up form for somebody new.
    const startGoogle = async ({ role, next } = {}) => {
        try {
            const { data } = await api.get("/auth/google/start", {
                params: { role: role || undefined, next: next || undefined },
            });
            return { ok: true, url: data.url };
        } catch (e) {
            return refused(e);
        }
    };

    const finishGoogle = async (returned) => {
        try {
            const { data } = await api.post("/auth/google", returned);
            if (data.user) setUser(data.user);
            return { ok: true, ...data };
        } catch (e) {
            return refused(e);
        }
    };

    const registerWithGoogle = async (fields) => {
        try {
            const { data } = await api.post("/auth/google/register", fields);
            setUser(data);
            return { ok: true, user: data };
        } catch (e) {
            return refused(e);
        }
    };

    const verifyEmail = async (token) => {
        try {
            const { data } = await api.post("/auth/email/verify", { token });
            return { ok: true, ...data };
        } catch (e) {
            return refused(e);
        }
    };

    const resendVerification = async () => {
        try {
            const { data } = await api.post("/auth/email/verify/resend");
            return { ok: true, ...data };
        } catch (e) {
            return refused(e);
        }
    };

    const requestPasswordReset = async (email) => {
        try {
            const { data } = await api.post("/auth/password/forgot", { email });
            return { ok: true, ...data };
        } catch (e) {
            return refused(e);
        }
    };

    const resetPassword = async (token, password) => {
        try {
            const { data } = await api.post("/auth/password/reset", { token, password });
            setUser(data);
            return { ok: true, user: data };
        } catch (e) {
            return refused(e);
        }
    };

    const changePassword = async (currentPassword, password) => {
        try {
            await api.post("/auth/password/change", {
                current_password: currentPassword,
                password,
            });
            return { ok: true };
        } catch (e) {
            return refused(e);
        }
    };

    // WhatsApp OTP — request a code
    const requestOtp = async ({
        phone,
        purpose,
        name,
        role,
        accept_terms,
        // A brand registers one named person, who becomes its only login.
        // Passed straight through; the server ignores them for creators.
        manager_name,
        manager_designation,
        manager_email,
    }) => {
        try {
            const { data } = await api.post("/auth/otp/request", {
                phone,
                purpose,
                name,
                role,
                accept_terms,
                manager_name,
                manager_designation,
                manager_email,
            });
            return { ok: true, ...data };
        } catch (e) {
            return refused(e);
        }
    };

    // WhatsApp OTP — verify code (logs in or completes signup)
    const verifyOtp = async ({
        phone,
        code,
        purpose,
        name,
        role,
        accept_terms,
        manager_name,
        manager_designation,
        manager_email,
    }) => {
        try {
            const { data } = await api.post("/auth/otp/verify", {
                phone,
                code,
                purpose,
                name,
                role,
                accept_terms,
                manager_name,
                manager_designation,
                manager_email,
            });
            setUser(data);
            return { ok: true, user: data };
        } catch (e) {
            return refused(e);
        }
    };

    const logout = async () => {
        try {
            await api.post("/auth/logout");
        } catch {
            /* ignore */
        }
        setUser(false);
    };

    /**
     * Leave a view-as session and return to being yourself.
     *
     * A full reload rather than a re-fetch: every page in the app has state
     * loaded as the impersonated user — dashboards, lists, counts — and
     * re-rendering with a new identity over the top of it would leave one
     * person's numbers on another person's screen.
     */
    const stopImpersonating = useCallback(async () => {
        try {
            await api.post("/auth/impersonate/stop");
        } finally {
            window.location.assign("/admin");
        }
    }, []);

    return (
        <AuthContext.Provider
            value={{
                user,
                login,
                register,
                startGoogle,
                finishGoogle,
                registerWithGoogle,
                verifyEmail,
                resendVerification,
                requestPasswordReset,
                resetPassword,
                changePassword,
                requestOtp,
                verifyOtp,
                logout,
                refresh: fetchMe,
                // Read straight off /auth/me rather than remembered from when
                // the session started: a second tab, or a session that expired
                // while this one sat open, would otherwise show the wrong
                // thing. Null when nobody is being impersonated.
                impersonation: user && user !== false ? user.impersonation || null : null,
                // The one question the whole UI asks: may this session change
                // anything? The server refuses regardless — this is only so
                // buttons do not offer what would be refused.
                readOnly: Boolean(
                    user && user !== false && user.impersonation?.read_only,
                ),
                stopImpersonating,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error("useAuth must be used within AuthProvider");
    return ctx;
};
