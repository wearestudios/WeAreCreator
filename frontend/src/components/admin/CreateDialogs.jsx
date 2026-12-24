// Creating a record from the console.
//
// **We are the operator as well as the platform.** Some campaigns are ours to
// run for our own clients, some briefs are barter, and some brands and
// creators arrive through a conversation rather than a signup form. Until
// these existed there was no way in: an admin could review,
// edit, publish and close, but the record itself had to be created by the
// person it belonged to — so an internal client had to be walked through a
// signup screen for an account nobody would ever log into.
//
// Dialogs rather than pages, because each is opened from the list the new row
// lands in. Posting a campaign is a page of its own, in `NewCampaign.jsx`.
//
// Admin-only, and the server holds it: minting a *verified* brand or creator
// is a statement about a check that happened, and a scoped console could
// otherwise create the brand it then gets assigned to.
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api, formatApiError } from "@/lib/api";
import { notifySuccess } from "@/lib/feedback";
import { CATEGORY_OPTIONS } from "@/lib/categories";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ADMIN_CREATE as IDS } from "@/constants/testIds";
import { FIELD, FieldCard } from "@/components/admin/console/FieldCard";
import { SelectCard } from "@/components/admin/console/SelectCard";

/**
 * The shell both share: a title, a body, one primary action, and the
 * server's own refusal rendered where it can be read rather than as a toast
 * that has scrolled away by the time somebody looks up.
 */
function CreateShell({
    open,
    onOpenChange,
    title,
    blurb,
    testid,
    onSubmit,
    submitLabel,
    children,
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (open) setError("");
    }, [open]);

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            await onSubmit();
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            {/* The shared dialog primitive grains itself and is on nineteen
                other surfaces, so the grain comes off here rather than there.
                `!` because the two utilities sit in the same layer and class
                order does not decide it — measured, the plain form lost. */}
            <DialogContent
                data-testid={testid}
                className="max-h-[90vh] overflow-y-auto rounded-[1.875rem] border border-border bg-card p-6 ![background-image:none] sm:max-w-2xl md:p-8"
            >
                <DialogHeader className="text-left">
                    <DialogTitle className="app-name text-[1.75rem]">{title}</DialogTitle>
                    {blurb ? (
                        <DialogDescription className="text-body text-muted-foreground">
                            {blurb}
                        </DialogDescription>
                    ) : null}
                </DialogHeader>

                <form onSubmit={submit} className="space-y-3">
                    {children}
                    {error ? (
                        <p
                            data-testid={IDS.error}
                            className="rounded-md bg-state-rejected-wash px-4 py-3 text-body text-state-rejected"
                        >
                            {error}
                        </p>
                    ) : null}
                    <DialogFooter className="gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-12 rounded-pill px-6 text-body"
                            data-testid={IDS.cancel}
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={busy}
                            data-testid={IDS.submit}
                            className="h-12 rounded-pill px-6 text-body font-semibold"
                        >
                            {busy ? "Adding…" : submitLabel}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

// ---------------------------------------------------------------------------
// A brand
// ---------------------------------------------------------------------------

const BLANK_BRAND = {
    business_name: "",
    manager_name: "",
    manager_phone: "",
    manager_email: "",
    manager_designation: "",
    category: "",
    city: "",
};

export function CreateBrandDialog({ open, onOpenChange, onCreated }) {
    const [form, setForm] = useState(BLANK_BRAND);
    const navigate = useNavigate();
    useEffect(() => {
        if (open) setForm(BLANK_BRAND);
    }, [open]);

    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

    return (
        <CreateShell
            open={open}
            onOpenChange={onOpenChange}
            testid={IDS.brandDialog}
            title="New brand"
            // Said plainly, because it is the consequential part: this is not a
            // way around verification, it is the record of one.
            blurb="This marks the brand as checked, so only add one you have checked yourself."
            submitLabel="Add brand"
            onSubmit={async () => {
                const body = Object.fromEntries(
                    Object.entries(form).map(([k, v]) => [k, v.trim() || null]),
                );
                const { data } = await api.post("/admin/brands", body);
                notifySuccess(`${data.business_name} added`);
                onOpenChange(false);
                onCreated?.(data);
                navigate(`/admin/brands/${data.user_id}`);
            }}
        >
            <FieldCard label="Business name">
                <input
                    required
                    data-testid={IDS.brandName}
                    value={form.business_name}
                    onChange={set("business_name")}
                    className={FIELD}
                />
            </FieldCard>
            <div className="grid gap-3 sm:grid-cols-2">
                <FieldCard label="Contact person">
                    <input
                        required
                        data-testid={IDS.brandManager}
                        value={form.manager_name}
                        onChange={set("manager_name")}
                        className={FIELD}
                    />
                </FieldCard>
                <FieldCard label="Their job title">
                    <input
                        data-testid={IDS.brandDesignation}
                        value={form.manager_designation}
                        onChange={set("manager_designation")}
                        className={FIELD}
                    />
                </FieldCard>
                <FieldCard label="WhatsApp" hint="They sign in with this.">
                    <input
                        required
                        placeholder="+919876543210"
                        data-testid={IDS.brandPhone}
                        value={form.manager_phone}
                        onChange={set("manager_phone")}
                        className={FIELD}
                    />
                </FieldCard>
                <FieldCard label="Work email">
                    <input
                        type="email"
                        data-testid={IDS.brandEmail}
                        value={form.manager_email}
                        onChange={set("manager_email")}
                        className={FIELD}
                    />
                </FieldCard>
                <SelectCard
                    label="Type of business"
                    placeholder="Choose"
                    value={form.category}
                    onChange={(category) => setForm((f) => ({ ...f, category }))}
                    options={CATEGORY_OPTIONS}
                    testid={IDS.brandCategory}
                />
                <FieldCard label="City">
                    <input
                        placeholder="Bengaluru"
                        data-testid={IDS.brandCity}
                        value={form.city}
                        onChange={set("city")}
                        className={FIELD}
                    />
                </FieldCard>
            </div>
        </CreateShell>
    );
}

// ---------------------------------------------------------------------------
// A creator
// ---------------------------------------------------------------------------

const BLANK_CREATOR = { name: "", phone: "", instagram_handle: "", city: "" };

export function CreateCreatorDialog({ open, onOpenChange, onCreated }) {
    const [form, setForm] = useState(BLANK_CREATOR);
    const navigate = useNavigate();
    useEffect(() => {
        if (open) setForm(BLANK_CREATOR);
    }, [open]);

    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

    return (
        <CreateShell
            open={open}
            onOpenChange={onOpenChange}
            testid={IDS.creatorDialog}
            title="New creator"
            // The rest of the profile is theirs to fill in. Saying so here is
            // what stops somebody typing a follower count they half-remember.
            blurb="This marks them as checked. They fill in the rest of their profile themselves."
            submitLabel="Add creator"
            onSubmit={async () => {
                const body = Object.fromEntries(
                    Object.entries(form).map(([k, v]) => [k, v.trim() || null]),
                );
                const { data } = await api.post("/admin/creators", body);
                notifySuccess(`${data.name} added`);
                onOpenChange(false);
                onCreated?.(data);
                navigate(`/admin/creators/${data.user_id}`);
            }}
        >
            <div className="grid gap-3 sm:grid-cols-2">
                <FieldCard label="Name">
                    <input
                        required
                        data-testid={IDS.creatorName}
                        value={form.name}
                        onChange={set("name")}
                        className={FIELD}
                    />
                </FieldCard>
                <FieldCard label="WhatsApp" hint="They sign in with this.">
                    <input
                        required
                        placeholder="+919876543210"
                        data-testid={IDS.creatorPhone}
                        value={form.phone}
                        onChange={set("phone")}
                        className={FIELD}
                    />
                </FieldCard>
                <FieldCard label="Instagram handle">
                    <input
                        placeholder="asha.eats"
                        data-testid={IDS.creatorHandle}
                        value={form.instagram_handle}
                        onChange={set("instagram_handle")}
                        className={FIELD}
                    />
                </FieldCard>
                <FieldCard label="City">
                    <input
                        placeholder="Bengaluru"
                        data-testid={IDS.creatorCity}
                        value={form.city}
                        onChange={set("city")}
                        className={FIELD}
                    />
                </FieldCard>
            </div>
        </CreateShell>
    );
}
