// Where somebody was going when they found they had forgotten their password.
//
// The reset link arrives by email and opens in a new tab, so neither router
// state nor the query string survives the trip. This browser remembers it
// instead, for as long as a reset link lasts, and only a path `safeNext`
// accepts ever comes back out.
import { safeNext } from "@/lib/nextPath";

const KEY = "weare:after-reset";
const KEEP_FOR_MS = 60 * 60 * 1000;

export function rememberResetNext(next) {
    try {
        const path = safeNext(next);
        if (path) localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
        else localStorage.removeItem(KEY);
    } catch {
        // Storage can be refused. They land on their dashboard instead.
    }
}

export function takeResetNext() {
    try {
        const kept = JSON.parse(localStorage.getItem(KEY) || "null");
        localStorage.removeItem(KEY);
        if (!kept || !(Date.now() - kept.at < KEEP_FOR_MS)) return null;
        return safeNext(kept.path);
    } catch {
        return null;
    }
}
