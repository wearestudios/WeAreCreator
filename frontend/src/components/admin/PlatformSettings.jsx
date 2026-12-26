// The numbers this operation runs on.
//
// Four groups, all the same kind of thing: an operating decision that depends
// on how many people are working this month, what the accounts team has agreed
// with a client, and how much slack the business has — and a number that needs
// a deploy to change is one that never changes. It gets argued about in a
// meeting and then lived with.
//
// The response targets are their own screen-sized thing and keep their own
// component; the other three are one number each, which is what `NumberSetting`
// is for. Three near-copies of the same form is how they drift apart.
//
// **Admin-only, and deliberately not `CONSOLE_ROLES`.** Somebody whose queue
// is being measured is the wrong person to move the line, and somebody whose
// brand owes us money is the wrong person to set the payment terms.
import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { api } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { ADMIN_SETTINGS as IDS } from "@/constants/testIds";
import SlaSettings from "./SlaSettings";
import Stepper from "./console/Stepper";
import { PageHead } from "./shared";
import { useAdminConsole } from "@/pages/AdminConsole";

/**
 * One stored number, with a way back to what it started as.
 *
 * @param {string} props.field  Which key in the GET/PUT body holds it. The
 *   three endpoints disagree (`days`, `days`, `limit`), so it is named rather
 *   than guessed — a settings form that silently posts the wrong key saves
 *   nothing and says it saved.
 */
function NumberSetting({ settingKey, endpoint, field, label, blurb, bare }) {
    const [data, setData] = useState(null);
    const [value, setValue] = useState("");
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const { data: payload } = await api.get(endpoint);
            setData(payload);
            setValue(String(payload[field]));
        } catch (err) {
            notifyError(err, { fallback: `${label} couldn't load.` });
        }
    }, [endpoint, field, label]);

    useEffect(() => {
        load();
    }, [load]);

    // **The endpoints disagree about shape**, so the bounds are read off both:
    // most send `default`/`min`/`max` for their one number, while the brand
    // wall and the leaderboard carry two numbers each and send `defaults` and
    // `maximum`. Reading only the first shape left those rows with no reset
    // and a ceiling of 10,000.
    const min = data?.min ?? 1;
    const max = data?.max ?? data?.maximum ?? 10000;
    const fallback = data ? data.default ?? data.defaults?.[field] : undefined;
    const changed = data ? String(data[field]) !== String(value).trim() : false;
    const isDefault = data ? fallback == null || String(value) === String(fallback) : true;

    const save = async () => {
        const n = Number(value);
        if (!Number.isInteger(n) || n < min || n > max) {
            notifyError(null, {
                fallback: `${label} must be a whole number between ${min} and ${max}.`,
            });
            return;
        }
        setBusy(true);
        try {
            const { data: saved } = await api.put(endpoint, { [field]: n });
            // Merged, because two of the PUTs answer with the stored numbers
            // and not the bounds — replacing would drop the default the reset
            // button reads.
            setData((prev) => ({ ...prev, ...saved }));
            setValue(String(saved[field]));
            notifySuccess(`${label} updated`);
        } catch (err) {
            notifyError(err, { fallback: "That couldn't be saved." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            data-testid={IDS.group(settingKey)}
            className={
                bare
                    ? "border-t border-border py-4 first:border-t-0"
                    : "app-card flex-1"
            }
        >
            {/* The words are here from the first paint; only the number waits,
                in a box that is already its size. */}
            <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                    <p className="text-body font-medium">{label}</p>
                    <p className="text-meta text-muted-foreground">{blurb}</p>
                </div>
                <Stepper
                    label={label}
                    value={value}
                    onChange={setValue}
                    min={min}
                    max={max}
                    disabled={!data}
                    testid={IDS.input(settingKey)}
                />
            </div>
            {(changed || busy) && (
                <div className="mt-3 flex justify-end gap-2">
                    {!isDefault && (
                        <Button variant="ghost" onClick={() => setValue(String(fallback))}>
                            Back to {fallback}
                        </Button>
                    )}
                    <Button
                        onClick={save}
                        disabled={busy}
                        data-testid={IDS.save(settingKey)}
                        className="bg-foreground text-background hover:bg-foreground/90"
                    >
                        {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                        Save
                    </Button>
                </div>
            )}
        </div>
    );
}

export default function PlatformSettings() {
    const { feePercent } = useAdminConsole();
    return (
        <div data-testid={IDS.page}>
            <PageHead title="Rates, limits and deadlines" />

            <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
                <div className="flex flex-col gap-3">
                    {/* Two money windows, side by side on purpose. This one is
                        how long *we* take to pay a creator; the next is how
                        long a brand has to pay *us*. Editing the wrong one is
                        the mistake, and seeing both is what stops it. */}
                    <NumberSetting
                        settingKey="creator-payout"
                        endpoint="/admin/settings/creator-payout"
                        field="days"
                        label="Pay creators within"
                        blurb="Days after approval. Existing agreements keep their own date."
                    />
                    <NumberSetting
                        settingKey="payment-terms"
                        endpoint="/admin/settings/payment-terms"
                        field="days"
                        label="Brands pay us within"
                        blurb="Days after the invoice. Invoices already sent keep their date."
                    />
                    <NumberSetting
                        settingKey="reschedule-limit"
                        endpoint="/admin/settings/reschedule-limit"
                        field="limit"
                        label="Reschedules allowed per creator"
                        blurb="After that, they must contact us"
                    />
                    <NumberSetting
                        settingKey="verification-validity"
                        endpoint="/admin/settings/verification-validity"
                        field="days"
                        label="Confirm account details every"
                        blurb="Days. Work already under way is not affected."
                    />
                    <NumberSetting
                        settingKey="trusted-brands"
                        endpoint="/admin/settings/trusted-brands"
                        field="approvals"
                        label="Approvals before a brand publishes automatically"
                        blurb="With none returned"
                    />
                    <NumberSetting
                        settingKey="large-campaign"
                        endpoint="/admin/settings/large-campaign"
                        field="creators"
                        label="WeAre manages campaigns with more than"
                        blurb="Creators"
                    />
                </div>

                <div className="flex flex-col gap-4">
                    <div className="app-card flex min-h-[15rem] flex-col justify-between">
                        <p className="text-body font-medium">Standard commission</p>
                        <div>
                            <p className="app-figure text-[1.75rem] leading-none">{feePercent}%</p>
                            <p className="mt-2 text-body">on top of creator fees</p>
                        </div>
                    </div>

                    {/* Under the first number the row is missing from the home
                        page, never short. */}
                    <div className="app-card">
                        <h2 className="app-name text-[1.375rem]">On the website</h2>
                        <div className="mt-2">
                            <NumberSetting
                                bare
                                settingKey="brand-wall-minimum"
                                endpoint="/admin/settings/brand-wall"
                                field="minimum"
                                label="Show brand logos from"
                                blurb="Brands that have given permission"
                            />
                            <NumberSetting
                                bare
                                settingKey="brand-wall-size"
                                endpoint="/admin/settings/brand-wall"
                                field="size"
                                label="Maximum logos"
                                blurb="Shown at one time"
                            />
                            <NumberSetting
                                bare
                                settingKey="leaderboard-minimum"
                                endpoint="/admin/settings/leaderboard"
                                field="minimum"
                                label="Show creators from"
                                blurb="Creators who have given permission"
                            />
                            <NumberSetting
                                bare
                                settingKey="leaderboard-size"
                                endpoint="/admin/settings/leaderboard"
                                field="size"
                                label="Maximum creators"
                                blurb="At one time"
                            />
                        </div>
                        <Button asChild variant="outline" className="mt-2 w-full">
                            <Link to="/admin/brands">Choose which brands show</Link>
                        </Button>
                    </div>
                </div>
            </div>

            <SlaSettings />
        </div>
    );
}
