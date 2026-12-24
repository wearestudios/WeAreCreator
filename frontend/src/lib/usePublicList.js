import { useEffect, useState } from "react";

import { api } from "@/lib/api";

/**
 * A list off an unauthenticated endpoint: `null` until it answers, then the
 * rows. A failure is an empty list, because a public page with one section
 * missing is better than a public page with an error on it.
 */
export default function usePublicList(path, key, { when = true, limit } = {}) {
    const [rows, setRows] = useState(null);

    useEffect(() => {
        if (!when) return undefined;
        let cancelled = false;
        api.get(path, limit ? { params: { limit } } : undefined)
            .then(({ data }) => !cancelled && setRows(data?.[key] || []))
            .catch(() => !cancelled && setRows([]));
        return () => {
            cancelled = true;
        };
    }, [path, key, when, limit]);

    return rows;
}
