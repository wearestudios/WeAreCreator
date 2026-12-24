import "@/App.css";
import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { TOAST_DURATION } from "@/lib/feedback";
import { AuthProvider, BRAND_ROLES, useAuth } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { RETIRED_MARKETING_PATHS } from "@/lib/siteNav";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import RouteFade from "@/components/motion/RouteFade";
import { applyAppScope, applyTheme, surfaceFor } from "@/lib/surfaceTheme";
import RouteFallback from "@/components/RouteFallback";
import AnalyticsGate from "@/components/AnalyticsGate";
import { retryImport } from "@/lib/lazyRoute";
import { installGlobalErrorHandlers } from "@/lib/globalErrors";
import { installOfflineQueue } from "@/lib/offlineQueue";
import { CONSOLE_ROLES } from "@/lib/consoleScope";

// ---------------------------------------------------------------------------
// The surfaces, and where each one's code lives
// ---------------------------------------------------------------------------
//
// **This app shipped as one file.** Every creator on mobile data downloaded
// the admin console, the brand console and the manager screens — three
// surfaces they will never see — before their own dashboard could paint. The
// audience is a mid-range Android phone on Indian mobile data, which is
// precisely where that is not a rounding error.
//
// The split is **by audience, not by page**, and the chunk names below are what
// enforce it: webpack groups every import sharing a name into one file, so
// opening the console is one request rather than one per section, and moving
// between sections inside it never suspends. A per-page split would trade a
// bundle nobody needs for a waterfall everybody feels.
//
// What deliberately stays in the main bundle: the router, the auth context, the
// two error boundaries, `ProtectedRoute` — and `Home`, `Login` and `Signup`.
// Those three are the front door. Splitting them buys nothing (an anonymous
// visitor needs the landing page *now*, so its chunk would be fetched
// immediately anyway) and costs a second round trip on the one page where the
// first paint is the whole impression.
//
// Anything imported by two chunks — `ApplicationDetail`, the shared UI kit, the
// campaign pages — webpack hoists into a shared chunk of its own rather than
// duplicating. That is why `application` and `campaigns` are named separately
// below: all three consoles read one application through one component, and
// naming it says so.
const load = (importer) => lazy(() => retryImport(importer));

// The front door.
const Home = load(() => import(/* webpackChunkName: "landing" */ "@/pages/Home"));
const Login = load(() => import(/* webpackChunkName: "auth" */ "@/pages/Login"));
const Signup = load(() => import(/* webpackChunkName: "auth" */ "@/pages/Signup"));
const AdminLogin = load(() => import(/* webpackChunkName: "auth" */ "@/pages/AdminLogin"));
const GoogleReturn = load(() => import(/* webpackChunkName: "auth" */ "@/pages/GoogleReturn"));
const VerifyEmail = load(() => import(/* webpackChunkName: "auth" */ "@/pages/VerifyEmail"));
const ForgotPassword = load(() => import(/* webpackChunkName: "auth" */ "@/pages/ForgotPassword"));
const ResetPassword = load(() => import(/* webpackChunkName: "auth" */ "@/pages/ResetPassword"));
const ChangePassword = load(() => import(/* webpackChunkName: "auth" */ "@/pages/ChangePassword"));

// The rest of the marketing site, plus the two legal pages and the 404. Read
// once by somebody who is not signed in, and never again.
const ForBrands = load(() => import(/* webpackChunkName: "marketing" */ "@/pages/ForBrands"));
const ForCreators = load(() => import(/* webpackChunkName: "marketing" */ "@/pages/ForCreators"));
const Contact = load(() => import(/* webpackChunkName: "marketing" */ "@/pages/Contact"));
const About = load(() => import(/* webpackChunkName: "marketing" */ "@/pages/About"));
const NotFound = load(() => import(/* webpackChunkName: "marketing" */ "@/pages/NotFound"));
const Terms = load(() =>
    import(/* webpackChunkName: "marketing" */ "@/pages/Legal").then((m) => ({ default: m.Terms })),
);
const Privacy = load(() =>
    import(/* webpackChunkName: "marketing" */ "@/pages/Legal").then((m) => ({ default: m.Privacy })),
);

// `/dashboard` is two surfaces behind one path, so the dispatcher gets a chunk
// of its own — naming it `creator` made a brand manager download the creator
// app to reach the file that decides they are not one. See Dashboard.jsx.
const Dashboard = load(() => import(/* webpackChunkName: "dashboard" */ "@/pages/Dashboard"));

// The creator's own app.
const CreatorOnboarding = load(() =>
    import(/* webpackChunkName: "creator" */ "@/pages/CreatorOnboarding"),
);
const CreatorProfile = load(() =>
    import(/* webpackChunkName: "creator" */ "@/pages/CreatorProfile"),
);
const CreatorWork = load(() => import(/* webpackChunkName: "creator" */ "@/pages/CreatorWork"));
const CreatorPayments = load(() =>
    import(/* webpackChunkName: "creator" */ "@/pages/CreatorPayments"),
);
const SelfCheckIn = load(() => import(/* webpackChunkName: "creator" */ "@/pages/SelfCheckIn"));
const InstagramCallback = load(() =>
    import(/* webpackChunkName: "creator" */ "@/pages/InstagramCallback"),
);

// The brand console.
const BrandOnboarding = load(() =>
    import(/* webpackChunkName: "brand" */ "@/pages/BrandOnboarding"),
);
const PostCampaign = load(() => import(/* webpackChunkName: "brand" */ "@/pages/PostCampaign"));
// The results dashboard, shared by the brand and the console — named apart from
// both, so neither audience downloads the other's surface to reach it.
const CampaignResults = load(() => import(/* webpackChunkName: "results" */ "@/pages/CampaignResults"));
const AdminCampaignResults = load(() =>
    import(/* webpackChunkName: "results" */ "@/pages/CampaignResults").then((m) => ({
        default: m.AdminCampaignResults,
    })),
);
// There is no brand creator directory, deliberately — see `_brand_visible_creator`
// and the "Creators a brand may see" block in `server.py`. A brand reaches
// creators through its own briefs: the applicant board, its invitations, and
// the per-brief suggestions panel. The route was removed along with the two
// endpoints behind it, so a bookmark lands on the 404 rather than an empty page.
const BrandCampaignApplicants = load(() =>
    import(/* webpackChunkName: "brand" */ "@/pages/BrandCampaignApplicants"),
);
const BrandCampaigns = load(() =>
    import(/* webpackChunkName: "brand" */ "@/pages/BrandCampaigns"),
);
const BrandShortlist = load(() =>
    import(/* webpackChunkName: "brand" */ "@/pages/BrandShortlist"),
);
const BrandResults = load(() => import(/* webpackChunkName: "brand" */ "@/pages/BrandResults"));

// The person running the shoot.
const ManagerHome = load(() => import(/* webpackChunkName: "manager" */ "@/pages/ManagerHome"));
const ManagerCampaigns = load(() =>
    import(/* webpackChunkName: "manager" */ "@/pages/ManagerCampaigns"),
);
const ManagerCampaign = load(() =>
    import(/* webpackChunkName: "manager" */ "@/pages/ManagerCampaign"),
);

// The brief feed and one brief, read by creators, brands and admins alike.
const Campaigns = load(() => import(/* webpackChunkName: "campaigns" */ "@/pages/Campaigns"));
const CampaignDetail = load(() =>
    import(/* webpackChunkName: "campaigns" */ "@/pages/CampaignDetail"),
);
// One application, at three routes off one component.
const ApplicationDetail = load(() =>
    import(/* webpackChunkName: "application" */ "@/components/application/ApplicationDetail"),
);
// One page, three scopes — the endpoint decides what each role sees.
const ShootCalendar = load(() =>
    import(/* webpackChunkName: "calendar" */ "@/pages/ShootCalendar"),
);

// The admin console: the layout, its seventeen sections and its four detail
// pages, all one chunk. **Grouped rather than split further** because moving
// between sections is what an admin does all afternoon, and a chunk boundary
// there would put a fallback under the sidebar forty times an hour.
const AdminConsole = load(() => import(/* webpackChunkName: "admin" */ "@/pages/AdminConsole"));
const adminRoute = (key) =>
    load(() =>
        import(/* webpackChunkName: "admin" */ "@/components/admin/routes").then((m) => ({
            default: m[key],
        })),
    );
const OverviewRoute = adminRoute("OverviewRoute");
const PaymentsRoute = adminRoute("PaymentsRoute");
const CalendarRoute = adminRoute("CalendarRoute");
const MoreRoute = adminRoute("MoreRoute");
const DownloadsRoute = adminRoute("DownloadsRoute");
const CreatorReviewsRoute = adminRoute("CreatorReviewsRoute");
const CampaignReviewsRoute = adminRoute("CampaignReviewsRoute");
const BrandReviewsRoute = adminRoute("BrandReviewsRoute");
const QueueRoute = adminRoute("QueueRoute");
const CampaignsRoute = adminRoute("CampaignsRoute");
const NewCampaignRoute = adminRoute("NewCampaignRoute");
const CreatorsRoute = adminRoute("CreatorsRoute");
const BrandsRoute = adminRoute("BrandsRoute");
const PerformanceRoute = adminRoute("PerformanceRoute");
const AnalyticsRoute = adminRoute("AnalyticsRoute");
const HealthRoute = adminRoute("HealthRoute");
const AuditRoute = adminRoute("AuditRoute");
const TeamRoute = adminRoute("TeamRoute");
const DeletionsRoute = adminRoute("DeletionsRoute");
const EnquiriesRoute = adminRoute("EnquiriesRoute");
const SettingsRoute = adminRoute("SettingsRoute");
const DormantRoute = adminRoute("DormantRoute");
const DisputesRoute = adminRoute("DisputesRoute");
const CircumventionRoute = adminRoute("CircumventionRoute");
const RetentionRoute = adminRoute("RetentionRoute");
const CaseStudiesRoute = adminRoute("CaseStudiesRoute");
const SurveyRoute = adminRoute("SurveyRoute");
const UnfinishedRoute = adminRoute("UnfinishedRoute");
const AdminCampaignDetail = load(() =>
    import(/* webpackChunkName: "admin" */ "@/components/admin/CampaignDetailPage"),
);
const AdminCreatorDetail = load(() =>
    import(/* webpackChunkName: "admin" */ "@/components/admin/CreatorDetailPage"),
);
const AdminBrandDetail = load(() =>
    import(/* webpackChunkName: "admin" */ "@/components/admin/BrandDetailPage"),
);
const AdminCollaborationDetail = load(() =>
    import(/* webpackChunkName: "admin" */ "@/components/admin/CollaborationDetailPage"),
);

// Attached at module load rather than in an effect, so a rejection thrown
// while the first render is still in flight is already covered.
installGlobalErrorHandlers();
// Drains anything a previous session left behind before the first render, so a
// manager whose phone died mid-shift finds their check-ins already sent.
installOfflineQueue();

/**
 * The second layer: a crash inside a page, caught below the router.
 *
 * The root boundary would also catch this, but it cannot un-catch it — the
 * fallback would stay until a manual reload, even after the user navigated
 * somewhere that works. This one resets on the pathname, so leaving the broken
 * screen is enough. It also sits below `ImpersonationBanner`, which therefore
 * survives a page crash — an admin must never be left acting as somebody else
 * with nothing on screen saying so.
 */
function RouteBoundary({ children }) {
    const { pathname } = useLocation();
    return (
        <ErrorBoundary variant="page" name="route" resetOn={pathname}>
            {children}
        </ErrorBoundary>
    );
}

/**
 * `data-theme` exists only on console routes. This is what makes that true.
 *
 * `AdminConsole` applies the theme on mount and clears it on unmount, which
 * covers every ordinary navigation. It does not cover the case the pre-paint
 * script creates: a hard load of `/admin` writes the attribute *before React
 * runs*, and if that person is not signed in they are redirected to
 * `/admin/login` — the console never mounts, nothing ever clears it, and the
 * attribute is left on a page that is not the console. Found in a browser:
 * the landing page rendered in the light theme.
 *
 * So the invariant is maintained by the one thing that sees every route
 * change, rather than by the component that happens to want it. Clearing a
 * theme that is already absent costs nothing, so this does nothing at all on
 * the overwhelming majority of navigations.
 */
/**
 * The only thing that writes the surface attribute.
 *
 * **One writer, because the alternative is two and they drift.** The console
 * used to apply its own theme on mount and clear it on unmount, which worked
 * while light was a single opt-in screen; with the whole product on the light
 * surface, an unmount handler racing a navigation guard is how a dashboard
 * ends up navy for a frame. This runs on every path change and the console
 * only ever *tells* it what the account chose.
 *
 * The pre-paint script in `public/index.html` has already done this on a hard
 * load. This is what handles a soft navigation, and what carries the account's
 * console choice once `/auth/me` has answered.
 */
function SurfaceGuard() {
    const { pathname } = useLocation();
    const { user } = useAuth();
    const accountTheme = user?.console_theme ?? null;
    React.useEffect(() => {
        applyTheme(surfaceFor(pathname, accountTheme));
        applyAppScope(pathname);
    }, [pathname, accountTheme]);
    return null;
}

function App() {
    return (
        <div className="App">
            {/* Outside AuthProvider and the router on purpose — those two can
                throw as easily as anything else, and a boundary inside them
                would go down with them. The fallback uses plain anchors and a
                real reload for exactly the same reason: it must not need the
                router it may be standing in for. */}
            <ErrorBoundary variant="page" name="app">
            <AuthProvider>
                <BrowserRouter>
                    {/* Above the router on purpose. Inside it, a route could
                        be added tomorrow that never renders the banner, and
                        the one requirement of view-as is that you always know
                        you are in it. */}
                    <ImpersonationBanner />
                    <RouteBoundary>
                    {/* **Inside the route boundary, not outside it.** A chunk
                        that never arrives rejects through Suspense, and the
                        boundary above is what turns that into a page saying so
                        with a reload on it rather than a blank screen. Outside,
                        the rejection would reach the root boundary and take the
                        impersonation banner down with it.

                        One Suspense for every route rather than one each: the
                        fallback replaces the whole page either way, and a
                        boundary per route is a boundary somebody forgets on the
                        route they add next month. */}
                    <Suspense fallback={<RouteFallback />}>
                    {/* **The settle between screens.** It restarts an
                        animation on a stable wrapper rather than keying a
                        subtree on the path — `/admin` is a layout route
                        holding the sidebar and the badge counts across
                        eighteen sections, and a key there would rebuild all
                        of it, and refetch, every time somebody pressed one.
                        Keyed on the *surface* for the same reason: moving
                        within the console is the `<Outlet>`'s settle, not the
                        whole screen's.

                        Inside Suspense, so the animation lands on the route
                        somebody navigated to rather than on the skeleton
                        standing in for it. And untouched on the five
                        marketing paths, which stagger every section in on
                        scroll already — two motion layers on one page is the
                        same pixels animated twice at two durations. */}
                    {/* Takes `data-theme` off anything that is not the
                        console — see the component. */}
                    <SurfaceGuard />
                    {/* The public site's recorder: on the marketing pages, for
                        a signed-out visitor, and nowhere else — see the
                        component. Inside the router and the auth provider
                        because it reads both. */}
                    <AnalyticsGate />
                    <RouteFade>
                    <Routes>
                        <Route path="/" element={<Home />} />
                        <Route path="/login" element={<Login />} />
                        <Route path="/signup" element={<Signup />} />
                        <Route path="/admin/login" element={<AdminLogin />} />
                        {/* The paths the emails link to; `VERIFY_EMAIL_PATH`
                            and its two siblings in server.py. */}
                        <Route path="/auth/google" element={<GoogleReturn />} />
                        <Route path="/verify-email" element={<VerifyEmail />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />
                        <Route path="/reset-password" element={<ResetPassword />} />
                        <Route
                            path="/account/password"
                            element={
                                <ProtectedRoute>
                                    <ChangePassword />
                                </ProtectedRoute>
                            }
                        />
                        <Route path="/terms" element={<Terms />} />
                        <Route path="/privacy" element={<Privacy />} />
                        <Route path="/for-brands" element={<ForBrands />} />
                        <Route path="/for-creators" element={<ForCreators />} />
                        {/* The retired pages. /how-it-works lands on the home
                            page's "How it works" section and /why-weare on
                            /for-brands; the redirects are `replace` so the
                            back button does not bounce.
                            The 301 half is in vercel.json, which is what a
                            crawler and an old link actually meet. */}
                        {RETIRED_MARKETING_PATHS.map(([from, to]) => (
                            <Route key={from} path={from} element={<Navigate to={to} replace />} />
                        ))}
                        <Route path="/contact" element={<Contact />} />
                        <Route path="/about" element={<About />} />
                        <Route
                            path="/dashboard"
                            element={
                                <ProtectedRoute>
                                    <Dashboard />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/dashboard/work"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <CreatorWork />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/dashboard/payments"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <CreatorPayments />
                                </ProtectedRoute>
                            }
                        />
                        {/* The shoot calendar. One page, three scopes — the
                            endpoint decides what each role sees, so the route
                            takes the union of the three rather than three
                            near-identical routes. */}
                        <Route
                            path="/calendar"
                            element={
                                <ProtectedRoute
                                    roles={[...BRAND_ROLES, "campaign_manager", "admin"]}
                                >
                                    <ShootCalendar />
                                </ProtectedRoute>
                            }
                        />
                        {/* Opened by a camera at a venue. Creator-only: the
                            code checks a booking, and nobody else has one. */}
                        <Route
                            path="/check-in"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <SelfCheckIn />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/onboarding/creator"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <CreatorOnboarding />
                                </ProtectedRoute>
                            }
                        />
                        {/* Where Instagram redirects back to after OAuth.
                            Must match INSTAGRAM_REDIRECT_URI on the server. */}
                        <Route
                            path="/onboarding/creator/instagram"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <InstagramCallback />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/onboarding/brand"
                            element={
                                <ProtectedRoute roles={BRAND_ROLES}>
                                    <BrandOnboarding />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/campaigns/new"
                            element={
                                <ProtectedRoute roles={BRAND_ROLES}>
                                    <PostCampaign />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/campaigns/:id/edit"
                            element={
                                <ProtectedRoute roles={BRAND_ROLES}>
                                    <PostCampaign />
                                </ProtectedRoute>
                            }
                        />
                        {/* The brand's three lists. `/dashboard` is its home. */}
                        <Route
                            path="/brand/campaigns"
                            element={
                                <ProtectedRoute roles={BRAND_ROLES}>
                                    <BrandCampaigns />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/brand/shortlist"
                            element={
                                <ProtectedRoute roles={BRAND_ROLES}>
                                    <BrandShortlist />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/brand/results"
                            element={
                                <ProtectedRoute roles={BRAND_ROLES}>
                                    <BrandResults />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/brand/campaigns/:id/results"
                            element={
                                <ProtectedRoute roles={[...BRAND_ROLES, "admin"]}>
                                    <CampaignResults />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/brand/campaigns/:id/applicants"
                            element={
                                <ProtectedRoute roles={[...BRAND_ROLES, "admin"]}>
                                    <BrandCampaignApplicants />
                                </ProtectedRoute>
                            }
                        />
                        {/* Everything about the creator's own account: a short
                            list, and one screen behind each line of it. Editing
                            lives at /onboarding/creator. */}
                        <Route
                            path="/profile"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <CreatorProfile />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/profile/:section"
                            element={
                                <ProtectedRoute roles={["creator"]}>
                                    <CreatorProfile />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/brand/applications/:id"
                            element={
                                <ProtectedRoute roles={[...BRAND_ROLES, "admin"]}>
                                    <ApplicationDetail
                                        backTo="/brand/shortlist"
                                        backLabel="Shortlist"
                                        standalone
                                    />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/campaigns"
                            element={
                                <ProtectedRoute roles={["creator", "admin"]}>
                                    <Campaigns />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/campaigns/:id"
                            element={
                                <ProtectedRoute roles={["creator", ...BRAND_ROLES, "admin"]}>
                                    <CampaignDetail />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/manager"
                            element={
                                <ProtectedRoute roles={["campaign_manager", "admin"]}>
                                    <ManagerHome />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/manager/campaigns"
                            element={
                                <ProtectedRoute roles={["campaign_manager", "admin"]}>
                                    <ManagerCampaigns />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/manager/campaigns/:id"
                            element={
                                <ProtectedRoute roles={["campaign_manager", "admin"]}>
                                    <ManagerCampaign />
                                </ProtectedRoute>
                            }
                        />
                        {/* One application, for the person running the shoot.
                            The same component the admin and the brand read —
                            and until this route existed there was no URL a
                            campaign manager could open to see one at all,
                            although `get_application` has always served them.
                            That gap cost them the three things the server
                            already lets them do: review a draft, answer a
                            creator's question, and read the work notes.

                            `slotBase` is the only thing that differs. The
                            other actions are brand-owned transitions the
                            server never offers a manager, so their buttons do
                            not render here. */}
                        <Route
                            path="/manager/applications/:id"
                            element={
                                <ProtectedRoute roles={["campaign_manager", "admin"]}>
                                    <ApplicationDetail
                                        standalone
                                        slotBase="/manager"
                                        backTo="/manager/campaigns"
                                        backLabel="Campaigns"
                                        crumbs={[
                                            { label: "Campaigns", to: "/manager/campaigns" },
                                            { label: "Application" },
                                        ]}
                                    />
                                </ProtectedRoute>
                            }
                        />
                        {/* The console is a layout, and everything under it is
                            its own address. `/admin/login` is declared above
                            this block and stays a separate page — it is the
                            only /admin path that must not require an admin. */}
                        <Route
                            path="/admin"
                            element={
                                <ProtectedRoute roles={CONSOLE_ROLES}>
                                    <AdminConsole />
                                </ProtectedRoute>
                            }
                        >
                            <Route index element={<OverviewRoute />} />
                            <Route path="creator-reviews" element={<CreatorReviewsRoute />} />
                            <Route path="campaign-reviews" element={<CampaignReviewsRoute />} />
                            <Route path="brand-reviews" element={<BrandReviewsRoute />} />
                            <Route path="queue" element={<QueueRoute />} />

                            {/* List, then detail. Nested rather than sibling
                                paths so the tab strip stays put and only the
                                panel under it changes. */}
                            <Route path="campaigns" element={<CampaignsRoute />} />
                            <Route path="campaigns/new" element={<NewCampaignRoute />} />
                            <Route path="campaigns/:id" element={<AdminCampaignDetail />} />
                            <Route path="campaigns/:id/results" element={<AdminCampaignResults />} />
                            <Route path="creators" element={<CreatorsRoute />} />
                            <Route path="creators/:id" element={<AdminCreatorDetail />} />
                            <Route path="brands" element={<BrandsRoute />} />
                            <Route path="brands/:id" element={<AdminBrandDetail />} />
                            {/* No list route: collaborations are reached from
                                the queue, a campaign or a creator, which is
                                where the question about one always starts. */}
                            <Route
                                path="collaborations/:id"
                                element={<AdminCollaborationDetail />}
                            />
                            {/* One application, on its own page. Same
                                component as the brand's route below — the two
                                consoles reading one application through one
                                implementation is what stops them describing it
                                differently. */}
                            <Route
                                path="applications/:id"
                                element={<AdminCollaborationDetail />}
                            />
                            <Route path="payments" element={<PaymentsRoute />} />
                            <Route path="calendar" element={<CalendarRoute />} />
                            <Route path="more" element={<MoreRoute />} />
                            <Route path="downloads" element={<DownloadsRoute />} />
                            <Route path="performance" element={<PerformanceRoute />} />
                            <Route path="analytics" element={<AnalyticsRoute />} />
                            <Route path="health" element={<HealthRoute />} />
                            <Route path="audit" element={<AuditRoute />} />
                            <Route path="team" element={<TeamRoute />} />
                            <Route path="deletions" element={<DeletionsRoute />} />
                            <Route path="enquiries" element={<EnquiriesRoute />} />
                            <Route path="settings" element={<SettingsRoute />} />
                            <Route path="case-studies" element={<CaseStudiesRoute />} />
                            <Route path="dormant" element={<DormantRoute />} />
                            <Route path="unfinished" element={<UnfinishedRoute />} />
                            <Route path="survey" element={<SurveyRoute />} />
                            <Route path="disputes" element={<DisputesRoute />} />
                            <Route path="circumvention" element={<CircumventionRoute />} />
                            <Route path="retention" element={<RetentionRoute />} />
                            {/* A bad path under /admin lands on the console
                                rather than the marketing site. */}
                            <Route path="*" element={<Navigate to="/admin" replace />} />
                        </Route>
                        {/* A designed 404 rather than a redirect home. A
                            mistyped URL, a link from an old post and a brief
                            that has since closed all used to land silently on
                            the front page, which is indistinguishable from
                            the link having worked. */}
                        <Route path="*" element={<NotFound />} />
                    </Routes>
                    </RouteFade>
                    </Suspense>
                    </RouteBoundary>
                </BrowserRouter>
                {/* One position for every toast in the app.
                    top-center rather than a corner: on a phone a corner toast
                    is either under the notch or over the bottom-anchored
                    primary action, and this product is mostly used on phones.
                    Durations and the success/error treatments come from
                    lib/feedback.js, so no call site sets its own. */}
                <Toaster
                    theme="dark"
                    position="top-center"
                    closeButton
                    duration={TOAST_DURATION.success}
                    toastOptions={{
                        classNames: {
                            toast:
                                "group rounded-lg border border-border bg-background/95 " +
                                "text-foreground shadow-xl shadow-scrim/50 backdrop-blur-xl grain-surface",
                            title: "text-meta leading-snug",
                            description: "text-meta text-muted-foreground",
                            // Success and failure must be distinguishable
                            // without reading — a green rule and a red one,
                            // on the leading edge where the eye lands first.
                            success: "border-l-2 border-l-emerald-400",
                            error: "border-l-2 border-l-destructive",
                            info: "border-l-2 border-l-sky-400",
                            warning: "border-l-2 border-l-amber-400",
                            actionButton:
                                "rounded-full bg-primary px-3 text-primary-foreground hover:bg-primary-hover",
                            closeButton:
                                "border-border bg-card text-muted-foreground hover:text-foreground",
                        },
                    }}
                />
            </AuthProvider>
            </ErrorBoundary>
        </div>
    );
}

export default App;
