// The creators on the home page.
//
// **Not a ranking anybody can read a position off.** The server sends the
// cards in order and they all look the same: a visible number is a public
// statement that somebody is eighth. What a card says instead is how many
// campaigns they have finished here and the server's one-word verdict.
//
// **No money and no audience size.** `_public_creator_card` does not send
// them, so this file could not draw one.
//
// Everybody here agreed to it, switching it off works on the next load, and
// below the server's floor there is no section at all.
import React from "react";

import { Absent, Evidence } from "@/components/marketing/Evidence";
import { Skeleton } from "@/components/ui/skeleton";
import { MARKETING as IDS } from "@/constants/testIds";
import useNear from "@/lib/useNear";
import usePublicList from "@/lib/usePublicList";

const COPY = {
    title: "Creators brands ask for again",
    line: "Shown with their permission, and picked on how they deliver, never on what they charge.",
};

// How much room to hold while the request is out. Not a copy of the server's
// size: this renders whatever it is sent.
const SKELETON_CARDS = 8;

const CARD = "app-card flex flex-1 flex-col overflow-hidden p-0";

const Monogram = ({ name, id }) => (
    <div
        data-testid={IDS.leaderboardMonogram(id)}
        aria-hidden="true"
        className="flex h-full w-full items-center justify-center text-5xl font-semibold text-muted-foreground"
    >
        {(name || "?").trim().charAt(0).toUpperCase() || "?"}
    </div>
);

/** Not a link: there is no public creator page to open, and `/profile` is
 * behind a sign-in. */
const CreatorCard = ({ creator }) => (
    <li className="flex">
        <article data-testid={IDS.leaderboardCard(creator.id)} className={CARD}>
            {/* The ratio is on the frame, so a photograph that never arrives
                keeps the space it claimed. */}
            <div className="aspect-[4/5] w-full overflow-hidden bg-muted">
                {creator.profile_image_url ? (
                    <img
                        src={creator.profile_image_url}
                        alt={creator.name || "Creator"}
                        loading="lazy"
                        className="h-full w-full object-cover"
                    />
                ) : (
                    <Monogram name={creator.name} id={creator.id} />
                )}
            </div>
            <div className="flex min-h-[8.25rem] flex-1 flex-col p-4 md:p-5">
                <h3 data-testid={IDS.leaderboardName(creator.id)} className="app-name">
                    {creator.name}
                </h3>
                <p className="mt-0.5 text-body text-muted-foreground">
                    {[creator.city, (creator.niches || [])[0]].filter(Boolean).join(", ")}
                </p>
                <p data-testid={IDS.leaderboardSignal(creator.id)} className="mt-auto pt-3 text-body font-medium">
                    {creator.campaigns_completed}{" "}
                    {creator.campaigns_completed === 1 ? "campaign" : "campaigns"}
                    {creator.reliability?.enough_history && `, ${creator.reliability.label.toLowerCase()}`}
                </p>
            </div>
        </article>
    </li>
);

export function CreatorLeaderboard() {
    const [anchor, near] = useNear();
    const creators = usePublicList("/public/leaderboard", "creators", { when: near });

    if (!near || (creators && creators.length === 0)) return <Absent ref={anchor} />;

    const loading = !creators;

    return (
        <Evidence
            ref={anchor}
            testid={loading ? IDS.leaderboardSkeleton : IDS.leaderboard}
            track="leaderboard"
            loading={loading}
            {...COPY}
        >
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
                {loading
                    ? Array.from({ length: SKELETON_CARDS }).map((_, i) => (
                          <li key={i} className="flex">
                              <div className={CARD}>
                                  <Skeleton className="aspect-[4/5] w-full rounded-none" />
                                  <div className="min-h-[8.25rem] p-4 md:p-5">
                                      <Skeleton className="h-5 w-3/4" />
                                      <Skeleton className="mt-2 h-4 w-1/2" />
                                  </div>
                              </div>
                          </li>
                      ))
                    : creators.map((creator) => <CreatorCard key={creator.id} creator={creator} />)}
            </ul>
        </Evidence>
    );
}

export default CreatorLeaderboard;
