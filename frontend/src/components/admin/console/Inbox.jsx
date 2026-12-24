// A list of things to decide, with the picked one open beside it.
//
// Disputes, off-platform reports, deletion requests and website enquiries are
// one screen with different words: tabs across the top, the rows on the left,
// the whole of one row on the right, and its answer at the foot. This holds
// the arrangement so the four cannot drift; what a row says and what an answer
// does stay in each screen's own file.
import React, { useState } from "react";

import { ADMIN_PEEK } from "@/constants/testIds";
import { ListEmptyState } from "@/components/data/DenseView";

import { PageHead, PillTabs } from "../shared";
import DataTable from "./DataTable";
import { DecisionDetail, DecisionRow } from "./Decision";
import { ListDetail, usePair } from "./ListDetail";
import PeekPanel from "./PeekPanel";

export default function Inbox({
    testid,
    title,
    tabs,
    tab,
    onTab,
    tabTestid,
    // Null while loading.
    rows,
    keyOf = (r) => r.id,
    rowTestId,
    rowClass,
    row,
    detail,
    detailTestId,
    href,
    actions,
    foot,
    note,
    empty,
}) {
    const [openId, setOpenId] = useState(null);
    const [focused, setFocused] = useState(-1);
    const pair = usePair();
    const list = rows || [];
    const open = list.find((r) => keyOf(r) === openId) || (pair ? list[0] : null) || null;

    const pane = open && {
        // A half-typed answer belongs to the row it was typed against.
        testid: detailTestId?.(keyOf(open)),
        detail: detail(open),
        children: foot?.(open),
    };

    return (
        <section data-testid={testid}>
            <PageHead title={title}>
                {tabs && (
                    <PillTabs
                        tabs={tabs}
                        value={tab}
                        onChange={(k) => {
                            setOpenId(null);
                            onTab(k);
                        }}
                        testid={tabTestid}
                        label={title}
                    />
                )}
            </PageHead>
            {note}

            <ListDetail
                testid={ADMIN_PEEK.beside}
                detail={
                    pair && open ? (
                        <DecisionDetail key={keyOf(open)} {...pane} href={href?.(open)} actions={actions?.(open)} />
                    ) : null
                }
            >
                <DataTable
                    columns={[]}
                    rows={list}
                    rowKey={keyOf}
                    rowTestId={(r) => rowTestId?.(keyOf(r))}
                    rowClass={rowClass}
                    focused={focused}
                    onFocus={setFocused}
                    onOpen={(i) => setOpenId(list[i] ? keyOf(list[i]) : null)}
                    loading={!rows}
                    selectedKey={pair && open ? keyOf(open) : undefined}
                    card={(r, { selected }) => <DecisionRow {...row(r)} selected={selected} />}
                    empty={
                        <ListEmptyState
                            Icon={empty.Icon}
                            testid={empty.testid}
                            filtered={false}
                            emptyTitle={empty.title}
                            emptyBody={empty.body}
                        />
                    }
                />
            </ListDetail>

            {/* Where there is no room beside the list, the same detail opens
                over it. */}
            <PeekPanel
                open={!pair && Boolean(open)}
                onOpenChange={(o) => !o && setOpenId(null)}
                title={open ? String(row(open).title) : title}
                href={open ? href?.(open) : undefined}
                actions={open ? actions?.(open) : null}
                flush
            >
                {open && <DecisionDetail key={keyOf(open)} {...pane} over />}
            </PeekPanel>
        </section>
    );
}
