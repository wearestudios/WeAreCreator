// Only the newest question gets an answer.
//
// A list that asks again on every filter change has several requests out at
// once, and they do not come back in the order they went. Without this, the
// slower one wins: the Drafts tab was lit over a list of live campaigns.
import { useCallback, useRef } from "react";

/** `const ask = useLatest(); const current = ask(); … if (!current()) return;` */
export function useLatest() {
    const seq = useRef(0);
    return useCallback(() => {
        const mine = ++seq.current;
        return () => mine === seq.current;
    }, []);
}

export default useLatest;
