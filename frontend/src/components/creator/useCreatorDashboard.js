import { useCallback, useEffect, useState } from "react";

import { api, formatApiError } from "@/lib/api";

/**
 * The creator's one payload, shared by Home, My work and Payments.
 *
 * The last answer is kept while the tab is open, keyed to the account that
 * asked: moving between the three is a tap on a bar, and a skeleton on every
 * tap reads as three slow pages. Every mount still refetches, so what is on
 * screen is replaced by the truth a moment later.
 */
let held = { userId: null, data: null };

export default function useCreatorDashboard(user) {
    const userId = user?.id || user?._id || user?.name || null;
    const [data, setData] = useState(() => (held.userId === userId ? held.data : null));
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const res = await api.get("/creator/dashboard");
            held = { userId, data: res.data };
            setData(res.data);
            setError("");
        } catch (err) {
            setError(formatApiError(err));
        }
    }, [userId]);

    useEffect(() => {
        load();
    }, [load]);

    return { data, error, loading: !data && !error, load };
}
