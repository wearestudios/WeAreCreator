// The shell the counted sections of the home page share: a title, one line,
// and a row of cards that is there only when there is something to show.

import React, { forwardRef } from "react";

import { RowTitle } from "@/components/marketing/PublicParts";

/**
 * Where a section would be. It holds the observer's target and takes no room:
 * the negative margin gives back the gap the page puts between its rows.
 */
export const Absent = forwardRef((_props, ref) => (
    <div ref={ref} aria-hidden="true" className="-mt-12 md:-mt-16" />
));
Absent.displayName = "Absent";

/**
 * `loading` hides the section from a screen reader while its cards are still
 * grey boxes. The heading is never skeletoned: it is words we already have,
 * and bars in their place would reserve a different height.
 */
export const Evidence = forwardRef(({ testid, track, title, line, loading, children }, ref) => (
    <section ref={ref} data-testid={testid} data-track-section={track} aria-hidden={loading || undefined}>
        <RowTitle line={line} className="mb-5 md:mb-6">
            {title}
        </RowTitle>
        {children}
    </section>
));
Evidence.displayName = "Evidence";
