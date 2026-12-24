// Posting a campaign from the console: one page, with the campaign itself
// drawn beside the form as it is filled in.
//
// It goes live without a review, because we are the reviewer, and the WeAre
// team runs it. **A brand's name is enough**: most of what we post ourselves
// is for a client who will never sign in, so a name nobody has heard of makes
// a record of ours and a name we know picks the account.
//
// Everything the server asks for is on the screen. The rest (draft review,
// usage rights, the manager) is edited on the campaign's own page a moment
// later, and comes across by itself when a campaign is started from an old one.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ImagePlus, Plus, Sparkles, X } from "lucide-react";
import { toast } from "sonner";

import { api, formatApiError } from "@/lib/api";
import { DRAFT_FIELDS, planDraft } from "@/lib/briefDraft";
import { CATEGORY_OPTIONS } from "@/lib/categories";
import { ALL_COMPENSATION_OPTIONS, formatInr } from "@/lib/compensation";
import { DELIVERABLE_TYPES, MAX_DELIVERABLE_QUANTITY } from "@/lib/deliverables";
import { notifySuccess } from "@/lib/feedback";
import { formatDate, fromLocalInput, todayKey } from "@/lib/time";
import BriefDetailsEditor, {
    emptyBriefDetails,
    fromBriefDetails,
    toBriefDetails,
} from "@/components/campaign/BriefDetailsEditor";
import { fromDeliverableItems, toDeliverableItems } from "@/components/DeliverablePicker";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import Stepper from "@/components/admin/console/Stepper";
import { FOCUS } from "@/components/admin/console/tokens";
import { FilterSelect, PageHead } from "@/components/admin/shared";
import { ADMIN_CREATE as IDS } from "@/constants/testIds";

const BLANK = {
    brand: "",
    title: "",
    brief: "",
    campaign_type: "launch",
    event_date: "",
    event_time: "",
    start_date: "",
    end_date: "",
    compensation_type: "fixed",
    budget_per_creator: "",
    barter_description: "",
    creators_needed: "1",
    deliverable_items: { reel: 1 },
    category: "fnb",
    area: "",
    city: "Bengaluru",
    venue_address: "",
    ...emptyBriefDetails(),
};

const KINDS = [
    { value: "launch", label: "Launch", line: "One evening, everyone together" },
    { value: "group_event", label: "Group event", line: "A few sittings" },
    { value: "personal_table", label: "Personal table", line: "Creators pick a time" },
];

const FORMAT_LABELS = {
    ...DELIVERABLE_TYPES,
    reel: "Reels",
    story: "Stories",
    static_post: "Posts",
    youtube_short: "Shorts",
    video: "Videos",
};

const FEE_LABEL = {
    fixed: "Fee for each creator",
    negotiated: "Guide fee for each creator",
    travel: "Travel money for each creator",
};

// The settings an old campaign carries that have no box here. They come across
// as they were, so "again, like that one" does not quietly mean something less.
const CARRIED = [
    "required_disclosure",
    "requires_draft_approval",
    "draft_review_days",
    "revisions_included",
];

const FIELD =
    "w-full min-w-0 border-0 bg-transparent p-0 text-body-lg font-medium text-foreground outline-none focus-visible:!outline-none sm:text-[1.125rem] placeholder:font-normal placeholder:text-muted-foreground";
const CARD =
    "block min-w-0 rounded-xl border border-border bg-card px-4 py-3.5 sm:px-5 transition-colors duration-150 focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground";

/** A small label over its value, on a card that is one big target. */
const FieldCard = ({ label, className = "", children }) => (
    <label className={`${CARD} ${className}`}>
        <span className="block text-meta text-muted-foreground">{label}</span>
        <span className="mt-0.5 block">{children}</span>
    </label>
);

/** The same card around a Radix select, which is a button and not an input. */
const SelectCard = ({ label, value, onChange, options, placeholder, testid, className = "" }) => (
    <div className={`${CARD} ${className}`}>
        <span aria-hidden className="block text-meta text-muted-foreground">
            {label}
        </span>
        <Select value={value} onValueChange={onChange}>
            <SelectTrigger
                aria-label={label}
                data-testid={testid}
                className="mt-0.5 h-auto border-0 bg-transparent p-0 text-[1.125rem] font-medium md:text-[1.125rem] focus:ring-0 focus:ring-offset-0"
            >
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent className="max-h-72 rounded-md border-border bg-card">
                {options.map((o) => (
                    <SelectItem key={o.value} value={o.value} className="text-body">
                        {o.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    </div>
);

const StepCard = ({ label, children }) => (
    <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-card py-2.5 pl-5 pr-3">
        <span className="min-w-0 text-body font-medium">{label}</span>
        {children}
    </div>
);

/** A `yyyy-mm-dd` from a date input, as the instant the server stores. */
const asInstant = (value) => (value ? new Date(value).toISOString() : null);

/**
 * What the brand box means: an account we have, or a name we don't.
 *
 * Two brands can share a name, so those are listed with their reference and
 * the plain name on its own is not enough to pick between them.
 */
export function readBrand(typed, brands) {
    const text = String(typed || "").trim();
    if (!text) return { id: null, name: "", brand: null };
    const wanted = text.toLowerCase();
    const matches = brands.filter((b) => brandOption(b, brands).toLowerCase() === wanted);
    if (matches.length === 1)
        return { id: matches[0].user_id, name: matches[0].business_name, brand: matches[0] };
    const clash = brands.filter((b) => (b.business_name || "").trim().toLowerCase() === wanted);
    return { id: null, name: text, brand: null, ambiguous: clash.length > 1 };
}

export function brandOption(b, brands) {
    const name = (b.business_name || "").trim();
    const twins = brands.filter(
        (x) => (x.business_name || "").trim().toLowerCase() === name.toLowerCase(),
    );
    return twins.length > 1 ? `${name} (${b.reference})` : name;
}

/** What still has to be filled in, in the words on the cards. */
export function whatIsMissing(form, brand, sittings) {
    const out = [];
    if (!form.title.trim()) out.push("a name");
    if (!brand.name) out.push("the brand");
    if (form.campaign_type === "personal_table") {
        if (!form.start_date || !form.end_date) out.push("the first and last day");
    } else {
        if (!form.event_date) out.push("the day");
        if (form.campaign_type === "launch" && !form.event_time) out.push("the start time");
        if (form.campaign_type === "group_event" && sittings.some((s) => !s.time))
            out.push("a time for every sitting");
    }
    if (!form.compensation_type) out.push("how it pays");
    else if (form.compensation_type === "barter") {
        if (!form.barter_description.trim()) out.push("what creators get");
    } else if (!(Number(form.budget_per_creator) > 0)) {
        out.push(form.compensation_type === "travel" ? "the travel money" : "the fee");
    }
    if (!toDeliverableItems(form.deliverable_items).length) out.push("what creators make");
    if (!form.brief.trim()) out.push("the brief");
    if (!form.area.trim()) out.push("the neighbourhood");
    return out;
}

/** The body the server takes. The form's own shape stops here. */
export function toPayload({ form, brand, sittings, carried, status }) {
    const isTable = form.campaign_type === "personal_table";
    const at = (time) => fromLocalInput(`${form.event_date}T${time}`);
    const seats = Number(form.creators_needed || 1);
    return {
        ...carried,
        // One or the other, never both: an account by id, or a client by name
        // with no account behind it.
        ...(brand.id ? { brand_id: brand.id } : { brand_name: brand.name }),
        title: form.title.trim(),
        brief: form.brief.trim(),
        deliverable_items: toDeliverableItems(form.deliverable_items),
        // Whatever was typed, even on barter: a barter brief keeps its budget,
        // so that switching it back to cash is not lossy.
        budget_per_creator: Number(form.budget_per_creator || 0),
        compensation_type: form.compensation_type,
        ...(form.compensation_type === "barter"
            ? { barter_description: form.barter_description.trim() }
            : {}),
        category: form.category,
        area: form.area.trim(),
        city: form.city.trim() || "Bengaluru",
        ...(form.venue_address.trim() ? { venue_address: form.venue_address.trim() } : {}),
        creators_needed: seats,
        campaign_type: form.campaign_type,
        ...toBriefDetails(form),
        // The server refuses the dates that do not belong to the type, so they
        // are left out rather than sent empty.
        ...(isTable
            ? { start_date: asInstant(form.start_date), end_date: asInstant(form.end_date) }
            : {
                  event_date: at(
                      form.campaign_type === "launch" ? form.event_time : firstTime(sittings),
                  ),
                  ...(form.campaign_type === "group_event"
                      ? {
                            sittings: sittings.map((s) => ({
                                starts_at: at(s.time),
                                // One sitting is everybody; several each say.
                                capacity: sittings.length === 1 ? seats : Number(s.capacity || 1),
                            })),
                        }
                      : {}),
              }),
        status,
    };
}

const firstTime = (sittings) => sittings.map((s) => s.time).sort()[0];

/** An old campaign as a new form. Its dates are the one thing left behind. */
export function fromOldCampaign(c) {
    const carried = Object.fromEntries(CARRIED.filter((k) => c[k] != null).map((k) => [k, c[k]]));
    if (c.usage?.kind) {
        carried.usage_rights = c.usage.kind;
        if (c.usage.duration_days) carried.usage_duration_days = c.usage.duration_days;
    }
    if (c.travel?.stated) {
        carried.travel_allowance = Boolean(c.travel.covered);
        if (c.travel.covered && c.travel.amount) carried.travel_allowance_amount = c.travel.amount;
    }
    return {
        carried,
        form: {
            ...BLANK,
            brand: c.brand_name || "",
            title: c.title || "",
            brief: c.brief || "",
            campaign_type: c.campaign_type || BLANK.campaign_type,
            compensation_type: c.compensation_type || "fixed",
            budget_per_creator: c.budget_per_creator ? String(c.budget_per_creator) : "",
            barter_description: c.barter_description || "",
            creators_needed: String(c.creators_needed || 1),
            deliverable_items: fromDeliverableItems(c.deliverable_items),
            category: c.category || BLANK.category,
            area: c.area || "",
            city: c.city || BLANK.city,
            venue_address: c.venue_address || "",
            ...fromBriefDetails(c.brief_details),
        },
    };
}

const words = (list) =>
    list.length < 2
        ? list.join("")
        : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

function totalLine(form) {
    const n = Number(form.creators_needed || 0);
    const each = Number(form.budget_per_creator || 0);
    if (form.compensation_type === "barter" || !(n > 0) || !(each > 0)) return "";
    const total = formatInr(n * each);
    const who = `${n} creator${n === 1 ? "" : "s"}`;
    if (form.compensation_type === "negotiated")
        return `About ${total} for ${who}, once each fee is agreed.`;
    if (form.compensation_type === "travel") return `${total} in travel money for ${who}.`;
    return `The total is ${total} for ${who}.`;
}

export default function NewCampaign({ onCreated }) {
    const navigate = useNavigate();
    const [form, setForm] = useState(BLANK);
    const [sittings, setSittings] = useState([{ time: "", capacity: "1" }]);
    const [carried, setCarried] = useState({});
    const [brands, setBrands] = useState([]);
    const [old, setOld] = useState([]);
    const [from, setFrom] = useState("");
    const [photo, setPhoto] = useState(null);
    const [busy, setBusy] = useState("");
    const [asked, setAsked] = useState(false);

    // The one-line filler: offered only while the server says it can.
    const [writer, setWriter] = useState(null);
    const [line, setLine] = useState("");
    const [filling, setFilling] = useState(false);
    const [filled, setFilled] = useState(null);
    // What the form started from, and what the last fill wrote. Between them
    // they say which boxes somebody has changed by hand.
    const baseline = useRef(BLANK);
    const aiValues = useRef({});

    useEffect(() => {
        api.get("/admin/brands")
            .then(({ data }) => setBrands(Array.isArray(data) ? data : []))
            .catch(() => setBrands([]));
        api.get("/admin/campaigns", { params: { limit: 100 } })
            .then(({ data }) => setOld(data?.campaigns || []))
            .catch(() => setOld([]));
        api.get("/admin/campaigns/brief-writer")
            .then(({ data }) => setWriter(data))
            .catch(() => setWriter(null));
    }, []);

    const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
    useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

    const put = (patch) => setForm((f) => ({ ...f, ...patch }));
    const set = (k) => (e) => put({ [k]: e.target.value });

    const brand = readBrand(form.brand, brands);
    const missing = whatIsMissing(form, brand, sittings);
    const isTable = form.campaign_type === "personal_table";
    const isGroup = form.campaign_type === "group_event";
    const isBarter = form.compensation_type === "barter";
    // Creators are never reached by a brand nobody has checked.
    const unchecked = Boolean(brand.brand && !brand.brand.verified);
    const total = totalLine(form);

    const startFrom = async (id) => {
        setFrom(id);
        if (!id) return;
        try {
            const { data } = await api.get(`/admin/campaigns/${id}`);
            const next = fromOldCampaign({
                ...data.campaign,
                brand_name: data.campaign.brand_name || data.brand?.business_name,
            });
            setForm(next.form);
            setCarried(next.carried);
            setSittings([{ time: "", capacity: "1" }]);
            baseline.current = next.form;
            aiValues.current = {};
            setFilled(null);
            setAsked(false);
        } catch (err) {
            setFrom("");
            toast.error(formatApiError(err, "That campaign couldn't be opened."));
        }
    };

    const fill = async (e) => {
        e.preventDefault();
        if (filling || line.trim().length < 8) return;
        setFilling(true);
        setFilled(null);
        try {
            const { data } = await api.post("/admin/campaigns/brief-writer", {
                text: line.trim(),
                ...(brand.id ? { brand_id: brand.id } : {}),
            });
            const { apply, conflicts } = planDraft({
                fields: data.fields,
                current: form,
                baseline: baseline.current,
                aiValues: aiValues.current,
            });
            const all = planDraft({ fields: data.fields, current: BLANK, baseline: BLANK }).apply;
            accept(apply);
            setWriter((w) => ({ ...w, remaining: data.remaining }));
            setFilled({
                notices: data.notices || [],
                conflicts,
                rest: Object.fromEntries(conflicts.map((k) => [k, all[k]])),
            });
        } catch (err) {
            toast.error(
                formatApiError(err, "That couldn't be filled in. The form still works by hand."),
            );
        } finally {
            setFilling(false);
        }
    };

    const accept = (values) => {
        const known = Object.fromEntries(Object.entries(values).filter(([k]) => k in BLANK));
        // Null means "you choose": the line mentioned barter, and that is not
        // a thing to pick on somebody's behalf.
        if ("compensation_type" in known) known.compensation_type = known.compensation_type || "";
        aiValues.current = { ...aiValues.current, ...known };
        put(known);
        if (values.event_time) {
            setSittings((rows) =>
                rows.length === 1 && !rows[0].time
                    ? [{ ...rows[0], time: values.event_time }]
                    : rows,
            );
        }
    };

    const replaceRest = () => {
        accept(filled.rest);
        setFilled((f) => ({ ...f, conflicts: [], rest: {} }));
    };

    const save = async (status) => {
        setAsked(true);
        if (busy || missing.length || brand.ambiguous) return;
        setBusy(status);
        try {
            const { data } = await api.post(
                "/admin/campaigns",
                toPayload({ form, brand, sittings, carried, status }),
            );
            // The photo goes up once there is a campaign to put it on. Losing
            // the campaign over a picture would be the wrong trade.
            if (photo) {
                const body = new FormData();
                body.append("file", photo);
                try {
                    await api.post(`/brand/campaigns/${data.id}/cover`, body, {
                        headers: { "Content-Type": "multipart/form-data" },
                    });
                } catch (err) {
                    toast.error(`The campaign is saved, but not its photo. ${formatApiError(err)}`);
                }
            }
            notifySuccess(status === "draft" ? "Draft saved" : "Campaign is live");
            onCreated?.(data);
            navigate(`/admin/campaigns/${data.id}`);
        } catch (err) {
            toast.error(formatApiError(err));
            setBusy("");
        }
    };

    const when = isTable ? form.start_date : form.event_date;
    const pay = isBarter
        ? "Barter"
        : Number(form.budget_per_creator) > 0
          ? formatInr(Number(form.budget_per_creator))
          : "";

    return (
        <div data-testid={IDS.campaignPage}>
            <PageHead title="New campaign">
                {old.length > 0 && (
                    <FilterSelect
                        label="Start from an old one"
                        value={from}
                        onChange={startFrom}
                        testid={IDS.campaignFrom}
                        options={old.map((c) => ({ value: c.id, label: c.title }))}
                    />
                )}
            </PageHead>

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,31rem)]">
                <div className="min-w-0 space-y-3.5">
                    {writer?.available && (
                        <form
                            onSubmit={fill}
                            className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5 shadow-[var(--app-shadow,none)] focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground sm:flex-nowrap"
                        >
                            <span className="grid h-11 w-11 flex-none place-items-center rounded-md bg-muted">
                                <Sparkles aria-hidden className="h-5 w-5" />
                            </span>
                            <input
                                value={line}
                                onChange={(e) => setLine(e.target.value)}
                                maxLength={1200}
                                disabled={filling}
                                aria-label="Describe the campaign in one line"
                                placeholder="Describe it in one line"
                                data-testid={IDS.campaignLine}
                                className="h-11 min-w-0 flex-1 bg-transparent text-body-lg outline-none focus-visible:!outline-none placeholder:text-muted-foreground"
                            />
                            <button
                                type="submit"
                                disabled={
                                    filling || writer.remaining <= 0 || line.trim().length < 8
                                }
                                data-testid={IDS.campaignFill}
                                className={`h-12 w-full flex-none rounded-pill bg-muted px-6 text-body font-semibold transition-colors duration-150 hover:bg-border disabled:text-muted-foreground sm:w-auto ${FOCUS}`}
                            >
                                {filling
                                    ? "Filling in…"
                                    : writer.remaining <= 0
                                      ? "None left today"
                                      : "Fill the form"}
                            </button>
                        </form>
                    )}

                    {filled && (
                        <div
                            role="status"
                            className="space-y-1.5 px-5 text-body text-muted-foreground"
                        >
                            <p>Filled in. Read it through before you publish.</p>
                            {filled.notices.map((n) => (
                                <p key={n}>{n}</p>
                            ))}
                            {filled.conflicts.length > 0 && (
                                <p>
                                    You had already changed{" "}
                                    {words(
                                        filled.conflicts.map((k) => DRAFT_FIELDS[k].toLowerCase()),
                                    )}
                                    , so that stayed as it was.{" "}
                                    <button
                                        type="button"
                                        onClick={replaceRest}
                                        data-testid={IDS.campaignReplace}
                                        className={`rounded-sm font-medium text-foreground underline underline-offset-4 ${FOCUS}`}
                                    >
                                        Replace it too
                                    </button>
                                </p>
                            )}
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <FieldCard label="Name">
                            <input
                                value={form.title}
                                onChange={set("title")}
                                maxLength={140}
                                placeholder="What creators will see"
                                data-testid={IDS.campaignTitle}
                                className={FIELD}
                            />
                        </FieldCard>
                        <FieldCard label="Brand">
                            <input
                                value={form.brand}
                                onChange={set("brand")}
                                list="new-campaign-brands"
                                maxLength={120}
                                autoComplete="off"
                                placeholder="Pick one or type a new name"
                                data-testid={IDS.campaignBrand}
                                className={FIELD}
                            />
                            <datalist id="new-campaign-brands">
                                {brands.map((b) => (
                                    <option key={b.user_id} value={brandOption(b, brands)} />
                                ))}
                            </datalist>
                        </FieldCard>
                    </div>
                    {brand.ambiguous && (
                        <p role="alert" className="px-5 text-body text-state-danger">
                            Two brands have that name. Pick the right one from the list.
                        </p>
                    )}

                    <div
                        role="radiogroup"
                        aria-label="Kind of campaign"
                        data-testid={IDS.campaignType}
                        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                    >
                        {KINDS.map((k) => {
                            const on = form.campaign_type === k.value;
                            return (
                                <button
                                    key={k.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    onClick={() => put({ campaign_type: k.value })}
                                    className={
                                        `rounded-xl border px-5 py-4 text-left transition-colors duration-150 ${FOCUS} ` +
                                        (on
                                            ? "border-foreground bg-foreground text-background"
                                            : "border-border bg-card hover:bg-muted")
                                    }
                                >
                                    <span className="block text-[1.125rem] font-semibold">
                                        {k.label}
                                    </span>
                                    <span className="mt-0.5 block text-meta">{k.line}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        {isTable ? (
                            <>
                                <FieldCard label="First day">
                                    <input
                                        type="date"
                                        min={todayKey()}
                                        value={form.start_date}
                                        onChange={set("start_date")}
                                        data-testid={IDS.campaignStart}
                                        className={FIELD}
                                    />
                                </FieldCard>
                                <FieldCard label="Last day">
                                    <input
                                        type="date"
                                        min={form.start_date || todayKey()}
                                        value={form.end_date}
                                        onChange={set("end_date")}
                                        data-testid={IDS.campaignEnd}
                                        className={FIELD}
                                    />
                                </FieldCard>
                            </>
                        ) : (
                            <>
                                <FieldCard label="Day" className={isGroup ? "col-span-2" : ""}>
                                    <input
                                        type="date"
                                        min={todayKey()}
                                        value={form.event_date}
                                        onChange={set("event_date")}
                                        data-testid={IDS.campaignEventDate}
                                        className={FIELD}
                                    />
                                </FieldCard>
                                {!isGroup && (
                                    <FieldCard label="Starts">
                                        <input
                                            type="time"
                                            value={form.event_time}
                                            onChange={set("event_time")}
                                            data-testid={IDS.campaignTime}
                                            className={FIELD}
                                        />
                                    </FieldCard>
                                )}
                            </>
                        )}
                    </div>

                    {isGroup && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {sittings.map((s, i) => (
                                <div key={i} className={`${CARD} flex items-center gap-3`}>
                                    <label className="min-w-0 flex-1">
                                        <span className="block text-meta text-muted-foreground">
                                            {sittings.length === 1 ? "Starts" : `Sitting ${i + 1}`}
                                        </span>
                                        <input
                                            type="time"
                                            value={s.time}
                                            onChange={(e) =>
                                                setSittings((rows) =>
                                                    rows.map((r, j) =>
                                                        j === i
                                                            ? { ...r, time: e.target.value }
                                                            : r,
                                                    ),
                                                )
                                            }
                                            data-testid={IDS.campaignSitting(i)}
                                            className={FIELD}
                                        />
                                    </label>
                                    {sittings.length > 1 && (
                                        <>
                                            <label className="w-14 flex-none">
                                                <span className="block text-meta text-muted-foreground">
                                                    Places
                                                </span>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={s.capacity}
                                                    onChange={(e) =>
                                                        setSittings((rows) =>
                                                            rows.map((r, j) =>
                                                                j === i
                                                                    ? {
                                                                          ...r,
                                                                          capacity: e.target.value,
                                                                      }
                                                                    : r,
                                                            ),
                                                        )
                                                    }
                                                    className={FIELD}
                                                />
                                            </label>
                                            <button
                                                type="button"
                                                aria-label={`Remove sitting ${i + 1}`}
                                                onClick={() =>
                                                    setSittings((rows) =>
                                                        rows.filter((_, j) => j !== i),
                                                    )
                                                }
                                                className={`-mr-2 grid h-11 w-11 flex-none place-items-center rounded-full hover:bg-muted ${FOCUS}`}
                                            >
                                                <X aria-hidden className="h-4 w-4" />
                                            </button>
                                        </>
                                    )}
                                </div>
                            ))}
                            <button
                                type="button"
                                onClick={() =>
                                    setSittings((rows) => [...rows, { time: "", capacity: "1" }])
                                }
                                data-testid={IDS.campaignAddSitting}
                                className={`flex min-h-[4.75rem] items-center justify-center gap-2 rounded-xl bg-muted text-body font-semibold transition-colors duration-150 hover:bg-border ${FOCUS}`}
                            >
                                <Plus aria-hidden className="h-4 w-4" /> Another sitting
                            </button>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <SelectCard
                            label="How it pays"
                            value={form.compensation_type}
                            onChange={(v) => put({ compensation_type: v })}
                            placeholder="Choose"
                            options={ALL_COMPENSATION_OPTIONS}
                            testid={IDS.campaignCompensation}
                        />
                        {isBarter ? (
                            <FieldCard label="What each creator gets">
                                <input
                                    value={form.barter_description}
                                    onChange={set("barter_description")}
                                    maxLength={500}
                                    placeholder="Dinner for two, around ₹3,000"
                                    data-testid={IDS.campaignBarter}
                                    className={FIELD}
                                />
                            </FieldCard>
                        ) : (
                            <FieldCard label={FEE_LABEL[form.compensation_type] || FEE_LABEL.fixed}>
                                <span className="flex items-baseline gap-0.5 text-[1.125rem] font-medium">
                                    ₹
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min="1"
                                        value={form.budget_per_creator}
                                        onChange={set("budget_per_creator")}
                                        data-testid={IDS.campaignBudget}
                                        className={`${FIELD} stepper-input`}
                                    />
                                </span>
                            </FieldCard>
                        )}
                    </div>

                    <div
                        data-testid={IDS.campaignDeliverables}
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
                    >
                        <StepCard label="Creators">
                            <Stepper
                                label="Creators"
                                min={1}
                                max={100}
                                value={form.creators_needed}
                                onChange={(v) => put({ creators_needed: v })}
                                testid={IDS.campaignCreatorsNeeded}
                            />
                        </StepCard>
                        {Object.keys(DELIVERABLE_TYPES).map((k) => (
                            <StepCard key={k} label={FORMAT_LABELS[k]}>
                                <Stepper
                                    label={FORMAT_LABELS[k]}
                                    min={0}
                                    max={MAX_DELIVERABLE_QUANTITY}
                                    value={String(form.deliverable_items[k] || 0)}
                                    onChange={(v) =>
                                        put({
                                            deliverable_items: {
                                                ...form.deliverable_items,
                                                [k]: Number(v) || 0,
                                            },
                                        })
                                    }
                                    testid={`${IDS.campaignDeliverables}-${k}`}
                                />
                            </StepCard>
                        ))}
                    </div>

                    <FieldCard label="The brief">
                        <textarea
                            rows={5}
                            value={form.brief}
                            onChange={set("brief")}
                            maxLength={5000}
                            placeholder="What to shoot, and what matters most."
                            data-testid={IDS.campaignBrief}
                            className="w-full resize-y border-0 bg-transparent p-0 text-body-lg outline-none focus-visible:!outline-none placeholder:text-muted-foreground"
                        />
                    </FieldCard>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <SelectCard
                            label="Type of business"
                            value={form.category}
                            onChange={(v) => put({ category: v })}
                            options={CATEGORY_OPTIONS}
                            testid={IDS.campaignCategory}
                        />
                        <FieldCard label="Neighbourhood">
                            <input
                                value={form.area}
                                onChange={set("area")}
                                maxLength={80}
                                placeholder="Where creators go"
                                data-testid={IDS.campaignArea}
                                className={FIELD}
                            />
                        </FieldCard>
                        <FieldCard label="City">
                            <input
                                value={form.city}
                                onChange={set("city")}
                                maxLength={80}
                                className={FIELD}
                            />
                        </FieldCard>
                        <FieldCard label="Address (optional)" className="sm:col-span-3">
                            <input
                                value={form.venue_address}
                                onChange={set("venue_address")}
                                maxLength={500}
                                placeholder="Building, floor and street"
                                data-testid={IDS.campaignVenue}
                                className={FIELD}
                            />
                        </FieldCard>
                    </div>

                    <div data-testid={IDS.campaignMore}>
                        <BriefDetailsEditor value={form} onChange={(v) => setForm(v)} />
                    </div>
                </div>

                <aside className="min-w-0 space-y-3.5 lg:sticky lg:top-5">
                    <label
                        className={
                            "group relative flex min-h-[20rem] cursor-pointer flex-col justify-end overflow-hidden rounded-[1.875rem] bg-foreground p-6 text-white focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background lg:min-h-[27.5rem]"
                        }
                    >
                        {preview && (
                            <>
                                <img
                                    src={preview}
                                    alt=""
                                    className="absolute inset-0 h-full w-full object-cover"
                                />
                                <span aria-hidden className="shoot-shade absolute inset-0" />
                            </>
                        )}
                        <span className="absolute right-5 top-5 inline-flex h-11 items-center gap-2 rounded-pill bg-card px-4 text-body font-semibold text-foreground transition-colors duration-150 group-hover:bg-muted">
                            <ImagePlus aria-hidden className="h-4 w-4" />
                            {preview ? "Change photo" : "Add a photo"}
                        </span>
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => e.target.files?.[0] && setPhoto(e.target.files[0])}
                            data-testid={IDS.campaignPhoto}
                            className="sr-only"
                        />
                        <span className="relative block min-w-0">
                            <span className="block truncate text-body">
                                {brand.name || "The brand"}
                            </span>
                            <span className="app-name mt-1 line-clamp-3 block break-words text-[2.25rem] leading-[1.05]">
                                {form.title.trim() || "Its name"}
                            </span>
                            {(when || pay) && (
                                <span className="mt-4 flex flex-wrap gap-2">
                                    {[when && formatDate(`${when}T12:00:00+05:30`), pay]
                                        .filter(Boolean)
                                        .map((t) => (
                                            <span
                                                key={t}
                                                className="rounded-pill bg-card px-3 py-1 text-meta font-medium text-foreground"
                                            >
                                                {t}
                                            </span>
                                        ))}
                                </span>
                            )}
                        </span>
                    </label>

                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-2.5">
                        <button
                            type="button"
                            onClick={() => save("draft")}
                            disabled={Boolean(busy)}
                            data-testid={IDS.campaignDraft}
                            className={`h-12 rounded-pill border border-border bg-card text-body font-semibold transition-colors duration-150 hover:bg-muted disabled:opacity-60 ${FOCUS}`}
                        >
                            {busy === "draft" ? "Saving…" : "Save draft"}
                        </button>
                        <button
                            type="button"
                            onClick={() => save("open")}
                            disabled={Boolean(busy) || unchecked}
                            data-testid={IDS.submit}
                            className={`h-12 rounded-pill bg-primary text-body font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 disabled:opacity-50 ${FOCUS}`}
                        >
                            {busy === "open" ? "Publishing…" : "Publish"}
                        </button>
                    </div>

                    {asked && missing.length > 0 ? (
                        <p role="alert" className="text-center text-body text-state-danger">
                            Still needed: {words(missing)}.
                        </p>
                    ) : unchecked ? (
                        <p className="text-center text-body text-muted-foreground">
                            {brand.name} hasn&apos;t been checked yet, so this can only be a draft.
                        </p>
                    ) : (
                        total && (
                            <p
                                data-testid={IDS.campaignTotal}
                                className="text-center text-body text-muted-foreground"
                            >
                                {total}
                            </p>
                        )
                    )}
                </aside>
            </div>
        </div>
    );
}
