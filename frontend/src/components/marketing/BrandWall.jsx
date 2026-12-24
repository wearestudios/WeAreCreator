// The logos of brands that have finished a campaign here.
//
// **Not everybody who ever signed up.** The server gates on a finished
// campaign and on the brand's written permission for its mark, and re-reads
// that permission on every request. None of it is decided here.
//
// It sits under the counted figures and above the write-ups, the order a
// careful brand reads in: there is an operation, businesses like mine use it,
// and it works.
import React from "react";

import { Absent, Evidence } from "@/components/marketing/Evidence";
import { Skeleton } from "@/components/ui/skeleton";
import { FOCUS } from "@/components/app/AppPage";
import { MARKETING as IDS } from "@/constants/testIds";
import useNear from "@/lib/useNear";
import usePublicList from "@/lib/usePublicList";

const COPY = {
    title: "Businesses that run campaigns with us",
    line: "Each has finished at least one campaign here and agreed to be named.",
};

const SKELETON_CARDS = 6;

const TILE = "app-card group flex flex-1 items-center justify-center p-0";

/**
 * One logo, grey until it is pointed at: twelve logos in twelve palettes is a
 * grid that fights itself.
 *
 * `object-contain`, because cropping a mark to fill a box cuts it in half, and
 * the ratio is on the frame, so a logo that never arrives keeps its space.
 */
function BrandLogo({ brand }) {
    const inner = (
        <>
            <div className="flex aspect-[3/2] w-full items-center justify-center p-6">
                {brand.logo_url ? (
                    <img
                        src={brand.logo_url}
                        alt={brand.name || ""}
                        loading="lazy"
                        data-testid={IDS.brandWallLogo(brand.id)}
                        className="max-h-full max-w-full object-contain opacity-80 grayscale transition duration-200 group-hover:opacity-100 group-hover:grayscale-0"
                    />
                ) : (
                    <span className="text-xl font-semibold text-muted-foreground">
                        {(brand.name || "").slice(0, 1).toUpperCase()}
                    </span>
                )}
            </div>
            <span className="sr-only">{brand.name}</span>
        </>
    );

    return (
        <li data-testid={IDS.brandWallCard(brand.id)} className="flex">
            {/* A link only where the server says there is a page behind it. */}
            {brand.public_page ? (
                <a href={brand.public_page} className={`${TILE} ${FOCUS}`}>
                    {inner}
                </a>
            ) : (
                <div className={TILE}>{inner}</div>
            )}
        </li>
    );
}

export default function BrandWall() {
    const [anchor, near] = useNear();
    const brands = usePublicList("/public/brand-wall", "brands", { when: near });

    // Below its floor the server sends nothing, and there is no section.
    if (brands && brands.length === 0) return <Absent ref={anchor} />;

    // The shape is held from first paint, unlike the creators' row: this sits
    // close enough to the first screen that waiting to draw it measured as
    // 0.08 of layout shift on a phone.
    const loading = !brands;

    return (
        <Evidence
            ref={anchor}
            testid={loading ? IDS.brandWallSkeleton : IDS.brandWall}
            track="brand-wall"
            loading={loading}
            {...COPY}
        >
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-6">
                {loading
                    ? Array.from({ length: SKELETON_CARDS }).map((_, i) => (
                          <li key={i} className={TILE}>
                              <Skeleton className="m-6 aspect-[3/2] w-full rounded-md" />
                          </li>
                      ))
                    : brands.map((brand) => <BrandLogo key={brand.id} brand={brand} />)}
            </ul>
        </Evidence>
    );
}
