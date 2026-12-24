// One creator, at /admin/creators/:id.
//
// Everything we hold about a person, in the order somebody deciding about them
// asks for it: who they are, whether their numbers are measured or claimed, what
// they have actually done here, and what we owe them.
import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Instagram, MapPin, Youtube } from "lucide-react";

import { googleMapsLink } from "@/lib/googleMaps";
import { ADDRESS } from "@/constants/testIds";

import { api, formatApiError } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { ADMIN_CREATOR_PAGE as IDS, ADMIN_DETAIL as DIDS } from "@/constants/testIds";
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
    CreatorAvatar,
    Pill,
    StatePill,
    VERIFICATION_META,
    formatCompact,
    formatDate,
    formatDateTime,
    formatRupees,
} from "@/components/admin/shared";
import { ConfirmDialog } from "@/components/admin/dialogs";
import { payoutMethodLabel } from "@/lib/payout";
import CancellationHistory from "@/components/admin/CancellationHistory";
import { ReliabilityPanel } from "@/components/ReliabilityBadge";
import { RELIABILITY } from "@/constants/testIds";
import { CampaignLink, CollaborationLink } from "@/components/admin/links";
import { ViewAsButton } from "@/components/admin/ViewAsButton";
import TagEditor from "@/components/tags/TagEditor";
import { FactsCard, WorkRow } from "@/components/admin/console/ListDetail";
import { formatDate as shortDate } from "@/lib/time";
import { isBarter } from "@/lib/compensation";
import { useAdminConsole } from "@/pages/AdminConsole";

const COLLAB_GROUPS = [
    { key: "ongoing", label: "In flight" },
    { key: "applied", label: "Applied" },
    { key: "completed", label: "Completed" },
    { key: "ended", label: "Declined & cancelled" },
];

export default function CreatorDetailPage() {
    const { id } = useParams();
    const { reloadCounts, allAccess } = useAdminConsole();

    const [data, setData] = useState(null);
    const [audit, setAudit] = useState(null);
    const [error, setError] = useState("");
    const [notFound, setNotFound] = useState(false);
    const [busy, setBusy] = useState(null);
    const [dialog, setDialog] = useState({ kind: null });
    const [tab, setTab] = useState("details");
    const showDetails = () => {
        setTab("details");
        // After the tab has been drawn, or there is nothing to go to yet.
        requestAnimationFrame(() =>
            document
                .querySelector(`[data-testid="${DIDS.section("profile")}"]`)
                ?.scrollIntoView({ block: "start" }),
        );
    };

    const load = useCallback(async () => {
        try {
            const { data } = await api.get(`/admin/creators/${id}`);
            setData(data);
            setError("");
        } catch (err) {
            if (err?.response?.status === 404) setNotFound(true);
            // A 403 is a role, not a fault — said as one rather than mapped to
            // "Insufficient permissions", which read like something broke.
            else if (err?.response?.status === 403)
                setError("Only admins can open this creator's profile.");
            else setError(formatApiError(err));
        }
    }, [id]);

    const loadAudit = useCallback(async () => {
        // The audit log is admin-only; a scoped console does not ask.
        if (!allAccess) {
            setAudit([]);
            return;
        }
        try {
            // Two subjects carry a creator's history: the profile (verification)
            // and the account (suspension). Asked for by id, which the log
            // stores for both.
            const { data } = await api.get("/admin/audit", {
                params: { subject_id: id, limit: 100 },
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

    const creator = data?.creator;

    // A pin when we have one, a text search when we don't — either beats
    // copying an address out by hand at the point somebody is trying to find
    // a flat.
    const mapsLink = creator
        ? googleMapsLink({
              lat: creator.location_lat,
              lng: creator.location_lng,
              placeId: creator.location_place_id,
              address: creator.full_address,
          })
        : null;
    const ig = data?.instagram;
    const suspended = creator?.status === "suspended";
    // **The scoped reading**: a team member opening a creator from their own
    // board. The server already left out contact details, the address and
    // payout identity; the page leaves out the decisions that stay admin's.
    const team = data?.scope === "team";

    return (
        <DetailShell
            testid={IDS.page}
            backTo={allAccess ? "/admin/creators" : "/admin/campaigns"}
            backLabel={allAccess ? "All creators" : "Campaigns"}
            crumbs={[
                { key: "console", label: "Console", to: "/admin" },
                allAccess
                    ? { key: "creators", label: "Creators", to: "/admin/creators" }
                    : { key: "campaigns", label: "Campaigns", to: "/admin/campaigns" },
                { key: "creator", label: creator?.name || "Creator" },
            ]}
            title={creator?.name || "Creator"}
            loading={!data && !error && !notFound}
            error={error}
            notFound={notFound}
            notFoundMessage="This creator doesn't exist, or their profile was removed."
            hero={{
                person: creator && {
                    avatar: <CreatorAvatar creator={creator} size="h-16 w-16" />,
                    badge: (
                        <>
                            {suspended && (
                                <span className="rounded-pill bg-state-rejected-wash px-3 py-1 text-label text-state-rejected">
                                    Suspended
                                </span>
                            )}
                            <Pill
                                meta={VERIFICATION_META}
                                value={creator.verification_status}
                                testid={DIDS.stat("verification")}
                            />
                        </>
                    ),
                    line: [
                        creator.niches?.slice(0, 2).join(" and "),
                        creator.address || creator.city,
                    ]
                        .filter(Boolean)
                        .join(", "),
                },
            }}
            tiles={
                data && (
                    <>
                        <Stat
                            label="Followers"
                            value={formatCompact(creator.follower_count)}
                            sub={
                                creator.follower_count == null
                                    ? "not told us"
                                    : creator.follower_count_verified
                                      ? "from Instagram"
                                      : "their own figure"
                            }
                        />
                        <Stat
                            testid={DIDS.stat("completed")}
                            label="Finished"
                            value={data.totals.campaigns_completed}
                            sub={data.totals.campaigns_completed === 1 ? "campaign" : "campaigns"}
                        />
                        <Stat
                            testid={DIDS.stat("ongoing")}
                            label="Working on"
                            value={data.totals.collaborations_ongoing}
                            sub={
                                data.totals.committed > 0
                                    ? `₹${formatRupees(data.totals.committed)} to come`
                                    : "right now"
                            }
                        />
                        <Stat
                            testid={DIDS.stat("earned")}
                            label="Earned"
                            value={`₹${formatRupees(data.totals.lifetime_earned)}`}
                            sub={`joined ${shortDate(creator.joined_at, { day: undefined })}`}
                        />
                    </>
                )
            }
            side={
                creator && (
                    <FactsCard
                        title={team ? "Your brands only" : "Private to our team"}
                        facts={
                            team
                                ? [{ label: "Contact and payout", value: "Kept with admins" }]
                                : [
                                      {
                                          label: "WhatsApp",
                                          value: creator.phone ? "Number saved" : "No number",
                                      },
                                      {
                                          label: "Address",
                                          value: creator.full_address
                                              ? "Saved for deliveries"
                                              : "Not given",
                                      },
                                      {
                                          label: "Paid by",
                                          value: creator.payout_ready
                                              ? `${payoutMethodLabel(creator.payout_method)}, details complete`
                                              : "Details missing",
                                      },
                                  ]
                        }
                    >
                        <Button variant="outline" className="w-full" onClick={showDetails}>
                            Show details
                        </Button>
                    </FactsCard>
                )
            }
            aside={
                creator &&
                !team && (
                    <>
                        {creator.verification_status !== "verified" && (
                            <Button
                                data-testid={DIDS.action("approve")}
                                disabled={busy === "approve"}
                                onClick={() =>
                                    act(
                                        "approve",
                                        () => api.post(`/admin/creators/${id}/approve`),
                                        "Creator verified",
                                    )
                                }
                            >
                                Approve
                            </Button>
                        )}
                        {creator.verification_status !== "rejected" && (
                            <Button
                                variant="outline"
                                data-testid={DIDS.action("reject")}
                                onClick={() => setDialog({ kind: "reject" })}
                            >
                                Reject
                            </Button>
                        )}
                        <ViewAsButton userId={creator.user_id} name={creator.name} role="creator" />
                        {suspended ? (
                            <Button
                                variant="outline"
                                data-testid={DIDS.action("reinstate")}
                                onClick={() => setDialog({ kind: "reinstate" })}
                            >
                                Reinstate
                            </Button>
                        ) : (
                            <Button
                                variant="outline"
                                data-testid={DIDS.action("suspend")}
                                onClick={() => setDialog({ kind: "suspend" })}
                                className="text-destructive"
                            >
                                Suspend
                            </Button>
                        )}
                    </>
                )
            }
        >
            {data && (
                <>
                    <section
                        data-testid={DIDS.section("collaborations")}
                        className="app-card md:!p-7"
                    >
                        <h2 className="app-name mb-4 !text-h3">Work</h2>
                        <div className="space-y-8">
                            {COLLAB_GROUPS.filter(
                                (g) => (data.collaborations[g.key] || []).length > 0,
                            ).map((g) => (
                                <div key={g.key} data-testid={IDS.collabGroup(g.key)}>
                                    <p className="text-label text-muted-foreground">
                                        {g.label}
                                        <span className="ml-2 text-primary-ink">
                                            {data.collaborations[g.key].length}
                                        </span>
                                    </p>
                                    <ul className="mt-3">
                                        {data.collaborations[g.key].map((c) => (
                                            <WorkRow
                                                key={c.id}
                                                testid={IDS.collab(c.id)}
                                                src={c.cover_image_url}
                                                name={c.campaign_title}
                                                title={
                                                    <CampaignLink
                                                        id={c.campaign_id}
                                                        title={c.campaign_title}
                                                    />
                                                }
                                                sub={
                                                    <>
                                                        {[
                                                            c.brand_name,
                                                            c.scheduled_at &&
                                                                formatDate(c.scheduled_at),
                                                        ]
                                                            .filter(Boolean)
                                                            .join(", ")}
                                                        <CollaborationLink
                                                            id={c.id}
                                                            className="ml-2"
                                                        >
                                                            Open application
                                                        </CollaborationLink>
                                                    </>
                                                }
                                                state={<StatePill state={c.state} />}
                                                figure={
                                                    isBarter(c)
                                                        ? "Barter"
                                                        : c.agreed_amount != null
                                                          ? `₹${formatRupees(c.agreed_amount)}`
                                                          : null
                                                }
                                            />
                                        ))}
                                    </ul>
                                </div>
                            ))}
                            {COLLAB_GROUPS.every(
                                (g) => (data.collaborations[g.key] || []).length === 0,
                            ) && (
                                <p className="text-body text-muted-foreground">
                                    They haven't applied to anything yet.
                                </p>
                            )}
                        </div>
                    </section>

                    <DetailTabs
                        label="More about this creator"
                        value={tab}
                        onChange={setTab}
                        tabs={[
                            {
                                key: "details",
                                label: "Details",
                                node: (
                                    <Section id="profile" title="Profile">
                                        <Panel>
                                            <div className="flex items-start gap-5">
                                                <div className="min-w-0">
                                                    <p className="app-name">{creator.name}</p>
                                                    <p className="mt-1 text-meta text-muted-foreground">
                                                        {[
                                                            creator.reference,
                                                            `joined ${formatDate(creator.joined_at)}`,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(", ")}
                                                    </p>
                                                    {team ? (
                                                        <p
                                                            data-testid={IDS.scopedNote}
                                                            className="mt-1 text-meta text-muted-foreground"
                                                        >
                                                            Their work on your brands. Contact
                                                            details, address and payout stay with
                                                            admins.
                                                        </p>
                                                    ) : (
                                                        <p className="mt-1 text-meta text-muted-foreground">
                                                            {creator.email || "No email"}
                                                            {creator.phone
                                                                ? ` · ${creator.phone}`
                                                                : ""}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            {/* Their own words, before the fields somebody
                                    else chose the shape of. This is most of
                                    what a reviewer is actually judging. */}
                                            {creator.about && (
                                                <p
                                                    data-testid="admin-creator-about"
                                                    className="mt-6 whitespace-pre-line border-t border-border pt-6 text-body leading-relaxed text-foreground/90"
                                                >
                                                    {creator.about}
                                                </p>
                                            )}
                                            <dl className="mt-7 grid gap-5 border-t border-border pt-6 sm:grid-cols-3">
                                                <Field label="Base rate">
                                                    {creator.base_rate != null
                                                        ? `₹${formatRupees(creator.base_rate)}`
                                                        : null}
                                                </Field>
                                                <Field label="Followers">
                                                    {formatCompact(creator.follower_count)}
                                                </Field>
                                                <Field label="Where it came from">
                                                    {/* Measured or claimed, never presented
                                            as the same thing. */}
                                                    {creator.follower_count_verified
                                                        ? "Measured via Instagram"
                                                        : "Self-reported"}
                                                </Field>
                                                <Field label="Niches">
                                                    {creator.niches?.join(", ")}
                                                </Field>
                                                <Field label="Genres">
                                                    {creator.genres?.join(", ")}
                                                </Field>
                                                <Field label="Platforms">
                                                    {creator.platforms?.join(", ")}
                                                </Field>
                                                <Field label="Payout ready">
                                                    {creator.payout_ready
                                                        ? "Yes"
                                                        : "No — UPI or PAN missing"}
                                                </Field>
                                                <Field label="City">{creator.city}</Field>
                                                {!team && (
                                                    <>
                                                        <Field label="Neighbourhood">
                                                            {creator.address}
                                                        </Field>
                                                        <Field
                                                            label="Address"
                                                            className="sm:col-span-3"
                                                        >
                                                            <span className="block whitespace-pre-line">
                                                                {creator.full_address || "—"}
                                                            </span>
                                                            {/* The label is what gets printed; the
                                            pin is what somebody navigates to,
                                            and they are routinely not the same
                                            spot. One tap to the real one. */}
                                                            {mapsLink && (
                                                                <a
                                                                    href={mapsLink}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    data-testid={ADDRESS.openInMaps}
                                                                    className="mt-1.5 inline-flex min-h-[2.75rem] items-center gap-1.5 text-label text-primary-ink transition-colors duration-150 hover:text-primary-ink md:min-h-0"
                                                                >
                                                                    <MapPin className="h-3.5 w-3.5" />
                                                                    {creator.location_lat != null
                                                                        ? "Open the pin in Google Maps"
                                                                        : "Search this address in Google Maps"}
                                                                </a>
                                                            )}
                                                        </Field>
                                                        {/* **Masked, and never the whole value.**
                                        The only question answered from this
                                        panel is "is this the row I am about to
                                        pay", and the last four characters
                                        answer it. The server sends nothing
                                        else — an account number and a PAN
                                        identify somebody to their bank and to
                                        the tax department. */}
                                                        <Field label="Paid by">
                                                            {payoutMethodLabel(
                                                                creator.payout_method,
                                                            )}
                                                        </Field>
                                                        <Field label="Payout ready">
                                                            {creator.payout_ready
                                                                ? "Yes"
                                                                : `No — ${(creator.payout_missing || []).join(", ")}`}
                                                        </Field>
                                                        <Field label="UPI">
                                                            {creator.payout_upi_masked}
                                                        </Field>
                                                        <Field label="Account name">
                                                            {creator.payout_account_name}
                                                        </Field>
                                                        <Field label="Account">
                                                            {creator.payout_account_number_masked}
                                                        </Field>
                                                        <Field label="IFSC">
                                                            {creator.payout_ifsc}
                                                        </Field>
                                                        <Field label="PAN">
                                                            {creator.pan_masked}
                                                        </Field>
                                                    </>
                                                )}
                                            </dl>
                                            {creator.verification_reason && (
                                                <p className="mt-6 rounded-md border border-state-pending/30 bg-state-pending-wash p-4 text-body leading-relaxed text-state-pending">
                                                    Last decision: {creator.verification_reason}
                                                </p>
                                            )}
                                        </Panel>
                                    </Section>
                                ),
                            },
                            {
                                key: "record",
                                label: "Track record",
                                node: (
                                    <>
                                        <Section id="reliability" title="Track record">
                                            <ReliabilityPanel
                                                stats={data.reliability}
                                                testid={RELIABILITY.panel}
                                            />
                                        </Section>
                                        {creator.cancellations?.length > 0 && (
                                            <Section
                                                id="cancellations"
                                                title="Cancelled and withdrawn"
                                                count={creator.cancellations.length}
                                            >
                                                <CancellationHistory rows={creator.cancellations} />
                                            </Section>
                                        )}
                                    </>
                                ),
                            },
                            {
                                key: "channels",
                                label: "Channels",
                                node: (
                                    <Section id="channels" title="Channels">
                                        <div className="space-y-4">
                                            <Panel data-testid={IDS.instagram}>
                                                <p className="inline-flex items-center gap-2 text-label text-muted-foreground">
                                                    <Instagram className="h-3.5 w-3.5" />
                                                    Instagram
                                                </p>
                                                {!ig?.configured ? (
                                                    <p className="mt-4 text-body leading-relaxed text-muted-foreground">
                                                        Not configured on this deployment — follower
                                                        counts stay self-reported.
                                                    </p>
                                                ) : ig.connected ? (
                                                    <dl className="mt-4 space-y-4">
                                                        <Field label="Account">
                                                            @{ig.username}
                                                        </Field>
                                                        <Field label="Type">
                                                            {ig.account_type}
                                                        </Field>
                                                        <Field label="Followers">
                                                            {formatCompact(
                                                                ig.stats?.followers_count,
                                                            )}
                                                        </Field>
                                                        <Field label="Posts">
                                                            {formatCompact(ig.stats?.media_count)}
                                                        </Field>
                                                        <Field label="Engagement">
                                                            {ig.stats?.engagement_rate != null
                                                                ? `${ig.stats.engagement_rate}%`
                                                                : null}
                                                        </Field>
                                                        <Field label="Last read">
                                                            {formatDateTime(ig.last_refreshed_at)}
                                                        </Field>
                                                    </dl>
                                                ) : (
                                                    <p className="mt-4 text-body leading-relaxed text-muted-foreground">
                                                        {ig.status === "stale"
                                                            ? "Connection expired — they've been asked to reconnect."
                                                            : "Not connected."}
                                                        {creator.instagram_handle
                                                            ? ` Handle on file: @${creator.instagram_handle}.`
                                                            : ""}
                                                    </p>
                                                )}
                                            </Panel>

                                            <Panel data-testid={IDS.youtube}>
                                                <p className="inline-flex items-center gap-2 text-label text-muted-foreground">
                                                    <Youtube className="h-3.5 w-3.5" />
                                                    YouTube
                                                </p>
                                                {data.youtube?.url ? (
                                                    <a
                                                        href={data.youtube.url}
                                                        target="_blank"
                                                        rel="noreferrer noopener"
                                                        className="mt-4 block break-all text-meta text-primary-ink transition-colors duration-150 hover:text-primary-ink"
                                                    >
                                                        {data.youtube.url}
                                                    </a>
                                                ) : (
                                                    <p className="mt-4 text-meta text-muted-foreground">
                                                        No channel given.
                                                    </p>
                                                )}
                                                <p className="mt-3 text-body leading-relaxed text-muted-foreground">
                                                    A link, not a connection — we have no numbers
                                                    for YouTube.
                                                </p>
                                            </Panel>
                                        </div>
                                    </Section>
                                ),
                            },
                            {
                                key: "bookings",
                                label: "Bookings",
                                count: data.slot_bookings?.length,
                                node: (
                                    <Section
                                        id="bookings"
                                        title="Slot bookings"
                                        count={data.slot_bookings?.length}
                                    >
                                        {!data.slot_bookings?.length ? (
                                            <p
                                                data-testid={IDS.bookingsEmpty}
                                                className="rounded-md border border-border bg-card px-6 py-8 text-meta text-muted-foreground"
                                            >
                                                Nothing booked. A slot is taken once a fee is
                                                agreed.
                                            </p>
                                        ) : (
                                            <ul className="divide-y divide-divider rounded-md border border-border bg-card">
                                                {data.slot_bookings.map((b) => (
                                                    <li
                                                        key={b.id}
                                                        data-testid={IDS.booking(b.id)}
                                                        className="flex flex-col gap-2 px-5 py-4 md:flex-row md:items-center md:gap-6"
                                                    >
                                                        <span className="w-56 flex-none text-meta">
                                                            {formatDateTime(b.starts_at)}
                                                        </span>
                                                        <CollaborationLink
                                                            id={b.collaboration_id}
                                                            className="min-w-0 flex-1 text-meta"
                                                        >
                                                            {b.campaign_title || "Campaign"}
                                                        </CollaborationLink>
                                                        <StatePill state={b.state} />
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </Section>
                                ),
                            },
                            // The tags matching reads. Admin-only: a creator's
                            // tags decide which briefs find them across every
                            // brand, which is not a scoped console's call.
                            {
                                key: "tags",
                                label: "Tags",
                                node:
                                    allAccess && creator ? (
                                        <Section id="tags" title="Tags">
                                            <TagEditor
                                                endpoint={`/admin/creators/${id}/tags`}
                                                title="Matched on"
                                            />
                                        </Section>
                                    ) : null,
                            },
                            {
                                key: "history",
                                label: "History",
                                count: audit?.length,
                                node: !team && (
                                    <Section
                                        id="audit"
                                        title="Everything that happened"
                                        count={audit?.length}
                                    >
                                        <AuditTrail
                                            rows={audit}
                                            formatWhen={formatDateTime}
                                            emptyMessage="No decisions recorded against this creator yet."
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
                title={creator?.name}
                description="They're told what you write here, and it's what they'll fix before asking again."
                confirmLabel="Reject"
                submitting={busy === "reject"}
                onSubmit={(body) =>
                    act(
                        "reject",
                        () => api.post(`/admin/creators/${id}/reject`, body),
                        "Creator rejected",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "suspend"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Suspend"
                title={creator?.name}
                description="Stops the account. Work already under way is untouched — decide on those separately. Their verification is left exactly as it is."
                confirmLabel="Suspend"
                destructive
                submitting={busy === "suspend"}
                onSubmit={(body) =>
                    act(
                        "suspend",
                        () => api.post(`/admin/creators/${id}/suspend`, body),
                        "Account suspended",
                    )
                }
            />
            <ConfirmDialog
                open={dialog.kind === "reinstate"}
                onOpenChange={(v) => !v && setDialog({ kind: null })}
                kicker="Reinstate"
                title={creator?.name}
                description="Puts the account back. They can apply to briefs again."
                confirmLabel="Reinstate"
                submitting={busy === "reinstate"}
                onSubmit={(body) =>
                    act(
                        "reinstate",
                        () => api.post(`/admin/creators/${id}/reinstate`, body),
                        "Account reinstated",
                    )
                }
            />
        </DetailShell>
    );
}
