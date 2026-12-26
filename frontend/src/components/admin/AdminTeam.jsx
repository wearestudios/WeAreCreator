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

import BoxField, { ChoiceCard } from "./console/BoxField";
import { StaffAccessTag, StaffMenu, announceInvite } from "./StaffAccess";
import { CreatorAvatar, PageHead } from "./shared";

const BLANK = { name: "", email: "", password: "", phone: "" };

const SEES = {
    manager: "Can see creators' phone numbers on the campaigns they manage.",
    team: "Can see only the brands assigned to them.",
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
                <DialogTitle className="app-name text-[1.375rem]">
                    {account.name} can sign in
                </DialogTitle>
                <DialogDescription className="text-body text-muted-foreground">
                    Send them this password now. It will not be shown again.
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
    // Off is the ordinary way: they are emailed a link and pick their own.
    const [typing, setTyping] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [issued, setIssued] = useState(null);

    // The password goes with the window, not into the next one.
    const close = () => {
        setForm(BLANK);
        setMade(false);
        setTyping(false);
        setError("");
        setIssued(null);
        onClose();
    };

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const body = {
            ...form,
            phone: form.phone || null,
            password: form.password || null,
        };
        try {
            const { data: account } =
                role === "manager"
                    ? await api.post("/admin/managers", body)
                    : await api.post("/admin/team", { ...body, brand_ids: [] });
            onAdded();
            if (made) {
                setIssued({ account, password: form.password });
                setForm(BLANK);
            } else if (account.invite_email) {
                announceInvite(account.invite_email, account.email);
                close();
            } else {
                notifySuccess(`${account.name} can sign in now`);
                close();
            }
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setBusy(false);
        }
    };

    const ids = role === "manager" ? MANAGER_IDS : IDS;
    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

    return (
        <Dialog open={open} onOpenChange={(o) => !o && close()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
                {issued ? (
                    <IssuedPassword {...issued} onDismiss={close} />
                ) : (
                    <form onSubmit={submit} data-testid={ids.create} className="space-y-3">
                        <DialogHeader className="text-left">
                            <DialogTitle className="app-name text-[1.375rem]">
                                Add team member
                            </DialogTitle>
                            <DialogDescription className="text-body text-muted-foreground">
                                {typing
                                    ? "You set the password and send it to them."
                                    : "We email them a link to set their own password."}
                            </DialogDescription>
                        </DialogHeader>
                        <div
                            role="radiogroup"
                            aria-label="Role"
                            className="grid gap-3 sm:grid-cols-2"
                        >
                            <ChoiceCard
                                name="Campaign manager"
                                sub={SEES.manager}
                                on={role === "manager"}
                                onPick={() => setRole("manager")}
                            />
                            <ChoiceCard
                                name="Brand team"
                                sub={SEES.team}
                                on={role === "team"}
                                onPick={() => setRole("team")}
                            />
                        </div>
                        <BoxField
                            label="Name"
                            required
                            value={form.name}
                            onChange={set("name")}
                            data-testid={ids.name}
                        />
                        <BoxField
                            label="Work email"
                            required
                            type="email"
                            value={form.email}
                            onChange={set("email")}
                            data-testid={ids.email}
                        />
                        <BoxField
                            label="WhatsApp"
                            hint="Optional"
                            value={form.phone}
                            onChange={set("phone")}
                            data-testid={ids.phone}
                        />
                        {typing ? (
                            <div className="flex items-stretch gap-3">
                                <BoxField
                                    className="flex-1"
                                    label="Password"
                                    hint="At least 8 characters"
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
                                    Generate password
                                </Button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setTyping(true)}
                                data-testid={MANAGER_IDS.typePassword}
                                className="min-h-[2.75rem] rounded-sm px-1 text-body font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                Set a password myself
                            </button>
                        )}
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
                    </form>
                )}
            </DialogContent>
        </Dialog>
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
            if (on) await api.delete(`/admin/brands/${id}/team/${member.id}`);
            else await api.post(`/admin/brands/${id}/team`, { user_id: member.id });
            setMine((m) => (on ? m.filter((x) => x !== id) : [...m, id]));
            onChanged();
        } catch (err) {
            notifyError(err, { fallback: "The change couldn't be saved." });
        } finally {
            setBusy(null);
        }
    };

    return (
        <Dialog open={Boolean(member)} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
                <DialogHeader className="text-left">
                    <DialogTitle className="app-name text-[1.375rem]">
                        {member?.name}'s brands
                    </DialogTitle>
                    <DialogDescription className="text-body text-muted-foreground">
                        Select a brand to assign or remove it.
                    </DialogDescription>
                </DialogHeader>
                {!brands ? (
                    <Skeleton className="h-48 rounded-lg" />
                ) : (
                    <ul>
                        {brands.map((b) => {
                            const on = mine.includes(b.user_id);
                            return (
                                <li key={b.user_id} className="border-t border-border">
                                    <button
                                        type="button"
                                        role="checkbox"
                                        aria-checked={on}
                                        disabled={busy === b.user_id}
                                        onClick={() => flip(b)}
                                        className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 text-left text-body-lg font-medium disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <span className="truncate">{b.business_name}</span>
                                        <span
                                            className={`flex h-7 w-7 flex-none items-center justify-center rounded-full ${
                                                on
                                                    ? "bg-foreground text-background"
                                                    : "border border-border"
                                            }`}
                                        >
                                            {on && <Check className="h-4 w-4" />}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </DialogContent>
        </Dialog>
    );
}

function People({ title, sees, rows, empty, testid, children }) {
    return (
        <section data-testid={testid} className="app-card flex min-w-0 flex-col lg:min-h-[20rem]">
            <h2 className="app-name pb-3 text-[1.375rem]">{title}</h2>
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
            className="flex min-h-[4.5rem] items-center gap-3 border-t border-border py-3"
        >
            <CreatorAvatar creator={{ name: row.name }} size="h-11 w-11" />
            <div className="min-w-0 flex-1">
                <p className="truncate text-body-lg font-semibold">{row.name || "No name"}</p>
                <p className="truncate text-meta text-muted-foreground">{sub}</p>
                <StaffAccessTag row={row} />
            </div>
            {children}
        </li>
    );
}

/** The people who run a shoot. Picked on each campaign's own page. */
function Managers({ rows, onChanged }) {
    return (
        <People
            testid={MANAGER_IDS.section}
            title="Campaign managers"
            sees={SEES.manager}
            rows={rows}
            empty={
                <p data-testid={MANAGER_IDS.empty}>
                    No campaign managers yet. A campaign needs a manager before creators can be checked in.
                </p>
            }
        >
            {(r) => (
                <Person key={r.id} row={r} sub={r.email} testid={MANAGER_IDS.row(r.id)}>
                    <span
                        title={`${r.active_campaigns || 0} active`}
                        className="app-figure text-[1.375rem]"
                    >
                        {r.active_campaigns || 0}
                        <span className="sr-only"> campaigns running</span>
                    </span>
                    <StaffMenu row={r} onDone={onChanged} />
                </Person>
            )}
        </People>
    );
}

const byName = (rows) => [...rows].sort((a, b) => (a.name || "").localeCompare(b.name || ""));

export default function AdminTeam({ allAccess = true }) {
    const [team, setTeam] = useState(null);
    const [managers, setManagers] = useState(null);
    const [adding, setAdding] = useState(false);
    const [changing, setChanging] = useState(null);

    const load = useCallback(async () => {
        const read = async (path, put) => {
            try {
                const { data } = await api.get(path);
                put(byName(data));
            } catch (err) {
                notifyError(err, { fallback: "The team couldn't load." });
                put([]);
            }
        };
        await Promise.all([read("/admin/team", setTeam), read("/admin/managers", setManagers)]);
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    return (
        <div data-testid={IDS.page}>
            <PageHead title="Team">
                {allAccess && (
                    <Button
                        variant="outline"
                        onClick={() => setAdding(true)}
                        className="col-span-full h-12 px-6"
                    >
                        <Plus className="mr-2 h-4 w-4" />
                        Add someone
                    </Button>
                )}
            </PageHead>

            <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
                {/* Admin-only, because making a manager is. */}
                {allAccess && <Managers rows={managers} onChanged={load} />}

                <People
                    title="Brand team"
                    sees={SEES.team}
                    rows={team}
                    empty={<p data-testid={IDS.empty}>No team members yet.</p>}
                >
                    {(r) => (
                        <Person
                            key={r.id}
                            row={r}
                            testid={IDS.row(r.id)}
                            sub={
                                (r.brands || []).map((b) => b.business_name).join(", ") ||
                                "No brands assigned"
                            }
                        >
                            {allAccess && (
                                <StaffMenu
                                    row={r}
                                    onDone={load}
                                    onChangeBrands={() => setChanging(r)}
                                />
                            )}
                        </Person>
                    )}
                </People>
            </div>

            <AddSomeone open={adding} onClose={() => setAdding(false)} onAdded={load} />
            <ChangeBrands member={changing} onClose={() => setChanging(null)} onChanged={load} />
        </div>
    );
}
