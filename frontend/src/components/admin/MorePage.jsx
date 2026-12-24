// Everything that is not daily work, in three lists.
//
// The top menu carries what somebody opens the console for; this is the rest,
// written out in full rather than folded, so nothing has to be remembered to
// be found. A count sits on a row where something is waiting behind it, and
// the menu's own "More" carries the sum.
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import { Count, useSavedFilterSets } from "@/components/admin/console/TopNav";
import {
    ADMIN_SECTIONS,
    moreGroupsFor,
    sectionsFor,
    waitingUnder,
} from "@/components/admin/console/sections";
import { CALM, FOCUS } from "@/components/admin/console/tokens";
import { ADMIN_MENU, ADMIN_MORE as IDS } from "@/constants/testIds";

const ROW = `flex min-h-[3.25rem] w-full items-center gap-3 border-t border-border text-left text-body-lg font-medium ${CALM} hover:text-muted-foreground ${FOCUS}`;

export default function MorePage({ role, counts }) {
    const navigate = useNavigate();
    const saved = useSavedFilterSets();
    const allowed = new Set(sectionsFor(role).map((s) => s.key));
    const sets = ADMIN_SECTIONS.filter((s) => allowed.has(s.key)).flatMap((s) =>
        (saved[s.key] || []).map((set) => ({ section: s, set })),
    );

    return (
        <section data-testid={IDS.page}>
            <h1 className="app-title">More</h1>
            <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {moreGroupsFor(role).map((group) => (
                    <div key={group.key} data-testid={IDS.group(group.key)} className="app-card">
                        <h2 className="app-figure mb-3 text-h2">{group.label}</h2>
                        {group.sections.map((s) => (
                            <Link
                                key={s.key}
                                to={`/admin/${s.to}`}
                                data-testid={IDS.item(s.key)}
                                className={ROW}
                            >
                                <span className="min-w-0 flex-1">{s.label}</span>
                                <Count
                                    count={waitingUnder(s, counts, role)}
                                    testid={IDS.badge(s.key)}
                                />
                                <ArrowRight className="h-4 w-4 flex-none" aria-hidden />
                            </Link>
                        ))}
                    </div>
                ))}
                {sets.length > 0 && (
                    <div data-testid={IDS.group("saved")} className="app-card">
                        <h2 className="app-figure mb-3 text-h2">Your saved lists</h2>
                        {sets.map(({ section, set }) => (
                            <button
                                key={`${section.key}-${set.name}`}
                                type="button"
                                data-testid={ADMIN_MENU.savedFilter(section.key, set.name)}
                                onClick={() =>
                                    navigate(`/admin/${section.to}`, {
                                        state: { savedFilter: set.state },
                                    })
                                }
                                className={ROW}
                            >
                                <span className="min-w-0 flex-1 truncate">{set.name}</span>
                                <span className="text-meta font-normal text-muted-foreground">
                                    {section.label}
                                </span>
                                <ArrowRight className="h-4 w-4 flex-none" aria-hidden />
                            </button>
                        ))}
                    </div>
                )}
            </div>
            <p className="mt-5 text-body text-muted-foreground">
                Everything you do daily is in the top menu. These are the rest.
            </p>
        </section>
    );
}
