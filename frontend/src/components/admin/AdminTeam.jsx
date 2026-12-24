// Everybody at WeAre who can sign in, and what each of them can see.
//
// Two kinds of account, and the difference that matters when choosing one is
// what it can read: a campaign manager reads creators' phone numbers on the
// campaigns they run, and a brand-team member reads only the brands they are
// given. So both cards say that, and so do both choices in the add window.
import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy, Plus } from "lucide-react";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_MANAGERS as MANAGER_IDS, ADMIN_TEAM as IDS } from "@/constants/testIds";

import DataTable, { sortRows } from "./console/DataTable";
import { BrandLink } from "./links";
import { announceInvite, staffAccessColumns } from "./StaffAccess";
import { TimeAgo } from "./console/format";
import { DENSITY, PANEL, TEXT } from "./console/tokens";
import useListState from "./console/useListState";

const DEFAULTS = { sort: { key: "created_at", dir: "desc" } };

const BLANK = { name: "", email: "", password: "", phone: "" };

const SEES = {
    manager: "They see creators' phone numbers for their campaigns.",
    team: "They see only the brands you give them.",
};

// Leaves out the characters that get misread when a password is dictated over
// a phone: no O or 0, no l, 1 or I.
const SAFE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

function generatePassword(length = 16) {
    const bytes = new Uint32Array(length);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (n) => SAFE_CHARS[n % SAFE_CHARS.length]).join("");
}

/**
 * A generated password, on screen once. The server never sends one back, so
 * this is the browser's own copy and closing the window is the end of it.
 */
function IssuedPassword({ account, password, onDismiss }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(password);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };
    return (
        <div data-testid={MANAGER_IDS.issued} className="space-y-4">
            <DialogHeader className="text-left">
                <DialogTitle className="app-name text-[1.75rem]">
                    {account.name} can sign in
                </DialogTitle>
                <DialogDescription className="text-body text-muted-foreground">
                    Send them this password now. It won't be shown again.
                </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-3 rounded-lg bg-muted p-3 pl-5">
                <code className="min-w-0 flex-1 select-all break-all font-mono text-body-lg">
                    {password}
                </code>
                <Button
                    type="button"
                    variant="outline"
                    onClick={copy}
                    data-testid={MANAGER_IDS.copy}
                >
                    {copied ? (
                        <Check className="mr-2 h-4 w-4" />
                    ) : (
                        <Copy className="mr-2 h-4 w-4" />
                    )}
                    {copied ? "Copied" : "Copy"}
                </Button>
            </div>
            <Button
                onClick={onDismiss}
                data-testid={MANAGER_IDS.dismiss}
                className="w-full bg-foreground text-background hover:bg-foreground/90"
            >
                Done
            </Button>
        </div>
    );
}

function AddSomeone({ open, onClose, onAdded }) {
    const [role, setRole] = useState("manager");
    const [form, setForm] = useState(BLANK);
    const [made, setMade] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [issued, setIssued] = useState(null);

    // The password goes with the window, not into the next one.
    const close = () => {
        setForm(BLANK);
        setMade(false);
        setError("");
        setIssued(null);
        onClose();
    };

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const body = { ...form, phone: form.phone || null };
        try {
            const { data } = await api.post("/admin/managers", {
                name: form.name,
                email: form.email,
                password: form.password || null,
                phone: form.phone || null,
            });
            if (data.invite_email) announceInvite(data.invite_email, data.email);
            else notifySuccess("Manager account created");
            setForm(BLANK);
            if (generated) setIssued({ account: data, password: pendingPassword.current });
            setGenerated(false);
            load();
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setBusy(false);
        }
    };

    const columns = [
        {
            key: "name",
            header: "Name",
            mobile: "primary",
            value: (r) => r.name || "",
            cell: (r) => <span className="truncate">{r.name || "Unnamed"}</span>,
        },
        {
            key: "email",
            header: "Email",
            mobile: "meta",
            value: (r) => r.email || "",
            cell: (r) => (
                <span className="truncate text-muted-foreground">{r.email}</span>
            ),
        },
        {
            key: "active_campaigns",
            header: "Running",
            mobile: "meta",
            mobileCell: (r) => `${r.active_campaigns || 0} running`,
            numeric: true,
            // The number you look at before handing somebody a twelfth shoot.
            value: (r) => r.active_campaigns || 0,
            cell: (r) =>
                r.active_campaigns ? (
                    <span className="tabular-nums">{r.active_campaigns}</span>
                ) : (
                    <span className="text-muted-foreground">
                        Nothing yet — assign from a campaign&apos;s page
                    </span>
                ),
        },
        ...staffAccessColumns(load),
    ];

    const sorted = rows ? sortRows(rows, columns, { key: "name", dir: "asc" }) : [];

    return (
        <section data-testid={MANAGER_IDS.section} className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <UserCog className="h-4 w-4 text-muted-foreground" />
                <h2 className={`${TEXT.body} font-medium`}>Campaign managers</h2>
                <span className={`${TEXT.meta} text-muted-foreground`}>
                    Assigned per campaign. On the ones they run they see the roster
                    and the daysheet, which carry creators&apos; phone numbers.
                    We email them a link to choose their own password.
                </span>
            </div>

            {issued && (
                <IssuedPassword
                    account={issued.account}
                    password={issued.password}
                    onDismiss={() => setIssued(null)}
                />
            )}

            <form
                onSubmit={create}
                data-testid={MANAGER_IDS.create}
                className={`${PANEL} ${DENSITY.row} flex flex-col gap-2 p-3 md:flex-row md:items-end`}
            >
                <label className="min-w-0 flex-1">
                    <span className={`${TEXT.meta} block text-muted-foreground`}>Name</span>
                    <Input
                        required
                        data-testid={MANAGER_IDS.name}
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                </label>
                <label className="min-w-0 flex-1">
                    <span className={`${TEXT.meta} block text-muted-foreground`}>Work email</span>
                    <Input
                        required
                        type="email"
                        data-testid={MANAGER_IDS.email}
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                </label>
                <label className="min-w-0 flex-[1.2]">
                    {/* Typed or generated, and either way it is never read back
                        from the server — the create route answers with the
                        account and no credential. */}
                    <span className={`${TEXT.meta} block text-muted-foreground`}>
                        Password <span className="opacity-60">(optional)</span>
                    </span>
                    <div className="flex gap-1">
                        <Input
                            placeholder="Empty: they choose it"
                            // `text` once generated, so the admin can read the
                            // thing they are about to send to somebody. A
                            // generated value behind dots is a value nobody can
                            // check they copied.
                            type={generated ? "text" : "password"}
                            minLength={8}
                            maxLength={128}
                            data-testid={MANAGER_IDS.password}
                            value={form.password}
                            onChange={(e) => {
                                setGenerated(false);
                                setForm({ ...form, password: e.target.value });
                            }}
                            className={generated ? "font-mono tracking-wider" : undefined}
                        />
                        <BoxField
                            label="Work email"
                            required
                            type="email"
                            value={form.email}
                            onChange={set("email")}
                            data-testid={ids.email}
                        />
                        <div className="flex items-stretch gap-3">
                            <BoxField
                                className="flex-1"
                                label="Password"
                                hint="8 letters or more"
                                required
                                type={made ? "text" : "password"}
                                autoComplete="new-password"
                                minLength={8}
                                maxLength={128}
                                value={form.password}
                                onChange={(e) => {
                                    setMade(false);
                                    set("password")(e);
                                }}
                                data-testid={ids.password}
                            />
                            <Button
                                type="button"
                                variant="outline"
                                className="h-auto rounded-lg px-5"
                                data-testid={MANAGER_IDS.generate}
                                onClick={() => {
                                    setForm((f) => ({ ...f, password: generatePassword() }));
                                    setMade(true);
                                }}
                            >
                                Make one
                            </Button>
                        </div>
                        <BoxField
                            label="WhatsApp"
                            hint="if you have it"
                            value={form.phone}
                            onChange={set("phone")}
                            data-testid={ids.phone}
                        />
                        {error && (
                            <p role="alert" className="text-body text-destructive">
                                {error}
                            </p>
                        )}
                        <Button
                            type="submit"
                            disabled={busy}
                            data-testid={ids.submit}
                            className="w-full"
                        >
                            {busy ? "Adding" : "Add"}
                        </Button>
                    </div>
                </label>
                <label className="min-w-0 flex-1">
                    <span className={`${TEXT.meta} block text-muted-foreground`}>
                        WhatsApp <span className="opacity-60">(optional)</span>
                    </span>
                    <Input
                        data-testid={MANAGER_IDS.phone}
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                </label>
                <Button type="submit" disabled={saving} data-testid={MANAGER_IDS.submit}>
                    {saving ? "Adding…" : "Add"}
                </Button>
            </form>

            <DataTable
                columns={columns}
                rows={sorted}
                rowKey={(r) => r.id}
                rowTestId={(r) => MANAGER_IDS.row(r.id)}
                loading={!rows}
                testid={MANAGER_IDS.table}
                minWidth="min-w-[52rem]"
                empty={
                    <ListEmptyState
                        Icon={UserCog}
                        testid={MANAGER_IDS.empty}
                        emptyTitle="No campaign managers yet"
                        emptyBody="Every brand-posted brief is run by us, and a brief with no manager has no roster, no daysheet and no check-in. Add one above."
                    />
                }
            />
        </section>
    );
}

/** Which brands one person sees. A tap gives or takes a brand straight away. */
function ChangeBrands({ member, onClose, onChanged }) {
    const [brands, setBrands] = useState(null);
    const [mine, setMine] = useState([]);
    const [busy, setBusy] = useState(null);

    useEffect(() => {
        if (!member) return;
        setMine((member.brands || []).map((b) => b.user_id));
        setBrands(null);
        api.get("/admin/brands")
            .then(({ data }) => setBrands(data))
            .catch((err) => {
                notifyError(err, { fallback: "The brands couldn't load." });
                setBrands([]);
            });
    }, [member]);

    const flip = async (brand) => {
        const id = brand.user_id;
        const on = mine.includes(id);
        setBusy(id);
        try {
            const { data } = await api.post("/admin/team", {
                ...form,
                password: form.password || null,
                brand_ids: [],
            });
            if (data.invite_email) announceInvite(data.invite_email, data.email);
            else notifySuccess("Account created");
            setForm(BLANK);
            load();
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be changed." });
        } finally {
            setBusy(null);
        }
    };

    const columns = [
        {
            key: "name",
            header: "Name",
            mobile: "primary",
            value: (r) => r.name || "",
            cell: (r) => <span className="truncate">{r.name || "Unnamed"}</span>,
        },
        {
            key: "email",
            header: "Email",
            mobile: "meta",
            value: (r) => r.email || "",
            cell: (r) => (
                <span className="truncate text-muted-foreground">{r.email}</span>
            ),
        },
        {
            key: "brands",
            header: "Runs",
            mobile: "meta",
            mobileCell: (r) => {
                const n = (r.brands || []).length;
                return n === 1 ? "1 brand" : `${n} brands`;
            },
            // Sorted on the count, printed as the names: "who has the most on"
            // is the question a column of brand names cannot answer.
            value: (r) => (r.brands || []).length,
            cell: (r) =>
                (r.brands || []).length ? (
                    <span className="flex min-w-0 flex-wrap gap-x-2">
                        {r.brands.map((b) => (
                            <BrandLink
                                key={b.user_id}
                                id={b.user_id}
                                name={b.business_name}
                            />
                        ))}
                    </span>
                ) : (
                    // Not a dash: nobody assigned yet is a state somebody has
                    // to do something about, and their console is empty until
                    // they do.
                    <span className="text-muted-foreground">
                        No brands yet — assign from a brand&apos;s page
                    </span>
                ),
        },
        {
            key: "created_at",
            header: "Added",
            mobile: "meta",
            numeric: true,
            value: (r) => r.created_at || "",
            cell: (r) => <TimeAgo iso={r.created_at} />,
        },
        ...staffAccessColumns(load),
    ];

function People({ title, sees, rows, empty, testid, children }) {
    return (
        <section data-testid={testid} className="app-card flex min-w-0 flex-col lg:min-h-[20rem]">
            <h2 className="app-name pb-3 text-[1.75rem]">{title}</h2>
            {!rows ? (
                <div className="space-y-3 border-t border-border pt-3">
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                </div>
            ) : rows.length ? (
                <ul>{rows.map(children)}</ul>
            ) : (
                <div className="border-t border-border pt-4 text-body">{empty}</div>
            )}
            <p className="mt-auto pt-6 text-meta text-muted-foreground">{sees}</p>
        </section>
    );
}

function Person({ row, sub, testid, children }) {
    return (
        <li
            data-testid={testid}
            className="flex min-h-[4.5rem] items-center gap-3.5 border-t border-border py-3"
        >
            <CreatorAvatar creator={{ name: row.name }} size="h-11 w-11" />
            <div className="min-w-0 flex-1">
                <p className="truncate text-body-lg font-semibold">{row.name || "No name"}</p>
                <p className="truncate text-meta text-muted-foreground">{sub}</p>
            </div>
            {children}
        </li>
    );
}

/** The people who run a shoot. Picked on each campaign's own page. */
function Managers({ rows }) {
    return (
        <div data-testid={IDS.page} className="space-y-10">
            <section className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <h1 className={`${TEXT.body} font-medium`}>Team</h1>
                    <span className={`${TEXT.meta} text-muted-foreground`}>
                        Assigned per brand. They see this console scoped to the
                        brands they are on, and no creator contact details. We email
                        them a link to choose their own password.
                    </span>
                </Person>
            )}
        </People>
    );
}

                <form
                    onSubmit={create}
                    data-testid={IDS.create}
                    className={`${PANEL} ${DENSITY.row} flex flex-col gap-2 p-3 md:flex-row md:items-end`}
                >
                    <label className="min-w-0 flex-1">
                        <span className={`${TEXT.meta} block text-muted-foreground`}>Name</span>
                        <Input
                            required
                            data-testid={IDS.name}
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                        />
                    </label>
                    <label className="min-w-0 flex-1">
                        <span className={`${TEXT.meta} block text-muted-foreground`}>Work email</span>
                        <Input
                            required
                            type="email"
                            data-testid={IDS.email}
                            value={form.email}
                            onChange={(e) => setForm({ ...form, email: e.target.value })}
                        />
                    </label>
                    <label className="min-w-0 flex-1">
                        {/* Staff sign in with a password. Creators and brands are
                            WhatsApp-OTP only, which is why there is no self-signup
                            into either staff role. */}
                        <span className={`${TEXT.meta} block text-muted-foreground`}>
                            Password <span className="opacity-60">(optional)</span>
                        </span>
                        <Input
                            placeholder="Empty: they choose it"
                            type="password"
                            minLength={8}
                            data-testid={IDS.password}
                            value={form.password}
                            onChange={(e) => setForm({ ...form, password: e.target.value })}
                        />
                    </label>
                    <label className="min-w-0 flex-1">
                        <span className={`${TEXT.meta} block text-muted-foreground`}>
                            WhatsApp <span className="opacity-60">(optional)</span>
                        </span>
                        <Input
                            data-testid={IDS.phone}
                            value={form.phone}
                            onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        />
                    </label>
                    <Button type="submit" disabled={saving} data-testid={IDS.submit}>
                        {saving ? "Adding…" : "Add"}
                    </Button>
                )}
            </PageHead>

                <DataTable
                    columns={columns}
                    rows={sorted}
                    rowKey={(r) => r.id}
                    rowTestId={(r) => IDS.row(r.id)}
                    sort={sort}
                    onSortChange={(next) => patch({ sort: next })}
                    loading={!rows}
                    scrollRef={scrollRef}
                    testid={TABLE_IDS.root}
                    minWidth="min-w-[56rem]"
                    empty={
                        <ListEmptyState
                            Icon={Users}
                            testid={IDS.empty}
                            emptyTitle="Nobody on the team yet"
                            emptyBody="Add an account above, then put them on a brand from that brand's page."
                        />
                    }
                />
            </section>

            <AddSomeone open={adding} onClose={() => setAdding(false)} onAdded={load} />
            <ChangeBrands member={changing} onClose={() => setChanging(null)} onChanged={load} />
        </div>
    );
}
