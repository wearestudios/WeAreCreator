import { useCallback, useEffect, useState } from "react";

import { api, formatApiError } from "@/lib/api";

/**
 * A manager's campaigns and what is waiting on them, fetched together so the
 * two land in one paint. Separately, the counts arrive after the list and push
 * the whole page down.
 */
export default function useManagerDesk() {
    const [rows, setRows] = useState(null);
    const [summary, setSummary] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        setError("");
        try {
            const [list, head] = await Promise.all([
                api.get("/manager/campaigns"),
                api.get("/manager/summary"),
            ]);
            setRows(Array.isArray(list.data) ? list.data : []);
            setSummary(head.data || null);
        } catch (e) {
            // Kept on the page: a toast is gone by the time somebody looks up
            // from the room they are standing in.
            setError(formatApiError(e));
            setRows((prev) => prev || []);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    return { rows, summary, error, load };
}
