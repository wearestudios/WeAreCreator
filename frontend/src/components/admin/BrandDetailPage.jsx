// One brand, at /admin/brands/:id.
//
// A brand is a claim until somebody checks it, so this page is arranged around
// checking: what they say they are, the documents that prove it, the named
// person asking on their behalf, and then what they have actually run with us.
import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Globe, Instagram } from "lucide-react";

import { categoryLabel } from "@/lib/categories";
import { businessTypeLabel } from "@/lib/businessTypes";
import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { isBarter } from "@/lib/compensation";
import { Button } from "@/components/ui/button";
import { ADMIN_BRAND_PAGE as IDS, ADMIN_DETAIL as DIDS } from "@/constants/testIds";
import {
    AuditTrail,
    DetailShell,
    DetailTabs,
    Field,
    Panel,
    Section,
    Stat,
} from "@/components/admin/DetailPage";
import {
    CAMPAIGN_STATUS_META,
    Pill,
    formatDate,
    formatDateTime,
    formatRupees,
} from "@/components/admin/shared";
import { ConfirmDialog } from "@/components/admin/dialogs";
import { CampaignLink } from "@/components/admin/links";
import { PerformanceRollup } from "@/components/admin/Performance";
import { ViewAsButton } from "@/components/admin/ViewAsButton";
import BrandTeamPanel from "@/components/admin/BrandTeamPanel";
import CancellationHistory from "@/components/admin/CancellationHistory";
import BrandInvoices from "@/components/admin/BrandInvoices";
import BrandDocuments from "@/components/admin/BrandDocuments";
import BrandTrust from "@/components/admin/BrandTrust";
import BrandHomepageLogo from "@/components/admin/BrandHomepageLogo";
import { CommissionControl } from "@/components/admin/CommercialTerms";
import { FactsCard, WorkRow } from "@/components/admin/console/ListDetail";
import { useAdminConsole } from "@/pages/AdminConsole";

const STATE_LABEL = {
    unsubmitted: "Not submitted",
    pending_verification: "Waiting on us",
    verified: "Verified",
    rejected: "Rejected",
};

export default function BrandDetailPage() {
    const { id } = useParams();
    const { reloadCounts, allAccess } = useAdminConsole();

    const [data, setData] = useState(null);
    const [audit, setAudit] = useState(null);
    const [error, setError] = useState("");
    const [notFound, setNotFound] = useState(false);
    const [busy, setBusy] = useState(null);
    const [dialog, setDialog] = useState({ kind: null });

    const load = useCallback(async () => {
        try {
            const { data } = await api.get(`/admin/brands/${id}`);
            setData(data);
            setError("");
        } catch (err) {
            if (err?.response?.status === 404) setNotFound(true);
            else setError(formatApiError(err));
        }
    }, [id]);

    const loadAudit = useCallback(async () => {
        // **The log itself stays admin-only.** A team member's own actions are
        // recorded under their name like anybody else's; reading the platform's
        // log is a different thing, and asking for it would only produce a 403
        // and an empty panel that looked like nothing had ever happened.
        if (!allAccess) return;
        try {
            // brand_id rather than subject: a brand's history lands on its
            // campaigns and collaborations as much as on the profile itself.
            const { data } = await api.get("/admin/audit", {
                params: { brand_id: id, limit: 200 },
            });
            setAudit(data);
        } catch {
            setAudit([]);
        }
    }, [id, allAccess]);

    useEffect(() => {
        setData(null);
        setAudit(null);
        setNotFound(false);
        load();
        loadAudit();
    }, [id, load, loadAudit]);

    const act = async (key, request, message) => {
        setBusy(key);
        try {
            await request();
            notifySuccess(message);
            setDialog({ kind: null });
            await Promise.all([load(), loadAudit()]);
            reloadCounts?.();
        } catch (err) {
            notifyError(err, { onRetry: () => act(key, request, message) });
        } finally {
            setBusy(null);
        }
    };

    const brand = data?.brand;

    return (
        <DetailShell
            testid={IDS.page}
            backTo="/admin/brands"
            backLabel="All brands"
            crumbs={[
                { key: "console", label: "Console", to: "/admin" },
                { key: "brands", label: "Brands", to: "/admin/brands" },
                { key: "brand", label: brand?.business_name || "Brand" },
            ]}
            title={brand?.business_name || "Brand"}
            loading={!data && !error && !notFound}
            error={error}
            notFound={notFound}
            notFoundMessage="This brand doesn't exist, or its profile was removed."
            hero={{
                src: data?.campaigns?.find((c) => c.cover_image_url)?.cover_image_url,
                badge: brand && (
                    <span className="rounded-pill bg-brand-white px-3 py-1 text-label text-foreground">
                        {STATE_LABEL[brand.verification_state] || brand.verification_state}
                    </span>
                ),
                line: brand && [brand.category && categoryLabel(brand.category), brand.areas?.join(", ")].filter(Boolean).join(", "),
            }}
            tiles={
                data && (
                    <>
                        <Stat
                            testid={DIDS.stat("active")}
                            label="Live"
                            value={data.totals.active_campaign_count}
                            sub={`of ${data.totals.campaign_count} ${data.totals.campaign_count === 1 ? "campaign" : "campaigns"}`}
                        />
                        <Stat
                            testid={DIDS.stat("spend")}
                            label="Spent"
                            value={`₹${formatRupees(data.totals.total_spend)}`}
                            sub={`${data.totals.creators_booked} ${data.totals.creators_booked === 1 ? "creator" : "creators"} booked`}
                        />
                    </>
                )
            }
            side={
                brand && (
                    <FactsCard
                        title="Agreed with them"
                        facts={[
                            brand.commission_effective?.percent != null && {
                                label: "Our fee",
                                value: `${brand.commission_effective.percent}% on top of creator fees`,
                            },
                            {
                                label: "Contact",
                                value:
                                    [brand.manager_name, brand.manager_designation]
                                        .filter(Boolean)
                                        .join(", ") || "Nobody named",
                            },
                            {
                                label: "Papers",
                                value: data.documents.length
                                    ? `${data.documents.length} on file`
                                    : "None sent yet",
                            },
                        ]}
                    />
                )
            }
            subtitle={
                brand && (
                    <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-muted-foreground">
                        {brand.verification_resubmissions > 0 && (
                            <span
                                data-testid={IDS.resubmissions}
                                className="rounded border border-state-pending/30 bg-state-pending-wash px-1.5 py-0.5 text-state-pending"
                            >
                                {brand.verification_resubmissions === 1
                                    ? "Resubmitted once"
                                    : `Resubmitted ${brand.verification_resubmissions} times`}
                            </span>
                        )}
                        <span>Signed up {formatDate(brand.signed_up_at)}</span>
                        {brand.reference && <span>{brand.reference}</span>}
                    </span>
                )
            }
            aside={
                brand && (
                    <>
                        {!brand.verified && (
                            <Button
                                data-testid={DIDS.action("verify")}
                                disabled={busy === "verify"}
                                onClick={() =>
                                    act(
                                        "verify",
                                        () => api.post(`/admin/brands/${id}/verify`),
                                        "Brand verified",
                                    )
                                }
                            >
                                Verify
                            </Button>
                        )}
                        {brand.verified && (
                            <Button
                                variant="outline"
                                data-testid={DIDS.action("unverify")}
                                onClick={() => setDialog({ kind: "unverify" })}
                            >
                                Unverify
                            </Button>
                        )}
                        {/* A brand has exactly one login, and this is it —
                            so "view as this brand" and "view as their manager"
                            are the same thing. */}
                        <ViewAsButton
                            userId={brand.user_id}
                            name={brand.manager_name || brand.business_name}
                            role={brand.manager_role || "brand_manager"}
                        />
                        {brand.verification_state !== "rejected" && (
                            <Button
                                variant="outline"
                                data-testid={DIDS.action("reject")}
                                onClick={() => setDialog({ kind: "reject" })}
                                className="text-destructive"
                            >
                                Reject
                            </Button>
                        )}
                    </>
                )
            }
        >
            {data && (
                <>
                    <section data-testid={DIDS.section("campaigns")} className="app-card md:!p-7">
                        <h2 className="app-name mb-4 !text-h3">Campaigns</h2>
                        {data.campaigns.length === 0 ? (
                            <p
                                data-testid={IDS.campaignsEmpty}
                                className="text-body text-muted-foreground"
                            >
                                They haven't posted anything yet.
                            </p>
                        ) : (
                            <ul>
                                {data.campaigns.map((c) => (
                                    <WorkRow
                                        key={c.id}
                                        testid={IDS.campaign(c.id)}
                                        src={c.cover_image_url}
                                        name={c.title}
                                        title={<CampaignLink id={c.id} title={c.title} />}
                                        sub={[
                                            c.area,
                                            (c.event_date || c.start_date) &&
                                                formatDate(c.event_date || c.start_date),
                                            isBarter(c)
                                                ? "barter"
                                                : c.spend > 0 && `₹${formatRupees(c.spend)} spent`,
                                        ]
                                            .filter(Boolean)
                                            .join(", ")}
                                        state={
                                            <Pill
                                                meta={CAMPAIGN_STATUS_META}
                                                value={c.status}
                                                testid={`admin-brand-campaign-status-${c.id}`}
                                            />
                                        }
                                        figure={`${c.filled_slots} of ${c.creators_needed}`}
                                    />
                                ))}
                            </ul>
                        )}
                    </section>

                    <DetailTabs
                        label="More about this brand"
                        tabs={[
                            {
                                key: "business",
                                label: "Business",
                                node: (
                                    <div className="grid gap-5 lg:grid-cols-3">
                                        <Section
                                            id="business"
                                            title="The business"
                                            className="lg:col-span-2"
                                        >
                                            <Panel>
                                                <dl className="grid gap-5 sm:grid-cols-2">
                                                    <Field label="Trading name">
                                                        {brand.business_name}
                                                    </Field>
                                                    <Field label="Legal entity">
                                                        {brand.legal_entity_name}
                                                    </Field>
                                                    <Field label="Business type">
                                                        {businessTypeLabel(brand.business_type)}
                                                    </Field>
                                                    <Field label="GST number">
                                                        {brand.gst_number}
                                                    </Field>
                                                    {/* What we asked for last time. The current
                                        refusal is cleared on a resubmission —
                                        it is not a verdict on what they have
                                        just sent — but the reviewer wants to
                                        know what they were told to fix. */}
                                                    {brand.previous_verification_reason && (
                                                        <Field
                                                            label="Last time we asked for"
                                                            className="sm:col-span-2"
                                                        >
                                                            {brand.previous_verification_reason}
                                                        </Field>
                                                    )}
                                                    <Field
                                                        label="Registered address"
                                                        className="sm:col-span-2"
                                                    >
                                                        {brand.registered_address}
                                                    </Field>
                                                    <Field label="Website">
                                                        {brand.website && (
                                                            <a
                                                                href={brand.website}
                                                                target="_blank"
                                                                rel="noreferrer noopener"
                                                                className="inline-flex items-center gap-1.5 break-all text-primary-ink hover:text-primary-ink"
                                                            >
                                                                <Globe className="h-3.5 w-3.5 flex-none" />
                                                                {brand.website}
                                                            </a>
                                                        )}
                                                    </Field>
                                                    <Field label="Instagram">
                                                        {brand.instagram_handle && (
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <Instagram className="h-3.5 w-3.5" />
                                                                @{brand.instagram_handle}
                                                            </span>
                                                        )}
                                                    </Field>
                                                </dl>
                                                {brand.verification_reason && (
                                                    <p className="mt-6 rounded-md border border-state-pending/30 bg-state-pending-wash p-4 text-body leading-relaxed text-state-pending">
                                                        Last decision: {brand.verification_reason}
                                                    </p>
                                                )}
                                            </Panel>
                                        </Section>
                                        <Section id="manager" title="Brand manager">
                                            <Panel data-testid={IDS.manager}>
                                                <p className="font-bold text-h3">
                                                    {brand.manager_name || "Nobody named"}
                                                </p>
                                                <p className="mt-1 text-meta text-muted-foreground">
                                                    {brand.manager_designation || "—"}
                                                </p>
                                                <dl className="mt-6 space-y-4 border-t border-border pt-5">
                                                    <Field label="WhatsApp (their login)">
                                                        {brand.manager_phone}
                                                    </Field>
                                                    <Field label="Work email">
                                                        {brand.manager_email}
                                                    </Field>
                                                    <Field label="Account status">
                                                        {brand.status}
                                                    </Field>
                                                </dl>
                                                {brand.contact_email_is_free_domain && (
                                                    <p className="mt-5 rounded-md border border-state-pending/30 bg-state-pending-wash p-3 text-body leading-relaxed text-state-pending">
                                                        That's a free mail address. Not a problem on
                                                        its own — plenty of real small businesses
                                                        use one — but a domain address is the
                                                        cheapest evidence somebody works there.
                                                    </p>
                                                )}
                                                <p className="mt-5 text-body leading-relaxed text-muted-foreground">
                                                    One login per brand. There is no way to add a
                                                    second.
                                                </p>
                                            </Panel>
                                        </Section>
                                    </div>
                                ),
                            },
                            // Reading and judging a paper, not only seeing that
                            // one was uploaded.
                            {
                                key: "papers",
                                label: "Papers",
                                count: data.documents.length,
                                node: (
                                    <Section
                                        id="documents"
                                        title="Documents"
                                        count={data.documents.length}
                                    >
                                        <BrandDocuments
                                            brandId={id}
                                            documents={data.documents}
                                            onChanged={load}
                                        />
                                    </Section>
                                ),
                            },
                            // The rate, the debt and the trust rule are the
                            // relationship with a client rather than scoped
                            // work, so all of these are an admin's alone.
                            {
                                key: "money",
                                label: "Money",
                                node: allAccess && (
                                    <>
                                        <Section id="invoices" title="What they owe us">
                                            <BrandInvoices
                                                userId={id}
                                                owing={data.invoices}
                                                override={data.invoice_override}
                                                onChanged={load}
                                            />
                                        </Section>
                                        <Section id="commission" title="What we charge them">
                                            <CommissionControl
                                                label="Commission on this brand"
                                                endpoint={`/admin/brands/${id}/commission`}
                                                value={data.brand.commission_percent}
                                                effective={data.brand.commission_effective}
                                                setAt={data.brand.commission_set_at}
                                                setBy={data.brand.commission_set_by_name}
                                                setReason={data.brand.commission_reason}
                                                onSaved={load}
                                            />
                                        </Section>
                                    </>
                                ),
                            },
                            {
                                key: "results",
                                label: "Results",
                                node: (
                                    <>
                                        <PerformanceRollup
                                            performance={data.performance}
                                            scope="brand"
                                        />
                                        {data.cancellations?.length > 0 && (
                                            <Section
                                                id="cancellations"
                                                title="Cancelled and withdrawn"
                                                count={data.cancellations.length}
                                            >
                                                <CancellationHistory
                                                    rows={data.cancellations}
                                                    showCreator
                                                />
                                            </Section>
                                        )}
                                    </>
                                ),
                            },
                            {
                                key: "team",
                                label: "Our side",
                                node: (
                                    <>
                                        <Section id="team" title="Who at WeAre runs this">
                                            <BrandTeamPanel brandId={id} canAssign={allAccess} />
                                        </Section>
                                        {allAccess && (
                                            <>
                                                <Section
                                                    id="trust"
                                                    title="Reviewing their campaigns"
                                                >
                                                    <BrandTrust
                                                        userId={id}
                                                        trust={data.trust}
                                                        onChanged={load}
                                                    />
                                                </Section>
                                                <Section
                                                    id="homepage-logo"
                                                    title="On the home page"
                                                >
                                                    <BrandHomepageLogo
                                                        userId={id}
                                                        block={data.homepage_logo}
                                                        onChanged={load}
                                                    />
                                                </Section>
                                            </>
                                        )}
                                    </>
                                ),
                            },
                            {
                                key: "history",
                                label: "History",
                                count: audit?.length,
                                node: allAccess && (
                                    <Section
                                        id="audit"
                                        title="Everything that happened"
                                        count={audit?.length}
                                    >
                                        <AuditTrail
                                            rows={audit}
                                            formatWhen={formatDateTime}
                                            emptyMessage="Nothing recorded against this brand yet."
                                        />
                                    </Section>
                                ),
                            },
                        ]}
                    />
                </>
            )}

            <ConfirmDialog
                open={dialog.kind === "reject"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Reject"
                title={brand?.business_name}
                description="The brand is told what you write here, and it's what they'll fix before resubmitting."
                confirmLabel="Reject"
                submitting={busy === "reject"}
                onSubmit={(body) =>
                    act(
                        "reject",
                        () => api.post(`/admin/brands/${id}/reject`, body),
                        "Brand rejected",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "unverify"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Unverify"
                title={brand?.business_name}
                // **What unverifying actually closes, as of managed-only.** It
                // said "publishing, inviting and the creator directory", and a
                // brand has neither of the last two: inviting is ours, and the
                // directory was removed outright. Naming gates that no longer
                // exist makes the rest of the sentence hard to trust at the
                // moment somebody is deciding to pull a business off the air.
                description="Takes the brand back behind the gate. Their live campaigns stop reaching creators — publishing, the shortlist and every approval close until they are verified again."
                confirmLabel="Unverify"
                destructive
                submitting={busy === "unverify"}
                onSubmit={(body) =>
                    act(
                        "unverify",
                        () => api.post(`/admin/brands/${id}/unverify`, body),
                        "Brand unverified",
                    )
                }
            />
        </DetailShell>
    );
}
