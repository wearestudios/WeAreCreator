# WeAre Creators

Two-sided marketplace connecting verified creators with brands running paid
campaigns in Bengaluru. The product is Bengaluru-first — user-facing copy says
Bengaluru, not "every city in India". The city field and the category list are
deliberately open for later expansion, but don't write claims the operation
can't back. Roles: `creator`, `brand_manager`, `admin`, `weare_team` (staff,
the admin console scoped to assigned brands), `campaign_manager` (staff,
assigned per campaign — sees only what they're assigned to). `brand` is the old
name for `brand_manager` and both are still accepted — see below.

- **Backend** — FastAPI + Motor (async MongoDB), entirely in `backend/server.py`.
  JWT in httpOnly cookies (`access_token` / `refresh_token`).
- **Frontend** — React 19 + CRA/craco, Tailwind, shadcn/ui in
  `frontend/src/components/ui/`, framer-motion, sonner. `@/` aliases `src/`.
- **Run it** — `docker compose up` (Mongo + API + frontend). See `PREVIEW.md`.
- **Design tooling** — `.claude/TOOLING.md`. The `ui-ux-pro-max` skill is
  committed under `.claude/skills/` and activates on its own; gstack installs
  per session. Where either disagrees with the design system below, this file
  wins — its numbers were measured against this product.

## Routers and auth

All routes mount under `/api` (`api_router`), with sub-routers by audience:
`/auth` and `/public` (unauthenticated), `/creator`, `/brand` (some endpoints also
allow `admin`), `/admin`, `/campaigns` (creator + admin; detail also the owning
brand), `/collaborations` (work notes — brand, admin and the assigned manager),
`/notifications` (any signed-in user), and `/manager` (campaign_manager + admin,
scoped to assigned campaigns via `_managed_campaign_or_404`).

Guard every non-public endpoint with the `require_roles` dependency factory:

```python
@brand_router.get("/dashboard")
async def get_brand_dashboard(user: dict = Depends(require_roles(*BRAND_ROLES))):
```

`get_current_user` decodes the cookie (or `Authorization: Bearer`) and returns the
user document with `password_hash` stripped. **Anybody with a password
signs in with email + password**, staff, creators and brands alike. Creators and
brands can also use a WhatsApp code where the deployment can send one.

Ownership is checked separately from role: `_own_campaign_or_404` and
`_brand_collab_or_404` return 404 (not 403) for another brand's records.

## Email and password

The first door on `/login` and `/signup`. WhatsApp is the second, behind
`MethodSwitch`, and `GET /auth/methods` decides whether it is drawn at all: a
box with no AiSensy credential and no simulation cannot send a code, so it does
not offer one. `backend/emailer.py` is the only code that talks to Resend, and
`test_email_auth.py` drives every rule here over HTTP.

- **The password decides who may sign in, not the role.** An account made over
  WhatsApp has `password_hash: None` and is refused with `use_whatsapp`; a reset
  gives it a password. `_create_signup_account` is the one writer behind both
  doors, so the two cannot make different accounts.
- **An email sign-up's phone number is unproven** (`phone_verified: False`), and
  `/auth/otp/request` refuses it with `use_password`. Otherwise whoever holds
  that phone signs in to an account somebody else made and still has the
  password to.
- **Confirming the address blocks nothing.** Somebody opened a campaign link to
  apply; an email that lands in spam is not a reason to stop them.
  `ConfirmEmailNotice` asks until it is done. Resetting a password confirms the
  address too, because it proves the same thing.
- **Links are single use and stored only as a hash** (`email_tokens`).
  `_consume_email_token` deletes as its claim. A reset checks the new password
  *before* spending the link. They are built on `_share_base()`, so
  `CORS_ORIGINS` must lead with the public address.
- **`/auth/password/forgot` answers the same for every address**, including one
  over its hourly limit, and sends in a background task so timing says nothing
  either.
- **Changing or resetting a password ends every earlier session**:
  `_session_predates_password` compares the token's `iat` with
  `password_changed_at`, in `get_current_user` and in `/auth/refresh`.
- Wrong guesses are counted on the account (`LOGIN_MAX_ATTEMPTS`, 8) and lock it
  for `LOGIN_LOCKOUT_MINUTES` (15), on the change-password form as well. A reset
  clears the lock.
- With no `RESEND_API_KEY`, a simulated email prints its link to the log. In
  production it is dropped and reported as `unconfigured`: a live reset link in
  a log is a password in a log.
- The campaign somebody came from rides on `next` through sign-up, log-in and
  forgot links. The reset email opens a cold page, so `lib/resetNext.js` keeps
  it in this browser for an hour.
- Refusals carry a `code` (`_auth_error`), like the OTP ones below.

### Continue with Google

A third door on the same two pages, drawn only while `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` are set. `backend/google_signin.py` is the only code that
talks to Google (server-side code flow with PKCE; no Google script on the
site), and `test_google_signin.py` drives the rest over HTTP.

- **Matched on Google's `sub`, stored as `google_sub`.** A matching email links
  an existing account once, and only where Google runs the mailbox (gmail.com or
  a Workspace `hd`). Any other address has to use its password.
- **Linking an account whose address nobody had confirmed removes its
  password** and ends its sessions, or somebody could sign up with another
  person's email and keep a way in after the owner arrives.
- **Creators and brands only.** Staff keep email and password.
- **Somebody new still fills in the sign-up form** (role, name, number, terms).
  The address comes off a signed 30 minute cookie, never off the request body,
  and `_register_account` is shared with the password door. The number stays
  `phone_verified: False`.
- Not drawn inside Instagram's or Facebook's own browser (`lib/inAppBrowser.js`),
  where Google refuses to sign anybody in.
- The redirect address is `_share_base()` plus `/auth/google`.

## The OTP front door

The WhatsApp half of login and signup is two steps, a number then a code, in
one component, `frontend/src/components/OtpForm.jsx`. `Signup.jsx` wraps it with
the fields a new account needs and blocks the send until they are valid, passing
`blockedReason` so the disabled button says why. A bare ten-digit Indian mobile
is read as `+91` by `normalizePhone`.

**Every OTP refusal carries a `code`, and the form dispatches on the code, not
on the prose.** `_otp_error(status, code, message, **extra)` builds them —
`{"detail": {"message", "code", ...}}`, the same shape the Instagram and
impersonation refusals use, read by `formatApiError` / `apiErrorCode` in
`lib/api.js`. Twelve codes, listed in `tests/unit/test_otp_errors.py`, which
fails if the set changes.

The codes exist because the form has to *decide something*, and deciding it by
matching English means a copy edit breaks a login screen:

- `FAILURES` in `OtpForm.jsx` maps each code to some of `coolsDown`,
  `offerResend`, `clearCode`, `backToPhone`. An unrecognised code falls through
  `|| {}` to "show the message and do nothing", so a code deployed on the
  server before the form catches up degrades rather than throwing.
- **`cooldown` carries `retry_after` and the countdown is seeded from it**,
  never from a local constant. The form used to set a flat 30s while the
  message said "wait 23s", so the button stayed dead after the server would
  have accepted it — and the two 429s are not the same thing: `hourly_limit`
  has no countdown that will clear inside the session, so it sends the user
  back to the number field instead of ticking down to nothing.
- **`wrong_code` carries `remaining` and must not offer a resend.** They got
  the code; they mistyped it. Resending invalidates the one they are holding,
  so "didn't get it? resend" — which used to be appended to *every* failure —
  is advice that makes it worse.
- `locked_out` is raised at two sites, before the comparison and after the
  decrement, or the fifth wrong code reads as a sixth.

### The fixed test code

`OTP_TEST_CODE` issues one fixed six-digit code for every request, so testing
signup doesn't mean reading a code out of the deploy log each time. It is a
login bypass for anyone who knows a phone number, so it is fenced on four
sides and **all four must be open**: the value is six digits, `APP_ENV`/`ENV`
is not `production|prod|live`, no AiSensy credential is set, and
`_simulation_allowed()`. Refusal is logged as an error, use is logged as a
warning on *every* code, and `warn_about_fixed_test_otp()` announces the state
at boot — the failure this guards against is a staging setting riding quietly
into production.

- **The production check is independent of `_simulation_allowed()`**, which
  returns true for `ALLOW_OTP_SIMULATION=true` whatever `APP_ENV` says. Leaning
  on it alone would let `APP_ENV=production ALLOW_OTP_SIMULATION=true` hand out
  a fixed code; a unit test pins exactly that combination.
- It is deliberately **not** `_is_production()`, which reads an unset `APP_ENV`
  as production. That is right for warning about a missing admin account and
  wrong here — it would refuse the code on a box labelled `APP_ENV=staging`,
  which is where this is meant to work.
- **Only the value is fixed, never the safeguards.** The code is hashed,
  stored, expired, counted and locked out exactly like a random one, and
  `verify_otp` has no branch for it — it is accepted there because it is the
  code that was issued. TTL, resend cooldown, hourly limit and attempt lockout
  all stay on and stay testable; unit tests assert the absence of a shortcut.
- The response carries `test_mode` as a **boolean and never the code** — a
  response body is the one place a live code must not appear. `OtpForm` reads
  it before the plain simulation notice, which is less specific and would
  otherwise send somebody to the log for a code they already know.

Validation is inline and fires on blur, not on submit: `validatePhone` names
the three distinct problems (no country code, too short, not an Indian mobile)
rather than answering all of them with "invalid". A plain-string `detail` still
renders — the two signup-integrity refusals have no code because the client
already prevents them.

## The brand manager

A brand has exactly **one login**, and it belongs to a named person captured at
registration: full name, designation, WhatsApp number (which *is* the login),
work email. That person is the `brand_manager`.

- `BRAND_ROLES = ("brand", "brand_manager")` — spread into `require_roles` on
  every brand endpoint. `brand` is what the role used to be called; startup
  migrates real accounts over (demo feed rows, which have no phone and nobody
  signs into, are left alone). Never name either string directly; use the tuple,
  or `is_brand_side(user)`.
- **`_brand_scope(user)` is how every brand-scoped query finds its brand.**
  Reaching for `user["_id"]` is correct only while the login and the brand are
  the same row — a unit test fails any brand endpoint that does. The actor's own
  id is still right for `agreed_by` and `checked_in_by`.
- One login per brand is a database constraint (`one_manager_per_brand`, partial
  unique on `users.brand_id`), not a rule to remember. There is no endpoint that
  mints a second manager. Don't add one.
- **Campaigns default their manager to the brand's own person** — `manager_id`,
  `manager_name`, `manager_phone`, `manager_email` from `_brand_manager_contact`.
  An admin can still reassign to a WeAre manager.
- That default means `_managed_campaign_or_404` would pass a brand manager into
  the `/manager` router on ownership alone. **The role guard is the only thing
  keeping them out**, and out of the daysheet CSV, which carries creators' phone
  numbers by design. Every `/manager` route stays `require_roles("campaign_manager",
  "admin")`; a unit test enforces it.
- What the brand manager can do on their own campaigns: pause, resume, close,
  edit while draft, accept/decline, invite (verified brands only), record the
  agreed fee, approve content or request changes, mark attendance, and read a
  phone-free roster. **Going live is not theirs** — that stays with admin review.
  Pause/resume/invite/check-in share one implementation with the admin routes
  (`_pause_campaign`, `_resume_campaign`, `_invite_creators`,
  `_check_in_collaboration`) so the two can't diverge.
- `notify_brand_manager` tells them what happened; `_tell_brand_manager_unless_managed`
  skips the message when the campaign's manager *is* them and
  `notify_campaign_manager` already sent one. Two WhatsApps for one booking is
  how a channel stops being read.
- Every brand-manager action audits with `**_campaign_audit_context(campaign)`,
  which attaches `brand_id` and `campaign_id`. "Everything this brand did" and
  "everything that happened on this brief" are the questions the log is asked.

## Creator data a brand may see

`_brand_visible_creator` is the **only** projection of a creator on any
brand-facing surface — the applicant board, the suggestions panel, the notes
header and the closed-campaign export all go through it. It is an allow-list
(`_BRAND_VISIBLE_CREATOR_FIELDS`): name, photo, Instagram and YouTube handles
with their public stats, follower count and its provenance, engagement rate,
city, niches, genres, platforms, base rate, verification status.

**A brand never receives a phone number, WhatsApp number, email or full
address** — not at any collaboration state, not in the invite flow, not in an
export. This is a change: the applicant board used to reveal an email and a
phone once a collaboration reached `accepted`, so taking somebody onto a
campaign handed over a contact they never offered. Brands reach creators through
the platform — the invite endpoint reads the number and never returns it.

`BRAND_FORBIDDEN_CREATOR_FIELDS` lists what must never appear; a unit test walks
every brand response shape looking for both the keys and the values, and an
integration test does the same against live HTTP. The WeAre manager's roster and
daysheet still carry phone numbers — that is the job of the person at the door —
and stay behind the staff role. The brand's roster passes
`reveal_contact=False`, which omits the key rather than nulling it.

### There is no roster to browse

`GET /brand/creators` and `/brand/creators/filters` paged through **every
verified creator on the platform**, filterable by niche, city and follower
range, from a "Creators" link in the navbar on every brand screen. That is a
database of people the brand has no relationship with, presented as something
to shop through — and the allow-list was governing what a brand saw about each
of them while nothing governed *which* of them a brand saw at all.

Both endpoints are gone, along with `pages/BrandCreatorDirectory.jsx`, its
route and both links. A brand reaches creators through **its own briefs**:

- the applicant board, for people who pitched;
- the invited strip, for people it asked;
- `GET /brand/campaigns/{id}/suggested-creators` — the curated half, and the
  deliberate replacement. Ranked against **one campaign** with the reasons
  shipped, so it is a shortlist for a brief rather than a directory with a
  search box; anyone who has already applied or been invited is excluded.

**`weare_team` gains nothing here, which is the deliberate reading of "keeps
directory access".** They never had `/brand/creators` — its guard was
`require_roles(*BRAND_ROLES, "admin")` — and they already reach creators
scoped through `_console_creator_ids`. Widening a staff role's surface as a
side effect of a lockdown is the opposite of what the lockdown is for. The
global creator directory and its review queue stay admin-only, as they were.

The marketing copy moved with it: `/for-brands` step two said applicants
arrive "ranked alongside verified creators who fit", which described a roster.
It reads "beside creators matched to your brief" now — the same length, since
the page sits exactly on its 250-word budget and the test that holds it counts
every double-quoted string in the `COPY` block, comments included.

## Work notes

`collaboration_notes`, reached at `POST`/`GET /collaborations/{id}/notes`.
Offline negotiation is the model, so this is where the paper trail lives: who
said what, when, against the application it was about, with the agreed amount
returned alongside the thread.

Visible to the brand manager on their own campaigns, to admins, and to the
assigned campaign manager (`_note_readable_collab_or_404` — three doors, a 404
behind all of them, so whether a thread exists on somebody else's collaboration
is itself not answered). **Creators never see them**, and the route doesn't
accept the role at all. Append-only: no edit, no delete — a record that can be
quietly rewritten is not a record. Every note is audited.

## Creator questions on a campaign

`campaign_questions`: one thread per (campaign, creator), asked from the
campaign page, answered by whoever runs the campaign. **It is not the work
notes** — those stay the internal paper trail creators never see; this thread
has the creator as a party, and both are append-only for the same reason.

- **One creator's thread is invisible to every other creator.** The creator
  routes (`GET`/`POST /questions/campaign/{id}`) take no creator id at all:
  the thread is the session's. Asking respects campaign visibility (the same
  404 as the page), and a creator already on a campaign can keep asking after
  it leaves the live statuses — mid-shoot is when the questions come — while
  bystanders get a 409.
- **Who answers follows `execution_owner`** (`_question_staff_may_see`):
  admins always, the assigned WeAre manager on their campaigns, the owning
  brand **only when the campaign is brand-run**. On a weare-run campaign the
  brand does not see the thread at all — a creator asking "our team" a
  question has not agreed to the brand reading it — and the application
  page's `questions_enabled` flag says so, decided server-side like every
  other action there. The staff thread payloads run the creator through
  `_brand_visible_creator`; a leak test plants contact values and searches
  the output.
- Notifications route exactly like a new application: weare-run →
  `notify_weare_team` (assigned manager, or every admin when unstaffed),
  brand-run → the brand's manager. Answers notify the creator with a link
  back to the campaign. Events `campaign_question` / `question_answered`.
- Replying where nobody asked is refused — that would start a thread the
  creator never opened, which is outreach, and outreach is the invite flow.
- "Unanswered" = the thread's last word is the creator's, computed with
  **`_id` as the timestamp tiebreak** — a question and its answer can land in
  the same clock tick, and the flake that taught this is why every thread
  read sorts on `(created_at, _id)`. `GET /questions/unanswered` feeds the
  admin action queue, whose question rows link to the campaign page's
  threads panel rather than growing their own reply box.
- Surfaces: `CampaignQuestions` (the creator's ask box on CampaignDetail,
  mounted by the page for creators only — the component itself never asks the
  role), `QuestionThread` (one thread, on the application page),
  `QuestionThreadsPanel` (all threads, admin campaign page and the brand
  applicant board; hides itself on the staff routes' 404 and renders nothing
  until somebody has asked).

## Being asked

An invitation used to exist only as a WhatsApp message and a row in
`campaign_invitations`. **Every "who is on this campaign" view read
`collaborations`**, and an invitation is not one until the creator pitches — so
somebody who missed the message had no way to find out they had been asked, and
a campaign we had invited six people to looked empty on both applicant boards.

- `INVITATION_OPEN_STATES = ("sent", "send_failed")`; `_invitation_state` and
  `_serialize_invitation` are the readers. **`open` is decided server-side** —
  open state *and* a live campaign — so an invitation to a brief that has since
  closed reads as history rather than offering an Accept that would 404.
- `GET /creator/invitations` and the dashboard both call `_creator_invitations`;
  the dashboard's `totals.invitations` counts only the open ones.
- **Accepting goes through `apply_to_campaign`** — same verification gate, same
  re-check gate, same capacity check, same duplicate refusal, same routing of
  the notification. A second implementation would be a second definition of
  what an application is. Declining writes no collaboration and is **not** a bar
  on applying later. Either way it can only be answered once (409), and
  somebody else's invitation is a 404, never a 403.
- `_pending_invitations_for(campaign_oid, applied_creator_ids)` feeds both
  boards — `groups["invited"]` on the admin's, `invited` + `totals.invited` on
  the brand's — and excludes anyone who has since applied, who is on the board
  under their own application. One of those boards is brand-facing, so the
  creator half comes through `_brand_visible_creator` like every other brand
  surface and the flat keys are read back off it.
- The rows are **not applicants and are not counted as such**: `invited` is not
  a collaboration state, is in no `_APPLICANT_BUCKETS` entry, and the admin
  page's "Applicants" count skips it. `collaboration_id` is `None` — a made-up
  id is an id somebody tries to act on.
- Surfaces: `components/creator/Invitations.jsx` (above the pitches in the
  applications view, carrying both answers on the row — Accept opens the same
  short rate-and-pitch form the campaign page does, because an application with
  no rate is one the brand cannot act on), the admin campaign page's "Invited,
  not answered" group, and `InvitedStrip` on the brand's applicant board. Open
  invitations count toward the dashboard's Applications tab badge.

## Suggesting creators

`GET /brand/campaigns/{id}/suggested-creators` ranks verified creators against a
brief. The whole score is `score_creator_for_campaign` — one pure function, no
database, no hidden term; `CREATOR_MATCH_WEIGHTS` sums to 100 and is the only
tuning knob. The components ship with every result, so a brand can see why
somebody was suggested.

- Signals: niche and genre overlap with the brief, whether the creator can post
  the formats the brand asked for, city match, follower count against the wanted
  tier, engagement rate, past on-time delivery here. `CAMPAIGN_CATEGORY_SYNONYMS`
  bridges the category enum to the words creators actually use — nobody writes
  "fnb" about themselves.
- **An unmeasured signal scores at the midpoint, never zero.** A creator with no
  connected Instagram has an unknown engagement rate, not a bad one, and scoring
  unknowns at zero would bury everyone who has never worked here — which is
  everyone, at the start. `unknown_signals` names them so the UI can say so. The
  same applies to a *brand* that skipped a question: an unstated content
  preference is an unknown, not a zero for everybody.
- Anyone who already applied or was invited is excluded. Filters for niche, city
  and follower range; paginated. Admins can call it on any campaign.

### Audience size, in one vocabulary

There used to be two. The scorer had four bands named nano / micro / mid /
macro with its own boundaries, while every screen a person reads described
followers in raw numbers and the directory filter offered "10k+ / 50k+ / 100k+
/ 500k+". A brand seeing "micro" in one place and picking "10k+" in another
were talking about different people.

**`FOLLOWER_TIERS` is the only vocabulary** — micro 1K–10K, mid 10K–100K, macro
100K+ — and `CREATOR_REACH_TIERS` (budget → expected audience) returns one of
its keys rather than a fourth name. `lib/followerTiers.js` mirrors it and a
test fails if they drift. **The budget boundaries moved when the vocabulary
did**, picked so the same fee buys roughly the same audience it did before:
keeping the old numbers against the new bands would have made ₹8,000 buy a
1k–10k creator where it used to buy 10k–50k, which is a re-tuning smuggled in
under a renaming.

### What a brand is looking for

`content_types`, `preferred_follower_tier` and `typical_budget_band` on the
brand profile, captured in onboarding and editable after. Standing preferences,
not lines on one brief: a café that works with micro food creators wants that
on every campaign it posts, and re-deriving it from each fee was a guess where
an answer was available. None of them are in `_BRAND_REQUIRED_FIELDS` — this is
what we rank on, not evidence of anything.

- **A stated preference beats an inferred one.** `_wanted_reach_tier` takes the
  brand's tier when it set one and falls back to the budget map otherwise; the
  typical band stands in when a brief has no fee of its own (barter, or a
  draft). `budget_tier.stated` travels with the response so the panel can say
  "you're looking for" rather than "this budget suits" — one of those is worth
  arguing with and the other is worth correcting on the profile.
- `"any"` is a real answer, stored as one, and does **not** steer the ranking.
  It means "we don't mind", which is different from never reaching the question.
- `content_fit` is a new weight worth 10, and it came out of `niche` (30→25) and
  `genre` (15→10) rather than out of city or reliability: it measures the same
  thing they do at a finer, factual grain — which formats somebody actually
  posts is a fact, a niche is a description. Read off `platforms`, so an empty
  profile is an unknown rather than a zero. The reason line names **only the
  gap** ("no YouTube"), because a match is not something to act on.
- The brand's own half of its identity: a `tagline` (90 characters, on every
  campaign card it posts and first in the share preview — it was written to be
  one line) beside `about` (a paragraph, on the public page). And
  `CONTACT_ROLE_SUGGESTIONS` at signup, which is **a suggestion list, not an
  enum** — the designation stays free text so every value typed before it still
  reads as a sentence, and "Other" opens a box rather than storing the word.

## Creator onboarding

Signup takes a **name and a WhatsApp number**, nothing else. Everything a brand
shortlists on is built afterwards in the profile builder, over as many sittings as
it takes:

- `PUT /creator/profile` writes **only the keys present in the body**
  (`payload.model_fields_set`) — every field is optional, an omitted key means
  "leave it alone", an explicit `null` means "clear it". Saving never puts anyone
  in a queue.
- `POST /creator/profile/submit-for-review` is the only thing that does, and it
  409s below 100%, naming the missing fields. It stamps `submitted_for_review_at`,
  which is what `/admin/creators/pending` filters on (`_AWAITING_REVIEW_QUERY`) —
  not a stray Instagram handle, which is what it used to guess with.
- `_profile_completeness` is the single definition of "done" and rides along on
  `GET /creator/profile` and the dashboard. It asks for a channel **per platform
  the creator picked** (`_PLATFORM_COMPLETENESS_FIELDS`): an Instagram-only creator
  is never asked for a YouTube link, because otherwise they could never reach 100%
  and so could never submit at all. Payout details are deliberately not counted —
  a PAN must not be the price of being looked at — and **neither is the full
  address**, for the same reason read a second way: see "Why we are asking"
  below.
- Browsing campaigns is open to everyone; `POST /campaigns/{id}/apply` 403s anyone
  not `verified` and says which of the three states they're in
  (`_why_you_cannot_apply`).
- `nudge_stale_creator_profiles` WhatsApps creators who stalled, once each ever —
  the `onboarding_nudge_sent_at` stamp is claimed under a filter that only matches
  while it's absent, before the send. Driven by a startup asyncio loop
  (`PROFILE_NUDGE_INTERVAL_SECONDS`, `0` disables) and by
  `POST /admin/jobs/creator-nudges`.

### Pitching while we are still checking you

Verification used to gate pitching outright, so a creator browsed, found a
brief they were right for, and hit a wall. They came back two days later to a
campaign that had filled. The wait was ours and the cost was theirs.

The pitch is now **taken and held**. `_may_hold_application` decides who
qualifies — `submitted_for_review_at` set *and* `verification_status ==
"pending"`, nothing looser: a half-finished profile means a brand finds
somebody on its shortlist who never filled one in, and a rejected creator
already has their answer.

- **Its own collection (`held_applications`), not a new collaboration state.**
  A twelfth state would have to be excluded from forty-five existing reads —
  boards, fill counts, exports, the reliability aggregation, the health checks
  — and the one that got missed would be an unchecked creator sitting on a
  brand's shortlist. `campaign_invitations` is the same shape for the same
  reason: not a collaboration until we have checked them.
- **Releasing goes through `_create_application`**, extracted out of
  `apply_to_campaign` so a released pitch is an ordinary application in every
  respect — same capacity check, same duplicate refusal, same `execution_owner`
  routing. A second implementation would be a second definition of what an
  application is, and the source-reading tests that used to look inside
  `apply_to_campaign` now point here.
- **A held pitch takes no seat**, so `_hold_application` deliberately does not
  check capacity: refusing one because the brief is full today closes a door
  twice on a campaign that might yet open up. The check happens at release,
  which is the moment it would actually take a place.
- `_release_held_applications` runs on the verification decision, so somebody
  who pitched for four briefs while waiting is on all four the moment they are
  approved — the entire point of taking the pitch early. **A campaign that has
  since filled or closed is not an error**: it is the ordinary outcome of
  having waited, and the row is resolved with the reason on it and the creator
  told, rather than failing the verification over it.
- Rejection runs `_withdraw_held_applications` — the pitches come off the table
  and the creator is told once, plainly. Leaving them would mean a stale row
  going in months after the brief closed.
- `_verification_outstanding` is the one reader for what is still in the way,
  so the campaign page's refusal, the dashboard banner and the held row all say
  the same thing. It distinguishes `waiting_on: "you"` from `"weare"`, which is
  the difference between a job and a wait.
- `components/creator/HeldApplications.jsx` leads with the reassurance rather
  than the rows: the question somebody has is "do I need to do this again", and
  the answer is at the top. Each row is theirs to take back, for the same
  reason an application is withdrawable up to acceptance — nobody has committed
  to them.
- **The campaign page has to say it twice, and both are load-bearing.**
  `apply_holds` renders above the button — being told afterwards that a pitch
  is held is being told the one useful thing at the one moment it is no use —
  and `AppliedCard` branches on `held` rather than printing "your pitch is with
  the brand", which on a held row is simply false. Both flags are decided
  server-side and shipped with no caller at first; a test now names them, the
  same rule the manager's screens are held to.

## The creator's home

`pages/Dashboard.jsx` + `components/creator/`. The rule the layout answers to:
**status, active work and the next action are visible without scrolling.**

- The header opens with the photo at portrait size (`h-28` → `md:h-40`, the
  monogram holding the same box), the verification badge, the handle, and the
  three headline stats — lifetime earned (a one-shot `CountUp`), campaigns
  completed, pending. Status banners and the completeness nudge sit directly
  under it, outside any tab: a blocked account is not a section, it is the
  situation.
- **The live work never goes behind a tab.** Each active card leads with a
  16:5 slice of the campaign's cover (`md:max-h-44` — aspect-ratio yields to
  max-height, which is what stops a full-width card growing a 350px wall of
  tint), the animated lifecycle tracker, the next action in plain words with
  whose move it is, and **one** primary button — every action variant fills
  the same `IDS.primary` slot.
- Everything a creator consults rather than acts on — suggestions, past
  pitches, the ledger — lives in Radix tabs below, each drawer keeping its own
  `SafeSection`, the strip `overflow-x-auto` so three labels don't wrap and
  eat the fold at 390px.
- Motion is entrance-only (`Reveal` staggers by index, the tracker fills as
  one stroke, nothing loops) and everything checks `prefers-reduced-motion` —
  verified by emulation: under `reduce` the money's first paint is its final
  value. `HomeSkeleton` mirrors the new arrangement (photo box, cover strip,
  tab strip); CLS measured 0.0000 at 390 and 1280 with the payload delayed.

### An undefined name was not a lint error, and this page is where it bit

`pages/CreatorHome.jsx` rendered `<Navigate to="/onboarding/creator" replace />`
while importing only `{ Link }` from `react-router-dom`, so the first dashboard
load of **every creator who had just signed up** threw a `ReferenceError` and
fell through to the route boundary. That branch is the one that steers somebody
with an empty profile into the builder — `percent === 0` and no
`submitted_for_review_at` — which is precisely the state a new account is in, so
the crash was on the most-travelled path onto this page rather than an edge of
it.

**The reason it was never caught is `craco.config.js`.** `eslint.configure`
**replaces** create-react-app's own `baseConfig` rather than extending it, and
the extends array named only `plugin:react-hooks/recommended` — so
`eslint-config-react-app` was out of the build entirely and `no-undef` never
ran. An undefined identifier was not a lint error anywhere in this frontend.
**This is the second crash that cost**: the other is `istStartOfDay` in the
manager's `shared.jsx`, recorded under "The campaign manager", which took the
whole of `ManagerHome` down on every render and shipped that way. Both are the
same defect wearing two names, and neither is the kind a reviewer catches by
eye — which is the entire argument for the rule rather than for more care.

- `extends` now leads with `eslint-config-react-app`, which carries `no-undef`
  (and `react/jsx-no-undef`, the JSX-element half that catches the `Navigate`
  shape). It is spelled as a **resolved absolute path**, not the bare name
  `"react-app"`: this install nests the package inside
  `react-scripts/node_modules`, ESLint resolves a `baseConfig` extends entry
  against the project root, and the bare name fails the build outright. CRA's
  own config has the same problem and solves it the same way.
- It is resolved **from react-scripts' directory** rather than by naming the
  nested path, so a future install that hoists the package keeps working.
- The config also pulls back the parser, the browser/node/jest globals and
  `settings.react.version` through its own `./base` — which is what CRA's
  `baseConfig` had pointed at and what the override had also been dropping.
  That half matters: with `no-undef` on and no `env.browser`, every `window`
  and `sessionStorage` in the app would itself be an undefined name.
- **`CI: "false"` in `.github/workflows/ci.yml` does not weaken this.** It
  stops *warnings* failing the build; `no-undef` is an error. Verified by
  removing the import again and building with `CI=false`: "Failed to compile …
  'Navigate' is not defined".
- Turning the rule on surfaced exactly one other error-level problem in 299
  files — five `import/first` in `BrandOnboarding.jsx`, from a `const` sitting
  between two imports. Fixed by moving the `const` below them.

**The steer flag is claimed after the redirect is built, and the ordering is
measured rather than assumed.** `sessionStorage.setItem("weare.builder-steered")`
ran *before* the return, so the crash spent the one-shot steer without steering
anybody: measured on the original code, the flag was written, the page threw,
and the reload then read `alreadySteered` and dropped the creator on an ordinary
empty dashboard — having never once seen the builder. With the element built
first, the throw happens before the write, the flag stays unset and the reload
retries; measured on exactly that build, `sessionStorage` is empty afterwards.
The import fix makes the throw impossible, so this is no longer load-bearing —
it stays because "steered" recording a steer that did not happen is the one
state the flag must never reach.

## What a creator says about themselves

The suggestion lists were food and nothing but food — cafe, brunch, bakery,
brewery, home chef — on a platform that accepts every category. That list told
a fashion or gaming creator they were in the wrong place before they had typed
anything. `CREATOR_TAXONOMY` is fifteen groups spanning every category, with
the food terms kept *inside* the food group; `lib/taxonomy.js` mirrors it and a
unit test fails if the two drift. `niches` and `genres` are still free text —
this is a starting point, not an enum.

**City is a closed list** (`INDIAN_CITIES`), because free text cannot be
reconciled: "Bangalore", "bangalore", "Bengaluru " and "BLR" are four rows in a
filter and one city in reality, so a brand filtering the directory found a
fraction of the people in it. `_canonical_city` folds the aliases and 422s on
anything else, naming what is allowed; an empty city is still allowed, because
the profile is built over sittings and refusing it would block partial saves.
The **neighbourhood stays free text and stays optional** — it is not in
`_PROFILE_COMPLETENESS_FIELDS`, and neither is YouTube unless the creator says
they post there, nor the full address.

`about` is the one field on the form whose shape the creator chose. It is
optional on purpose: putting it in completeness would drop every existing
creator below 100% and silently un-submit them. `facebook_url` is optional for
the same reason and is deliberately **not** in `CREATOR_PLATFORMS`, which would
make it a completeness question for anyone who ticked it.

### Seeing your own profile, and re-approval

`/profile` is the creator's own profile, read-only, reached from an avatar menu
in the navbar (`CreatorAvatarMenu`, creator-only — an admin's navigation is the
console and a brand's is its dashboard, neither of which this would open onto).
Editing is a separate state at `/onboarding/creator`, reached from there. It
used to be the only way to see your own details at all, so checking what a
brand sees meant opening a builder and reading it out of input boxes.

**`MATERIAL_PROFILE_FIELDS` is the one definition of a change worth re-checking**
— name, both Instagram fields, YouTube, Facebook, city, and every payout detail.
It was three fields inline in the update handler, which missed YouTube, Facebook
and all of the payout ones. Everything else is theirs to change freely: putting
a creator back in a queue for fixing their bio is how a profile stops being kept
up to date.

- **A re-check is not a downgrade.** `verification_status` stays `verified` and
  `pending_review` goes true. Sending them back to `pending` would erase the
  record that they were ever approved — the same reason suspension is separate
  from rejection — and would empty the admin's "edited since approval" queue,
  which keys on exactly that pair. A unit test pins that the handler never
  writes `verification_status`.
- `_awaiting_recheck` is the reader, and it gates **new applications only** —
  the apply route, the `can_apply` flag so the button agrees with the API, and
  the invite path, where an invite they could not accept goes nowhere. Work
  already accepted is untouched, which is a matter of where the check is *not*:
  a profile edit never reaches into `collaborations`.
- `pending_review_fields` records what triggered it, so the notice names the
  change rather than saying "something". The creator is told **once**, on the
  way in — saving again while already pending must not send it again. An admin
  decision clears both the flag and the labels.

### The address, and the pin

Two things that look like one. `full_address` is what gets printed on a
delivery label; `location_lat`/`location_lng`/`location_place_id` are what
somebody navigates to. Places autocomplete lands on the street about as often
as the building, so the pin is **draggable** — a precise-looking coordinate
that is precisely wrong is worse than none.

- Dragging moves **only the coordinates**. Reverse-geocoding the drag would
  replace "2nd floor, above the pharmacy" with a street name, which is exactly
  what a courier needed.
- `REACT_APP_GOOGLE_MAPS_API_KEY` is read from the environment and never
  hardcoded; a test greps the whole frontend for an `AIza…` literal. It is a
  browser key, so referrer restrictions in the Google console are the actual
  protection.
- **Absent is a supported state**, the same shape as Instagram: `mapsConfigured()`
  is false, no script is injected, the field is a plain textarea, and a saved
  pin still shows as a static image and a Maps link. Verified by rendering with
  no key — every field present, zero requests to Google.
- **The pin is never brand-visible.** A coordinate on somebody's front door is
  their home address to five decimal places. It is off the allow-list and named
  in `BRAND_FORBIDDEN_CREATOR_FIELDS` so the leak test looks for it. `about` and
  `facebook_url` *are* brand-visible — they were written to be read.

#### Why we are asking, and what it costs not to answer

The field was always there. What was missing was the reason: the most
invasive question on the form was asked with a generic privacy note, which
reads as a form collecting what it can. And it was in
`_PROFILE_COMPLETENESS_FIELDS`, so a creator who shoots nothing but venue
work and will never be sent anything could not reach 100% without it — and
therefore could not submit for review at all.

- **The purpose line is the fix, not a new field.** `PRIVATE_ADDRESS_NOTE`
  is the `AddressPicker` default and says three things: we need it to send
  hampers, product and invites on delivery campaigns; only the WeAre team
  sees it; **a brand never does, at any stage, including after you are
  booked.** The brand's outlet form overrides it, because an outlet is
  public and the default would be a lie there.
- **That last clause is checkable, and a test checks it** rather than taking
  it on trust. `full_address`, `location_lat`, `location_lng` and
  `location_place_id` are all in `BRAND_FORBIDDEN_CREATOR_FIELDS` and off
  `_BRAND_VISIBLE_CREATOR_FIELDS`. A privacy claim nothing enforces is the
  one kind of copy worse than silence.
- **Out of completeness, and the removal is the safe direction.** Taking a
  field out can only raise somebody's percentage — nobody drops below 100%
  and gets silently un-submitted, which is the trap that keeps `about` out.
  It is the same reasoning that keeps PAN out, applied to a field that was
  already in.
- **Consequential rather than nagging.** `needs_delivery_address` rides on
  the creator's campaign payload: true only where the brief is a delivery
  *and* the creator has no address saved. The brief then says a delivery
  address is needed to be shortlisted, with a link to the profile. A creator
  who will never do a delivery campaign is never chased for it, and a
  creator on one finds out while they can still act on it rather than after
  being passed over.

## Instagram stats

Official numbers come from **"Instagram API with Instagram Login"**, never the
Facebook-Login flow — that one requires every creator to link a Facebook Page.
`graph.facebook.com` must not appear in this codebase; a unit test enforces it.
The Apify scraper this replaces breached Instagram's terms; **don't bring back
any scraped source.**

- Two read scopes only (`INSTAGRAM_SCOPES`): `instagram_business_basic` and
  `instagram_business_manage_insights`. Nothing here can post or change anything.
- Tokens live in their own collection, `instagram_connections`, encrypted with
  Fernet over `INSTAGRAM_TOKEN_KEY`. A separate collection means no creator-profile
  serializer can leak one by accident. **No route may return a decrypted token.**
- Absent credentials is a supported state (the app is in review): `instagram_configured()`
  is false, the connect routes 503 with an explanation, the jobs no-op, and follower
  counts stay self-reported. Never make anything else depend on it being on.
- Stats are cached for `INSTAGRAM_STATS_TTL_HOURS` (12) and refreshed by
  `refresh_instagram_stats`. **Never fetch on a dashboard load** — the ceiling is
  200 calls per user per hour and a reading costs three.
- `refresh_instagram_tokens` renews the 60-day token a week before expiry. A
  revoked or expired token (`_is_revoked`) sets the connection `stale`, drops the
  token and asks the creator to reconnect; a transient Graph error is deferred, not
  treated as revocation.
- `_follower_provenance` travels with every follower count on every surface.
  `follower_count_self_reported` is kept so disconnecting falls back to it, and a
  typed number can't overwrite a verified one.
- Only a Professional (Business/Creator) account can authorise. A personal one gets
  a 409 whose detail is `{"code": "not_professional", ...}` so the UI can show the
  switching steps and a retry.

## The work we have already done

`case_studies` — a finished campaign, written up. We run campaigns end to end,
which is the thing neither competitor does, and the only evidence of it
anywhere was a counted figure in the proof strip. A closed campaign already
holds nine tenths of a case study — the brand, who shot it, what they made,
what it reached — and all of it was being thrown away at the moment it became
most useful.

**The privacy rules are the design, so they come first.** This is the only
public page in the product that names a *person*.

- **A creator appears only if they opted into public featuring, and that is
  re-read on every request.** The roster stores **ids**; `_case_study_creator`
  resolves them at read time and drops anybody who has since said no. A stored
  snapshot would keep somebody on a public page until an admin remembered to
  edit it, which is the difference between "removed immediately" and "removed
  eventually" — the rule `_public_leaderboard` already settled.
  `_case_study_featurable` is the reader: consent, plus the permanent
  circumvention bar. The leaderboard's other two conditions are deliberately
  **not** carried, for different reasons — recency would empty every
  historical case study as it aged, which is backwards (the work happened, and
  that it happened a year ago is the point), and a lapsed verification gates
  *new* work, so reaching back to delete somebody from a campaign they
  actually shot is the one thing `_creator_block` is documented never to do.
- **`_public_case_study` is an allow-list built by naming every key**, never a
  document with fields deleted from it — so a column added to `case_studies`
  next month cannot reach a public page because nobody excluded it. A test
  plants a field on the stored row and asks the projection for it.
- **Money is absent in both directions.** A creator's fee, payout details and
  earnings are theirs; the brand's campaign fee, commission and budget are the
  brand's. `CASE_STUDY_FORBIDDEN_FIELDS` names all of it, and the leak test
  plants recognisable values on the creator profile, the collaboration, the
  campaign *and* the brand, then searches the JSON, the rendered detail page,
  the shelf and the list endpoint — the arrangement `test_exports.py` uses.
- **A follower count *is* here, where `_public_creator_card` omits one.** That
  difference is real: the leaderboard is an ordering, so publishing counts
  beside it would make it a follower-count leaderboard wearing another name. A
  case study is a record of one campaign and the audience it reached is the
  evidence. The provenance travels with it, as everywhere.

**The vocabulary is the product's own.** The brief asked for categories
including beauty, tech and fitness and a campaign type called delivery. A case
study is *about a campaign*, so a filter offering one of those can never match
anything real — and a second category list is the drift `lib/categories.js`
exists to prevent. `CATEGORY_LITERAL` and `CampaignType` are shared, and if the
operation starts running beauty campaigns the enum moves and this moves with it.

- **`_prefill_from_campaign` is the whole feature.** A case study written from
  scratch competes with running the next campaign, so it does not get written.
  From a closed campaign, the mechanical nine tenths is already there and what
  is left is what only a person can do. **The narrative fields are left empty
  on purpose** — pre-filling the challenge from the brief would publish the
  brand's own words back at them as our analysis. The engagement rate is the
  aggregate (engagements over reach) rather than the mean of the per-post
  rates, the same arithmetic and the same reason as `_rollup_performance`.
  Only creators who already consented are carried across: an admin ticking
  names off a list they were never allowed to use is a consent check arriving
  too late to be one.
- **The campaign has to be closed** (409 `campaign_not_closed`). A write-up
  started now would quote numbers that are still moving.
- **Images are paths we issued.** `_our_image_path` accepts only
  `/uploads/…` with no traversal and no query string, and
  `POST /admin/case-studies/images` is the only way to get one — the rule
  `cover_image_url` already holds. Content links are `http(s)` only, like
  `brand_assets`, because they render as anchors a stranger clicks.
- **An unmeasured result is `None`, never `0`**, and a custom metric's value
  is **text**: "340 covers", "+18% on the week", "sold out in 4 days" are what
  a brand wants on the page, and a float loses the half that means something.
- A pull quote with no attribution is dropped whole — an unattributed quote on
  a marketing page is a sentence we wrote about ourselves.
- **Publishing 409s naming what is absent**, the brand-verification shape, and
  the button is disabled with the list on screen. Unpublishing returns it to
  `draft` and **keeps `published_at`**; re-publishing does not move it, because
  a correction is not a new piece of work. A published case study cannot be
  deleted outright — the link may already be out there.
- **Admin-only, not `CONSOLE_ROLES`** — the split `POST /admin/brands` makes. A
  case study is a claim this operation puts on the open internet under its own
  name, with a brand and named people on it; `weare_team` is scoped to brands,
  and a scoped role that could publish a page naming creators outside its scope
  is not a scope.

### Where it is read

**`/work` and `/work/{slug}` are server-rendered by the backend**, like
`/c/{id}` and `/brands/{id}`, and for both of their reasons at once: these are
links we send a brand directly on WhatsApp, so the preview *is* the pitch, and
they are the only pages on this site written to be **found** by search rather
than sent. The marketing pages made the opposite trade because they needed
`<Link>` between them and their copy needed reusing in the app; neither is true
here, because a case study links outward rather than sideways.

- Everything typed is `html_escape`d, every image sits in an `aspect-ratio`
  container, and everything below the hero is `loading="lazy"`.
  `og:image` is the hero, absolute, and the declared `og:image:width/height`
  are emitted **only** for the site-card fallback — a wrong one is worse than
  none, the rule `/c/{id}` already holds.
- **Vercel must proxy `/work` and `/work/:slug`**, and `setupProxy.js` is the
  dev half. Five paths now; a rewrite that never reaches the backend is the
  silent failure `/for-brands` had for months. `PREVIEW.md` is the record and
  a test fails if the two lists drift.
- The sitemap lists the shelf and every published case study; `robots.txt`
  names all three kinds of public page.
- `components/marketing/CaseStudyStrip.jsx` puts three on home and
  `/for-brands`. Plain `<a>`, never `<Link>` — a router link to a
  server-rendered page is swallowed by the SPA's catch-all. `WORK_PATH` in
  `lib/siteNav.js` is the one spelling, because three things point at it.
  Fetched only when it is nearly on screen, and **absent below three rather
  than short**: a shelf of one advertises an operation that has run one
  campaign. The floor lives in the component because it is a presentation
  rule — the endpoint's job is to answer what is published.
- `components/admin/CaseStudies.jsx` is the console. "From a campaign" is the
  primary action and a blank draft the secondary. Preview goes through
  `_public_case_study`, not a second rendering, or the preview can disagree
  with the page. The roster is **read-only** on the form: a box an admin can
  type a name into is a box that gets a name typed into it.

#### The hero, without which none of this could ever be published

`hero_image_url` is in `_CASE_STUDY_REQUIRED` and publish 409s without one.
`_our_image_path` takes only a path this server issued, and
`POST /admin/case-studies/images` is the only way to get one — and **the
editor had no image control and never sent the key.** So "Blank draft
created." was permanently unpublishable, and so was a draft prefilled from a
closed campaign that happened to have no cover. The publish button correctly
disabled itself and listed "a hero image" under "Before this can go live",
with nothing anywhere able to supply one. This is the only public evidence
that this operation runs campaigns end to end.

- **Two halves were missing and both are needed.** A control that uploads to
  that route, and the key in the `PUT` body: `PUT` writes only the keys it is
  sent, so a field the form never sends is a field the form cannot change.
- **`ImageUploadField` is reused, extended by one prop.** It already had
  `responseKey`, which is exactly this endpoint's shape — it answers `{ url }`
  and the caller stores the url. What did not fit is removal: the cover and
  logo routes own a record, so `remove` DELETEs the same path, and this route
  **owns no record and has no DELETE**. `uploadOnly` makes removal
  `onChange(null)` and no request. The uploaded file stays on disk, which is
  the same trade `_replace_image` makes in the other direction: an orphan byte
  is cheaper than a record pointing at nothing.
- **The gallery is wired too, off the same endpoint, and it had no field at
  all** — while `_clean_case_study_gallery`, `MAX_CASE_STUDY_GALLERY` and the
  public page's "The content" section all existed. A caption is optional per
  image; the picker is keyed on the row count so it resets after each add,
  which is what stops the next pick reading as a replace of the row just
  added.
- **The screen it all sits on had never rendered.** Three of the list's
  columns carried a `value` and no `cell`, and `DataTable` calls
  `col.cell(row, index)` on every render path — so Case studies threw
  `col.cell is not a function` on first paint and the section had only ever
  shown "Case studies couldn't load". `value` is what sorts and `cell` is what
  draws; **a column needs both**, and a test now walks this file's columns for
  it. A swept check found no other table with the same shape.

## The brand behind the brief

A creator could see a campaign and learn nothing about who was posting it.
`GET /brands/{id}` is the public brand page — server-rendered by the backend
like `/c/{id}`, for the same reason, and only for **verified** brands. Vercel
proxies `/brands/:id` and `/sitemap.xml` alongside `/c/:id`; they are one
feature, and shipping one without the others is a link into a page that does
not exist.

- **`_public_brand` is the only projection of a brand on any unauthenticated
  surface**, an allow-list like `_brand_visible_creator`. The manager's phone,
  email and name, the `registered_address` (frequently a director's home), the
  GST number and the rejection reason are all named in
  `PUBLIC_BRAND_FORBIDDEN_FIELDS`; a unit test renders the page with those
  values planted and searches the output.
- **An outlet is not a registered address.** `outlets` on the profile are
  shopfronts a creator turns up to — name, address, area, canonical city, and
  an optional pin (both coordinates or neither, `_clean_outlets`). The pin
  links out as a plain Google Maps URL built from the coordinate, never the
  text, and the page embeds **no API key** — it is unauthenticated, so a
  static map would publish one for decoration. `about` and `city` round out
  the creator-facing half; none of it is in `_BRAND_REQUIRED_FIELDS`, because
  it is what a creator reads, not evidence of anything.
- The page lists the brand's **live** briefs, each linking to its `/c/{id}`
  page, and the brief page links back — the only edges between public pages,
  which with `/sitemap.xml` (verified brands + their live briefs) is what
  makes "indexable" true rather than aspirational. `robots.txt` disallows
  `/brand/` (the console — trailing slash, so `/brands/{id}` stays allowed).
- `BrandName` is the one component naming a brand in the app — avatar, name,
  and a real `<a>` to the public page, plain text when there is no id. The
  campaign card became an `<article>` with a stretched link on the title,
  because an anchor inside an anchor is invalid markup; anything interactive
  above the overlay carries `relative z-10`. On the application page both
  links ride `APPLICATION.campaignLink` / `APPLICATION.brandLink`, and the
  admin route swaps in console links via `entityLinks` — the component still
  never asks what role is looking.
- The brand edits its own half in onboarding: `about`, a canonical-city
  dropdown, and an outlet repeater that reuses `AddressPicker` (now in
  `components/`, not `components/creator/`). The picker's privacy note is a
  prop — the creator's address is team-only, an outlet is public, and the
  default text saying "only the WeAre team sees it" would have been a lie on
  this form. A verified brand gets a "View your public page" link.

## Brand verification

Anyone can sign up and claim to be any business, so a brand is a claim until we
have checked it. `verification_state` says where it stands —
`unsubmitted | pending_verification | verified | rejected` — alongside the older
`verified` boolean, which a great deal of code still gates on and which stays
authoritative. `_brand_verification_state` derives the state for rows written
before the field existed, and startup backfills it.

- Required before we'll look (`_BRAND_REQUIRED_FIELDS`): business name, legal
  entity name, business type, category, registered address, contact person,
  their designation, a work email. GST number, website and the official social
  handles are optional — plenty of real small businesses have none of them.
  `PUT /brand/profile` is a partial save like the creator's, and stays open to a
  rejected brand so it can fix itself.
- Documents (`brand_documents`) prove the business exists; the fields say which
  business and who is asking on its behalf. Any one of GST certificate, business
  registration, FSSAI licence or shop & establishment licence is enough. Several
  are allowed and nothing is deleted on upload, so a clearer scan after a
  rejection doesn't cost the rest.
- **They are never publicly served.** Files land in `PRIVATE_UPLOAD_DIR`,
  deliberately *not* `UPLOAD_DIR` — that one is `app.mount`ed as `StaticFiles`,
  so anything in it is fetchable by anyone who guesses the name, and these carry
  registered addresses and directors' names. The only way out is
  `GET /admin/brands/{user_id}/documents/{id}`, admin-only, audited,
  `Cache-Control: no-store`, filtered on both ids. `_serialize_brand_document`
  returns no path and no URL. Don't add one.
- `_store_private_upload` sniffs magic bytes exactly like the creator profile
  image (`sniff_document_type` = the image signatures plus `%PDF-`); the stored
  name is ours and random, the uploader's filename is kept only as a label.
- `POST /brand/verification/submit` needs every required field and at least one
  document, and 409s naming what's absent. `POST /admin/brands/{id}/verify` and
  `/reject` (reason required) decide, notify on WhatsApp either way, and the
  rejection quotes the reason so the brand knows what to fix.
- The queue is `verified: false` **and** `verification_state` in
  `pending_verification | rejected` — a bare signup is not a queue item.

The brand's half of this is `pages/BrandOnboarding.jsx` plus
`components/brand/VerificationDocuments.jsx`. For a long time it did not exist:
the four endpoints above shipped with no caller anywhere in the frontend, so a
brand could sign up, draft, and then hit `_verified_brand_or_403` forever with
no route to the thing that would clear it. If a backend flow has no UI it is not
shipped, whatever the tests say.

- Onboarding and verification are **one page in two halves**, because the second
  is invisible otherwise — an unverified brand drafts happily and only meets the
  wall at publish. The top is the thirty-second setup; below it are the fields a
  reviewer needs, the documents, and the submit.
- Saving is partial and submitting is not, mirroring the server exactly: `Save`
  writes whatever is filled in, `Send for verification` demands the set. The
  button is disabled when it would 409, and **`missing_fields` is rendered as a
  list** — a grey button with no explanation is how a form becomes a support
  ticket.
- The upload's limits come from the server (`max_document_bytes`,
  `accepted_mime_types`, `max_documents` on the verification block) and are
  checked in the browser before a byte moves, so a 6MB scan fails instantly
  instead of after a minute on mobile data. `ACCEPTED_DOCUMENT_MIMES` is derived
  from the signature tables `sniff_document_type` actually uses, so the `accept=`
  attribute cannot offer a format the sniffer will reject.
- **Uploads are sequential, one progress bar each, and the picker is closed
  while any is in flight.** Parallel uploads on a phone make every bar crawl and
  none finish; a silent disabled button gets pressed again, and the second press
  is a second document in the reviewer's queue.
- A file that fails the local check is **queued as already-failed rather than
  dropped**, with the error on that file's own row. Dropping it silently is how
  somebody submits believing four documents went up.
- **The counter says "1 document uploaded", not "1 of 12".** `max_documents` is
  a ceiling, not a target, and the copy two lines above says any one of the four
  kinds is enough — so a fraction reads as eleven more to find. The limit
  appears only on the last couple of slots, which is when it is a fact somebody
  needs.
- **The "still needed" checklist filters the server's list by what is on
  screen.** It used to be pure server state: it named what the *stored* profile
  was missing and never looked at the form under it, so a brand filled every
  box — Category included, two sections up the same page — and was told the
  boxes were empty, with `Send for verification` greyed out and the Save button
  that would have made the list agree 200px away in a different section. The
  labels stay the server's, so there is still one vocabulary. And **`Send for
  verification` saves first**, because the route judges the stored profile and
  noticing a distant Save button is not the price of submitting.
  `test_brand_checklist.py` drives the real `PUT` handler with the body the real
  form sends, so a field renamed on one side and not the other fails there
  rather than in somebody's onboarding.

### Reading the papers

`GET /admin/brands/{user_id}/documents/{id}` and the review route beside it
existed for months **with no caller anywhere**. An admin deciding whether a
business was real could see that a GST certificate had been uploaded and could
not read it, so verification was a judgement made from a filename — and the
per-document verdict ("this FSSAI scan is illegible, the other three are fine")
had no button at all. `components/admin/BrandDocuments.jsx` is the panel, on the
brand's own page where the decision is made.

- **Fetched as an authenticated blob, never linked.** The obvious version is
  `<iframe src={API_BASE + …}>` and it half works: the session cookie is
  `SameSite=None`, so it rides along in production and silently does not on a
  plain-http laptop, which is the worst kind of difference. Going through `api`
  is the same auth every other call uses, it honours the route's
  `Cache-Control: no-store` because the object URL dies with the panel, and the
  bytes never sit at an address anybody can paste into a chat. The URL is held
  in a ref as well as state so the cleanup revokes the current one.
- **Inline, not in a dialog.** A reviewer is comparing the registered address on
  the certificate with the one on the profile two sections up, and a modal
  covers the thing being compared to.
- **A 410 is the honest answer, not a failure.** The row is a tombstone and the
  file went under the retention policy; "that couldn't be opened" would send
  somebody looking for a bug.
- **The note belongs to the rejection.** Accept and reject shared one box, so
  accepting a document with a half-typed "the entity name doesn't match" still
  in it recorded that sentence against an acceptance — a reviewer contradicting
  themselves in the record. `reason` is sent only on `rejected`. Caught in a
  browser, not by a test.

The gate is `_verified_brand_or_403`. An unverified brand may draft campaigns
and edit its own profile; anything that *reaches a creator* is behind it —
publish, the creator directory and its filters, the applicant list, accept,
decline, approve content, request changes. `_why_brand_is_blocked` gives the
three states three different next steps; "not verified" on its own just
generates a support email.

**Drafting was always open and the wall was silent**, which is a different
failure from being blocked: the brand filled the form, pressed publish, and got
a toast — after the work, naming the state rather than the fix, gone in four
seconds. `components/brand/PublishGate.jsx` renders the same three answers
`_why_brand_is_blocked` gives, above the form rather than after it, with
`missing_fields` listed out and a link to the page that collects them. The
publish button is disabled and **Save draft is not**, which is the half worth
protecting: writing the brief is not the part that has to wait on us. The
component never works out for itself whether somebody may publish — the
verification block is decided server-side like every other action here.

**Ownership is checked before verification**, always:

```python
    campaign = await _own_campaign_or_404(campaign_id, user)
    # Creators are never reachable by a brand we have not checked.
    await _verified_brand_or_403(user)
```

The other order turns another brand's campaign from a 404 into a 403, which
leaks which ids exist. A unit test pins the order for every gated endpoint.

## Brands whose briefs stop queueing

Reviewing a brand's first campaign is the point of the review. Reviewing its
twelfth is data entry, and the brand waits a day for it. A brand that has had
`TRUSTED_BRAND_APPROVALS` (3, stored and admin-editable via
`trusted_brand_threshold()`) campaigns approved with **none ever rejected**
publishes on submission; the brief lands in the queue *flagged* rather than
blocking. The check moves from before publication to after it, and that trade
is worth stating plainly: a bad brief from a trusted brand is live for as long
as it takes somebody to notice. That is why one rejection ends it.

- **Earned, and `_brand_is_trusted` wants all four**: verified, not revoked,
  enough approvals, none rejected. The last is not a ratio — one brief we had
  to send back is one we are glad we read, and "mostly fine" is not the
  standard for skipping the read entirely.
- **`_brand_review_record` counts out of the audit log**, not off a total on
  the profile: the log is written on every decision and cannot be edited, so a
  counter disagreeing with it would be the thing that was wrong. It needed
  `**_campaign_audit_context(...)` added to `campaign.approve` / `campaign.reject`,
  which had never carried a `brand_id`. **The record therefore starts when the
  rule did** — nobody arrives at the deploy already trusted, and both halves
  start at zero together so a brand with a history of rejections is not
  penalised for a record we can no longer read either.
- **`_auto_published_fields` writes no `reviewed_at`.** It uses the same
  `upcoming`/`open` rule the human approval does, marks the row with
  `auto_published_at` for the spot-check queue, and leaves the reviewed
  timestamp absent on purpose: nobody reviewed it, and a timestamp saying
  somebody did is exactly what an audit trail is supposed to be able to
  disprove. `POST /admin/campaigns/{id}/spot-check` is the after-the-fact
  read; rejecting an auto-published brief pulls it back off the feed.
- **Revocation is separate from the count and outlives it** (`_trust_revoked`).
  Re-earning trust by posting three more good briefs would give somebody's
  deliberate decision an expiry date they did not choose; it stands until an
  admin lifts it the same way, and both ends require a reason.
- `_trust_block` is the one reader for the brand's own dashboard and the
  admin's brand page, so "you need one more" and "they need one more" cannot
  disagree. `components/admin/BrandTrust.jsx` is the panel.

## Finding a brief, and sending one on

`GET /campaigns` lists everything live — `open` and `upcoming` — with **no
filter applied by default** except one a creator chose: **barter is opt-in**
(see "Barter in a creator's feed" below). It narrows on `city`, `area`, `category`,
`campaign_type` and `compensation_type`. It is paginated with the matched total
in `X-Total-Count`; it used to be a bare array capped at 200 with no way to know
anything had been cut off.

**The default order is "most relevant first."** `score_campaign_for_creator` is
the mirror of `score_creator_for_campaign` — same vocabulary (`_campaign_terms`,
the category synonyms), pointed the other way: niche/genre overlap saturating at
three matched terms, city, neighbourhood. Pure and DB-free, so the ranking runs
in Python over the newest `_RELEVANCE_SCAN_CAP` matches and then slices, keeping
pagination and the count header honest. An empty profile scores everything 0 and
the sort falls through to recency — the old order, and the right one for
somebody we know nothing about. **It deliberately knows nothing about money**:
a barter brief ranks on fit exactly like a paid one, or "most relevant" quietly
becomes "paid first". Explicit `sort=newest|budget_desc|budget_asc` still mean
what they say. The "Live pool" masthead figure is gone — it summed
`budget_per_creator` across the feed, a number barter made a lie.

- **A money filter says nothing about barter.** A barter brief keeps its
  vestigial budget, so `budget_min/max` used to surface a barter stay whose
  leftover number happened to land in the range. The filter now ANDs in
  `{"compensation_type": {"$ne": "barter"}}`; combined with an explicit
  `compensation_type=barter` it returns the empty set, which is the honest
  answer to "barter briefs priced ₹5k–15k".
- **`city` on a campaign is new.** Campaigns carried only `area`, the free-text
  neighbourhood, so "briefs in my city" was unanswerable even though a creator's
  city is a canonical dropdown. It goes through `_canonical_city`, the same
  function the creator's does, or the two could never be compared.
- Filtering for the default city or `fixed` matches documents with **no field at
  all** — campaigns predate both, and a filter that only works after a migration
  has run returns nothing on a box that has not restarted. Same trap as
  `execution_owner` and `showcase`.
- Every clause that wants `$and` — the default-city filter, the keyword
  search, the barter exclusion, the visibility cut — **appends via
  `setdefault`, never assigns**: an assignment among the appends silently
  drops whatever came before it, and a unit test greps the handler for the
  bare form.
- `/campaigns/filters` returns distinct values, not the full enums: offering a
  category with no live brief in it is a filter whose only outcome is an empty
  list.

### Three types, three shapes of schedule

`_SCHEDULING_BY_TYPE` is the one table saying which scheduling fields each
campaign type carries. Every campaign used to carry every field and the form
asked for all of them whatever you picked — so a **launch**, one evening with
everybody arriving at once, was asked which weekdays don't work and which hours
of the day are possible. Brands answered, because a form that asks looks like a
form that needs an answer, and the result was a restriction nobody meant on a
brief that could never be booked against it.

- **launch** — a day, a start time and optionally how long it runs.
  `event_date` carries the hour, because the day and the time are one
  arrangement; `duration_minutes` is the only extra.
- **group_event** — a day and **one or more sittings**, required. On this type
  the timetable *is* the brief: "three sittings, six creators each" is what
  the brand is buying and what a creator is deciding whether they can make.
  `_sync_event_sittings` materialises them into `campaign_slots`, so booking,
  capacity and the confirmation handshake are the machinery that already
  exists. It rewrites rather than merges, but **keeps a sitting somebody has
  already booked** — a brand editing a timetable is editing a plan, and a form
  save is not the place to break an arrangement with a person.
- **personal_table** — a window, and the only type with `restricted_days` and
  `shoot_windows`, because it is the only one where the *creator* picks the
  time and therefore the only one where those two questions have an answer.

Enforced in `_scheduling_refusal`, which **returns the sentence rather than
raising** (the same shape `_shoot_time_refusal` uses) so the create validator
and the edit path can both use it. The edit path is the one that mattered:
`_refuse_dates_foreign_to_type` checked the two date fields and let restricted
days through on any type, which is the shape of every "validated on create
only" bug. The refusal names the control on the screen — "the hours that work",
not `shoot_windows` — via `_SCHEDULING_LABELS`.

**An unknown type is not checked rather than refused.** Campaigns predate
types, and a shape check that refused them would turn every historical brief
into an un-editable record on deploy — the usual absent-reads-safe rule.

`PostCampaign` renders only the fields the type has, and `timeKey` in
`lib/time.js` reads a stored instant back as `HH:mm` **in IST**: a launch at
19:00 in Bengaluru is 13:30 UTC, so any other reading moves the brief by five
and a half hours every time somebody opens the edit form. Same trap `dayKey`
exists to close.

### When a shoot may happen

A venue's Monday is not its Saturday and its 11am is not its 8pm. Two fields on
a **personal table** say so: `restricted_days` (weekday indexes it is out) and
`shoot_windows` (the hours that work) — see the type table above for why those
two live on that type alone. Before them the only place a brand could say "not
during service" was the brief, which nothing reads.

**The copy names no industry.** It read "the kitchen, the floor or the light"
and "your venue is closed", which is a food-and-drink brief describing itself:
accurate for a café and faintly baffling to a gym, a showroom or a games
studio, on a platform whose taxonomy is fifteen groups precisely because it
takes every category. The same habit had reached the niches box ("cafe,
brunch"), the tagline example (a coffee roastery, in Bengaluru), the campaign
title example and the slot-decline note. `test_form_neutrality.py` sweeps the
shared forms for both the food words and a city named in a placeholder —
placeholders rather than whole files, because `INDIAN_CITIES` legitimately
contains "Bengaluru" and a city *list* is not a city *assumption*.

- **Every weekday and hour comparison happens in IST** (`SHOOT_TZ`). Slots are
  stored in UTC and a 19:00 Bengaluru sitting is the *next day* in UTC, so
  reading `.weekday()` off the stored value puts a Friday evening on Saturday
  for everybody. Same trap as `isToday` on the manager's screen, same fix.
  Fixed rather than per-campaign because the operation is Bengaluru-first.
- **`_shoot_time_refusal(campaign, starts, ends)` is the only decider** —
  slot creation and editing (both through `_validate_slot_times`), and every
  booking (through `_claim_slot`, the single function behind both booking
  routes), so they cannot disagree about what the brand asked for. It
  **returns the sentence rather than raising**, because one caller labels
  instead of refusing.
- **Creating and booking are separate checks.** A slot can predate a
  restriction, or an admin can have written one past it on purpose, so the
  booking is checked again — before the seat is incremented, or a refusal
  quietly shrinks the slot. On a fixed slot the refusal points at the manager,
  because the creator only chose which of the manager's slots to take; on a
  personal table they named the time, so they get the plain sentence.
- **A preset's times come from `SHOOT_WINDOW_PRESETS` at write time**, never
  from the client: a "lunch" window running 2am–4am is a window whose label
  lies, and resolving at write time means retuning a preset later cannot move
  a brief somebody already agreed to. Only `custom` carries times.
- A slot must sit **inside one window**, not straddle two — a sitting running
  from lunch into the afternoon is one the venue never agreed to, however each
  half looks alone. Absent reads as unrestricted, the usual pre-migration rule.
- `_clean_restricted_days` **refuses all seven**: that is not a restriction,
  it is a campaign nobody can ever book, discovered by a creator with a dead
  picker. The frontend control holds the same line at six.
- **Nobody who already holds a seat loses it.** The check is on the act of
  booking, never on an existing collaboration — a brand restricting Mondays
  does not evict the creator already booked on one, the same shape as a brief
  going private. `outside_preferences` on the manager's slot rows flags such a
  slot so they can ring the venue rather than finding out through a creator's
  failed booking. The admin `advance` path writes `scheduled_at` directly and
  is deliberately not checked: it is the escape hatch for when the rule is
  wrong.
- `lib/shootWindows.js` mirrors the presets, the weekday names and the offset;
  a unit test fails if they drift. **Weekday indexes follow Python's
  `datetime.weekday()` (Monday 0), not JavaScript's `getDay()` (Sunday 0)** —
  `dayIndex` is the only place that conversion happens. `SlotPicker` cuts the
  disallowed days and times out rather than offering and then refusing them,
  and `ShootWindowNote` renders the same rule on the campaign page, in the
  picker and above the manager's slot list — it renders nothing when nothing
  was set, because an empty box headed "When it shoots" reads as a fact about
  the venue rather than a question nobody answered.

### Public and invite-only briefs

`visibility` on a campaign, `public` or `private` (`CampaignVisibility`).
Public is the shop window; private is invite-only and **enforced server-side on
every campaign read and on apply** — the pickers and pills are a courtesy on
top. `_campaign_visibility(doc)` is the one reader (absent reads `public`,
campaigns predate the field) and `PUBLIC_CAMPAIGN_QUERY` is the one filter,
`$ne: "private"` for the usual pre-migration reason.

- **Two doors into a private brief, in `_creator_may_see` /
  `_visible_campaign_ids_for_creator`**: an invitation row in
  `campaign_invitations`, or an active collaboration — a brand flipping a live
  brief private must not vanish it from the people already on it. Everyone
  else gets a **404, not a 403**: whether the campaign exists is itself what
  the privacy protects.
- The cut applies to browse (folded into the same query as the filters, so
  pagination and the count stay right), the detail read, apply, the `/c/{id}`
  share page, the sitemap, the landing preview, the brand page's shelf, the
  suggestions panel, and `/campaigns/filters` — a private brief's
  neighbourhood showing up as a dropdown option would announce its existence.
  Admins see everything; the owning brand reaches its own through the
  ownership checks it already had.
- The brand picks at post time (`PostCampaignPayload`, defaulting to public)
  and may change it on edit; the edit round-trip in `PostCampaign` re-seeds
  the picker so fixing a typo doesn't silently flip a private brief public.
  Every owner-facing row prints one of the two words — a brand reading
  nothing would have to guess the default — and a creator who can see a
  private brief gets an "Invite-only" pill, which for them is true and
  flattering. **No Share button on a private brief**: its public page 404s by
  design, so the button would copy a dead link. Absent, not disabled.
- `lib/visibility.js` mirrors the reader (absent means public) and holds the
  two options' wording.

## The marketing site

Three pages, `/contact`, `/about` and a designed 404, **all React routes**.
Home (`/`) is brands-first and two sections long — see "The two-section home",
which is the current state of that page and wins wherever an older section
here disagrees; `/for-brands` and `/for-creators` each argue to one reader;
`/contact` is the form plus the two partners' numbers; `/about` is "who built
it", reached from the footer only. Registered in `App.js` and linked with
`<Link>` — see "Why they are not server-rendered" below, which is a reversal
worth reading before reinstating anything. Much of what follows describes the
six-page site the rebuild replaced and is kept as the record of why; "The
rebuild" is the current state of the audience pages, and where the two
disagree it wins.

### The two-section home

**Home is the hero slider, then how it works, then the footer** — two
sections, nothing else. It used to be eight sections and told its story three
times: the problem band, the promise band, the creator door and the close each
restated what the process spine already walks through, and at 390px the page
was 11,687px long. Cut to two it was 5,131px (4,370 at 1440, from 9,676), and
dropping the footer's wordmark took it to **5,019 at 390 and 3,999 at 1440**.
The story the removed bands told is now in the slider, one slide each; "who
built it" is `/about`.

- **The slider** is `components/marketing/HeroSlider.jsx`: the deal (the
  page's only h1, "chasing" still drawn by `WipeWord`, the `DealCard` with
  the agreed fee as its one large figure), the problem (the spreadsheet and
  the DMs against the same campaign here), the shoot (the `home-on-location`
  photo slot, `bare`, in a 3:2 frame with the booking drawn over it) and,
  while any AI switch is on, what the AI does. **The asks and "Free to post.
  No retainer." sit outside the stage and never change per slide.** Copy is
  `HOME.slides` (the manifest, the tabs, the badge, slide C's overlays) plus
  the slides' own blocks — `hero`, `card`, `swap`, `ai`; slide C's headline is
  its photo slot's.
- **One engine, generalised rather than written twice.** `lib/heroDeck.js` is
  the old hero deck's reducer with one addition, `stopped`: a tab click or an
  arrow key ends the auto-advance for good, while hover and focus only pause
  it. 7000ms hold, one `setTimeout` chain, at most two slides painted, a 400ms
  crossfade with a 12px rise (`heroSlideIn`/`heroSlideOut`, the site's one
  curve). `test_hero_slider.py` drives it in node. The four-step card it used
  to drive — `HeroDeck`, `heroScreens`, `StepRail`, `HOME.deck` — is deleted.
- **How the stage holds still.** Every slide's words sit in one grid cell
  through a subgrid, `invisible` when inactive, so the words' row is the
  tallest slide's at every width and the visual never moves — on a phone the
  headline box is the tallest slide's, as the brief asked. Visuals sit in
  fixed-height frames (21rem phone, 24rem from `sm`, 26rem between `lg` and
  `xl`). **Tailwind's `row-span-*` resets the start line**, so the slide
  carries `lg:col-start-1 lg:row-start-1` after its spans or the slides stack
  into four rows at `lg`.
- **Slide A is in the page; B–D are the `hero-slides` chunk, asked for when
  the browser is idle.** Requested from a bare effect it started before the
  LCP was recorded and cost the h1 157ms in Lighthouse's median; from
  `requestIdleCallback` (falling back to `load`) the median is 3887ms against
  main's 4045ms, CLS 0.0000 in all ten runs, interleaved, mobile, behind gzip.
- **A compact variant below `sm`, not the desktop card scaled**: rows,
  bubbles, the sparkle chips and padding drop, and nothing is under 12px.
  Done with `max-sm:` classes, so there is one tree and nothing to measure.
- **ARIA**: the region is `aria-roledescription="carousel"`, each slide a
  `tabpanel` with `aria-roledescription="slide"` and "n of N", the tabs a
  `tablist` with a roving `tabIndex`. Inactive slides are `aria-hidden` and
  `inert`. Each tab's 2px track fills in the brand red over the hold.
- **Reduced motion**: no auto-advance, no progress animation (the active
  track is full and still), an instant swap. Verified by emulation: one slide
  for 16s and zero running animations.
- **The field behind it** is `components/marketing/HeroField.jsx`, the hero
  band's first child, `aria-hidden` with `pointer-events: none`, under
  content raised to `z-10`. Four layers painted by `.hero-field-*` in
  `index.css`, every colour a `color-mix` of `--brand-navy` or `--brand-red`:
  a 24px grid of 1px navy dots fading toward the foot, the same grid in red
  revealed only inside a circle at `--mx`/`--my` (260px, 180px below `sm`), a
  560px red glow moved by `transform`, and two blurred drifts (red top right,
  navy bottom left) on 22s/26s alternating keyframes, transform only.
  - **A mouse pulls the light; nothing else does.** `pointerType === "mouse"`
    over the hero eases it in (k 0.12 per 1/60s); with no mouse — a phone, or
    the pointer elsewhere — it wanders a slow Lissajous path. A finger
    scrolling the page is not pointing at anything.
  - **One rAF loop, only while it can be seen**: an IntersectionObserver on
    the hero and `visibilitychange` start and stop it. **No layout read per
    frame**: the hero's rect is cached, marked stale by a ResizeObserver and
    a passive scroll listener, and read once by the next frame; a pointer
    event stores `clientX/Y` and nothing else. **Each frame writes two custom
    properties on the lit layer and one transform on the glow** — the
    properties sit on that one element so the recalc is that element alone.
  - **Reduced motion: no loop and no drift**, and the script writes nothing,
    so the CSS defaults rest the light at 70% / 30%. Verified by emulation:
    zero `requestAnimationFrame` calls over 17s with the pointer moving.
  - **Measured at 4× CPU**: zero long tasks idle and zero under a pointer
    swept across the hero for 5s, at 1440 and 390; the loop stops writing
    once the hero is scrolled away. Lighthouse mobile, five interleaved runs
    behind gzip: median LCP 3928ms against main's 4028ms, CLS 0.0000 in all
    ten, the LCP element the h1. **Known and older than the field**: at
    desktop widths slide B's heading paints a larger text box than the h1, so
    a visitor who has not interacted by the first auto-advance (~8s) gets it
    as a later LCP candidate. Load-time LCP is the h1 on main and here alike.
  - `test_hero_slider.py` pins the mount, the one loop and its gates, the
    tokens and the transform-only drift; `HeroField.test.jsx` drives the loop
    (offscreen, a hidden tab, reduced motion, a mouse against a finger, one
    rect read per scroll).
- **The AI is a slide, not a section.** Slide D exists while any switch is on
  and is **absent, not hidden**, with none; it lists only the live features,
  each with a drawn example, and **no percentage** — the scorer's number ranks
  a shortlist and is not a figure a brand is shown. The badge ("AI-powered
  creator marketplace", on every slide) and the tab's "AI-powered" follow the
  two-switch rule; with one switch the tab reads "What the AI does". The
  spine's feature row lost its three AI cards and is the six product features.
- **The spine sits on the footer, and both are navy.** That is the one pair of
  same-ground neighbours on home, deliberately: the beam footer's 1px accent
  rule is the divider. `test_site_restoration.py` now counts the footer as a
  ground and allows exactly one same-ground pair per page — on the audience
  pages it is their navy close and the footer, which is how they already
  stood.
- **The sticky phone ask hides once the footer is on screen** (an observer on
  `[data-testid="site-footer"]`), as well as at a close where a page has one,
  so the audience pages behave as before.
- **Removed from home, and why each is not elsewhere**: `ComparisonBand` and
  the before/after strip (slide B tells it — both deleted), the home photo band
  (slide C), the "What the AI does" section (slide D), the promise band (its
  three claims are made by the slides and the spine; `PromiseBand` stays on
  `/for-brands`), the creator door and the close (creators reach their page
  from the navbar and the footer; `HOME.creatorDoor`, `HOME.close`,
  `ASK.forCreators` and `ASK.haveUsRunIt` are deleted), and "who built it".
- **The slider opens on the badge, with no section rule.** The hero is the
  page's opening, not a section of it, so "At a glance" and its rule went
  (and `HOME.slides.label` with them). The badge's slot keeps its reserved
  height (`min-h-[2.125rem]`) so the stage does not jump with the AI
  switches, and sits where the rule was, with no top margin of its own.
- **Budget**: home 460 (450 used: used plus ten; the field and the footer
  change added no words, and the slider's rule took three out) — the first
  time it went down. `/about` 160 (82 used).

### /about, from the footer only

`pages/About.jsx`, `ABOUT` in the content module: "who built it" moved whole
(the heading, the FillText sentence — still the city sweep's second verbatim
exemption, now on this page — and the `why-production` drawing), then what
the studio does for brands and that this platform is the tool it built for its
own campaigns, then one ask, `ASK.talkWhatsapp`. Every claim is one the site
already makes; **no person and no client is named**, and a test reads the
partners' names out of `CONTACT_PEOPLE` to hold that. "WeAre Studios" links to
`STUDIO_URL` when it is set and is plain text otherwise. It is in
`FOOTER_COLUMNS` (under Company, mirrored in `server.py`), `MARKETING_PATHS`
on both sides (so the sitemap lists it), `TRACKED_PATHS` and the light-set
paths — and **not** in `MARKETING_LINKS`: somebody weighing up the product is
not sent away from it to read about us.

### The rebuild: three pages, one copy module

`pages/Home.jsx` replaced `pages/Landing.jsx` at `/`, and
`/how-it-works` and `/why-weare` were folded into the three pages (see "The
old site's look, brought back" for where `/how-it-works` lands now). **Every word
the three pages render is in `content/marketing.js`** (`HOME`, `BRANDS`,
`CREATORS`, `ASK`), the pages hold layout, and the tests read the module
evaluated in node rather than regexing JSX.

- **The two retired paths redirect in two places a test keeps in step**:
  `RETIRED_MARKETING_PATHS` in `lib/siteNav.js`, rendered as `<Navigate
  replace>` routes, and 301 `redirects` in `vercel.json`. The server mirrors
  the list so neither path is in the sitemap. `/how-it-works` goes to
  `/#how-it-works` and `/why-weare` to `/for-brands`. `/contact` and the legal pages
  were not touched.
- **Every section opens on a labelled rule, and no rule carries a number**
  (`SectionHead` → `SectionRule`: the section's name in the mono label face,
  then a hairline filling the rest of the line — "How it works ────"). This
  **reverses** the rule that every section header was numbered "(01)",
  "(02)": the numbers were furniture that made every page carry arithmetic
  (a section added or switched off renumbered everything below it, which is
  what the old `shift` did) and told a reader nothing they could act on.
  **Numbering is kept only where it encodes a real sequence** — the process
  spine's step nodes, 01–05, which are steps somebody follows in order.
  `sectionNumber()`, every `n` prop (`SectionRule`, `SectionHead`,
  `PromiseBand`, `Closing`, `MoneyBand`, `HeroSlider`, `ProcessSpine`) and
  every page's numbering are deleted. The test id is keyed on the label,
  slugged — `IDS.sectionRule("How it works")` is
  `section-rule-how-it-works` — and `SectionRules.test.jsx` renders home,
  `/for-brands`, `/for-creators` and `/about` and fails any rule whose text
  is a two-digit number.
- **The section rule is the only place JetBrains Mono or tracked capitals
  appear on a public page.** Everything else — card labels, day names,
  table headers, kickers, the footer's column headings — is sentence case in
  Inter Tight. The hero had five more uses and read as noise.
  `test_site_foundations.py` allows `mkt-label` once in `SectionRule` (the
  name) and once in `ProcessSpine` (the step number), and sweeps the mounted
  marketing files for hand-tracked capitals; a browser count finds every mono
  text run inside a rule (one per rule: its name) or on a spine node.
- **Home is two sections** — see "The two-section home". (It was eight:
  hero, the swap, a photograph, the steps, what holds, who built it, the
  creator door, the close.) `/for-brands` is shortlist, pricing, report, photo, promises, comparison,
  FAQ, close; `/for-creators` is briefs, the money band, protections, photo,
  payouts, record, close.
- **The hero was five things and three type styles** — it is the slider
  now, see "The two-section home"; what follows is the record. The h1 with one
  `WipeWord` on "chasing", one lead, the two asks, one quiet line, and the
  card — Fraunces display, Inter Tight lead, Inter Tight UI. **No eyebrow,
  no Built-for line**: they were removed in a subtraction pass. The card is
  the four-step deck now (see "The old site's look, brought back"); the deal
  that was the card is its Agree screen, with **the agreed fee as its only
  large figure**. The sector slider, its eight `hero-*.svg` drawings,
  `KineticHeadline`, `sectorCycle` and the studio handshake band are deleted,
  not unmounted; the scroll film, `FeeFlow` and `PayoutClock` were deleted
  here and have since been restored. At 1366×768 the whole hero — h1, lead,
  asks, card — ends at ~500px, and the card's top is level with the h1's.
- **Display tracking is -0.02em, h2 -0.015em** (from -0.04 / -0.035): at
  1366 and 1920 "Creator campaigns," read as one word.
- **A value the content module does not know yet is `null`, and `<Known>`
  renders nothing in its place in production** — never "TBC". The four
  known nulls are `platformFeePercent`, `budgetRangesByCreatorSize`,
  `verifiedCreatorCount` and `gstInvoiceConfirmed`; an FAQ item gated on one
  (`showIf`) is dropped with it. In development `<Known>` draws a marker so
  the gap is visible. The fee is never typed into a page.
- **No real business is named on the homepage.** The client marquee and the
  three client cards were removed; "who built it" — its rule, its heading
  and the one FillText sentence — is on `/about` now. `Marquee` and `FACTS.confirmedClients` are
  left in place, unused, for later. Every name in the drawn product UI
  (Kiran, Priya, Rahul, Tanvi) is invented, no WeAre Studios team member is
  named anywhere, and a test sweeps all three pages for the client names.
  The FillText sentence names Bengaluru as where the studio *has worked* —
  the second verbatim exemption from the city sweep, beside the FAQ's "Is
  this only for Bengaluru?".
- **The phone gets a sticky bottom ask** (`StickyCta`): "Post a brief" on
  home and `/for-brands`, "Join free" on `/for-creators`. It appears once the
  hero is above the viewport and goes away when the close or the footer is
  on screen or passed — home has no close, so the footer is what hides it
  there. Below `md` only,
  a 48px target, no animation — it is not one of the six primitives.
- **The mobile menu is a real dialog**: focus is trapped while it is open,
  Escape closes it, and so does any change of path or hash.
- **Claims were checked against the code, and four were replaced** rather
  than shipped: "money is held before the shoot" (there is no escrow), the
  review clock (not merged then), a revision cap and a statement export
  (neither existed). **The clock and the cap came back** once the product
  kept them — see "Every promise, held to its code". `test_site_claims.py` pins each
  replacement and refuses the originals by name. "A brand never gets a
  creator's number" is kept because `_brand_visible_creator` makes it true.
- **Budgets**: home 390 (374 used), `/for-brands` 620 (600), `/for-creators`
  330 (313). The pages absorbed two retired pages and a FAQ; the per-headline
  (12) and per-line (32) caps did not move.

`/contact` is a React route for the same reason the audience pages are: it
links sideways and nobody pastes a contact page into a chat as a pitch, so the
preview is not the product. It is **the one page here with no image slot** —
it is a form, two numbers and an address, and a decorative photograph on it is
a photograph between somebody and the thing they came to do. Its word budget
is 200, tighter than any of the five, because it argues for nothing.

**The positioning governs every word, and it is not "against agencies".** WeAre
Studios is one, and the managed service is a real offering somebody chooses —
"without an agency" or "cut out the middleman" would be a page arguing against
our own product. **The enemy named is disorganisation**: campaigns run over DMs
and spreadsheets, nobody checked, no rate in writing, no proof of what it
achieved. `_FORBIDDEN_MARKETING_PHRASES` in `server.py` holds the line and
`test_marketing_pages.py` fails any page for any of them.

**The positioning is pan-India, and that reversed a documented guard.**
"every city", "across india", "pan-india" and "nationwide" were in
`_FORBIDDEN_MARKETING_PHRASES` because the claim was one the operation could
not back: the network was deepest in Bengaluru and a footprint we could not
staff is worse than the city it replaces. The operation is stated to run
across India now, so the ban was refusing a true sentence — and a guard that
refuses the truth is a guard somebody works around. The four are lifted; the
anti-agency half and "guarantee" are untouched, because those are a different
kind of rule.

**What did not change is the mechanism underneath it.** Depth and scope are
different claims and only the first needs a count. `_deepest_supply_city`
still ranks verified creators by canonical city and `CountedGeography` still
renders that name at request time inside the `PROOF_FLOORS` gate, so where a
page names *one* place it is still counted rather than typed. The literal-city
sweeps (`test_no_page_names_a_city_in_its_copy`, and the one over titles and
meta descriptions) are untouched.

- `_deepest_supply_city()` is the reader: the city with the most **verified**
  creators, grouped on the canonical `city` field (free text could not be
  ranked at all — "Bangalore", "bangalore" and "BLR" would be three cities and
  one place). `_id`-ascending breaks a tie, so the sentence cannot flicker
  between requests. Unverified signups do not count: supply means creators a
  brand can actually book, and this claim tells brands where to post.
- **It rides inside the same floor gate as the figures.** `_platform_proof`
  returns `{}` as a set, so a page cannot name a city while the counts that
  would give the name a denominator are absent. "Deepest in Kochi" with
  nothing beside it is a smaller claim than silence, not a bigger one.
  `deepest_city` is deliberately *not* in `PROOF_FLOORS` — it is a name, and
  there is no floor to hold a name to.
- `components/marketing/CountedGeography.jsx` is the frontend half, as a
  render prop: what is worth centralising is *whether there is a city to
  name*, not how it reads. Three states, because in-flight and
  resolved-with-nothing are different — a caller collapsing them would render
  its absent branch on every first paint. On `/for-brands` the whole section
  is behind it (an eyebrow reading "Where we are" above a sentence with the
  place removed is worse than no section); on `/why-weare` only the one point
  is, because the section it sits in is not about a place.
- **A hardcoded *local* claim is still caught**, which is the half that
  matters now. `test_no_page_names_a_city_in_its_copy` sweeps every `COPY`
  block and every image note, and a second test sweeps the page title and meta
  description — the longest-lived copy on the site, written once and read by
  strangers for years, and the one place a `COPY` sweep would not look. Home's
  said "Paid brand campaigns in Bengaluru"; `index.html` said "Paid campaigns
  for verified creators in Bengaluru", which is the same mistake outside the
  reach of either sweep until somebody looked.
- `test_no_page_claims_more_than_the_operation_does` **reads
  `_FORBIDDEN_MARKETING_PHRASES` rather than re-listing it.** It carried its
  own copy of the four geography strings, so lifting them on the server left
  them banned in the test — which is exactly how a list maintained twice
  behaves, and why this one is now read from the source.
- `test_geography_is_stated_as_depth_rather_than_identity` **used to require
  the literal** "bengaluru" and "anywhere in india" on both pages, and was
  right to: the risk then was claiming a footprint we could not staff. It pins
  the mechanism now, not the sentence, because a test naming a phrase is a
  test that fails on its next honest rewrite.

Two things that fell out of reading the copy by machine rather than by eye:

- **The budget helper only saw double-quoted strings.** Rendered copy is a
  template literal, so `reachTitle: (city) => \`…\`` would have escaped both
  the word budget and the eight-word headline cap — exactly the way the
  `moment`/`step` rename nearly lost the cap. `_literals` reads both shapes
  and counts `${city}` as the one word it renders as.
- **Reading backticks meant reading comments.** The convention here is to
  backtick code identifiers in prose, so "see `CountedGeography`" landed in
  the word budget as page copy. `_literals` strips whole comment lines first —
  the same cut `copy_of` makes, and deliberately not everything from `//`
  onward, which would also truncate at the `//` in a `https://` inside a real
  string. Stripping them revealed that **`/for-brands` was 240 words, not
  250**: ten words of its documented "exactly on budget, no headroom" were
  double-quoted strings inside comments. The figure below is corrected.

What each audience must come away knowing is pinned there too — for creators,
that briefs are real and paid, the rate is agreed in writing before they shoot,
they keep 100% of it because the fee sits on the brand, payment follows
approved delivery, brands are checked, and joining is free; for brands, real
audience stats, every rate visible, no retainer and no markup on creator fees,
approval before publication, a report at the end, and **the managed offer
stated rather than offered as a choice**.

**There is no self-serve half any more, and the tests say so the other way
round now.** `/for-brands` and `/why-weare` used to be *required* to carry "run
it yourself" and "not a fee you are locked into", because the risk then was a
brand reading the managed option as a retainer. Every brand-posted brief is
WeAre-run, a brand cannot invite a creator and cannot reach a raw application,
so those lines described a product that does not exist and a brand arriving on
them expected an applicant board. "run it yourself", "self-serve", "hand it
over" and "you choose per campaign" are now *banned* on both pages, and a sweep
over `pages/`, `components/brand/`, `components/marketing/` and `lib/` fails any
brand-facing string literal offering a capability the brand does not have —
browsing creators, inviting them, or a creator directory. It reads literals
rather than whole files, because the convention here is to explain a removal
where it happened and the explanation necessarily quotes the thing removed.

**The two commercial terms are on the page because they are the pitch.** Our
fee is charged on top of the creator's rate rather than out of it, and the
campaign fee comes back if we cannot fill the brief unless the brand turned
down everyone we shortlisted. Both are checkable, which is the standard these
pages are held to, and both were on no brand-facing surface at all — see "What
we charge, and what comes back".

- **An audience page asks once, in the same words, twice.** Hero and close, both
  spread from one `ASK` constant so "the same words" is structural. Two
  differently-worded CTAs is a choice of doors.
- **A both-sides page routes instead of asking.** *(Superseded for home: it
  is brands-first and has no close at all; creators reach their page from the
  navbar and the footer.)* Home and `/how-it-works` were
  read by both, so they ended with `TwoPaths` — the one place competing buttons
  are right, because picking for the visitor is the mistake. `TwoPaths` must
  not appear on an audience page; a test enforces both halves.
- **Home was at most two screens, and the film is the deliberate exception.**
  *(Record; home is two sections now — see "The two-section home".)*
  Hero, the counted proof strip, the scroll film, one problem-and-promise
  section, the close. Everything except the film still answers the old rule —
  it was 1,780px of content before the film was added — and the film's own
  length is scroll it spends telling the story rather than page a reader has to
  get past. Everything else that used to be below home has its own page, and
  the live brief feed went to `/campaigns`, which is a better version of it.
- **Every proof figure is counted, never written down.** `_platform_proof`
  serves three — cities with a verified creator in them, verified creators,
  and briefs **open right now** — through `GET /public/proof`, drawn by
  `ProofStrip`. Home carried a hardcoded "500+" until this replaced it.
- **`PROOF_FLOORS` gates the set, not each figure.** The floors were once per
  figure and whichever passed was drawn, which on real data rendered "7
  cities" alone: a single number with no denominator, read as the one
  statistic we could find — and the reader's inference about the missing ones
  is correct. So it is all three or none, and "12 creators · 2 campaigns" is
  worse than silence.
- **The campaign figure is the live count, and it moves.** A quiet fortnight
  takes the whole strip off the marketing pages and a new brief brings it
  back. That is the trade: the alternative is a lifetime total, which stays
  comfortably large forever and stops describing anything a visitor can go and
  check. Invite-only briefs are excluded through `PUBLIC_CAMPAIGN_QUERY` for
  the same reason — a number a stranger cannot verify is not proof to them.

### The eyebrow above the headline

`HERO_EYEBROW` in `lib/siteNav.js`, and it is one constant because it was two
strings. Home and the brief feed each inlined "Vol. 01 · Bengaluru · Influencer
studio" separately, so they had to be edited together and were not.

- **"Vol. 01" is a magazine's furniture** — it implies a second volume that
  does not exist and tells a first-time visitor nothing.
- **The city contradicted the product.** Signup is open; an eyebrow on every
  page naming one city tells everybody else they are in the wrong place before
  they have read a word.
- **It does not say "nationwide" either**, and that is the interesting half:
  "every city", "pan-India", "across India" and "nationwide" are in
  `_FORBIDDEN_MARKETING_PHRASES`, because the network really is deepest in
  Bengaluru and a claim the operation cannot back is worse than the city it
  replaces. Dropping the geography fixes the contradiction without inventing a
  bigger one.

The same rule reaches past the marketing pages, which is where it was actually
failing. `Login.jsx` had its own bare "Bengaluru" — added as a fix for the
older "Every city that matters" overclaim, and still wrong on the screen
somebody signs in from anywhere. And two dashboards printed "Creator ·
Bengaluru" and "Brand · Bengaluru" to people whose city the page already had in
hand; both read the record now. `test_form_neutrality.py` sweeps for all of it.

### Why they are not server-rendered

`/for-brands` and `/for-creators` **were** FastAPI handlers rendering
hand-written HTML, for the same reason `/c/{id}` and `/brands/{id}` still are:
a WhatsApp crawler does not run JavaScript, so Open Graph tags React injects
are tags nobody sees. Three things made that the wrong trade here:

- a page the backend renders cannot be reached with a `<Link>`, so
  `/how-it-works` and `/why-weare` could not exist beside them at all;
- the Vercel rewrites that would have pointed at them were never repointed, so
  in production both answered with the SPA's catch-all — every nav and footer
  link to them went nowhere;
- the copy lived only there, so no page in the app could reuse a word of it.

**What it cost:** non-JS crawlers read `public/index.html`'s static tags, so a
marketing link pasted into a chat previews with the site-wide card.
`components/marketing/PageMeta.jsx` states that at the top of the file and says
how to buy it back — point the rewrites at a prerender service, or add a Vercel
`has` condition on crawler user-agents. A test keeps that note present.
**`/c/{id}` and `/brands/{id}` stay server-rendered**: there the shared link
*is* the preview, and the trade would not be worth making.

`PageMeta` writes title, description, canonical and the OG/Twitter tags per
page. No two pages share a title — one title for two pages makes two links
preview identically, which is the whole reason for separate pages.

### The copy budget

**One idea per screen-height, and a word count per page**: home under 260,
`/for-brands` and `/for-creators` under 320 each, `/how-it-works` and
`/why-weare` under 360. Headlines to twelve words (`HEADLINE_WORDS`),
supporting lines to thirty-two (`LINE_WORDS`). `test_marketing_pages.py`
enforces all of it.

**The budget was raised, and the old one was writing the copy.** 120/8/20
bought compression, and what compression produced was the aphorism: "A
follower count in a DM is a number somebody typed", "It ends, and nobody can
say what it actually did". Both fit a twenty-word line because they say almost
nothing — they are observations about the reader's situation, delivered
knowingly, and a marketing head evaluating a vendor reads them as a put-down.
The sentence that replaces the first is "A person reviews every creator, and
connected accounts have their audience read from Instagram's official API",
which is checkable and does not fit.

So the cap moved to where a concrete claim can live. The rule it enforces is
unchanged — one idea per screen-height, and a section that wants to say more
has to argue with a number — the number is just no longer set below the length
of a specific sentence. Measured after: home 137/260, `/for-brands` 303/320,
`/for-creators` 306/320, `/how-it-works` 347/360, `/why-weare` 306/360.

Every page keeps its words in one `COPY` object so the budget can be read
rather than reconstructed by walking JSX — and so a section that wants to say
more has to argue with a number.

**The shape is what holds the rule.** No primitive in `Sections.jsx` takes a
`body`; they take a label and one `line`. A four-word label plus a sentence
carries the same point as the fifty-word paragraph it replaced and is read
rather than skipped, and a section that wants to make two points has to become
two sections. The detail that came out lives in onboarding and in the product,
which is where somebody who has clicked actually needs it.

This was a compression, not a repositioning: every claim survived, and the
tests that pin what each audience must come away knowing were rewritten to
look for the idea rather than the sentence it used to sit in.

### The register

The budget says how *much* each page may say. This says how it says it, and it
was the half nobody had written down — so the site drifted into two voices. Some
lines were confident and precise; others were clipped for punch and landed as
curt, which on a page asking a business to spend money reads as cheap rather
than as brisk.

**The whole-site copy rewrite went further and is the current state.** The
register pass treated the voice as a tone problem; the rewrite treated it as a
positioning one. What came out: the hero names the category and the sector
(see "The kinetic hero"), home states the service before it names a problem,
the word budget moved so a checkable sentence fits, and the geography claim
became national (see "Geography"). The four faults below are still faults and
the rules under them still hold — what changed is that fixing them is no
longer the whole job.

Four faults, all of them the same instinct taken too far:

- **Sentence fragments used for punch.** "Nobody checked" was the charge the
  whole home page is built on, delivered as a shrug with the noun missing. It
  became "Creators nobody has checked" — same length class, same claim, and it
  names who. **It is now "Creators are verified", with the mechanism beside
  it**, because the whole three-negative framing went: a page that opens by
  listing what the reader is doing wrong is a put-down from a vendor they are
  still evaluating, and home spent its first screen on it before saying what
  this company does.
- **Dropped articles.** "Find it and pitch", "Post it, we cast" — telegraphic
  in a way that reads as notes toward copy rather than copy. They are "Find a
  brief and pitch" and "Post the brief and we cast".
- **Casual filler and vague nouns.** `/for-brands` opened on "Fill the room.
  Launch the thing.", which was the vaguest line on the site and called a
  campaign "the thing". It is "Campaigns that fill the room."
- **Jokes at our own expense.** "We built the boring parts." invites the
  reader to agree with the adjective, on the page where they are deciding
  whether to pay for it. It is "We built the process that closes all three."

Two rules follow from those:

- **A heading or a card title is a complete phrase**, not a note. "Handed
  over, and what that costs." stopped mid-thought — a participle with no
  subject and a dangling clause — and is "What handing it over costs."
  "Approval before public" used an adjective as a noun to save two words.
- **A both-sides page routes; it never challenges.** "Which side are you on?"
  asks a stranger about allegiance before they have decided anything. It is
  "Where would you like to begin?"

**These are steps, not moments.** `/how-it-works` called its six rows moments,
which made a sequence somebody can follow read as atmosphere. The key is
`step` now, and the headline-length regex in `test_marketing_pages.py` matches
both spellings so the cap survived the rename rather than silently stopping at
it.

**The register pass was not a licence to lengthen, and the budget it ran
against has since been raised.** See "The copy budget" above: the register
pass fixed how the site *sounded*, and left in place the thing that was making
it sound that way. A twenty-word cap cannot hold a specific claim, so the
site kept reaching for the aphorism — "Nobody checked" became "Creators nobody
has checked", which is better English for the same non-statement. The figures
below are the pre-rewrite ones and are kept as the record of that pass.
Home 105/120, `/for-brands` 240/250, `/for-creators` 244/250,
`/how-it-works` 288/300, `/why-weare` 257/300.

`/for-brands` read **250/250** here for as long as this paragraph has existed,
and the claim built on it — that the page had no headroom, so the register
pass had to pay for each fix with a cut elsewhere — was measuring ten words of
comment text as copy. The counter only started stripping comments when it
learned to read template literals; see the geography section above. The
rewrites it describes all still happened and the page is still the tightest of
the five, but it was never actually on its limit.

**What the tests pin, and what they must not.** Several of these lines were
asserted verbatim, so the audit had to move five assertions. Each now pins the
*idea* — "nobody has checked" rather than the label, "handing it over costs"
rather than the heading — because a rule that names a phrase is a rule that
fails on its next honest rewrite. The five preserved lines set the standard the
rest was raised to: "Your creator campaigns, handled properly", "Verified
creators, the rate agreed before anyone shoots, and results you can show", "A
follower count in a DM is a number somebody typed", "Our fee is charged to the
brand on top, never taken out of yours", and "Ranked by fit, never by what it
pays".

### The motion layer

`components/marketing/motion.js` — one easing curve (`EASE`), durations
between 200 and 400ms, transforms and opacity only. Entrances are `Reveal`
(rise and fade, staggered by index); the proof figures use `CountUp`; cards
lift 2px and warm their border toward ember on hover; images ease to 1.02x
inside frames that clip.

- **`prefers-reduced-motion` is handled in `Reveal` and `CountUp`, once.**
  Under `reduce` the element renders at its final state and the number's first
  paint is its final value — not a shorter animation. Verified by emulation:
  at 50ms the hero heading is opacity 0 / y+14 normally, and opacity 1 /
  `transform: none` under `reduce`.
- **A hover transform must not sit on the element Framer animates.** Framer
  writes `transform` as an inline style, so `hover:-translate-y-*` on the same
  node is dead once the entrance settles at `transform: none`. Measured: the
  border warmed and the card did not move. `Point` puts the hover on a child,
  and a test pins it.
- The image zoom scales a layer inside the frame, never the frame — scaling
  the container would grow the hole it reserves.
- `duration-[400ms]` is written `[transition-duration:400ms]`: the arbitrary
  `duration-*` form matches both transition- and animation-duration, and
  Tailwind warns on every build. It warns for the string anywhere, including
  inside a comment.

### The kinetic hero, the slider and the film — retired, and partly back

The sector-morphing headline, the eight-photograph slider that came back
under the budget that removed it, the scroll film and the studio handshake
band each had a section here. **The headline, the sector slider and the
handshake band are deleted** — see "The rebuild" above. The reasoning that
outlives them: the hero rotated the one thing a visitor already knows about
themselves (their sector). **The scroll film is back**, inside "How it
works" rather than as a section of its own; see the next section for why and
under what budget.

### The old site's look, brought back

The founder compared both live sites: the pre-revamp one (8263b6f) was better
on visuals, motion and ease of understanding, and the rebuild was right on
content. The restoration kept every word, claim, route and type rule of the
rebuild and brought the richness back over it. `test_site_restoration.py`
holds all of it.

- **Illustrations, placed by meaning.** `content/illustrations.js` names
  each drawing and its file (no image path in a page, the photo-slot rule);
  `components/marketing/Illustration.jsx` draws one with an empty `alt`
  (decorative: the text beside it already says what it shows), the box
  reserved on the frame, lazy unless it is a hero, and a `Rise` entrance.
  Home had the four steps (retired with the spine) and "who built it"
  (production, on `/about` now); home has no drawing of its own any more. /for-brands: the hero (city at dusk), the
  shortlist (roster tablet), the guarantees band (door check-in), the
  report (report desk). /for-creators: the hero (profile phone), "Briefs
  that fit" (café shoot), "Getting paid properly" (fees close-up). At 390px
  every drawing stacks above its text at full width (`order-first`).
  `why-planning` fits nothing closely enough and is deliberately unused.
- **A photo slot shows a drawing until a photograph arrives.**
  `fallbackIllustration` on each slot; in production `PhotoSlot` draws it
  full bleed with the headline on a navy band at 92% over its foot, so the
  headline keeps its contrast whatever the drawing does. The dev/preview
  brief is unchanged. The three tinted slots (sign in, sign up, the 404)
  show a drawing in production too (`PLACEHOLDER_ILLUSTRATIONS`). *(Five of
  the six now hold photographs; `home-on-location` is the one still on its
  drawing — see "The slots hold photographs now" under "Image slots".)*
- **Motion that explains, rewired rather than rewritten** — restored from
  8263b6f and #39 in a verbatim commit first, so the next commit's diff is
  exactly what was adapted:
  - *(Retired since: the film and the four illustrated steps were replaced
    by the process spine — see "The process spine" below.)*
    `CampaignFilm` sat in the homepage's "How it works", in the column
    beside the four steps, and **the steps are its track**: the stage is
    sticky in its column and each beat plays while its own step is the one
    being read (measured at 1280, 1440 and 1920). Seven beats, grouped under
    the four steps' names, every word and figure from `HOME.film`.
  - `FeeFlow` on /for-brands draws *our* flow — you, WeAre Creators, the
    creator — and 100% of the agreed fee arriving. **No escrow** (there is
    none) and **no fee figure while `platformFeePercent` is null**. The old
    version's comparison with "35–60%" elsewhere was unsourced and is gone.
  - `PayoutClock` on /for-creators draws approval to paid, a tick a day, over
    `CREATOR_PAYOUT_DAYS`. Its "90 days elsewhere" was unsourced and is gone.
  - *(Retired since: the hero is the slider — see "The two-section home".)*
    **The hero card cycles the four steps** — #39's `HeroDeck` and
    `heroScreens`: one timer, 7000ms dwell (`HOLD_MS`), at most two screens
    painted, pause on hover and focus. The h1 and its drawn word are
    untouched. The screens' words are `HOME.deck` and the deal is `HOME.card`.
  - `Rise` is the old `Reveal` entrance (14px, `--weare-ease`, 70ms stagger)
    on section headings and illustrations only — **in CSS**, the sixth
    primitive, because `Reveal` is framer-motion.
- **The homepage's first paint carries no animation library.** Its LCP is
  the h1. The deck reads the reduced-motion media query itself, `Rise` is
  CSS, the film is a dynamic import (`webpackChunkName: "film"`) fetched when
  "How it works" nears the screen, and the deck's screens are their own
  chunk (`"hero-screens"`) into a frame already the right size. Measured with
  Lighthouse mobile behind gzip, interleaved eight runs each: median LCP
  3481ms against main's 3517ms, CLS 0.0000 in every run. **Measure behind
  gzip**: the plain static server makes Lighthouse's simulation charge raw
  bytes, which exaggerated a 4.8KB gzip difference into 130ms.
- **Bands.** `Band` in `SiteParts.jsx` is the one way a section picks its
  ground: the page ground, the warm tint (`--muted`) or navy (the dark token
  set via `data-surface`). No two neighbours share one — except the last
  section and the navy footer, one pair per page, counted by the test — and
  navy is at most twice a page. Every `Band` carries `track`, so `section_view` names it.
- **Both sides of every step**: each step on home shows a line for the brand
  (`line`) and one for the creator (`creatorLine`), and `/how-it-works`
  redirects to `/#how-it-works`, which `Home` scrolls to on arrival.
- **Reduced motion** shows every one of these at its final state: no
  auto-advance, the film in its stepped form, no rise, the bars full.
  Verified in a browser: zero running animations on all three pages.
- **Word budgets moved by exactly what was added**: home 430 (416 used),
  /for-brands 670 (651). Drawn product UI still does not count.

### The process spine

Home's section 02, "How it works", is `components/marketing/ProcessSpine.jsx`:
a navy band with a 1px spine, five numbered steps a side switched between
brands and creators, and the feature row of six product features (the
before/after strip and the three AI cards went to the hero slider). Every word
is `HOME.processSpine`; each mockup is a `process/StepCard*.jsx` drawn from
the step's `card`, which counts as drawn product UI, not budget.

- **No layout reads on scroll.** The active step is the one crossing the
  viewport's centre line, found by an IntersectionObserver with a
  `-50% 0px -50% 0px` root margin. The spine's fill is one rAF per scroll
  (listener attached only while the section is near): one rect read, one
  `scaleY` write. Steps are `memo`ised, so an active change re-renders two.
- **The dimming is on the words and the card, never the step.** On the `li`
  it made the node translucent and the spine showed through it.
- **The switch writes `#brands` / `#creators` with `replaceState`**, so
  `/#creators` deep-links to the creators' steps; `#how-it-works` is still the
  section's anchor.
- Every claim on it is held by `test_the_spine_claims_only_what_the_product_does`
  — the payout window, the revision cap, contact hiding, barter opt-in, and
  "we shortlist" because every brand brief is ours to run.
- **Navy once on home, and it sits on the navy footer.** The AI section and
  the promise band are gone, so no switch can make two navy sections touch;
  the spine-to-footer pair is the deliberate exception, divided by the beam
  footer's accent rule.

### Measured, not assumed

Lighthouse 12 mobile on home (simulated 4× CPU, slow 4G), against the old
Landing on the same static server, median of three:

| | Score | LCP | CLS | TBT | FCP |
| --- | --- | --- | --- | --- | --- |
| Before | 49 | 8.1s | 0.185 | 208ms | 4.67s |
| After | 76 | 5.9s | 0.000 | 156ms | 1.65s |

The CLS took two fixes, both in the font fallbacks (see "The public site's
own foundations"): the display fallback matched at the phone's optical size,
and an italic half for it.

### The marketing chrome

`MarketingNavbar` and `MarketingFooter` are **variants, not edits**. The shared
`Navbar` is on nineteen surfaces — every dashboard, the console, the manager
screens, onboarding — where it carries role links, the bell and the avatar
menu; the shared `Footer` stays on Legal, Campaigns and CampaignDetail. Neither
was touched.

The marketing bar takes no session: it has one audience, and a second mode is
how a variant drifts back into being the component it was created to avoid
editing. Logged out it carries the four pages, Sign in, Join, and the studio
endorsement. `lib/siteNav.js` holds `MARKETING_LINKS` and `FOOTER_COLUMNS`; the
shared navbar keeps its own copy of the four links because editing it was out
of scope, and a drift test compares the two.

### The shared furniture

`components/marketing/SiteParts.jsx` — `Wrap`, `Label`, `SectionRule`,
`SectionHead`, `Cta` (a `<Link>`, an external `<a>` or a hash, always with
`data-cta` so the analytics gate classifies it), `PromiseBand` (the one navy
band), `PhotoBand`, `Card`, `CardRow`, `CompareTable` (a table from `md`, two
cards below it), `Faq` (native `<details>`) and `Closing`. Layout only —
every word arrives as a prop from the content module. `siteMocks.jsx` holds
the drawn product cards (`DealCard`, `ShortlistCard`, `ReportCard`,
`BriefCard`, `RecordCard`) and `ComparisonBand.jsx` the swap.
`Sections.jsx` is now just the page shell (`MarketingPage`) and the
`Eyebrow` the unmounted components still import.

### Image slots

Every page has deliberate placements — hero, alternating text-and-image
sections, proof areas — and **nothing on the marketing site fetches a third
party**. The hero hotlinked four stock photographs and the auth screens one
each; a test now walks every source file for `images.unsplash.com`.

`components/marketing/PlaceholderImage.jsx` is the slot: a tint from the warm
palette with the site's grain over it, in a container that already occupies the
space the photograph will.

- **The ratio is on the container, never on the `<img>`** — the whole point is
  that filling the slot moves nothing. `fill` drops the ratio for a slot whose
  height something else decided, such as a section background.
- **The grain is the overlay variant, never `.grain-surface`.** This element
  sets `background-image` for the gradient and the surface variant would set it
  too; one of the two silently wins. Same rule the design foundations state.
- **Every slot carries a brief** — a sentence somebody could hand to a
  photographer — as a `PLACEHOLDER IMAGE:` comment in the source and, in
  development and on a Vercel preview only, as `data-placeholder` on the
  element. The text lives in `PLACEHOLDER_BRIEFS` in `content/photoSlots.js`
  under the inline `SHOW_BRIEFS` guard and the page names a `slot` id; it was
  a literal `note` prop at each call site and shipped in every production
  bundle. A test fails any `PlaceholderImage` given a literal note.
- The tint's hue is derived from the note, in a 14°–40° band around ember, so
  neighbouring slots differ without any of them leaving the palette.

#### The slots hold photographs now

Five of the six slots carry a photograph: the two audience-page bands
(`brands-full-room`, `creators-on-shoot` in `PHOTO_SLOTS`) and the three
tinted slots (`auth-login`, `auth-signup`, `not-found` in
`PLACEHOLDER_PHOTOS`). **`home-on-location` is still its drawing** — its
photograph did not arrive with the others — and is already sized 2400×1600,
the 3:2 frame slide C draws it in, so wiring it later is the same one entry.

- **The files live in `frontend/public/img/photos/`** as
  `<slot>-<width>.webp`, two widths each: **1200 and 2400** for landscape,
  **900 and 1800** for the two portrait asides. **Budgets: 140 KB for the
  small one, 350 KB for the large one**, every file, held by
  `test_site_photos.py`. The current set is 38–151 KB, all at quality 78.
- **`frontend/scripts/prepare-photos.mjs` is how a replacement goes in**
  (`npm run photos` from `frontend/`): drop the original into
  `public/img/photos/_incoming/` named after its slot, run it, copy the
  `src`/`srcSet` lines it prints into `content/photoSlots.js` and write the
  `alt`. It crops to the slot's exact ratio (whole multiples, so 1800×2400
  and never 1800×2401), steps around the corner mark generated images carry
  (a bottom-right box of `max(150px, 12% of the short side)` the crop never
  covers, re-scored afterwards), exports both widths stepping the quality
  down from 78 until each is inside its budget, writes no metadata (sharp
  adds none unless asked, and nothing asks), and deletes `_incoming/` —
  which `.gitignore` also covers, so an original is never committed. sharp
  is a pinned devDependency; the backend CI job has no node modules, so the
  test evaluates the script's crop maths with the import stubbed out.
- **A source narrower than the large width is upsampled and says so.** These
  originals were 2000px, so every large file is upsampled ~1.3×. The `2400w`
  descriptor has to be true of the file — the test reads widths out of the
  WebP header, not the filename — and a sharper original replaces it with no
  other change.
- **`srcSet` plus a `sizes` the caller states**, because only the caller knows
  the frame: a band is `100vw`, slide C is `(min-width: 1024px) 540px, 100vw`,
  the auth asides `50vw`, the 404 `(min-width: 768px) 50vw, 100vw`. `PhotoSlot`
  takes `sizes`; `PlaceholderImage` reads its slot's `PLACEHOLDER_PHOTOS`
  entry and takes `sizes` too. Measured: a phone takes the 1200 file and a
  laptop at 2× the 2400.
- **Photograph, then drawing, then tint**, in `PlaceholderImage`: a photograph
  wins in every environment, the way `src` does on a `PhotoSlot`; the drawing
  is production-only and the brief is development-only, both as before.
- **Lazy except in the first screen.** The bands and slide C are lazy. The
  404's picture is eager — beside the links from `md`, its top half on screen
  at 390×844. The auth asides are `eager={wide}`: they are the first thing on
  screen from `md` and `hidden` below it, and **an eager image inside
  `display: none` is still fetched**, so lazy is the only way a phone does not
  download a picture it never draws. Measured: zero photo requests on
  `/login` and `/signup` at 390.
- **The auth asides' text has its own ground.** The 12px red eyebrow needs
  4.5:1 and red on the navy itself is ~4.9:1, so no amount of photograph may
  show through behind it. Over the photographs, under the existing gradient
  alone, it read 2.7–3.0:1 (and 2.4–2.9:1 over the drawings on main — this was
  never AA). Raising the whole gradient far enough blacks out the middle of
  the picture, so the gradient and the `opacity-60` stay and the text block
  carries `auth-aside-scrim`: solid navy under the text and a 10rem fade above
  it, **anchored to the text rather than to the aside**, because the headline
  wraps to more lines on a narrow aside and a fixed height leaves the eyebrow
  on the picture there. Measured 4.9:1 eyebrow and 16.3:1 headline at
  768–1920 on both pages.
- **The alt is one plain sentence and names nobody** — no capital after the
  first word, none of the names the repo knows to be real (the confirmed
  clients, the partners, the seed's businesses).
- **The double request you will see locally is not real.** Against the
  zero-latency static server with no cache headers, each eager photo shows
  two requests: React 19 builds the `<img>` in a concurrent render, Chrome
  starts the fetch, and `commitHostMount` re-assigns `src` after insertion. On
  a 4G profile it is one request at both widths; checked before deciding the
  eager ones were worth keeping (they land the aside ~70ms sooner than lazy).

### The navbar, and the 404

Logged out, the bar carries the four pages — For brands, For creators, How it
works, Why WeAre Creators — plus Log in and **Sign up**. The button said "Sign
up as a creator" until the site started addressing two audiences by name beside
it; `/signup` carries a role picker and defaults to creator, so nobody loses a
step.

**Two of those are register fixes rather than renames.** "Why WeAre" reads as a
phrase somebody stopped typing — the product is WeAre Creators, and the nav is
the one place the name is stated rather than assumed. And "Join" sat beside
"Log in" as the shorter, more casual half of a pair, which is how a bar reads
as unfinished; "Sign up" is the same word count as its neighbour and the same
register. The admin bar's "Queue" went the same way, to "Action queue" — the
console's own sidebar had called it that since it was built, so the nav was a
second vocabulary for one screen, and "Queue" alone names the data structure
rather than the job. One
`MARKETING_LINKS` list feeds the desktop bar and the mobile sheet, because the
sheet is the only navigation below `md` and anything missing there is
unreachable on a phone. Signed-in users keep their role navigation; the
marketing strip renders only when nobody is signed in.

`pages/NotFound.jsx` replaced `<Navigate to="/" replace />`. A mistyped URL, a
link from an old post and a brief that has since closed all landed silently on
the front page, which is indistinguishable from the link having worked. It says
what happened, offers three ways on, and keeps the footer.

### The footer

There wasn't one. Every marketing page ended at its closing CTA, so the only
way to reach terms, privacy or a human was to already know the URL — and a
consent checkbox pointing at pages nothing links to is a consent record that is
hard to defend.

`components/Footer.jsx`, and **`lib/siteNav.js` is the one link list**,
mirrored by `FOOTER_COLUMNS` in `server.py` with a drift test — the same
arrangement `followerTiers.js` and `shootWindows.js` use, for the same reason:
two copies is how a footer advertises a page that moved. The backend's copy is
no longer a second renderer; it is what **builds the sitemap**, alongside
`MARKETING_PATHS`, so a page added to the site cannot quietly be left out of
either. `FooterLink` picks `<a>` over `<Link>` on `link.external`, which today
marks only the mailto — the audience pages were marked too while the backend
rendered them.

`/about` is linked here and nowhere else in the chrome — under Company,
mirrored in `server.py` — because it is the studio's story rather than the
product's argument.

Four columns now rather than three: "Why WeAre Creators" and "How it works"
used to be the audience pages under borrowed names, because those were the only two pages
that existed. Each is its own page, and the audience columns point at the
audience pages.

It is on **every page a signed-out person can land on** — Landing, Legal,
Campaigns, CampaignDetail, the four marketing pages and the 404. Deliberately not the admin
console, the manager screens or the dashboards: those are dense working
surfaces under a sticky header, and a marketing footer under a data table is
noise rather than navigation. The OTP screens are the other exception — one
focused task, and `Signup` already links both documents inline, at the moment
consent is actually recorded.

The copyright names **WeAre Studios**, linked, and **that overrides a note
that argued the other way**. The line said "WeAre Monk" on the reasoning that
who owns the thing is a fact rather than a copy decision, so it was carried
over verbatim rather than re-branded to match the product name. That reasoning
was sound and it was never the codebase's to settle: the entity in a copyright
line belongs to the owner, and the owner asked for WeAre Studios directly. The
year is still read at render.

**It also absorbed the studio credit.** `StudioEndorsement` rendered "A WeAre
Studios offering" in seven places — beside both nav logos, in both mobile
sheets, in both footers and at the foot of the closing band — and the
component is deleted. A relationship stated once is a statement; stated seven
times down a page it is furniture, and the copyright is where ownership is
already being named. `lib/studio.js` stays, because `STUDIO_NAME` and
`STUDIO_URL` are what the line links with, and **an unset `STUDIO_URL` still
renders the name as text**: the environment holds it because the studio's
address is not ours to hardcode, and an `<a href="">` is a link that reloads
the page.

#### The beam footer

`MarketingFooter` is built on `components/ui/beam-wordmark-footer.jsx`, a
generic port of a 21st.dev component (credited in its header, never on
screen). **The marketing footer has no wordmark.** The giant cropped "WeAre"
under the columns is gone — the logo in the lead already names the site — so
what is left is the navy ground, the beam and glow, the 1px accent rule, the
columns, the contact lines and the copyright, on an ordinary bottom padding
(`data-word="false"`). The component's `word` is optional: absent or blank,
there is no wordmark block and no visually hidden label, and the fit effect
returns before it touches the DOM — no ResizeObserver, no `fonts.ready`, no
canvas read. It cost 371px of page at 1440 and 112 at 390. Two rules in it
are load-bearing:

- **The loop moves layers and never repaints.** The original wrote the beam's
  position into CSS variables every frame, moving gradient stops inside a
  blurred backdrop and every letter — measured at ~100ms of main thread per
  frame. The beam, the pointer glow and the rule's highlight are now static
  paintings moved by `transform`/`opacity`, and the letters are a static fill
  blended with `mix-blend-mode: screen`: zero long tasks on screen, idle or
  under the pointer, at 4× CPU throttle. Reduced motion draws it once; the
  loop stops offscreen and in a hidden tab.
- **The fit's measuring element has `transition-property: none`** — which
  matters only for a caller that passes a `word`; nothing on this site does
  now. The reduced-motion backstop in `index.css` gives everything a 0.01ms duration,
  so with the default `transition-property: all` the font size set for the
  100px measurement *transitioned*, the synchronous read returned the old
  width, and the wordmark re-fitted for ever.

The palette is brand tokens and every tint is `color-mix`, because the colour
sweeps refuse a literal anywhere under `src/`. A caller that does pass a word
should give it a face by class (`wordClassName`), so `"WONK" 1` stays defined
once in `index.css`. The footer
reports its own clicks (`cta_click` with `location: "footer"`) and carries
`data-track-self` so `AnalyticsGate` does not count the same press twice.

### Writing in

`/contact` and `POST /public/contact` — a public, unauthenticated write, and
the second one in the product. The creator survey is the precedent and most of
the shape is carried over from it, but **the two differ in the one way that
decides everything else: an enquiry has a name on it.**

- **It is audited; the survey is not.** That is not an inconsistency. `audit()`
  has an actor field, and a line naming who submitted is precisely what an
  anonymous survey must not have. An enquiry carries a name and a number
  somebody will be rung back on, so it is logged like every other write, under
  `_SYSTEM_ACTOR` — named rather than blank, so a system-written line does not
  read as a gap.
- **Its own rate bucket.** `_CONTACT_RATE`, never `_SURVEY_RATE`: sharing one
  dict would let somebody filling in a contact form throttle a survey
  respondent on the same office NAT. Three an hour and ten a day, lower than
  the survey's, because a contact form is filled in once.
- **The address is a dict key and never a column.** In memory, forgotten on
  restart, and a missing address is allowed through — refusing would turn a
  proxy configuration into a wall in front of the form. The next person here
  will reach for storing it; the answer is a smaller window, not a stored
  address. Nothing derived from the request is written at all.
- **A PAN or an Aadhaar in free text is refused, not stripped**, through
  `_survey_id_refusal` rather than a second copy of it. A contact box is
  exactly where somebody pastes one, and silently removing it would store a
  sanitised message while they believe they sent the number.
- `_contact_refusal` **returns the sentence rather than raising**, the
  `_scheduling_refusal` shape, so the form can show one beside the field it is
  about without a code table in between. The phone check is shaped like
  `validatePhone`, which the form itself uses — the one place that knows what
  an Indian mobile looks like stays one place, and it names three distinct
  problems rather than answering all of them with "invalid".
- **A honeypot and a clock, no CAPTCHA.** A CAPTCHA taxes every real person to
  inconvenience a script, on a form whose whole job is to be easy. Both
  failures are reported to the sender as success, because a script that learns
  which check caught it is a script that gets past the next one.
- **The confirmation keeps the message on screen.** Clearing the form back to
  empty reads as the submission having vanished, which is the one thing a
  confirmation has to rule out.
- Every admin is told, directly rather than through `notify_weare_team`: an
  enquiry is attached to no brand and no campaign, so there is nobody narrower
  to tell. `GET /admin/contact-enquiries` and the `enquiries` console section
  are **admin-only, not `CONSOLE_ROLES`**, for the reason the survey is —
  there is nothing for a scoped console to be scoped *to*, so narrowing it
  returns an empty list rather than a smaller one.

**Retention is 24 months** (`RETENTION_DAYS["contact_enquiries"]`), and the
period is a housekeeping decision rather than a legal one: long enough that a
conversation picked up months later still has its first message, short enough
that a form filled in once does not become a permanent record of somebody's
number. `Legal.jsx` names what an enquiry holds and quotes the period, as it
does for every other store — if the two disagree, that page is the lie.

**The open question is flagged, not answered.** An enquiry is attached to no
account, so the erasure flow at `/account/deletion-requests` cannot reach it —
that flow starts from a signed-in user. Whether an erasure request from
somebody who never had an account must be honoured for these rows, and through
what channel, is in the `NEEDS A LAWYER` block. The page tells people to write
in and ask, which is a process rather than a legal position.

### Terms and privacy

`pages/Legal.jsx`, and the rule is that they describe **what the product
actually does**, checked against the code rather than against a list somebody
typed. A privacy page that describes a data flow we removed is worse than a
placeholder, because somebody reads it and believes it — and that is not
hypothetical: this page said, months after it stopped being true, that a brand
received a creator's contact details on acceptance, which is the strongest
promise the product now makes, described backwards.

`test_legal_pages.py` walks the classes of data the product really handles and
fails if the page does not name them: the WhatsApp number, the delivery address
*and* the map pin as two different things, the business documents and what is
inside them, Instagram as official-API-and-read-only with an encrypted token,
UPI and PAN, and the records a collaboration leaves — including the draft,
which is content that is not public yet. The terms carry the draft gate, the
24-hour slot window, `execution_owner`, invite-only briefs, barter, and
re-review after a material profile edit. "Vets"/"vetted" are banned in the copy
too, not just in the code.

**What needs a lawyer is flagged, never invented.** A `NEEDS A LAWYER` block in
the file header lists the DPDP Act 2023 duties, retention periods, how long
business documents may be held after a decision, unpublished drafts, whether a
coordinate is sensitive personal data, content licensing and Meta's platform
terms. A test keeps that block present — deleting it is how "this needs review"
quietly becomes "this looks finished".

### The shareable page

`GET /c/{id}` — a public brief, outside the `/api` prefix, no account needed.

**Server-rendered by the backend, deliberately.** The app is a static SPA and
the crawlers that build a WhatsApp or Instagram preview do not run JavaScript,
so Open Graph tags injected by React are tags no crawler ever sees. It is the
page a *person* lands on too, not a crawler-only shim that redirects — one page,
so what the preview promised is what opens.

- Only live briefs from **verified** brands, the same rule as the shop window:
  an unverified brand can post and be seen by verified creators in-app, but is
  not promoted to the open internet under our name. Everything else 404s,
  including a malformed id.
- Every field is `html_escape`d — a campaign title is brand-supplied text on a
  public page — and barter never renders as a rupee figure.
- `PUBLIC_SHARE_BASE_URL` sets the origin links are built from, defaulting to
  the frontend's. **Vercel must proxy `/c/*` to the backend** or a shared link
  opens the SPA and previews as the generic site card; see PREVIEW.md.
- **It carries the whole brief** a signed-in creator reads before applying:
  pay or barter terms, travel, dates in IST, hours, deliverables, checklist,
  disclosure, usage, draft review and revisions. An empty field drops its row.
  Left off on purpose: the venue's street address, on-site contact, total
  budget, and `brand_assets` links (the page says they are there after sign-in).
  A barter brief carries no payment promise.
- **The people who run a campaign copy the link from `ShareLink`**, on the
  admin campaign page and the brand's applicant board, with `ShareButton` on
  the brand's rows and the console's peek. `lib/shareLink.js` mirrors the
  route's conditions, so a link is only offered while the page answers, and
  says why otherwise. `test_share_link.py` holds both halves.
- **`ShareLink` is a button on every campaign, whatever its state**, opening a
  small window with the link and Copy beside it. WeAre asked for that over a
  full-width panel. A link that does not open yet shows with Copy off and the
  reason; hiding it on a draft read as the feature missing.
- `ShareButton` uses `navigator.share` where it exists — on a phone that is
  WhatsApp and Instagram in one tap — and copies otherwise. Dismissing the sheet
  rejects with `AbortError` and must not raise a toast: that is a decision, not
  a failure. It `stopPropagation`s because the card it sits on is a link.
- `og:image` is the brief's **own cover**, absolute, with the site card as the
  fallback — a link that previews the same as every other link is a link nobody
  taps. `_absolute_media_url` builds it against `request.base_url`, the backend,
  which is the host that mounts `/uploads`; `_share_base()` would be wrong, as
  only `/c/*` is proxied to the frontend. The declared `og:image:width/height`
  are emitted **only for the site card**, whose size we know — a wrong one is
  worse than none, because some crawlers lay the card out from it.

## The landing page matrix

`/influencer-marketing/{slug}` — four shapes off one route, server-rendered by
the backend like `/work`, and for `/work`'s reason: these are written to be
**found** by search rather than sent, and a crawler that runs no JavaScript
cannot read a React route.

- `india` — the national hub
- `mumbai` — a city
- `food-drink-india` — a sector, nationally
- `food-drink-mumbai` — a sector in a city

**Generated from live supply, never from the enums, and that is the whole
design.** Eight sectors times twenty cities plus the hubs is 189 URLs that are
trivial to emit and would be a lie on most of them. A page saying "fashion
creators in Guwahati" is a page a brand lands on, posts a brief from, and
waits — and then the campaign fee comes back under `REFUND_POLICY_TERMS`,
because we advertised as fillable a brief we could not fill. **The gate is the
product promise, not an SEO preference**, which is why the reasoning is in the
module docstring and a test reads it: nobody should later "fix" this by
generating all 189.

- A **city** page exists once that city has `CITY_PAGE_MIN_CREATORS` (15)
  verified creators; a **sector × city** page needs `SECTOR_PAGE_MIN_CREATORS`
  (5) in that sector *and* the city over its own floor — both, because a
  sector can clear five in a city we cannot staff for anything else. Stored
  and admin-editable, and **1 is the floor on the floor**: zero would generate
  every combination, the one thing this gate exists to prevent.
- **Counted per request**, so a page that loses its supply stops being
  generated and leaves the sitemap with nothing to remember to remove.
  `_landing_pages_from` is the one decider, shared by the route and the
  sitemap, so a URL cannot be advertised to a crawler and then refused when it
  follows it.
- `SEO_SECTOR_SLUGS` and `SEO_CITY_SLUGS` are **derived** from
  `CATEGORY_LABELS` and `INDIAN_CITIES`. No third list of either — the drift
  `lib/categories.js` exists to prevent.
- **The parser matches the longest sector prefix.** Both vocabularies contain
  hyphens, so splitting on the first one reads `real-estate-mumbai` as the
  sector "real" in the city "estate-mumbai". Both lists are closed, so longest
  sector then a known city is unambiguous. `_landing_slug_for` is the inverse,
  so a link and the route it points at cannot disagree.
- Each page carries a **unique title and meta description** naming the sector
  and the place — structural rather than checked, since the (sector, place)
  pair *is* the URL — one H1, the counted supply for that cut, what a campaign
  in that sector looks like, both commercial terms, published case studies
  through `_public_case_study` (never a second projection), and internal links
  to the national hub, the city hub and sibling sectors. **A link is only ever
  offered to a page the supply currently justifies**, because a cross-link to
  a 404 is worse than no cross-link.
- JSON-LD is one `@graph` with a `Service` whose `areaServed` comes from the
  real cut, plus a `FAQPage`. **Every FAQ answer is on the page** — markup
  whose questions are not is a claim the page does not make, which Google
  treats as a violation and a reader as bait. A test asserts both halves.
- **These pages are not held to the five marketing pages' word budgets.** They
  are search surfaces and need depth. Every claim on them is still checkable.

**The sectors are this product's own vocabulary, which is a deliberate
departure from the brief.** The brief asked for regulated-sector pages for
finance (SEBI), healthcare (the Drugs & Magic Remedies Act and the NMC code),
education (ASCI claims) and alcohol (surrogate only). **None of those four is
in `CATEGORY_LITERAL`**, so a page offering one could never match a real
campaign, a real case study or a real creator — exactly the drift the
case-study vocabulary note records, and a second category list besides. The
substance was kept where it genuinely applies to a sector we run:
`SECTOR_RULES` puts surrogate advertising under `hospitality` and `fnb`, the
Drugs & Magic Remedies Act and health claims under `wellness`, RERA
registration numbers under `real_estate`, and claim substantiation under the
rest. A `NEEDS A LAWYER` block above it names what review is still owed. If
the operation starts running finance campaigns, `CATEGORY_LITERAL` moves and
this moves with it.

### The deploy arrangement: everything behind one origin

`frontend/vercel.json` rewrote `/sitemap.xml`, `/work`, `/work/:slug`,
`/c/:id` and `/brands/:id` to `/index.html` — which is what the catch-all
below them already does, so every server-rendered page was served as the SPA
and a crawler asking for the sitemap got the React shell.

The first fix was `PUBLIC_SHARE_BASE_URL` — point every generated link
straight at the backend — on a reason that is a property of the platform
rather than a preference: **Vercel parses `vercel.json` at deploy time, before
the build runs**, so a rewrite destination cannot come from an environment
variable and has to be a literal hostname committed to the repository.

**That was reversed in December 2026, and the reasoning is what chose the
replacement.** `frontend/api/[...path].js` is a Vercel function that forwards
`/api/*` and the seven public paths to `BACKEND_ORIGIN`, read from the
environment **at runtime** — which is precisely what a rewrite destination
cannot do, so the deploy-time fact is why this is a function rather than a
config line. The address is then in neither the repository nor the browser.
Two costs of the old arrangement turned out to be larger than the committed
hostname it avoided:

- **The auth cookie is `SameSite=None; Secure`.** With the API on another host
  it is a third-party cookie and Safari discards those silently, so an iPhone
  creator signed in and was signed straight out with nothing on screen saying
  why. Forwarding makes it first-party and **no backend change was needed**.
- **`/c/{id}` is the link we send creators on WhatsApp.** Pointed at the site
  origin with the rewrites inert it fell through to the catch-all and opened
  the SPA, which has no route for it — so the shared link showed the designed
  404. That is the first thing a creator sees, so nothing downstream of it
  mattered.

- **Three settings and no more**: `BACKEND_ORIGIN` on Vercel,
  `REACT_APP_BACKEND_URL` **unset** there (it is baked into the bundle, so a
  value publishes the address and makes every call cross-site — blank reads as
  same-origin in `lib/api.js`, where it used to interpolate as the string
  `"undefined"`), and `CORS_ORIGINS` on the backend set to the site's origin.
  `_share_base()` falls back to the first `CORS_ORIGINS` entry, so that one
  variable is what every generated link and every "Sign up to apply" button is
  built from. `PUBLIC_SHARE_BASE_URL` stays unset and is the documented
  fallback if the forwarder is ever removed.
- **`MAX_UPLOAD_MB` defaults to 4 because of this.** A Vercel function refuses
  a request body over 4.5 MB, at the edge, before the app sees it — and the
  browser's pre-flight check reads the server's number, so at 5 it told a
  brand a scan was fine and the upload died with a 413 nothing here raised.
- **`Set-Cookie` is forwarded through `getSetCookie()`**, not the ordinary
  header iteration, which joins repeats with a comma and so sets no cookie at
  all. The body is forwarded unparsed (`bodyParser: false`) or every upload
  becomes a JSON error. `host` is dropped and `x-forwarded-host` sent, or the
  backend builds absolute links against the wrong name.
- **The destination is now asserted, not just the source.**
  `test_marketing_pages.py` checked that every server-rendered path had a
  rewrite and sat above the catch-all, and both passed for years while the
  destinations were `/index.html` — the file could not tell an inert rewrite
  from a working one. `test_vercel_proxy.py` pins the destinations, that the
  `__path` marker the function reads is the one the rewrites write, that no
  literal hostname is committed to either file, and the upload ceiling.
- **A dynamic filename was the wrong half to lean on, and the preview said so
  rather than a test.** It was `api/[...path].js` reading `req.query.path`:
  outside Next.js Vercel generates a route for that name matching a **single**
  segment, so a rewrite into a deeper `/api/...` path answered with Vercel's
  own `404 NOT_FOUND` before any code ran — and `req.query.path` was not
  populated either, so `/api/health` forwarded as a bare `/api/` and came back
  as the backend's generic `Not Found`. Two failures that look like a backend
  fault and are a routing one. Now **every route in is an explicit rewrite**
  (the seven pages plus `/api/:path*`), the path travels in a `__path` query
  parameter the function strips, the file is flat (`api/index.js`) and
  **declared under `functions`** so a build that cannot find it fails loudly
  instead of deploying a site with no API. The path builder is `export`ed and
  **driven in node** over deep paths and a query string beside the marker,
  because every structural assertion in that file passed while the forwarded
  URL was wrong — the `_refuse_if_disputed` lesson, in another file.
- **Then the rewrite rewrote itself, which is the same lesson a third time.**
  Every destination is `/api` with a query, and the API source was
  `/api/:path*` — `*` allows zero segments, so a bare `/api` matched it. Each
  forwarded request was rewritten again, the marker was rebuilt empty, and the
  backend was asked for `/api` whatever the browser wanted: `/api/health`,
  `GET /api/auth/login` (which would be a 405 if it arrived) and `/c/{id}` all
  answered with one generic `{"detail":"Not Found"}` — a backend's own 404,
  which is why it read as a backend fault for two deploys. `:path+` requires a
  segment. **The catch-all had the same hole**: `(?!api/)` does not exclude
  `/api`, so once the API rule stopped matching, the second pass served the
  SPA instead; it is `(?!api)` now. `test_no_rewrite_destination_is_itself_
  rewritten` matches every destination against every source the way
  path-to-regexp 6 does — measured in node before it was written, `*` matches
  `/api` and `+` does not — and both spellings are break-tested.
- **Every capture is named `__path`, the same as the marker, and that is a
  fix rather than untidiness.** Vercel appends a source's captured groups to
  the destination's query, so with the captures named `:id`, `:slug` and
  `:path` the backend was asked for `/api/health` **with `?path=health` on
  it** — a parameter nobody sent, forwarded to every route, visible only
  because of the header below. Deleting it by name alone would be a second
  bug: `id` and `path` are ordinary parameters a real caller may send. One
  name means one `delete` takes the marker and the leak together, and the two
  are told apart by the marker's leading slash rather than by the order
  Vercel wrote them in.
- **Only the scheme and host of `BACKEND_ORIGIN` are used**, through
  `new URL(...).origin` after trimming spaces and quotes, because the field is
  typed by a person and the two spellings it attracts are a trailing slash and
  a path such as `/api` — written by somebody reasoning that the API lives
  there. Either is appended to a path that already carries it, so the backend
  is asked for `/api/api/health` and answers with its own generic 404: the
  forwarder looks broken and the value looks right, which is indistinguishable
  from the wrong host, a backend that is down, or a routing fault. A value
  with no scheme is read as `https://`; an unusable one leaves the origin
  empty so the function's own refusal says the variable is not set, rather
  than forwarding somewhere unintended. Driven in node, like the path builder,
  because every structural assertion in that file passed while the value was
  wrong.
- **`x-weare-forwarded-path` on every response, set before the
  `BACKEND_ORIGIN` check.** The path asked for was the one fact nobody had,
  and it cost two deploys of guessing; the header carries the path and never
  the address, and setting it first means a preview with no address still
  reports the routing. The one reader stays `req.url` — the guard against
  reading Vercel's own route parameters is unchanged, and a `req.query`
  fallback was written and then dropped for being a second source of truth
  nothing had asked for.
- **The modifier belongs to the source and the name belongs to the
  destination.** `:path+` in the source says one segment or more; the
  destination substitutes the capture by name and the `+` is then a literal
  `+` in a query value, which form decoding reads as a **space** — so the
  first thing the header reported was `/api/health `, a route the backend has
  never had. The destination is `:path`; a test refuses a `+` anywhere in a
  destination's query, and the function trims as the belt.
- `robots.txt` names the **site** origin for the sitemap now, which the
  forwarder makes correct and which was the broken shape before. It is still a
  static file no variable can template, so the comment above the line says so
  — and `test_robots_txt_names_the_site_origin_for_the_sitemap` was inverted
  with the decision rather than deleted.

`setupProxy.js` still carries the seven paths so `docker compose up` behaves
like the deployed site. It does not exist in a production build, so it cannot
mask a missing rewrite.

### Coming back to the brief you were sent

A creator opens a campaign link on WhatsApp, signs up, and ends up in the
profile builder with no sign of what they had been looking at. The link did
its job right up to the moment somebody acted on it.

- **`lib/nextPath.js` is the one reader and the one writer.** The destination
  has to survive three hops — the server-rendered `/c/{id}` page, the sign-up
  screen, the builder — and two of those are full page loads, so router state
  cannot carry it and a query parameter does.
- **It is validated as an internal path, not merely read.** A `next` handed to
  `navigate()` is an open redirect, and the one place a crafted link would be
  clicked is the one place creators have been told to expect a link from us.
  A scheme, `//host`, a backslash (some browsers normalise it to `/`, so
  `/\evil.example` *is* protocol-relative by the time it is followed) and a
  control character are all refused, each by name in `nextPath.test.js`.
- **`ProtectedRoute` carries where they were going.** It redirected to a bare
  `/login`, which made `Login`'s own `location.state?.from` dead code — so
  every signed-out visitor was dropped on their dashboard having lost the page
  they asked for.
- **Sign-up carries it into the builder rather than following it.** A
  brand-new creator cannot pitch yet, so landing them back on the brief would
  be a page telling them to go somewhere else; the builder sends them on when
  they submit for review, where the brief already explains that a pitch is
  held until we have approved them.
- The share page's **own** buttons carry it (`/signup?role=creator&next=…`),
  which is the hop that matters most, because that one is a different origin
  and a cold page load.

## A picture on the brief, a mark on the brand

`cover_image_url` on a campaign and `logo_url` on a brand profile. Before them
every listing was the same grey rectangle, which is the strongest argument
against reading any of them.

- **The value is a path we issued.** Both are set by uploading a file to their
  own route — `POST`/`DELETE /brand/campaigns/{id}/cover` and
  `/brand/profile/logo` — never by a field on an edit payload, so there is no
  way to point a campaign at somebody else's server. Both go through
  `_replace_image` → `_store_upload`, the same function the creator's profile
  photo uses: the type comes from the leading bytes, the stored name is ours and
  random, the ceiling is enforced while streaming.
- They land in `UPLOAD_DIR`, which is `app.mount`ed — the exact opposite of the
  brand's verification documents. A cover is meant to be seen by strangers.
- `_replace_image` writes the new file, points the record at it, and **only then**
  deletes the old one. The other order leaves a record pointing at nothing when
  the write fails, and a broken image is worse than an out-of-date one.
- The cover is the brand's **or an admin's**, via `_own_campaign_or_404`, and
  audited both ways. It is deliberately **not** behind `_verified_brand_or_403`:
  a cover on a draft reaches nobody, and publish already has the gate.
- Neither is behind verification, and the logo is **not locked when a brand is
  verified** — it is how a business is recognised, not evidence of who it is.
- `ACCEPTED_IMAGE_MIMES` is derived from `_IMAGE_SIGNATURES` for the same reason
  `ACCEPTED_DOCUMENT_MIMES` is, and rides on `GET /brand/profile` as
  `uploads.accepted_image_mime_types` / `max_image_bytes`, so the browser
  pre-check uses the server's numbers rather than a copy that drifts.

`components/ImageUploadField.jsx` is the one control for both, in two modes: it
uploads on pick when given an `endpoint`, and holds the `File` behind an object
URL when not — because a cover has to be pickable on a brief that does not exist
yet. `PostCampaign` sends the held file the moment the campaign is created, and
if *that* fails it says so and keeps the brief; losing a filled-in form over a
picture would be the wrong trade.

### No picture is a state, not a hole

`CampaignCover` draws either the image or a generated fallback — the brand's
initial on a tint derived from the campaign's id — inside an `aspect-[16/9]`
container. `BrandAvatar` is the same idea at avatar size, and mirrors
`CreatorAvatar` exactly: the two appear on the same screens, so two fallback
treatments there would read as two kinds of account. A logo is `object-contain`
where a photo is `object-cover`, because cropping a mark to fill a square cuts
it in half.

- `_cover_hue` and `coverHue` in `frontend/src/lib/cover.js` **must agree** —
  the card in the app and the server-rendered share page of the same brief are
  the same colour. Both are FNV-1a; the first version summed character codes and
  was measured to be useless, putting ids that differ in their last byte (which
  is what consecutive ObjectIds are) two degrees apart.
- **The ratio is on the container, never on the `<img>`**, so an image that
  never arrives still occupies the space it claimed.
- **The generated branch carries no `.media-frame`.** Both it and the gradient
  set `background-image` and one would silently win — the same rule the design
  foundations state for grain.
- On CampaignDetail the cover sits **below** the title and the share row, not
  above them: a 16:9 band at the column's width pushes the eyebrow, the title
  and the brand off a phone screen, and those are what a creator is deciding on.
- Every skeleton standing in for a card or a detail page reserves the same box:
  `CardSkeleton({cover})`, `DetailPageSkeleton({cover})` and Landing's
  `BriefCardSkeleton`. Measured with the API delayed 700ms and the images 500ms,
  and with the skeletons confirmed to have actually rendered — otherwise the
  measurement is vacuous. **When measuring with Playwright here, the context
  option is `viewport`, not `viewportSize`** — this project's playwright-core
  silently ignores the latter, so every "375px" number taken with it was really
  1280 and mobile-only shifts passed unseen. At real widths: CampaignDetail
  0.0000 with and without a cover; landing 0.0042/0.0011 (375/1280); campaigns
  0.0000/0.0047 — the 0.0718 at 375 was the Live pool aside mounting only
  after the fetch and pushing the filter bar down ~120px; the aside has since
  been removed outright, which is also why the number improved again.


## What a brief has left to spend

`total_budget` on a campaign — what the brand put behind the whole brief —
against which agreed fees draw down. Before it, the only number on a campaign
was `budget_per_creator`, so "have we spent what we said we would" was a
question somebody answered with a calculator and a list.

- **Committed is derived, never stored.** `_committed_amounts_for` sums
  `agreed_amount` over `_COMMITTED_COLLAB_STATES`, and that is the whole
  release mechanism: a cancellation, a withdrawal, a decline or an expiry
  drops the row out of the set, so the money comes back **immediately**
  without anything having to remember to give it back. A running total would
  need decrementing at five exits and would be wrong the first time one was
  missed. `_budget_of` is the pure reader (so a list of forty campaigns is one
  aggregation, through `_budgets_for`) and `_campaign_budget` the one-brief
  wrapper.
- **The line is acceptance, not `commercial_agreed`.** The requirement said
  the later state and the later state is wrong: `brand_accept_applicant`
  records the fee in the same write that sets `accepted`, so a cap counting
  only `commercial_agreed` would let ten acceptances through against a budget
  nothing had drawn down. `_COMMITTED_COLLAB_STATES` is
  `COLLAB_GROUP_ONGOING + COLLAB_GROUP_COMPLETED` — exactly "accepted or
  beyond, minus the exits" — and `closed` stays in it, because money that has
  been paid is money the budget spent.
- **Barter is excluded, not counted as zero**, and the two differ.
  `_resolve_agreed_amount` returns `None` on a barter brief on purpose, so the
  aggregation asks for an amount that *exists* and excludes barter by being
  true of it. Counting such a row at zero would put something in the
  denominator of "how much is spoken for" that was never going to spend any of
  it; `collaborations_counted` is what tells the two apart in a test.
- **Absent `total_budget` is unlimited, not zero** — the usual
  absent-reads-safe rule, and the other reading would hard-block every brief
  on the platform the morning it deployed. An explicit `null` on the edit path
  clears a cap, because one typed by mistake has to be removable and `0` is a
  different claim.
- **Warned at four fifths, blocked at the whole.** `BUDGET_WARNING_RATIO`
  (0.8); `warning` and `exhausted` are two flags rather than one number so a
  panel and a route cannot disagree, and they are mutually exclusive.
  `_warn_if_budget_tight` **claims the stamp as the write**
  (`budget_warning_sent_at`, under a filter that only matches while it is
  absent), so two acceptances landing together send one message. Routed like a
  new application: weare-run reaches the assigned manager or every admin, and
  the brand hears either way because it is the brand's money.
- **`_refuse_over_budget` is the one gate, on all three doors that agree a
  fee** — `brand_accept_applicant`, `brand_record_agreed_amount` and
  `advance_collaboration`. A cap on two of three is a cap on none.
  `_budget_refusal` **returns the sentence rather than raising** (the
  `_scheduling_refusal` shape) because one caller labels instead of refusing:
  the application screen says "₹22,000 more than this brief has left" beside
  the box rather than letting somebody find out by pressing the button.
  `exclude` drops the row's own figure from the sum, or correcting a fee
  *downwards* on a full brief would be refused.
- **The override is admin-only and costs a reason**, audited as
  `campaign.budget_override` with the figures at the moment of the decision. A
  brand able to lift its own cap would be a cap that refuses nothing;
  `weare_team` reaches `advance_collaboration` and may not override, the same
  split `ADMIN_ONLY_EXPORTS` makes.
- **`accept_partial` is deliberately not gated.** It settles a collaboration
  that already happened, at a figure that in practice goes down; refusing it
  would leave a delivered collaboration with no way to be recorded.
- Surfaces: `BudgetMeter` on four — the brand's applicant board (the screen
  with the Accept button, so it is above the decision rather than after it),
  the admin campaign page, the manager's brief panel and the shared
  application screen. `lib/budget.js` formats and **recomputes no threshold**:
  the block carries `warning`, `exhausted` and `warning_ratio`, and a test
  fails a second definition of "nearly spent" under `lib/` — the lesson
  `isStale` taught the console.

## Work that goes off-platform

A creator who takes a brand introduced here off the platform costs the
operation the fee it runs on, and costs themselves the protections the
platform *is*. Enforcement is creator-side because that is where it works:
creators depend on continuous brief flow. **There is deliberately nothing on
the brand's side** — a brand that leaves loses little, policing it would mean
reading their messages, and the one certain outcome is that the paying side
stops trusting us with its campaigns.

- **`CIRCUMVENTION_TERMS` is the clause, in one place, read three times**: on
  the signup screen before an account exists, frozen into the terms snapshot
  at acceptance (`platform_terms`) — which is the moment the introduction
  actually happens — and on the terms page. Burying it behind a link would
  make it a rule somebody only meets when it is applied to them, which is a
  rule they can fairly say they never agreed to. Mirrored in
  `lib/platformTerms.js` with a drift test, because the signup screen renders
  before there is anything to fetch.
- **No detection, ever.** No message scanning, no heuristic on a shoot that
  happened without a booking. Both would be wrong often, about somebody's
  income. A named person reports with evidence and a named person decides;
  `test_budget_and_circumvention.py` pins the absence.
- `POST /collaborations/{id}/circumvention-report` sits on the **notes
  router**, whose door already answers "may this person read this
  collaboration" for exactly the three audiences who could know — the brand on
  its own brief, the assigned manager, an admin — with a 404 behind each. The
  creator's role is not on it: reporting yourself is not a flow, and reading
  the report about you before anybody has looked at it is not one either. The
  evidence note is **required**, because a reason code alone is not something
  anybody can weigh when the decision is whether somebody loses their account.
- **A report creates a review item and penalises nobody.** That separation is
  the design: the people who notice this are also people who might be annoyed
  about something else, and a flag that suspended an account on its own would
  turn a bad week into the end of a livelihood. One open report per
  collaboration; every admin is told, because it is a decision about an
  account rather than about a campaign.
- `GET`/`POST /admin/circumvention-reports[/{id}/confirm|dismiss]` is the
  queue, **admin-only and not `CONSOLE_ROLES`** — a creator works across every
  brand. Both decisions demand a note and both audit; the dismissal is the one
  most likely to be asked about later, because nothing visible happens as a
  result of it.
- **Confirming suspends through `_suspend_creator_account`**, extracted out of
  `suspend_creator` so there is one implementation — `_creator_block` reads
  `status` and nothing else, so anything not going through that function
  blocks nobody. It never writes `verification_status`, for the reason
  suspension has always been separate from rejection. **History is preserved:
  collaborations, ratings and payments all stay.**
- **`circumvention_confirmed_at` on the profile outlives the suspension.** The
  leaderboard exclusion reads *that*, not the account status, so reinstating
  somebody gives them their account back and not the homepage — which is the
  honest reading of "permanently". `_reliability_for` carries
  `circumvention_confirmed` as a count (a second is a different fact from a
  first); brands get the band and never the number, as with every other count
  there.
- **The positive half is load-bearing.** `PLATFORM_PROTECTIONS` rides on the
  creator dashboard and renders as `PlatformProtections` — fee in writing,
  payment protection, dispute cover, the delivery record, the brief flow.
  Retention, not a threat: a test fails the panel for containing "suspend",
  "remove", "off-platform" or "ban". A creator weighing up a direct offer is
  weighing it against exactly this list, and until now nobody had written it
  down.

## What we charge, and what comes back

Three commercial facts that were an environment variable and two things
nobody recorded.

### Where the margin sits, said to the brand

`COMMISSION_TERMS`. The commission is charged to the brand **on top of** the
creator's fee, never deducted from it, so a creator who quotes ₹20,000 is paid
₹20,000 — which had been true since the platform existed and appeared on no
brand-facing surface. The creator's half of the site has said it from the start
("charged to the brand on top", "never taken out of yours"); the paying side
was left to infer it, and the inference a brand actually draws about an
unexplained platform fee is that somebody's rate is being clipped.

- It is worth saying to **both** audiences for different reasons. A creator
  needs to know they keep their quote. A brand is buying the fact that its
  creators are not being squeezed, because a squeezed creator is the one who
  takes the next brief off-platform — the failure `CIRCUMVENTION_TERMS` names.
- **Stated at campaign creation and frozen into the terms snapshot** beside
  `REFUND_POLICY_TERMS`, for the same reason: a commercial term somebody meets
  for the first time on an invoice is a surprise, and a surprise is not a sales
  point. Mirrored in `lib/execution.js` with a drift test, because the post
  form renders it before a campaign exists.
- **The rate itself is deliberately not in the snapshot.** That is resolved per
  payment and frozen *there* (`fee_percent`); a percentage on the collaboration
  would be a second historical record of one fact, and the two would disagree
  the first time a brand's rate was renegotiated between acceptance and payment.
  What is frozen here is the *arrangement*, which does not change when a rate
  does.

### The rate, negotiated rather than deployed

The margin was one `PLATFORM_FEE_PERCENT` for everybody, so agreeing
different terms with a client meant a deploy — which in practice meant not
agreeing them. Three levels, narrowest first: the **campaign**, then the
**brand**, then the global default. `_resolve_commission` is the one decider
and returns `{"percent", "source"}`, because "15%" and "15%, because nobody
has agreed anything else" are different facts and only one is worth a call.

- **`None` and `0` are different answers and both are real.** A brand we
  charge nothing is on 0%; one nobody has negotiated with is on whatever the
  default is today. Collapsing them would either invent a discount or quietly
  re-price a free account the next time the default moved. `_commission_of`
  holds that line and reads an unparseable value as absent — the safe
  direction, since it is what the brand was paying before somebody typed
  something unreadable.
- **A payment freezes the resolved rate at creation and never re-resolves.**
  That is the whole reason resolution is a function rather than a lookup at
  the point of use: renegotiating terms must not restate last month's
  invoices. `fee_percent` and `fee_percent_source` are stored on the payment,
  `_payment_fee_percent` is the reader for anything recomputing against an
  existing one, and a payment written before the field falls back to the
  global default — which is what it was charged at, there being only one rate
  then.
- The one recomputation is a mediated **partial release**, which used to
  reach for today's global rate. It reads the stored one now — and while
  fixing that, the same line was found deducting the fee from the creator's
  payout, alone among every payment on the platform. Creators keep 100%; the
  margin is charged to the brand on top.
- `PUT /admin/brands/{id}/commission` is **admin-only** (what we charge a
  client is the relationship) and `PUT /admin/campaigns/{id}/commission` is
  `CONSOLE_ROLES` (a launch carrying its own terms is scoped work). Both cost
  a **reason in either direction, clearing included** — "why is this brand on
  8%" and "why did it stop being 8%" are both asked later — and
  `_record_commission_change` writes the audit line with the **old value and
  the new one**, because "set to 8" cannot say whether that was a discount.
- A brand **reads** the rate applied to its campaigns and has nowhere to
  write one: it is on every invoice they pay, so hiding it would be coy, and
  `BrandProfileUpdate` has no such key for the generic copy loop to let
  through.

### The campaign fee, and the conditional refund

`campaign_fee` is the flat charge for running a brief — separate from the
creators' fees and from the commission on them. Staff set it; the brand never
does.

**The rule, in one question: had the brand accepted everybody we shortlisted,
would the brief have filled?** If yes, the shortfall was their decision and
the fee stands. If no, we did not find enough people and it comes back.

- That generalises the two cases the policy names and answers the middle,
  which a rule written only from the ends could not. Rejecting none of five
  on an eight-creator brief is refundable; rejecting all five on a
  five-creator brief is not; rejecting four of ten on an eight-creator brief
  forfeits, because ten were there to take.
- `_refund_reckoning` is **pure** and takes the four counts, so the rule can
  be read and tested without a database — the same arrangement
  `_weare_run_reason` uses. `_refund_counts_for` gathers them, and
  **shortlisted is `agreed_at`**, the same line `_brand_sees_collab` draws, so
  what we counted and what the brand actually saw cannot disagree. Rejected is
  shortlisted *and* declined: somebody we never put forward is not somebody
  they turned down.
- **Derived on read, never stored** — the counts move as the campaign does.
  What *is* stored is the admin's decision, and `_refund_assessment` keeps the
  computation beside it so an override is visible as one. The two halves speak
  different vocabularies on purpose (`eligible`/`forfeited` is a verdict,
  `refunded`/`declined` is a decision) and `_REFUND_AGREES` is the one place
  they are lined up — comparing the strings made every decision read as an
  override, which would have buried the few that are.
- **Nothing refunds automatically.** `_raise_refund_decision` tells every
  admin on close, once, claimed under a filter — and reads `matched_count`
  rather than `modified_count`, because "did the filter match" is the claim
  and mongomock reports the latter as 0 for a replaced timestamp, which made
  the obvious test unable to fail.
- **Absent `campaign_fee` means there is nothing to refund**, not a refund of
  zero, or every brief that ever closed would put a decision in front of
  somebody. The usual absent-reads-safe rule.
- `REFUND_POLICY_TERMS` is stated at creation and frozen into the terms
  snapshot, so it reads as a trust signal rather than a surprise — a refund
  policy somebody meets during an argument is not a policy. The decision
  lands on the campaign, on every payment for it, and in the payments export.

## Inviting is ours, and so is the shortlist

Two endpoints let a verified brand invite creators. They are staff-only now
(`require_roles("admin", "weare_team")`) — **reaching out to a creator is the
asking half of the roster that went when `GET /brand/creators` did.** They
keep their `/brand/...` paths, which is what the console already calls; what
changed is who may call them, and they go through `_admin_campaign_or_404`
(the scoped door) with `_campaign_brand_verified_or_409` instead of the
caller-shaped guards — `_brand_scope` on staff resolves to their own user id,
which owns no brand profile, so the old pair would have refused every staff
invite while looking correct.

On the brand's board the saved-lists panel is **gone** (its only action was
inviting) and the suggestions panel **stays with `canInvite={false}`** — it is
the curated half, ranked against one brief with the reasons shipped, and a
brand receiving curation is the offer rather than a contradiction of it.
`CreatorLists` moved to the admin campaign page, beside the invite it feeds.

**The shortlist gate needed two fixes to be true end to end.**
`_brand_sees_collab` / `_brand_visible_collab_query` were on the board and on
`_brand_collab_or_404`, and missing from two places:

- `_applicant_counts_for` counted every application regardless, so a brand
  read "31 applicants" on a card and opened a board with three on it. The
  missing twenty-eight are precisely the unchecked pitches handing a campaign
  to us is meant to spare them, and a count is a perfectly good way to leak
  that they exist. `_brand_applicant_counts_for` is the brand's counter — one
  aggregation over a mixed list, because a dashboard holds both kinds.
- The close-out export filtered on `_BRAND_EXPORT_STATES`, which includes
  `cancelled` — and a collaboration can be cancelled straight out of
  `applied`. The states are a proxy for "was taken on"; the gate is the actual
  rule, and both are applied now.

## What a brief pays

`compensation_type` on a campaign, one of four (`CompensationType`):

- `fixed` — `budget_per_creator` is the fee.
- `negotiated` — the budget is a guide; the real number is agreed offline and
  recorded against the collaboration (see work notes).
- `travel` — a travel allowance and no fee ("TA"). `budget_per_creator` is the
  amount and has to be above zero (`TRAVEL_NEEDS_AN_AMOUNT`). It is locked like
  a fixed fee and paid like one, so the payment rung stays; what differs is
  that **no surface calls it a fee**. `LOCKED_AMOUNT_TYPES` and `NO_FEE_TYPES`
  are the two groupings; `isTravelOnly` is the frontend's reader. It is not
  `travel_allowance`, which is whether a fixed, negotiated or barter brief
  covers travel as well.
- `barter` — no money. A meal, a stay, a product.

**Barter used to be admin-only and is not any more, and that reversal is
worth reading before anybody puts it back.** `BRAND_COMPENSATION_TYPES` is all
four, and `_refuse_brand_barter` has lost the first of the two things it
refused.

The old rule was that a brand posts paid work or it posts nothing, so a barter
brief was one somebody at WeAre had typed. The reasoning was never wrong — the
creator survey is the strongest evidence for it that exists, with barter the
single most-cited reason a creator walks away from a collaboration and eight
of thirty-eight raising it unprompted. What the rule could not do was stop
barter happening. It is how a large part of this market runs, so a brand that
could not post one arranged it over WhatsApp instead, where no rate is
recorded, no terms are frozen and nobody is checked — which is the
disorganisation the whole product is pointed at.

**So it is a reversal with mitigations, not a deletion**, and the mitigations
are the half that answers the survey:

- **A barter brief has to say what is on offer.** `barter_description` is
  required, enforced by `_refuse_unstated_barter` on every write path — the
  brand's create, the brand's edit and the admin's edit. Almost every account
  of barter going wrong is the same shape: "a free meal" turned out to be one
  dish, or the value was never stated at all. A brief that names the thing is
  one somebody can decline before travelling to it rather than after. The
  guard **reads the campaign under the update**, not the update alone, because
  there are three ways to arrive at an unstated barter brief — posting one,
  switching to barter without adding a description, and emptying the
  description on a brief that already is barter — and only the first is
  visible from the payload by itself.
- **Whether travel is covered is asked**, raised unprompted by five
  respondents: the complaint is rarely the barter on its own, it is crossing
  the city for it at their own cost. `travel_allowance` is a **tri-state** and
  `_travel_block` is the reader — `None` is "nobody said", which is what every
  brief written before the field carries, and rendering that as "travel not
  covered" would tell a creator something we never said. An amount on an
  explicit "no" is dropped rather than refused, the `_usage_duration_days`
  shape.
- **The ranking is deliberately untouched.** `score_campaign_for_creator`
  knows nothing about money, and a flood of barter briefs is not a reason to
  start ranking paid work first — that would quietly turn "most relevant" into
  "most lucrative", which is a different product.

`_resolve_barter` is the one writer for all three fields, shared by the three
paths with the keys popped out of the generic copy loop first — the rule
`_resolve_deliverables` and `_resolve_brief_details` hold.

**The guard's second refusal survived**, and it was always the more important
one: a brand may not rewrite the compensation of a campaign that already *is*
barter, or it could undo a WeAre arrangement into a cash liability. It refuses
the key whatever value it carries, so `PostCampaign` omits `compensation_type`
entirely on a brief that is already barter rather than re-posting the same
word — and it keys that on the **stored** campaign, not on the picker, or
choosing barter on a new brief would hide the picker before anyone could
change their mind. `PATCH /admin/campaigns/{id}` and `POST /admin/campaigns`
still skip the guard, the same asymmetry as before; neither skips
`_refuse_unstated_barter`, because who may make a brief barter and whether a
barter brief has to say what it is are different questions.

`compensation_type` is typed as the full enum on `PostCampaignPayload`, which
now matches what a brand may send. It was the full enum before the reversal
too, on purpose: narrowing it to the brand subset would have answered with
pydantic's "Input should be 'fixed' or 'negotiated'", which reads like a typo
rather than a rule.

- `_compensation_type(doc)` is the only reader. Campaigns predate the field and
  a bare `.get()` returns `None`, which is not a third kind of money — they
  were all brand briefs against a cash budget, so they read as `fixed`. Startup
  backfills them.
- **A barter campaign keeps whatever budget it was posted with**, so that an
  admin switching it back is not lossy. That makes rendering
  `budget_per_creator` unconditionally a lie, so every response carrying a fee
  carries the type beside it and every surface that shows money goes through
  `formatCompensation` / `isBarter` in `frontend/src/lib/compensation.js`. A
  unit test walks `server.py` for a fee emitted without its type.
- The brand form imports `BRAND_COMPENSATION_OPTIONS`, which now carries all
  three. **The option is genuinely present rather than present and disabled**
  — a disabled control is a thing somebody re-enables from devtools and then
  posts against a server that has to refuse it anyway. `BRAND_ALLOWED` in
  `lib/compensation.js` is drift-tested against `BRAND_COMPENSATION_TYPES` in
  both directions, so neither list can quietly gain or lose a kind of money.
  `ALL_COMPENSATION_OPTIONS` is still the admin's, used by exactly one
  control, `CampaignEditDialog`.

### Every promise, held to its code

The rule for the public site is that it claims only what the code does, worded
to the code's actual rules. `test_site_claims.py` refuses the sentences the
product cannot back; **`test_site_promises.py` is the other direction** — each
claim that *is* made fails there if the field or function behind it goes.

- **The review clock** is claimed on home (third promise), on /for-creators
  (the clock card and the money band) and in a /for-brands FAQ — always as
  "where a brief reviews drafts", because live content has no clock, and never
  as "never" or "forever", because an admin can pause a window. Three days
  unless the brief sets 1–14, quoted from `DEFAULT_DRAFT_REVIEW_DAYS`. The FAQ
  says *our team* reviews drafts, which is true on every brand-posted brief.
- **The revision cap** — "1 of 2 used" — is `_revision_allowance`'s label,
  printed identically on both sides. See "A cap on revisions" below.
- **"Paid within 7 days of approval"** is held by `_CREATOR_PAYOUT_MAX`: the
  window can be shortened per brief and never set longer than the promise.

### A cap on revisions

`revisions_included` on the brief (0–5, default 2, `lib/revisions.js` mirrors
the bounds), shown before applying, asked on the brief form, and **frozen into
the terms** (`terms.revisions_included`). A round is a send-back — a draft or
live content returned for changes — counted together on `revisions_used`.

- **Past the cap the send-back is refused** (409 `no_revisions_left`, "No
  revisions left — approve, or ask for an extra round"), in
  `_request_draft_changes_decision` and `brand_request_changes`, so the
  admin's on-behalf send-back is held to it too. The counter is
  compare-and-set (`_revision_precondition`), so two send-backs racing for the
  last round take one between them.
- **An extra round is a request, not a right.** The reviewer (`_question_staff_
  may_see`, the draft-review reader) asks; the creator accepts or declines on
  their card. Accepting `$inc`s `revisions_extra` and writes an
  `extra_revision` entry on the negotiation history, with no amount — it is a
  change to what was agreed.
- **Existing collaborations are unlimited.** The number is read only from the
  frozen terms, so anything without it keeps the path it was on.
- **The terms now freeze wherever the fee is agreed.** `_issue_terms_snapshot`
  was called only by the brand's own accept, and every brand-posted brief is
  accepted through the console's Advance, so most collaborations had no
  snapshot at all. It is also called at the console's fee step and the fee
  route, once-only by its own precondition. That same fee step read the fee
  from a dict that no longer carried it, so every paid creator was sent the
  barter wording — fixed with it.
- `RevisionAllowance` is the one component, on the creator's card, the shared
  application screen and the brand's board.

### Barter in a creator's feed

**The same switch covers travel-only briefs** (`NO_FEE_TYPES`), because neither
pays a fee and "Paid briefs" is what the site leads creators with. The label
reads "Show barter and travel-only briefs (a meal, product or travel allowance
instead of a fee)".

`show_barter_briefs` on the creator profile, **off unless they turn it on**,
switched on the feed itself (`BarterFeedToggle`, worded as the setting:
"Show barter and travel-only briefs …"). The site leads
creators with "Paid briefs"; a feed of dinners would make that untrue.
`_shows_barter_briefs` is the reader, and the cut (`_NO_BARTER_QUERY`,
appended to `$and`) is applied to the feed, the suggestions and the filter
options, for creators only. Brands still post barter and may still invite
anybody to it; `BarterLabel` marks it on every feed card and invitation. Not
material, not consent, not in completeness.

### When a brief pays, said on the brief

Late payment is what creators name most often as the thing that goes wrong —
63% put it in their top three — and the finding that decided this is the
second half: **64% of the creators who were actually paid inside a week still
named it.** The wait was not the problem on its own. No brief had ever said
when payment comes, so an unstated wait is assumed to be a long one and
remembered as one. Saying it costs nothing.

**`payment_terms_days()` is not this, and the risk in this whole feature is
somebody thinking it is.** That one is how long a *brand* has to settle an
invoice to *us* (14 days, feeding `_invoice_due_at` and
`_brand_overdue_invoices`). This is how long *we* take to pay a *creator*.
Two directions, two stored ids, two defaults — `_CREATOR_PAYOUT_SETTINGS_ID`
is `creator_payout_days` and the default is 7, and each constant carries a
comment saying which leg it governs. Reusing the first for the second would
tie a promise made to creators to a commercial term negotiated with brands,
so that giving one client a longer rope silently lengthened the wait for
everybody who did the work. The settings rows sit deliberately **adjacent**
on the console rather than apart: editing the wrong one is the failure, and
the two blurbs side by side is what stops it.

- **The window is capped at the promise: 0–7 days** (`_CREATOR_PAYOUT_MAX`),
  on the platform setting and the campaign field. It was 0–180, which let a
  form field quietly break "paid within 7 days". `clamp_creator_payout_days`
  brings stored values inside it on every boot (and `clamp_payout_days.py`
  lists them first), audited, never touching frozen terms. An approval unpaid
  for `PAYOUT_ALERT_DAYS` (5) is flagged `payout_at_risk` on the admin row and
  goes to the top of the action queue with its due date.
- `creator_payout_days()` lays a stored override over the default, cached 30
  seconds in a module global and cleared by the writer — the `sla_targets()`
  arrangement, **including its cache discipline**: a test that stores a value
  and immediately reads it gets whatever the previous test left behind,
  across a fresh mock database, which looks exactly like the write being
  dropped.
- **`_creator_payout_days(campaign, default_days)` is the one reader, and
  absent reads as the platform default, never as zero.** Every campaign
  written before the field carries no override, and reading that as "paid the
  same day" would publish a promise nobody made across the whole back
  catalogue. An unparseable or negative stored value falls back the same way.
  **`0` is a real answer and survives the reader** — "paid the same day" is a
  promise somebody might make, so it cannot be collapsed into absent.
- **Staff set it, the brand reads it.** There is no `creator_payout_days` on
  `PostCampaignPayload` for the generic copy loop to let through, and
  `_refuse_brand_payout_window` 422s the brand's edit path. What we pay out
  of our own money across every brand is not the brand's to set.
  `_resolve_payout_window` is the one writer, so an explicit `null` clears an
  override where an omitted key leaves it alone — and `creator_payout_days`
  is on the admin edit's clearable list, or "clear this brief's override"
  would be the one edit that answered `422 Nothing to update`.
- **Frozen into the terms snapshot at acceptance**, beside the cancellation
  and refund policies and for their reason: a later change to the platform
  number must not reach backwards into an arrangement somebody accepted.
- **A duration on the brief, a date on the row.** `_payout_promise` builds
  the sentence ("Paid within 7 days of approved delivery"); `_payout_due_at`
  builds the instant, and only from `content_approved` onwards, because a
  date needs an approval to count from. It anchors on **`content_approved_at`
  rather than `state_since`** — the clock moves again when the row reaches
  `in_payment`, so reading it would restart the promise every time somebody
  got round to raising the payment. The fallback to `state_since` for rows
  approved before the stamp existed can only place the date *later* than the
  truth, which is the safe direction.
- **Where it appears:** `_serialize_campaign` (the brief a creator reads
  before applying), `_serialize_brand_campaign` (the owner's), the `/c/{id}`
  share page, the manager's brief panel, the frozen terms, and
  `_serialize_collab_row` as `payout_due_at` — the creator's own card, where
  it is the date. `_payout_block` is the one shape and `payoutPromise` in
  `lib/payoutWindow.js` **prefers the sentence the server sent**, falling
  back to building one only where no block arrived; rebuilding it locally
  would be a second definition of the promise, which is how a brief and a
  share page come to word it differently. `PayoutNote` is the single
  renderer and never asks what role is looking.
- **Measured, or it is not a promise.** The `payouts_late` check on
  `/admin/health` asks each awaiting-payout collaboration against the window
  *its own campaign* advertised, and sorts on **`hours / sla_hours`** — the
  fraction of the allowance used, the reading `_overdue_check` settled on. A
  row one day past a same-day promise has burnt more of its allowance than
  one a day past a fortnight, and absolute days over cannot say that. It sets
  `presorted`, the same exception the overdue list takes.
- `lib/payoutWindow.js` is named apart from `lib/payout.js` on purpose: that
  one is *how* money reaches a creator (UPI or bank), this is *when*.

## What a brief asks for

`deliverable_items` on a campaign: `[{type, quantity}]` over five formats
(`DELIVERABLE_TYPES` — reel, story, static post, YouTube Short, video). It was
a free-text box, and free text is what made it unanswerable: "1 reel + 3
stories", "one reel, three stories", "reel x1, stories x3" and "a reel and a
few stories" are four spellings of one brief, so nothing could count what a
campaign asked for, a creator comparing two briefs was comparing prose, and "a
few" is not a number anybody agreed to.

- **`deliverables` stays, and is now derived rather than typed.**
  `_deliverables_text` renders the items as "1 reel · 3 stories" and that is
  what gets stored — because the campaign keyword search regexes it, the CSV
  and the printable report print it, and `/c/{id}` renders it. Deriving means
  one answer in two shapes that cannot disagree, and means **no campaign
  written before this field has to be migrated to keep working**.
- **`_deliverable_items(doc)` is the one reader and absent is `[]`** — not
  "asked for nothing". An empty list is what tells every surface to fall back
  to the sentence, which is all a pre-field brief has.
- **`_resolve_deliverables(items, text, required)` is the only writer**, shared
  by `create_brand_campaign`, `update_brand_campaign` and
  `admin_update_campaign` — the same rule `_resolve_agreed_amount` holds for
  the fee. Items win and the sentence is derived from them; a bare sentence is
  accepted only when no items came with it (the shape a pre-field campaign
  takes coming back through an edit) and **clears the structure**, so a brief's
  words and its counted pieces can never describe different asks. The edit
  handlers pop both keys out of the generic copy loop before resolving, for the
  same reason `_refuse_brand_barter` exists.
- `_clean_deliverables` merges duplicate rows (two "reel" rows are one ask with
  a quantity) and orders by the vocabulary, so two campaigns wanting the same
  thing read the same way round. Singulars and plurals are spelled out —
  lowercasing "YouTube Short" to fit mid-sentence gives "youtube short", and a
  proper noun is not a word a formatter gets to recase.
- `lib/deliverables.js` mirrors the vocabulary and a unit test fails if they
  drift. `components/Deliverables.jsx` is the one renderer — `DeliverableList`
  (counted chips, falling back to the sentence) and `DeliverableSummary` (one
  line, for a card) — and a test fails any surface still printing
  `campaign.deliverables` directly.
- `DeliverablePicker` is the one control, on the brand form and in the admin's
  edit dialog. **Zero is how it says no**: there is no checkbox beside the
  number, so a ticked row asking for nothing is a state it cannot reach. It
  shows the sentence the campaign will carry as it is being built, which is
  exactly the string the server derives.

### The brief, in pieces somebody can tick off

`brief` was one free-text box, and everything a brand actually cared about went
into it as prose: tag us, don't film the queue, use this hashtag, don't mention
the competitor, here's the logo. A creator read it once, shot the thing, and
the mismatch surfaced at **draft review — after the shoot**, when the fix is a
reshoot rather than a sentence.

The narrative stays and six structured fields sit beside it, each a thing that
can be *checked* rather than interpreted: `brief_dos`, `brief_donts`,
`mandatory_hashtags`, `mandatory_mentions`, `caption_guidance`,
`brand_assets`.

- **Every one is optional and absent reads as "not stated".** `_brief_details`
  returns only what is there, so a brief that named no don'ts has no "Don't"
  heading — an empty one reads as a brand that had nothing to say about it,
  which is a different claim from never being asked, and campaigns predate all
  six. `hasBriefDetails` is the frontend half and the checklist renders
  nothing below it, the rule `ShootWindowNote` already holds.
- **`_resolve_brief_details` is the only writer**, shared by the brand's
  create, the brand's edit and the admin's edit — the same rule
  `_resolve_deliverables` holds. It takes only the keys that were sent, so an
  omitted key means "leave it alone" and an explicit empty list means "clear
  it"; collapsing those two would wipe a brief's hashtags every time somebody
  changed its title. Both edit paths **pop the six out of the generic copy
  loop** first, the same reason `_refuse_brand_barter` exists.
- A hashtag is normalised to one spelling (`_BRIEF_SIGILS`): "weare",
  "#weare" and "# weare" are the same instruction, and a creator comparing two
  briefs should not be comparing punctuation. A sigil on its own is dropped
  rather than stored bare.
- **A brand asset must be an `http(s)` link.** It renders as an anchor a
  creator clicks, so a `javascript:` in a field a brand types is the obvious
  way to turn a brief into an attack. The label is what renders — a bare URL
  in a list is a link somebody has to open to find out what it is — and falls
  back to the URL when there is none.
- **`BRIEF_DETAIL_FIELDS` is spread into `_CAMPAIGN_BRIEF_FIELDS`**, so a
  duplicate and a template carry the structured half with the narrative one. A
  brand that always asks for the same hashtag is exactly the brand that
  duplicates a brief, and a copy that dropped these would be quietly weaker
  than the thing it copied. The rule that keeps that safe is still the one
  asserting the two tuples do not overlap.
- Surfaces: `components/campaign/BriefChecklist.jsx` on **four** — the campaign
  page (before applying), the creator's own row (while they are making it), the
  shared application screen (where the draft is judged against it) and the
  manager's brief panel (standing in the room). It never asks what role is
  looking. `BriefDetailsEditor` is the one control, collapsed by default on the
  post form: a brief with none of this is a perfectly good brief, and six empty
  boxes above the deliverables read as six more things to do before posting.
  `lib/briefDetails.js` mirrors the vocabulary and a test fails if they drift.

## Reference ids

**An ObjectId is not something a person says out loud.** Creators, brands and
campaigns each carry a ten-character id: `CR10984738`, `BR…`, `CM…` — two
letters for the kind and eight random digits, so an id never says how many
there are or who came first. An application keeps its counted `COL-0456`.

- **It is ours, and hidden** (WeAre, December 2026). Search, the console, the
  manager's roster and daysheet and the internal exports carry it; no
  creator-facing or brand-facing shape does. The shared serializers leave it
  out and the staff route adds it; `get_application` sends it to staff only.
  `test_references_and_booking.py` plants one and searches every shared shape.
- **The exception is a campaign's share link**, `/c/CM48213907`, which WeAre
  asked for. `_share_slug` builds it, and `_share_code` is what the creator and
  brand shapes carry — `None` unless the brief is live and public. The page
  prints it as "Campaign ID". Links built from an ObjectId still open.
  `shareCode` in `lib/shareLink.js` is the frontend's one reader.
- **A label, never a key.** Every signed-in route takes the ObjectId.
- `_next_reference(kind)` draws a number and draws again if it is taken;
  a unique sparse index is the backstop. `backfill_references()` numbers what
  has none at startup and moves an old `BRD-0012` / `CMP-0034` / `CRT-0108`
  across once, keeping it as `previous_reference` so a search for it still works.
- `_reference_of(doc)` is the one reader and **absent is `None`**.
- `parse_reference` ignores case, spaces and dashes and returns the canonical
  string. A typed reference is answered exactly by `admin_global_search`, and
  is the only way to reach a *collaboration* from the palette.
- The console lists carry it as a `Ref` column, hidden below `lg`.

## The application process flow

**Eight friendly stages over twelve internal states, and the states did not
change.** `COLLAB_STATE_ORDER` is the machine — what transitions are checked
against, what audit lines name, what a 409 is about — and it is unreadable:
"commercial agreed", "draft approved" and "in payment" are twelve boxes
describing our bookkeeping, and nobody can tell which one means "nearly done".

Submitted → Verified → Negotiated → Scheduled → Attended → Content review →
Content delivery → Payment. `_process_flow` groups; it decides nothing.

- **A state missing from the mapping fails a test** rather than silently
  rendering nothing. `_stage_of` is the one reader.
- **Without a draft gate the two content stages shift by one**, and that is not
  a fudge to keep the count at eight: with no gate the live link *is* the thing
  being reviewed and approving it is the delivery being accepted, while with
  the gate the draft is the review and the live post is the delivery. Both are
  true of their own campaign; what would be false is drawing a "Content review"
  stage on a campaign that reviews nothing.
- **The picture is identical for all three and only the voice changes.** The
  party who has to act reads an instruction ("Pick your slot"), everybody else
  reads the wait ("Waiting for the creator to pick a slot"). The server knows
  who called, so `ProcessFlow` never asks what role is looking — the same rule
  the shared application screen holds, and a test greps for role checks in it.
- `_process_owner` maps the table's `brand` steps through `execution_owner`: on
  a weare-run brief they are ours, and telling a creator the brand is reviewing
  their draft when our manager is would be a lie the screen tells twice a day.
- **An exit is a banner, not a ninth box**, and a send-back is *this* stage
  again with a reason — drawing it as a step backwards would lose the fact that
  the work exists.
- Below `md` the flow collapses to "Stage 4 of 8 · Scheduled", expandable.
  Eight boxes on a 390px screen are eight illegible boxes. `useWide` moved to
  `lib/useWide.js` for this — a component on the creator's dashboard importing
  a hook out of the console kit is a dependency in the wrong direction.
- **It replaced three disagreeing bars.** The creator's `LIFECYCLE` (six
  stages), the console's raw ladder and the brand's state pill were three
  answers to "where has this got to". The first is deleted, not left beside the
  new one.

## A booking is a request until somebody says yes

Booking used to be one move: a creator picked a time and that was the
arrangement, with nobody at the venue having agreed to it — so a creator turned
up to a shoot nobody had planned for.

**On most campaigns nobody was ever going to say no.** The handshake was built
for the case it is right for — a venue that genuinely has to check the day
before it holds a table — and then applied to every brief, which put a human
decision in front of a booking the creator had made by picking one of the
manager's *own* published slots. Confirming that is agreeing with yourself.
`requires_slot_confirmation` is the per-campaign toggle and
`_requires_slot_confirmation` is the one reader; **absent reads off**, which is
a deliberate change of default and the safe direction — it cannot strand
anybody, because a booking already sitting unconfirmed keeps its
`slot_confirmed_at: None` and stays answerable.

- **The answer is written at booking, not worked out by eight readers.**
  `_slot_confirmed` has eight call sites, most without the campaign in hand, so
  `_claim_slot` stamps `slot_confirmed_at` immediately when confirmation is off
  and leaves it `None` when it is on. One reader stays one reader, and the
  record says what actually happened rather than needing the campaign beside it
  to be interpreted. The notification branches the same way — "you're booked"
  where nothing is pending, "waiting on the venue" where something is.
- **It is not a new state.** The ladder still reads `commercial_agreed →
  slot_booked`; what changed is that `slot_booked` carries `slot_confirmed_at`.
  Absent means booked and waiting, set means agreed. Nothing mid-flight is
  stranded and no transition check moved.
- **`_slot_confirmed` reads absent as confirmed on a booking made before the
  handshake existed** — those were agreed by the only mechanism there was,
  nobody objecting, and reopening them all on deploy would put a decision in
  front of every manager for shoots that already happened. `slot_booked_at` is
  what tells the two apart.
- **The seat is held from the moment of booking**, either way: a place somebody
  is waiting on an answer for is not a place to sell twice.
- **Nobody books on a creator's behalf.** `advance_collaboration` refuses
  `slot_booked` outright now — it used to write the state and a time straight
  onto the collaboration, which is an admin deciding when somebody else's day
  is. `_CREATOR_OWNED_TRANSITIONS` names it, and `commercial_agreed` left
  `ADMIN_ACTION_STATES` because there is nothing an admin can do there.
- **`_answer_slot_request` is the one implementation** behind the brand's two
  routes and the WeAre manager's two, because which of them answers depends on
  `execution_owner` and a booking that meant different things depending on who
  confirmed it would not be a confirmation. Confirming writes no state — only
  the timestamp. Declining moves the collaboration back to `commercial_agreed`
  **first** and releases the seat after, or a place is on sale while somebody
  still holds it.
- The creator is told either way (`slot_requested` on booking, then
  `slot_confirmed` or `slot_declined`), and **the reason is required on a
  decline** — without it they pick the same impossible time again.

## What a brand sees on a campaign it handed to us

**Handing a campaign to WeAre is handing over the shortlisting too.** That is
what the brand is buying. The board used to show every application anyway, so
the brand watched thirty unchecked pitches arrive, formed opinions about
creators we had not checked, and was paged about each one.

- **`agreed_at` is the line**, not a state: it is the moment somebody at WeAre
  finished the job, it survives everything afterwards including a later
  decline, and it is exactly what "with the agreed amount" means. Barter sets
  it with no figure, which is right — the work was done, there is no money in
  it. `_brand_sees_collab` and `_brand_visible_collab_query` are the readers.
- **Every door carries it**, not just the board: `_brand_collab_or_404` *and*
  `_note_readable_collab_or_404`. A shield on one of two doors is a shield on
  neither — the board could hide a raw application while its id, pasted from
  anywhere, opened the pitch and the creator. A 404, like every other ownership
  refusal here.
- Applications on a weare-run brief notify `notify_weare_team` and **not the
  brand**. The brand hears once, at `_tell_brand_about_shortlist`, from both
  fee routes — so which of the two settled the number cannot change whether the
  brand finds out. `_awaiting_brand_counts` skips weare-run campaigns for the
  same reason: a badge for work they cannot do.
- **`advance_collaboration` allows the brand-owned transitions on a weare-run
  campaign**, because the brand cannot reach the application to make them.
  Refusing both would leave it stuck at `verified` with nobody able to move it.

## Every review opens a full page

A review queue row is a summary and its peek is a preview; neither carries what
a decision needs. An admin verifying a brand could not see its GST number, its
registered address or its documents from the screen where they decide it.

- Every config in `Reviews.jsx` has an `href` to the entity's own page, the row
  name is a link to it, and the peek carries "Open full page".
- **The approval actions live on the page too** — otherwise "open the full
  page" means losing the queue to read the record and going back to act on it.
  All three pages already had them; what was missing was the way there.

### Two kinds of row in the campaign queue, and only one can be approved

`GET /admin/campaigns/pending` has always returned two kinds: a brief awaiting
a decision (`status == pending_review`), and a **trusted brand's brief that is
already live** and awaiting a look (`auto_published_at` set,
`spot_checked_at` unset) — the check moved to after publication, which is the
whole trade "Brands whose briefs stop queueing" makes. The row says which it
is in `auto_published`, and **the frontend read none of it.**

So a live brief was labelled "Pending review" — the one word for it that is
false — and the only action offered was approve, whose write precondition is
`status == pending_review`. It answered **409 "This just moved — reload and
try again"**: a refusal describing a race that never happened, sending
somebody to reload a list that was never stale. The one button that did work
was Send back, which pulls a live brief off the feed.

- **`config.altPrimary(row)` is the per-row primary action**, and where it
  returns one, approve is **not drawn at all**. Offering a button and letting
  the server refuse it is the thing this replaces; there is no row where both
  appear. `ReviewQueue.approve` dispatches whichever it is, so one `api.post`
  still serves all three queues — and the keyboard `A` goes the same way,
  which a separate button would have missed.
- **The badge reads the row, not the queue.** `renderBadge` was hardcoded to
  `pending_review`. There are now two: the peek names the state either way,
  and `rowBadge` marks **only** the exception — a chip on every row would
  print "Pending review" down a queue that is entirely pending review, so the
  marker is on the row that is *not* what the queue implies.
- **Reject keeps both doors and changes its words.** On an auto-published row
  the label is "Pull it down" and the confirmation says the brief is live and
  anyone looking at it will stop seeing it. Same route, same outcome; what
  differs is that the ordinary copy understates it. `rejectDescription` takes
  the row for that reason, where the other two queues pass a string.
- **Bulk approve excludes them; bulk reject does not.** `POST /admin/bulk/...`
  loops the real handler, so an auto-published row in an approve batch comes
  back in `failed` with the same predictable 409 — forty-nine real decisions
  reported beside a refusal nobody needed to send. They stay *selectable*,
  because pulling several live briefs together is a real thing to want. The
  button counts what it will actually send, the skipped ones are **named in
  the confirmation** rather than silently dropped, and it is disabled with the
  reason in its title when everything picked is excluded.
- **The sidebar badge counts both kinds, and reports the live half apart.** It
  was `campaigns_by_status[pending_review]`, which a status aggregation can
  answer and which is therefore blind to the other half — those rows carry
  status `open`. A console with four live briefs awaiting a read showed `0`
  above a queue with four rows in it, and a badge saying there is nothing to
  do is read, believed and not clicked. `campaigns_to_spot_check` travels
  beside the sum because they are two jobs, and the second is the one whose
  cost is a brief on the feed nobody has read.

  **There are two `awaiting` dicts and only one feeds the badge.** The copy in
  `admin_metrics` is admin-only and not what the sidebar reads; `AdminConsole`
  reads `/admin/dashboard`. Both are fixed, and the dashboard's is the one
  that mattered — a fix applied only to the first would have looked right in
  the diff and changed nothing on screen.

### Fifty at a time

Approving fifty creators one at a time is the heaviest process in this product.
`POST /admin/bulk/{kind}` takes `creators`, `campaigns` or `brands` and loops
the **real handlers** — `approve_creator`, `reject_campaign`, `verify_brand` and
the rest — so a bulk decision is the same decision, with the same preconditions,
the same notification and its own audit line.

- **The role is re-checked by hand inside the loop, and that is not belt and
  braces.** Calling a route function directly skips FastAPI's dependency
  injection, so the `require_roles("admin")` on `approve_creator` does *not*
  run when this loop calls it. Without the check, a `weare_team` member would
  reach the global creator directory's decisions through this one door.
  `BULK_ADMIN_ONLY` is the same split `ADMIN_ONLY_EXPORTS` makes, for the same
  reason: a creator works across every brand, so deciding about one is not
  scoped work.
- **Nothing aborts the batch.** A row that moved since the list was drawn is
  reported against its own id and the other forty-nine go through; losing an
  afternoon's work to one stale row is worse than the stale row. Ids are
  deduplicated first, so a double-click on "select all" does not 409 against
  itself and read as a failure.
- **One reason for the whole batch**, which is the honest shape: somebody
  rejecting nine profiles in one action is rejecting them for one reason, and a
  per-row reason is nine dialogs again. Approving needs none.
- **The batch is audited on top of the individual lines**, not instead of them.
  The per-record lines say what was decided; the `bulk.*` line says it was
  decided in one action, which is what somebody reading fifty identical
  decisions one second apart actually wants to know.
- The UI is in the one shared `ReviewQueue` in `Reviews.jsx`, gated on a
  config's `bulkKind`, with the selection cleared whenever the rows reload and
  the bar absent — not disabled — until something is picked. `ConfirmDialog`
  gained `requireReason`, defaulting true so every existing call site keeps its
  strictness.

## Collaboration lifecycle

`COLLAB_STATE_ORDER` in `server.py` is the single source of truth:

```
applied → verified → accepted → commercial_agreed → slot_booked → attended
        → [draft_submitted → draft_approved] → content_submitted
        → content_approved → in_payment → closed
```

`_collab_ladder(campaign)` makes **three independent substitutions** over
that order: the draft gate, venue versus delivery (`address_confirmed →
dispatched → received` in place of `slot_booked → attended`), and **barter,
which has no payment rung** (`PAYMENT_STATES`): `content_approved` steps
straight to `closed`, through the console's Advance ("Close it out"). It used
to step to `in_payment`, which `advance` refuses without an agreed amount —
and a barter collaboration never has one, on purpose — so every barter
approval stood on `content_approved` for good with the creator's card saying
a payment was being processed. `_ladder_for_standing` rescues a row standing
on a rung its campaign has since dropped, for all three.

Plus four terminal exits that are **not** steps: `declined`, `cancelled`,
`withdrawn` and `expired` (`TERMINAL_COLLAB_STATES`) — see "Taking it back, and
calling it off" and "Expiry". The bracketed pair is optional per campaign — see "The draft gate" below.
Who moves each step matters:

- **Admin** — verification, fee, slot, attendance, payment (`/admin/collaborations/{id}/advance`)
- **Brand** — `accepted` and `content_approved` only (`_BRAND_OWNED_TRANSITIONS`).
  The admin `advance` endpoint refuses these with 409 by design.
- **Reviewer** (brand or WeAre, per `execution_owner`) — `draft_approved`, and
  sending it back to `_ready_to_shoot_state(campaign)` (`attended`, or
  `received` on a delivery brief). `advance` refuses both
  (`_DRAFT_OWNED_TRANSITIONS`) for a different reason: they are not decisions to
  fabricate. **The review window can also approve** — see "When nobody
  answers" — credited to `system_auto`, never to the reviewer.
- **Creator** — `slot_booked` (booking their own place, and cancelling it back to
  `commercial_agreed` up to 24h before), `draft_submitted` and
  `content_submitted`, and may resubmit either until it is approved.

Booking is atomic and lives in exactly one function, `_claim_slot`: a conditional
`$inc` on `booked_count` under `{"$expr": {"$lt": ["$booked_count", "$capacity"]}}`,
so two creators after the last place resolve inside the database. Both the
`/campaigns/slots/{id}/book` and `/creator/collaborations/{id}/book-slot` routes go
through it. **Do not add a second copy.** Releasing a seat always writes the
collaboration first and decrements after, so a place is never on sale while
somebody still holds it.

Rules to preserve when touching this:

- Every transition takes `from_state` as a write precondition and 409s on a
  mismatch — never write state with `{"_id": oid}` alone.
- Only verified creators can apply; `creators_needed` caps a campaign and flips it
  to `in_progress` when filled (`_sync_campaign_fill`).
- `in_payment` requires creator payout details (`payout_ready`: UPI + PAN).
- `verification_status` is `pending | verified | rejected`. This concept was
  previously called `approved` then `vetted`; **never reintroduce either word** —
  that mismatch once hid every approved creator from brands. Startup migrates
  both, and a unit test fails if a stray reference reappears.

Every state change calls `audit(...)` and usually `notify(...)`. Keep both.

### Doing the creator's step for them

Three transitions are the creator's alone on the ordinary path —
`_CREATOR_OWNED_TRANSITIONS` is `slot_booked`, `address_confirmed` and
`received` — and `advance_collaboration` refuses all three with a 409 and
**keeps refusing them**. An admin advancing into `slot_booked` from the
console writes an appointment onto somebody's day as if they made it, and a
test drives the handler at every one of the three and reads the row back
unchanged.

What exists instead is an **override, as a separate route rather than a
relaxation**, for the first two: `POST /admin/collaborations/{id}/on-behalf/
book-slot` and `/on-behalf/confirm-address`. The pattern is the budget
override and trust revocation — outside the lane on purpose, admin-only, a
reason required, audited as its own action with the state at the moment of
the decision. It is a different door rather than a flag on the old one
because the refusal has to stay *true of the state machine*: a relaxed
`advance` would be one more branch that writes the state directly, and the
whole reason the override is safe is that it does not — the booking goes
through `_claim_slot`, so the only way to be booked is still to hold one of
the campaign's real seats, under the same conditional increment, the same
venue rules and the same handshake. **`received` has an override too now,
on different terms: evidence, not a reason, is what makes it honest.** It
was deliberately left out, because an admin asserting that a parcel arrived
with only a sentence behind it records a guess — and `received` starts the
creator's content clock. `POST /on-behalf/mark-received` refuses without a
courier tracking link (`http(s)` only) or a proof photo, both stored inside
`delivery.received_on_behalf`; the photo goes to private storage and leaves
only through the audited `GET /on-behalf/received-evidence`, fetched by the
console as a blob. The comment beside `ON_BEHALF_STEPS` carries the reasoning.

- **The record says who, when, why — and, by existing, that it was an
  override.** `slot_booked_on_behalf` lives beside `slot_booked_at` and is
  `$unset` wherever the seat is handed back (decline, revert, the creator's
  own cancel), so a creator who re-books after a declined override reads as
  having booked it themselves; the creator's own claim writes the key as
  `None` explicitly so a stale marker cannot be inherited.
  `delivery.address_confirmed_on_behalf` lives inside the confirmation it
  describes. `_on_behalf_block` is the one reader and absent means the
  creator did it. The audit actions are `collaboration.book_slot_on_behalf`
  and `collaboration.delivery_address_confirmed_on_behalf`, never the
  creator's own action with a different actor — "who booked this" is exactly
  the question the log is asked about these rows.
- **A row WeAre moved renders differently everywhere it appears**, and if the
  only visible difference were in the audit log this would have failed. The
  block rides on `_serialize_collab_row`, `get_application`,
  `_serialize_admin_collab` and `_roster_rows`; `_process_flow` has
  `*_on_behalf` action keys so the next-action line every surface prints
  says "booked by WeAre on the creator's behalf" rather than "booked";
  `_creator_next_action` says it in the creator's own voice.
  `components/collab/OnBehalfNote.jsx` is the one renderer, on the creator's
  card, the shared application screen and the admin collaboration page, and
  the manager's roster carries a pill — the person at the door should know a
  seat the creator never chose is the one most likely to be a no-show. The
  component never asks what role is looking; the caller passes the voice.
- **The creator is told every time**, by name and with the reason —
  `slot_booked_for_you` / `address_confirmed_for_you`, routed like the
  existing slot notifications, and told what to do if it is wrong (release
  the slot; say so before the parcel is sent). The reason is written to the
  person it is about, and the dialog says so: "you asked us on the phone" is
  a reason, "ops" is not. The runner and the brand are told it was booked
  *for* the creator, not that the creator booked.
- The address override confirms the address **on the profile** and refuses a
  blank one with the creator's own `no_delivery_address`, because confirming
  nothing is how a parcel still goes nowhere. That check is what makes it
  the harder of the two to reach.
- `can_book_on_behalf` / `can_confirm_address_on_behalf` are decided
  server-side on the application and admin-collaboration payloads and
  offered only at `commercial_agreed`, admin only — `weare_team` reaches the
  page and does not get the button, the split the budget override makes.
  `test_on_behalf_overrides.py` drives all of it and reads the database back.

#### The brand's steps, on a brand-run brief

The same pattern for the four steps that are the brand's
(`ON_BEHALF_BRAND_STEPS`): `/on-behalf/accept`, `/approve-draft`,
`/request-draft-changes` and `/approve-content`. **Brand-run only** — on a
weare-run brief those steps are already ours and the ordinary routes take
them, so the override 409s `weare_run` rather than "acting for" nobody — and
the campaign's brand must be verified (`_campaign_brand_verified_or_409`,
because `_verified_brand_or_403` waves an admin through).

- **Each override calls the owner's own implementation**, extracted for the
  purpose: `_record_delivery_received`, `_accept_applicant`,
  `_approve_draft_decision`, `_request_draft_changes_decision`,
  `_approve_content_decision`. The owner's route is now a door plus one call
  into the same function, so the budget cap, the capacity check, the terms
  snapshot, both disclosure checkpoints and the notification cannot differ
  between them. The source-reading tests that looked inside the route
  bodies (`_campaign_audit_context`, the `_set_agreed_amount` call-site list,
  the send-back reason) point at the helpers now.
- **The review window is settled first** on both draft overrides, so a draft
  the clock already approved is a 409 rather than a second approval in the
  brand's name.
- The record lives beside the decision it describes (`accepted_on_behalf`,
  `draft_approved_on_behalf`, `draft_changes_requested_on_behalf`,
  `content_approved_on_behalf`); the audit action is `*_on_behalf` with the
  state before and after; the **brand** is told (`brand_step_taken_for_you`),
  because it is the party the step was taken for, and the creator hears the
  ordinary outcome.
- **`_on_behalf_actions` is the menu**, decided server-side: admin only,
  nothing under a dispute, the creator's acts by the campaign's ladder, the
  brand's only on a brand-run brief. `components/admin/ActOnBehalf.jsx` draws
  it on the collaboration page as one "Act on behalf of" menu grouped
  **Creator** / **Brand**, and one dialog collects what the act needs (a
  reason naming who reads it, the disclosure box on an approval, the
  creator's note on a send-back, evidence on an arrival). `OnBehalfNote`
  renders every step in both voices, now on the brand's applicant board too.
- `test_on_behalf_acts.py` drives all five beside the owner's route on an
  identical world and compares the rows; break-tested (dropping the freeze,
  the evidence check or the record each fails it).
- **A `FormData` through `api` needs the multipart header.** The client's
  default is JSON, and the mark-received upload went out under it and failed
  validation with nothing on screen. Caught driving the menu in a browser.

### The draft gate

`content_submitted` carried a link to something already live, so the brand's
first sight of the content was after the creator's followers had had theirs and
"can we change the caption" was a request to delete a post.
`draft_submitted → draft_approved` sit between `attended` and
`content_submitted`, and the routes are `/drafts/{collab_id}/…`.

- **Optional per campaign, and absent reads off.** `_requires_draft_approval`
  returns False for a campaign with no such field, which is every campaign
  written before it existed. **There is no backfill, deliberately** — that is
  the whole migration guarantee: anything already past `attended` keeps the path
  it started on, because the two states are simply not on its ladder. New
  brand-run campaigns default it *on* at creation; the creation default and the
  reader default differ on purpose, because one is a policy for new work and the
  other is a promise to old work.
- **`_collab_ladder(campaign)` is the one reader of "which states does this
  campaign walk"**, and `_next_collab_state` / `_previous_collab_state` /
  `_lifecycle_for` all take the campaign. A collaboration *standing* on a draft
  state falls back to the full ladder whatever the campaign now says — a toggle
  flipped mid-flight must not strand somebody on a state with no way forward.
- **A live link is refused before the draft is approved.** `submit_collab_content`
  accepts from `draft_approved` on a reviewing campaign and from `attended`
  otherwise; accepting `attended` on both would be the route around the gate.
  `can_submit_content` on the creator's row mirrors it exactly.
- **Two ways in, because one of them fails on the phone this runs on.** A
  finished reel is often several hundred megabytes and a creator on mobile data
  would publish it rather than watch a bar crawl, so an unlisted link is a
  first-class option. Both routes go through `_record_draft`, so the file and the
  link cannot diverge in state, audit or notification.
- **The file lands in `PRIVATE_UPLOAD_DIR`** — the same reasoning as the brand's
  verification documents, and the opposite of a cover image. An unpublished draft
  is the one thing here that must not be one guessed URL away from the internet.
  `_serialize_draft` returns no path; the only way out is
  `GET /drafts/{id}/file`, audited. `sniff_draft_type` reads the leading bytes
  (ISO-BMFF `ftyp` at offset 4, EBML for WebM, the image signatures) and refuses
  a PDF, which is a valid *document* and not a draft.
- **The reviewer follows `execution_owner`**, through `_question_staff_may_see` —
  the same reader the question threads use, not a second copy. 404 behind all
  three doors.
- **A send-back requires a note** and `$inc`s `draft_revision_count`. Two
  revisions is a conversation; five is a brief that was never clear, and only a
  counter shows the difference. The note rides back to the creator's card as
  their next action, and a new draft clears it while the count survives.
- A draft is **not** in `DELIVERED_COLLAB_STATES` — performance is measured on
  published content, and a draft has no reach — but both states are in
  `COLLAB_GROUP_ONGOING`, and `_roster_rows` counts them as having turned up.

### When nobody answers: the review window

A draft used to wait at `draft_submitted` for as long as the reviewer took,
and the creator — who had shot the thing and could not publish it — was the
one party with no way to move it. `draft_review_days` on the campaign (1–14,
default `DEFAULT_DRAFT_REVIEW_DAYS` = 3, the brand sets it, an admin can
override it) is how long the reviewer has; after that the draft approves
itself. **Not a new state** — the same `draft_submitted → draft_approved`
move, made by the clock.

- **The deadline is stamped when the draft goes in** (`_record_draft` →
  `draft_review_deadline_at`), recomputed on every resubmission, and cleared
  by a send-back. The window is a fact on the row, so changing the campaign's
  setting reaches drafts sent afterwards, never the one somebody is already
  waiting on.
- **`_approve_draft_by_window` is the one writer**, a conditional
  `find_one_and_update` whose filter is the selection's (`_due_review_filter`:
  still `draft_submitted`, deadline passed, not paused, no open dispute). Two
  sweeps reaching one row approve it once, and a row a person answered a
  second earlier is not touched. The record says `draft_approved_by:
  "system_auto"` and `draft_approved_via: "review_window_elapsed"`, the audit
  line has actor role `system_auto`, no id, and the reason
  `brand_review_window_elapsed` — **never the brand's id**, because nobody at
  the brand approved anything, and a record saying they did is the one thing
  an audit trail must be able to disprove.
- **It approves a draft, not a disclosure.** No `_disclosure_record` is
  written; the second checkpoint at `approve_content` still waits on a person
  ticking the box against the live post.
- **A dispute is a pause.** `"dispute.state": {"$ne": "open"}` is in both the
  selection and the write filter — the existing freeze, read rather than
  copied into a second flag. Time spent frozen is **not** given back (the
  admin's extend is the remedy); time spent under an admin pause is, on
  resume.
- **Who drives it: the existing `_lifecycle_loop`**, step 7 of
  `run_lifecycle_chasers` (`_settle_due_review_windows`), plus `POST
  /admin/jobs/draft-auto-approvals` for a hand-run, plus **lazy settlement**
  on the three reads that show a draft (the application screen, the admin
  collaboration page, the creator dashboard) through the same function — so a
  row that is due reads as approved even on a box whose loop is off. No
  shared-secret cron route was added: there was already a scheduler, and an
  unauthenticated trigger is a surface to defend for no gain. On Railway the
  loop runs only while one instance is up with `LIFECYCLE_INTERVAL_SECONDS` ≠ 0.
- Told: the reviewer once at `DRAFT_REVIEW_REMINDER_HOURS` (24) remaining
  (`draft_review_due_soon`, claimed per deadline so an extension earns a fresh
  reminder), and both sides on approval (`draft_auto_approved`), worded as the
  window running out — through `_tell_draft_reviewer`, which is the routing
  `_record_draft` uses, extracted so the three cannot reach different people.
- **The admin's four controls are admin-only**, not `CONSOLE_ROLES`: extend
  (`days` 1–14, counted in `draft_review_extensions`), pause, resume and
  approve-now, each costing a reason and auditing with before and after.
  Approve-now is `draft_approved_via: "admin_forced"` under the admin's own id.
- The browser words it (`lib/reviewWindow.js`): the server ships the deadline
  and flags, never "in 2 days", which is stale a minute after it is sent.
  **Days are IST calendar days** like every other date here — this rule wins
  over "the viewer's timezone", and a node-driven test pins it from a browser
  in Los Angeles. `ReviewWindowNote` (in `components/collab/`, so the creator
  chunk does not carry the console's dialogs) renders on the reviewer's screen
  beside the send-back, the creator's card and the admin's view, with the
  exact instant on hover and in the accessible name.

### Proof that a story ran

**An Instagram story is gone in twenty-four hours.** A creator posts one,
submits the link, and by the time anybody reviews it the URL answers with
nothing — so a story deliverable was the one thing on this platform that could
be asked for, delivered, and then not verified. The brand's options were to
take somebody's word for it or to refuse work that had actually happened, and
the screenshot everybody was already sending over WhatsApp was on nobody's
record.

`content_proofs` on the collaboration, through the same magic-byte-sniffed,
privately stored upload the draft gate uses.

- **Required exactly where the brief counted stories.** `_requires_story_proof`
  reads `deliverable_items`, never the sentence: "a few stories" is the prose
  that field exists to replace, and a requirement that fired on a guess would
  block deliveries on the whole back catalogue the morning it deployed. Absent
  structure reads as **no requirement**, the usual rule.
- **On a stories-only brief the link becomes optional** (`_story_only_ask`).
  Demanding a URL there means demanding a field whose value is known to be
  useless, and a creator who cannot submit without one will paste something
  that is not the work. Where anything else was asked for, the link stays
  required. `content_url` is `None` rather than `urls[0]` on such a delivery —
  the singular field had no guard and would have thrown.
- **`_content_submission_refusal` is the one decider**, returning the sentence
  rather than raising it (the shape `_scheduling_refusal` uses), so the submit
  route and the `proof` block the form reads share it instead of one of them
  being a second implementation. The form asks nothing for itself: `required`,
  `link_optional` and the count all arrive from the server, and the creator's
  primary button says "Send your screenshots" off the same flag.
- **Private storage, for a stronger reason than the draft.** A story screenshot
  routinely catches the viewer list, a DM notification or the insights panel,
  none of which the creator meant to hand over. `PRIVATE_UPLOAD_DIR`, no path
  in any serialiser, and the only ways out are the creator's own read and
  `GET /collaborations/{id}/content-proof/{id}/file` — on the notes router,
  because that door already answers "may this person read this collaboration"
  for all three staff audiences with a 404 behind each. The reviewer's read is
  audited; the creator's own is not, because a log line per thumbnail is noise
  in the one place somebody goes looking for who saw what.
- **The same doors as content submission**, deliberately (`_own_collab_for_proof`
  reads `_content_submission_states`): a screenshot a creator cannot attach at
  the moment they are submitting is a requirement with no way to satisfy it,
  and one they can still swap after the work was accepted is evidence that
  changes after the decision. `_refuse_if_disputed` is on both write paths.
- Removing takes the file with it. A screenshot the creator withdrew is not a
  record of anything, and keeping the bytes of somebody's private screen after
  they asked for them to go is the opposite of what this storage is for.
- `_safe_download_name` strips what a `Content-Disposition` header cannot
  carry. The uploader's filename never touches the filesystem, but it is
  echoed into a response header, and a quote or a newline in it is a header the
  client parses differently from the one we sent.
- Surfaces: `components/collab/StoryProof.jsx`, two halves of one file —
  `StoryProofUpload` inside the creator's submit dialog and `StoryProofReview`
  on the shared application screen. Both fetch each image as an **authenticated
  blob**, never an `<img>` pointed at the backend: the cookie is
  `SameSite=None`, so a bare URL rides along in production and silently does
  not on a plain-http laptop. The 9:16 ratio is on the container, so a
  screenshot that never arrives still occupies the space it claimed.

## Who runs a campaign

`execution_owner` on a campaign, `brand` or `weare`. It is what applications
are **routed on**, which is the job it exists to do: before it, every new
application went to the brand's manager whether or not the brand had asked us
to run the campaign, so a brand that handed one over still got paged for every
applicant and no WeAre manager was told at all.

- **The product is managed-only, so a brand no longer picks.** Every
  brand-posted brief is `weare`: `NEW_CAMPAIGN_EXECUTION_OWNER` is the create
  default, `create_brand_campaign` ignores whatever the payload carried, and
  `_refuse_brand_execution_choice` refuses any change on the edit path with
  `managed_by_weare`. Only `PATCH /admin/campaigns/{id}` can make a campaign
  brand-run, and it skips every guard here. `_refuse_late_execution_handover`
  — which used to allow the change while the brief was a draft — is **gone
  rather than kept**: with the absolute guard in front of it no input could
  reach its branches, and a guard that cannot fire is the shape this codebase
  keeps finding bugs in.
- **`DEFAULT_EXECUTION_OWNER` is `weare` too, and the promise to old work
  moved into the data to let it be.** The reader's default was `brand` for one
  reason: thousands of campaigns predate the field, and reading absent as
  `weare` would hand every historical brief to a manager who was never told.
  That made one constant do two jobs — describe the product *and* protect the
  back catalogue — and the jobs pull opposite ways once every brief is ours.
  So `backfill_execution_owner` stamps `LEGACY_EXECUTION_OWNER` (`brand`) on
  every pre-field campaign, `_startup` awaits it before FastAPI serves a
  request, and the reader is free to say the true thing about a row nobody has
  said anything about: we run it. This is the deliberate opposite of the split
  `requires_draft_approval` keeps — there the old work is protected by the
  reader because there is no backfill; here it is protected by the write.
  A promise kept by a backfill has to be **driven** to count, so
  `test_managed_and_commission.py` runs it against a database and reads the
  rows back rather than asserting the constant.
- **`_execution_owner_query` derives which side is `$ne` from the constant**,
  rather than writing `brand` and `weare` in. The default side has to match a
  document with no field — an equality test there returns nothing on a box
  whose migration has not run — and hardcoding which side that is is how the
  filter and the reader came to disagree when the default moved.
  `_execution_owner(campaign)` is still the only reader — pure, DB-free, never
  `None`, because every surface has to print one of two words.
- `weare_run_reason` is now always set on a brand-posted brief:
  `MANAGED_BY_DEFAULT_REASON` (`managed`) where it is simply the product, and
  the specific code where the *shape* of the work is why. Both are ours;
  only one has something particular to say, and the form shows the specific
  sentence where there is one — "we run launches" and "we run everything" are
  different offers. `MANAGED_BY_DEFAULT_SENTENCE` and `REFUND_POLICY_TERMS`
  ride on the create response and are mirrored in `lib/execution.js` with a
  drift test, because the form renders both *before* a campaign exists.
- **It never disagrees with `manager_id`.** Assigning a WeAre manager sets
  `execution_owner: "weare"` in the same write — there is no such thing as one
  of our managers running a campaign the console calls brand-run. Going the
  other way, a `weare` campaign is created with `_NO_CAMPAIGN_MANAGER` rather
  than the brand's own person, which would route applications straight back to
  the brand that asked us to take it on.
- Routing, in `apply_to_campaign`: `weare` tells `notify_weare_team` (the
  assigned manager, or **every admin** when nobody is assigned — otherwise a
  campaign we have taken on but not staffed is the one arrangement where an
  application reaches nobody) and still tells the brand through
  `_tell_brand_manager_unless_managed`, which is being informed rather than
  being asked to act. `brand` tells the brand's manager, as before. Admins see
  and act on everything either way; none of the admin endpoints are scoped by it.
- A brand may not change it **at any status**, which is stronger than the
  windowed rule it replaced. The guard is `_refuse_brand_execution_choice`,
  and the admin route deliberately does not call it — the same shape as
  `_refuse_brand_barter`, and for the same reason: the brand edit loop copies
  the payload generically, so an unguarded field rides along with everything
  else.
- Filtering for the **default** side is `$ne` on the other, not an equality
  test — campaigns predate the field, and a filter that only works after a
  migration has run returns nothing on a box that has not restarted. Same
  reasoning as `showcase`. With the default at `weare` that means `weare` is
  `{"$ne": "brand"}` and `brand` is the equality test, which is the reverse of
  how it read before and is exactly why the function computes it rather than
  spelling it out. The backfill still derives `weare` from a WeAre
  `manager_id` before falling back to `brand`.

`lib/execution.js` is the frontend half — the two words, the three audiences'
wording, and the reader with the same default. `ExecutionBadge` / `ExecutionNote`
are one component rather than a pill per console, because the point of the field
is that the admin, the brand and the creator agree about it.

### The two shapes that are ours whatever the brand picks

A **launch** and a brief for more than `large_campaign_threshold()` creators
(15, stored and admin-editable) are `weare` however the picker was set. Both
are about the shape of the work rather than about the brand: a launch is one
evening with no second attempt, and twenty creators is twenty bookings, twenty
briefings and twenty people through a door on the same night.

- **`_weare_run_reason(campaign_type, creators_needed, threshold)` is the one
  decider**, and it is pure — it takes the two facts rather than a document,
  so create (which has a payload), edit (a document with an update laid over
  it) and the form's own explanation ask the same question. Returns
  `(code, sentence)` or `None`, the `_scheduling_refusal` shape.
- **The sentence is the offer, not the refusal.** A brand is not losing a
  campaign, it is getting a manager on the one where it matters, and both
  sentences end by saying they still post it and approve the work. The form
  **replaces the picker with it** rather than leaving a choice the server is
  about to override.
- **More than fifteen is sixteen.** An off-by-one moves every fifteen-creator
  brief onto our desk, so the comparison is `>` and a test pins both sides.
  An absent or unparseable headcount reads as *not* large — the usual
  absent-reads-safe rule.
- **Crossing the line on an edit hands it over**, writing `execution_owner`,
  `weare_run_reason` and `_execution_manager_fields` in one write, auditing
  `campaign.execution_handover`, and telling the brand **and**
  `notify_weare_team` — which falls back to every admin when nothing is
  assigned, exactly the state a fresh handover leaves behind. Editing back
  under the line returns it: the rule is about the work, and a brief cut to
  four creators is a four-creator brief again.
- **A brand cannot take one back** (`_refuse_late_execution_handover`, 409
  with `weare_run_launch` / `weare_run_large`), and that check comes *before*
  the draft-status question because it is the stronger of the two — this one
  has no editable window at all. An admin is not held to it, the same
  asymmetry `_refuse_brand_barter` has.
- The threshold rides on `GET /brand/profile` as `execution.large_campaign_
  threshold`, and `weareRunReason` in `lib/execution.js` **takes it rather
  than knowing it** — a number the form hardcodes is a form arguing with the
  route it posts to the day an admin changes it. `GET`/`PUT
  /admin/settings/large-campaign` is the editor, **admin-only**: a brand that
  could raise the threshold could opt itself out of the rule.
- The form posts `weareRun ? "weare" : executionOwner`. Sending the picker's
  old value would fail the whole save on the edit path over a field the form
  is no longer showing.

## One application, on its own screen

`components/application/ApplicationDetail.jsx`, rendered at **two routes off one
component**: `/admin/applications/:id` and `/brand/applications/:id`. Sharing it
is the point — the admin and the brand used to read the same collaboration
through different endpoints and describe it differently, which is how an
approved application went on showing as pending in one console and approved in
the other.

- `GET /applications/{id}` serves both. Access is `_note_readable_collab_or_404`
  — the same three doors as the work notes the screen embeds, a 404 behind all
  of them — and the creator block goes through `_brand_visible_creator`, so the
  shared payload carries no contact detail for either role.
- **The client never asks "am I an admin".** Every action arrives in `actions`,
  decided server-side, so neither console offers a button the API will refuse.
  A unit test greps the component for role checks.
- `_NEXT_ACTION` is one table saying who is waited on at each state, and
  `_lifecycle_for` ships the whole ladder with the response. The status bar
  draws what it is given; rebuilding `COLLAB_STATE_ORDER` in the client would be
  a second copy of the state machine to keep in step.
- An exit (`declined`, `cancelled`, `withdrawn`) is **the bar stopping, not an eleventh
  step** — it is said in words rather than drawn as a box.

### What a brief pays, at the fee step

`_resolve_agreed_amount(campaign, supplied)` is the only place that decides, and
**both writers go through it** — the admin's `advance_collaboration` and the
brand's `brand_record_agreed_amount`. Two paths to one state is how two states
drift apart.

- `negotiated` — an amount is **required**; there is no fee until somebody
  agrees one. The UI disables the button rather than producing a 422.
- `fixed` — prefilled from `budget_per_creator` and **locked**. A supplied
  figure is accepted only if it matches, so a stale form cannot rewrite a
  commercial per creator.
- `barter` — **no amount, and `None` rather than `0`**. Zero reads as "agreed,
  nothing" on every surface that shows money.

This step used to demand a figure whatever the campaign was, so a **barter
collaboration could never leave `accepted`** — and `AgreedAmountPayload.agreed_amount`
is now optional for that reason: the model cannot see the campaign, so it must
not decide.

After the fee, **the next action is the creator's** — they book, or on a
`personal_table` they pick a time inside the window. Both notifications say so;
neither quotes a rupee figure on a barter brief.

### How the fee got there

`negotiation_history` on the collaboration: `{at, kind, amount, currency,
by_role, by_user_id, note, source}`, append-only. A fee used to be one number
with no account of how it was reached, so "we agreed twelve on the call" and
"the creator asked for fifteen" were both somebody's memory.

- **`_set_agreed_amount` is the only writer of `agreed_amount`** — it
  `$push`es the entry and `$set`s the figure in one conditional update, so the
  two cannot disagree and a lost race writes neither. Five call sites go
  through it (brand accept, partial delivery, the brand/admin fee route, the
  console advance, a mediated partial release) plus the demo seed.
  `test_negotiation_history.py` walks the AST of every backend module for any
  other collaboration write naming the field — including the indirect
  `update["agreed_amount"] = …` shape — and for any `$set`/`$unset`/`$pull` on
  the history. No payload model carries it, so no route can be handed one.
- `_create_application` opens the thread with the creator's quote as an
  `offer`; declines append a `decline` with no figure. Corrections are new
  `adjust` entries — nothing is edited.
- **A staff correction is `source: "admin_adjustment"` and costs a note**
  (422 otherwise). `fee_note_required` on the application's `actions` tells
  the form when, so the button agrees with the route.
- **Barter writes no amount**, on any entry, and the serializer drops one if it
  ever finds one; the brief's `barter_description` stands where a number would.
  Accepting a barter applicant used to record their quoted rate as the fee.
- **Who reads what** (`_serialize_negotiation`): creator, brand and campaign
  manager get which side moved, never `by_user_id` or `source`, and notes with
  phone numbers and emails scrubbed — a note is free text and
  `_brand_visible_creator` governs fields, not what somebody typed. The admin
  gets everything. **The note boxes feeding this say the creator reads them**:
  the brand's accept note was "for our team" and the partial-delivery reason
  was never served at all, and both now land in a history the creator sees.
- `backfill_negotiation_history.py` is one-off and **not run on startup**: dry
  run by default, `--apply` to write, idempotent because its write filter is
  its selection. Each pre-existing fee gets one `accept` entry, `by_role:
  "system"`, `source: "backfill"`, at the best timestamp the row has; the UI
  labels it "recorded before history tracking". Barter is skipped.

## How a creator actually gets paid

There was nowhere to record it, so every payment meant chasing an account
number over WhatsApp and typing it into a bank portal from a chat window.
`payout_method` is `upi` or `bank`, with `payout_upi` or the three bank fields
(`payout_account_name`, `payout_account_number`, `payout_ifsc`) beside it.

- **`_payout_method(profile)` reads absent-with-a-UPI-id as `"upi"`.** The
  field is new and the UPI id is not, so the other reading would make every
  currently payable creator unpayable the moment this deployed. Same
  absent-reads-safe rule as `_compensation_type` and `_execution_owner`.
- **`payout_missing` is the one definition of what is still needed and
  `payout_ready` is `not payout_missing`** — one function, so the gate at
  `in_payment`, the creator's own progress panel and the admin's payment row
  cannot disagree about whether somebody can be paid. It names the fields in
  words a person would use ("an IFSC code"), because "payout_ifsc" is not a
  thing anybody can go and find.
- **It is not part of completeness and not asked at signup.** A PAN must not be
  the price of being looked at — the same reason `_profile_completeness` leaves
  payout out — and this is required to reach `in_payment`, which is the moment
  it is actually true.
- `IFSC_RE` and `ACCOUNT_RE` refuse a shape that cannot be an IFSC or an
  account number. A typo caught here is a form field; caught later it is a
  failed transfer somebody has to unpick with a bank.
- **Changing any of it re-triggers review.** Every payout field is in
  `MATERIAL_PROFILE_FIELDS` — the account money goes to is exactly the kind of
  change worth looking at again — and re-review is the existing
  `pending_review` flag, never a downgrade.

### Masked, and never brand-facing

`mask_tail(value, keep=4)` is the only thing that shortens one of these, and
`_masked_payout(profile)` is what an admin surface receives. `None` stays
`None`: a masked blank would read as a number nobody can see rather than a
number nobody has.

- **Brands receive none of it, at any state.** The fields are in
  `BRAND_FORBIDDEN_CREATOR_FIELDS` and off `_BRAND_VISIBLE_CREATOR_FIELDS`, so
  the leak test that plants values and searches every brand response shape
  covers them the way it covers the phone number and the map pin.
- The UPI mask keeps the `@handle`, because that half is what tells two ids
  apart when somebody is checking they are paying the right person, and it is
  not the secret half.
- The **payments export is the one place the real values may go** — the same
  exception `EXPORTS_WITH_CONTACT` already carves out, for the same reason:
  somebody is reconciling a bank statement, and a masked account number is
  useless to them. `_payout_columns(snapshot, profile)` builds them, and **the
  snapshot on the payment wins over the live profile**: what matters for
  accounting is where the money actually went, not where it would go today.

### PAN and withholding

`pan` sits with the payout fields — admin-only, masked the same way, required
before a first payout for the same tax reason it is collected at all.

**Nothing here computes a tax rate.** `MarkPaidPayload` carries
`tds_applicable` and `tds_amount` and records what the admin typed;
`mark_payment_paid` stores both plus `net_paid`. A withholding rate depends on
the payee's status and the section it falls under, and a rate hardcoded here
would be wrong for somebody and silently wrong for everybody after the next
budget.

- **Three states, not two.** `None` is "nobody has said", `False` is "no
  withholding", `True` carries an amount. The export prints blank, "no" and
  "yes" — a `None` rendered as "no" is a claim we never made.
- A `model_validator` refuses the incoherent pairs: `False` with an amount, and
  `True` with none. Either one produces a payment record that contradicts
  itself, which is the shape an accountant finds a year later.
- **There are two mark-paid doors and both carry the fields.** The
  collaboration page and the action queue, and the queue is the one most
  payouts go through — working the queue is the fast path — so a withholding
  field on the detail page alone is TDS recordable in theory and unrecorded in
  practice. A test walks every `/mark_paid` caller under `components/admin/`.
- `ConfirmDialog` takes `extra` (one field) or `extras` (several). A call site
  that builds its config into state must forward **both**: the queue forwarded
  only `extra`, so moving its payout config to the multi-field shape dropped
  every field including the required reference, leaving a correct POST body
  and an empty form. The `/mark_paid` test could not see that — the fields and
  the submit handler are wired in different places — so a second test checks
  the forwarding, and the browser is what caught it.

## Taking it back, and calling it off

Two exits that did not exist. Before them a creator who had changed their mind
could only go quiet — and a brand then shortlisted somebody who was never going
to turn up — while a cancellation after acceptance had no defined handling at
all, so it happened over WhatsApp and left no record of who called it or how
much notice anybody had.

- **Withdrawal is the creator's, up to acceptance.**
  `WITHDRAWABLE_COLLAB_STATES` is `("applied", "verified")`: after `accepted`
  somebody has committed to them and taking it back unilaterally is a
  cancellation, which is a different event with a different name. It writes the
  terminal state `withdrawn`, captures the reason — required, because "one of
  your three applicants is gone" is not something anybody can act on — and
  notifies whoever runs the campaign through the same `execution_owner`
  routing an application uses.
- **`withdrawn` is a fourth terminal state, not a variant of `cancelled`.**
  It is in `TERMINAL_COLLAB_STATES` and `COLLAB_GROUP_ENDED`, has its own
  `_PROCESS_BANNERS` and `_NEXT_ACTION` entries, and the history panel prints
  the two words differently: a withdrawal happens before anybody is committed
  and is the creator's to make, so drawing it as a cancellation puts a black
  mark where there is none.
- **Cancellation records the notice, not a verdict on it.**
  `_days_of_notice(campaign, collab)` is whole days in IST and **can be
  negative** — a shoot cancelled after the fact is a real thing that happens
  and rounding it to zero would hide it. Whether four days is enough is a
  commercial judgement that differs by brand and by venue, so the panel reports
  the number and leaves the judgement to whoever is reading.
- `cancelled_by_id`/`_name`/`_role` are on the record because "the brand
  cancelled" and "we cancelled" are different facts about the same row, and the
  audit line alone does not travel with the collaboration.
- **A kill fee keeps the payment row `pending`** rather than closing it — money
  is owed, and a cancelled collaboration whose payment vanished is money nobody
  chases. Where there is no payment row yet one is inserted, flagged
  `is_kill_fee` and carrying the payout snapshot like any other. The creator is
  told immediately and the message names the amount.
- `_cancellation_history(creator_id=…| brand_ids=…)` feeds **one component on
  two pages** (`CancellationHistory`). The same event is two questions — a
  brand's page asks how often we pull out on people, a creator's asks how often
  this happens around them — and two panels would answer them differently the
  first time one was changed.

## Rejection is not a dead end

A rejected brand could read a WhatsApp message and then had nowhere to go: the
profile stayed open to edit, and nothing turned a fixed profile back into a
queue item.

- The rejection reason is **on the brand's own onboarding page**, quoted, above
  the fields it is about. Telling somebody they failed and not what to fix is
  how a verification queue turns into a support thread.
- Resubmitting goes through the **same** `POST /brand/verification/submit` —
  same required set, same 409 naming what is absent. A second route would be a
  second definition of what a submission is.
- `verification_resubmissions` counts them and rides on the admin's brand page
  and the review queue row. It is context, not a threshold: a third attempt
  might be somebody who cannot read the form, and knowing that is what lets a
  reviewer pick up the phone instead of rejecting again.

## Disclosure, usage rights, and what was agreed

Three facts both sides needed that lived only in somebody's memory. All three
are on the campaign, all three reach the creator **before** they apply, and the
third is frozen the moment a brand takes somebody on.

### The label the post has to carry

ASCI requires a disclosure on content carrying a material connection, and the
liability sits with the **advertiser** — us and the brand, not only the
creator. `required_disclosure` is one of five values (`DISCLOSURE_LABELS`);
`_required_disclosure` is the one reader and **absent reads as the default,
never as "none"** — campaigns predate the field and every one of them still
needed a label, so the other reading would quietly exempt the back catalogue.

- **It is on every campaign, including barter.** The requirement asked for this
  on *paid* campaigns; restricting it there would leave the arrangement that
  most obviously needs it — a free stay, a meal, a product sent over — with no
  disclosure at all. A gifted post is an ad, and the material-connection test
  does not care whether money moved.
- **Free text is deliberately not the shape.** "Pls mention us" is not a
  disclosure, and a reviewer confirming one has to know what they are looking
  for. An unrecognised value falls back to the default rather than rendering
  itself.
- **Two checkpoints, and the approval waits on both.**
  `_refuse_unconfirmed_disclosure` is on `approve_draft` and on
  `brand_approve_content`, so a campaign with a draft gate is checked twice —
  once when the label can still be added for free, and once against the live
  post a regulator could go and look at. A campaign without the gate is still
  checked at the only review it has.
- **`DisclosureCheckPayload.disclosure_confirmed` defaults to `False`.** A box
  that arrives ticked is a box nobody read, and the client has to send it.
- `_disclosure_record` writes **who and when**, not a boolean: "the disclosure
  was confirmed" with nobody's name on it is exactly the record that is no use
  in a complaint. `_serialize_disclosure_check` returns `None` for a stage
  nobody has reviewed — not-yet-reviewed and reviewed-and-absent are different
  facts, and a red cross on every unreviewed draft is a warning people learn to
  ignore.

### What the brand may do with it afterwards

`usage_rights` is `organic_only | paid_usage | full_buyout`, with
`usage_duration_days` where it applies. Before this a creator applied not
knowing whether a reel would be reposted once or run as a paid ad for a year —
very different pieces of work at very different prices, and the single most
common thing to argue about after delivery.

- **Absent grants the narrowest thing.** A campaign written before the field
  granted nothing beyond a repost, because nothing broader was ever agreed;
  reading absent as a buyout would retroactively hand over every piece of
  content on the platform.
- **A period is required exactly where it means something.** Open-ended paid
  usage is a buyout wearing a smaller name and a creator cannot tell the two
  apart, so `paid_usage` demands a duration and the other two refuse one.
  `_usage_duration_days` drops a stray value on a grant that has none.
- `_usage_text` builds the sentence once, so the brief, the application page
  and the frozen terms cannot phrase the same grant three ways. A stored
  `paid_usage` with no period says "period not recorded" — the honest reading
  of a campaign written before the rule, and the one a mediator can act on.
- `lib/campaignTerms.js` mirrors both vocabularies and a unit test fails if
  they drift, the same arrangement `followerTiers.js` and `shootWindows.js`
  use.

### The terms, frozen

Every term lived somewhere that could change underneath it: deliverables and
usage on the campaign the brand can edit, the fee on a collaboration a partial
acceptance rewrites, the cancellation policy in a constant we change in a
deploy. So when two sides disagreed three weeks later, mediation had nothing to
read — the record showed what the campaign says *now*.

`_issue_terms_snapshot` writes `terms` onto the collaboration at acceptance,
which is both the moment both sides commit and — because
`brand_accept_applicant` records the fee in the same write — the first moment
every term is known.

- **Written once and never rewritten.** The filter carries
  `terms: {"$exists": False}`, so two accepts racing produce one snapshot and a
  re-run cannot overwrite what a creator has already accepted. A snapshot that
  tracked the campaign would be a copy of the campaign, which is the thing that
  was already no use.
- `_build_terms` is pure and DB-free, so the same function builds the snapshot
  and could render a preview — somebody being asked to accept terms should read
  the object that gets stored, not a summary of it.
- **An amount or a barter description, never a zero.** `_terms_money` returns
  `None` and a sentence on a barter brief; `0` reads as "agreed, nothing" on
  every surface that shows money.
- `CANCELLATION_TERMS` is frozen in too, so a later change to the policy cannot
  be applied backwards to an arrangement made under the old one.
- **The creator's acceptance is one tap and a timestamp**, and accepting twice
  does not move it: the precondition is `terms.accepted_at: None`, so a second
  tap on a slow connection cannot end up as a later acknowledgement than the
  one they actually made. `accepted_by` is an internal join and never
  serialised.
- **`_serialize_terms` rides on the dispute queue**, which is the whole point:
  mediation reads the record rather than two memories.

**The surface nearly shipped wrong.** The shared `ApplicationDetail` is mounted
at `/admin`, `/brand` and `/manager` and at *no creator route*, so a terms card
living only there would have been a card the one party who has to accept it can
never open. It is on `components/creator/ActiveCampaigns.jsx` as well, and
`_serialize_collab_row` carries `terms` and `can_accept_terms`. Found in a
browser; a test names both now.

## When the two sides disagree

A brand rejecting delivered content, or refusing to pay for it, left the
creator with nothing: the collaboration hung at `content_submitted` forever,
the payment sat unmade, and the only recourse was a WhatsApp message to
whoever answered. `dispute` on the collaboration is the recourse.

- **Raising is for the parties and resolving is for the mediator, and the two
  are never offered to the same person.** The creator and whoever runs the
  campaign may raise one (`_disputable_collab_or_404`, `DISPUTABLE_STATES` —
  `commercial_agreed` onwards, because `applied` is a pitch nobody answered
  rather than an argument about money). An admin resolves it and cannot raise
  one: a mediator who opened the case is not a mediator. A brand on a
  weare-run brief is not the runner and gets a **404**, through
  `_question_staff_may_see` — the same reader the draft review and the slot
  handshake use.
- **`_refuse_if_disputed` is the freeze, and it is on every door that moves a
  collaboration** — accept, decline, the fee, approve, request changes,
  accept-partial, advance, revert, submitting content, marking a payment paid,
  and cancelling. A named list in `test_unhappy_paths.py` holds it, and
  writing that test found three doors that were open: a creator could swap the
  link a mediator was looking at, a payment could go out under a freeze, and
  **a cancellation could end the argument by ending the arrangement** — which
  is the exact move the freeze exists to stop. `cancelled` is one of the four
  outcomes a mediator can choose; going through them is the only way to reach
  it.
- Notes and ratings are deliberately **not** frozen: the paper trail is what
  the mediation gets decided on.
- **`frozen` on the payment is a flag, not a state.** The payment's own states
  say where it is in the payout process; frozen says nobody may move it, and
  collapsing the two would mean a released payment forgetting it was ever
  held.
- `DISPUTE_RESOLUTIONS` is four, and `cancelled` is deliberately among them —
  sometimes the honest answer is that the arrangement should not have
  happened, and forcing a mediator to pick "release" or "refund" records the
  decision as something it was not. `partial_release` demands an amount; every
  outcome demands a note, including the obvious ones, because "released" with
  no reasoning is a decision nobody can defend six months later and the party
  it went against is the one who will ask.
- Only the side that raised it may withdraw it. The other side making a
  dispute go away would mean the freeze protected nobody.
- Both parties are told at every step (`_tell_both_sides`), routed the way an
  application is: the creator always, the runner through `execution_owner`.
- Surfaces: **one `DisputePanel` on all three**, above everything on each —
  a freeze is the situation rather than a section — on the shared application
  screen, the creator's own card, and the admin collaboration page where the
  mediation is actually done. It never asks what role is looking; `actions`
  carries `can_raise_dispute` / `can_withdraw_dispute` /
  `can_resolve_dispute`, and a test greps the component for role checks.
  `DisputeQueue` is the console section, badged `disputes_open` — counted
  separately from the collaboration states because a frozen row is still
  sitting at `content_submitted` and would otherwise hide behind a number that
  says somebody is reviewing content.
- **A refund ends the row, the same as a call-off.** Both resolutions write
  `cancelled` with `active: False`, the note as `exit_reason` and
  `cancellation_type` saying which (`dispute_refund` / `dispute`), and cancel
  the payment. The refund branch used to cancel the payment and leave the
  collaboration on the rung it was frozen on, so the creator's card said
  "payment is being processed" about money that had gone back and the budget
  went on counting it. One terminal state with the kind on a field, not a
  sixth terminal state every read would have to learn; leaving the committed
  set is what releases the budget. **The delivery rungs are disputable now**
  — `DISPUTABLE_STATES` skipped them, so the one ladder with a courier in it
  was the one that could not be argued about.

### Taking a live post down

`takedown` on the collaboration, `TAKEDOWN_REASONS` and a 48-hour window.
Content that was factually wrong, off-brand or legally problematic had no path
at all: the brand messaged whoever they had a number for, and nothing recorded
what happened next.

- **Only on work that is actually live** (`DELIVERED_COLLAB_STATES`). A draft
  that needs changing is the review flow, and pointing somebody at the wrong
  one costs a round trip — so the button is absent rather than present and
  409ing.
- **Deliberately not blocked by the dispute freeze.** A post that is legally
  problematic has to be dealt with whether or not there is an argument about
  the money; those are different questions.
- **Both answers are recorded and neither is assumed.** A refusal requires a
  note and compliance requires nothing: "I took it down" is complete on its
  own, and "it's staying up" with nothing beside it is an answer nobody can
  act on. A takedown that silently never happened and one the creator
  explained they could not do are very different facts, and the second is what
  stops somebody being marked down unfairly.
- `overdue` is **derived on serialize, never stored** — the usual rule: a
  stored flag needs a sweep, and a rule that depends on cron is true on
  Tuesdays.
- `TakedownPanel` is the one renderer, on the application screen, the
  creator's live card **and their past pitches** — delivered work keeps moving
  down that list, and a takedown lands on a `closed` collaboration as often as
  a running one.

## Checked once is not checked

A business verified two years ago still read `verified`, because nothing ever
expired. `VERIFICATION_VALIDITY_DAYS` (365, configurable) is how long a check
stands for.

- **A record with no `verified_at` never expires.** Every creator and brand
  verified before the date was recorded would otherwise lapse on the morning
  this deployed, locking out the whole existing directory to enforce a rule
  nobody had been told about. They get asked the next time they are verified,
  which is the first moment there is a date to count from. Same
  absent-reads-safe rule as `_compensation_type` and `_execution_owner`.
- **A lapse is not a rejection.** `verified` stays true and the history is
  intact; what runs out is our confidence that it is still current, and the
  fix is a confirmation rather than a resubmission. `_revalidate` stamps a
  fresh `verified_at`, counts the confirmation, and **never writes
  `verification_status`**.
- It gates **new work only**: a lapsed brand cannot publish, a lapsed creator
  cannot apply, and everything already running is untouched. That is a matter
  of where the check is *not* — `_creator_block` never reaches into
  `collaborations`, and a test asserts it.
- **Told before it bites.** `_verification_ageing` carries `days_left`,
  `expiring_soon` and `lapsed`, and `VerificationExpiry` renders the same
  prompt on both profiles — on the creator's **dashboard**, not their profile
  form, because the form is the one screen a verified creator has no reason to
  open. It renders nothing outside the warning window.
- A rejected record is not also lapsed: they are refused for being rejected,
  and stacking a second reason on top tells them to fix the wrong thing.

### Suspension that actually blocks

`suspend_creator` wrote `users.status = "suspended"` and **every gate read
`creator_profiles`**, so suspension blocked precisely nothing.
`_creator_block(profile, account)` is the one reader now — suspended, then
lapsed, then awaiting re-check, each with a code and a sentence — and it stays
separate from `verification_status`, because rejecting a verified creator to
remove them would erase the record that they were ever approved.

**Repeated no-shows surface a prompt, never an action.**
`_suspension_prompts` lists creators at or past `SUSPENSION_PROMPT_NO_SHOWS`
(3) who are still in good standing, worst first, **with the denominator** —
three no-shows out of four is a different account from three out of forty, and
a row that omits the second number asks somebody to decide blind. It renders
as a band above the admin action queue, links to the page where the decision
and its required reason are made, and renders nothing when nobody is over the
line. Suspending automatically on a count would take a decision about
somebody's livelihood away from the person who can ring them up and ask.

## How long we keep things

`RETENTION_DAYS` is the table, and it is **served rather than only
documented**: `GET /admin/retention` feeds the console's Retention section and
`Legal.jsx` quotes the same numbers, so the privacy page and the code cannot
say different things. Business documents a year after the verification
decision, drafts ninety days after close, payment records and the audit log
eight years, **and nothing personal at all after an erasure**.

- `purge_expired_documents` takes the file and **leaves a tombstone** — the
  row stays with `purged_at` and no name, because a missing row would read as
  never having held a document at all. Every deletion is audited.
- **A rejected brand's documents are deliberately left alone.** Whether we may
  keep them is one of the open legal questions, and deleting on a guess is the
  one move that cannot be undone if the answer comes back the other way.
- **Flagged, never invented.** `needs_legal_review` travels with the response
  and the panel says so on screen; the `NEEDS A LAWYER` block in `Legal.jsx`
  names the table as the working answer and narrows the open questions to two:
  how long a *rejected* business's papers may be held, and whether an audit
  line naming a person is a record we must keep or personal data we must
  erase. Where those two duties conflict the code keeps the line and erases
  the name — somebody has to say whether that is right.

## When a brand owes us money

The moment was undefined. `brand_invoice_state` existed with four values and
nothing ever moved it, so "past due" was not a thing this system could think.

- **`brand_invoice_state` is the stored key** — `pending | sent | settled |
  void`. Three readers asked for `invoice_state`, which no payment document
  has ever had, so the export's invoice column and both admin payment payloads
  were a blank that read as "nobody has invoiced this" for every invoice ever
  issued. A test greps for the wrong spelling.
- **Issuing stamps the date it falls due**, from `payment_terms_days()` (14,
  configurable), and `_invoice_due_at` prefers the stored date — so shortening
  the terms cannot retroactively make a brand late for an invoice it was told
  it had a fortnight to settle. `void` is written only by the refund path and
  is **not settable by hand**: typing it on a live invoice is how a debt
  disappears with no record of who decided that.
- `_brand_overdue_invoices` reaches the brand **through the campaign** —
  there is no `brand_id` on a payment, the same join the erasure code had to
  learn.
- **Money owed stops new work, not work under way.** `_verified_brand_or_403`
  refuses a publish; campaigns already running are untouched, because the
  creators on them did nothing wrong and punishing them for the brand's
  accounts payable is the one outcome worse than the debt.
- **The override is admin-only and reasoned.** An invoice is overdue because a
  brand is not paying, or because our own accounts sent it to the wrong
  address — and blocking a good client over the second is worse than the
  problem the block solves. `BrandInvoices` on the admin brand page shows what
  is owing, the override with who granted it and why, and the way to put the
  block back.

### The operating numbers, in one place

Four stored settings with an editor: the nine SLA targets, the verification
validity, the payment terms and the reschedule limit. Three of them had a
stored setting, an editor endpoint and **no form anywhere**, which is a number
that needs a deploy to change with extra steps. `PlatformSettings` is the
section; `NumberSetting` is one control rather than three near-copies.

**The fixed-height half goes first and the variable-height half last.** The
targets are one row per target and nothing in the browser knows how many that
is until they load, so anything below them moves when they arrive — measured
at 0.19 CLS, and no skeleton height can be right for a list whose length is
itself a setting. The three single-line rows are a shape the page does know.

### Measured after the bands went in

Same method as everywhere else — API delayed 700ms, CLS read through the
Performance Observer, at 390 and 1280:

- Creator dashboard **0.0000** at both widths with the revalidation prompt,
  the dispute panel and the takedown panel on it.
- Admin disputes, retention and settings **0.0000**. Retention and the SLA
  targets were 0.043 and 0.19 before their headings were moved out of the
  loaded branch: a page's own name is not something it has to fetch, and a
  fixed-height skeleton standing in for a list of unknown length is a shift
  every time the guess is wrong.
- The action queue is **0.0069**, from the suspension band arriving above the
  header. It is fetched inside the queue's own `Promise.all` so it lands in
  the same commit as the rows — that took it from 0.055 — and the remainder is
  a band that renders nothing most of the time and therefore cannot reserve
  height. Reserving one on every load to avoid it would be the worse trade.

## The anonymous creator survey

`/survey`, server-rendered, and `creator_survey_responses`. It asks creators
about brands that went quiet, fees that changed after being agreed, and work
they were never paid for — so **anonymity is the design constraint rather than
a setting on top of it**, and several decisions cost analytical convenience on
purpose.

- **No auth, no cookie, no session, no account.** `POST /public/survey/creator`
  sits on the public router beside the other unauthenticated reads, and a test
  asserts the handler declares no `Depends` at all.
- **The stored row is the answers, a date and a schema version.** Nothing
  derived from the request: no `request.client.host`, no header, no user agent.
  `_SURVEY_STORED_KEYS` is the whole shape and a test asserts the written keys
  equal it exactly, so a field added to the payload cannot reach the database
  without somebody adding it there on purpose.
- **The rate limit is in memory and the IP is never written.** `_SURVEY_RATE`
  is a module dict keyed by address that forgets on restart; three an hour,
  twenty a day. The comment says plainly that the next person here will reach
  for storing it — for a better limit, for abuse forensics, for deduplication
  — and that a durable limit means a smaller window, not a stored address. A
  missing address is allowed through: refusing would turn a proxy
  configuration into a wall in front of the survey.
- **`submitted_on` is a date, not a timestamp.** A precise instant plus a
  known WhatsApp send time singles somebody out in a small sample, which is
  the sample size this will have.
- **One submission per device is a `localStorage` flag and nothing else.** No
  fingerprinting — a test sweeps the page for `canvas`, `getContext`,
  `AudioContext`, `webgl`, `screen.width`, `navigator.plugins` and
  `hardwareConcurrency`. It is bypassable and that is correct: the alternative
  is identifying people in order to stop them answering twice.
- **Nothing is audited.** The one write path in the product that leaves no log
  line, because `audit()` has an actor field. Driven and read back rather than
  grepped, so a call added inside a helper still fails.
- **No field anywhere can hold a government ID.** Question 13 asks *whether*
  somebody has a PAN; `_survey_id_refusal` refuses a PAN or Aadhaar typed into
  free text, with a message saying which, because a respondent who typed one
  needs to know we are not keeping it. Refused rather than stripped — silently
  removing it would store a sanitised answer while they believe they sent the
  number.
- **The limit we cannot promise is stated in the module.** Railway's proxy and
  Atlas record connection metadata including IPs, outside this application. We
  neither store nor read them and nothing joins them to a response. Written
  down so nobody tells a respondent something stronger than the truth.

**An Indian mobile with its country code is also twelve digits**, and the first
Aadhaar pattern refused `+919876500042` — an honest answer thrown away with a
confusing message, caught by the test that plants a phone number. So the
pattern requires the run to start 2-9 (an Aadhaar never begins 0 or 1) and lets
through a run beginning `91` followed by 6-9. That overlaps a real Aadhaar
starting `916`-`919`, and the trade is deliberate: a phone number somebody
typed is personal data of the same kind as the name they signed — kept as
typed and warned about — whereas refusing it loses the answer. Each candidate
run is checked at its own position, so one phone number in a long answer does
not excuse a real Aadhaar later in the same one.

### Two doors, one decider

`_survey_refusal` and `_store_survey_response` are shared by the JSON endpoint
the page's `fetch` uses and the plain `POST /survey` it falls back to, so the
two cannot disagree about what a valid response is. **The page works with
JavaScript disabled** — verified in a browser with `javaScriptEnabled: false`:
fourteen questions render, the form posts the ordinary way and the thank-you
page comes back. Refusals are **plain sentences rather than codes**, because
the thing reading them may be running no script.

- One page, one scroll, no pagination: a multi-step form on a phone loses
  people at every step, and this one is opened from a WhatsApp message by
  somebody who has not decided to spend four minutes yet. The length is said
  honestly above the first question instead.
- Native radios and checkboxes, no custom widgets. Measured in a browser at
  390px: minimum touch target exactly 44px, no horizontal scroll, **zero
  external requests** — no analytics, no pixel, no font fetch. An analytics
  script on an anonymous survey is a contradiction, and a font request hands
  an IP to a third party from a page whose whole promise is that we are not
  collecting one.
- **Exactly three on question 11, in the browser and on the server.** A
  top-three that accepts seven gives a frequency count rather than a ranking,
  and the ranking is the point. Counted on the distinct set, so three copies
  of one choice is not three. An *omitted* top-three is a skipped question —
  every field is optional, because a half-finished anonymous response is still
  data and the browser is where required-ness belongs.
- `noindex` on the page and `Disallow: /survey` in `robots.txt`. Research, not
  a page we want found: a survey in a search index collects answers from
  whoever wandered in, which is a different population from the one we asked.
- **The copy says nothing about a platform, an app or anything being built.** A
  survey that reveals the product gets answers about the product instead of
  answers about people's lives. A test sweeps `SURVEY_COPY` for "we are
  building", "our platform", "waitlist", "beta" and the rest.
- The privacy note is exactly the agreed sentence and **a test refuses to let
  it get stronger**: it must not claim answers cannot be connected to each
  other, because within one response they obviously can, and that would be the
  one false sentence on the page.

### Reading the results

`GET /admin/survey/creator` and `GET /admin/exports/survey`, both **admin-only
and not `CONSOLE_ROLES`** — a respondent is not a creator we know and is
attached to no brand, so there is nothing for a scoped console to be scoped
*to*; narrowing it is not a smaller document but an empty one. `survey` joins
`creators` and `audit` in `ADMIN_ONLY_EXPORTS` for that reason, and the two
tests that pinned that set as exactly two now name it and say why.

**The rows come back intact and are deliberately not shuffled or decoupled.**
Splitting the free text away from the closed answers would protect nothing that
is not already protected — no row identifies anybody — while destroying the
entire analytical value, which is correlation *within* one response: that the
people who were never paid are the same people who agreed the fee verbally. A
survey you cannot cross-tabulate is a set of bar charts. `SURVEY_OPEN_TEXT_WARNING`
rides on the payload because the open answers are the one part that may still
carry a name somebody typed voluntarily.

`RETENTION_DAYS["survey_responses"]` is 24 months, and **the period is a
housekeeping decision rather than a legal one**: these rows identify nobody, so
no erasure duty attaches and nothing is held against somebody's wishes. Two
years is chosen so a wave can be compared against the next one.

**`Legal.jsx` does not actually read that table**, which the spec assumed it
did — it mirrors the periods in prose, with a comment conceding that if the two
disagree "this page is the lie". So the survey needed its own sentence there as
well as the row, and it is said separately from the list above it because that
list is about data we hold *because it is yours*. The console's Retention panel
does read the endpoint, and needed a label or it would have rendered the raw
key.

## Being forgotten

`deletion_router` at `/account`, and the admin half at
`/admin/deletion-requests`. The DPDP Act 2023 gives a person the right to
erasure and until this existed the only way to exercise it was to email
somebody and hope — in a product that holds a WhatsApp number, a home address,
a map pin, a PAN and a bank account.

- **A request, reviewed by a person.** `DELETION_STATES` is
  `("requested", "erased", "declined", "withdrawn")` — deliberately **not**
  "approved", both because the guard test bans that legacy word and because
  "erased" is the accurate one: what the admin does is not grant permission,
  it is carry it out.
- **Blocked while work is in flight, and the block names the work.**
  `_blocking_collaborations(user)` returns the live rows and the 409 carries
  them as `work_in_flight`; "you have three collaborations open" is not
  something anybody can act on, "the Toit tasting, waiting on your draft" is.
  The list is **re-read at the moment of erasure**, never trusted from when the
  request was made — work can start in between, and erasing then leaves a brand
  with a booking against nobody.
- **Erasing removes the person and keeps the arithmetic.** Every write is
  `$unset` plus a tombstone, never a document delete, so collaborations,
  amounts and audit lines still resolve their joins — they simply have nobody
  in them. `_ERASE_CREATOR_PROFILE` / `_ERASE_BRAND_PROFILE` / `_ERASE_ACCOUNT`
  are the field lists, the private uploads are removed from disk, and the
  Instagram connection and its encrypted token go with them.
- **Payments are reached through the collaborations, not by a `creator_id` on
  the payment.** There isn't one — the first version of this queried for it,
  matched nothing, and would have left every bank account and PAN sitting in
  `payments` after an erasure that reported success.
- The screen says what "deleted" actually means **before** anybody agrees to
  it, because it does not mean everything vanishes. Somebody who finds that out
  afterwards has met exactly the surprise the right exists to prevent.
- A refusal **closes the dialog**, because the blocking list renders in the
  panel behind it — leaving it up shows an unchanged form and a button that
  did nothing, which is the one reading of a refusal worse than the refusal.
- The reason is **optional**. Nobody has to justify leaving, and a required box
  there is a toll on a right.

## Content performance

`content_url` was collected on every delivery and read by nobody. It is the
only evidence that the work we arranged did anything, which makes it the answer
to the question a brand asks at renewal.

One record per collaboration in `content_performance`, upserted on
`collaboration_id`: a post keeps accruing reach, so a second reading is a
correction of the first, and `captured_at` says which moment the numbers
describe. Written by `_record_performance`, which both the admin and the
`/manager` route delegate to (the manager's is scoped by
`_managed_campaign_or_404`) — the audit-coverage tests name it as a delegating
helper, so it must keep auditing.

- **An unknown metric is `None`, never `0`.** A post with no saves and a post
  whose saves we could not read are different, and averaging the second as a
  zero makes a campaign look worse than it was. Every surface draws unknown as
  an em dash.
- `engagement_rate` is **derived, never stored or typed** — `_engagement_rate_from`
  computes engagements over **reach**, recomputed on read so an old record
  reports the current formula and can never contradict its own inputs. Against
  reach rather than followers: a rate against followers flatters a post that
  reached nobody.
- The rollup's headline rate is total engagements over total reach, **not the
  mean of the per-post rates** — the mean lets one tiny post with a freak rate
  move the number.

### Barter and cost

`_rollup_performance` takes the paid set **and** the barter set, and they are
not each other's inverse. Excluding barter's *spend* would be meaningless (it
is already zero); the damage is on the other side of the division, where its
reach would inflate the denominator and report a cost per thousand we never
achieved. So cost metrics use `paid_reach` on both sides, and `paid_reach`,
`barter_reach` and `awaiting_payment_deliveries` all come back so the figure
can be checked by hand.

A delivery on a *paid* campaign whose payment hasn't gone out is **neither**
paid nor barter. Deriving barter as "everything unpaid" would put a line in a
client report claiming we got work free that we simply haven't settled —
`_barter_collab_ids` reads `compensation_type`, never a missing payment.

### Instagram, and never depending on it

`_fetch_instagram_performance` returns `(metrics, reason)` and **never raises**.
It matches the submitted permalink's shortcode against the creator's *own*
`/me/media`, so there is no path that reads insights for a link we were merely
handed. Every failure returns a sentence, and the fetch endpoint answers 200
either way — a creator who hasn't connected Instagram is the ordinary case, not
a fault, and manual entry is always on screen beside it.

### The report

`GET /admin/campaigns/{id}/report?format=json|csv|html`, all three off one
builder so the spreadsheet and the printable page cannot disagree. It goes to a
brand, so it carries what a brand may see: handles and follower counts, **never
a phone number, email or address** — a unit test walks the builder for those
keys. CSV goes through `csv.writer`; the HTML escapes everything typed and is
light-on-white because it gets printed. Both are `no-store`.

Authenticated deliberately — "shareable" means an admin prints it to a PDF and
sends that. A public link would be a new unauthenticated surface carrying
creator data, which is a decision to take on purpose rather than as a side
effect of adding an export.

`showcase` is admin-only and its own endpoint, not a field on
`UpdateCampaignPayload` — that payload is the brand's edit route too, and which
campaigns we put in front of a prospect is not theirs to decide. The list filter
uses `{"$ne": True}` for "not showcased" so campaigns predating the field match.

## AI features, and the one door to a model

`backend/ai.py` is the only code that talks to a model, and
`generate_json(task, system, user, schema, *, prompt_version,
max_output_tokens, timeout_s=20)` is its only entry point: a validated pydantic
instance back, or `AIUnavailable`. Two providers behind one interface — Gemini
over REST through the existing httpx, Anthropic through the official SDK —
chosen by `AI_PROVIDER` / `AI_MODEL`, keyed by `GEMINI_API_KEY` /
`ANTHROPIC_API_KEY`.

- **Off unless asked for.** `AI_ENABLED` unset reads as off, and on still needs
  the provider's key (`ai_configured()`). Off is a supported state, the
  Instagram shape: every AI surface hides itself and nothing else depends on it.
- **`redact_for_ai` runs inside `generate_json`**, so no caller can forget it.
  It drops every key in `BRAND_FORBIDDEN_CREATOR_FIELDS` ∪
  `PUBLIC_BRAND_FORBIDDEN_FIELDS` ∪ a base list at any depth, and scrubs
  contact-shaped text (phone, email, UPI, PAN, IFSC, long digit runs) out of
  free text. A test plants every forbidden field at three depths and searches
  what the fake provider received.
- **Data is data.** The payload is wrapped in per-call `<<<DATA-nonce>>>`
  markers, a forged marker inside it is defused, and every instruction lives in
  the system prompt. `ai.py` writes to nothing but `ai_calls`; a test reads its
  source for that.
- **Structured output, one retry, then closed.** Schema failures and the
  caller's own `check` share the single retry, with the problems appended.
- **`ai_calls` logs every provider call**: task, provider, model, prompt
  version, input hash, tokens, latency, ok/error code. No input, no output, and
  the account as a salted hash. The per-account-per-task limit
  (`AI_ACCOUNT_TASK_DAILY_LIMIT`, 20) and the global ceiling
  (`AI_DAILY_CALL_LIMIT`, 500) are counted from it per IST day. 90-day TTL.
- **Prompts are versioned constants** (`ai.Prompt`, `register_prompt`);
  `test_ai.py` pins each version's fingerprint, so changing the text without
  bumping the version fails.
- **The database is read through a getter** (`ai.configure(lambda: db)`), so a
  test that swaps `server.db` is logging to its mock, not a cluster.
- Tests use `tests/unit/fake_ai.py`; an autouse fixture makes both real
  providers raise, so CI never opens a connection.

### The campaign summary

`campaign_summary.py` (pure) plus a section in `server.py`, behind
`GET /brand/campaigns/{id}/summary` and `POST …/summary/regenerate` (owning
brand and admin). **No screen yet** — the animated campaign dashboard is the
next PR, so both routes are in `test_router_callers.py`'s `UNBUILT`.

- **The model writes sentences; Python does the arithmetic.** The input is
  built from `_campaign_analytics` (so through `_brand_visible_creator`) plus
  the baseline, absent fields are left out rather than sent as null, and
  `derive` computes cost per 1,000 reach, averages by format and the top
  creator's share. No language averages until posts carry a tag.
- **`ground` is the point of the feature.** Every number in the text —
  ₹, Indian commas, %, "1.49L", "38K", number words — must match an input or
  derived value within display rounding, of a compatible kind (a `%` must match
  a rate, a `₹` money). **A multiple ("3x", "2-fold") never matches**: the first
  version let "3x" through because three posts were measured. Evidence paths
  must resolve, unmeasured posts must be named ("3 of 4"), and measures the
  input does not carry (sales, footfall, followers, likes…) are refused.
- **Cached by input hash**, which includes the prompt version. Data moving
  marks the summary `stale` and keeps it readable beside the flag; Regenerate
  on unchanged data returns the cache without a call. Five regenerations per
  campaign per IST day, counting failed attempts. At least three measured posts.
- **Written automatically on close** (`_summarise_when_closed`, both close
  routes), in the background and only when AI is on; not one of the five.
- Off, `GET` answers `{"available": false}` and nothing else — not a stale
  summary from before the switch.
- An erasure deletes summaries naming the creator (`creator_ids`) or written
  for the brand.

### The results dashboard

`components/dashboard/CampaignDashboard.jsx`, at `/brand/campaigns/:id/results`
and `/admin/campaigns/:id/results` (one component, its own `results` chunk),
drawn from the `dashboard` block of `GET /brand/campaigns/{id}/analytics`.

- **A delivery is several posts now.** `post_performance` is the latest
  reading per post (merged, so a hand-typed likes count does not erase the
  views Instagram brought); `performance_snapshots` is append-only and is what
  "Views, building up" is drawn from; `content_performance` is re-derived as
  the delivery's sum by `_rollup_collab_performance`, so every older reader
  keeps one row per delivery. `backfill_post_performance` turns pre-existing
  readings into posts at startup, idempotently.
- **Instagram is asked per media type** (`_IG_METRICS_BY_FORMAT`) on a pinned
  Graph version (`INSTAGRAM_MEDIA_API_VERSION`), because one unsupported metric
  refuses the whole request; `_fetch_media_insights` then falls back to one
  metric at a time, so a wrong entry costs a metric, never the post.
  `shares` joined `PERFORMANCE_METRICS` and `ENGAGEMENT_METRICS`.
- `refresh_post_insights` re-reads every live post every 6 hours until 14 days
  after posting, then freezes it (`insights_refresh` on the collaboration),
  backs off on failure, caps calls per creator, and refreshes the expiring
  thumbnail URL with the numbers. The screen falls back to a plain tile on any
  image error. Manual readings are kept and shown as "Entered by hand".
- **Totals are live posts only**, `None` rather than 0 before anything is live
  (the empty state lists creators and where they are). Engagement rate is
  (likes + comments + shares + saves) ÷ reach summed across posts.
  `versus_last_campaign` is the one most recent earlier campaign, not a sum.
- Motion is CSS (`.dash-*` in `index.css`, on `--weare-ease`) plus
  `useCountUp`, which writes `textContent` per frame with Indian grouping.
  Entrance classes go on the first render only; the 5-minute background
  refresh never replays them. Reduced motion paints the end state.
- The summary's derived values grew with it: each creator's share of views,
  shares per 1,000 views, average views per post by format and the
  `format_ratios` between them, the last-campaign delta, and the dashboard's
  post and creator counts. **A multiple ("2.4x") matches only a `ratio`
  field** — the one relaxation, and every other "3x" is still refused.
  Prompt is `campaign_summary.v2`.

### Niche tagging and matching

`niche_tagging.py` (pure) is the vocabulary and the match; `lib/niches.js`
mirrors the vocabulary with a drift test. Niches are grouped by campaign
category (food and drink first, fifteen of them), plus six languages, five
tones and 41 Bengaluru localities. **Nothing outside it is ever stored**: the
model's reply, a person's save and a brief's confirmation all go through
`_keep`, and an unknown value is dropped rather than refused.

- **Read on connect and weekly** (`tag_creator_from_instagram`, the Instagram
  loop), from the last 24 posts under the scope we already hold
  (`instagram_business_basic` covers `/me/media`). The format mix and cadence
  are counted; niche (with confidence ≥ 0.5), language, tone and areas come
  from the model reading **captions only** — thumbnail vision is behind
  `AI_TAGGING_VISION`, off and not built. Captions are untrusted, wrapped as
  data, and an area survives only if a caption names it. Audience top cities
  are stored where Instagram gives them and skipped silently otherwise.
- **What a person said beats what the model guessed.** `creator_tags` keeps
  `ai`, `confirmed` and `rejected` apart; `effective_tags` lays confirmed over
  the guesses and keeps a removal removed through every re-read. Disconnecting
  Instagram (`_drop_ai_tags`) deletes everything it gave and keeps what the
  creator confirmed. A creator without Instagram picks tags in onboarding;
  an admin edits the same confirmed set.
- **Filters read stored fields** (`tag_niches`, `tag_languages`, `tag_areas`,
  `tag_formats`, written by `flattened` on every save, indexed) — never a
  model at query time. Applicants and suggestions filter on niche, language,
  area, format, tier and reliability.
- **A brief's tags are suggested, never applied.** After a save the model
  suggests niche, language and area (the area only if the venue text names
  it); they sit in `tag_suggestions` until the brand confirms them in
  `BriefTags`. `tags` is the only thing matching reads.
- `match_score` is five components that sum to the score
  (`MATCH_WEIGHTS`: niche 35, language 20, area 20, tier 15, reliability 10),
  unknowns at the midpoint, with a "Why this creator" line naming only what
  matched. The creator feed adds the same three tags to
  `score_campaign_for_creator` — still no money term, and barter still opt-in.
- `backfill_creator_tags.py` is dry-run by default and batched under the day's
  AI ceiling. The public site's three matching lines render only while
  `nicheMatching` is on; the step-01 line says "not by follower count alone",
  because tier fit is a component and the site may not claim otherwise.

### The brief writer

A textarea at the top of Post a brief: "Describe your campaign in two lines".
English, Kannada or Hinglish in, the form's fields out in English.
`brief_writer.py` is pure and holds the rules; `POST /brand/campaigns/brief-writer`
is the door. **It never posts** — the draft lands in the form and the ordinary
`POST /brand/campaigns` is still the only way a campaign is made.

- **The hard rules are code, not prompt.** Budget, total budget, creator
  count, revisions and dates survive only if the brand's text carries them
  (`stated`, over `campaign_summary.extract_numbers`); every number in the
  title, brief, dos, don'ts and caption guidance must too, as the `check` that
  earns one retry, after which the draft fails closed. Dates are never before
  today (IST) or more than a year out, and only the ones the campaign type has.
  Enums are the server's literals, mirrored and drift-tested. "eight thousand"
  is not read, so that fee is left for the brand rather than guessed.
- **Disclosure is always added by code**: `paid_partnership`, `#ad` among the
  hashtags, and a do saying so.
- **Compensation defaults to paid; barter is never chosen.** If the brand's
  words mention barter, `compensation_type` comes back `null`, the picker is
  left unselected, a notice says why, and the form will not submit until the
  brand picks. The model has no compensation field to fill.
- **The venue is the brand's** first outlet; the model has no address field.
- Ten drafts per brand per IST day (`brief_writer_uses`, claimed before the
  call so a failure counts), twenty seconds then "Couldn't draft this — fill
  it in below". `brief_writer` on `GET /brand/profile` says whether to render
  it; with AI off it is `{"available": false}` and nothing renders.
- **An AI-filled field carries "AI draft" until it is edited**, by value: the
  marker shows while the field still holds what the draft wrote
  (`lib/briefDraft.js`). Regenerate replaces only fields still at the default
  or the last draft's value; anything the brand changed comes back as a
  conflict and a dialog asks before replacing it.
- The site's lines — the For Brands hero lead (the h1 stays), home step 01 and
  the FAQ entry — render only while `briefWriter` is on. The lead says "we
  shortlist" where the brief said "you shortlist", because we do.

### "AI-powered", and only where it is true

The site says "AI" only where a switch backs it, and `test_ai_site_copy.py`
walks every string in the content module that contains the word and names the
switch behind it — an `ai*` field, the home `ai` section, a step's `ai` list,
or a FAQ item's `aiKey`. A new "AI" sentence with no switch fails CI.

- **"AI-powered" is a two-switch claim.** Home's lead, title, description,
  hero badge and AI tab use their `ai*` wording only while at least two
  switches are on; one
  feature is not a product powered by it. The h1 never changes, and no h1
  anywhere may say "AI".
- **"What the AI does" is the hero slider's last slide**, present while at
  least one switch is on and absent otherwise, one row per live switch with a
  drawn example and no percentage. It used to be a section after How it works
  with a `shift` renumbering everything below it; both are gone, and
  `why-planning` is unused again. `HomeHeroSlider.test.jsx` renders 0–3
  switches.
- **The AI never prices, approves or pays**, and the slide's lead says so in
  as many words: "People agree every fee, approve every post and pay every
  creator." A pattern test refuses the opposite claim.
- /for-creators adds "Briefs are matched to what you post — cuisine, language
  and neighbourhood." under the hero lead while `nicheMatching` is on.

### The public site's switches

`AI_FEATURES` in `content/marketing.js` (`campaignSummary` on since the
dashboard shipped, `nicheMatching` since matching did, `briefWriter` since
the writer did) and `aiLive(key)`, the only way a page may read them.
A switch goes true only in the PR that ships the feature to brands or
creators; if `AI_ENABLED` goes false in production these go false too, because
a bundle cannot read the server's environment. `test_ai_switches.py` fails CI
when a switch is true and its module or route does not exist.

## Doing it again

A brand's second campaign was as much work as its first. Every field went back
in by hand, including the twelve that were identical — the category, the
neighbourhood, the venue, the deliverables, the days the kitchen is closed. A
café running a tasting every month retyped its own brief twelve times a year,
and the twelfth was no faster than the first.

Two shapes of one idea: **duplicating** is "again, like that one", **a
template** is "this is how we always brief". They share `_CAMPAIGN_BRIEF_FIELDS`,
because the thing they both copy is the brief rather than the instance of it —
**one list, three readers** (duplicate, save-as-template, apply-template), or a
field added to the form next month is carried by one and silently dropped by
the other.

- **The dates are the point of the exercise.** A duplicate that carried them
  would brief a day that has passed. `_CAMPAIGN_NOT_COPIED` documents the
  intent, and the test that *enforces* it is the one asserting the two tuples
  do not overlap — `_brief_fields_of` is an allow-list, so adding a date there
  to "carry a bit more" is what would break the rule, and that is what fails.
- A copy is a **draft whoever makes it**: an admin can publish directly
  elsewhere, but a duplicate is by definition unreviewed against dates it does
  not yet have. It gets its own reference and remembers `duplicated_from`.
- `manager_id` is never inherited. Assignment is a staffing decision made per
  campaign, and carrying it would quietly assign somebody to work nobody told
  them about.
- **Applying a template is a form prefill, not a second creation path.** The
  campaign is made by the ordinary `POST` with the ordinary validation behind
  it; `POST /brand/campaign-templates/{id}/used` only moves a counter. Minting
  one here would be a second idea of what a valid brief is.
- A field absent from a template stays absent rather than becoming `None` —
  "the template does not mention this" is not "the template says leave it
  empty", and the other reading would blank a field on every campaign made
  from a template saved before it existed.
- The picker sits **above the form and only on a new brief**: below the fields
  it is found after they are filled in, and on an edit it would mean
  overwriting a live brief from a saved one. It renders nothing when a brand
  has none.

## What somebody is like to work with

Quality signal never accumulated. A creator who was excellent on three shoots
and one who no-showed twice read identically on the fourth brief, because the
difference lived in whoever ran that campaign and left with them.

`_reliability_for` is one aggregation: completed, on-time rate, no-shows, late
deliveries, cancellations, withdrawals, reschedules, average draft revisions,
partial deliveries, and the runner's rating. **Every count is already recorded
by something that happened** — a manager pressing no-show at a venue, a grace
period lapsing, a booking moving. Nothing here asks anybody to score something
they were not already doing.

- **An unknown rate is `None`, never zero.** A creator with no finished
  campaigns has an unknown on-time rate, not a 0% one, and every surface draws
  unknown as an em dash.
- **Only the cancellations they caused** (`cancelled_by_role == "creator"`). A
  brand pulling out of a shoot is not a fact about the creator, and counting it
  against them would mark somebody for being let down.
- Revisions are averaged over the drafts that existed, not over every
  collaboration: a campaign with no draft gate has no revisions to have, and
  folding those in as zeroes flatters whoever worked brand-run briefs.

### The band, and who gets the counts

**Brands get a band and never a number.** "2 no-shows" against forty campaigns
is a good record read as a bad one, and a brand has no denominator to hand;
`_reliability_band` does the interpreting once, on the server, where it is
known. It is on `_BRAND_VISIBLE_CREATOR_FIELDS` as `reliability` and carries
`band`, `label`, `blurb` and `enough_history` — nothing to divide.

- **`new` is not a low band.** A creator on their first brief has no history,
  which is the ordinary state of everybody the platform is trying to bring in.
  Sorting them below somebody with one late delivery would make the directory a
  ranking of who got here first. Below `RELIABILITY_MIN_SAMPLE` (3) nobody gets
  a verdict, because one campaign delivered on time is not "consistently
  delivers".
- A surface that has not fetched the history **omits the key** rather than
  sending an empty band: "we did not look" and "they have no history" are
  different, and only one belongs on a card.
- Admin, `weare_team` and the campaign manager get `reliability` as the full
  block — on the creator's own page and inline on the application, which is
  where the accept decision is actually made.

### Ratings, both ways, and ours alone

`collaboration_ratings`, one per (collaboration, side). The runner rates the
creator; the creator rates the experience. **One score and an optional
sentence** — a form asking separately about punctuality, quality and
communication is one people abandon on the second field.

- **Private to WeAre, and that is the decision to revisit rather than quietly
  extend.** A public average on a profile turns a considered three into a
  reputational act, and the first creator who loses work over one stops
  applying. It is on no brand-facing shape and no public page.
- **Only once the collaboration closes.** A score sitting on the record while
  the person being scored still has to be worked with is leverage rather than a
  record.
- **Each side sees its own and never the other's.** A runner reading the
  creator's score before writing their own is the anchoring problem collecting
  both exists to avoid; staff see both, because acting on the signal is the job.
- Which side somebody is on follows `execution_owner` through
  `_question_staff_may_see`, so a weare-run brief is rated by our manager and a
  brand-run one by the brand — in both cases the person who was there.
- Changeable, unlike a work note: a note records what was said, a rating is a
  current opinion, and one that cannot be revised after the payment landed late
  describes a moment rather than the collaboration. Every version audits.
- **It rides in on the existing `delivery` weight**, blended with the on-time
  rate by `_reliability_signal`. A rating and an on-time rate measure the same
  thing at different grains; a tenth weight would mean re-tuning a table that
  sums to 100 and silently changing what everything else is worth. 3 out of 5
  maps to exactly `_UNKNOWN_SIGNAL`, which is the honest relationship between
  "they were fine" and "we do not know".

### Featured on the homepage

A row of creators on `/`, drawn from `GET /public/leaderboard`. The whole
design sits on three decisions.

**It ranks on professionalism and never on money.**
`score_creator_standing` is one pure function with `CREATOR_STANDING_WEIGHTS`
summing to 100 as the only knob — the same arrangement `score_creator_for_
campaign` uses, and the components ship with every result. Four signals:
campaigns finished (30, saturating at `STANDING_VOLUME_SATURATION`), on-time
delivery (30), average published performance (20), and what the runners
thought minus the commitments missed (20). **No signal reads a fee, a rate or
a payout**, and a test walks the function's source for every spelling of each
— because a public ordering by earnings is a public ordering by who charged
most, which walks into every rate negotiation the platform exists to keep
clean. Engagement rate, never reach on its own: otherwise it is a
follower-count leaderboard wearing another name. `STANDING_TARGET_ENGAGEMENT`
is a **percentage**, like every other `engagement_rate` here — a fraction
would be a second meaning for one key name, wrong by a factor of a hundred and
reading perfectly.

**Consent is required and withdrawal is immediate.** `homepage_opt_in` is off
unless the creator says otherwise, absent reads as off, and it is asked in the
builder and again on their own profile — where it is the **one control on an
otherwise read-only page**, because somebody who wants off wants off now and a
builder is three chances to give up. `_leaderboard_eligible` is the reader
(consent, verified, `_creator_block`, active within `STANDING_ACTIVE_DAYS`) and
is **re-run on every request** rather than baked into the cache: the cache
holds an ordering, and each creator in it is looked up again and dropped if
they are no longer eligible. That is what makes "removed immediately" true
rather than true-by-tomorrow. Erasure `$unset`s the flag with everything else,
or a tombstone would be a name we removed and a permission we kept.

**Below the floor the section is absent, not short.** `leaderboard_settings()`
holds the minimum (6) and the size (8), stored and admin-only — lowering the
floor is a decision about what the platform will say about itself in public.
One withdrawal can take the whole row down, and that is correct: the floor is
about whether the claim is worth making.

- **The homepage never computes it.** `refresh_creator_leaderboard` runs daily
  (`LEADERBOARD_REFRESH_INTERVAL_SECONDS`, `0` disables, plus
  `POST /admin/jobs/leaderboard`) and writes `leaderboard_cache` — **its own
  collection, not `platform_settings`**, which holds what an operator typed and
  is one bad `_id` away from being overwritten by a nightly job. The public
  reader touches no collaboration and no performance row.
- **`_public_creator_card` is a second, narrower allow-list than
  `_brand_visible_creator`.** Reusing the brand one was the obvious move and
  would have published a follower count, an engagement rate and a base rate.
  Name, photo, handle, city, two niches, campaigns finished, reliability band —
  and **no rank and no score**, because a visible ordinal is a public statement
  that somebody is eighth and the person it is worst for is whoever is last.
  There is deliberately no allow-list *tuple* beside it: one was written first,
  governed nothing, and a break-test pointing it at the brand projection left
  the suite green.
- **The cards are not links.** The rule is to link through to a public creator
  page where one exists and to leave them inert otherwise — and this product
  has no public creator page. `/profile` is the creator's own, behind auth and
  behind the creator role, so linking there would put every visitor on a
  sign-in screen from a section written for strangers.
- `components/marketing/CreatorLeaderboard.jsx` takes the floating-card
  treatment: a static tilt, the quiet hover, and `CARD_SHADOW` **imported from
  `FloatingCards`** rather than written a second time — the marketing site's
  one `box-shadow` exception stays one place to read. Monogram where there is
  no photograph, the 4:5 ratio on the container so a missing image still holds
  its space, and `loading="lazy"`.
- **Fetched only when it is nearly on screen**, via an IntersectionObserver
  with a 600px margin, so a visitor who never scrolls never pays for it.
  Measured: the section contributes **0.0000 CLS** at 390 and 1280 — the
  0.0837 the harness reports on home is `CampaignFilm`, identical with the row
  present and withheld. The reserved shape is a skeleton in the same grid
  rather than a pixel height, because the cards are 4:5 and the section's
  height tracks the column width continuously (1,149px at 768 → 1,409px at
  1280); the heading is *not* skeletoned, since it is static copy and grey
  bars reserve a different height from it — 136px of error on a phone. It
  renders only once the request is in flight: earlier, and a visitor who never
  scrolls gets a permanent section-shaped hole, which is what a browser check
  caught.

### The brand wall

A row of logos on home, for brands actually running campaigns here.
`_public_brand_wall` **mirrors `_public_leaderboard`** rather than solving any
of it again: a cached ordering so the front door computes nothing, eligibility
re-read on every request so withdrawal is immediate, an allow-list built by
naming keys, and absence below a floor rather than a thin row.

- **The gate is having actually finished a campaign** — at least one in
  `_CLOSED_CAMPAIGN_STATUSES`, derived on read, never stored. A wall of logos
  says "these businesses are our customers", and the cheap version of that is
  a wall of everybody who ever signed up; a brand that registered and never
  posted is not a customer, and a brief still running is not evidence that
  anything was delivered. Derived for the usual reason: a stored flag needs a
  sweep, and a rule that depends on cron is true on Tuesdays. The count is
  re-derived in `_public_brand_wall` too, not read off the cache — it is the
  whole claim, so it is the last thing that may go stale.
- **Consent and approval are both required and are different questions.** The
  brand says we may use its mark (`homepage_logo_opt_in`, default off, absent
  off); an admin says we are willing to make the claim
  (`homepage_logo_approved_at`). Consent alone means the wall vouches for
  whoever ticks a box, including a business we have since fallen out with;
  approval alone publishes a trademark nobody agreed to. **No route can tick
  the brand's box for it**, the reason there is no endpoint that mints a
  second brand manager — `approve_brand_homepage_logo` writes only our half,
  and a test reads its source to hold that.
- **The consent text is frozen into the record**, the arrangement
  `platform_terms` uses: a logo is a trademark, so what matters in a year is
  not what `BRAND_LOGO_CONSENT_TERMS` says then but what it said when the box
  was ticked. Written **once** — re-saving with the box still ticked must not
  move the timestamp, or the record of consent becomes a record of the last
  time somebody pressed Save. Withdrawing keeps the record and adds
  `withdrawn_at`, because the history is what says the logo was published with
  permission at the time, and it deliberately does **not** clear the admin's
  approval: withdrawal is the brand's decision about its own mark, not a
  reversal of ours.
- `_public_brand_card` is **narrower than `_public_brand`**, and reusing the
  latter was the obvious move that would have shipped outlets, a tagline, an
  about paragraph and the social handles onto home. The public brand page is
  *about* one brand somebody arrived at on purpose; a wall card is a mark in a
  grid of twelve. `PUBLIC_BRAND_CARD_FORBIDDEN` names what must never appear,
  money in both directions included, and a leak test plants values on the
  profile *and* its campaigns then searches the rendered output.
- `brand_wall_settings()` is floor 6, size 12, stored and admin-editable.
  **Absent below the floor, not short** — one withdrawal taking the whole row
  down is correct, because the floor is about whether the claim is worth
  making at all. Boundaries measured: 5 → absent, 6 → 6, 13 → 12.
- **Admin-only, not `CONSOLE_ROLES`** — the split case studies make. A logo on
  the home page is a claim this operation puts on the open internet under its
  own name, and a role scoped to assigned brands putting a brand there is not
  a scope. Revoking costs a reason; approving does not, because "we took them
  off" is the decision somebody asks about later.
- `refresh_brand_wall` **rides the leaderboard loop** rather than getting its
  own: same cadence, same kind of work, two cached orderings behind two public
  sections. Each failure is caught separately so one cannot take the other
  down. Approving refreshes immediately, because approval is the one half that
  is *not* re-read live — a brand nobody approved was never in the cache to be
  re-checked.
- **Below the proof strip and above the case studies**, which is the order a
  sceptical brand reads in: the figures say there is an operation, the logos
  say businesses like theirs use it, the write-ups say it works.

**Where it reserves its shape is the opposite of the leaderboard's rule, and
the difference is where the two sections sit.** The leaderboard draws nothing
until its observer fires because it is at the bottom of the page. This sits
directly under the proof strip, which at 390px is right at the fold — so the
observer fires on load whatever it is told, and gating the shape on it bought
nothing while costing a 0-to-full growth that pushed the whole page down.
Measured against a control build: gated on `near`, **0.0823 CLS at 390px
against 0.0000**, and 0.1644 when the server withheld the row (appearing, then
collapsing, counted twice). Held from first paint it is 0.0001 at 390 and
0.0000 at 1280. What remains is one collapse on a deployment below the floor,
which is the right way round — the `ProofStrip` trade.

## People you would ask again

`creator_lists` — named lists for a brand or for WeAre, and `POST
/brand/campaigns/{id}/invite-list/{id}` to ask all of them at once.

- **A brand's lists belong to the brand, not the login**, so the manager
  leaving does not take them. WeAre's belong to `_WEARE_LIST_OWNER` rather than
  to whoever typed them: "creators who are good at launch nights" is
  operational knowledge, not a personal note.
- **Inviting a list goes through `_invite_creators`**, the same function the
  one-at-a-time route uses — the verification gate, the duplicate refusal, the
  per-creator results and the fact that a number is read and never returned are
  all one implementation. Ownership is checked before verification, as
  everywhere.
- Members come through `_brand_visible_creator` on a brand surface: a saved
  list is not a way around the contact rule.

## Moving a booking, and how many times

A creator handing a slot back and taking another is the reschedule this product
actually has: nothing called it that, nothing counted it, and a creator could
move five times while the venue rearranged its staffing around each one.

- `reschedule_count` is `$inc`'d by **both** paths — the creator's cancel and
  the runner's move. The runner's is usually made on the creator's behalf and
  past their own limit, so a count recording only the allowed ones would
  understate exactly the creator it exists to describe.
- **The cap is on the creator and the runner is the override.**
  `reschedule_limit()` (default 2, stored in `platform_settings`, admin-only to
  change) refuses the creator's own move past the limit with a `code` and
  points them at whoever runs the campaign, who can still do it from the
  manager screen. A cap on both sides would be a cap with no way through it,
  and "no" with no next step is how somebody just stops turning up.
- Absent reads as zero moves: nothing recorded is nothing we can hold against
  anybody.

## When some of it arrives

Two of three stories delivered was neither complete nor failed. The
collaboration could be approved — paying in full for work that did not all
happen — or sent back forever, paying nothing for work that mostly did. Both
were happening over WhatsApp with a figure nobody wrote down.

- **Counted against the structured ask**, which is what `deliverable_items`
  exists for. `_delivery_shortfall` returns **`None`, not an empty shortfall**,
  on a brief with no counted ask and on a collaboration nobody counted against:
  an empty shortfall means "all of it arrived", and saying that about a
  campaign nobody counted is a claim we cannot support.
- **Not a new state.** `POST /brand/collaborations/{id}/accept-partial` lands
  on `content_approved` exactly like a full approval, because what happens next
  — payment — is the same. A ninth state would fork a ladder that works.
- **The amount is typed, never computed.** Two of three stories is not
  two-thirds of the value when the reel was the point, so `pro_rata_fraction`
  travels as a suggestion beside an empty box and the recorded figure is the
  one somebody agreed. Same rule the withholding field holds.
- Accepting through this route and finding everything did arrive leaves an
  **ordinary approval** behind — `partial_delivery` is set only when something
  is actually missing, or a runner double-checking would put a flag on
  somebody's reliability history for nothing.
- Over-counting is clamped rather than refused: four stories where three were
  asked is a miscount, not 133%, and losing the runner's note over it helps
  nobody. The note is required.
- The shortfall renders on every surface **including the creator's own row** —
  they are the party it is a judgement about, and finding out from a smaller
  payment than expected is the version of this that costs somebody.
- **It shipped with a dead end and the flag was the tell.** `can_accept_partial`
  was computed server-side, shipped on the shared `ApplicationDetail` payload,
  and rendered by nothing — so an admin who opened an application waiting on
  review could read the links and had no way to answer them; the decision
  existed only on the brand's own applicant board. `can_review_content` was in
  exactly the same state beside it, which is why the fix is a whole "Review the
  delivery" section rather than one button: approve, accept what arrived, and
  request a change. `PartialDeliveryDialog` and `DisclosureConfirmDialog` are
  the brand board's own components — the second moved out of
  `BrandCampaignApplicants.jsx` into `CampaignTerms.jsx` so both consoles ask
  the disclosure question once rather than twice.
- The dialog counts one row per counted deliverable and suggests a pro-rata
  figure off the fee, so `get_application`'s campaign block carries
  `deliverable_items`, `budget_per_creator` and `compensation_type` — never a
  figure without its type, on any surface.

## Who has gone quiet

`GET /admin/dormant` — verified brands with no campaign and verified creators
with no collaboration in `DORMANT_AFTER_DAYS` (60), with the last activity
date. The intelligence panel already counted these and named nobody, which is
the difference between knowing there is a problem and being able to work it.

- **Two lists, because the message is different**: a brand that has not briefed
  in two months is a sales conversation, a creator who has not worked in two
  months is a supply one, and mixing them gives one screen two jobs.
- **Never active sorts first, not last.** A brand we verified and never heard
  from again got stuck somewhere and nobody found out — the strongest signal on
  the list rather than the weakest, which is the opposite of how an unknown
  sorts in a data column.
- Half-finished creators are not on it: they are unfinished rather than quiet,
  and `nudge_stale_creator_profiles` already chases them.

## The clock

**Nothing in this system had one.** Every state waited indefinitely for a
human: an application sat at `applied` until somebody read it, a draft at
`draft_submitted` until somebody looked, a brand in the verification queue
until somebody decided. None of that is wrong — these *are* decisions people
make — but with nothing measuring the wait, a record that had stalled looked
exactly like a record that was fine, and the first person to notice was
whoever eventually rang up. So: every record knows when it entered the state
it is in, every state has a target, and anything past its target is loud.

- **`state_since` is the field and `_state_stamp` is the only writer.** There
  is no single transition function here — states are written at more than
  thirty call sites, each with its own `from_state` precondition — so the
  stamp travels with the state rather than being applied centrally, and a
  structural test fails any `$set` that writes one without the other.
  `_state_stamp` takes the column name because the four clocked records do not
  agree on it (`STATE_CLOCK_FIELDS`): a collaboration has `state`, a campaign
  `status`, a brand `verification_state`, a creator `verification_status`.
- **`updated_at` is deliberately not the clock.** It moves when anybody writes
  anything — a note, a rate, a cover image — so a collaboration nobody has
  advanced in a fortnight would read as touched five minutes ago, which is the
  opposite of what an ageing display is for.
- **`_state_since` falls back to `updated_at`, and the fallback understates the
  age.** A row written before the field existed does not know when it last
  moved; `updated_at` is at or after the real transition, so the age it yields
  is a lower bound. That is the safe direction — an escalation that fires late
  is a nuisance, one that fires on a record that is fine teaches everybody to
  ignore the signal — and it self-corrects the first time the record moves.
- **The startup migrations are exempt and say so.** `clock-exempt:` marks
  them: a rename (`vetted` → `verified`) and a derivation
  (`verification_state` from a boolean) are not transitions, and stamping
  either would date every historical record to the deploy and make the whole
  platform read as "waiting since this morning". Exempted **by marker, not by
  line number** — a test that names a line breaks on the next import.

### What "too long" means, and who says

`SLA_DEFAULT_HOURS` holds the nine targets — creator and brand verification
48h, campaign review 24h, application response 72h, commercial agreement 72h,
slot booking 48h, draft review 48h, content submission 72h, payment 7 days.

**They are defaults, not constants.** Every one is an operating decision that
depends on how many people are working the queue this month, so a target that
needs a deploy to change is one that never changes — it gets argued about and
then lived with. `sla_targets()` lays stored overrides from `platform_settings`
over the table; `GET`/`PUT /admin/settings/sla` is the editor, **admin-only and
not `CONSOLE_ROLES`**, because somebody whose queue is being measured is the
wrong person to be able to move the line. Overrides are partial, so adding a
tenth target ships with a sensible number rather than being silently unset on
every install that ever saved the form.

- `_SLA_BY_COLLAB_STATE` maps a state to its target. **A state that is nobody's
  delay is absent**: `slot_booked` waits on a date in the future rather than on
  a person, and the terminal states are finished. Absent means "no clock",
  never "zero".
- **`_ageing_from` takes the instant, not the record**, because the clock does
  not always start when the state changed. A creator profile has been `pending`
  since the day they signed up; the wait somebody is answerable for starts at
  `submitted_for_review_at`. Ageing that queue off the state would report a
  fortnight of the creator's own half-finished profile as our delay, which is
  the kind of wrong that makes an operator dismiss the panel.
  `_creator_review_ageing`, `_brand_review_ageing` and `_campaign_review_ageing`
  each return `None` for a record that is not waiting on us — a verified
  creator is in no queue, and drawing a clock on them would invent one.
- **Four tones, not two** (`SLA_TONES`): calm, due at half the target, overdue,
  critical at double. "Fine" and "on fire" leaves nothing to say about the
  record that is *about* to become a problem, which is the only one somebody
  can still act on.

### Who sees the verdict

The age goes on every record. The *verdict* does not.

- Admin and staff surfaces get the whole block. So does the **brand**, on its
  own applicant board: where the wait is theirs, the target is a standard they
  are being held to and being told is the point.
- The **creator's own row carries the age and no target** (`_serialize_collab_row`
  passes no SLA). An SLA is the standard this operation holds itself to
  internally; it is not a promise made to the creator, and publishing "the
  brand is 4 days over target" would turn one into the other. What to do about
  it reaches them through the process flow's next action and, when it is theirs
  to move, through a WhatsApp reminder.
- `components/AgeBadge.jsx` is the one renderer, and it **draws what the server
  sent and computes nothing** — a test greps it for date arithmetic. It renders
  nothing without a block.
- **The browser holds no second definition of "too long".** The console had one
  — `isStale`, a flat 48 hours — and against nine real targets it was wrong in
  both directions: it called a payment overdue on day three of seven and a
  campaign review fine on day two of one. It is gone, and a test fails any
  threshold constant that reappears under `components/`.
- **Sorting is by the fraction of the allowance used**, `hours / sla_hours`, on
  both the server's overdue list and the queue's age column. A payment eight
  days into a seven-day target has used 1.14; a campaign review five days into
  a one-day target has used 5.0, and it is the one to look at first. The first
  version of the client-side key returned `1e12 + overdue_hours` for overdue
  rows and a millisecond timestamp for the rest — and a timestamp is ~1.76e12,
  so every un-overdue row outranked every overdue one. **Caught in a browser,
  not by a test**, which is why the test now names the arithmetic.

  The server's half was wrong in the subtler direction and this document
  described it correctly while the code did not: `_overdue_check` sorted on
  **absolute hours over** (`-r["overdue_hours"]`), so the panel and the queue
  ordered the same records differently, and the function's own docstring
  example — two days past a 48-hour target being worse than two days past a
  seven-day one — *tied* under its own sort. Neither the existing test nor
  this file caught it, because every fixture written until
  `test_sla_surfacing.py` happened to give the same order under both keys. The
  row now carries `hours` and `sla_hours` so the sort reads what it sorts by,
  and the fixture is built so age, absolute-hours-over and the fraction each
  give a different answer.

### Driven to the screens, not read for the call

`test_sla_surfacing.py` is the second layer over the clock, the same split the
money paths have. `test_the_clock.py` holds the stamp, the arithmetic, the
targets and the chasers; what it asserted about the two screens was
`inspect.getsource` — that `admin_health` calls `_overdue_check`, that
`_overdue_check` mentions the four ageing readers, that the queue handlers
mention theirs. **Every one of those strings survives the reader being handed
the wrong document**, or the targets never arriving, or `overdue` never coming
back true. So these seed a record genuinely past its target, call the real
handler, and read the response back — with a not-overdue control beside each,
because a test that cannot tell "the check works" from "the check returns
nothing ever" passes on a deleted function.

Two things it found that review had not: the sort above, and that the rule
"a creator who never submitted is in no queue" is enforced **twice** —
`_AWAITING_REVIEW_QUERY` keeps them out of the panel's query, so
`_creator_review_ageing` is never reached for that row and breaking the reader
left the panel test green while every other caller started ageing somebody's
own half-finished form as our delay. Both halves are pinned now.

One trap for anyone writing more of these: **`sla_targets()` caches in a module
global for 30 seconds**, so a test that stores an override and immediately
calls a handler reads what the previous test left behind — across a fresh mock
database, which looks exactly like the override being dropped on the way to the
row. The file's `run()` helper clears `_SLA_CACHE` either side of every test.

### Chasing, and letting things lapse

`run_lifecycle_chasers()` is one pass on a loop (`LIFECYCLE_INTERVAL_SECONDS`,
0 disables) and behind `POST /admin/jobs/lifecycle`. Five reminders, each to
the party who can actually move the thing: book a slot, a shoot tomorrow,
content due after attending, a draft nobody has reviewed, pitches nobody has
answered.

- **At most twice, and then never again.** Chasing somebody a third time about
  the same row is how a WhatsApp channel stops being read, and this operation
  runs entirely on that channel. A third would be nagging; the escalation is
  the answer to somebody who has ignored two.
- **The claim is the write**, exactly like the profile nudge, and it carries
  the state as a precondition — which is what makes "stops once the state
  advances" structural rather than remembered. `$lt` would skip a row that has
  never been reminded, because Mongo's comparison operators skip missing
  fields; `$not: {$gte: n}` matches it. Same absent-reads-safe trap as
  everywhere else here.
- **Escalation follows `execution_owner`** (`_escalate_to_whoever_runs_it`) —
  the same routing a new application takes, reusing the readers rather than
  writing a second rule. Weare-run goes to the WeAre team; brand-run goes to
  the brand manager **and copies admin**, because an overdue record is an
  operational fact about the platform as well as a job for the brand, and the
  brand going quiet is exactly the case somebody here needs to know about.
- Unanswered pitches are **one message per campaign, not per applicant**: five
  pitches on one brief is one job, and five WhatsApps about it is five reasons
  to mute us.
- Jobs credit `_SYSTEM_ACTOR` in the audit log — named rather than blank,
  because an audit line with no actor reads as a gap rather than as the system
  acting. Its `_id` is absent, so `actor_id` lands as `None` and nobody can
  mistake it for a person.

### Late delivery

**The SLA and the grace are two different things with two different
consequences**, and collapsing them would be unfair to the creator. Passing the
content target means we chase — somebody is waiting and a nudge is
proportionate. Passing the target *and* `CONTENT_GRACE_HOURS` on top is what
writes `content_overdue` on the record, escalates, and counts against on-time
delivery in `_delivery_history`. A mark on somebody's reliability should not be
the same event as a reminder.

The flag is set once and never cleared: delivering eventually does not make a
delivery not have been late, and this is the only signal a brand has about
whether somebody turns work in.

### Expiry

- **Invitations carry a deadline** (`INVITATION_RESPONSE_DAYS`, 7). Without
  one, an invitation is a brief the brand can never take off the table, and
  "invited, not answered" counts people who decided nothing months ago.
  `_invitation_lapsed` is **read on every serialize, not only swept** — the
  sweep keeps the database tidy, but the reader is the enforcement, or an
  Accept button's availability would depend on whether cron ran.
  `respond_by` is stored so moving the constant later cannot retroactively
  shorten an offer somebody is already holding, and derived from the send date
  for rows written before the field.
  `_refuse_unanswerable_invitation` is **one guard behind both answers**, or an
  invitation would be declinable a fortnight after it lapsed but not
  acceptable. The two refusals read differently: "you already answered" and
  "the offer ran out" are different facts.
- **`expired` is a fifth terminal state, and it is nobody's decision.** An
  application on a brief that started and was never actioned is not declined
  (nobody decided), not withdrawn (the creator did not take it back) and not
  cancelled (there was nothing to cancel) — and on a creator's history,
  "declined" and "nobody ever answered" are very different facts about them.
  The creator is told, and told plainly that it was not about them. Only
  campaigns that have actually begun; a brief that is merely old is still one
  somebody might answer tomorrow.
- **Drafts untouched for `DRAFT_STALE_DAYS` (30) are flagged, never tidied
  away.** It is the brand's own unpublished work, and a platform that deletes
  somebody's draft is one they stop trusting with a draft. `_draft_is_stale` is
  derived rather than stored — a stored flag needs clearing on every edit, and
  the edit that forgets is the bug.

## Health, activity and exports

The overview leads with **what is going wrong**, then what the business is
doing, then its own numbers, then the exports. A campaign quietly underfilling
four days before the shoot generates no notification and sits in no queue — it
is discovered when the brand rings up, unless something looks for it.

`GET /admin/health` runs nine checks. **The first is the catch-all**: every
record whose own clock says it is past its target, worst first — see "The
clock" above. A record can be missing from all eight of the others and still be
four days over, and "never let an overdue record be invisible" is the promise
that check keeps. Then: underfilling campaigns near their day,
accepted creators with no slot, content overdue after attendance, drafts nobody
has reviewed, payments sitting unpaid, brands waiting on our verification, and
profiles that stalled, deliveries past the grace, and drafts nobody has
touched in a month. The draft one has the shortest fuse
(`DRAFT_REVIEW_OVERDUE_DAYS`, 2) because it is the only row where the delay is
*ours*: the creator has done the work and cannot publish until somebody looks.
Every threshold is a named constant (`FILL_WARNING_RATIO`, `PAYMENT_OVERDUE_DAYS`
…) because each is a judgement about how much slack the operation has, and they
travel back in the response so the panel quotes the server's numbers rather than
a copy that drifts. **Every row carries an `href`** — a count tells you there
is a problem and then makes you go and find it — and the underfilling rows
carry **the numbers and the ways out**: how many slots short, how many days
left, and links to invite creators, extend the dates or ask for fewer. Naming a
problem with nothing to do about it is how a health panel becomes a list people
scroll past.

**All three of those links were decoration for months.** They carried
`?panel=suggested` and `?edit=dates` against a campaign page that read neither
query string, so every "way out" landed on the same screen doing nothing —
which is worse than offering none, because somebody clicks and concludes the
tool is broken. They are `?action=invite` and `?action=edit` now, and
`CampaignDetailPage` opens the matching dialog and then **deletes the param**
(`{ replace: true }`): leaving it in the URL reopens the dialog on every
reload, and a back button that re-opens a form is a back button that lies.
"Extend the dates" also had nowhere to land — the console's only campaign edit
form carried a title, a fee, a headcount and the deliverables and no date field
anywhere — so `CampaignEditDialog` grew them, drawn from
`lib/schedulingShape.js` so only the fields this campaign *type* has are
offered and the server's `_SCHEDULING_BY_TYPE` refusal cannot be triggered by a
form. An unknown type gets all three rather than none, the usual
absent-reads-safe rule: campaigns predate types, and returning nothing would
make every historical brief un-editable on the screen support uses to fix one.
`localInputValue` / `fromLocalInput` in `lib/time.js` are the only place a
`datetime-local` is read as IST — the input has no zone, so an admin editing
from anywhere else would otherwise move the brief by five and a half hours.

The row is a **stretched link, not a wrapping one**, because it now has its own
actions and an anchor inside an anchor is invalid markup browsers resolve by
dropping one of them — the same arrangement the campaign card uses. And **a
check that sorted itself keeps its order**: the panel's default is severity
then oldest-first, which is right for eight of the nine and actively wrong for
the overdue list, so that one sets `presorted`.

`GET /admin/intelligence` is four shapes and no more: campaigns posted per week
by current status, fill-rate trend, repeat versus one-off brands, active versus
dormant creators over `DORMANT_AFTER_DAYS` (60). Charts are hand-written SVG in
`components/admin/Health.jsx` — four small shapes do not justify a charting
dependency. A week with no data is `None` and **breaks the sparkline** rather
than being drawn as zero; a line that runs straight through a gap asserts
something we do not know.

### Exports and the contact line

`GET /admin/exports/{kind}` — creators, brands, campaigns, collaborations,
payments, audit — honouring the caller's filters and a date range. One route,
because six copies of the date window, the CSV framing and the `no-store` header
is six places to forget one. `kind` is checked against `EXPORT_KINDS` **before**
the `globals()` lookup that resolves the builder. Every download is audited,
including whether it carried contact details.

**This is the only family of responses where creator contact details are
allowed.** An admin export is an internal document — a payout row without a
number to chase is useless to whoever is reconciling a bank statement — and
`EXPORTS_WITH_CONTACT` names which ones carry them. Nothing brand-facing may,
including the campaign report.

`tests/unit/test_exports.py` holds that line by **running the brand-facing
builders with recognisable contact values planted in the input and searching the
real output**, not by reading the source for a key name. Source-reading catches
the mistake somebody makes on purpose; running it catches the one where a phone
number arrives through a `**spread` from a document nobody remembered had one.
Planting a leak in `_build_campaign_report` fails the suite — checked.

### The brand's own copy of a finished campaign

`GET /brand/campaigns/{id}/export` — one CSV, per creator: name and handles,
what the brief asked for and what arrived, the live links, the date they were
at the venue, the fee or the barter description, and the usage rights, with the
campaign's totals underneath. Everything a brand needed after the fact lived
only on our screens, so reconciling an invoice or writing up a quarter meant
reading a web page and retyping it.

- **Only once it is over** (`_CLOSED_CAMPAIGN_STATUSES`, a 409 with
  `campaign_not_closed`). The delivery columns are the point of the file and
  they are still being filled in until then; the button is absent rather than
  present and refusing.
- **Ownership before verification**, as everywhere — another brand's campaign
  is a 404, never a 403.
- **`accepted` is the line, not `applied`.** `_BRAND_EXPORT_STATES` is
  everybody who was taken on: a brand forwarding this to its own finance team
  should not be forwarding a list of the creators it turned down.
- **Every creator goes through `_brand_visible_creator`**, so the PII
  exclusion is a property of the projection rather than of the ten column
  names somebody happened to pick. `test_access_and_execution.py` plants a
  phone, an email, an address, a map pin, a UPI id, an account number, an IFSC
  and a PAN in the input and searches the real bytes; the break that a column
  reaching past the projection to the raw profile fails it was checked.
- A date, not an instant — this goes to a client, and an ISO timestamp in a
  cell is us showing our working. Barter carries **no total**, because `0` in
  a money column reads as a campaign that cost nothing rather than one that
  was never priced.
- Audited as `campaign.export` with `includes_contact_details: False`, and
  `Cache-Control: no-store`.
- **Fetched as an authenticated blob, never linked** — the lesson
  `BrandDocuments` already learned: the cookie is `SameSite=None`, so a bare
  `href` at the API rides along in production and silently does not on a
  plain-http laptop. A refusal arrives as a Blob too, so the handler reads the
  bytes back before formatting the message.

## Mounting the routers, and a route nobody calls

**Every `api_router.include_router(...)` sits at the end of `server.py`**, just
before `app.include_router(api_router)`. `include_router` copies a router's
routes at the moment it is called, so a route declared on a router after its
include was never served: `GET /admin/disputes`, its resolution and both
`verification/confirm` routes were 404s in production while every unit test,
which calls handlers directly, passed. `test_console_complete.py` drives the
app's own route table for every router.

`test_router_callers.py` extends the "every route has a caller" rule to the
brand, creator and drafts routers. Each call form must end where the path ends,
so `${API_BASE}/drafts/${id}/file` cannot stand in for `GET /drafts/{id}`.
Exemptions sit in three named lists: `INDIRECT_CALLERS` (checked against the
file they name), `ALLOWED` (each says why it needs no screen) and `UNBUILT` (a
ratchet). `test_unread_payload_keys.py` does the same for payload keys: every
key the persona payload builders emit must be mentioned by some frontend file,
or be listed with a reason, and a listed key that gets rendered fails until its
line is deleted.

## What the server decided, said on the screen

- **The creator's home** carries `profile.block` (`_creator_block`) and draws a
  suspended account full-width with the admin's reason. `_claim_slot` refuses a
  suspended creator's own claim, so the card and the route agree. The admin
  override is unaffected, and nothing already booked moves. A booking the venue
  has not confirmed reads "Waiting for the venue to confirm" in
  `_creator_next_action`, `_next_action` and the process flow, never "Turn up".
  Finished work is its own tab, barter included, labelled "Finished" rather than
  "Paid", with the takedown panel on every row. `held_resolved` shows pitches
  that came off the table, with the reason.
- **`can_cancel_slot` asks `_slot_cancel_refusal`**, the one decider for the
  24-hour cutoff and the reschedule cap, shared with the route, and
  `cancel_blocked_reason` says why.
- **`_brand_publish_block` is the brand gate's four refusals** (no profile,
  unverified, lapsed, invoice overdue). `_verified_brand_or_403` raises its
  answer, and `GET /brand/profile` and `/brand/dashboard` carry it as
  `publish_block`, so `PublishGate` and the dashboard's `BrandStanding` say it
  before publish.
- **Frozen means frozen on the screen**: while a dispute is open, every
  state-moving action flag on `get_application` and `_serialize_applicant` is
  false.

## The scoped console's reads

`GET /admin/creators/{id}` and `GET /admin/managers` are `CONSOLE_ROLES` now.
The creator page goes through `_console_creator_or_404`, which gives a 404
outside the team's creators. It narrows the work shown to the team's briefs and
drops `_TEAM_HIDDEN_CREATOR_FIELDS` (contact, address, pin, payout). `scope:
"team"` tells the page to leave out the admin's decisions. A team member gets
manager names and load only. The sidebar's `adminOnly` flags are checked
against the server's own guards (`SECTION_READS` in `test_access_matrix.py`)
rather than against a hand-kept list.

## The admin console

`/admin` is a **layout**, not a page (`pages/AdminConsole.jsx`): it owns the
sidebar and the badge counts and renders the matched route into an `<Outlet>`.
The URL is the state. It used to be one route with a `useState` tab, which made
every screen unaddressable — no deep link, no back button, and a reload always
landed on Overview.

- Eighteen list routes off the sidebar (`""` index, `queue`, `creator-reviews`,
  `campaign-reviews`, `brand-reviews`, `disputes`, `circumvention`, `creators`,
  `campaigns`, `brands`, `performance`, `health`, `audit`, `team`, `deletions`,
  `dormant`, `retention`, `settings`) and four detail routes:
  `/admin/campaigns/:id`, `/creators/:id`, `/brands/:id`,
  `/collaborations/:id`. `ADMIN_SECTIONS` in `components/admin/console/Sidebar.jsx`
  is both the navigation and the route table, re-exported as `ADMIN_TABS` under
  its old name because the router builds from it; a unit test fails a section
  that routes nowhere.
- `/admin/login` is declared **outside** the layout — it is the one `/admin`
  path that must not require an admin.
- Filters that are worth sharing live in the query string, not in state:
  `/admin/campaigns?brand=<id>` is what the Brands list links to.
- `useAdminConsole()` is how a screen reads `reloadCounts` and `feePercent` off
  the outlet context; it throws rather than destructuring undefined.
- `components/admin/routes.jsx` holds thin adapters between the router and the
  section components. Nothing there holds state — if a wrapper wants some, it
  belongs in the section or in the URL.
- `components/admin/DetailPage.jsx` is the shared scaffold: `DetailShell`
  (back link, title, loading/error/404), `Section`, `Field`, `Stat`, `Panel`
  and `AuditTrail`. Four pages solving loading and failure four ways is how a
  console starts feeling like four consoles.
- Rows **link**. A creator tile used to open a drawer, so a creator had no
  address at all; the drawer is gone. Campaign rows keep the chevron as a
  peek-inline affordance, with the title as the link — two affordances, kept
  separate.

### The working surface

Everything above is the architecture. **How it looks and handles is a separate
set of decisions, and they are the ones a person notices after the fortieth
load.** The console was built like the rest of the product — cards, grain,
entrance motion, a horizontal tab strip — which is right for a page a creator
reads once and wrong for a tool somebody sits in front of for an hour.
`components/admin/console/` is the kit, and `tests/unit/test_admin_console.py`
holds every rule below.

- **A sidebar, not a tab strip.** Nine tabs across the top scrolled sideways on
  anything under a laptop, so half the sections and all of their badge counts
  were off-screen — you could not see that six brands were waiting without
  scrolling the navigation. It also spent the screen's widest dimension on
  chrome when the thing that needs width is a table. Collapse to icons persists
  (`localStorage`), because it is a preference rather than a per-visit choice,
  and **below `md` the icon rail is the only form** — 224px of a 390px screen
  spent on navigation leaves 166px for the table.
- **Tables, through one `DataTable`.** Cards are right when each item is a
  thing you look *at* and wrong when they are rows you look *across*: you
  cannot compare a follower count in card three with the one in card eleven,
  and a screen that fits nine cards fits about thirty rows. Sticky header,
  44px rows, right-aligned numerics in tabular figures, and **a column sorts
  on its `value`, not on what its `cell` prints** — sorting the formatted
  string is how "9k" ends up above "24k". Nullish sorts last in both
  directions: a row with no value is unknown, not smallest. Past
  `VIRTUALISE_ABOVE` (150) the body is windowed; below it everything stays in
  the DOM, because windowing forty rows costs more than it saves and breaks
  ⌘F. Measured: 400 rows render 31, and the page still scrolls at 390px.
  Cards survive in exactly one place — Overview's stat tiles, which are things
  you look at.
- **One density scale** (`tokens.js`): `DENSITY`, `ROW_H`/`ROW_PX` (which must
  agree — one renders, the other is what virtualisation measures with), and
  `TEXT`, where `text-xs` means *true* metadata. The console had 158 uses of
  it and was effectively set in 12px; a test now fails any `text-xs` that is
  not on an uppercase eyebrow.
- **One semantic colour per state, always with the word beside it.**
  `STATUS_TONE` is five tones, `TONE_BY_STATE` maps every wire value onto one,
  and `StatusTag` is the only thing that draws a state — the four `meta`
  objects it replaced are why a closed campaign read grey on one screen and
  red on the next. **Ember is never a status**: it is the primary action, and
  a status wearing it makes every row look like a call to action.
- **The console is calm, and the rule narrowed rather than went.** No grain
  (the shared dialog primitive grains itself, so the three console dialogs
  turn it off at the call site), 150ms colour transitions, and **no marketing
  entrance motion** — `<Reveal>`, `<CountUp>`, `framer-motion` and
  `animate-in` are all still banned here by a test. The reason stands: a list
  that animates in is a list you cannot read until it has finished, and an
  admin loads it forty times a day.

  What changed is that `Reveal` is 200ms with a **70ms stagger and no cap**,
  which on six marketing sections is a page arriving and on forty rows is 2.8
  seconds of cascade. The shared settle is 200ms with a **30ms stagger capped
  at eight rows**, so any list has finished at 440ms however long it is, and
  it is off entirely past `VIRTUALISE_ABOVE` because windowed rows mount as
  you scroll into them. `AnimatedNumber` is allowed where `CountUp` is not,
  and that is a real difference rather than a rename: `CountUp` travels from
  zero on first paint, so an admin opening the queue would watch "0" become
  "14". See "Motion in the authenticated product". Skeletons stay: that is
  shape, not motion, and CLS measures 0.0000 with the API delayed.
- **The peek panel** (`PeekPanel`) is a row's detail without leaving the list —
  working a queue is "check this one, act, next", and a full-page round trip
  per row loses the filter, the sort and the scroll forty times an hour. It
  **always offers "Open full page"**: a peek that quietly became the only way
  to see something would be a detail page with less in it.
- **The keyboard is a faster way to the same actions, never a way around a
  confirmation.** `useTableKeys` binds ↑↓/kj, Enter, A, R, Esc and ?; A and R
  call the same handlers the buttons do, so R still opens the reason dialog —
  verified by pressing it and watching nothing POST until a reason was typed.
  **Typing is never intercepted**: every handler bails on an input, a textarea,
  a select, anything `contentEditable`, and anything inside a Radix dialog, so
  "j" in a search box is a letter. `ShortcutsOverlay` is generated from one
  `SHORTCUTS` list and a test checks the bindings it advertises exist.
- **Filters, sort and scroll persist per section** (`useListState`), in
  `sessionStorage` — a working context should survive a detail page and a
  refresh and be gone tomorrow. **Saved filter sets are the deliberate
  exception** and live in `localStorage`, appearing under their section in the
  sidebar; naming one is an explicit act, so it should still be there next
  week. The sidebar picks a new set up through a `weare:saved-filters` event
  rather than a prop drilled through the shell.
- **A row keeps the test id its screen already had.** `DataTable` takes a
  `rowTestId`, so the creator list's rows are still `admin-creator-tile-<id>`
  and a column header can carry the id its sort chip used to. Changing the
  layout is not a reason to break "the element for creator X".

#### On a phone it is not a table at all

A table earns its keep by letting you read *across*, and at 390px there is no
across: six columns become two and the rest — **including every action** — sit
behind a sideways scroll nobody finds. Measured on the action queue, whose
entire purpose is the approve/reject pair: both were off-screen. The first
attempt at a fix made it worse in a different way, squashing the name column to
nothing and overlapping two headers.

- **Below `md`, `DataTable` renders a stacked list of the same rows**, and the
  call site says which column goes where: `mobile: "primary" | "meta" |
  "trailing" | "action"`. No hint means desktop-only, which is the honest
  default — most columns exist to be compared, and comparison is the thing a
  phone cannot do. A test fails a list that declares no `primary`, and one
  with decisions that declares no `action`.
- `useWide()` reads `matchMedia` **synchronously on first render**, so neither
  form appears for a frame before being replaced. Only one of the two is in
  the DOM.
- **The phone list is not its own scroll container** — the page scrolls, which
  is what a phone expects, and a fixed-height box inside a short viewport is
  worse than the problem it solves. That means no windowing there: measured,
  400 rows all render. The lists that get long are paginated at 50 or capped
  at 200, so the ceiling is the audit log at 200 rows.
- `mobileCell` is the escape hatch for a value whose desktop form is a
  compromise with a column width — used once, for the queue's overdue marker,
  which is "!" in a 7rem column and "· overdue" where there is room.
- **The icon rail is not the phone's navigation.** 56px of a 390px screen is
  14% of the width spent on nine unlabelled glyphs, on a device with no hover
  to explain them — the `title` that carries the rail on a laptop is invisible
  under a finger. The rail is `hidden md:flex`; below that the sections are
  `AdminNavSheet`, opened from the console's own header. Both render the same
  `SectionLink`, so a phone cannot find a different set of sections from a
  laptop, and the badge is a number wherever there is room to read one.

Backed by three detail endpoints — `GET /admin/campaigns/{id}`,
`/admin/brands/{user_id}`, `/admin/collaborations/{id}` — each **declared after
its fixed-path siblings**, or `pending` gets read as an id and the fixed route
never matches again. A unit test checks this structurally for every prefix.
Applicants, notes and the audit trail stay on their own endpoints so one action
doesn't refetch the page.

The collaboration timeline is read out of the audit log rather than kept as a
`state_history` on the record: the log is already written on every transition and
is append-only, so a timeline built from it cannot disagree with the record.

`POST /admin/creators/{id}/suspend` and `/reinstate` are separate from
verification and must stay that way — a unit test fails either if it touches
`verification_status`. Rejecting a verified creator to remove them would erase
the record that they were ever approved.

**Cmd+K** (`components/admin/CommandPalette.jsx`) is mounted in the shell, so it
works on every screen under `/admin`. It calls `GET /admin/search`, which spans
creators, brands, campaigns **and phone numbers** — a number arrives as a
WhatsApp message, so `_phone_tail` matches on the last ten digits and a number
typed with or without `+91` finds the same person. Results are grouped, walked
with the arrows and opened with Enter.

Every entity name in the console is a link, through `components/admin/links.jsx`
(`CreatorLink`, `BrandLink`, `CampaignLink`, `CollaborationLink`). They render
plain text when the id is missing rather than a link to nowhere. Detail pages
carry `crumbs` into `DetailShell`, which draws breadcrumbs above the back link —
the crumbs say what you are inside, the back link is the one-tap way out.

## The internal team, and the console with a scope around it

WeAre runs campaigns for its own clients, and the people who do that are not
admins: they need the console, and they need it to end at the brands they are
on. `weare_team` is that role — **the same sidebar, action queue, review tabs,
entity pages, collaboration actions and exports, filtered server-side to
assigned brands.**

`CONSOLE_ROLES = ("admin", "weare_team")` is spread into `require_roles` on
every scoped console endpoint, exactly the way `BRAND_ROLES` is. `is_all_access`
is the one place "everything" is decided, and it is only ever `admin`.

- **`_console_brand_ids(user)` returns `None` for an admin and a list for
  everybody else, and that distinction is load-bearing.** `None` means no
  filter; a list — which may legitimately be empty, for somebody assigned
  nothing yet — means those brands and no others. An empty list reading as "no
  filter" would hand a new starter the whole platform on their first morning,
  and a test drives every list handler with exactly that user.
- `_console_brand_query`, `_console_campaign_query` and `_console_creator_ids`
  are the readers every scoped query spreads. Collaborations, payments, slots
  and question threads hang off a campaign rather than a brand, so the campaign
  ids are resolved once per request instead of joining on every query.
- **The scope is on the query, never on the rows.** Several of these lists sort
  and then cap; filtering afterwards would silently shorten a scoped queue to
  whatever survived somebody else's hundred.
- **Every door is the same door.** `_admin_campaign_or_404`, `_collab_or_404`,
  `_console_brand_or_404` and `_console_payment_or_404` take the caller and
  apply the scope, and a **404 — never a 403**, because whether a brand we do
  not work with exists is itself what the scope protects. A structural test
  fails any console handler that resolves a path id without going through one;
  it found five real gaps when it was written, the collaboration detail page
  and all four collaboration actions, each of which resolved its own id inline.
- **What stays admin-only**: the global creator directory and its review queue,
  the platform-wide instruments (`/admin/metrics`, `/admin/health`,
  `/admin/intelligence`), the audit log, the creator and audit exports
  (`ADMIN_ONLY_EXPORTS`), and the settings that hand out scope. A scoped role
  that could widen its own scope is not a scope, so `POST`/`DELETE
  /admin/brands/{id}/team` are admin-only while the `GET` beside them is not.
- Assignment is `$addToSet`/`$pull` on `assigned_brand_ids`, **from the brand's
  own page** — that is where the decision is made. Accounts are created under
  `/admin/team`; a team member can be on any number of brands.
- Every action audits under their own name like an admin's. `weare_team` **is**
  in `IMPERSONATABLE_ROLES`, for the reason `admin` is not: a scoped console is
  a view an admin cannot otherwise see, so "why is that brand missing from my
  list" is answered by looking.

The frontend half is a courtesy on top, never the enforcement.
`lib/consoleScope.js` mirrors the two roles with a drift test, `adminOnly` on a
section in `Sidebar.jsx` keeps it out of `sectionsFor(role)` — which feeds the
rail *and* the sheet, so a phone cannot find a different set from a laptop —
and the action queue simply does not ask for the two creator queues, because
one 403 inside its `Promise.all` would empty a queue that is otherwise entirely
theirs to work. `BrandFilter` writes `?brand=<id>` to the URL rather than to
state, so a narrowed console is a link somebody can send; it renders nothing
for somebody on one brand. **No screen filters by brand itself** — a test greps
the whole frontend for `assigned_brand_ids` and fails on a hit.

### The other staff role, and the screen it had none of

`campaign_manager` is the second staff account an admin creates, and
`POST /admin/managers` **had no caller anywhere**. That was not a cosmetic
gap: every brand-posted brief is weare-run, so with no manager account in
existence no weare-run campaign could be staffed — **no roster, no daysheet
and no check-in on any of them** — and the campaign page's own assign dialog
said "There are no WeAre managers yet. Create one first" while pointing at a
screen that did not exist. It is a link to Team now.

Both roles live on `/admin/team`, in two blocks, because both are accounts an
admin makes and both sign in with email and password. **What each block says
is what the role can see**, not what it is called:

- `weare_team` — assigned per **brand**, sees this console scoped to them, and
  no creator contact details.
- `campaign_manager` — assigned per **campaign**, and on the ones they run
  sees the roster and the daysheet, which carry **creators' phone numbers**.

That is the only distinction that matters at the moment somebody is choosing,
and it is why this is two labelled forms rather than one form with a role
dropdown — a picker would make the phone numbers a detail inside it.

- **The manager block is gated on `allAccess`**, the way `AdminConsole` gates
  `/admin/metrics` and `BrandDetailPage` gates its own admin-only half.
  `POST /admin/managers` is `require_roles("admin")` where much of this
  console is `CONSOLE_ROLES`, and a form that 403s is worse than one that is
  absent. The team block needs no gate: the whole section is out of a team
  member's sidebar.
- **Left without a password, they are emailed a link and choose their own**,
  and that is the ordinary way (`_send_staff_invite`, token purpose `invite`,
  `STAFF_INVITE_TTL_HOURS`, 72). It is spent by `/auth/password/reset`, on the
  reset page with `&invite=1` changing the words, so there is one route that
  sets a password from a link. The create response carries `invite_email`, and
  the screen says so when it did not go; `POST /admin/staff/{id}/invite` sends
  another and kills the first. No "your password was changed" email on a first
  password.
- **A staff account is switched off, never deleted** (`/admin/staff/{id}/
  switch-off` and `switch-on`, admin-only, a reason either way).
  `_staff_is_off` is the one reader and asks the role first: a suspended
  *creator* still signs in. Off is refused in `get_current_user`, refresh,
  login (after the password, or it tells a stranger who left), the reset and
  WhatsApp doors, and both assignment routes. `sessions_ended_at` outlives the
  switch, so turning somebody back on does not revive an old laptop.
- **Switching off is never blocked by open work.** The day it is needed is the
  day "reassign first" is too slow, so their unfinished campaigns go to
  `_NO_CAMPAIGN_MANAGER`: messages fall to every admin and their number stops
  being the contact. Nothing is handed back on switch-on.
- `components/admin/StaffAccess.jsx` is the state and the buttons for both
  tables, off the server's `access` (`invited | active | off`).
- **A password is typed or generated, and a generated one is shown exactly
  once.** The create route answers with the account and **no credential**, so
  there is nothing to echo — what is on screen is what the browser generated a
  moment earlier, from `crypto.getRandomValues` and never `Math.random`, held
  in state until it is dismissed. Reloading loses it, which is the honest
  behaviour: there is no second copy to go and read, and the note says so.
  Nothing here logs it, and a test fails the file for a `console.*` call.
- The alphabet leaves out `O`/`0` and `l`/`1`/`I`, because the first thing
  that happens to this value is somebody reading it down a phone.
- Assignment stays elsewhere, the rule the team half already holds: a manager
  goes on a campaign from the campaign's page. Both tables' assignment columns
  are readouts, and the manager table's is the active-campaign count — the
  number you look at before handing somebody a twelfth shoot.

## What an admin may create

**A campaign needs a brand's name, not a brand's account.** `AdminCreateCampaignPayload`
takes `brand_id` or `brand_name`, exactly one, and `_managed_brand_for` turns a
name into a record of ours: a profile marked `managed_by_weare` over an account
with no phone, email or password.

- The same name is the same brand. A name that belongs to a real account is a
  409 (`brand_has_account`), because posting on it silently would put a
  campaign on a dashboard its owner never saw.
- `verified` with no `verified_at`, so it never lapses. Always WeAre-run.
- **Nobody is behind it**, so `_brand_manager_user` returns `None` and no
  notification goes out; it is off the dormancy list; `_has_public_page` keeps
  it off `/brands/{id}` and the sitemap; `_serialize_campaign` sends no
  `brand_id` so `BrandName` is plain text. Its campaigns are public as usual.
- The dialog opens on typing a name. "Who runs it" is gone from it, barter asks
  what is on offer, and a group event sends its one sitting; the last two were
  422s before, because the dialog never sent what the route requires.

**`POST /admin/campaigns/{id}/publish` is how our own draft goes live.**
`approve` takes only a brief a brand submitted and a client with no account
cannot submit one, so an admin's draft or duplicate was stuck for good.
`_posted_by_weare` decides whose draft it is; a brand's own is still theirs to
send. It wants dates that have not passed, because a duplicate has none.

**`CampaignStatusBar` is where a campaign has got to**, off `lib/campaignStage.js`:
Draft, In review (brand briefs only), Live, In progress, Completed. A paused
one stands on the step it was paused from. The list draws the same thing
without words. **`report?format=posts` is the download WeAre asked for**: one
row per post, influencer, handle and link, with no contact details.

We are the operator as well as the platform. Some campaigns are ours to run,
some briefs are barter, and some brands and creators arrive through a
conversation rather than a signup form. Before `POST /admin/campaigns`,
`/admin/brands` and `/admin/creators` an admin could review, edit, publish and
close but never *create*, so an internal client had to be walked through a
signup screen for an account nobody would ever log into.

- **The campaign skips the review gate because we are the reviewer.**
  `pending_review` is not in `AdminCreateCampaignPayload`'s statuses at all —
  submitting a brief to ourselves and then approving it is a queue item that
  exists to be dismissed. `execution_owner` defaults to `weare` (the brand's
  own form defaults the other way for the same reason: the party posting is the
  party running it), and a weare-run brief still gets `_NO_CAMPAIGN_MANAGER`.
- **`_refuse_brand_barter` is deliberately not called** — the same asymmetry
  `admin_update_campaign` holds. Adding the guard here would make a barter
  brief impossible to *create*, leaving an edit as the only way to reach one. A
  unit test pins both halves.
- **Publishing still needs a verified brand**, the identical 409
  `approve_campaign` raises: creators are never reachable by a brand nobody has
  checked, and a new route is not a reason to lose that. A draft reaches
  nobody, so a draft is fine.
- **Admin-created brands and creators enter verified**, because verification is
  a check that has already happened offline and this is the record of it — the
  audit line names who made the call. The brand is otherwise identical to a
  self-registered one, `brand_id` pointing at itself so `_brand_scope` reads it
  without a special case; the creator's profile is a **stub, not a guess**, and
  lands in no review queue for somebody to dismiss.
- All three are **admin-only, not `CONSOLE_ROLES`**: minting a verified brand
  is a statement about a check, and a scoped console could otherwise create the
  brand it then gets assigned to.
- The UI is `components/admin/CreateDialogs.jsx`, three dialogs opened from the
  list each new row lands in. The campaign one carries what the payload
  requires and no more — everything else is editable on the campaign's own page
  a moment later, and a twenty-field dialog is a form somebody abandons. It is
  the second control in the product that can set barter (`CampaignEditDialog`
  is the other), and dates go out as instants the way the brand's form sends
  them. `lib/categories.js` holds the category list, which until this was
  written out twice and about to be a third time.

## View-as (impersonation)

An admin sees the app exactly as one creator, brand manager or campaign manager
sees it, so "I can't see the button" is answered by looking. `POST
/admin/impersonate/{user_id}` starts it, `POST /auth/impersonate/stop` ends it.

**It is read-only, and `_reject_impersonated_writes` is what makes that true.**
The banner and the hidden buttons are a courtesy. The middleware refuses every
method outside `SAFE_METHODS` while an impersonation cookie is present, before
routing — so a route added tomorrow is covered by having been written at all.
It keys on the *method*, never on a list of endpoints: an allow-list would have
to be maintained, and the endpoint added after it is forgotten is unprotected.
`tests/unit/test_impersonation.py` holds this line over real HTTP, including
against paths that do not exist; 38 of its 62 tests fail if the middleware is
disabled.

- A **third cookie**, never a swap of the admin's own. Stopping is deleting one
  cookie, the admin's real session is never destroyed, and an impersonated
  request cannot be confused for a real one. `IMPERSONATION_MIN` is 30 — it
  expires on its own, and an expired token reads as "not impersonating" so the
  admin is simply themselves again.
- One exemption from the middleware, and it must stay one: the stop route,
  which clears a cookie and writes an audit line and touches no business data.
  It deliberately has **no role guard** — the caller *is* the impersonated
  creator to every guard, so `require_roles("admin")` would lock the admin
  inside the session it exists to leave.
- **Admins are not impersonatable** (`IMPERSONATABLE_ROLES`). An admin already
  sees what an admin sees; the only thing admin→admin would add is acting as a
  named colleague.
- Both ends audit with the target's name and role. The start audits **before**
  the cookie is set, or a failed write would leave a live session with no
  record. The stop recovers the admin from the token's `act` claim, so the line
  is not credited to the creator.
- A session that simply expires writes no closing line — there is no request to
  write it on. The start line carries `expires_in_minutes`, so the window is
  reconstructible.
- `/auth/me` reports the session; the banner is drawn from that rather than
  from anything stored at start, so a second tab and an expired session both
  show the truth. The banner is mounted **above the router** in `App.js`, so no
  route can fail to render it.

Admins get **admin navigation only**. `linksFor()` in `Navbar.jsx` returns from
one branch per role; admin used to share the creator branch, which put the
creator brief feed in staff navigation. The marketing strip renders only when
nobody is signed in.

## The portal is IST, the database is UTC

**BSON has no time zone.** A value written as `datetime.now(timezone.utc)`
comes back from Mongo *naive*, and `datetime.isoformat()` on a naive value
emits no offset at all — so the same instant serialised two different ways
depending on whether it had been round tripped through the database, and
`new Date()` read the naive half as the reader's **local** time. That is 5½
hours here, and it is why the notification panel said "6h ago" about something
twenty minutes old. The relative-time arithmetic was always right; its input
was wrong.

Storage stays UTC. The API emits UTC *with its offset*. The conversion to IST
happens once on the way to a screen, and once on the way to a phone.

- **`_iso(value)` is the only way a datetime becomes a string.** It stamps a
  naive value as UTC — which states a fact rather than guessing, since every
  write goes through `datetime.now(timezone.utc)` — and leaves an aware one
  alone. `_jsonable` routes through it too, so the audit log's raw before/after
  blobs hold the same rule as the hand-written serializers. A unit test fails
  any bare `.isoformat()` outside `_iso` (a `date` has no time and so no zone;
  `.date().isoformat()` is exempt).
- **`_when_text` is the only human-facing time this server writes** — the
  WhatsApp messages telling a creator when to turn up. Formatting the stored
  UTC directly said 2:00 pm for a 7:30 pm sitting: the same 5½ hours arriving
  on a phone instead of on a screen. It goes through `_ist`, which reads a
  naive value as UTC for the same reason `_iso` does.
- `SHOOT_TZ` is a fixed +05:30 rather than a named zone, and that is correct:
  IST has no daylight saving, so there is no rule to look up.
- **`frontend/src/lib/time.js` is the only place the zone is named**, and every
  formatter in it passes `timeZone: IST`. A unit test walks every `.js`/`.jsx`
  under `src/` and fails a `toLocale*` call that carries date options without a
  `timeZone`, fails a second file spelling out `"Asia/Kolkata"`, and fails a
  file that formats dates without importing the zone. A manager opening the
  daysheet from another country reads the same times as the person at the door.
- **`dayKey` is how a day is bucketed**, via `en-CA` + the zone.
  `toISOString().slice(0, 10)` is the *UTC* day, which moves every evening
  shoot in India to the next date. `setHours(0, 0, 0, 0)` is banned for the
  same reason plus a second one — it mutates the Date it is called on, which in
  `ManagerHome`'s loop meant every campaign after the first with an end date
  was measured against midnight rather than now. Both are pinned by tests.
- **`TimeAgo` takes `iso`, not `value`.** Six call sites across four batches
passed `value`, so every one rendered the component's own em-dash fallback
where a relative time belonged — which looks exactly like "we have no date for
this", the one reading that is never true on a row the server just stamped.
Caught in a browser rather than by a test, which is why a test greps for it
now.

`timeAgo` lives in `lib/time.js` and nowhere else. The console keeps its own
  `relative` in `admin/console/format.jsx` — "3h ago" where the app says "3h",
  and days for a month rather than weeks after a fortnight — deliberately, and
  with the reason in the file. A dead third copy in `admin/shared.jsx` is what
  the test now stops coming back.

## The app's look

The signed-in app — the dashboards, the console, the manager screens,
onboarding and authoring a brief — has its own type, and the public site
keeps its own. **The line is `[data-surface="app"]` on `<html>`**, written by
the pre-paint script in `public/index.html` and by `applyAppScope` in
`lib/surfaceTheme.js` (from `SurfaceGuard`), for every path `isAppPath` says
yes to: every product path except `/admin/login`, which is an auth screen.
On `<html>` rather than a wrapper because Radix portals dialogs into
`<body>`. `test_app_type.py` evaluates the script and the module in node over
thirty paths and fails them if they disagree.

### Type

- **Manrope is the one sans** — self-hosted, wght 400–800, built by
  `scripts/build-fonts.py` with metric-matched fallbacks (Arial/Liberation and
  Roboto). Only an app path preloads it (the pre-paint script appends the
  link), so a visitor who never signs in never downloads it.
- **Inside the scope every family token is Manrope**: `--font-sans`,
  `--font-serif`, `--font-display`, `--font-label`. That is what makes "no
  Inter Tight and no JetBrains Mono in the app" true of a shared component
  too: `BrandAvatar`'s initial, the navbar's sheet, `DenseView`'s table head
  render on public pages in the public faces and inside the app in Manrope,
  with no fork. A rule naming a family outside the tokens would escape this,
  and a test refuses one.
- **Fraunces is reachable only through `.app-title`**: the screen's own
  title, 28→38px, weight 600, on an `h1`/`h2`, carrying no size, weight,
  tracking or leading utility of its own so the floor is structural. The
  files allowed to carry it are `TITLE_OWNERS` in the test, each with a
  reason; one screen shows one. Measured in a browser on eleven app screens
  at 1440 and 390: exactly one Fraunces element (38px / 28.3px), the rest
  Manrope.
- Body 15px, meta 13.5px (13 compact), labels 12.5px — **`text-label`**,
  Manrope 600, sentence case, untracked, the eyebrow's replacement. Nothing
  below 12px and nothing lighter than 400; bold and extrabold are real
  weights here, so `test_site_foundations.py`'s ban on them stops at the
  app's own files (`app_surface.APP_ONLY`, walked from the router). A
  heading is Manrope 700 through a `:where()` rule a class can override.
- `.app-figure` is a stat: 800, -0.02em, tabular. Every figure is tabular
  anyway (the document rule); the app scope does not touch it.
- A shared component's eyebrow (`text-eyebrow uppercase tracking-eyebrow`)
  reads as a label inside the scope: `--tracking-eyebrow` is 0 there and
  `[data-surface="app"] .text-eyebrow` drops the transform. App-only files
  carry no eyebrow at all. The three IFSC/PAN inputs keep `uppercase`, which
  upper-cases what somebody types and is not a label; the team screen's
  one-time password keeps a monospace face, because it is read aloud.

## Design system

`design_guidelines.json` describes what ships: light by default, navy headings
and primary buttons, red as the accent, tinted ink (never pure `#000`), the
radius scale below, generous padding, targeted transitions (never
`transition-all`), left-aligned content.

### Light is `:root`, and the navy set is asked for

**The default reversed.** `:root` used to be the navy marketing surface and the
product opted into light; now `:root` (and `[data-surface="light"]`) is the
light app and the navy set lives whole under `[data-theme="dark"]` (and
`[data-surface="dark"]`). Nothing selects it by default: `surfaceFor` asks for
it on the marketing routes, which were drawn for it and were deliberately not
redrawn, and inside `/admin` only for an admin whose saved choice is dark.
**The operating system is no longer consulted** — "System" in the account menu
became "Default", which is light. The pre-paint script and `applyTheme` write
`data-theme="dark"` or nothing; a document with no attribute is light.

- **Red has two tokens because it has two jobs.** `--accent` (#FF2731, 3.76:1
  on white) is for fills, bars, dots, badge grounds and borders; `--accent-ink`
  (#C41E27, 5.90:1) is the only red a word below 24px may wear. `test_brand.py`
  sweeps for `text-data`, a bare `text-accent` and `text-brand-red` without a
  ≥24px size beside them. The shadcn primitives used `accent` as a neutral
  hover highlight; they read `muted` now, or every menu item would light red.
- **Primary buttons are navy with white text** (`--primary`), never red, on light.
- **Navy inverts rather than retiring**: `[data-surface="inverse"]` redefines
  the semantic tokens to the inverse values (#091426 / #15294A, ink #EDF1F7 /
  #AEB8C7) and sets `color-scheme: dark`, so the admin sidebar's links still
  say `bg-card text-muted-foreground` and get navy and light ink.
- **A state is ink on its own wash** (`text-state-x bg-state-x-wash`), the
  brief's info/warn/good/danger. Warn is #9E6000, not the brief's #B06B00, which
  is 3.85:1 on its own wash; `test_brand.py` holds both numbers.
- `--faint-foreground` (#8A93A1) is the brief's "muted ink" and is 3.10:1 on
  white — decoration only, and a test fails any `text-faint`. Eyebrows use
  `--muted-foreground` (#5B6678, 5.81:1).
- The hairlines are exact: `border-border` (#E3DED6), `divide-divider`
  (#EFECE7), `border-input` (#D8D2C8, 1.50:1 — flagged: below the 3:1 a control
  boundary is meant to have). `border-tint/N` survives only on hover lifts.
- **Brand constants** (`brand-navy`, `brand-red`, `brand-white`) are for a
  surface that must keep its colour whatever the theme: the mark, the studio's
  closing band, the check-in QR's white ground. The literal `navy-*`/`red-*`
  scales are gone from the config, and a sweep fails any `*-white`, `*-black`,
  `navy-N` or `red-N` class anywhere in the app.

### Type, spacing and radius are tokens

`text-eyebrow` 11px (uppercase, `tracking-eyebrow` 0.18em), `text-meta` 14px,
`text-body` 16px (also the document base), `text-body-lg` 17px, `text-h3` 24px,
`text-h2` 24→30px, `text-h1` 32→46px — h1–h3 Fraunces 600, h1/h2 clamped so
neither overflows at phone width. `max-w-measure` is 64ch. Spacing:
`p-card-sm`/`p-card`/`p-card-lg` 26/30/34px, `p-inner` 24px, `gap-section` /
`space-y-section` 26px, `py-row` 22px. The product's stock sizes were mapped onto
this scale mechanically (`text-sm` with `leading-relaxed` is body, without it
meta; uppercase `text-xs` is an eyebrow); the marketing pages keep their fluid
poster scale on the dark set.

**The radius maximum was 8px and is 22px**: `rounded-sm/md/lg/xl/pill` = 10 /
14 / 20 / 22 / 999px, from `--radius-*`. The dark set keeps 4/6/8 for the pages
drawn to it. `rounded` (4px) is kept for controls too small for 10px — a 16px
checkbox at `rounded-sm` is a circle.

**Focus** is a 2px `--ring` with a 2–3px offset everywhere: navy on light
(18.43:1 on white), the inverse ink on the sidebar (16.26:1), red on the dark
set. The old global rule also set `border-radius: 6px` on whatever had focus,
reshaping a pill for as long as it was focused; it is gone.

### Density, for an admin's queue

`data-density="compact"` redefines `--space-row-y` 22→9px, `--text-body`
16→14px, `--text-meta` 14→13px, `--space-section` 26→16px and `--row-h` 70→42px,
and hides `.density-avatar`. Nothing else: the compact block in `index.css` may
contain those five names and a test fails a sixth. `DensityScope` in
`components/admin/console/density.jsx` is the **one writer** of the attribute,
takes a `surface` from `DENSITY_SURFACES` (the action queue, the console's data
tables, the audit log — never the overview), and **throws in development**
off its own list route. `test_density.py` fails any other writer, any scope
outside `routes.jsx`, and any import of the module from outside the console.

- Stored as `admin_density` on the admin's own user record —
  `PUT /auth/me/density`, `require_roles("admin")`, a 403 for every other role
  including `weare_team` — and only an admin's `/auth/me` carries the key.
  localStorage (`weare:admin-density`) caches it so a table's first paint is
  right; the account wins when it lands.
- `DataTable` reads `--row-h` off its own element for the windowing arithmetic,
  so the row height is written once, in CSS. A two-line row still outgrows it
  — as it outgrew the old 44px — which only matters past the 150-row windowing
  threshold.
- The control is a two-button segmented pill with `aria-pressed`, in the
  console header, admin-only and only on a density surface, hidden below `sm`.

On the public site, typography is **Fraunces** (`font-serif`, headings) and **Inter Tight** (body) — the signed-in app is Manrope, see "The app's look" —
defined in `tailwind.config.js` and `src/index.css`. `design_guidelines.json` now
matches; if the two ever disagree again, the code wins. The fonts are
self-hosted and declared once, by `@font-face` at the top of `src/index.css`;
no font is requested from a third party, and `public/index.html` carries only
the one preload. See "The public site's own foundations".

In practice: `text-eyebrow uppercase tracking-eyebrow` eyebrows, `font-serif
text-h*` headings, `border-border` on `bg-card` surfaces, navy for primary
actions and red for the accent only.

### A band can ask for the other palette

`data-surface="light"` / `"dark"` on a section, which is how the marketing
site alternates navy and white bands down the page. On home: hero dark, proof
dark, brand wall light, the film dark, the band image dark, "What we run"
light, case studies light, the leaderboard dark, and the closing handshake
keeps the studio coral with no attribute at all.

- **It reuses the one measured light block rather than adding a second.**
  `index.css` already held a fully contrast-measured light palette at
  `:root[data-theme="light"]` — the product surface, reached by signing in —
  with the ratios written in the comments beside each token. The change is a
  selector, not a palette: `[data-surface="light"]` joins that block and
  `[data-surface="dark"]` joins `:root`. One declaration each, two selectors.
  A second copy is a copy that drifts, and these numbers were measured once.
- **Since light became `:root`** the blocks are `:root, [data-surface="light"]`
  and `[data-surface="dark"], :root[data-theme="dark"]`, and the two tests that
  index `index.css` for a block read those literal selector pairs. The band
  mechanism did not change: a section still declares `data-surface`.
- `[data-surface="light"] .weare-logo` joins the light logo rule too, or a
  logo inside a light band paints white on white.
- **A section declares `data-surface` plus `bg-background text-foreground`**
  and everything inside resolves from the nearest ancestor.
- **The hardcoded dark-surface classes are wrong inside a light band** and
  render as near-invisible ink: `border-white/10` → `border-border`,
  `bg-white/5` → `bg-card`, `text-white` → `text-foreground`, a white alpha
  fill → `bg-muted`. Swept per section, never globally — the dark bands keep
  theirs.
- **Elevation in a light band is a hairline plus `bg-card`, never a shadow.**
  The brand wall gave up the marketing site's one `box-shadow` exception when
  it became a light band: on a pale ground a soft black shadow reads as dirt
  rather than as lift.
- The grain is white noise at `mix-blend-mode: overlay`, so it does almost
  nothing on a pale ground. That is accepted; a light band that reads flat
  wants a `bg-card` panel and a hairline, not a shadow and not a second
  texture.
- **Red is the thing to watch.** `#FF2731` is 3.76:1 on white and a test
  already fails any use of it below 24px. In a light band `--primary` is
  navy, so `text-primary` resolves to 16.72:1 rather than to red — which is
  why the band's accent is navy rather than a second, darker, not-quite-brand
  red. Measured on every light band at 390 and 1440: nothing below AA, worst
  case 5.20:1 on 14px body text.

### The four foundations

All four live in `src/index.css` and `tailwind.config.js` rather than at call
sites, so a new component gets them by using the ordinary classes.

- **Grain.** One texture, `--grain-texture`, applied three ways: `.grain-page`
  (the ground, `background-attachment: fixed`, so it reads as paper rather than
  a pattern scrolling behind the text), `.grain-surface` (an extra background
  layer on the element, inheriting its radius) and `.media-frame`. All blend
  `overlay`, measured: the page ground lifts sRGB 11 → 12.8, a card 17 → 18.7.
  `soft-light` was tried and took the ground to 15.6, which reads as a different
  colour rather than a texture.
  - **Never on a gradient** — both set `background-image` and one silently wins.
  - **Never on a translucent surface** (`bg-card/40`). The blend runs against
    the element's own colour before it composites over the page, so at 40% alpha
    there is nothing to attenuate the noise against and the panel lifts to
    nearly 40. Those panels sit on a grained ground already.
- **Fluid type.** Eight `text-fluid-*` steps, each a `clamp()` whose minimum and
  maximum are the two Tailwind sizes the responsive pair it replaced used, so
  nothing is bigger or smaller at either end — it just stops jumping. The
  preferred term interpolates over 375px→1280px, so the whole phone range is
  fluid rather than pinned at the minimum. **No heading uses a flat `text-*`
  size.** An explicit `leading-*` still wins over the step's own line-height
  (Tailwind emits lineHeight after fontSize), so a converted heading keeps its
  leading.
- **Media frames.** `.media-frame` reserves the box and tints it, so an empty
  frame reads as a surface that has not filled rather than a hole. Every `<img>`
  in the app is inside one, out of flow, or carries an aspect ratio.
  - When checking this, do **not** ask whether `getComputedStyle(img).height` is
    non-zero. Computed style resolves `height: auto` to the used pixel value
    once layout has run, so that test passes for a completely unreserved image
    and the whole check silently becomes vacuous. Ask for an aspect ratio, out-
    of-flow positioning, `width`+`height` attributes, or a framed ancestor.
- **Elevation.** Hairline border plus surface tint on anything that sits in the
  page; `box-shadow` only on things that genuinely float — dialogs, dropdowns,
  popovers, toasts. Zero shadows outside `components/ui/`, checked by walking
  every element on a rendered page rather than by grepping for `shadow-`.

### The public site's own foundations

The marketing pages borrowed the product's foundations and looked like it:
`text-fluid-hero` stops at 68px, a Landing section heading was 36px, and
every Fraunces italic on the site was a browser-slanted roman because the font
request loaded no `ital` axis. These are the public site's own, and
`test_site_foundations.py` holds every rule below.

- **The fonts are self-hosted** in `public/fonts/`, declared by `@font-face`
  at the top of `index.css`, built by `scripts/build-fonts.py` (sources and
  licence in `public/fonts/README.md`). Fraunces is ital + opsz + wght
  400–700 + WONK and **no SOFT axis at all** — no `@fontsource-variable`
  file has exactly that set, so it is Google's woff2, which subsets axes to
  the request. Inter Tight is wght 400–600, JetBrains Mono 400 only and only
  through `.mkt-label`. Latin only; one preload, the upright Fraunces the
  hero is set in. `craco.config.js` tells css-loader to leave root-absolute
  `url()`s alone, or it tries to bundle `/fonts/…` and fails.
  - **Measured:** a page with no italic and no label went from 165,660 bytes
    over two third-party origins (plus a 3.8KB stylesheet) to 94,900 bytes
    from our own. The italic is 74,900 and the label face 21,064, each
    fetched only by a page that renders one.
  - **Every family has a metric-matched fallback face** (`size-adjust` and
    the three overrides, from the build script), measured against Times New
    Roman / Arial / Courier New and, second in each stack, Android's Noto
    Serif and Roboto. A `local()` face the device lacks is skipped. The
    display headline has its own pair because Fraunces' widths change with
    optical size — **matched at opsz 52, the phone headline**, where
    Fraunces is widest. Matched at the desktop end the fallback set the
    phone `h1` on two lines where Fraunces needs four, and Lighthouse's
    mobile run read 0.28 CLS. From 1024px a `Large` face matched at opsz 100
    takes over. Both display fallbacks have an **italic half** (same
    family, `font-style: italic`) — without it the hero's italic word was
    the upright slanted by the browser, a different width, and the rest of
    the line moved when the italic file landed. Home measures 0.0000 CLS on
    Lighthouse mobile with all three.
- **WONK is for 40px and up, and off everywhere else explicitly.** The
  Fraunces file's default instance has WONK *on* — measured: its width is
  WONK 1's — so leaving it unset is not leaving it off. `html` sets
  `"WONK" 0` (inherited by every `font-serif`), the product's `h1–h5` rule
  sets `"opsz" 144, "WONK" 0`, and `--mkt-wonk` (`"WONK" 1`) is used by
  exactly `mkt-display`, `mkt-h1` and `mkt-h2`, whose clamps never go below
  40px. The product's headings lost `"SOFT" 30` with the axis.
- **Every figure is tabular**, set once on `html`. Rupee columns, number cells
  and countdowns all jitter with proportional figures, and a document-wide
  rule covers the next one somebody writes. Nothing may opt back out.
- **`mkt-*` is a parallel scale**, with the brief's clamps verbatim:
  `display` 52→104, `h1` 44→84, `h2` 40→68, `h3` 28→40, `lead` 18→21,
  `body` 18, and `label` — JetBrains Mono, 12px, 0.14em, uppercase, for
  labels and metadata only. The `fluid-*` steps are untouched and pinned.
  The classes are **forbidden under a signed-in route**: the test walks the
  router from every `<ProtectedRoute>` through its imports, and separately
  sweeps everything outside the public pages.
- **The red is a fill or a mark; `accent-ink` is the red as a word.**
  `#FF2731` is 3.76:1 on white and `#C41E27` is 5.90:1. Danger `#B3242C` is
  6.55:1 and reads as a different red. A primary button on a light ground is
  navy (18.43:1 with a white label). The size rule in `test_brand.py` counts
  the four `mkt-*` headings as large. The arbitrary-value spellings
  (`text-[#FF2731]` and inline `color:`) are refused outright, and no state
  token is ever the brand red.
- **Six motion primitives, imported from
  `components/marketing/primitives.js`**: `WipeWord` (one word, left to
  right, once at load), `RowWriter` (rows in sequence, once in view),
  `Rise` (a heading or illustration rising in once — the old `Reveal`,
  in CSS), `CountUp`, `FillText` (one sentence inking in with scroll
  position, used once on the site) and `Marquee` (continuous; pauses on
  hover and focus). The film, the fee flow, the payout clock, the hero
  slider and the hero's field are components with motion inside them,
  imported directly. The field's drifts are 22s/26s ambient loops on the
  same curve — a background, not an entrance, so neither band applies.
  One curve, `--weare-ease`, and two bands: 200ms interactive, 400–600ms
  entrance. The marquee is `linear` — the one exception, because a loop that
  eases stalls at its seam. Reduced motion resolves every one to its end
  state, in `index.css` and only there (the marquee becomes a static list).
- **`PhotoSlot` reads `content/photoSlots.js`**. With a `src` it is the image,
  with its `srcSet` and the caller's `sizes`;
  without one, **in production**, it is the slot's `fallbackIllustration`
  full bleed with the `fallbackHeadline` on a navy band — it must read as
  finished. The dashed
  placeholder with the id, size and brief is **development and Vercel
  preview only**, and the brief is not hidden in production but absent:
  each is written `SHOW_BRIEFS ? "…" : null` inline, which a production
  build folds to `null` and the minifier drops. Vercel exposes
  `REACT_APP_VERCEL_ENV` to a CRA build, which is how a preview is told apart.
- **`content/marketing.js` holds the public pages' words and `FACTS`.** A
  value nobody knows is `null`, and `null` hides its element in production —
  never a placeholder, never "TBC". `<Known>` is the one way a page renders a
  maybe-null value. `platformFeePercent` is null because it is a pricing
  decision; `budgetRangesByCreatorSize`, `verifiedCreatorCount` and
  `gstInvoiceConfirmed` likewise. `confirmedClients` are the three real
  names we may print, and only the home page's "who built it" prints them.

### The logo

The real artwork — a tree above a `WEARE` wordmark above `CREATORS` — replaced
a **drawn stand-in**: a `bg-red-500` tile with a serif `W` in it, written
inline at nine call sites in two different spellings of the accent. The mark
was whatever each file happened to say it was, and `Footer.jsx` and
`MarketingFooter.jsx` had already drifted apart from the two navbars.

`components/brand/Logo.jsx` is the one component, in three lockups
(`horizontal` for every bar, `stacked` for the auth screens, `mark` for the
tree alone) and `components/brand/paths.js` holds the curves.

- **It is a raster trace and says so.** `scripts/trace-logo.py` traces the
  three bands of `src/assets/brand/wearecreators-logo.png` with potrace;
  **the vector original is still to come, and `paths.js` is the one file it
  lands in.** Every layout is a transform over a band's own intrinsic box, so
  replacing a `d` (and its `w`/`h`) is the whole swap.
- **The bands are found by summing the alpha mask per row**, not by
  hard-coded pixel values, so a re-export with different margins still splits.
  The mask is the **alpha** channel: the background is transparent *white*, so
  any "is this pixel light?" test selects the entire canvas. And potrace wants
  it **inverted** — the right way up it traces the bounding rectangle with the
  artwork knocked out of it, which rasterises as a solid block rather than as
  anything that looks like an error. Measured rather than eyeballed: the
  correct polarity scores 98.9–99.6% IoU against the source mask and the wrong
  one scores 0.2%.
- **The SVG is inlined, never an `<img>`**, which is what makes the tone rule
  work: an `<img>` is an opaque document that cannot see `currentColor`.
- **Both `width` and `height` are set.** An SVG with one dimension lays out at
  the default 300×150 until the browser has the viewBox — a header that
  reflows while the page hydrates. Measured on home against the pre-logo build
  on the same harness (4× CPU, five runs, median): at 390 both are 0.3572 /
  0.3575 with an identical 0.0841 coming from the header in *both*, and at
  1280 the header's own contribution goes **0.0317 → 0.0000**, because text in
  a webfont reflows when the font lands and a dimensioned SVG does not.

**Tone comes from the surface, through the mechanism that already decides
it.** `.weare-logo` is the brand red by default, and the three navy grounds —
`:root[data-theme="dark"]`, a `[data-surface="dark"]` band and
`[data-surface="inverse"]` chrome — paint it white. Light is the *absence* of
the attribute now, so red is the default and navy is the override — the same
way round as every other token, and a bug that applies neither applies red to
the light ground, which is legible.

- **`<Logo>` never works out which surface it is on.** There are already two
  copies of that list — the pre-paint script and `isProductPath` — with a test
  failing them if they drift, and a third would also be wrong for a frame on
  every first paint, which is the one thing the pre-paint script exists to
  prevent. `tone="white"` / `tone="brand"` force it for a call site on a field
  its own surface does not describe.
- **The red is the literal `#FF2731`, deliberately not `--primary`.** On
  marketing the two are the same value; on the product they are not, because
  `--primary` flips to navy there — navy is the primary *action* on a light
  canvas. A mark painted with the token would be red on the home page and navy
  in the app.

**This inverted a test, which is worth stating rather than burying.**
`test_the_logo_is_red_on_both_surfaces` was right about the stand-in, whose
red tile worked on both grounds. The real logo is a one-colour mark with no
ground of its own, so it *does* change with the surface, and what is now
pinned is "the surface decides, through the one mechanism" rather than "one
colour everywhere". What survived intact is the fear underneath it, which was
always that `--primary` flips. Both halves are break-tested.

**The icons are the tree knocked out of a red tile**, generated by the same
script. **The tree's negative-space hairlines need about 32px to read as a
tree**; at 16 it is a light mark on a red tile and nothing more. So the
smallest declared bitmap is 32 and there is no 16 — a browser that wants one
renders the SVG down rather than being handed a bitmap built to fail at it.
A simplified glyph for the small sizes is the fix, and it wants the vector.

**`og-image.png` is stale and flagged in `index.html` rather than
regenerated.** It still carries the old tile and serif W. It is the card a
stranger sees when a link is pasted into WhatsApp, so it wants laying out by
somebody rather than tracing.

## data-testid convention

Every interactive or informational element carries a `data-testid`, kebab-case and
shaped `<feature>-<element>[-<qualifier>]` (e.g. `brand-campaign-publish-{id}`).
The automated test agent locates elements this way; UI without them can't be checked.

`frontend/src/constants/testIds/` holds the registry (per-feature file, re-exported
from `index.js`). The admin console, the manager interface and the creator home
(`components/creator/`, `pages/Dashboard.jsx`) import from it; the older
brand-facing pages still use inline string literals, and `auth.js` doesn't match
the shipped OTP screens. Match the surrounding file — add to the registry when the
feature already uses it, inline otherwise, and don't half-migrate a page.

## Motion in the authenticated product

The complaint this answers is that the app was **snappy in a bad way**: screens
cut rather than settled, lists appeared all at once the instant a fetch landed,
and a button did nothing until the server replied and then everything changed.
None of that is slow — it is abrupt, which reads as cheap and, on a bad
connection, as broken.

`lib/motion.js` plus keyframes in `index.css` is the layer, and
`components/motion/` holds the three components. `test_ui_fluidity.py` holds
every rule below.

- **It is CSS, and deliberately not `components/marketing/motion.js`.** That
  one is framer-motion, scroll-driven, and written for a page somebody reads
  once; this is for screens somebody works in for an hour. Three consequences,
  all pointing the same way: a CSS animation on transform and opacity is
  composited while a JS tween runs on the main thread next to React, which is
  where the jank on a mid-range Android comes from; the console's ban on
  `framer-motion` stays intact, so the settle has one definition across all
  four surfaces; and the brand, manager and admin chunks do not grow a motion
  library, which the code-splitting work took down 33–58%. A test fails any
  app file importing the marketing layer.
- **180–220ms, one curve** (`--weare-ease`, the same deceleration the
  marketing site uses). Below 180 an entrance reads as a flicker; above 220 the
  reader is waiting for the screen. A second `cubic-bezier` anywhere under the
  authenticated product fails a test.
- **The stagger is 30ms and capped at eight rows**, and the cap is the whole
  reason a stagger is safe on a list: without it a 200-row table cascades for
  six seconds and the rows somebody scrolled to are the last to exist. Measured
  in a browser: delays run `0,30,…,240,240,240,240`.
- **A CSS entrance fires when an element is created, so a list that re-renders
  into reused DOM nodes never replays it.** That is every filter and sort
  change — the one moment a reader most needs telling the set is different.
  `settleKey` is what remounts them; `DataTable` builds its stamp from the
  caller's key plus the sort, and row identity *within* a stamp is preserved so
  an optimistic patch updates in place rather than remounting.
- **The route settle restarts an animation rather than remounting a subtree.**
  `<div key={pathname}>` replays a CSS entrance for free and is wrong here:
  `/admin` is a layout route owning the sidebar, the badge counts and eighteen
  sections in an `<Outlet>`, so a key there would rebuild and refetch all of it
  every time somebody pressed a section. The wrapper is stable and the class is
  removed, a reflow forced, and the class re-added. Keyed on the **surface**
  (the first path segment), because fading the navigation somebody is using is
  the opposite of the point; moving *within* the console is the `<Outlet>`'s
  own settle. Marketing paths keep the cut — they stagger every section in on
  scroll already, and two layers on one page is the same pixels animated twice.
- **`will-change` is released on `animationend`.** Left on, twenty rows keep
  twenty compositor layers alive for the life of the screen. Verified: 12 of 12
  released.
- **Reduced motion lands on the end state, and the delay is the trap.** The
  backstop in `index.css` collapsed `animation-duration` and said nothing about
  `animation-delay` — and with `animation-fill-mode: both` the element holds
  `opacity: 0` through its whole stagger, so a reader who asked for less motion
  would get rows invisible and then popping in, one after another, with no
  tween in between. Both are zeroed now and `.weare-settle` is neutralised
  outright. Verified by emulation: every card at its final state on first
  paint, no delay surviving.
- **Numbers travel rather than snap.** `AnimatedNumber` writes `textContent` on
  a ref and never calls `setState` per frame — the lesson `CampaignFilm`
  records — and its **first paint is the real value**, so it moves only when
  the value changes while mounted. Every formatter rounds, because `value` is a
  float on every frame but the last; `INT` and `GROUPED` are exported for that
  reason and `format={String}` fails a test.

### Mutations that answer immediately

`lib/useOptimistic.js`, in two shapes: `useOptimisticRows` lays patches over a
server-owned list, `useOptimisticAction` is the single-control version for a
dialog or a toggle. The argument `lib/offlineQueue.js` already made about
check-ins, made for every other button.

- **The control goes pending on the frame of the click**, not when the request
  is sent. 60 of the 64 mutation sites already did this; the four that did not
  are fixed — the circumvention decision (which decides whether somebody keeps
  their account and gave no sign it had heard the click) and the notification
  badge (which waited for a round trip to clear a count sitting over an open
  panel of the notifications the reader is looking at).
- **The row shows the new value before the server confirms**, because the
  overwhelming majority succeed and optimising for the failure makes every
  success feel slow. A refetch always beats a patch: an override that outlived
  its refetch would pin a stale value on screen forever.
- **A failure rolls back where the reader can see it** — the value returns
  *and* the row is marked failed for `ROLLBACK_FLASH_MS`, because somebody who
  watched a row change and looked away believes it changed. `DataTable` takes a
  `rowClass` for the flash, in destructive rather than ember: ember is the
  primary action in the console and a row wearing it reads as something to
  press.
- **It never retries and never rethrows.** Retrying is the offline queue's job
  and a different decision — a check-in is worth replaying because the person is
  standing there, an approval is not. Rethrowing would make every caller catch
  it to avoid `globalErrors.js` toasting on top of the message they already
  showed.
- The action queue is the exemplar, being the highest-traffic decision surface:
  working it is "decide, next, decide, next", and the old shape put a network
  round trip between those two words. A 409 refetches instead of rolling back —
  somebody else moved it, so putting the row back would be a lie.

### Measured, with a control

Mid-range Android profile — 4× CPU throttle, API delayed 700ms, at 390 and
1280, against the previous build on the identical harness:

- **CLS is 0.0000 on all five surfaces at both widths**, and two improved: the
  brief feed at 1280 was 0.0042, the admin overview at 1280 was 0.0224.
- **Long tasks are unchanged or fewer** — the brief feed at 390 went from eight
  over 50ms to six. They are React bootstrapping under the throttle, which the
  reduced-motion runs confirm: with every animation off the same tasks appear
  at the same durations.

## Dense views

The admin console, the campaigns lists, the creator directory, the applicant
board and the audit log share `frontend/src/components/data/DenseView.jsx`.
Anything new that lists data uses it rather than solving these again:

- `STICKY` is the only place the sticky offsets and z-indexes live. The navbar
  is `sticky top-0 z-40 h-16`, so everything under it clears 4rem and stays
  below z-40. A bar whose controls stack on a phone takes
  `level="headerFromMd"` — a 400px column of filters pinned under the navbar
  leaves a third of an 844px screen for the list it exists to help you read.
- `FilterChips` + `ResultCount` on every filtered list: one chip per active
  filter, each removable on its own. Sort gets no chip — it changes the order,
  not the set.
- `ListEmptyState` draws the distinction that matters: "nothing here yet"
  (say what would appear) versus "nothing matches your filters" (offer the
  clear). Never a bare blank area.
- Loading is a skeleton shaped like the content, never a spinner, and sized so
  the swap costs nothing — measured at 0.0000 CLS on both widths.
- `ScrollTable` for tables: header sticky to the container, first column
  pinned. `overflow-x: auto` computes `overflow-y` to `auto` too, so the
  container is the scroller and has to own a max-height; a sticky header with
  nothing to stick against does nothing at all.

### Page skeletons

`components/data/PageSkeleton.jsx` is the same idea one level up, for detail and
form *pages* rather than lists: `DetailPageSkeleton`, `FormPageSkeleton`,
`PageHeaderSkeleton`, `FieldSkeleton`, `LoadingAnnouncement`. Separate from
DenseView because the problem is different — a list skeleton stands in for rows
whose count is unknown and whose height is uniform, so sketching them is free,
while a page skeleton stands in for one arrangement that will land in a known
place and has to be measured against it.

- **The skeleton renders inside the real page's chrome** — same `Navbar`, same
  `<main>`, same `max-w-*`. The centred spinners these replaced sat in their own
  full-viewport box, so the page did not arrive so much as replace a different
  one.
- Heights are **measured against a rendered element, not derived from the type
  scale** — line-height is what occupies space, and `text-fluid-*` is a clamp, so
  a headline is a different height at 375 and 1280. Where content decides the
  height, reserve both.
- The footer action bar is part of the shape. It is the tallest single element on
  a phone (`flex-col-reverse` stacks full-width buttons), so leaving it out is
  what makes a skeleton shift by 100px on mobile and 0 on a laptop.
- Skeletons are `aria-hidden`; `LoadingAnnouncement` is the `role="status"` that
  is not, so a screen reader hears "loading" rather than silence.
- Verified by measurement, not by eye: CLS is **0.0000** on CampaignDetail,
  PostCampaign (new and edit) and BrandOnboarding at 375 and 1280, and 0.0048 on
  Landing's below-fold brief grid. When checking this, confirm the skeleton
  actually rendered — a page that redirects to `/login` also scores zero.

## The campaign manager, and the venue

A manager reads `ManagerHome` either the night before a shoot or standing in the
venue on the day, and those two moments want opposite things. So the day's work
is a section of its own, at full size, with a direct route into day-of mode
(`/manager/campaigns/:id?mode=day-of`); everything else is smaller below it and
anything already finished is folded shut but kept, because performance still
gets recorded days later.

- `isToday` compares at **local midnight**, not on the ISO string — a 19:00
  event reads as tomorrow in UTC for everybody using this. It answers for both
  shapes: an event's single date, and a personal table's window that *contains*
  today.
- `attentionFor` only speaks about today and the next two days. Every signal it
  raises is otherwise silent — no notification, no queue — and each is a thing
  the manager finds out about from a phone call: no slots, unbooked places,
  fewer creators than the brief asked for, no venue address on the day. It stays
  short deliberately; a list of eleven warnings is a list nobody reads standing
  up. **`slots_pending` is the one exception and is raised whatever the date**:
  everything else there becomes a problem as the shoot approaches, while a
  creator holding a seat nobody has answered is a problem the moment they book.
- `shared.jsx` imports the zone helper as `startOfDay as istStartOfDay`, because
  the wrapper beside it keeps the shorter name. Without that alias the wrapper
  was a bare `ReferenceError`, thrown by `isToday` for every campaign in the
  list — **the manager's entire home page fell through to the route boundary on
  every render, and shipped that way.** Every test about this file read
  functions out of it rather than rendering the page, and an imported function
  still resolves its own module scope, so the missing name only bit at call
  time.

### Told about work you can do

The manager's screens and the manager's *jobs* drifted apart. The `/manager`
router grew endpoints, `notify_campaign_manager` grew events, and
`_question_staff_may_see` grew a `campaign_manager` branch, while the frontend
kept the three tabs it started with — so the role was **paged about work it had
no way to do**. Five routes had no caller anywhere; the notification for one of
them deep-linked to a page that showed neither the request nor a button.

`test_manager_experience.py` holds the line now: **every route on the manager
router must have a caller in the frontend**, and every new panel must be
rendered by a screen. The second half matters as much as the first — deleting
`<SlotAnswer />` from the campaign page left the route-has-a-caller check green,
because the component file still held the only `slot/confirm` call in the
repository. A caller with no mount is as unreachable as a route with no caller.

- **`SlotAnswer` is the second half of the booking handshake**, a band above
  everything on the campaign page rather than a tab: somebody is holding a seat
  waiting on an answer, which is not a section you go and look in. It renders
  nothing when nothing is waiting. `_roster_rows` emits `slot_pending` so a held
  booking is told apart from a settled one, and `_pending_slot_counts_for` puts
  the number on the home card.
- **`/manager/applications/:id` mounts the shared `ApplicationDetail`** — the
  third route onto one component, not a fourth copy of the screen.
  `get_application` had always accepted a `campaign_manager` and no URL reached
  it, which cost them the three things the server already lets them do: review a
  draft, answer a creator's question, and read the work notes. `slotBase` is the
  only prop that differs (`/manager` rather than `/brand`) — the component is
  *told* where to post, the way it is told about `entityLinks`, and still never
  asks what role is looking. The other actions are brand-owned transitions the
  server never offers a manager, so their buttons do not render.
- **`BriefPanel` is a tab, because no manager surface carried the brief at
  all.** The person running the day could see who was coming, when and where,
  and not one word of what the creators had been asked to produce. The roster
  payload carries `brief`, `deliverable_items` and the fee *with its
  compensation type beside it*; the panel renders through `DeliverableList` and
  `formatCompensation` rather than growing a fourth spelling of either.
- **`PerformanceSheet` records what the published work did**, from the roster
  row, and only on a collaboration that has actually delivered — before that the
  button opens a form nobody can fill in honestly. A blank field is omitted from
  the payload rather than sent as zero: unknown and none are different, and
  averaging the second is how a report starts lying.
- **All three day-of actions now survive the venue's wifi.** Check-in already
  queued; no-show and reschedule raised a Retry toast, which is the same manager
  in the same basement being asked to do the network's job — and a reschedule
  that silently failed is worse than a lost check-in, because the creator has
  been told a time nobody recorded. `shouldRetry` is exported so the call site
  and the flusher cannot disagree about what is worth keeping.
- The roster payload also carries `start_date`/`end_date`, which
  `ManagerCampaign` has always read off it. Without them the header said "Dates
  not set" on every personal table and `SlotEditor` validated a new slot against
  `undefined` — a test now walks the page for every `roster.*` it reads and
  fails any the endpoint does not send.

### The calendar, and checking yourself in

`GET /calendar` is every booked shoot between two dates. The campaign lists
already said who was booked on *this* brief; nothing said what next Tuesday
looks like across all of them, which is the question somebody asks before
agreeing to a date.

- **One endpoint, three scopes, one payload.** `_calendar_campaign_scope`
  builds the filter — a brand its own campaigns, a WeAre manager the ones
  assigned to them, an admin everything — and raises on anything else, so a
  role added later has to be given a scope rather than inheriting the admin's
  by omission. Filtering by a campaign outside the scope returns an **empty
  calendar, not a 403**, the same reasoning as the 404s elsewhere.
- **No entry carries a contact detail**, for any role. The roster and the
  daysheet are where a phone number lives and they are behind the staff role
  for a reason; a planning view needs a name and a time. A leak test plants
  values and searches the output.
- An exit is not a shoot: `declined` and `cancelled` keep the time they were
  booked for, and drawing them would put people on a calendar who are not
  coming.
- **The agenda is the view and the grid is the extra.** A month of
  centimetre-square cells on a 390px screen holds a number and nothing else,
  so the phone gets the grouped list and the grid appears at `md:`. Days are
  bucketed on the **local** date — `toISOString` would move an evening shoot
  to the next day for everybody in IST.

`POST /creator/check-in` is the QR path. `GET /manager/slots/{id}/check-in-code`
mints a short-lived signed code for the day-of screen; `CheckInQr` refreshes it
every 60s against a 90s life, which is the whole security property — a
photograph of the screen is stale before it can be passed around.

- **The code names the slot, never the creator.** One screen serves the whole
  queue; a per-creator code would be one QR per person, which is the problem
  this solves. So the code proves nothing about identity, and the route checks
  *this creator's own booking on that slot* — `creator_id` from the session,
  never from the code.
- Four checks, all server-side: signature and expiry, `typ == "checkin"` (every
  other token this app signs verifies with the same key, so without it an
  access token would work as a check-in code), the booking, and
  `_checkin_window_refusal` — which is what stops a screen photographed today
  being used next week.
- The refusal for "not your slot" **does not name the campaign**: a creator who
  scanned the wrong screen learns nothing about whose shoot it was.
- **Both paths go through `_check_in_collaboration` and write the same audit
  line**, differing only in `method` (`manual` / `self_qr`). Who is holding the
  clipboard depends on whether the campaign was reassigned and on whether the
  camera worked; "who was actually here" must be one question with one answer.
  The manual button is untouched and is **not a lesser path** — it is what
  works when the camera doesn't, and the failure page names it rather than
  leaving somebody tapping Retry.

### Check-ins survive the venue's wifi

`lib/offlineQueue.js`. A manager checking twenty people into a basement is the
worst network in the product and the least forgiving moment to be in it: there
is a person in front of them, and a check-in that silently failed surfaces days
later as an attendance record that disagrees with the room.

- **A network failure queues rather than rolls back.** The row stays checked in
  and gets a "waiting" marker; the request goes to `localStorage` and replays
  itself. The old behaviour — revert and raise a Retry toast — asks somebody
  mid-queue to notice a toast and tap it, which is asking them to do the
  network's job.
- **A 4xx drops the item; only no-response, 408, 429 and 5xx retry.** The
  check-in route answers **409 "They're already checked in"**, so on a replay a
  409 means the work landed. Treating it as retryable would loop forever on
  something that already succeeded — a unit of this is pinned by a test that
  queues a check-in for an already-attended collaboration.
- **Backoff is for timers, not for people.** `flush({ force: true })` ignores
  both the backoff and `navigator.onLine`, and is what "Try now", the `online`
  event and returning to the tab all use. Honouring a two-minute wait after an
  explicit tap makes the button look broken — and `onLine` is a hint that lies
  on captive portals.
- `enqueue` keys on the action (`check-in:<id>`), so a second tap replaces
  rather than stacks.
- `QueueBanner` shows nothing when online and empty. A permanent "connected"
  badge trains the manager to stop looking at the corner of the screen that will
  one day say four check-ins have not gone through.

Verified against a stub that fails check-ins on demand: the queue survives a
full page reload, drains when the server recovers, and both check-ins reach the
server. Breaking either rule — persistence, or 409-as-retryable — fails the
suite.

## The demo data

`backend/seed_demo.py` clears the database and fills it with an operation that
has a history. It replaced `seed_personas.py`, which made seven accounts and
one campaign — enough to sign in and not enough to look at: every list was
empty, the health panel had nothing to be unhealthy about, the reliability band
said "new" for everybody because nobody had ever finished anything, and you
could not tell a screen that was working from one that was broken.

Five brands across every verification state, twelve creators with full profiles
and reliability earned from real rows, fifteen campaigns across every status,
and collaborations at **every state in `COLLAB_STATE_ORDER` and all five
terminal exits** — with the slots, invitations, questions, notes, ratings,
performance readings, payments, invoices, one open dispute and one open
takedown that hang off them. `test_seed_demo.py` runs the real script against
mongomock and reads the result back: every join resolves, every rung has an
occupant, no seeded phone number is outside the fake block, and no forbidden
field reaches `_brand_visible_creator`.

**A script, not an endpoint.** A route that mints pre-verified accounts with
known phone numbers is a backdoor whether or not it is guarded, and it would sit
in the route table in production one misconfiguration from reachable. A script
cannot be called over the network.

**Three fences, and the third is the one that matters.**
`_simulation_allowed()` is the same gate the OTP log uses — without simulation
you cannot read a login code, so the accounts would be unusable anyway, and the
gate and the usefulness are one fact. `_is_production()` is checked separately
because the first returns true for an explicit `ALLOW_OTP_SIMULATION` whatever
`APP_ENV` says; it reads an **unset** `APP_ENV` as production, which is the
safe direction to guess in for a script whose first act is a delete. And then
it prints what it is about to destroy and waits: the first two are about the
environment, and a mistyped `DB_NAME` passes both. It names the collections it
clears rather than dropping the database, so the list is reviewable in the diff.

Numbers are `+9199000000NN`, patterned so one in a production database is a
self-announcing bug — and a test walks every seeded account to hold that.

**The fixture writes exactly what the app writes**, including leaving
`no_show_reported` absent rather than `False` on a clean delivery. That matters
when measuring: **mongomock's `$ne` does not treat a missing field as null**, so
`_reliability_for` reports `on_time_rate` 0.0 under the mock for rows real
MongoDB counts as on time. The seed stays honest and the test does that
arithmetic itself — a fixture bent to suit a mock is a fixture that stops
catching the bug it exists for.

## One bundle, five audiences

The frontend shipped as a **single file**: every creator on mobile data
downloaded the admin console, the brand console and the manager screens — three
surfaces they will never open — before their own dashboard could paint. The
audience is a mid-range Android phone on Indian mobile data, which is precisely
where that is not a rounding error.

`App.js` now loads each surface with `React.lazy`, and **the chunk names are
what enforce the boundary**: webpack groups every import sharing a name into
one file, so opening the console is one request rather than one per section and
moving between its seventeen sections never suspends. A per-page split would
trade a bundle nobody needs for a waterfall everybody feels.

- Six audience chunks — `marketing`, `auth`, `creator`, `brand`, `manager`,
  `admin` — plus `campaigns`, `application`, `calendar` and `dashboard`, which
  are **named apart because more than one audience reads them**. Putting
  `ApplicationDetail` in any one console's chunk would make the other two
  download that console to reach a screen all three share.
- **`/dashboard` is two surfaces behind one path**, so it has a chunk of its
  own holding nothing but the dispatch, and both branches are lazy. Naming that
  file `creator` made a brand manager download the creator app to reach the
  file that decides they are not one; leaving `CreatorHome` inside it did the
  same in reverse. `pages/CreatorHome.jsx` is that extraction — the same
  component, in a file of its own.
- **Nothing is eager except the shell**: the router, the auth context, the two
  error boundaries and `ProtectedRoute`. `Landing`, `Login` and `Signup` were
  kept eager first on the reasoning that they are the front door — and
  measurement said otherwise. Splitting Landing took 54KB off the shell for one
  extra request on the one page that needs it; splitting the auth screens took
  another 35KB, which is far more than "two small forms" suggested. The rule
  that survived is to measure rather than to reason about it.

### What it cost, and what it bought

Measured in a browser, per route, as the gzip of every JS file the page was
actually made to fetch — shared chunks included, so these are what somebody
downloads rather than what one chunk weighs.

| Surface | Before | After |
| --- | --- | --- |
| Landing | 432.5 KB | 193.4 KB (−55%) |
| Login / Signup | 432.5 KB | 162.8 KB (−62%) |
| Marketing pages, 404, legal | 432.5 KB | 213.5 KB (−51%) |
| Creator dashboard | 432.5 KB | 276.1 KB (−36%) |
| Creator brief feed | 432.5 KB | 226.6 KB (−48%) |
| Brand console | 432.5 KB | 289.8 KB (−33%) |
| Campaign manager | 432.5 KB | 182.8 KB (−58%) |
| Admin console | 432.5 KB | 275.5 KB (−36%) |

The entry bundle went from **441 KB gzip to 128 KB**. Nothing regressed: all 44
screenshots — 22 routes at 390 and 1280 — are **byte-identical** before and
after, and CLS is unchanged on every one except `/for-brands` at 390, which
improved from 0.0233 to 0 because the page now arrives in one pass rather than
two.

### While it is loading, and when it never arrives

`components/RouteFallback.jsx` is the Suspense fallback, and it is **not a
guess at the page underneath**. Marketing pages carry `MarketingNavbar`, the app
carries `Navbar`, the console has a sidebar — drawing one would draw the wrong
one about half the time, and a header that appears and is then replaced by a
different header is worse than one that arrives once. What it does match is the
ground: the same `min-h-screen bg-background grain-page` every page sits on, a
reserved `h-16` bar, and skeletons rather than a spinner, which is the rule the
whole product already holds. `LoadingAnnouncement` is the one thing not
`aria-hidden`, so a screen reader hears "loading" rather than a list of empty
boxes.

**`React.lazy` does not retry**, and that is the trap this needed most.
It memoises the promise *including its rejection*, so a chunk that failed to
arrive fails forever — remounting the boundary re-throws the same error and
never re-requests the file, which makes an ordinary "Try again" button a lie.

- `retryImport` in `lib/lazyRoute.js` makes the second attempt itself, once,
  after a short pause — the shape of a chunk that lost a race with a lift. A
  transient failure never reaches a fallback at all; verified by failing the
  first request and watching the manager screen simply load.
- A second failure is **tagged** (`isChunkError`), not matched on a message,
  though webpack's own `ChunkLoadError` is recognised too because a prefetch
  can raise one this module never wrapped. A copy edit to a browser's error
  string must not decide which fallback somebody sees.
- `ErrorBoundary` answers it **before** it looks at its own variant, because a
  chunk can fail under the route boundary or a section one and the honest
  answer is the same: "This part didn't finish downloading", and a **reload**.
  Not a soft remount — the failed import is memoised, and after a deploy the
  file this tab wants is genuinely gone, which only a fresh `index.html` fixes.
- Suspense sits **inside** `RouteBoundary` and outside `Routes`. Outside the
  boundary, a rejected chunk would reach the root one and take the
  impersonation banner down with it — and an admin must never be left acting as
  somebody else with nothing on screen saying so.

`test_code_splitting.py` holds all of it, and the failure it exists for is a
route added the old way: one static `import` in `App.js` reads like every other
line in the file and silently pulls a whole surface back into the shell.

## When something breaks

Three layers, in `components/ErrorBoundary.jsx`, `lib/errorLog.js` and
`lib/globalErrors.js`. Before them a render error anywhere unmounted the whole
tree, and the user's evidence was a white page — indistinguishable from a
network failure, a bad deploy, or the app not existing.

- **Root boundary**, mounted in `App.js` *outside* `AuthProvider` and
  `BrowserRouter`. Those can throw too, so a boundary inside them goes down with
  them. Its fallback therefore uses a plain `<a href="/">` and
  `location.reload()` and touches no router — a `<Link>` in a fallback that may
  be standing in for a broken router is a fallback that breaks.
- **Route boundary** (`RouteBoundary`) inside the router, `resetOn={pathname}`.
  The root one would also catch a page crash but could never un-catch it: the
  fallback would survive navigating somewhere that works. It also sits *below*
  `ImpersonationBanner`, so a page crash never leaves an admin acting as
  somebody else with nothing on screen saying so.
- **Section boundaries** (`SafeSection`) around independent panels: the four
  admin overview panels, the `<Outlet>` and the ⌘K palette in the console shell,
  the creator dashboard's six sections, the applicant board and the suggestions
  panel. Named `SafeSection` because `admin/DetailPage.jsx` already exports a
  `Section` that means a titled block.
  - Every panel on every admin **detail** page is covered by one change:
    `DetailPage`'s `Section` wraps its own children. Doing it in the shared
    primitive rather than at twenty call sites is the only version that stays
    true — a panel added next month is covered by using `Section` at all. The
    heading stays outside the boundary, so a broken panel still says which one.
  - `Try again` bumps a key and remounts, so a component that threw on bad state
    gets a fresh one rather than the state that broke it.

### What a crash report may contain

`logError` records the component, the route, the **role**, the error and the
component stack. It must never record a name, phone number, email, address, UPI
id or PAN — this product handles all of them, and a log line is a data store
nobody audits because logs feel like plumbing.

- `redact()` scrubs message, stack and component stack. The patterns are blunt
  on purpose: personal data reaches a log by somebody interpolating a record
  into an error, and that can be any shape.
- **The query string is dropped whole, not filtered.** ⌘K searches on phone
  numbers, so `?q=%2B919876543210` is a URL this app really produces. Path
  segments stay — an ObjectId is opaque and "which creator's page crashed" is
  most of the debugging value.
- The role is published to a module by `AuthContext`, **inside `fetchMe` before
  `setUser`**, not only in an effect. React runs effects after a commit, and a
  child that throws during the render a state change causes never reaches one —
  so an effect-only version filed every first-render crash against `anonymous`,
  which is exactly the crash you most want the role for.
- The sink is the console plus a bounded ring at `window.__weareErrors()`.
  Everything in the ring went through `redact` on the way in, so pointing it at
  a real collector cannot become a privacy change by accident.

### Failures nobody was listening for

`installGlobalErrorHandlers()` in `App.js` at module load. `unhandledrejection`
covers a request whose `.then()` chain had no `.catch()` — the spinner that
spins forever; `error` covers a throw in a callback or timer, which no boundary
can see.

**Deliberately not an axios interceptor.** Around sixty call sites already catch
their own failures and say something better than a generic message ("Accept the
creator first"). An interceptor cannot know whether a caller is about to handle
the rejection, so it would double-toast every one of them. The browser knows
exactly that, and only fires `unhandledrejection` when nothing handled it — so
the deliberate `.catch(() => {})` sites stay correctly quiet.

Toasts carry a stable id derived from the message, so a session expiring
mid-screen produces one toast rather than six. A non-request crash gets
"Something went wrong" and never a type name or a stack — the person reading it
cannot act on either.

## Configuration, and refusing to start

Three variables have no default and nothing sensible to fall back to:
`MONGO_URL`, `DB_NAME`, `JWT_SECRET`. `validate_environment()` checks all three
at import, **before** the `os.environ["MONGO_URL"]` a few lines below it, and
exits 1 with every missing one named at once. The order matters — the other way
round, a raw `KeyError` wins the race and the useful message is never printed;
a unit test pins it structurally.

- The list is one boot, not one variable per restart. Reporting only the first
  costs three deploys to fix three blanks.
- `JWT_SECRET` is why this exists at all. The other two were already read at
  import so a missing one crashed the boot, loudly if unhelpfully. `_jwt_secret()`
  read its own per call, so a deploy without it **started cleanly**, served the
  marketing page, and 500'd the first person who tried to sign in. It is still
  a lookup rather than a frozen constant — a test can set it — but a blank now
  raises a `RuntimeError` naming the variable.
- A blank string counts as missing. `JWT_SECRET=` in a `.env` file is an empty
  value, not an absent key, and it is the shape a half-filled `.env.example`
  copy actually takes.
- `_ENV_PRODUCTION` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS`) **warns
  rather than exits**: each has a default that lets the process run, and a
  laptop and the unit suite legitimately have no admin account. Refusing to boot
  over CORS would be worse than saying so loudly, since a proxy may be setting
  the header instead.
- **Unset reads as production.** `_is_production()` treats only
  `dev|development|local|test` as not — the same signal `_simulation_allowed()`
  uses, read the same way. Guessing the other way would silently permit OTP
  simulation on a real deployment. `ENV` is a fallback for hosts that set that
  name; `APP_ENV` wins where both are present.

`backend/.env.example` documents **every** variable the app reads, defaults
included, and `tests/unit/test_environment.py` holds it to that by AST-walking
the backend for `os.environ` reads and diffing against the file. The
notification templates are the half that drifts: they are resolved dynamically
as `AISENSY_TEMPLATE_{event.upper()}`, so no static analysis of the source can
find them and nothing but that test notices when a new `NOTIFY_EVENTS` entry
ships with no line documenting its template. It checks both directions — an
undocumented event, and a documented template for an event that no longer
exists.

## Tests

Dependencies are split in two. `requirements.txt` is the **runtime** set —
what a production build installs and nothing else — and `requirements-dev.txt`
pulls it in and adds pytest, xdist, `requests` (the integration suite drives
the API over real HTTP) and the linters. Install the second one on any machine
you develop or run tests on; CI and `docker compose` both use it, and the
container the app runs in does not.

Three runtime entries are never imported and must not be dropped for looking
unused: `uvicorn` runs the process, `email-validator` is what lets pydantic
build an `EmailStr`, and `python-multipart` is what lets FastAPI parse
`Form()`/`UploadFile` — the brand documents and the profile image. `runtime.txt`
pins **python-3.11**, matching `python:3.11-slim` in `docker-compose.yml`;
without it a host picks its own default and 3.13 makes `pymongo==4.6.3` compile
from source.

```bash
cd backend
pip install -r requirements-dev.txt
pytest tests/unit          # pure functions; runs anywhere, no services needed
pytest tests/              # full suite; needs a live backend + MongoDB
```

`tests/unit/` is the CI gate (`.github/workflows/ci.yml`) and covers the rules
above. `tests/` hits a running server over HTTP — it needs `REACT_APP_BACKEND_URL`,
`MONGO_URL`, `DB_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and reads OTP codes from
the backend log, so it can't gate a PR.

Build collaborations through `tests/pipeline.py` rather than by hand — it routes
each step to whoever owns it. Do not change `addopts` in `pytest.ini`; serialize
with `-n 0`.

### The harness drifted, and nothing could see it

"Can't gate a PR" had a cost, and this is it. When booking became the
creator's alone, `advance_collaboration` started refusing `slot_booked` with a
409 — and `pipeline.py` kept it in `_ADMIN_STEPS` with a `scheduled_at`
payload. Every integration test needing a collaboration past
`commercial_agreed` died in setup, so `attended` through `closed` had no
working integration coverage at all, and the only symptom was an assertion
inside a suite nobody runs on a PR. The draft gate had never been walked end
to end: `PIPELINE` did not list its two states.

It had also drifted in three quieter ways, all fixed in the same pass: the
brand-owned steps went through the brand session, which a weare-run brief
answers with a 404 until a fee is agreed (they go through whoever *runs* the
campaign now); `commercial_agreed` sent a hardcoded 8500, which a fixed brief
refuses unless it is exactly the budget; and `approve_content` sent no
`disclosure_confirmed`.

- **Every step has exactly one owner** — `OWNERS` in `pipeline.py`, admin /
  brand (the runner) / creator / reviewer — and `check_ownership` fails at
  import, naming the state, if one is claimed twice or by nobody. Creator and
  reviewer steps raise from `step()` with a pointer to their helper
  (`book_slot`, `submit_draft`, `approve_draft`, `submit_content`) rather than
  falling through to the admin advance.
- **The ladder comes from the server.** `PIPELINE` and `DRAFT_PIPELINE` are the
  two the harness knows; `ladder_for` picks the one matching the
  collaboration's `state_order` and refuses to guess otherwise. Note the draft
  gate defaults **off** for a brand-posted brief (every one is weare-run), so
  `seed_open_campaign(requires_draft_approval=True)` is how to get it.
- **`tests/unit/test_pipeline_ownership.py` is the half that gates a PR.** It
  loads the harness without a server and checks its tables against
  `_collab_ladder`, `_CREATOR_OWNED_TRANSITIONS`, `_BRAND_OWNED_TRANSITIONS`
  and `_DRAFT_OWNED_TRANSITIONS`. Putting `slot_booked` back in `_ADMIN_STEPS`
  fails four of its tests by name. The next ownership change fails there, on
  the PR that makes it.
- **`tests/test_lifecycle_walk.py` is the one test proving the lifecycle
  completes**: `applied` to `closed` once per ladder, the draft-gate run with
  the booking handshake on as well, reading the stored state back after every
  step.

Two more things stop the rest of `tests/` running today, and both are
setup-level rather than harness-level. Most fixtures register without
`accept_terms`, which `/auth/register` now refuses. And the auth cookies are
`Secure`, so `requests` will not send them back over plain HTTP — the suite
needs the backend behind TLS, or every authenticated call reads "Not
authenticated".

### The unit twin, which does gate a PR

`tests/unit/test_lifecycle_harness.py` walks **every ladder × paid/barter**
(venue, venue+draft, delivery, delivery+draft) from `applied` to `closed`
through the real handlers against mongomock, and after every rung reads the
row back and asks all three parties what happens next: the creator's card
(`_creator_next_action`), the ladder and `_next_action`, the console's own
button (`_console_next_step`), and the eight-stage flow in each voice. Plus
the two dispute outcomes that end an arrangement, at five points across the
ladders. It was committed red first and failed for exactly the reasons
above: barter's dead payment rung, a delivery brief telling the creator to
book a slot, a refund leaving the row live, and undisputable delivery rungs.
`pipeline.py` and `test_lifecycle_walk.py` carry the same matrix for the
integration suite (`LADDERS` by shape and money, `creator_next_action`, the
delivery and barter-close steps, `raise_dispute` / `resolve_dispute`).

- `_console_next_step` is the one reader of "next state, whose, may Advance
  take it" for the console list and detail page, which had two copies, both
  written before the delivery ladder: a delivery row read "owner: admin"
  with an Advance the route refuses. `dispatched` is `_OWN_ROUTE_TRANSITIONS`
  — it carries a tracking reference, so the page links to the dispatch form.
- `ADVANCE_VERB` in `admin/shared.jsx` names that button in the queue and on
  the page, and all three `STATE_META` tables carry the delivery states.
- A barter collaboration has no `payout_due_at` (the card read "Payment due
  by…" under an approval with no money in it, and the late-payout check asks
  the same function), and `can_cancel_slot` follows the route's own
  `slot_booked` precondition rather than the presence of a `slot_id`.

### One rupee formatter

`formatRupees`, `formatInr` and `formatCollabMoney` in `lib/compensation.js`
are the only money formatting in the app. There were seven `formatRupees`
definitions that disagreed (rounded, three-place paise, `null` versus `—`)
and a dozen inline `₹${x.toLocaleString(…)}`; `test_money_display.py` fails
a second definition and an inline format outside the marketing mock-ups.
`formatCollabMoney` is why the creator's card reads "Barter · Dinner for two"
where it used to print `agreed_amount ?? quoted_rate` with a rupee sign —
the creator's own quote, as a fee nobody agreed. The row carries
`compensation_type`, `barter_terms`, `partial_delivery` and `partial_note`,
and the card draws the shortfall with the runner's note on it.

### Every route on the admin router has a caller

`test_admin_surface.py` is `test_manager_experience.py`'s rule pointed at the
largest router in the product. That one made "a backend flow with no UI is not
shipped" mechanical for **one router out of seventeen** and found five real
gaps the day it was written; this one covers 125 routes and found three that
had each cost something — no way to create a campaign manager, no way to clear
a spot check, no way to give a case study the hero image publish requires.

- **The method is part of the match, and that is what makes it work.**
  `/admin/managers` was already in the source as a `GET`, so a pattern reading
  the path alone passes the missing `POST`. Measured: a path-only sweep
  false-passed two of the three real gaps.
- **Five call forms are accepted**, each in use here and each unambiguous
  about the path: `api.get(` with whitespace or a newline before the dot;
  `url:` and `path:` on a `POST` (the offline queue and the review queue both
  declare a request as data, which is a shape worth having rather than one to
  regex around); `endpoint=` as a prop, where `NumberSetting` legitimately
  covers a GET/PUT pair with one value; and `${API_BASE}` or `downloadCsv(`
  for an authenticated link. The last three cannot be method-checked and the
  docstring says so.
- **A "bare path literal anywhere" form was tried and rejected.** It passes
  any route sharing a path with a called one, which is exactly the shape of
  the bugs this is for — it passed both `POST /admin/managers` and
  `POST /admin/case-studies/images` while they were broken.
- **`INDIRECT_CALLERS` names the exemptions one at a time, with the file.**
  Eight routes are called through a path built at the call site — an action
  interpolated into the last segment (`trust/${action}`,
  `deletion-requests/${id}/${kind}`) or a path held in an endpoint map — so
  the literal does not appear in the source at all. A regex tolerant enough
  to pass those passes the real gaps, so they are a reviewable list instead,
  the arrangement `clock-exempt:` and `ALIASES` already use. **Each exemption
  is itself checked**: the named file has to mention the path's head, or an
  exemption would be a claim rather than a fact.
- **`UNBUILT` is a ratchet, not an exemption list.** Nineteen routes are
  genuinely unreachable, reported rather than wired, because nineteen screens
  in one change is how a change stops being reviewable. A second test asserts
  each is **still** uncalled, so building one fails the suite and tells you to
  delete the line. The list can only shrink, and a third test fails any entry
  naming a route that no longer exists.

What is in `UNBUILT` today, by kind: the three admin-editable settings with an
editor endpoint and no form (`trusted-brands`, `large-campaign`,
`leaderboard` — the other six have one); the six background jobs' "run it now"
doors, of which only `/admin/jobs/retention` is wired; `case-studies/order`
and `DELETE case-studies/{id}`; `campaigns/{id}/duplicate` and
`delivery-cost`; `GET /admin/survey/creator`, whose CSV export is wired while
the readable JSON is not; and two reads whose data already reaches the screen
another way (`campaigns/{id}/refund`, `creators/incomplete`) — for those the
honest fix may be deleting the route rather than building a screen.

### Reading the source is not driving the code

Much of `tests/unit/` asserts on the *shape* of a handler — that
`mark_payment_paid` contains the string `_refuse_if_disputed`, that every
console handler taking an id mentions one of the four scoped guards. That is
the right instrument for the failure it is aimed at, which is a **new route
written the old way**: a hand-written list is a list somebody forgets to add
to, and a structural sweep catches the omission on the day it ships.

It cannot catch a guard that is present and does nothing. Measured, not
assumed: pointing `_refuse_if_disputed` at the wrong document inside
`mark_payment_paid` leaves `test_unhappy_paths.py` green and pays out on a
disputed collaboration.

So the money and state paths carry a second layer that **drives the handler and
reads the database back**, in three files:

- `test_money_paths.py` — every payment state (pending, paid, refunded, kill
  fee, void/settled invoices), the dispute freeze on every door that moves
  money, all four mediation outcomes, cancellation notice and withdrawal.
- `test_chasing_and_delivery.py` — all five reminder kinds through
  `run_lifecycle_chasers`, the escalation routing, the SLA-versus-grace split,
  then takedown, partial delivery, reliability and retention.
- `test_scope_mutations.py` — what each of the four scoped roles cannot
  *change* outside its scope, as opposed to what it cannot read.

Three rules they hold themselves to, each learned by breaking the product and
watching a test that should have failed stay green:

- **Assert on stored state, not only on the exception.** A 409 raised after the
  write is not a refusal. Every case reads the row back and checks it did not
  move.
- **Run the guard rather than grepping for it.** Calling a route function
  directly skips its `Depends` entirely — the same trap `bulk_review` re-checks
  by hand — so `guard_allows(fn, role)` pulls the real `require_roles`
  dependency off the signature and calls it. A guard listing the wrong roles
  fails; a string match would not.
- **A test that cannot fail is worse than no test.** Two written here were
  vacuous and were caught by break-testing, not by review: asking
  `_reliability_for` about a creator with no rows returns no row at all, so the
  `on_time_rate is None` branch was never reached; and `asyncio.gather` does
  not interleave under mongomock, so a "concurrent double-pay" test was answered
  entirely by the early read. The first now seeds two live collaborations; the
  second stages the stale read directly, which is what the losing request
  actually sees.

Where a rule is genuinely covered elsewhere, the docstring says so rather than
implying this test is the one holding it — the reminder claim's `state`
precondition is `test_the_clock.py`'s, and the query-level version here is a
different (also real) assertion.

`pip install -r requirements-dev.txt` brings `pytest-cov`. Coverage is
something to go and measure, not a number every run pays for, so it is not in
`addopts`:

```bash
pytest tests/unit --cov=server --cov-report=term-missing
```
