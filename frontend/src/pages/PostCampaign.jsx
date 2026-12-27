import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Plus, X } from "lucide-react";
import { api, formatApiError } from "@/lib/api";
import { BRAND_COMPENSATION_OPTIONS, formatInr } from "@/lib/compensation";
import { CATEGORY_OPTIONS } from "@/lib/categories";
import {
    COMMISSION_TERMS,
    MANAGED_NOTE,
    REFUND_TERMS,
    weareRunReason,
} from "@/lib/execution";
import { DELIVERABLE_TYPES, MAX_DELIVERABLE_QUANTITY } from "@/lib/deliverables";
import { dayKey, formatDate, fromLocalInput, timeKey } from "@/lib/time";
import { VISIBILITY_OPTIONS } from "@/lib/visibility";
import {
    BUDGET,
    COVER,
    EXECUTION,
    PAYOUT as PAYOUT_IDS,
    REVIEW_WINDOW,
    REVISIONS,
    VISIBILITY,
} from "@/constants/testIds";
import {
    DEFAULT_DRAFT_REVIEW_DAYS,
    DRAFT_REVIEW_DAYS_MAX,
    DRAFT_REVIEW_DAYS_MIN,
} from "@/lib/reviewWindow";
import {
    DEFAULT_REVISIONS_INCLUDED,
    REVISIONS_INCLUDED_MAX,
    REVISIONS_INCLUDED_MIN,
} from "@/lib/revisions";
import AppPage, { BackLink, ErrorNote, FOCUS } from "@/components/app/AppPage";
import { ChoiceCard, More, PillChoice, StepCard, ToggleCard } from "@/components/app/Choices";
import { CARD, FIELD, FieldCard } from "@/components/app/FieldCard";
import { SelectCard } from "@/components/admin/console/SelectCard";
import BriefPhoto from "@/components/campaign/BriefPhoto";
import CampaignTemplates from "@/components/brand/CampaignTemplates";
import ShootPreferences from "@/components/campaign/ShootPreferences";
import {
    DEFAULT_DISCLOSURE,
    DEFAULT_USAGE_RIGHTS,
    DISCLOSURE_LABELS,
    USAGE_RIGHTS,
    needsDuration,
} from "@/lib/campaignTerms";
import { BRIEF_DETAIL_FIELDS } from "@/lib/briefDetails";
import BriefDetailsEditor, {
    emptyBriefDetails,
    fromBriefDetails,
    toBriefDetails,
} from "@/components/campaign/BriefDetailsEditor";
import {
    emptyDeliverables,
    fromDeliverableItems,
    toDeliverableItems,
} from "@/components/DeliverablePicker";
import ImageUploadField, {
    FALLBACK_IMAGE_MIMES,
    FALLBACK_MAX_IMAGE_BYTES,
} from "@/components/ImageUploadField";
import { LoadingAnnouncement } from "@/components/data/PageSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import PublishGate from "@/components/brand/PublishGate";
import BriefTags from "@/components/brand/BriefTags";
import BriefWriter, { AiMark } from "@/components/brand/BriefWriter";
import { DRAFT_FIELDS, isAiValue, planDraft, toFormValue } from "@/lib/briefDraft";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// An ISO timestamp back into the yyyy-mm-dd an <input type="date"> expects.
//
// **The IST date, not the UTC one.** `toISOString()` is UTC, so an event at
// 00:30 on the 1st reads back as the 31st and the brand re-saves the wrong
// day without touching the field.
const toDateInput = (iso) => dayKey(iso);

const KINDS = [
    { value: "launch", label: "Launch", line: "One date, all creators together" },
    { value: "group_event", label: "Group event", line: "Several time slots on one date" },
    { value: "personal_table", label: "Personal table", line: "Each creator chooses a time" },
    { value: "delivery", label: "Delivery", line: "You send the product and they shoot at home" },
];

const DELIVERABLE_NAMES = {
    reel: "Reels",
    story: "Stories",
    static_post: "Posts",
    youtube_short: "Shorts",
    video: "Videos",
};

const LONG_FIELD =
    "block w-full resize-y border-0 bg-transparent p-0 text-body-lg text-foreground outline-none focus-visible:!outline-none placeholder:text-muted-foreground";

const asOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** A picked file as something an <img> can draw, let go of when it changes. */
function useObjectUrl(file) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!file) {
            setUrl(null);
            return undefined;
        }
        const next = URL.createObjectURL(file);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [file]);
    return url;
}

export default function PostCampaign() {
    const navigate = useNavigate();
    // Same form, two jobs: /campaigns/new creates, /campaigns/:id/edit corrects.
    const { id: editingId } = useParams();
    const isEditing = Boolean(editingId);

    const [brandProfile, setBrandProfile] = useState(null);
    const [loadingProfile, setLoadingProfile] = useState(true);
    const [savedCampaigns, setSavedCampaigns] = useState([]);
    const [existing, setExisting] = useState(null);

    const [title, setTitle] = useState("");
    const [brief, setBrief] = useState("");
    // The structured ask, as `{reel: 1, story: 3}`. This was a free-text box;
    // see `lib/deliverables.js` for why it stopped being one.
    const [deliverables, setDeliverables] = useState(emptyDeliverables());
    // The checkable half of the brief. Optional in every direction — a brand
    // that fills none of it posts a perfectly good brief.
    const [briefDetails, setBriefDetails] = useState(emptyBriefDetails());
    const [budget, setBudget] = useState("");
    // The cap on the whole brief. Empty string is "no cap" — the payload
    // turns it into `null`, which is what the server reads as unlimited.
    const [totalBudget, setTotalBudget] = useState("");
    // Fixed, negotiated or barter. **Barter used to be admin-only and is
    // not any more** — the market runs on it and a brand that cannot post
    // one posts it over WhatsApp instead, where nothing is recorded. What
    // ships with it are the two things the survey said were missing: a brief
    // has to say what is actually on offer, and whether getting there is
    // covered.
    const [compensationType, setCompensationType] = useState("fixed");
    // What the creator actually gets. Required on a barter brief, on every
    // write path — `_refuse_unstated_barter` is the server's half and this
    // is the form's, so somebody finds out before pressing Post rather than
    // after.
    const [barterDescription, setBarterDescription] = useState("");
    // Whether travel is covered, and roughly how much. **Three answers, not
    // two**: `null` is "nobody said", which is what every brief written
    // before this field carries, and the brief draws nothing in that case
    // rather than claiming travel is not covered.
    const [travelAllowance, setTravelAllowance] = useState(null);
    const [travelAmount, setTravelAmount] = useState("");
    // **The stored compensation, not the picked one.** A brand may post
    // barter and may not rewrite the compensation of a brief that already is
    // barter — the half of `_refuse_brand_barter` that survived the
    // reversal. Reading the picker here instead would hide the picker the
    // moment somebody chose barter on a new brief, so they could never
    // change their mind.
    const [lockedBarter, setLockedBarter] = useState(false);
    // **No `executionOwner` state, because there is nothing to choose.** This
    // comment used to explain why the form defaulted to the brand running it;
    // the product is managed-only and the server forces `weare` on every
    // brand write path, so the picker and its state came off together. What
    // stands in its place is the offer — see the `EXECUTION.weareRun` block.
    // Public unless the brand says otherwise — an invite-only brief that
    // nobody meant to hide is merely unfindable, which is worse than wrong.
    const [visibility, setVisibility] = useState("public");
    // On by default here for the same reason the server defaults it on for a
    // brand-run brief: whoever is paying for the work should see it before
    // the creator's audience does. Off is a deliberate choice to make.
    const [requiresDraft, setRequiresDraft] = useState(true);
    // How long the reviewer has before an unanswered draft approves itself.
    // A string while it is being typed; the server holds the 1–14 line.
    const [draftReviewDays, setDraftReviewDays] = useState(String(DEFAULT_DRAFT_REVIEW_DAYS));
    const [revisionsIncluded, setRevisionsIncluded] = useState(String(DEFAULT_REVISIONS_INCLUDED));
    // **Off by default, unlike the draft gate.** On most briefs a booking is
    // the creator picking one of the manager's own published slots, and asking
    // somebody to confirm that is asking them to agree with themselves.
    const [requiresSlotConfirmation, setRequiresSlotConfirmation] = useState(false);
    // **Personal table only.** These two ask which weekdays are out and which
    // hours suit, which are questions only worth asking when the *creator*
    // picks the time. They used to render on every type, so a launch — one
    // evening, everybody at once — was asked both, and brands answered
    // because a form that asks looks like a form that needs an answer.
    const [restrictedDays, setRestrictedDays] = useState([]);
    const [shootWindows, setShootWindows] = useState([]);
    const [category, setCategory] = useState("");
    const [area, setArea] = useState("");
    const [creatorsNeeded, setCreatorsNeeded] = useState("1");
    // The type decides which date fields exist — see the server's validator.
    const [campaignType, setCampaignType] = useState("personal_table");
    const [eventDate, setEventDate] = useState("");
    // Launch: the day is not enough — "everybody at once" needs the hour they
    // all arrive at. Duration is optional; plenty of launches run until they
    // run out.
    const [eventTime, setEventTime] = useState("");
    const [durationMinutes, setDurationMinutes] = useState("");
    // Group event: the timetable, which on this type *is* the brief.
    const [sittings, setSittings] = useState([{ time: "", capacity: "4" }]);
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    // The cover, which has two lives. On an existing campaign it uploads
    // straight away against its own route. On a new one there is no id to
    // upload against yet, so the File waits here and goes up the moment the
    // campaign is created.
    const [coverUrl, setCoverUrl] = useState(null);
    const [pendingCover, setPendingCover] = useState(null);
    const pendingPreview = useObjectUrl(pendingCover);
    // **Both default rather than starting blank.** Every brief here is a
    // material connection, so the undecided answer on disclosure is "disclose";
    // and a brief that never mentioned usage granted nothing beyond a repost,
    // so that is what the picker opens on.
    const [requiredDisclosure, setRequiredDisclosure] = useState(DEFAULT_DISCLOSURE);
    const [usageRights, setUsageRights] = useState(DEFAULT_USAGE_RIGHTS);
    const [usageDuration, setUsageDuration] = useState("");
    const [venueAddress, setVenueAddress] = useState("");
    const [venueInstructions, setVenueInstructions] = useState("");
    const [onSiteContact, setOnSiteContact] = useState("");

    // **A delivery brief has no venue and nothing to book.** Two flags rather
    // than `=== "delivery"` in eleven places: the form branched on
    // `personal_table` versus everything else, and a fourth type reading as
    // "everything else" is how it would have been asked for an event date it
    // does not have.
    //
    // `usesWindow` is "runs between two dates" — true of a personal table and
    // of a delivery, for different reasons: one is a window creators book
    // into, the other a window to send within.
    const isDelivery = campaignType === "delivery";
    const usesWindow = campaignType === "personal_table" || isDelivery;
    const [submitting, setSubmitting] = useState(false);

    /**
     * Fill the form in from a saved template.
     *
     * **Every field except the dates**, which is what makes a template a
     * template: the brief is the same and the day is different. Written as a
     * table rather than a chain of ifs so a field added to the form and not
     * here is visible as an absence rather than buried in a branch.
     *
     * Each setter is called only when the template actually carries the field.
     * A template saved before a field existed must not blank it — "the
     * template does not mention this" is a different thing from "the template
     * says leave it empty".
     */
    const applyTemplate = (fields) => {
        const apply = (key, setter, transform) => {
            if (fields?.[key] === undefined || fields?.[key] === null) return;
            setter(transform ? transform(fields[key]) : fields[key]);
        };
        apply("title", setTitle);
        apply("brief", setBrief);
        apply("deliverable_items", setDeliverables, (items) => ({
            ...emptyDeliverables(),
            ...Object.fromEntries(items.map((i) => [i.type, i.quantity])),
        }));
        apply("budget_per_creator", setBudget, String);
        apply("total_budget", setTotalBudget, String);
        apply("compensation_type", setCompensationType);
        apply("visibility", setVisibility);
        apply("requires_draft_approval", setRequiresDraft, Boolean);
        apply("draft_review_days", setDraftReviewDays, String);
        apply("revisions_included", setRevisionsIncluded, String);
        apply("requires_slot_confirmation", setRequiresSlotConfirmation, Boolean);
        apply("restricted_days", setRestrictedDays);
        apply("shoot_windows", setShootWindows);
        apply("category", setCategory);
        apply("area", setArea);
        apply("creators_needed", setCreatorsNeeded, String);
        apply("campaign_type", setCampaignType);
        apply("venue_address", setVenueAddress);
        apply("venue_instructions", setVenueInstructions);
        apply("on_site_contact", setOnSiteContact);
        // A brand that always asks for the same hashtag and always says the
        // same don't is exactly the brand that saves a template. Applied one
        // field at a time through the functional setter, so five `apply`
        // calls in a row cannot each overwrite the last one's work from a
        // stale copy of the object.
        BRIEF_DETAIL_FIELDS.forEach((key) =>
            apply(key, (val) => setBriefDetails((d) => ({ ...d, [key]: val }))),
        );
        // Dates are deliberately untouched — see the note on the picker.
    };
    const [savingDraft, setSavingDraft] = useState(false);
    const [error, setError] = useState("");
    const [tried, setTried] = useState(false);

    // Preload the brand profile so we can pre-fill area + category and offer area suggestions.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            // A shortcut, not the page: failing to read it must not stop
            // somebody posting a campaign the ordinary way.
            const saved = isEditing
                ? Promise.resolve([])
                : api
                      .get("/brand/campaign-templates")
                      .then(({ data }) => data.templates || [])
                      .catch(() => []);
            try {
                const { data } = await api.get("/brand/profile");
                if (cancelled) return;
                setBrandProfile(data);
                if (!isEditing) {
                    if (data?.category) setCategory(data.category);
                    if (data?.areas?.length === 1) setArea(data.areas[0]);
                }
            } catch {
                /* the form still works without the profile */
            }

            if (isEditing) {
                try {
                    const { data } = await api.get(`/campaigns/${editingId}`);
                    if (cancelled) return;
                    setExisting(data);
                    setTitle(data.title || "");
                    setBrief(data.brief || "");
                    // Re-seeded from the structure so an edit round trip
                    // doesn't quietly clear what the brief asks for. A brief
                    // posted before the field existed comes back with no items
                    // and starts empty, which is the honest state — its
                    // sentence is still on the campaign until this is saved.
                    setDeliverables(fromDeliverableItems(data.deliverable_items));
                    // Re-seeded for the same reason the deliverables are: an
                    // edit round trip that dropped these would blank a
                    // brief's hashtags every time somebody fixed its title.
                    setBriefDetails(fromBriefDetails(data.brief_details));
                    setBudget(
                        data.budget_per_creator == null
                            ? ""
                            : String(data.budget_per_creator),
                    );
                    // Re-seeded like everything else here: a round trip that
                    // dropped it would clear a brand's cap every time somebody
                    // fixed a typo in the title.
                    setTotalBudget(
                        data.total_budget == null ? "" : String(data.total_budget),
                    );
                    setCategory(data.category || "");
                    setArea(data.area || "");
                    // A barter campaign keeps that value here so the form
                    // never round-trips it back to "fixed" — and locks the
                    // picker, because the server refuses a brand rewriting
                    // the compensation of a brief that already is barter.
                    setCompensationType(data.compensation_type || "fixed");
                    setLockedBarter(data.compensation_type === "barter");
                    setBarterDescription(data.barter_description || "");
                    setTravelAllowance(
                        data.travel?.stated ? Boolean(data.travel.covered) : null,
                    );
                    setTravelAmount(
                        data.travel?.amount == null ? "" : String(data.travel.amount),
                    );
                    setVisibility(data.visibility === "private" ? "private" : "public");
                    // Re-seeded rather than defaulted, or fixing a typo on a
                    // brief that doesn't review drafts would quietly turn the
                    // stage on for everybody already working it.
                    setRequiresDraft(Boolean(data.requires_draft_approval));
                    setDraftReviewDays(
                        String(data.draft_review_days ?? DEFAULT_DRAFT_REVIEW_DAYS),
                    );
                    setRevisionsIncluded(
                        String(data.revisions_included ?? DEFAULT_REVISIONS_INCLUDED),
                    );
                    setRequiresSlotConfirmation(
                        Boolean(data.requires_slot_confirmation)
                    );
                    setRestrictedDays(data.restricted_days || []);
                    setShootWindows(data.shoot_windows || []);
                    setCreatorsNeeded(String(data.creators_needed ?? 1));
                    setCampaignType(data.campaign_type || "personal_table");
                    setEventDate(toDateInput(data.event_date));
                    // **Re-seeded, or an edit rewrites the schedule.** The
                    // same trap the venue fields fell into: `buildPayload`
                    // sends these for the type, so a form that loaded without
                    // them would save a launch back with no start time and a
                    // group event with an empty timetable.
                    setEventTime(
                        data.campaign_type === "launch" ? timeKey(data.event_date) : "",
                    );
                    setDurationMinutes(
                        data.duration_minutes != null ? String(data.duration_minutes) : "",
                    );
                    if (data.campaign_type === "group_event") {
                        const rows = (data.sittings || []).map((r) => ({
                            time: timeKey(r.starts_at),
                            capacity: String(r.capacity ?? 4),
                            // A sitting somebody already holds a seat in
                            // survives a rewrite server-side; saying so here
                            // stops a brand deleting a row and wondering why
                            // it came back.
                            booked: Number(r.booked_count || 0),
                        }));
                        setSittings(rows.length ? rows : [{ time: "", capacity: "4" }]);
                    }
                    setStartDate(toDateInput(data.start_date));
                    setEndDate(toDateInput(data.end_date));
                    // These three were never loaded, and buildPayload sends
                    // them unconditionally — so opening a campaign for any
                    // edit and saving wiped the venue, the arrival
                    // instructions and the on-site contact, which are the
                    // three things a creator needs to turn up.
                    setCoverUrl(data.cover_image_url || null);
                    setRequiredDisclosure(
                        data.required_disclosure || DEFAULT_DISCLOSURE,
                    );
                    setUsageRights(data.usage?.kind || DEFAULT_USAGE_RIGHTS);
                    setUsageDuration(
                        data.usage?.duration_days != null
                            ? String(data.usage.duration_days)
                            : "",
                    );
                    setVenueAddress(data.venue_address || "");
                    setVenueInstructions(data.venue_instructions || "");
                    setOnSiteContact(data.on_site_contact || "");
                } catch (err) {
                    if (!cancelled) setError(formatApiError(err));
                }
            }

            const templates = await saved;
            if (cancelled) return;
            setSavedCampaigns(templates);
            setLoadingProfile(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [isEditing, editingId]);

    const areaOptions = useMemo(() => {
        const list = brandProfile?.areas?.length
            ? brandProfile.areas
            : [
                  "Bengaluru",
                  "Mumbai",
                  "Delhi NCR",
                  "Hyderabad",
                  "Pune",
                  "Chennai",
                  "Kolkata",
                  "Goa",
                  "Ahmedabad",
                  "Jaipur",
              ];
        return list;
    }, [brandProfile]);

    // **A brand may set this now.** It could not before: barter was
    // admin-only, so the only way to reach one was a campaign WeAre had
    // converted. What has not changed is that a brief which already *is*
    // barter cannot have its compensation rewritten here — `lockedBarter`
    // is that, read off the stored campaign rather than off the picker.
    const isBarter = compensationType === "barter";
    const isTravel = compensationType === "travel";

    // --- The brief writer ---------------------------------------------------
    // The form as the writer reads it, keyed like the API. `planDraft` decides
    // what a draft may write; `aiValues` remembers what the last one did, so a
    // field still holding it shows "AI draft" and one the brand changed does
    // not — and is never replaced without asking.
    const [aiValues, setAiValues] = useState({});
    const [draftConflicts, setDraftConflicts] = useState(null);
    const formNow = {
        title,
        brief,
        campaign_type: campaignType,
        category,
        deliverable_items: deliverables,
        budget_per_creator: budget,
        total_budget: totalBudget,
        creators_needed: creatorsNeeded,
        revisions_included: revisionsIncluded,
        event_date: eventDate,
        event_time: eventTime,
        start_date: startDate,
        end_date: endDate,
        brief_dos: briefDetails.brief_dos,
        brief_donts: briefDetails.brief_donts,
        mandatory_hashtags: briefDetails.mandatory_hashtags,
        mandatory_mentions: briefDetails.mandatory_mentions,
        caption_guidance: briefDetails.caption_guidance,
        required_disclosure: requiredDisclosure,
        compensation_type: compensationType,
        venue_address: venueAddress,
        area,
    };
    // What the page starts with — so a default is not mistaken for an edit.
    const draftBaseline = {
        title: "",
        brief: "",
        campaign_type: "personal_table",
        category: brandProfile?.category || "",
        deliverable_items: emptyDeliverables(),
        budget_per_creator: "",
        total_budget: "",
        creators_needed: "1",
        revisions_included: String(DEFAULT_REVISIONS_INCLUDED),
        event_date: "",
        event_time: "",
        start_date: "",
        end_date: "",
        brief_dos: [],
        brief_donts: [],
        mandatory_hashtags: [],
        mandatory_mentions: [],
        caption_guidance: "",
        required_disclosure: DEFAULT_DISCLOSURE,
        compensation_type: "fixed",
        venue_address: "",
        area: brandProfile?.areas?.length === 1 ? brandProfile.areas[0] : "",
    };
    const detail = (key) => (value) => setBriefDetails((d) => ({ ...d, [key]: value }));
    const writeDraftField = {
        title: setTitle,
        brief: setBrief,
        campaign_type: setCampaignType,
        category: setCategory,
        deliverable_items: (v) => setDeliverables({ ...emptyDeliverables(), ...v }),
        budget_per_creator: setBudget,
        total_budget: setTotalBudget,
        creators_needed: setCreatorsNeeded,
        revisions_included: setRevisionsIncluded,
        event_date: setEventDate,
        event_time: setEventTime,
        start_date: setStartDate,
        end_date: setEndDate,
        brief_dos: detail("brief_dos"),
        brief_donts: detail("brief_donts"),
        mandatory_hashtags: detail("mandatory_hashtags"),
        mandatory_mentions: detail("mandatory_mentions"),
        caption_guidance: detail("caption_guidance"),
        required_disclosure: setRequiredDisclosure,
        compensation_type: setCompensationType,
        venue_address: setVenueAddress,
        area: setArea,
    };
    const writeDraft = (values) => {
        Object.entries(values).forEach(([key, value]) => writeDraftField[key](value));
        setAiValues((prev) => ({ ...prev, ...values }));
    };
    const onDraft = (fields) => {
        const { apply, conflicts } = planDraft({
            fields,
            current: formNow,
            baseline: draftBaseline,
            aiValues,
            // An area the select cannot show is left alone rather than set
            // to a value that renders as an empty box.
            allowed: { area: (v) => areaOptions.includes(v) },
        });
        writeDraft(apply);
        if (conflicts.length) setDraftConflicts({ fields, conflicts });
    };
    const replaceConflicts = () => {
        const { fields, conflicts } = draftConflicts;
        writeDraft(Object.fromEntries(conflicts.map((k) => [k, toFormValue(k, fields[k])])));
        setDraftConflicts(null);
    };
    const ai = (key) => isAiValue(key, formNow, aiValues);

    // Whether this brief is ours to run whatever the picker says, and why. The
    // threshold comes from the server on `GET /brand/profile` — it is an
    // operating decision an admin can change, and a copy of the number here
    // would be a form arguing with the route it posts to. Absent, the reader
    // simply never fires the size rule; the launch rule needs no number.
    const weareRun = weareRunReason({
        campaignType,
        creatorsNeeded,
        threshold: brandProfile?.execution?.large_campaign_threshold,
        launchIsWeareRun: brandProfile?.execution?.launch_is_weare_run,
    });

    const validateBase = () => {
        if (!title.trim()) return "Enter a campaign title.";
        if (!brief.trim()) return "Enter a description.";
        if (toDeliverableItems(deliverables).length === 0)
            return "Choose at least one deliverable.";
        // A draft that heard "barter" leaves this unselected on purpose.
        if (!lockedBarter && !compensationType) return "Choose the compensation type.";
        if (!isBarter) {
            const budgetNum = Number(budget);
            if (!Number.isFinite(budgetNum) || budgetNum < 0)
                return "Enter a valid budget per creator.";
            // `Number("")` is `0`, which is finite and not negative — so an
            // empty box used to post a fixed-fee brief that pays nothing.
            // There is exactly one way to say "no money" here and it is
            // barter, which has to say what the creator gets instead. A
            // *negotiated* brief with no guide price is ordinary and stays
            // allowed; every surface reads that zero as "no figure named".
            if (isTravel && budgetNum <= 0)
                return "Enter the travel allowance for each creator.";
            if (compensationType === "fixed" && budgetNum <= 0)
                return "Enter the fee for each creator, or choose negotiated or barter.";
        } else if (!barterDescription.trim()) {
            // The server refuses this too (`_refuse_unstated_barter`), on
            // every write path. Here so a brand hears it with the box in
            // front of them rather than after pressing Post — and the
            // sentence is the form's own, because the server's is written
            // for an API response.
            return "Describe what the creator receives and its approximate value.";
        }
        if (needsDuration(usageRights) && !Number(usageDuration))
            return "Enter the number of days for paid usage.";
        if (!category) return "Choose a category.";
        if (!area) return "Choose an area.";
        const needed = Number(creatorsNeeded);
        if (!Number.isFinite(needed) || needed < 1)
            return "Enter how many creators you need.";
        if (usesWindow) {
            if (!startDate || !endDate)
                return isDelivery
                    ? "Choose the first and last sending dates."
                    : "Choose the first and last dates.";
            if (new Date(endDate) < new Date(startDate))
                return "The end date must be after the start date.";
        } else if (!eventDate) {
            return "Choose the date.";
        } else if (campaignType === "launch" && !eventTime) {
            // Everybody arrives at once, so the hour is the arrangement.
            return "Choose the start time.";
        } else if (campaignType === "group_event") {
            const filled = sittings.filter((r) => r.time);
            if (!filled.length)
                return "Add at least one time slot.";
            if (new Set(filled.map((r) => r.time)).size !== filled.length)
                return "Two time slots can't start at the same time.";
        }
        return null;
    };

    const buildPayload = (status) => ({
        title: title.trim(),
        brief: brief.trim(),
        deliverable_items: toDeliverableItems(deliverables),
        // Always every key. The server reads an omitted one as "leave it
        // alone" and an empty list as "clear it", so a payload carrying only
        // what was typed could add a hashtag and never remove one.
        ...toBriefDetails(briefDetails),
        // A barter brief has no cash figure. The server requires the key on a
        // new one, so it gets a plain zero; on an edit it is left out, so the
        // figure a brief carried before it became barter survives.
        ...(isBarter
            ? isEditing
                ? {}
                : { budget_per_creator: 0 }
            : {
                  budget_per_creator: Number(budget),
                  // **Explicitly `null` when cleared, never omitted.** The
                  // edit handler reads an omitted key as "leave it alone" and
                  // a null as "clear it", so a brand removing a cap it set by
                  // mistake needs the null to actually travel.
                  total_budget:
                      String(totalBudget).trim() === "" ? null : Number(totalBudget),
                  // **The execution owner is not sent at all.** The create
                  // path ignores it and the edit path refuses any change, so
                  // a form still posting a value would at best be noise and
                  // at worst a 409 on a field it no longer shows.
              }),
        // **Sent on everything except a brief that is already barter.** A
        // brand may now choose barter; what it may not do is rewrite the
        // compensation of one — and the server refuses the key whatever
        // value it carries, so re-posting the same word would fail the whole
        // save. Keyed on the stored campaign, never on the picker.
        ...(lockedBarter ? {} : { compensation_type: compensationType }),
        // What is on offer, and whether getting there is covered. Only on a
        // barter brief: `barter_description` on a paid one is a field
        // nothing reads, and the travel question is asked where it is the
        // live complaint.
        ...(isBarter
            ? {
                  barter_description: barterDescription.trim(),
                  // **`null` travels, because it is an answer.** "Nobody has
                  // said" is a real state and the brief renders nothing for
                  // it; an omitted key would mean "leave it alone", so a
                  // brand taking a travel line back off a brief could not.
                  travel_allowance: travelAllowance,
                  travel_allowance_amount:
                      travelAllowance === true && String(travelAmount).trim() !== ""
                          ? Number(travelAmount)
                          : null,
              }
            : {}),
        visibility,
        requires_draft_approval: requiresDraft,
        // Sent only where there is a draft to review; an empty box falls back
        // to the default rather than becoming a refusal.
        ...(requiresDraft
            ? {
                  draft_review_days:
                      Number(draftReviewDays) >= 1 ? Math.round(Number(draftReviewDays)) : DEFAULT_DRAFT_REVIEW_DAYS,
              }
            : {}),
        requires_slot_confirmation: requiresSlotConfirmation,
        // Always sent: content send-backs count against it too, so it is a
        // term on every brief, not only one that reviews drafts.
        revisions_included: Math.min(
            REVISIONS_INCLUDED_MAX,
            Math.max(REVISIONS_INCLUDED_MIN, Math.round(Number(revisionsIncluded) || 0)),
        ),
        // **Only the fields this type has.** The server refuses the rest
        // outright (`_SCHEDULING_BY_TYPE`), so sending them on the wrong type
        // is a 422 rather than a field quietly stored and never read.
        ...(campaignType === "personal_table"
            ? {
                  restricted_days: restrictedDays,
                  // Presets travel as a bare key; only a custom window carries
                  // times, because the server owns what "lunch" means.
                  shoot_windows: shootWindows.map((w) =>
                      w.key === "custom"
                          ? { key: "custom", start: w.start, end: w.end }
                          : { key: w.key },
                  ),
              }
            : {}),
        ...(campaignType === "launch" && durationMinutes
            ? { duration_minutes: Number(durationMinutes) }
            : {}),
        ...(campaignType === "group_event"
            ? {
                  sittings: sittings
                      .filter((r) => r.time)
                      .map((r) => ({
                          starts_at: fromLocalInput(`${eventDate}T${r.time}`),
                          capacity: Math.max(1, Number(r.capacity) || 1),
                      })),
              }
            : {}),
        required_disclosure: requiredDisclosure,
        usage_rights: usageRights,
        // The server refuses a period on a grant that has none, so this is
        // omitted rather than sent as null on the other two.
        ...(needsDuration(usageRights)
            ? { usage_duration_days: Number(usageDuration) || null }
            : {}),
        category,
        area,
        creators_needed: Math.max(1, Number(creatorsNeeded) || 1),
        campaign_type: campaignType,
        // A launch's `event_date` carries the start time, because the day and
        // the hour are one arrangement, read as Bengaluru time wherever the
        // person typing it is. A group event's is the day; its
        // sittings carry the times.
        event_date:
            !usesWindow && eventDate
                ? campaignType === "launch" && eventTime
                    ? fromLocalInput(`${eventDate}T${eventTime}`)
                    : new Date(eventDate).toISOString()
                : null,
        start_date: usesWindow && startDate ? new Date(startDate).toISOString() : null,
        end_date: usesWindow && endDate ? new Date(endDate).toISOString() : null,
        // Absent rather than empty on a delivery: there is no venue, and a
        // stored blank reads as a venue somebody forgot to fill in.
        ...(isDelivery
            ? {}
            : {
                  venue_address: venueAddress.trim() || null,
                  venue_instructions: venueInstructions.trim() || null,
                  on_site_contact: onSiteContact.trim() || null,
              }),
        status,
    });

    // What is still missing, read live once they have tried to send it, so the
    // line moves on as each gap is filled instead of naming one already fixed.
    const shownError = error || (tried ? validateBase() : "");

    const submit = async (e, status) => {
        if (e) e.preventDefault();
        setError("");
        const problem = validateBase();
        if (problem) {
            setTried(true);
            return;
        }
        const isDraft = status === "draft";
        (isDraft ? setSavingDraft : setSubmitting)(true);
        try {
            if (isEditing) {
                const { status: _ignored, campaign_type: _fixed, ...changes } =
                    buildPayload(status);
                await api.put(`/brand/campaigns/${editingId}`, changes);
                // Saving an edit on a draft and submitting should do both.
                if (!isDraft && existing?.status === "draft") {
                    await api.post(`/brand/campaigns/${editingId}/publish`);
                    notifySuccess("Submitted for review. We publish it once it is approved");
                } else {
                    notifySuccess("Campaign updated");
                }
                navigate("/brand/campaigns", { replace: true });
                return;
            }

            const { data } = await api.post("/brand/campaigns", buildPayload(status));
            if (pendingCover) {
                const body = new FormData();
                body.append("file", pendingCover);
                try {
                    await api.post(`/brand/campaigns/${data.id}/cover`, body, {
                        headers: { "Content-Type": undefined },
                    });
                } catch {
                    // The brief exists and is the thing that mattered. Losing
                    // it over a picture, and making somebody retype the whole
                    // form, would be the wrong trade — the cover can be added
                    // from the edit screen.
                    notifyError("The campaign was saved, but the cover image wasn't. Add it from Edit.");
                }
            }
            notifySuccess(
                isDraft
                    ? "Draft saved"
                    : "Submitted for review. We publish it once it is approved",
            );
            navigate("/brand/campaigns", { replace: true, state: { newCampaignId: data.id } });
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            (isDraft ? setSavingDraft : setSubmitting)(false);
        }
    };

    const needed = Math.max(1, Number(creatorsNeeded) || 1);
    const rate = Number(budget) || 0;
    const people = `${needed} ${needed === 1 ? "creator" : "creators"}`;
    const totalLine =
        isBarter || rate <= 0
            ? null
            : compensationType === "negotiated"
              ? `About ${formatInr(needed * rate)} for ${people}, once each fee is agreed. Our commission is added on top.`
              : `${formatInr(needed * rate)} for ${people}. Our commission is added on top.`;
    const day = usesWindow ? startDate : eventDate;
    const pay = isBarter
        ? "Barter"
        : rate > 0
          ? `${formatInr(rate)}${isTravel ? " travel allowance" : ""}`
          : null;
    const isDraftOrNew = !isEditing || existing?.status === "draft";
    const blocked =
        (brandProfile?.verification && brandProfile.verification.state !== "verified") ||
        // A lapsed check or an overdue invoice stops a brief going out; editing
        // a live one is not sending it, so that save stays open.
        (Boolean(brandProfile?.publish_block) && isDraftOrNew);
    const detailsDrafted = [
        "brief_dos",
        "brief_donts",
        "mandatory_hashtags",
        "mandatory_mentions",
        "caption_guidance",
    ].some(ai);

    if (loadingProfile) {
        // The same frame and the same two columns the form lands in, so it
        // fills in rather than replacing a different page.
        return (
            <AppPage testid="post-campaign-loading">
                <LoadingAnnouncement>
                    {isEditing ? "Loading campaign…" : "Loading the form…"}
                </LoadingAnnouncement>
                <div
                    data-testid="post-campaign-skeleton"
                    aria-hidden="true"
                    className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]"
                >
                    <div className="space-y-3.5">
                        <Skeleton className="mb-5 h-11 w-64 rounded-md" />
                        {[0, 1, 2, 3, 4].map((n) => (
                            <Skeleton key={n} className="h-[4.75rem] w-full rounded-xl" />
                        ))}
                    </div>
                    <Skeleton className="hidden h-[27.5rem] w-full rounded-xl lg:mt-16 lg:block" />
                </div>
            </AppPage>
        );
    }

    return (
        <AppPage testid="post-campaign-page">
            <div className="mb-5 flex flex-wrap items-center gap-4">
                {isEditing && (
                    <BackLink
                        to="/brand/campaigns"
                        label="Back to campaigns"
                        testid="post-back-btn"
                    />
                )}
                <h1 className="app-title min-w-0">
                    {isEditing ? "Edit campaign" : "Create campaign"}
                </h1>
                {/* **Above the form, and only on a new brief.** Below the
                    fields it is found after they are filled in, and on an edit
                    it would overwrite a live brief from a saved one. */}
                {!isEditing && (
                    <div className="ml-auto">
                        <CampaignTemplates initial={savedCampaigns} onUse={applyTemplate} />
                    </div>
                )}
            </div>
            {isEditing && existing?.status !== "draft" && (
                <p className="-mt-2 mb-5 text-body text-muted-foreground">
                    This campaign is live. Creators see your changes immediately.
                </p>
            )}

            <AlertDialog open={Boolean(draftConflicts)} onOpenChange={(o) => !o && setDraftConflicts(null)}>
                <AlertDialogContent data-testid="brief-writer-conflicts">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Replace your changes?</AlertDialogTitle>
                        <AlertDialogDescription>
                            The new draft has a different{" "}
                            {(draftConflicts?.conflicts || []).map((k) => DRAFT_FIELDS[k]).join(", ")}. Everything else is already updated.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel data-testid="brief-writer-keep">Keep mine</AlertDialogCancel>
                        <AlertDialogAction data-testid="brief-writer-replace" onClick={replaceConflicts}>
                            Use the draft
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <form
                onSubmit={(e) => submit(e, "pending_review")}
                noValidate
                className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]"
            >
                <div className="min-w-0 space-y-3.5">
                    {!isEditing && (
                        <BriefWriter
                            status={brandProfile?.brief_writer}
                            hasDraft={Object.keys(aiValues).length > 0}
                            onDraft={onDraft}
                        />
                    )}

                    <FieldCard
                        label={
                            <>
                                Title
                                <AiMark on={ai("title")} testid="pc-ai-title" />
                            </>
                        }
                    >
                        <input
                            data-testid="pc-title-input"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            maxLength={140}
                            placeholder="Creators will see"
                            className={FIELD}
                        />
                    </FieldCard>

                    <div
                        role="radiogroup"
                        aria-label="Campaign type"
                        data-testid="pc-type-picker"
                        className="grid grid-cols-2 gap-3"
                    >
                        {KINDS.map((k) => (
                            <ChoiceCard
                                key={k.value}
                                label={k.label}
                                line={k.line}
                                on={campaignType === k.value}
                                // The type decides which dates a brief has, so it
                                // is fixed once the campaign exists.
                                disabled={isEditing}
                                onPick={() => setCampaignType(k.value)}
                                testid={`pc-type-${k.value}`}
                            />
                        ))}
                    </div>
                    <AiMark on={ai("campaign_type")} testid="pc-ai-campaign_type" />

                    {/* Only the dates this type actually has. */}
                    {usesWindow ? (
                        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                            <FieldCard
                                label={
                                    <>
                                        {isDelivery ? "First sending date" : "Start date"}
                                        <AiMark on={ai("start_date")} testid="pc-ai-start_date" />
                                    </>
                                }
                            >
                                <input
                                    type="date"
                                    data-testid="pc-start-input"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    className={FIELD}
                                />
                            </FieldCard>
                            <FieldCard
                                label={
                                    <>
                                        {isDelivery ? "Last sending date" : "End date"}
                                        <AiMark on={ai("end_date")} testid="pc-ai-end_date" />
                                    </>
                                }
                            >
                                <input
                                    type="date"
                                    data-testid="pc-end-input"
                                    min={startDate || undefined}
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    className={FIELD}
                                />
                            </FieldCard>
                        </div>
                    ) : (
                        <div
                            className={
                                "grid grid-cols-1 gap-3 " +
                                (campaignType === "launch" ? "sm:grid-cols-3" : "")
                            }
                        >
                            <FieldCard
                                label={
                                    <>
                                        Date
                                        <AiMark on={ai("event_date")} testid="pc-ai-event_date" />
                                    </>
                                }
                            >
                                <input
                                    type="date"
                                    data-testid="pc-event-input"
                                    value={eventDate}
                                    onChange={(e) => setEventDate(e.target.value)}
                                    className={FIELD}
                                />
                            </FieldCard>
                            {/* A launch is one moment, so the hour is part of the
                                arrangement and not something for later. */}
                            {campaignType === "launch" && (
                                <>
                                    <FieldCard
                                        label={
                                            <>
                                                Start time
                                                <AiMark on={ai("event_time")} testid="pc-ai-event_time" />
                                            </>
                                        }
                                    >
                                        <input
                                            type="time"
                                            data-testid="pc-event-time-input"
                                            value={eventTime}
                                            onChange={(e) => setEventTime(e.target.value)}
                                            className={FIELD}
                                        />
                                    </FieldCard>
                                    <FieldCard label="Length in minutes (optional)">
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min={15}
                                            max={1440}
                                            step={15}
                                            data-testid="pc-duration-input"
                                            value={durationMinutes}
                                            onChange={(e) => setDurationMinutes(e.target.value)}
                                            placeholder="120"
                                            className={`${FIELD} stepper-input`}
                                        />
                                    </FieldCard>
                                </>
                            )}
                        </div>
                    )}

                    {/* **The timetable is the brief on this type**, so it is set
                        here and not left to the manager after approval. */}
                    {campaignType === "group_event" && (
                        <div data-testid="pc-sittings" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {sittings.map((row, i) => (
                                <div key={i} className={`${CARD} flex items-center gap-3`}>
                                    <label className="min-w-0 flex-1">
                                        <span className="block text-meta text-muted-foreground">
                                            Time slot {i + 1}
                                        </span>
                                        <input
                                            type="time"
                                            data-testid={`pc-sitting-time-${i}`}
                                            value={row.time}
                                            onChange={(e) => {
                                                const next = [...sittings];
                                                next[i] = { ...next[i], time: e.target.value };
                                                setSittings(next);
                                            }}
                                            className={FIELD}
                                        />
                                    </label>
                                    <label className="w-16 flex-none">
                                        <span className="block text-meta text-muted-foreground">
                                            Places
                                        </span>
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min={1}
                                            data-testid={`pc-sitting-capacity-${i}`}
                                            value={row.capacity}
                                            onChange={(e) => {
                                                const next = [...sittings];
                                                next[i] = { ...next[i], capacity: e.target.value };
                                                setSittings(next);
                                            }}
                                            className={`${FIELD} stepper-input`}
                                        />
                                    </label>
                                    {sittings.length > 1 && (
                                        <button
                                            type="button"
                                            aria-label={`Remove time slot ${i + 1}`}
                                            data-testid={`pc-sitting-remove-${i}`}
                                            onClick={() => setSittings(sittings.filter((_, j) => j !== i))}
                                            className={`-mr-2 grid h-11 w-11 flex-none place-items-center rounded-control hover:bg-muted ${FOCUS}`}
                                        >
                                            <X aria-hidden="true" className="h-4 w-4" />
                                        </button>
                                    )}
                                </div>
                            ))}
                            <button
                                type="button"
                                data-testid="pc-sitting-add"
                                onClick={() => setSittings([...sittings, { time: "", capacity: "4" }])}
                                className={`flex min-h-[4.75rem] items-center justify-center gap-2 rounded-xl bg-muted text-body font-semibold transition-colors duration-150 hover:bg-border ${FOCUS}`}
                            >
                                <Plus aria-hidden="true" className="h-4 w-4" /> Add a time slot
                            </button>
                        </div>
                    )}

                    {lockedBarter ? (
                        // A brief that is *already* barter. The picker is absent
                        // rather than disabled, because the server refuses the
                        // change outright.
                        <div data-testid="pc-compensation-barter-note" className={CARD}>
                            <p className="text-body-lg font-semibold">Barter</p>
                            <p className="mt-0.5 text-meta text-muted-foreground">
                                This campaign is barter. Contact us if you want to change it to paid.
                            </p>
                        </div>
                    ) : (
                        <PillChoice
                            label="Compensation"
                            options={BRAND_COMPENSATION_OPTIONS}
                            value={compensationType}
                            onChange={setCompensationType}
                            testid="pc-compensation-picker"
                            optionTestid={(v) => `pc-compensation-${v}`}
                        />
                    )}
                    <AiMark on={ai("compensation_type")} testid="pc-ai-compensation_type" />

                    {/* A barter brief has no cash figure, so the field is gone
                        rather than sitting there at zero. It has to name the
                        thing instead: "a free meal" that turned out to be one
                        dish is why creators walk away from barter. */}
                    {isBarter ? (
                        <>
                            <FieldCard
                                label="What each creator receives"
                                hint="Describe it and give its approximate value."
                            >
                                <textarea
                                    rows={2}
                                    data-testid={PAYOUT_IDS.barterInput}
                                    value={barterDescription}
                                    onChange={(e) => setBarterDescription(e.target.value)}
                                    maxLength={500}
                                    placeholder="Two seats at the Saturday session, about ₹4,000 each. Extras not included."
                                    className={LONG_FIELD}
                                />
                            </FieldCard>
                            {/* Three answers, because "we have not said" and "no"
                                read differently to somebody crossing the city. */}
                            <PillChoice
                                label="Is travel covered?"
                                options={[
                                    { value: null, label: "Not stated" },
                                    { value: true, label: "Covered" },
                                    { value: false, label: "Not covered" },
                                ]}
                                value={travelAllowance}
                                onChange={setTravelAllowance}
                                testid={PAYOUT_IDS.travelToggle}
                            />
                            {travelAllowance === true && (
                                <FieldCard label="Travel amount per creator (optional)">
                                    <span className="flex items-baseline gap-0.5 text-[1.125rem] font-medium">
                                        ₹
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min="0"
                                            data-testid={PAYOUT_IDS.travelAmount}
                                            value={travelAmount}
                                            onChange={(e) => setTravelAmount(e.target.value)}
                                            className={`${FIELD} stepper-input`}
                                        />
                                    </span>
                                </FieldCard>
                            )}
                        </>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <FieldCard
                                label={
                                    <>
                                        {compensationType === "negotiated"
                                            ? "Guide fee per creator"
                                            : isTravel
                                              ? "Travel allowance per creator"
                                              : "Fee per creator"}
                                        <AiMark
                                            on={ai("budget_per_creator")}
                                            testid="pc-ai-budget_per_creator"
                                        />
                                    </>
                                }
                                hint="They receive 100% of it."
                            >
                                <span className="flex items-baseline gap-0.5 text-[1.125rem] font-medium">
                                    ₹
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        data-testid="pc-budget-input"
                                        value={budget}
                                        onChange={(e) => setBudget(e.target.value)}
                                        className={`${FIELD} stepper-input`}
                                    />
                                </span>
                            </FieldCard>
                            {/* Never prefilled with fee × headcount: a number the
                                form guessed is a number nobody chose. */}
                            <FieldCard
                                label={
                                    <>
                                        Total budget (optional)
                                        <AiMark on={ai("total_budget")} testid="pc-ai-total_budget" />
                                    </>
                                }
                                hint="Fees above this total are blocked."
                            >
                                <span className="flex items-baseline gap-0.5 text-[1.125rem] font-medium">
                                    ₹
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        data-testid={BUDGET.input}
                                        value={totalBudget}
                                        onChange={(e) => setTotalBudget(e.target.value)}
                                        className={`${FIELD} stepper-input`}
                                    />
                                </span>
                            </FieldCard>
                        </div>
                    )}

                    <div
                        data-testid="pc-deliverables"
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                        <StepCard
                            label="Creators"
                            min={1}
                            max={100}
                            value={creatorsNeeded}
                            onChange={setCreatorsNeeded}
                            testid="pc-needed-input"
                        />
                        {Object.keys(DELIVERABLE_TYPES).map((k) => (
                            <StepCard
                                key={k}
                                label={DELIVERABLE_NAMES[k] || DELIVERABLE_TYPES[k]}
                                min={0}
                                max={MAX_DELIVERABLE_QUANTITY}
                                value={String(deliverables[k] || 0)}
                                onChange={(v) => setDeliverables((d) => ({ ...d, [k]: Number(v) || 0 }))}
                                testid={`pc-deliverable-${k}`}
                            />
                        ))}
                    </div>
                    <AiMark on={ai("creators_needed")} testid="pc-ai-creators_needed" />
                    <AiMark on={ai("deliverable_items")} testid="pc-ai-deliverable_items" />

                    <FieldCard
                        label={
                            <>
                                Description
                                <AiMark on={ai("brief")} testid="pc-ai-brief" />
                            </>
                        }
                    >
                        <textarea
                            rows={5}
                            data-testid="pc-brief-input"
                            maxLength={5000}
                            value={brief}
                            onChange={(e) => setBrief(e.target.value)}
                            placeholder="What to film or photograph, the style and the key message."
                            className={LONG_FIELD}
                        />
                    </FieldCard>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <SelectCard
                            label="Type of business"
                            value={category}
                            onChange={setCategory}
                            options={CATEGORY_OPTIONS}
                            placeholder="Choose"
                            testid="pc-category-trigger"
                            optionTestid={(v) => `pc-category-${v}`}
                        />
                        <SelectCard
                            label="Area"
                            value={area}
                            onChange={setArea}
                            options={areaOptions.map((a) => ({ value: a, label: a }))}
                            placeholder="Choose"
                            testid="pc-area-trigger"
                            optionTestid={(v) => `pc-area-${v.replace(/\s+/g, "-")}`}
                        />
                    </div>
                    <AiMark on={ai("category")} testid="pc-ai-category" />
                    <AiMark on={ai("area")} testid="pc-ai-area" />

                    {/* **Absent, not disabled, on a delivery.** There is no venue
                        to give an address for: the parcel goes to the address on
                        each creator's own profile. */}
                    {isDelivery ? (
                        <p
                            data-testid="pc-delivery-note"
                            className="px-5 text-body text-muted-foreground"
                        >
                            Each creator confirms their address before you send anything.
                        </p>
                    ) : (
                        <FieldCard
                            label={
                                <>
                                    Address (optional)
                                    <AiMark on={ai("venue_address")} testid="pc-ai-venue_address" />
                                </>
                            }
                        >
                            <input
                                data-testid="pc-venue-input"
                                value={venueAddress}
                                onChange={(e) => setVenueAddress(e.target.value)}
                                maxLength={500}
                                placeholder="Venue"
                                className={FIELD}
                            />
                        </FieldCard>
                    )}

                    {/* Everything from here down already has a sensible answer,
                        printed on the closed row. */}
                    <div className="space-y-3 pt-4">
                        <h2 className="px-1 text-h3 font-semibold">Already set for you</h2>

                        {detailsDrafted ? (
                            <p data-testid="pc-ai-brief-details" className="px-1 text-meta text-muted-foreground">
                                <AiMark on testid="pc-ai-brief-details-mark" /> Filled in from your draft. The disclosure line and #ad are always added.
                            </p>
                        ) : null}
                        <BriefDetailsEditor value={briefDetails} onChange={setBriefDetails} />

                        {/* **Personal table only**: the one type where the creator
                            picks the time, so the one where "not Mondays" and
                            "afternoons only" have an answer. */}
                        {campaignType === "personal_table" && (
                            <More
                                title="Available days and hours"
                                now={
                                    restrictedDays.length || shootWindows.length
                                        ? "Selected times only"
                                        : "Any day, any time"
                                }
                                testid="pc-more-hours"
                            >
                                <ShootPreferences
                                    days={restrictedDays}
                                    windows={shootWindows}
                                    onChange={({ days, windows }) => {
                                        setRestrictedDays(days);
                                        setShootWindows(windows);
                                    }}
                                />
                            </More>
                        )}

                        {!isDelivery && (
                            <More
                                title="Arrival details"
                                now={
                                    [
                                        venueInstructions.trim() || onSiteContact.trim()
                                            ? "Notes added"
                                            : "No notes yet",
                                        requiresSlotConfirmation
                                            ? "you confirm each booking"
                                            : "bookings are confirmed automatically",
                                    ].join(", ")
                                }
                                testid="pc-more-venue"
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <FieldCard label="Arrival instructions">
                                        <input
                                            data-testid="pc-venue-instructions-input"
                                            value={venueInstructions}
                                            onChange={(e) => setVenueInstructions(e.target.value)}
                                            maxLength={1000}
                                            placeholder="For example: ask for the events desk"
                                            className={FIELD}
                                        />
                                    </FieldCard>
                                    <FieldCard label="On-site contact">
                                        <input
                                            data-testid="pc-onsite-contact-input"
                                            value={onSiteContact}
                                            onChange={(e) => setOnSiteContact(e.target.value)}
                                            maxLength={200}
                                            placeholder="Name and number"
                                            className={FIELD}
                                        />
                                    </FieldCard>
                                </div>
                                <ToggleCard
                                    id="pc-slot-confirmation"
                                    testid="pc-slot-confirmation"
                                    label="Confirm each booking manually"
                                    line="Off: a creator who books a time is confirmed. On: you approve each booking first."
                                    checked={requiresSlotConfirmation}
                                    onChange={setRequiresSlotConfirmation}
                                />
                            </More>
                        )}

                        <More
                            title="Content review"
                            now={`${
                                requiresDraft
                                    ? `Draft review within ${draftReviewDays || DEFAULT_DRAFT_REVIEW_DAYS} days`
                                    : "No draft review"
                            }, ${revisionsIncluded || 0} rounds of changes`}
                            testid="pc-more-review"
                        >
                            <ToggleCard
                                id="pc-requires-draft"
                                testid="pc-requires-draft"
                                label="Review a draft first"
                                line="The creator sends a draft and publishes only after it is approved."
                                checked={requiresDraft}
                                onChange={setRequiresDraft}
                            />
                            {requiresDraft && (
                                <div>
                                    <StepCard
                                        label="Days to review a draft"
                                        min={DRAFT_REVIEW_DAYS_MIN}
                                        max={DRAFT_REVIEW_DAYS_MAX}
                                        value={draftReviewDays}
                                        onChange={setDraftReviewDays}
                                        testid={REVIEW_WINDOW.days}
                                    />
                                    <p className="mt-2 px-1 text-meta text-muted-foreground">
                                        If there is no response in that time, the draft is approved automatically.
                                    </p>
                                </div>
                            )}
                            {/* Asked whether or not drafts are reviewed: sending
                                live content back counts too. */}
                            <div>
                                <StepCard
                                    label="Rounds of changes included"
                                    min={REVISIONS_INCLUDED_MIN}
                                    max={REVISIONS_INCLUDED_MAX}
                                    value={revisionsIncluded}
                                    onChange={setRevisionsIncluded}
                                    testid={REVISIONS.briefField}
                                />
                                <AiMark on={ai("revisions_included")} testid="pc-ai-revisions_included" />
                                <p className="mt-2 px-1 text-meta text-muted-foreground">
                                    Creators see this before applying, and it can't change once they are accepted. You can ask a creator for one extra round.
                                </p>
                            </div>
                        </More>

                        {/* Two of the three things that decide whether a creator
                            takes the job, so both are printed on the closed row. */}
                        <More
                            title="Disclosure and usage rights"
                            now={`${DISCLOSURE_LABELS[requiredDisclosure]}, ${USAGE_RIGHTS[usageRights]}`}
                            testid="pc-more-terms"
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <SelectCard
                                    label="Disclosure label"
                                    value={requiredDisclosure}
                                    onChange={setRequiredDisclosure}
                                    options={asOptions(DISCLOSURE_LABELS)}
                                    testid="pc-disclosure"
                                />
                                <SelectCard
                                    label="Usage rights"
                                    value={usageRights}
                                    onChange={(v) => {
                                        setUsageRights(v);
                                        if (!needsDuration(v)) setUsageDuration("");
                                    }}
                                    options={asOptions(USAGE_RIGHTS)}
                                    testid="pc-usage"
                                />
                            </div>
                            <AiMark on={ai("required_disclosure")} testid="pc-ai-required_disclosure" />
                            {/* Open-ended paid usage is a buyout under a smaller
                                name, so the server refuses it and the form asks. */}
                            {needsDuration(usageRights) && (
                                <FieldCard label="Number of days">
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={1}
                                        max={3650}
                                        data-testid="pc-usage-days"
                                        value={usageDuration}
                                        onChange={(e) => setUsageDuration(e.target.value)}
                                        placeholder="90"
                                        className={`${FIELD} stepper-input`}
                                    />
                                </FieldCard>
                            )}
                            <p className="px-1 text-meta text-muted-foreground">
                                Every campaign needs a label, including gifted ones.
                            </p>
                        </More>

                        <More
                            title="Visibility"
                            now={VISIBILITY_OPTIONS.find((o) => o.value === visibility)?.label}
                            testid="pc-more-visibility"
                        >
                            <PillChoice
                                label="Visibility"
                                options={VISIBILITY_OPTIONS}
                                value={visibility}
                                onChange={setVisibility}
                                testid={VISIBILITY.picker}
                                optionTestid={VISIBILITY.option}
                            />
                        </More>
                    </div>

                    {/* Tags exist once the brief does: suggested in the background
                        after a save, confirmed here by the brand. */}
                    {isEditing ? <BriefTags campaignId={editingId} /> : null}
                </div>

                <aside className="min-w-0 space-y-3.5 lg:sticky lg:top-5">
                    <BriefPhoto
                        campaign={{
                            id: editingId || "new",
                            title: title || "Campaign",
                            brand_name: brandProfile?.business_name,
                            cover_image_url: pendingPreview || coverUrl,
                        }}
                        ratio="min-h-[17rem] lg:min-h-[25rem]"
                    >
                        <p className="truncate text-body">{brandProfile?.business_name}</p>
                        <p className="app-name mt-1 line-clamp-3 break-words text-[2rem] leading-[1.05]">
                            {title.trim() || "Title"}
                        </p>
                        {(day || pay) && (
                            <p className="mt-4 flex flex-wrap gap-2">
                                {[day && formatDate(`${day}T12:00:00+05:30`), pay]
                                    .filter(Boolean)
                                    .map((t) => (
                                        <span
                                            key={t}
                                            className="rounded-chip bg-card px-3 py-1 text-meta font-medium text-foreground"
                                        >
                                            {t}
                                        </span>
                                    ))}
                            </p>
                        )}
                    </BriefPhoto>

                    {/* Optional: a brief with no picture still gets a drawn one,
                        so this never stands between a brand and posting. */}
                    <ImageUploadField
                        label="Cover image (optional)"
                        shape="none"
                        value={coverUrl}
                        onChange={setCoverUrl}
                        onFile={setPendingCover}
                        endpoint={isEditing ? `/brand/campaigns/${editingId}/cover` : undefined}
                        responseKey="cover_image_url"
                        maxBytes={brandProfile?.uploads?.max_image_bytes || FALLBACK_MAX_IMAGE_BYTES}
                        acceptedMimes={
                            brandProfile?.uploads?.accepted_image_mime_types || FALLBACK_IMAGE_MIMES
                        }
                        testids={{
                            input: COVER.input,
                            choose: COVER.choose,
                            remove: COVER.remove,
                            preview: COVER.preview,
                            error: COVER.error,
                        }}
                    />

                    {/* **Beside the button, not after it.** As a toast it arrived
                        after the work and named the state rather than the fix. */}
                    <PublishGate
                        verification={brandProfile?.verification}
                        trust={brandProfile?.trust}
                        block={brandProfile?.publish_block}
                        reviewReason={existing?.status === "draft" ? existing?.review_reason : null}
                    />

                    {shownError && <ErrorNote testid="pc-error">{shownError}</ErrorNote>}

                    <div className="flex flex-wrap gap-2.5">
                        {/* On a live campaign there is no draft to save back to. */}
                        {isDraftOrNew && (
                            <button
                                type="button"
                                data-testid="pc-save-draft-btn"
                                onClick={(e) => submit(e, "draft")}
                                disabled={submitting || savingDraft}
                                className={`h-[3.25rem] flex-1 whitespace-nowrap rounded-control border border-line bg-card px-5 text-body font-semibold transition-colors duration-150 hover:bg-muted disabled:opacity-60 ${FOCUS}`}
                            >
                                {savingDraft ? "Saving…" : "Save draft"}
                            </button>
                        )}
                        <button
                            type="submit"
                            data-testid="pc-publish-btn"
                            // Disabled rather than allowed and refused: the reason
                            // is on screen directly above it.
                            disabled={submitting || savingDraft || blocked}
                            className={`h-[3.25rem] flex-[1.3] whitespace-nowrap rounded-control bg-primary px-5 text-body font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 disabled:opacity-50 ${FOCUS}`}
                        >
                            {submitting
                                ? isDraftOrNew
                                    ? "Sending…"
                                    : "Saving…"
                                : isDraftOrNew
                                  ? "Submit for review"
                                  : "Save changes"}
                        </button>
                    </div>
                    {totalLine && (
                        <p data-testid="pc-total" className="text-center text-body text-muted-foreground">
                            {totalLine}
                        </p>
                    )}

                    {/* **Who runs it is not a question, so this is not a picker.**
                        Our team runs every campaign posted here. The two promises
                        under it are what a brand is asked to trust at exactly this
                        moment, in the server's own words. */}
                    <div
                        data-testid={EXECUTION.weareRun}
                        className="space-y-2.5 rounded-xl bg-muted p-5 text-meta text-muted-foreground"
                    >
                        <p className="text-body font-semibold text-foreground">
                            {weareRun ? weareRun.title : "Our team runs this campaign"}
                        </p>
                        <p>{weareRun ? weareRun.line : MANAGED_NOTE}</p>
                        <p>{REFUND_TERMS}</p>
                        <p data-testid={EXECUTION.commissionTerms}>{COMMISSION_TERMS}</p>
                    </div>
                </aside>
            </form>
        </AppPage>
    );
}
