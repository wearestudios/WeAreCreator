import axios from "axios";

// **Blank means same-origin, and that is the deployed shape.** The value is
// baked into the bundle at build time, so naming the backend here publishes
// its address to everybody who opens the site — and, more to the point, makes
// every API call cross-site, which turns the auth cookie into a third-party
// cookie that Safari drops without a word. Left unset, the browser talks to
// `/api` on the origin it is already on and Vercel forwards it (see
// `frontend/api/[...path].js`). An absent value used to interpolate as the
// string "undefined", which is a URL that fails at the first request rather
// than at the build.
const BACKEND_URL = (process.env.REACT_APP_BACKEND_URL || "").trim().replace(/\/$/, "");
export const API_BASE = `${BACKEND_URL}/api`;

export const api = axios.create({
    baseURL: API_BASE,
    withCredentials: true,
    headers: { "Content-Type": "application/json" },
});

/**
 * Resolve a stored media path to a URL the browser can load.
 *
 * Uploads are stored as origin-relative paths ("/uploads/xyz.jpg") so the
 * record survives the backend moving host. Absolute URLs pass through
 * untouched, which keeps this working if storage moves to a CDN later.
 */
export function mediaUrl(path) {
    if (!path) return null;
    // A blob is a file somebody has just picked and not sent yet.
    if (/^(https?:\/\/|blob:)/i.test(path)) return path;
    return `${BACKEND_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function formatApiError(err) {
    const detail = err?.response?.data?.detail;
    if (detail == null) return err?.message || "Something went wrong.";
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail))
        return detail
            .map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e)))
            .join(" ");
    if (detail && typeof detail.msg === "string") return detail.msg;
    // Structured refusals carry a machine-readable code alongside prose we
    // wrote for the person reading it — show the prose, not "[object Object]".
    if (detail && typeof detail.message === "string") return detail.message;
    return String(detail);
}

/** The `code` on a structured refusal, when the server sent one. */
export function apiErrorCode(err) {
    const detail = err?.response?.data?.detail;
    return detail && typeof detail.code === "string" ? detail.code : null;
}
