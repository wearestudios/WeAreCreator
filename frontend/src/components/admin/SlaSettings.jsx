// What "too long" means, and who gets to say.
//
// **These are operating decisions, not constants.** How long a creator should
// wait for a verification decision depends on how many people are working the
// queue this month, and a target that needs a deploy to change is one that
// never changes — it gets argued about in a meeting and then lived with. So
// they are stored settings with an editor, and the defaults in the code are
// what a fresh install runs on rather than what it is stuck with.
//
// **Admin-only, deliberately, and not `CONSOLE_ROLES`.** An SLA is the
// standard a queue is measured against, and somebody whose queue is being
// measured is the wrong person to be able to move the line. The server holds
// that; this screen simply is not in a scoped console's navigation.
import React, { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { ADMIN_SLA as IDS } from "@/constants/testIds";
import { TimeAgo } from "./console/format";
import Stepper from "./console/Stepper";

/** Hours, said the way somebody thinks about them. */
const inWords = (hours) => {
    if (!hours && hours !== 0) return "";
    if (hours < 48) return `${hours} hours`;
    const days = hours / 24;
    return Number.isInteger(days) ? `${days} days` : `${hours} hours`;
};

// The server's names for these are the ones the alerts use. These say the wait
// the way somebody setting it would.
const WORDS = {
    creator_verification: "Review a new creator",
    brand_verification: "Review a new brand",
    campaign_review: "Review a new campaign",
    application_response: "Respond to an application",
    commercial_agreement: "Agree a fee",
    slot_booking: "Creator books a time",
    draft_review: "Review a draft",
    content_submission: "Creator submits content after the shoot",
    payment: "Pay for approved work",
};

export default function SlaSettings() {
    const [data, setData] = useState(null);
    const [form, setForm] = useState({});
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data: payload } = await api.get("/admin/settings/sla");
            setData(payload);
            setForm(
                Object.fromEntries(
                    Object.entries(payload.targets).map(([k, v]) => [k, String(v)])
                )
            );
        } catch (err) {
            notifyError(err, { fallback: "The SLA settings couldn't load." });
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // The heading is not something this page has to fetch, so it does not wait.
    const header = (
        <div>
            <h2 className="app-name text-[1.75rem]">Reminders and deadlines</h2>
            <p className="text-meta text-muted-foreground">
                After this time we send a reminder and mark the item overdue.
            </p>
        </div>
    );

    if (!data) {
        return (
            <div data-testid={IDS.page} className="mt-8 space-y-4">
                {header}
                <div className="app-card h-64 animate-pulse" />
            </div>
        );
    }

    const { defaults, labels, limits } = data;

    // What is actually different from what is stored. Sending the whole map
    // every time would write nine overrides the moment somebody changes one,
    // and then "back to default" would have nothing left to mean.
    const changed = Object.keys(form).filter(
        (key) => String(data.targets[key]) !== String(form[key]).trim()
    );

    const save = async () => {
        const targets = {};
        for (const key of changed) {
            const value = Number(form[key]);
            if (!Number.isInteger(value) || value < limits.min_hours || value > limits.max_hours) {
                notifyError(null, {
                    fallback: `${labels[key].label} must be a whole number of hours between ${limits.min_hours} and ${limits.max_hours}.`,
                });
                return;
            }
            targets[key] = value;
        }
        setBusy(true);
        try {
            const { data: saved } = await api.put("/admin/settings/sla", { targets });
            setData(saved);
            setForm(
                Object.fromEntries(
                    Object.entries(saved.targets).map(([k, v]) => [k, String(v)])
                )
            );
            notifySuccess("Targets updated");
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be saved." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid={IDS.page} className="mt-8 space-y-4">
            <div className="flex min-h-[2.75rem] flex-wrap items-end justify-between gap-3">
                {header}
                {changed.length > 0 && (
                    <Button
                        onClick={save}
                        disabled={busy}
                        data-testid={IDS.save}
                        className="bg-foreground text-background hover:bg-foreground/90"
                    >
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Save {changed.length} change{changed.length === 1 ? "" : "s"}
                    </Button>
                )}
            </div>

            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {Object.keys(defaults).map((key) => {
                    const label = WORDS[key] || labels[key]?.label || key;
                    const isDefault = String(form[key]) === String(defaults[key]);
                    return (
                        <li
                            key={key}
                            data-testid={IDS.row(key)}
                            title={labels[key]?.blurb}
                            className="app-card flex items-center gap-3"
                        >
                            <div className="min-w-0 flex-1">
                                <p className="text-body font-medium">{label}</p>
                                <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
                                    {inWords(Number(form[key]))}
                                    {!isDefault && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setForm((f) => ({
                                                    ...f,
                                                    [key]: String(defaults[key]),
                                                }))
                                            }
                                            data-testid={IDS.reset(key)}
                                            title={`Reset to ${inWords(defaults[key])}`}
                                            className="rounded-sm p-1 hover:text-foreground"
                                        >
                                            <RotateCcw className="h-3.5 w-3.5" />
                                            <span className="sr-only">Reset to default</span>
                                        </button>
                                    )}
                                </p>
                            </div>
                            <Stepper
                                label={`${label}, hours`}
                                value={form[key] ?? ""}
                                onChange={(v) => setForm((f) => ({ ...f, [key]: v }))}
                                min={limits.min_hours}
                                max={limits.max_hours}
                                step={12}
                                testid={IDS.input(key)}
                            />
                        </li>
                    );
                })}
            </ul>

            {data.updated_at && (
                <p className="text-meta text-muted-foreground">
                    Last changed by {data.updated_by_name || "somebody"}{" "}
                    <TimeAgo iso={data.updated_at} />
                </p>
            )}
        </div>
    );
}
