// Verified creators, open briefs and cities: counted, never written down.
//
// A hardcoded "500+ creators" is true on the day somebody types it. These come
// from `GET /public/proof`, which counts them.
//
// **Three figures, all of them or none.** The floors live on the server
// (`PROOF_FLOORS`) and gate the set: "7 cities" alone reads as the one number
// we could find. A failed request renders nothing.
//
// **In flight it holds its own height**, or it would push the page down when
// the figures land. The one case that still moves is a site below the floors,
// where the held box closes once.
import React, { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MARKETING as IDS } from "@/constants/testIds";

const LABEL = {
    creators: "verified creators",
    // What is live right now, which is what the server counts.
    campaigns: "live campaigns",
    cities: "cities",
};

const ORDER = ["creators", "campaigns", "cities"];

// Measured against the rendered card at 390 and 1440.
const RESERVED = "min-h-[9.5rem] md:min-h-[11rem]";

/** `children` sits under the figures: the counted city, off the same floor. */
export function ProofStrip({ children }) {
    const [stats, setStats] = useState(null);

    useEffect(() => {
        let cancelled = false;
        api.get("/public/proof")
            .then(({ data }) => !cancelled && setStats(data || {}))
            .catch(() => !cancelled && setStats({}));
        return () => {
            cancelled = true;
        };
    }, []);

    if (stats === null) {
        return (
            <div
                aria-hidden="true"
                data-testid={IDS.proofReserve}
                className={`rounded-xl bg-wash ${RESERVED}`}
            />
        );
    }

    const keys = ORDER.filter((k) => stats[k] != null);
    if (!keys.length) return null;

    return (
        <section
            data-testid={IDS.proof}
            data-track-section="proof"
            className={`flex flex-col justify-center gap-4 rounded-xl bg-wash p-5 md:p-8 ${RESERVED}`}
        >
            <dl className="grid grid-cols-3 gap-4">
                {keys.map((k) => (
                    <div key={k} data-testid={IDS.proofFigure(k)} className="flex flex-col-reverse justify-end">
                        <dt className="mt-2 text-body leading-snug text-muted-foreground md:text-body-lg">
                            {LABEL[k]}
                        </dt>
                        <dd className="app-figure text-[2rem] leading-none md:text-[3.25rem]">
                            {stats[k].toLocaleString("en-IN")}
                        </dd>
                    </div>
                ))}
            </dl>
            {children}
        </section>
    );
}

export default ProofStrip;
