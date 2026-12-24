// `GET /brand/dashboard`, read by the brand's home, its campaign list and its
// shortlist. One reader, so the three describe the same campaigns.
import { useCallback, useEffect, useState } from "react";

import { api, formatApiError } from "@/lib/api";

export default function useBrandDashboard() {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const { data: body } = await api.get("/brand/dashboard");
            setData(body);
            setError("");
        } catch (err) {
            setError(formatApiError(err));
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    return { data, error, load };
}
