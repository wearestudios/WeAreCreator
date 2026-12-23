import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { notifyError, notifySuccess } from "@/lib/feedback";
import {
    ArrowLeft,
    ArrowRight,
    CalendarDays,
    IndianRupee,
    Loader2,
    Save,
    Send,
    Users,
} from "lucide-react";
import { api, formatApiError } from "@/lib/api";
// Note what is imported: the brand list, never the full one. Barter is a WeAre
// arrangement and the server refuses it on this route — the option is absent
// from this form rather than present and disabled, so there is nothing here to
// enable with a devtools attribute edit.
import { BRAND_COMPENSATION_OPTIONS } from "@/lib/compensation";
import { CATEGORY_OPTIONS } from "@/lib/categories";
import {
    COMMISSION_TERMS,
    MANAGED_NOTE,
    REFUND_TERMS,
    weareRunReason,
} from "@/lib/execution";
import { dayKey, timeKey } from "@/lib/time";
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
import { Navbar } from "@/components/Navbar";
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
import DeliverablePicker, {
    emptyDeliverables,
    fromDeliverableItems,
    toDeliverableItems,
} from "@/components/DeliverablePicker";
import ImageUploadField, {
    FALLBACK_IMAGE_MIMES,
    FALLBACK_MAX_IMAGE_BYTES,
} from "@/components/ImageUploadField";
import {
    FormPageSkeleton,
    LoadingAnnouncement,
} from "@/components/data/PageSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

// An ISO timestamp back into the yyyy-mm-dd an <input type="date"> expects.
//
// **The IST date, not the UTC one.** `toISOString()` is UTC, so an event at
// 00:30 on the 1st reads back as the 31st and the brand re-saves the wrong
// day without touching the field.
const toDateInput = (iso) => dayKey(iso);

export default function PostCampaign() {
    const navigate = useNavigate();
    // Same form, two jobs: /campaigns/new creates, /campaigns/:id/edit corrects.
    const { id: editingId } = useParams();
    const isEditing = Boolean(editingId);

    const [brandProfile, setBrandProfile] = useState(null);
    const [loadingProfile, setLoadingProfile] = useState(true);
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

    // Preload the brand profile so we can pre-fill area + category and offer area suggestions.
    useEffect(() => {
        let cancelled = false;
        (async () => {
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

            if (!cancelled) setLoadingProfile(false);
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
        if (!title.trim()) return "Please enter a campaign title.";
        if (!brief.trim()) return "Please add a brief.";
        if (toDeliverableItems(deliverables).length === 0)
            return "What are you asking for? Pick at least one deliverable.";
        // A draft that heard "barter" leaves this unselected on purpose.
        if (!lockedBarter && !compensationType) return "Choose how this brief pays.";
        if (!isBarter) {
            const budgetNum = Number(budget);
            if (!Number.isFinite(budgetNum) || budgetNum < 0)
                return "Please enter a valid budget per creator.";
            // `Number("")` is `0`, which is finite and not negative — so an
            // empty box used to post a fixed-fee brief that pays nothing.
            // There is exactly one way to say "no money" here and it is
            // barter, which has to say what the creator gets instead. A
            // *negotiated* brief with no guide price is ordinary and stays
            // allowed; every surface reads that zero as "no figure named".
            if (isTravel && budgetNum <= 0)
                return "Enter the travel allowance each creator gets.";
            if (compensationType === "fixed" && budgetNum <= 0)
                return "A fixed-fee brief needs a fee. Enter what each creator is paid, or switch to negotiated or barter.";
        } else if (!barterDescription.trim()) {
            // The server refuses this too (`_refuse_unstated_barter`), on
            // every write path. Here so a brand hears it with the box in
            // front of them rather than after pressing Post — and the
            // sentence is the form's own, because the server's is written
            // for an API response.
            return "Say what the creator gets — the meal, the stay, the product, and roughly what it is worth.";
        }
        if (needsDuration(usageRights) && !Number(usageDuration))
            return "Paid usage runs for a set period — say how many days.";
        if (!category) return "Please pick a category.";
        if (!area) return "Please pick an area.";
        const needed = Number(creatorsNeeded);
        if (!Number.isFinite(needed) || needed < 1)
            return "How many creators do you need?";
        if (usesWindow) {
            if (!startDate || !endDate)
                return isDelivery
                    ? "A delivery runs over a window — pick both dates."
                    : "A personal table runs over a window — pick both dates.";
            if (new Date(endDate) < new Date(startDate))
                return "End date cannot be before the start date.";
        } else if (!eventDate) {
            return "Pick the day the event happens.";
        } else if (campaignType === "launch" && !eventTime) {
            // Everybody arrives at once, so the hour is the arrangement.
            return "Pick the time it starts.";
        } else if (campaignType === "group_event") {
            const filled = sittings.filter((r) => r.time);
            if (!filled.length)
                return "A group event runs in sittings — add at least one time.";
            if (new Set(filled.map((r) => r.time)).size !== filled.length)
                return "Two sittings can't start at the same time.";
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
        // Both omitted on a barter brief: the fields aren't rendered, so
        // Number("") would silently write the fee down to zero.
        ...(isBarter
            ? {}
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
                          starts_at: new Date(`${eventDate}T${r.time}`).toISOString(),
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
        // the hour are one arrangement. A group event's is the day; its
        // sittings carry the times.
        event_date:
            !usesWindow && eventDate
                ? new Date(
                      campaignType === "launch" && eventTime
                          ? `${eventDate}T${eventTime}`
                          : eventDate,
                  ).toISOString()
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

    const submit = async (e, status) => {
        if (e) e.preventDefault();
        setError("");
        const problem = validateBase();
        if (problem) {
            setError(problem);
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
                    notifySuccess("Sent for review — we'll publish it once we've read it");
                } else {
                    notifySuccess("Campaign updated");
                }
                navigate("/dashboard", { replace: true });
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
                    notifyError("Campaign saved, but the cover image didn't upload. Add it from Edit.");
                }
            }
            notifySuccess(
                isDraft
                    ? "Draft saved to your dashboard"
                    : "Sent for review — we'll publish it once we've read it",
            );
            navigate("/dashboard", { replace: true, state: { newCampaignId: data.id } });
        } catch (err) {
            setError(formatApiError(err));
        } finally {
            (isDraft ? setSavingDraft : setSubmitting)(false);
        }
    };

    if (loadingProfile) {
        // The real page is Navbar + max-w-3xl main, so the skeleton is too. The
        // old version centred a spinner in the whole viewport, which meant the
        // form did not so much arrive as replace a different page.
        return (
            <div
                data-testid="post-campaign-loading"
                className="min-h-screen bg-background text-foreground grain-page"
            >
                <Navbar />
                <main className="mx-auto max-w-3xl px-6 py-12 md:py-16">
                    <LoadingAnnouncement>
                        {isEditing ? "Loading campaign…" : "Loading the form…"}
                    </LoadingAnnouncement>
                    <Skeleton className="h-3 w-24" aria-hidden="true" />
                    <div className="mt-6">
                        <FormPageSkeleton
                            testid="post-campaign-skeleton"
                            sections={[
                                // The type picker: three cards, then the dates.
                                { fields: 1, columns: false },
                                { fields: 3 },
                                { fields: 2, columns: true },
                                { fields: 2, columns: true },
                            ]}
                        />
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div
            data-testid="post-campaign-page"
            className="min-h-screen bg-background text-foreground grain-page"
        >
            <Navbar />
            <main className="mx-auto max-w-3xl px-6 py-12 md:py-16">
                <button
                    type="button"
                    onClick={() => navigate("/dashboard")}
                    data-testid="post-back-btn"
                    className="inline-flex items-center gap-1.5 text-label text-muted-foreground transition-colors duration-200 hover:text-primary"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Dashboard
                </button>

                {/* **Above the form, and only on a new brief.** A template
                    picker below the fields is one somebody finds after they
                    have filled them in, which is the one moment it is worth
                    nothing; and offering "start from a template" on an edit
                    would mean overwriting a live brief from a saved one. */}
                {!isEditing && (
                    <div className="mt-6">
                        <CampaignTemplates onUse={applyTemplate} />
                    </div>
                )}
                <AlertDialog open={Boolean(draftConflicts)} onOpenChange={(o) => !o && setDraftConflicts(null)}>
                    <AlertDialogContent data-testid="brief-writer-conflicts">
                        <AlertDialogHeader>
                            <AlertDialogTitle>Replace what you changed?</AlertDialogTitle>
                            <AlertDialogDescription>
                                The new draft has different{" "}
                                {(draftConflicts?.conflicts || []).map((k) => DRAFT_FIELDS[k]).join(", ")}.
                                Everything else has been updated already.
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

                <p className="mt-6 text-label text-primary">
                    {isEditing ? "Edit campaign" : "New campaign"}
                </p>
                <h1 className="app-title mt-3">
                    {/* Not "a paid brief" any more: barter is postable here,
                        and a header saying otherwise is the page arguing
                        with the picker three sections down. */}
                    {isEditing ? "Change the brief." : "Post a brief."}
                </h1>
                <p className="mt-6 max-w-xl text-body leading-relaxed text-muted-foreground">
                    {isEditing
                        ? existing?.status === "draft"
                            ? "This is still a draft — nobody can see it yet. Send it for review when you're ready."
                            : "This brief is live. Changes show up on the creator feed straight away."
                        : "We read every brief before it goes out, usually the same day. Save as a draft if you want to polish it first."}
                </p>

                {!isEditing && (
                    <div className="mt-8">
                        <BriefWriter
                            status={brandProfile?.brief_writer}
                            hasDraft={Object.keys(aiValues).length > 0}
                            onDraft={onDraft}
                        />
                    </div>
                )}
                <form
                    onSubmit={(e) => submit(e, "pending_review")}
                    noValidate
                    className="mt-12 space-y-8"
                >
                    <section className="space-y-5">
                        <p className="text-label text-muted-foreground">
                            What kind of campaign
                            <AiMark on={ai("campaign_type")} testid="pc-ai-campaign_type" />
                        </p>
                        <div data-testid="pc-type-picker" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {[
                                {
                                    value: "launch",
                                    label: "Launch",
                                    blurb: "One day. Everyone comes at once.",
                                },
                                {
                                    value: "group_event",
                                    label: "Group event",
                                    blurb: "One day, in timed groups.",
                                },
                                {
                                    value: "personal_table",
                                    label: "Personal table",
                                    blurb: "A window creators book into.",
                                },
                                {
                                    value: "delivery",
                                    label: "Delivery",
                                    blurb: "You send it. They shoot it at home.",
                                },
                            ].map((opt) => {
                                const on = campaignType === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        aria-pressed={on}
                                        disabled={isEditing}
                                        data-testid={`pc-type-${opt.value}`}
                                        onClick={() => setCampaignType(opt.value)}
                                        className={
                                            "rounded-md border p-5 text-left transition-colors duration-200 disabled:opacity-50 " +
                                            (on
                                                ? "border-primary bg-primary/10"
                                                : "border-border bg-card/60 hover:border-tint/30")
                                        }
                                    >
                                        <span
                                            className={
                                                "block text-meta " +
                                                (on ? "text-primary" : "text-foreground")
                                            }
                                        >
                                            {opt.label}
                                        </span>
                                        <span className="mt-1.5 block text-meta leading-relaxed text-muted-foreground">
                                            {opt.blurb}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        {isEditing && (
                            <p className="text-meta text-muted-foreground">
                                The type is fixed once a campaign exists — it decides which
                                dates the brief carries.
                            </p>
                        )}

                        {/* Only the dates this type actually has. */}
                        {usesWindow ? (
                            <div className="grid gap-5 md:grid-cols-2">
                                <div>
                                    <Label htmlFor="pc-start" className="text-label text-muted-foreground">
                                        {/* Nothing is bookable on a delivery —
                                            the window is when you post it. */}
                                        {isDelivery ? "Sending from" : "Bookable from"}
                                        <AiMark on={ai("start_date")} testid="pc-ai-start_date" />
                                    </Label>
                                    <div className="relative mt-2">
                                        <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="pc-start"
                                            data-testid="pc-start-input"
                                            type="date"
                                            value={startDate}
                                            onChange={(e) => setStartDate(e.target.value)}
                                            className="h-11 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <Label htmlFor="pc-end" className="text-label text-muted-foreground">
                                        {isDelivery ? "Sent by" : "Until"}
                                        <AiMark on={ai("end_date")} testid="pc-ai-end_date" />
                                    </Label>
                                    <div className="relative mt-2">
                                        <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="pc-end"
                                            data-testid="pc-end-input"
                                            type="date"
                                            value={endDate}
                                            onChange={(e) => setEndDate(e.target.value)}
                                            className="h-11 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                        />
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-5">
                                <div className="grid gap-5 md:grid-cols-3">
                                    <div>
                                        <Label htmlFor="pc-event" className="text-label text-muted-foreground">
                                            Which day
                                            <AiMark on={ai("event_date")} testid="pc-ai-event_date" />
                                        </Label>
                                        <div className="relative mt-2">
                                            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                            <Input
                                                id="pc-event"
                                                data-testid="pc-event-input"
                                                type="date"
                                                value={eventDate}
                                                onChange={(e) => setEventDate(e.target.value)}
                                                className="h-11 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                            />
                                        </div>
                                    </div>

                                    {/* A launch is one moment, so the hour is
                                        part of the arrangement rather than
                                        something a manager fills in later. */}
                                    {campaignType === "launch" && (
                                        <>
                                            <div>
                                                <Label htmlFor="pc-event-time" className="text-label text-muted-foreground">
                                                    Starts at
                                                    <AiMark on={ai("event_time")} testid="pc-ai-event_time" />
                                                </Label>
                                                <Input
                                                    id="pc-event-time"
                                                    data-testid="pc-event-time-input"
                                                    type="time"
                                                    value={eventTime}
                                                    onChange={(e) => setEventTime(e.target.value)}
                                                    className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="pc-duration" className="text-label text-muted-foreground">
                                                    Runs for (optional)
                                                </Label>
                                                <Input
                                                    id="pc-duration"
                                                    data-testid="pc-duration-input"
                                                    type="number"
                                                    min={15}
                                                    max={1440}
                                                    step={15}
                                                    placeholder="Minutes"
                                                    value={durationMinutes}
                                                    onChange={(e) => setDurationMinutes(e.target.value)}
                                                    className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                                />
                                            </div>
                                        </>
                                    )}
                                </div>

                                {/* **The timetable is the brief on this
                                    type.** "Three sittings, six creators
                                    each" is what the brand is buying and what
                                    a creator is deciding whether they can
                                    make, so it is set here rather than left
                                    to the manager after approval. */}
                                {campaignType === "group_event" && (
                                    <div data-testid="pc-sittings">
                                        <Label className="text-label text-muted-foreground">
                                            Sittings
                                        </Label>
                                        <div className="mt-2 space-y-2">
                                            {sittings.map((row, i) => (
                                                <div key={i} className="flex flex-wrap items-center gap-2">
                                                    <Input
                                                        type="time"
                                                        aria-label={`Sitting ${i + 1} time`}
                                                        data-testid={`pc-sitting-time-${i}`}
                                                        value={row.time}
                                                        onChange={(e) => {
                                                            const next = [...sittings];
                                                            next[i] = { ...next[i], time: e.target.value };
                                                            setSittings(next);
                                                        }}
                                                        className="h-11 w-36 border-border bg-card/60 focus-visible:ring-primary"
                                                    />
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        aria-label={`Sitting ${i + 1} places`}
                                                        data-testid={`pc-sitting-capacity-${i}`}
                                                        value={row.capacity}
                                                        onChange={(e) => {
                                                            const next = [...sittings];
                                                            next[i] = { ...next[i], capacity: e.target.value };
                                                            setSittings(next);
                                                        }}
                                                        className="h-11 w-24 border-border bg-card/60 focus-visible:ring-primary"
                                                    />
                                                    <span className="text-meta text-muted-foreground">places</span>
                                                    {sittings.length > 1 && (
                                                        <button
                                                            type="button"
                                                            data-testid={`pc-sitting-remove-${i}`}
                                                            onClick={() =>
                                                                setSittings(sittings.filter((_, j) => j !== i))
                                                            }
                                                            className="min-h-[2.75rem] text-label text-muted-foreground transition-colors duration-200 hover:text-foreground sm:min-h-0"
                                                        >
                                                            Remove
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                        <button
                                            type="button"
                                            data-testid="pc-sitting-add"
                                            onClick={() =>
                                                setSittings([...sittings, { time: "", capacity: "4" }])
                                            }
                                            className="mt-2 inline-flex min-h-[2.75rem] items-center text-label text-primary transition-colors duration-200 hover:text-primary-hover sm:min-h-0"
                                        >
                                            Add a sitting
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* **What the post has to say, and what happens to
                            it afterwards.** Sits with the brief rather than in
                            a settings drawer: these are two of the three
                            things that decide whether a creator takes the job,
                            and a usage grant discovered at delivery is a
                            renegotiation nobody has leverage in. */}
                        <div className="grid gap-5 md:grid-cols-2">
                            <div>
                                <Label
                                    htmlFor="pc-disclosure"
                                    className="text-label text-muted-foreground"
                                >
                                    Disclosure the post must carry
                                    <AiMark on={ai("required_disclosure")} testid="pc-ai-required_disclosure" />
                                </Label>
                                <select
                                    id="pc-disclosure"
                                    data-testid="pc-disclosure"
                                    value={requiredDisclosure}
                                    onChange={(e) => setRequiredDisclosure(e.target.value)}
                                    className="mt-2 h-11 w-full rounded-md border border-border bg-card/60 px-3 text-meta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    {Object.entries(DISCLOSURE_LABELS).map(([k, label]) => (
                                        <option key={k} value={k}>
                                            {label}
                                        </option>
                                    ))}
                                </select>
                                <p className="mt-2 text-meta leading-relaxed text-muted-foreground">
                                    Required on every brief — a gifted post is an ad too.
                                    Confirmed again at review before anything is approved.
                                </p>
                            </div>

                            <div>
                                <Label
                                    htmlFor="pc-usage"
                                    className="text-label text-muted-foreground"
                                >
                                    What you may do with the content
                                </Label>
                                <select
                                    id="pc-usage"
                                    data-testid="pc-usage"
                                    value={usageRights}
                                    onChange={(e) => {
                                        setUsageRights(e.target.value);
                                        if (!needsDuration(e.target.value)) setUsageDuration("");
                                    }}
                                    className="mt-2 h-11 w-full rounded-md border border-border bg-card/60 px-3 text-meta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    {Object.entries(USAGE_RIGHTS).map(([k, label]) => (
                                        <option key={k} value={k}>
                                            {label}
                                        </option>
                                    ))}
                                </select>
                                {/* The period appears only where it means
                                    something. Open-ended paid usage is a
                                    buyout under a smaller name, so the server
                                    refuses it and the form asks. */}
                                {needsDuration(usageRights) && (
                                    <div className="mt-3">
                                        <Label
                                            htmlFor="pc-usage-days"
                                            className="text-label text-muted-foreground"
                                        >
                                            For how many days
                                        </Label>
                                        <Input
                                            id="pc-usage-days"
                                            data-testid="pc-usage-days"
                                            type="number"
                                            min={1}
                                            max={3650}
                                            placeholder="e.g. 90"
                                            value={usageDuration}
                                            onChange={(e) => setUsageDuration(e.target.value)}
                                            className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* **Personal table only**, because it is the only
                            type where the creator picks the time — and so the
                            only one where "not Mondays" and "afternoons only"
                            are answerable. The server refuses these two on the
                            other types outright, so this is the form agreeing
                            with the API rather than deciding on its own. */}
                        {campaignType === "personal_table" && (
                            <ShootPreferences
                                days={restrictedDays}
                                windows={shootWindows}
                                onChange={({ days, windows }) => {
                                    setRestrictedDays(days);
                                    setShootWindows(windows);
                                }}
                            />
                        )}
                    </section>

                    <section className="space-y-5">
                        <p className="text-label text-muted-foreground">
                            The brief
                        </p>
                        <div>
                            <Label htmlFor="pc-title" className="text-label text-muted-foreground">
                                Campaign title
                                <AiMark on={ai("title")} testid="pc-ai-title" />
                            </Label>
                            <Input
                                id="pc-title"
                                data-testid="pc-title-input"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                maxLength={140}
                                className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                placeholder="e.g. Two reels for the spring range"
                            />
                        </div>
                        <div>
                            <Label htmlFor="pc-brief" className="text-label text-muted-foreground">
                                Brief
                                <AiMark on={ai("brief")} testid="pc-ai-brief" />
                            </Label>
                            <Textarea
                                id="pc-brief"
                                data-testid="pc-brief-input"
                                rows={5}
                                maxLength={5000}
                                value={brief}
                                onChange={(e) => setBrief(e.target.value)}
                                className="mt-2 min-h-[140px] border-border bg-card/60 focus-visible:ring-primary"
                                placeholder="What the campaign is about, the vibe you're after, dates, and anything creators should know upfront."
                            />
                        </div>
                        <div>
                            <Label className="text-label text-muted-foreground">
                                Deliverables
                                <AiMark on={ai("deliverable_items")} testid="pc-ai-deliverable_items" />
                            </Label>
                            {/* Counted, not written. Anything about *how* —
                                a hashtag, a handle to tag, a turnaround —
                                belongs in the brief above, which is the field
                                a creator reads before deciding. */}
                            {/* The copy used to send tags to the brief box.
                                They have their own fields now — a hashtag
                                buried in a paragraph is one a creator reads
                                once and a reviewer cannot check against. */}
                            <p className="mt-1 text-meta text-muted-foreground">
                                How many of each. Tags, do's and don'ts have
                                their own fields below.
                            </p>
                            <div className="mt-3">
                                <DeliverablePicker
                                    value={deliverables}
                                    onChange={setDeliverables}
                                    testid="pc-deliverables"
                                />
                            </div>
                        </div>
                        {/* Directly under the deliverables, because it is the
                            other half of "what are you asking for" — and
                            collapsed, because a brief with none of it is a
                            perfectly good brief and six empty boxes here read
                            as six more things to do before posting. */}
                        {["brief_dos", "brief_donts", "mandatory_hashtags", "mandatory_mentions", "caption_guidance"].some(ai) ? (
                            <p data-testid="pc-ai-brief-details" className="text-meta text-muted-foreground">
                                <AiMark on testid="pc-ai-brief-details-mark" />
                                {" "}The do's, don'ts and tags below came from the draft — the
                                disclosure line and #ad are always added.
                            </p>
                        ) : null}
                        <BriefDetailsEditor
                            value={briefDetails}
                            onChange={setBriefDetails}
                        />
                        <div>
                            {/* Optional, and said so: a brief with no picture
                                still gets a generated cover, so this is never
                                the thing standing between a brand and posting. */}
                            <ImageUploadField
                                label="Cover image (optional)"
                                hint="Shown on the brief in the app and on the link when it's shared. Landscape, 16:9 — a photo of the place or the product works best."
                                shape="cover"
                                value={coverUrl}
                                onChange={setCoverUrl}
                                onFile={setPendingCover}
                                endpoint={
                                    isEditing
                                        ? `/brand/campaigns/${editingId}/cover`
                                        : undefined
                                }
                                responseKey="cover_image_url"
                                maxBytes={
                                    brandProfile?.uploads?.max_image_bytes ||
                                    FALLBACK_MAX_IMAGE_BYTES
                                }
                                acceptedMimes={
                                    brandProfile?.uploads?.accepted_image_mime_types ||
                                    FALLBACK_IMAGE_MIMES
                                }
                                testids={{
                                    input: COVER.input,
                                    choose: COVER.choose,
                                    remove: COVER.remove,
                                    preview: COVER.preview,
                                    error: COVER.error,
                                }}
                            />
                        </div>
                    </section>

                    <section className="space-y-5">
                        <p className="text-label text-muted-foreground">
                            Money & scope
                            <AiMark on={ai("compensation_type")} testid="pc-ai-compensation_type" />
                        </p>

                        {lockedBarter ? (
                            // A brief that is *already* barter. The picker is
                            // absent rather than disabled, because the server
                            // refuses the change outright and a control that
                            // posts a 422 is worse than no control.
                            <div
                                data-testid="pc-compensation-barter-note"
                                className="rounded-md border border-border bg-card/60 p-5"
                            >
                                <p className="text-meta text-primary">Barter</p>
                                <p className="mt-1.5 text-meta leading-relaxed text-muted-foreground">
                                    This brief is set up as barter. The rest of it is yours
                                    to edit — talk to us if you want it paid.
                                </p>
                            </div>
                        ) : (
                            <div
                                data-testid="pc-compensation-picker"
                                role="radiogroup"
                                aria-label="How creators are paid"
                                className="grid gap-3 sm:grid-cols-2"
                            >
                                {BRAND_COMPENSATION_OPTIONS.map((opt) => {
                                    const on = compensationType === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={on}
                                            data-testid={`pc-compensation-${opt.value}`}
                                            onClick={() => setCompensationType(opt.value)}
                                            className={
                                                "min-h-[2.75rem] rounded-md border p-5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
                                                (on
                                                    ? "border-primary bg-primary/10"
                                                    : "border-border bg-card/60 hover:border-tint/30")
                                            }
                                        >
                                            <span
                                                className={
                                                    "block text-meta " +
                                                    (on ? "text-primary" : "text-foreground")
                                                }
                                            >
                                                {opt.label}
                                            </span>
                                            <span className="mt-1.5 block text-meta leading-relaxed text-muted-foreground">
                                                {opt.blurb}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* **What a barter brief is actually offering.**
                            Required, and the reason is the survey: barter is
                            the single most-cited reason a creator walks away
                            from a collaboration, and almost every account of
                            it is the same shape — "a free meal" turned out
                            to mean one dish, or the value was never said at
                            all. A brief that has to name the thing is a
                            brief somebody can decline before travelling to
                            it rather than after. */}
                        {isBarter && (
                            <div className="space-y-5 rounded-md border border-border bg-card/60 p-5">
                                <div className="space-y-2">
                                    <Label htmlFor="barter-description">
                                        What the creator gets
                                    </Label>
                                    <Textarea
                                        id="barter-description"
                                        data-testid={PAYOUT_IDS.barterInput}
                                        value={barterDescription}
                                        onChange={(e) =>
                                            setBarterDescription(e.target.value)
                                        }
                                        maxLength={500}
                                        rows={3}
                                        // Neutral on purpose. A placeholder
                                        // naming one sector tells everybody
                                        // else they are in the wrong place
                                        // before they have typed anything —
                                        // the rule `test_form_neutrality.py`
                                        // holds across these forms.
                                        placeholder="Two seats at the Saturday session, about ₹4,000 each. Extras not included."
                                    />
                                    <p className="text-meta leading-relaxed text-muted-foreground">
                                        Name the thing and roughly what it is worth. A
                                        creator is deciding whether it covers their day.
                                    </p>
                                </div>

                                {/* **Travel came straight off the survey
                                    too**, raised unprompted by five
                                    respondents — the complaint is never the
                                    barter on its own, it is crossing the
                                    city for it at their own cost. Three
                                    answers, because "we have not said" and
                                    "no" read differently on a brief and only
                                    one of them is honest about silence. */}
                                <div className="space-y-2">
                                    <Label>Travel</Label>
                                    <div
                                        role="radiogroup"
                                        aria-label="Is travel covered?"
                                        data-testid={PAYOUT_IDS.travelToggle}
                                        className="grid gap-2 sm:grid-cols-3"
                                    >
                                        {[
                                            { value: null, label: "Not stated" },
                                            { value: true, label: "Covered" },
                                            { value: false, label: "Not covered" },
                                        ].map((opt) => {
                                            const on = travelAllowance === opt.value;
                                            return (
                                                <button
                                                    key={String(opt.value)}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={on}
                                                    onClick={() =>
                                                        setTravelAllowance(opt.value)
                                                    }
                                                    className={
                                                        "min-h-[2.75rem] rounded-md border px-4 py-2 text-meta transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
                                                        (on
                                                            ? "border-primary bg-primary/10 text-primary"
                                                            : "border-border bg-background/60 text-muted-foreground hover:border-tint/30")
                                                    }
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {travelAllowance === true && (
                                        <Input
                                            type="number"
                                            min="0"
                                            data-testid={PAYOUT_IDS.travelAmount}
                                            value={travelAmount}
                                            onChange={(e) => setTravelAmount(e.target.value)}
                                            placeholder="Amount in ₹ (optional)"
                                        />
                                    )}
                                </div>
                            </div>
                        )}

                        {/* **Who runs it is no longer a question, so this is
                            no longer a picker.** It was two buttons — run it
                            yourself, or hand it to us — and the product is
                            managed-only now: our team runs every campaign
                            posted here, end to end.

                            Said as the offer rather than as a rule, because
                            that is what it is. A brand is not losing a
                            control; it is getting shortlisting, fee
                            negotiation, booking and delivery chasing off its
                            desk. The refund promise sits underneath for the
                            same reason — both are what the brand is being
                            asked to trust at exactly this moment, and the
                            form is where they have to read them.

                            The wording is the server's (`managed_note` and
                            `refund_terms` come back on the create response
                            from the same two constants), so what the brand
                            reads before the button and what it is told after
                            cannot drift. `weareRun` still carries the
                            *specific* sentence on a launch or a large brief:
                            both are ours, and only one of them has something
                            particular to say about why. */}
                        <div>
                            <p className="text-label text-primary">
                                Who runs it
                            </p>
                            <div
                                data-testid={EXECUTION.weareRun}
                                className="mt-3 rounded-md border border-primary/40 bg-primary/10 p-5"
                            >
                                <p className="text-meta text-primary">
                                    {weareRun ? weareRun.title : "Our team runs this campaign"}
                                </p>
                                <p className="mt-1.5 text-meta leading-relaxed text-muted-foreground">
                                    {weareRun ? weareRun.line : MANAGED_NOTE}
                                </p>
                                <p className="mt-3 border-t border-primary/20 pt-3 text-meta leading-relaxed text-muted-foreground">
                                    {REFUND_TERMS}
                                </p>
                                {/* **The third promise, and the one that was
                                    nowhere.** A brand reading "platform fee"
                                    with no explanation assumes somebody's
                                    rate is being clipped — and a squeezed
                                    creator is one who takes the next brief
                                    off-platform, which is the failure the
                                    circumvention clause exists to name. It
                                    sits here rather than on the money field
                                    because it is a term of the arrangement,
                                    not a note about one input. */}
                                <p
                                    data-testid={EXECUTION.commissionTerms}
                                    className="mt-3 border-t border-primary/20 pt-3 text-meta leading-relaxed text-muted-foreground"
                                >
                                    {COMMISSION_TERMS}
                                </p>
                            </div>
                        </div>

                        <div>
                            <Label className="text-label text-muted-foreground">
                                Who can find this brief
                            </Label>
                            <div
                                data-testid={VISIBILITY.picker}
                                role="radiogroup"
                                aria-label="Who can find this brief"
                                className="mt-3 grid gap-3 sm:grid-cols-2"
                            >
                                {VISIBILITY_OPTIONS.map((opt) => {
                                    const on = visibility === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={on}
                                            data-testid={VISIBILITY.option(opt.value)}
                                            onClick={() => setVisibility(opt.value)}
                                            className={
                                                "min-h-[2.75rem] rounded-md border p-5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
                                                (on
                                                    ? "border-primary bg-primary/10"
                                                    : "border-border bg-card/60 hover:border-tint/30")
                                            }
                                        >
                                            <span
                                                className={
                                                    "block text-meta " +
                                                    (on ? "text-primary" : "text-foreground")
                                                }
                                            >
                                                {opt.label}
                                            </span>
                                            <span className="mt-1.5 block text-meta leading-relaxed text-muted-foreground">
                                                {opt.hint}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                            {visibility === "private" && (
                                <p className="mt-2 text-meta leading-relaxed text-muted-foreground">
                                    Invite creators from the campaign page once it's
                                    live — nobody else will ever see it, and it won't
                                    have a public share page.
                                </p>
                            )}
                        </div>

                        {/* The draft gate. A checkbox rather than a two-card
                            picker: unlike execution owner and visibility this
                            has an obvious default and no second story to
                            tell. */}
                        <div>
                            <Label className="text-label text-muted-foreground">
                                Before anything is published
                            </Label>
                            <label
                                htmlFor="pc-requires-draft"
                                className={
                                    "mt-3 flex min-h-[2.75rem] cursor-pointer items-start gap-3 rounded-md border p-5 transition-colors duration-200 " +
                                    (requiresDraft
                                        ? "border-primary bg-primary/10"
                                        : "border-border bg-card/60 hover:border-tint/30")
                                }
                            >
                                <input
                                    id="pc-requires-draft"
                                    data-testid="pc-requires-draft"
                                    type="checkbox"
                                    checked={requiresDraft}
                                    onChange={(e) => setRequiresDraft(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 flex-none accent-primary"
                                />
                                <span className="min-w-0">
                                    <span
                                        className={
                                            "block text-meta " +
                                            (requiresDraft ? "text-primary" : "text-foreground")
                                        }
                                    >
                                        Review the draft first
                                    </span>
                                    <span className="mt-1.5 block text-meta leading-relaxed text-muted-foreground">
                                        The creator sends the cut for approval after
                                        the shoot. Nothing goes live until you've said
                                        yes — or asked for a change. Leave it off and
                                        they post, then send you the link.
                                    </span>
                                </span>
                            </label>

                            {requiresDraft && (
                                <div className="mt-3 rounded-md border border-border bg-card/60 p-5">
                                    <Label
                                        htmlFor="pc-draft-review-days"
                                        className="text-label text-muted-foreground"
                                    >
                                        Days to review a draft
                                    </Label>
                                    <Input
                                        id="pc-draft-review-days"
                                        data-testid={REVIEW_WINDOW.days}
                                        type="number"
                                        inputMode="numeric"
                                        min={DRAFT_REVIEW_DAYS_MIN}
                                        max={DRAFT_REVIEW_DAYS_MAX}
                                        value={draftReviewDays}
                                        onChange={(e) => setDraftReviewDays(e.target.value)}
                                        className="mt-2 h-11 w-28 border-border bg-background/60 focus-visible:ring-primary"
                                    />
                                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                                        If nobody approves or asks for changes within this
                                        many days, the draft is approved automatically.
                                        Between {DRAFT_REVIEW_DAYS_MIN} and{" "}
                                        {DRAFT_REVIEW_DAYS_MAX}; {DEFAULT_DRAFT_REVIEW_DAYS} unless
                                        you change it.
                                    </p>
                                </div>
                            )}

                            {/* **How many rounds of changes the brief includes.**
                                A term the creator reads before applying and
                                that is frozen when they are taken on — so it
                                is asked whether or not drafts are reviewed:
                                sending live content back counts too. */}
                            <div className="mt-3 rounded-md border border-border bg-card/60 p-5">
                                <Label
                                    htmlFor="pc-revisions-included"
                                    className="text-label text-muted-foreground"
                                >
                                    Rounds of changes included
                                    <AiMark on={ai("revisions_included")} testid="pc-ai-revisions_included" />
                                </Label>
                                <Input
                                    id="pc-revisions-included"
                                    data-testid={REVISIONS.briefField}
                                    type="number"
                                    inputMode="numeric"
                                    min={REVISIONS_INCLUDED_MIN}
                                    max={REVISIONS_INCLUDED_MAX}
                                    value={revisionsIncluded}
                                    onChange={(e) => setRevisionsIncluded(e.target.value)}
                                    className="mt-2 h-11 w-28 border-border bg-background/60 focus-visible:ring-primary"
                                />
                                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                                    How many times the work can be sent back for changes
                                    — a draft or the live post. The creator sees this
                                    before applying, and it is fixed once they're taken
                                    on. Past it, you can ask for one extra round and they
                                    decide. Between {REVISIONS_INCLUDED_MIN} and{" "}
                                    {REVISIONS_INCLUDED_MAX}; {DEFAULT_REVISIONS_INCLUDED} unless you
                                    change it.
                                </p>
                            </div>

                            {/* And the booking handshake, which is the same
                                shape of question one step earlier. Off unless
                                the venue really does have to check the day —
                                see `_requires_slot_confirmation`. */}
                            <label
                                htmlFor="pc-slot-confirmation"
                                className={
                                    "mt-3 flex min-h-[2.75rem] cursor-pointer items-start gap-3 rounded-md border p-5 transition-colors duration-200 " +
                                    (requiresSlotConfirmation
                                        ? "border-primary bg-primary/10"
                                        : "border-border bg-card/60 hover:border-tint/30")
                                }
                            >
                                <input
                                    id="pc-slot-confirmation"
                                    data-testid="pc-slot-confirmation"
                                    type="checkbox"
                                    checked={requiresSlotConfirmation}
                                    onChange={(e) =>
                                        setRequiresSlotConfirmation(e.target.checked)
                                    }
                                    className="mt-0.5 h-4 w-4 flex-none accent-primary"
                                />
                                <span className="min-w-0">
                                    <span
                                        className={
                                            "block text-meta " +
                                            (requiresSlotConfirmation
                                                ? "text-primary"
                                                : "text-foreground")
                                        }
                                    >
                                        Confirm each booking yourself
                                    </span>
                                    <span className="mt-1.5 block text-meta leading-relaxed text-muted-foreground">
                                        Leave this off and a creator who books a slot
                                        is booked. Turn it on where the venue has to
                                        check the day first — you'll answer each
                                        request, and they're told it's pending until
                                        you do.
                                    </span>
                                </span>
                            </label>
                        </div>

                        <div className="grid gap-5 md:grid-cols-2">
                            {/* A barter brief has no cash figure to set, so the
                              * field is gone rather than sitting there at zero.
                              * Whatever budget the campaign was posted with is
                              * left untouched — see buildPayload. */}
                            {!isBarter && (
                                <div>
                                    <Label htmlFor="pc-budget" className="text-label text-muted-foreground">
                                        {compensationType === "negotiated"
                                            ? "Budget per creator (guide)"
                                            : isTravel
                                              ? "Travel allowance per creator"
                                              : "Budget per creator"}
                                        <AiMark on={ai("budget_per_creator")} testid="pc-ai-budget_per_creator" />
                                    </Label>
                                    <div className="relative mt-2">
                                        <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            id="pc-budget"
                                            data-testid="pc-budget-input"
                                            type="number"
                                            inputMode="numeric"
                                            min="0"
                                            step="500"
                                            value={budget}
                                            onChange={(e) => setBudget(e.target.value)}
                                            className="h-11 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                            placeholder={isTravel ? "e.g. 500" : "e.g. 8000"}
                                        />
                                    </div>
                                    <p className="mt-2 text-meta leading-relaxed text-muted-foreground">
                                        {compensationType === "negotiated"
                                            ? "Shown to creators as a guide. You agree the actual fee with each one, and we record it against their application."
                                            : isTravel
                                              ? "Creators see this as a travel allowance, with no fee. They receive 100% of it. Platform fee is charged to you on top."
                                              : "Creators receive 100% of this amount. Platform fee is charged to you on top."}
                                    </p>
                                </div>
                            )}
                            <div>
                                <Label htmlFor="pc-needed" className="text-label text-muted-foreground">
                                    Creators needed
                                    <AiMark on={ai("creators_needed")} testid="pc-ai-creators_needed" />
                                </Label>
                                <div className="relative mt-2">
                                    <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        id="pc-needed"
                                        data-testid="pc-needed-input"
                                        type="number"
                                        min="1"
                                        max="100"
                                        step="1"
                                        value={creatorsNeeded}
                                        onChange={(e) => setCreatorsNeeded(e.target.value)}
                                        className="h-11 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* **The cap on the whole brief, and it is optional.**
                          * Deliberately not prefilled with fee × headcount:
                          * that product is what the brief would cost if every
                          * place filled at the list price, and on a negotiated
                          * brief — the one this most exists for — it will not.
                          * A number the form guessed is a number nobody chose.
                          * Absent on a barter brief, where nothing draws down. */}
                        {!isBarter && (
                            <div className="max-w-sm">
                                <Label
                                    htmlFor="pc-total-budget"
                                    className="text-label text-muted-foreground"
                                >
                                    Total campaign budget (optional)
                                    <AiMark on={ai("total_budget")} testid="pc-ai-total_budget" />
                                </Label>
                                <div className="relative mt-2">
                                    <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        id="pc-total-budget"
                                        data-testid={BUDGET.input}
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        step="1000"
                                        value={totalBudget}
                                        onChange={(e) => setTotalBudget(e.target.value)}
                                        className="h-11 border-border bg-card/60 pl-9 focus-visible:ring-primary"
                                        placeholder="e.g. 80000"
                                    />
                                </div>
                                <p className="mt-2 text-meta leading-relaxed text-muted-foreground">
                                    Agreed fees draw down against this as creators are
                                    taken on, and we stop you going past it. Somebody who
                                    cancels or withdraws releases theirs. Leave it empty
                                    for no cap.
                                </p>
                            </div>
                        )}

                        <div className="grid gap-5 md:grid-cols-2">
                            <div>
                                <Label className="text-label text-muted-foreground">
                                    Category
                                    <AiMark on={ai("category")} testid="pc-ai-category" />
                                </Label>
                                <Select value={category} onValueChange={setCategory}>
                                    <SelectTrigger
                                        data-testid="pc-category-trigger"
                                        className="mt-2 h-11 border-border bg-card/60"
                                    >
                                        <SelectValue placeholder="Pick a category" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {CATEGORY_OPTIONS.map((c) => (
                                            <SelectItem
                                                key={c.value}
                                                value={c.value}
                                                data-testid={`pc-category-${c.value}`}
                                            >
                                                {c.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div>
                                <Label className="text-label text-muted-foreground">
                                    Area
                                    <AiMark on={ai("area")} testid="pc-ai-area" />
                                </Label>
                                <Select value={area} onValueChange={setArea}>
                                    <SelectTrigger
                                        data-testid="pc-area-trigger"
                                        className="mt-2 h-11 border-border bg-card/60"
                                    >
                                        <SelectValue placeholder="Pick an area" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {areaOptions.map((a) => (
                                            <SelectItem
                                                key={a}
                                                value={a}
                                                data-testid={`pc-area-${a.replace(/\s+/g, "-")}`}
                                            >
                                                {a}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* **Absent, not disabled, on a delivery.** There is
                            no venue to give an address for, and three greyed
                            boxes headed "The venue" read as fields somebody
                            has not got to yet rather than as questions this
                            kind of campaign does not have. The parcel goes to
                            the address on the creator's own profile, which
                            they confirm before anything is sent. */}
                        {isDelivery ? (
                            <div
                                data-testid="pc-delivery-note"
                                className="space-y-2 border-t border-border pt-6"
                            >
                                <p className="text-label text-muted-foreground">
                                    Where it goes
                                </p>
                                <p className="text-body leading-relaxed text-muted-foreground">
                                    Nowhere to set. Each creator confirms their own
                                    delivery address before you send anything, and
                                    you record the tracking reference when it goes.
                                </p>
                            </div>
                        ) : (
                        <div className="space-y-5 border-t border-border pt-6">
                            <p className="text-label text-muted-foreground">
                                The venue (optional for now)
                            </p>
                            <div>
                                <Label htmlFor="pc-venue" className="text-label text-muted-foreground">
                                    Address
                                    <AiMark on={ai("venue_address")} testid="pc-ai-venue_address" />
                                </Label>
                                <Input
                                    id="pc-venue"
                                    data-testid="pc-venue-input"
                                    value={venueAddress}
                                    onChange={(e) => setVenueAddress(e.target.value)}
                                    maxLength={500}
                                    placeholder="Where creators should show up"
                                    className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                />
                            </div>
                            <div className="grid gap-5 md:grid-cols-2">
                                <div>
                                    <Label htmlFor="pc-venue-notes" className="text-label text-muted-foreground">
                                        Arrival instructions
                                    </Label>
                                    <Input
                                        id="pc-venue-notes"
                                        data-testid="pc-venue-instructions-input"
                                        value={venueInstructions}
                                        onChange={(e) => setVenueInstructions(e.target.value)}
                                        maxLength={1000}
                                        placeholder="e.g. Ask for the events desk"
                                        className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="pc-onsite" className="text-label text-muted-foreground">
                                        On-site contact
                                    </Label>
                                    <Input
                                        id="pc-onsite"
                                        data-testid="pc-onsite-contact-input"
                                        value={onSiteContact}
                                        onChange={(e) => setOnSiteContact(e.target.value)}
                                        maxLength={200}
                                        placeholder="Name and number at the venue"
                                        className="mt-2 h-11 border-border bg-card/60 focus-visible:ring-primary"
                                    />
                                </div>
                            </div>
                        </div>
                        )}
                    </section>

                    {error && (
                        <p data-testid="pc-error" className="text-meta text-destructive">
                            {error}
                        </p>
                    )}

                    {/* **Beside the button, not after it.** The refusal was
                        always correct and always arrived as a toast, after the
                        work, naming the state rather than the fix. */}
                    <PublishGate
                        verification={brandProfile?.verification}
                        trust={brandProfile?.trust}
                        block={brandProfile?.publish_block}
                        reviewReason={
                            existing?.status === "draft" ? existing?.review_reason : null
                        }
                    />

                    <div className="flex flex-col-reverse items-stretch gap-3 border-t border-border pt-8 md:flex-row md:items-center md:justify-between">
                        {/* On a live campaign there's no draft to save back to. */}
                        {(!isEditing || existing?.status === "draft") && (
                            <Button
                                type="button"
                                variant="outline"
                                data-testid="pc-save-draft-btn"
                                onClick={(e) => submit(e, "draft")}
                                disabled={submitting || savingDraft}
                                className="rounded-full border-input bg-transparent hover:bg-muted"
                            >
                                {savingDraft ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Saving…
                                    </>
                                ) : (
                                    <>
                                        <Save className="mr-2 h-4 w-4" />
                                        {isEditing ? "Save draft" : "Save as draft"}
                                    </>
                                )}
                            </Button>
                        )}
                        <Button
                            type="submit"
                            data-testid="pc-publish-btn"
                            // Disabled rather than allowed-and-refused: the
                            // explanation is on screen directly above it, so a
                            // greyed button here is a fact somebody can read
                            // rather than a dead end.
                            disabled={
                                submitting ||
                                savingDraft ||
                                (brandProfile?.verification &&
                                    brandProfile.verification.state !== "verified") ||
                                // A lapsed check or an overdue invoice stops a
                                // brief going out; editing a live one is not
                                // sending it, so that save stays open.
                                (Boolean(brandProfile?.publish_block) &&
                                    (!isEditing || existing?.status === "draft"))
                            }
                            className="group h-12 rounded-full bg-primary px-7 text-primary-foreground hover:bg-primary-hover md:ml-auto"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    {isEditing && existing?.status !== "draft"
                                        ? "Saving…"
                                        : "Sending…"}
                                </>
                            ) : (
                                <>
                                    <Send className="mr-2 h-4 w-4" />
                                    {isEditing
                                        ? existing?.status === "draft"
                                            ? "Send for review"
                                            : "Save changes"
                                        : "Send for review"}
                                    <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                                </>
                            )}
                        </Button>
                    </div>
                </form>
                {/* Tags exist once the brief does: suggested in the
                    background after a save, confirmed here by the brand. */}
                {isEditing ? (
                    <div className="mt-10">
                        <BriefTags campaignId={editingId} />
                    </div>
                ) : null}
            </main>
        </div>
    );
}
