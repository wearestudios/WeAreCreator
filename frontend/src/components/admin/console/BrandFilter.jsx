// Which brand, and which campaign, a screen is about.
//
// **They write to the URL, not to state.** `?brand=<id>` is the filter the
// campaigns list already reads, so a narrowed screen is a link somebody can
// send, a reload keeps it, and moving between screens with it is a link too.
//
// The lists are already scoped on the server: a team member's pickers hold
// their own brands and those brands' campaigns, and nothing here filters by
// who is asking.
import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { FilterSelect } from "@/components/admin/shared";
import { ADMIN_BRAND_FILTER as IDS } from "@/constants/testIds";

/** The picked pair, and the way to change it. */
export function usePicked() {
    const [params, setParams] = useSearchParams();
    const pick = useCallback(
        (changes) => {
            setParams(
                (current) => {
                    const next = new URLSearchParams(current);
                    for (const [key, value] of Object.entries(changes)) {
                        if (value) next.set(key, value);
                        else next.delete(key);
                    }
                    return next;
                },
                // Narrowing and widening a filter is a correction, not a
                // series of places to go back through.
                { replace: true },
            );
        },
        [setParams],
    );
    return {
        brand: params.get("brand") || "",
        campaign: params.get("campaign") || "",
        pick,
    };
}

export default function BrandFilter({ testid = IDS.root }) {
    const [brands, setBrands] = useState([]);
    const { brand, pick } = usePicked();

    useEffect(() => {
        api.get("/admin/brands")
            .then(({ data }) => setBrands(Array.isArray(data) ? data : []))
            .catch(() => setBrands([]));
    }, []);

    // A picker with one option is a control that cannot change anything.
    if (brands.length === 1) return null;

    return (
        <FilterSelect
            label="All brands"
            value={brand}
            // A campaign belongs to one brand, so changing the brand drops it.
            onChange={(value) => pick({ brand: value, campaign: "" })}
            options={brands.map((b) => ({
                value: b.user_id,
                label: b.business_name || b.name || "Unnamed brand",
            }))}
            testid={testid}
        />
    );
}

export function CampaignFilter({ testid = IDS.campaign }) {
    const [campaigns, setCampaigns] = useState([]);
    const { brand, campaign, pick } = usePicked();

    useEffect(() => {
        let live = true;
        api.get("/admin/campaigns", {
            params: { page_size: 100, ...(brand ? { brand_id: brand } : {}) },
        })
            .then(({ data }) => live && setCampaigns(Array.isArray(data) ? data : data.items || []))
            .catch(() => live && setCampaigns([]));
        return () => {
            live = false;
        };
    }, [brand]);

    return (
        <FilterSelect
            label="All campaigns"
            value={campaign}
            onChange={(value) => pick({ campaign: value })}
            options={campaigns.map((c) => ({ value: c.id, label: c.title }))}
            testid={testid}
        />
    );
}
