// One thing waiting on us, and what somebody needs to answer it.
//
// The queue and the three review lists draw the same row and the same detail,
// so a creator reads the same wherever the decision is being made.
import React from "react";
import {
    ShieldAlert,
    UserX,
    AlertTriangle,
    ArrowRight,
    ArrowUpRight,
    Building2,
    Check,
    LayoutPanelTop,
    MessageCircleQuestion,
    Minus,
    User,
    Users,
    Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";

import { DeliverableList } from "@/components/Deliverables";
import { ADMIN_PEEK as PEEK } from "@/constants/testIds";
import { categoryLabel } from "@/lib/categories";
import { businessTypeLabel } from "@/lib/businessTypes";
import { formatCompensation, formatInr, isBarter, isTravelOnly } from "@/lib/compensation";
import { formatDate } from "@/lib/time";
import { StatBlock, Thumb } from "./ListDetail";
import { CALM, FOCUS, labelFor } from "./tokens";

export const KIND_ICON = {
    payment: Wallet,
    question: MessageCircleQuestion,
    collaboration: Users,
    campaign: LayoutPanelTop,
    brand: Building2,
    creator: User,
    dispute: AlertTriangle,
    report: ShieldAlert,
    deletion: UserX,
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const compact = (n) => new Intl.NumberFormat("en-IN", { notation: "compact" }).format(n);
const known = (parts, sep = ", ") => parts.filter(Boolean).join(sep);

/** How long, in the fewest words: "today", "1 day", "12 days". */
export function waited(ageing, since) {
    let days = ageing?.days;
    if (days == null) {
        const ms = Date.now() - new Date(since || NaN).getTime();
        if (!Number.isFinite(ms)) return null;
        days = Math.floor(ms / 86400000);
    }
    return days < 1 ? "today" : plural(days, "day");
}

/** One row of the list. Black when it is the one open beside it. */
export function DecisionRow({ kind, title, sub, wait, late, selected, badge, before, ids = {} }) {
    const Icon = KIND_ICON[kind] || User;
    return (
        <div className="flex items-center gap-3.5 p-3 pr-5">
            {before}
            <span
                data-testid={ids.kind}
                className={`grid h-12 w-12 flex-none place-items-center rounded-md ${
                    selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                }`}
            >
                <Icon aria-hidden className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
                <span
                    data-testid={ids.primary}
                    className="block truncate text-body-lg font-semibold leading-snug"
                >
                    {title}
                </span>
                <span
                    className={`flex items-center gap-1.5 text-body ${
                        selected ? "text-background" : "text-muted-foreground"
                    }`}
                >
                    <span className="truncate" data-testid={ids.secondary}>
                        {sub}
                        {wait && ","}
                    </span>
                    {wait && (
                        <span
                            data-testid={ids.age}
                            className={`flex-none whitespace-nowrap ${
                                late ? `font-semibold ${selected ? "" : "text-foreground"}` : ""
                            }`}
                        >
                            {late && (
                                <AlertTriangle
                                    aria-label="Late"
                                    className="mr-1 inline h-3.5 w-3.5 align-[-0.125em]"
                                />
                            )}
                            {wait === "today" ? (
                                "today"
                            ) : (
                                <>
                                    <span className="hidden sm:inline">waiting </span>
                                    {wait}
                                </>
                            )}
                        </span>
                    )}
                </span>
            </span>
            {badge}
            <ArrowRight aria-hidden className="h-5 w-5 flex-none" />
        </div>
    );
}

/** The detail: who, three figures, what to check, and the answer. */
export function DecisionDetail({
    detail,
    note,
    actions,
    href,
    hrefId,
    testid,
    over = false,
    children,
}) {
    const { src, name, title, sub, link, tag, said = [], stats = [], checks = [], body } = detail;
    return (
        <div data-testid={testid} className="flex flex-col p-5 md:p-[1.875rem]">
            <div className={`flex flex-wrap items-center gap-x-5 gap-y-4 ${over ? "pr-14" : ""}`}>
                {!title && (
                    <Thumb
                        src={src}
                        name={name}
                        className="h-16 w-16 rounded-pill text-[1.625rem] md:h-[5.25rem] md:w-[5.25rem] md:text-[2.125rem]"
                    />
                )}
                <div className="min-w-0 flex-1 basis-40">
                    <h2 className="app-figure text-balance text-[clamp(1.75rem,3vw,2.75rem)] leading-tight">
                        {title || name}
                    </h2>
                    {sub && <p className="mt-1 text-body-lg text-muted-foreground">{sub}</p>}
                </div>
                {tag}
                {link && (
                    <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        data-testid={link.testid}
                        className={`inline-flex h-12 flex-none items-center gap-2.5 rounded-pill border border-border bg-card px-6 text-body font-semibold hover:bg-muted ${CALM} ${FOCUS}`}
                    >
                        {link.label}
                        <ArrowUpRight aria-hidden className="h-4 w-4" />
                    </a>
                )}
            </div>

            {stats.length > 0 && (
                <div className="mt-[1.375rem] flex flex-wrap gap-3">
                    {stats.map((s, i) => (
                        <StatBlock key={s.label} loud={i === 0} value={s.value} label={s.label} />
                    ))}
                </div>
            )}

            {note && (
                <p className="mt-4 rounded-lg bg-muted px-4 py-3.5 text-body font-medium">{note}</p>
            )}
            {body && <p className="mt-5 whitespace-pre-wrap text-body-lg">{body}</p>}

            {said.length > 0 && (
                <ul className="mt-5 space-y-3">
                    {said.map((m) => (
                        <li key={m.text} className="flex items-end gap-3">
                            <Thumb
                                name={m.name || "?"}
                                className="h-10 w-10 flex-none rounded-pill text-body"
                            />
                            <p className="min-w-0 whitespace-pre-wrap break-words rounded-lg bg-muted px-4 py-3 text-body-lg">
                                {m.text}
                            </p>
                        </li>
                    ))}
                </ul>
            )}

            <dl className="mt-[1.375rem]">
                {checks.filter(Boolean).map((c) => (
                    <div
                        key={c.label}
                        className="flex items-center gap-4 border-t border-border py-3.5"
                    >
                        <div className="min-w-0 flex-1">
                            <dt className="text-body-lg font-semibold leading-snug">{c.label}</dt>
                            <dd className="mt-0.5 break-words text-body text-muted-foreground">
                                {c.value}
                            </dd>
                        </div>
                        {c.ok === true && (
                            <Check aria-label="Checked" className="h-5 w-5 flex-none" />
                        )}
                        {c.ok === false && (
                            <Minus
                                aria-label="Not there"
                                className="h-5 w-5 flex-none text-muted-foreground"
                            />
                        )}
                    </div>
                ))}
            </dl>

            {href && (
                <Link
                    to={href}
                    data-testid={hrefId || PEEK.openFull}
                    className={`mt-1 inline-flex items-center gap-1.5 self-start rounded-sm text-body font-medium underline-offset-4 hover:underline ${FOCUS}`}
                >
                    Open full page
                    <ArrowRight aria-hidden className="h-4 w-4" />
                </Link>
            )}
            {children}
            {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
        </div>
    );
}

/** The buttons at the foot. `loud` is the one that says yes. */
export function DecisionButton({ loud = false, as: As = "button", children, ...rest }) {
    return (
        <As
            type={As === "button" ? "button" : undefined}
            className={`inline-flex h-14 min-w-[7.5rem] whitespace-nowrap items-center justify-center gap-2 rounded-pill border px-5 text-body-lg font-semibold disabled:opacity-40 ${CALM} ${FOCUS} ${
                loud
                    ? "flex-[2] basis-48 border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                    : "flex-1 border-border bg-card text-foreground hover:bg-muted"
            }`}
            {...rest}
        >
            {children}
        </As>
    );
}

function creatorDetail(r) {
    const handle = r.instagram_handle;
    return {
        src: r.profile_image_url,
        name: r.name || "Unnamed creator",
        sub: known([
            r.niches?.length > 0 && r.niches[0].charAt(0).toUpperCase() + r.niches[0].slice(1),
            r.address || r.city,
        ]),
        stats: [
            {
                value: typeof r.follower_count === "number" ? compact(r.follower_count) : "Unknown",
                label: "followers",
            },
            { value: formatInr(r.base_rate, { fallback: "Not set" }), label: "usual rate" },
        ],
        checks: [
            {
                label: "Instagram",
                value: r.follower_count_verified
                    ? "Connected, numbers are real"
                    : handle
                      ? "Not connected, they typed the number in"
                      : "Not given",
                ok: Boolean(r.follower_count_verified),
            },
            r.about && { label: "About", value: r.about },
            r.niches?.length > 0 && { label: "Posts about", value: r.niches.join(", ") },
            (r.phone || r.email) && { label: "Contact", value: known([r.phone, r.email]) },
            r.city && { label: "Based in", value: known([r.address, r.city]) },
            r.created_at && { label: "Joined", value: formatDate(r.created_at) },
            r.reference && { label: "ID", value: r.reference },
        ],
    };
}

/** Where to look before saying yes to a creator: their feed. */
export const instagramLink = (r, testid) =>
    r.instagram_handle
        ? {
              href: r.instagram_profile_url || `https://instagram.com/${r.instagram_handle}`,
              label: "Open Instagram",
              testid,
          }
        : null;

function brandDetail(r) {
    const papers = r.documents || [];
    return {
        src: r.logo_url,
        name: r.business_name || r.name || "Unnamed brand",
        sub: known([r.category && categoryLabel(r.category), (r.areas || []).join(", ")]),
        link: /^https?:/.test(r.website || "") ? { href: r.website, label: "Open website" } : null,
        stats: [
            { value: papers.length, label: papers.length === 1 ? "paper sent" : "papers sent" },
            {
                value: r.campaigns_awaiting_review || 0,
                label: "campaigns waiting on this",
            },
        ],
        checks: [
            {
                label: "Papers",
                value:
                    papers.length > 0
                        ? papers.map((d) => d.doc_label || d.original_name).join(", ")
                        : "None sent yet",
                ok: papers.length > 0,
            },
            {
                label: "Registered as",
                value:
                    known([r.legal_entity_name, businessTypeLabel(r.business_type)]) || "Not given",
                ok: Boolean(r.legal_entity_name),
            },
            {
                label: "Registered address",
                value: r.registered_address || "Not given",
                ok: Boolean(r.registered_address),
            },
            r.gst_number && { label: "GST number", value: r.gst_number, ok: true },
            {
                label: "Contact",
                value: known([
                    r.contact_person_name || r.name,
                    r.contact_person_designation,
                    r.phone,
                    r.email,
                ]),
            },
            r.previous_verification_reason && {
                label: "Turned down before",
                value: r.previous_verification_reason,
            },
            r.signed_up_at && { label: "Signed up", value: formatDate(r.signed_up_at) },
            r.terms_accepted_at && {
                label: "Agreed to the terms",
                value: formatDate(r.terms_accepted_at),
            },
            r.reference && { label: "ID", value: r.reference },
        ],
    };
}

const each = (r) => (isBarter(r) ? "no fee" : isTravelOnly(r) ? "travel allowance each" : "each");

function campaignDetail(r) {
    const pay = formatCompensation(r);
    return {
        src: r.cover_image_url,
        name: r.title,
        sub: known([r.brand_name || "Unknown brand", r.area]),
        stats: [
            { value: pay.amount ? `₹${pay.amount}` : pay.text, label: each(r) },
            {
                value: r.creators_needed ?? "Not set",
                label: r.creators_needed === 1 ? "creator" : "creators",
            },
        ],
        body: r.brief,
        checks: [
            { label: "What they make", value: <DeliverableList campaign={r} className="mt-1" /> },
            (r.event_date || r.start_date) && {
                label: "When",
                value: r.event_date
                    ? formatDate(r.event_date)
                    : known(
                          [formatDate(r.start_date), r.end_date && formatDate(r.end_date)],
                          " to ",
                      ),
            },
            {
                label: "Brand",
                value: r.brand_verified
                    ? `${r.brand_name || "The brand"} is verified`
                    : `${r.brand_name || "The brand"} is not verified yet`,
                ok: Boolean(r.brand_verified),
            },
            r.category && { label: "Kind", value: categoryLabel(r.category) },
            r.previous_review_reason && {
                label: "Sent back before",
                value: r.previous_review_reason,
            },
            r.reference && { label: "ID", value: r.reference },
        ],
    };
}

function collaborationDetail(r) {
    const c = r.campaign || {};
    return {
        name: r.creator?.name || "Creator",
        sub: known([c.title, r.brand_name]),
        link: instagramLink(r.creator || {}),
        stats: [
            {
                value: isBarter(c) ? "Barter" : formatInr(r.agreed_amount ?? r.quoted_rate),
                label: isBarter(c)
                    ? "no fee"
                    : r.agreed_amount != null
                      ? "agreed"
                      : "they asked for",
            },
            {
                value:
                    typeof r.creator?.follower_count === "number"
                        ? compact(r.creator.follower_count)
                        : "Unknown",
                label: "followers",
            },
        ],
        checks: [
            { label: "Where it is", value: labelFor(r.state) },
            r.pitch && { label: "What they said", value: r.pitch },
            r.scheduled_at && { label: "Shoot", value: formatDate(r.scheduled_at) },
            r.creator?.verification_status && {
                label: "Verified creator",
                value: r.creator.verification_status === "verified" ? "Yes" : "Not yet",
                ok: r.creator.verification_status === "verified",
            },
        ],
    };
}

function paymentDetail(r) {
    const days = r.payout_unpaid_days;
    return {
        name: r.creator?.name || "Creator",
        sub: known([r.campaign?.title, r.brand_name]),
        stats: [
            { value: formatInr(r.payment?.creator_payout), label: "to pay" },
            days != null && { value: days, label: days === 1 ? "day unpaid" : "days unpaid" },
        ].filter(Boolean),
        checks: [
            {
                label: "Where to send it",
                value: r.creator?.payout_ready ? "Details are in" : "Payout details are missing",
                ok: Boolean(r.creator?.payout_ready),
            },
            r.payout_due_at && { label: "Due by", value: formatDate(r.payout_due_at) },
        ],
    };
}

function questionDetail(r) {
    return {
        name: r.creator_name || "Creator",
        sub: known([r.campaign_title, r.brand_name]),
        body: r.body,
        checks: [
            {
                label: "Who answers",
                value: r.execution_owner === "weare" ? "We do" : "The brand, or us",
            },
        ],
    };
}

/** What the detail shows for one record of a kind. */
export function detailOf(kind, raw) {
    return {
        creator: creatorDetail,
        brand: brandDetail,
        campaign: campaignDetail,
        collaboration: collaborationDetail,
        payment: paymentDetail,
        question: questionDetail,
    }[kind](raw);
}
