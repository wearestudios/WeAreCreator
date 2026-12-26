// The three lists of people who stopped, drawn one way.
//
// Quiet brands, quiet creators and half-finished profiles are three routes and
// one question, "who should I ring?", so they share the tabs and the row.
import React from "react";
import { Link, useNavigate } from "react-router-dom";

import { ADMIN_DORMANT as IDS } from "@/constants/testIds";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminConsole } from "@/pages/AdminConsole";
import { PillTabs } from "../shared";
import { CALM, FOCUS } from "./tokens";

export const QuietTabs = ({ value, counts = {} }) => {
    const navigate = useNavigate();
    const { allAccess } = useAdminConsole();
    return (
        <PillTabs
            label="Inactive brands and creators"
            value={value}
            testid={IDS.tab}
            onChange={(key) =>
                navigate(
                    key === "unfinished"
                        ? "/admin/unfinished"
                        : `/admin/dormant${key === "creators" ? "?kind=creators" : ""}`,
                    { replace: true },
                )
            }
            tabs={[
                { key: "brands", label: "Brands", count: counts.brands },
                { key: "creators", label: "Creators", count: counts.creators },
                // The global roster, so not a scoped team member's to read.
                ...(allAccess
                    ? [{ key: "unfinished", label: "Incomplete", count: counts.unfinished }]
                    : []),
            ]}
        />
    );
};

const COLUMNS = "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_7rem]";

/** `rows`: `{id, name, sub, a, b, href}`; `heads` names the two middle columns. */
export const QuietList = ({ rows, heads, rowTestId }) => (
    <div className="app-card">
        <div
            className={`hidden gap-6 border-b border-border pb-3 text-meta text-muted-foreground md:grid ${COLUMNS}`}
        >
            <span>Who</span>
            <span>{heads[0]}</span>
            <span>{heads[1]}</span>
        </div>
        {!rows
            ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="my-4 h-11 rounded-md" />)
            : rows.map((r) => (
                  <div
                      key={r.id}
                      data-testid={rowTestId(r.id)}
                      className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 border-t border-border py-4 first:border-t-0 md:[&:nth-child(2)]:border-t-0 ${COLUMNS}`}
                  >
                      <div className="flex min-w-0 items-center gap-3">
                          <span
                              aria-hidden="true"
                              className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-muted text-body font-semibold"
                          >
                              {(r.name || "?").trim().charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                              <p className="truncate text-body-lg font-semibold">{r.name}</p>
                              <p className="truncate text-body text-muted-foreground">{r.sub}</p>
                              <p className="truncate text-body text-muted-foreground md:hidden">
                                  {r.a}
                              </p>
                          </div>
                      </div>
                      <span className="hidden text-body-lg md:block">{r.a}</span>
                      <span className="hidden text-body-lg tabular-nums md:block">{r.b}</span>
                      <Link
                          to={r.href}
                          aria-label={`Open ${r.name}`}
                          className={`inline-flex h-12 items-center justify-center rounded-control border border-line bg-card px-6 text-body font-semibold hover:bg-muted ${CALM} ${FOCUS}`}
                      >
                          Open
                      </Link>
                  </div>
              ))}
    </div>
);
