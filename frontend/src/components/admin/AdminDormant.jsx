// Who has gone quiet.
//
// The intelligence panel already counted these and named nobody, which is the
// difference between knowing there is a problem and being able to do something
// about it: "48 dormant creators" is a fact you cannot act on, and a list with
// a last-active date beside each name is a morning's work.
//
// **Two lists rather than one**, because the message is different. A brand
// that has not briefed in two months is a sales conversation; a creator who
// has not worked in two months is a supply one, and mixing them gives whoever
// is working the list two jobs on one screen.
import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MoonStar } from "lucide-react";

import { api } from "@/lib/api";
import { categoryLabel } from "@/lib/categories";
import { notifyError } from "@/lib/feedback";
import { formatDate } from "@/lib/time";
import { ADMIN_DORMANT as IDS } from "@/constants/testIds";
import { ListEmptyState } from "@/components/data/DenseView";
import { useAdminConsole } from "@/pages/AdminConsole";
import { compact } from "./console/format";
import { QuietList, QuietTabs } from "./console/Quiet";
import { CALM, FOCUS } from "./console/tokens";
import { PageHead } from "./shared";

export default function AdminDormant() {
    const [params] = useSearchParams();
    const kind = params.get("kind") === "creators" ? "creators" : "brands";
    const { allAccess } = useAdminConsole();
    const [data, setData] = useState(null);
    const [stopped, setStopped] = useState(null);

    useEffect(() => {
        // Both lists in one call, so each tab can say how many are behind it.
        api.get("/admin/dormant")
            .then(({ data: payload }) => setData(payload))
            .catch((err) => {
                notifyError(err, { fallback: "The list couldn't load." });
                setData({});
            });
        if (allAccess) {
            api.get("/admin/creators/incomplete")
                .then(({ data: rows }) => setStopped(rows.length))
                .catch(() => setStopped(null));
        }
    }, [allAccess]);

    // **Never active comes first**, which is the order the server sends. A
    // brand we checked and never heard from again got stuck somewhere, and
    // that is the strongest signal on this list rather than the weakest.
    const rows = data?.[kind]?.map((r) => ({
        id: r.id,
        name: r.name,
        href: r.href,
        sub: [
            kind === "brands"
                ? r.category && categoryLabel(r.category)
                : r.follower_count != null && `${compact(r.follower_count)} followers`,
            r.city,
        ]
            .filter(Boolean)
            .join(", "),
        a: r.never_active
            ? kind === "brands"
                ? "Never created a campaign"
                : "Never worked"
            : formatDate(r.last_active_at),
        b: r.never_active ? "Always" : `${r.days_quiet} days`,
    }));

    return (
        <div data-testid={IDS.page}>
            <PageHead title="Inactive">
                <QuietTabs
                    value={kind}
                    counts={{
                        brands: data?.brands_total,
                        creators: data?.creators_total,
                        unfinished: stopped,
                    }}
                />
            </PageHead>
            {data && !rows?.length ? (
                <ListEmptyState
                    Icon={MoonStar}
                    testid={IDS.empty}
                    emptyTitle="Everyone is active"
                    emptyBody={`No ${kind} have been inactive for ${data.window_days || 60} days.`}
                />
            ) : (
                <QuietList
                    rows={rows}
                    heads={[kind === "brands" ? "Last campaign" : "Last campaign", "Inactive for"]}
                    rowTestId={IDS.row}
                />
            )}
            {stopped > 0 && (
                <div className="app-card mt-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <p className="text-body-lg font-semibold">
                            {stopped === 1
                                ? "1 creator has an incomplete profile"
                                : `${stopped} creators have incomplete profiles`}
                        </p>
                        <p className="text-body">One reminder is sent automatically</p>
                    </div>
                    <Link
                        to="/admin/unfinished"
                        className={`inline-flex h-12 items-center rounded-control bg-foreground px-6 text-body font-semibold text-background ${CALM} ${FOCUS}`}
                    >
                        See who
                    </Link>
                </div>
            )}
        </div>
    );
}
