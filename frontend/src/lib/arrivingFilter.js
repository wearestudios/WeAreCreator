// A filter that arrives in the URL, applied once by the list it lands on.
//
// **The Overview's figures had nowhere to send anybody.** Every number on
// that page is a count of a set somebody then has to go and find, and the
// screens that hold those sets keep their filters in `sessionStorage` — a
// working context that should survive a detail page and be gone tomorrow,
// which is right, and which a link cannot reach. So "₹2.4L owed across 9
// approvals" linked to the whole action queue and left the reader to narrow
// it by hand, which is the health panel's dead-link fault worn politely:
// the control exists, it just does not do the thing it implies.
//
// One hook rather than three copies of the parsing, because the three lists
// that receive these links (the queue, the campaigns list and the audit log)
// hold their state three different ways and would each have grown their own.
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * Read the accepted keys out of the query string and hand them to the list.
 *
 * **Applied on arrival and never again.** Re-running it whenever the search
 * string changed would fight the reader: they clear the filter, the param is
 * still in the URL, and the next render puts it back. A ref is what makes
 * "once" structural rather than a dependency array somebody later widens.
 *
 * `accepted` is an allow-list, so a link cannot set a key the list does not
 * have — and a value is passed through as the string it arrived as, because
 * only the list knows what its own filter means.
 */
export function useArrivingFilter(accepted, apply) {
    const { search } = useLocation();
    const done = useRef(false);
    useEffect(() => {
        if (done.current) return;
        done.current = true;
        const params = new URLSearchParams(search);
        const next = {};
        for (const key of accepted) {
            const value = params.get(key);
            if (value) next[key] = value;
        }
        if (Object.keys(next).length) apply(next);
        // `search` is read once on purpose — see the note above.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}

/**
 * Drop those keys from the URL, for the list's own Clear.
 *
 * Without this, clearing a filter that arrived in a link and then reloading
 * puts it straight back — the reader cleared it, the address bar did not, and
 * the address bar wins on a refresh. `replace` so the back button does not
 * walk through the filtered state the reader has just dismissed.
 */
export function useClearArrivingFilter(accepted) {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    return () => {
        const params = new URLSearchParams(search);
        let touched = false;
        for (const key of accepted) {
            if (params.has(key)) {
                params.delete(key);
                touched = true;
            }
        }
        if (!touched) return;
        const rest = params.toString();
        navigate(pathname + (rest ? `?${rest}` : ""), { replace: true });
    };
}
