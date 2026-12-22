# Previewing the site

Run the whole stack locally with Docker, sign in as one of the seeded
personas, and click through the flows below.

---

## ⚠️ Read this first — WhatsApp sign-in changed

Sign-in used to fall back to "simulation mode" whenever the AiSensy credentials
were missing: it wrote the real login code into the server log and carried on.
That is a backdoor in any environment reachable from the internet, so the server
now **refuses to issue codes** unless simulation is explicitly permitted.

If your preview environment has no AiSensy credentials, set **one** of these or
login will return `503` and look broken:

```
ALLOW_OTP_SIMULATION=true
# or
APP_ENV=development
```

With simulation on, the 6-digit code is printed in the backend log — the login
screen tells you to look there. Admin sign-in at `/admin/login` uses email and
password and is unaffected either way.

---

## Running it

Needs Docker.

```bash
cp backend/.env.example backend/.env    # then edit ADMIN_PASSWORD and JWT_SECRET
docker compose up
```

Then open **http://localhost:3000**. First run takes a few minutes while
dependencies install; after that it's quick, and both servers hot-reload as you
edit.

Without Docker, run the three pieces yourself:

```bash
# MongoDB on :27017, then…

cd backend
# requirements.txt is the runtime set; -dev.txt pulls it in and adds pytest
# and the linters. Use -dev.txt on a machine you develop on.
pip install -r requirements-dev.txt
uvicorn server:app --reload --port 8001

cd frontend
npm ci
npm start
```

### What happens on the first boot against an existing database

Two migrations run automatically. Neither deletes anything, but take a snapshot
first if the database holds data you care about.

- **A data migration.** The creator approval concept has been called three
  things. The field `vetting_status` is renamed to `verification_status`, and
  the values `"approved"` and `"vetted"` are both rewritten to `"verified"`.
  Collaborations sitting in the `vetted` state move to `verified`. This is what
  makes approved creators visible to brands. One-way, and safe to re-run.
- **An index rebuild.** The unique index on `(campaign_id, creator_id)` is
  replaced with a partial one so a declined creator can apply again. Existing
  collaborations are backfilled with `active: true`.

---

## Demo data, and the accounts that come with it

Creators, brands and campaign managers sign in by WhatsApp OTP only, so until
AiSensy is configured there is no way into any of those accounts. One script
clears the database and fills it with a marketplace that has a history:

```bash
cd backend
ALLOW_OTP_SIMULATION=true APP_ENV=dev python seed_demo.py
```

**It deletes everything first.** It says what it is about to destroy, per
collection, and waits for you to type the database name — pass `--yes` to skip
that in CI or a container, or `--keep` to seed without wiping. It refuses to
run at all unless OTP simulation is on and `APP_ENV` is one of
`dev|development|local|test`; an unset `APP_ENV` reads as production, which is
the safe direction to guess in for a script whose first act is a delete.

Sign in at `/login`, then read the code off the server log — simulation mode
logs it instead of sending it:

```bash
docker compose logs -f api | grep -i "simulation mode"
```

### Creators

| Number | Who |
|---|---|
| `+919900000001` | Ana Kulkarni — verified, strong record. The happy path. |
| `+919900000002` | Bo Sharma — half-finished profile, for the builder and the apply gate |
| `+919900000003` | Cal Mehta — awaiting review, sits in the admin creator queue |
| `+919900000011` | Diya Fernandes — macro tier (128k), for the bands and the report |
| `+919900000012` | Eshan Rai — micro, verified last week, no history: the `new` band |
| `+919900000013` | Farida Qureshi — verification runs out in 25 days |
| `+919900000014` | Gaurav Menon — verification lapsed; cannot apply until they confirm |
| `+919900000015` | Hema Prakash — edited their bank details, so re-checked before new work |
| `+919900000016` | Irfan Baig — three no-shows; raises the suspension prompt |
| `+919900000017` | Jaya Anand — suspended, with a reason. History intact. |
| `+919900000018` | Kabir Shetty — verified, mid-macro |
| `+919900000019` | Lata Bhat — rejected, and has asked to be deleted |

### Brands, and WeAre

| Number | Who |
|---|---|
| `+919900000004` | Riya Nair — Thirdwave Coffee, verified, runs its own campaigns |
| `+919900000005` | Sam Iyer — Copper & Clay, waiting on verification |
| `+919900000008` | Nikhil Bose — Blume Skincare, verified, hands work to WeAre, **owes us an overdue invoice** so it cannot publish |
| `+919900000009` | Aarti Desai — The Permit Room, rejected once then verified |
| `+919900000010` | Farah Sheikh — The Loom Room, rejected |
| `+919900000006` | Priya Rao — WeAre campaign manager: roster, daysheet, slot answers, check-in |
| `+919900000007` | Devika Rao — WeAre team, console scoped to Thirdwave and Blume |

Admin signs in separately at `/admin/login` with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

### What is waiting for you

Seeded so that no screen is empty and every gate has something to fire on: a
collaboration at every state in the ladder and all five exits, one open dispute
freezing a payment, one takedown waiting on an answer and one already actioned,
a booking held for a manager to confirm, an unanswered question on each kind of
campaign, an invitation that lapsed and one still open, a draft abandoned for
six weeks, a campaign four days from its start with two seats unsold, and one
brand sixteen days past due on an invoice.

The script is a script and not an endpoint on purpose: a route that mints
pre-verified accounts with known numbers is a backdoor whether or not it is
guarded, and it would sit in the route table in production. **These numbers are
fake and must never reach production.**

## What to click, and in what order

A fresh database seeds four demo brands, seven open briefs and eight verified
creators, so most screens have something in them immediately.

**1. Signed out — the marketing site**
Go to `/`. Home is brands-first: a static hero (the headline, one lead, two
buttons, one quiet line and the deal card), the spreadsheet-versus-board swap,
a photograph, the four steps, what holds, who built it, a door for creators
and the close. No client is named on the page. Follow the navbar to
`/for-brands` and `/for-creators`. `/how-it-works` and `/why-weare` now
redirect to `/for-brands` (a `<Navigate replace>` here, a 301 on Vercel). On a
phone, scroll past the hero for the sticky bottom ask. Try a URL that does not
exist — it lands on a designed 404 rather than silently redirecting home,
which is what it used to do.

Then **`/campaigns`** for the shop window: real open briefs from verified
brands. A visitor can read them without an account.

**2. Admin — `/admin/login`**
Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. You'll see:
- six metric tiles including **platform revenue** and **owed by brands**, which
  the console never reported before;
- a queue strip that should read zero when there's no work waiting;
- the verification queue split into **New / Edited since approval / Never finished** —
  the last tab is people who signed up and abandoned onboarding, who used to
  clutter the review list as nameless rows;
- **Brands to verify**, which had no interface at all before;
- the collaborations board, where steps the brand owns now say *"waiting on the
  brand"* instead of offering an Advance button the API refuses;
- **Who did what** — the audit trail.

**3. Creator — `/signup?role=creator`**
Note the terms checkbox: signup is refused without it, and the acceptance is
stored against the account. Complete onboarding, including the new **Getting
paid** section (UPI + PAN). Land on the dashboard and see the amber banner
explaining you can't pitch until you're approved. Try to open a brief — the
Apply button is replaced by the reason you can't.

Approve yourself from the admin console, reload, and the brief becomes
applicable.

**4. Brand — `/signup?role=brand`**
Post a campaign, then **Save as draft**. On the dashboard the draft now has
**Publish / Edit / Delete** — before this, a saved draft could never be
published, edited or removed.

Publish it, apply as your creator account, then vet the applicant from the admin
console. Now open **Applicants** on the brand dashboard: the pitch, the rate,
the profile, and Accept / Decline. That page is the half of the marketplace that
didn't exist.

**5. The full loop**
Accept → agree the fee → book a slot (a real date and time, which the creator
now sees) → mark attended → submit content as the creator → **approve or ask for
a change** as the brand → move to payment → record the payout with a reference.

Two things to try breaking on purpose:
- Double-click **Advance** on the admin board. The second click is refused
  instead of silently skipping a stage.
- Move a creator with no UPI/PAN to payment. It's refused, rather than marking a
  payout we have no way of sending.

---

## Configuration worth knowing

Three variables have no default, and the server **refuses to start** without
them rather than failing later: `MONGO_URL`, `DB_NAME` and `JWT_SECRET`. It
prints all of the missing ones at once and exits 1, so a half-filled `.env` is
one restart to fix rather than three. `JWT_SECRET` is the reason — without the
check a deploy missing it booted happily and only broke when somebody tried to
sign in.

`ADMIN_EMAIL`, `ADMIN_PASSWORD` and `CORS_ORIGINS` warn instead of stopping the
boot; set `APP_ENV=development` on a laptop to silence them.

| Variable | Effect |
| --- | --- |
| `ALLOW_OTP_SIMULATION` | Permits log-based login codes. Required in any environment without AiSensy. |
| `PLATFORM_FEE_PERCENT` | The margin charged to brands, previously hardcoded at 15% in a frontend dialog. Default 15. |
| `ADMIN_PASSWORD_RESET` | Set true for one boot to overwrite an existing admin password. Seeding is otherwise create-only. |
| `TERMS_VERSION` | Stamped onto accounts at signup. Bump it when the terms change. |
| `AISENSY_TEMPLATE_<EVENT>` | Per-event WhatsApp template. Events without one are still recorded in-app. |
| `INSTAGRAM_APP_ID` / `_SECRET` / `_REDIRECT_URI` | Meta app for official Instagram stats. All blank = feature off, connect button clearly disabled, counts stay self-reported. |
| `INSTAGRAM_TOKEN_KEY` | Fernet key encrypting access tokens at rest. Absent = feature stays off rather than storing tokens in the clear. |
| `INSTAGRAM_STATS_TTL_HOURS` | How long a cached reading counts as current. Default 12; never fetched on page load. |
| `PROFILE_NUDGE_AFTER_DAYS` | How long before an unfinished creator profile gets its one WhatsApp chase. Default 3. |
| `PRIVATE_UPLOAD_DIR` | Where brand verification documents land. Must not be `UPLOAD_DIR`, which is served as static files; these are reachable only through the audited admin route. Default `backend/private_uploads`. |
| `REACT_APP_GOOGLE_MAPS_API_KEY` (frontend) | Places autocomplete and the draggable map pin on the creator address field. Blank = the field is a plain textarea and everything still works; no pin is collected. Restrict the key by HTTP referrer in the Google Cloud console to your deployed origins, and to Maps JavaScript API + Places API + Static Maps API. |
| `REACT_APP_STUDIO_URL` (frontend) | Parent-studio link behind the "A WeAre Studios offering" endorsement in the nav and home footer. Blank renders the line as plain text rather than a dead link. |

Full list with comments: `backend/.env.example`.

### The three server-rendered pages, and the deploy step they need

> **The decision was reversed in December 2026. Everything public now goes
> through this site's own origin, forwarded by `frontend/api/[...path].js`.**
>
> Three settings and no more:
>
> - **Vercel** — `BACKEND_ORIGIN` = the backend's own origin. Read at runtime
>   by the function, so it is in neither this repository nor the browser.
>   **Only its scheme and host are used**, whatever the field holds: a
>   trailing slash or a path such as `/api` is dropped, and so are quotes and
>   spaces. A path there is appended to a path that already carries one, so
>   the backend is asked for `/api/api/health` and answers with its own
>   generic 404 — the forwarder looks broken and the value looks right.
> - **Vercel** — `REACT_APP_BACKEND_URL` **unset**. It is baked into the
>   bundle, so a value here publishes the address and makes every call
>   cross-site. Blank means same-origin.
> - **Backend** — `CORS_ORIGINS` = the site's own origin, first in the list.
>   `_share_base()` falls back to it, so this one variable is what every
>   generated link and every "Sign up to apply" button is built from.
>   `PUBLIC_SHARE_BASE_URL` stays **unset**; setting it to the backend would
>   undo the masking.
>
> The browser then talks only to this site: `/api/...` and the seven paths
> below are forwarded, and nothing names the backend anywhere.
>
> **Why it was reversed.** `PUBLIC_SHARE_BASE_URL` was chosen because Vercel
> parses `vercel.json` at deploy time, before the build runs, so a rewrite
> destination cannot read an environment variable and has to be a literal
> hostname committed here — a trade that was declined. That reasoning still
> holds and is why this is a **function** rather than a rewrite destination: a
> function reads `process.env` at runtime, so the address is set once in the
> dashboard and is in neither the repository nor the browser. What changed is
> that two costs of the old arrangement turned out to be larger than the one
> it avoided:
>
> - **The auth cookie is `SameSite=None; Secure`.** With the API on another
>   host it is a third-party cookie, and Safari discards those silently — so
>   an iPhone creator signed in and was signed straight out again, with
>   nothing on screen to say why. Forwarding through this origin makes it
>   first-party, and nothing in the backend had to change.
> - **`/c/{id}` is the link we send creators on WhatsApp.** Pointed at the
>   site origin with the rewrites inert, it fell through to the catch-all and
>   opened the React app, which has no route for it — so the shared link
>   showed "page not found". That is the first thing a creator sees.
>
> **What it costs.** A Vercel function refuses a request body over 4.5 MB, so
> `MAX_UPLOAD_MB` must stay below that — it is set to 4. An upload larger than
> that fails with a 413 at the edge, before the backend sees it. The other
> cost is a hop: every API call is forwarded, which adds the function's own
> latency to each one.
>
> **`PUBLIC_SHARE_BASE_URL` still works** and is the fallback if the forwarder
> is ever removed: set it to the backend's origin and links point straight
> there, at the price of the API hostname being the URL a brand reads, the
> cookie being third-party again, and `robots.txt` needing to name that host.
>
> **Every route into the function is an explicit rewrite**, and the path it
> should ask the backend for travels in a `__path` query parameter, which the
> function takes off before forwarding. The eight entries in
> `frontend/vercel.json` — the seven public pages plus `/api/:__path+` — must
> stay **above** the catch-all, and the catch-all's `(?!api)` is what stops
> the SPA swallowing `/api/*`.
>
> **No destination may match a source, and two spellings here are the whole of
> that rule.** Every rewrite lands on `/api` with a query, so anything
> matching a bare `/api` rewrites the destination a second time and the real
> path is lost. It was `/api/:path*`, and `*` allows zero segments: the marker
> came back as `/api` and the backend was asked for `/api` whatever had been
> requested — `/api/health`, `GET /api/auth/login` (a 405 if it arrived) and
> `/c/{id}` all answering with one generic `{"detail":"Not Found"}`, which
> reads as a backend fault and is a routing one. `:__path+` requires a
> segment.
> The catch-all's lookahead was `(?!api/)`, which does not exclude `/api`
> either, so the second pass fell through to it and served the React app. Both
> are pinned by `test_no_rewrite_destination_is_itself_rewritten`, which
> matches each destination against every source the way path-to-regexp 6 does.
>
> **Every response carries `x-weare-forwarded-path`**, set before the
> `BACKEND_ORIGIN` check. This is the one failure the arrangement cannot
> otherwise report — a forwarder that reaches the right host and asks the
> wrong path is answered by the real backend, with its own 404, and nothing
> says which path it asked for. It carries the path and never the hostname,
> and because it is set before the check, a preview with no address still
> reports the routing.
>
> **Every capture is named `__path`, the same as the marker.** Vercel appends
> a source's captured groups to the destination's query, so with the captures
> named `:id`, `:slug` and `:path` every forwarded request carried a parameter
> nobody sent — `/api/health?path=health`, read off the header below. Deleting
> it by name alone would be a second bug, since `id` and `path` are ordinary
> parameters a real caller may send; sharing the marker's name means one
> delete takes both, and the marker is told from the appended capture by its
> leading slash rather than by the order Vercel wrote them in.
>
> **The modifier belongs to the source, never to the destination.** The source
> says how much to match (`:__path+`); the destination substitutes the capture
> by name (`:__path`). Spelled in both, the capture was substituted and the `+` was
> left standing in a query value — where form decoding reads it as a space, so
> the backend was asked for `/api/health ` with a trailing space. The header
> above is the only reason that was visible rather than guessed at.
>
> **It was `api/[...path].js` reading `req.query.path`, and both halves were
> wrong on a real deployment.** Outside Next.js, Vercel generates a route for
> that filename matching a *single* segment, so `/api/__public/c/abc123` met
> Vercel's own `404 NOT_FOUND` before any code ran; and `req.query.path` was
> not populated, so `/api/health` forwarded as a bare `/api/` and came back as
> the backend's generic `Not Found`. Every structural test passed throughout.
> The function is `api/index.js`, flat and declared under `functions` so a
> build that cannot find it fails loudly, and `test_vercel_proxy.py` now
> *runs* the path builder in node over deep paths and query strings.
> (The rewrites used to carry `"//"` keys
> explaining themselves inline; Vercel rejects unknown properties on a rewrite
> object, so the notes live here instead.)

Five pages are **server-rendered by the backend**, not by the React app, and
that is not a style choice: the crawlers that build a WhatsApp, Instagram or
Slack preview do not run JavaScript, so Open Graph tags the SPA sets at runtime
are tags nobody ever sees. The page a person opens and the page a crawler
scrapes are the same one, so the preview cannot promise something the link does
not show.

| Path | What it is |
| --- | --- |
| `/c/:id` | A live brief from a verified brand. What the Share button copies. |
| `/brands/:id` | The brand's own public page, linked from every campaign card and every shared brief. |
| `/sitemap.xml` | Every marketing page, public brand page, live brief and published case study, so a crawler has something to follow. `robots.txt` names it, so both have to resolve to the same host. |
| `/work` | The case-study shelf. |
| `/work/:slug` | One campaign we ran, written up. |
| `/survey` | The anonymous creator research survey, `GET` and `POST`. Server-rendered because it is a WhatsApp link opened on mobile data **and** because it must work with JavaScript disabled — without a script the browser posts the form straight back to this path and gets a thank-you page. Disallowed in `robots.txt` and `noindex` on the page: a survey in a search index answers from whoever wandered in. |
| `/influencer-marketing/:slug` | The landing page matrix: the national hub (`india`), a city (`mumbai`), a sector nationally (`food-drink-india`) or a sector in a city (`food-drink-mumbai`). **Generated from live supply** — a slug that parses but has too few verified creators behind it 404s on purpose, because a page we cannot staff is a page that earns a refund. |

The last two are the only pages on this site written to be **found** rather
than sent: a brand searching for the kind of campaign they want to run should
reach the one we ran. That needs a page a crawler can read without running
JavaScript — and they are also what we paste into a chat with a brand, so the
preview is the pitch. Both reasons point the same way, which is why they are
here rather than in the SPA with the rest of the marketing site.

It was five, then three when the marketing site moved into the SPA, and five
again with case studies. `/for-brands` and `/for-creators` are ordinary React
routes now — see below.

If you ever take the other route, repoint all seven at your Railway URL; they
must stay **above** the catch-all:

```json
{ "source": "/c/:id",       "destination": "https://your-api.up.railway.app/c/:id" },
{ "source": "/brands/:id",  "destination": "https://your-api.up.railway.app/brands/:id" },
{ "source": "/sitemap.xml", "destination": "https://your-api.up.railway.app/sitemap.xml" },
{ "source": "/work",        "destination": "https://your-api.up.railway.app/work" },
{ "source": "/work/:slug",  "destination": "https://your-api.up.railway.app/work/:slug" },
{ "source": "/influencer-marketing/:slug", "destination": "https://your-api.up.railway.app/influencer-marketing/:slug" },
{ "source": "/survey",     "destination": "https://your-api.up.railway.app/survey" }
```

Verify either arrangement by asking for the sitemap and reading what comes
back, rather than by reading the config — an inert rewrite and a working one
are indistinguishable in the file:

```bash
curl -sS https://<the origin you chose>/sitemap.xml | head -c 200
```

XML means it reached the backend. `<!doctype html>` means it did not.

**All seven or none.** They are one feature, and shipping part of it means a
link into a page that does not exist: the brief page links to the brand page,
the brand page lists the briefs, the case study links to both, and the sitemap
points at all of them.

The alternative, if you would rather not proxy: set `PUBLIC_SHARE_BASE_URL` to
the backend's own origin and links will point straight at it. That works
immediately but the URL is the API host, which is uglier to read out.

Until one of the two is done, a shared link opens the React app and previews as
the generic site card.

`frontend/src/setupProxy.js` is the same three paths for the dev server, so
`docker compose up` behaves like the deployed site. It does not exist in a
production build, so it cannot mask a missing rewrite.

### The marketing site, and the preview it gave up

Three pages — `/`, `/for-brands`, `/for-creators` — plus `/contact` and a
designed 404. **All of them are React routes.** `/how-it-works` and
`/why-weare` were folded into `/for-brands` and redirect there.

Two of them used to be server-rendered HTML written by hand in `server.py`, for
the preview reason above. That had three costs, and they were the reason for
moving:

- a page the backend renders cannot be reached with a `<Link>`, so
  `/how-it-works` and `/why-weare` could not exist alongside them at all;
- the rewrites that would have pointed at them were never repointed, so in
  production both answered with the SPA's catch-all — the nav and footer links
  went nowhere;
- the copy existed only there, so the site's own pages could not reuse a word
  of it.

**What that traded away:** WhatsApp and other non-JS crawlers now read the
static tags in `public/index.html` rather than each page's own, so a marketing
link pasted into a chat previews with the site-wide card.
`frontend/src/components/marketing/PageMeta.jsx` says so at the top of the
file. To buy it back without moving the pages again, point the rewrites at a
prerender service, or add a Vercel `has` condition matching crawler
user-agents. `/c/:id` and `/brands/:id` stay server-rendered because there the
shared link *is* the preview, and the trade would not be worth making.

**Image slots.** Every marketing page has deliberate placements — hero,
alternating text-and-image sections, proof areas — and none of them fetches
anything. Each is a `PlaceholderImage`: a tint from the warm palette with the
site's grain over it, in a container that already occupies the space the
photograph will. Each carries a `PLACEHOLDER IMAGE:` comment saying what
belongs there, and `data-placeholder` on the element. Dropping a real image in
is one prop (`src`) and the layout does not move, so the photography can arrive
one slot at a time.

### Deploying the frontend to Vercel

`frontend/vercel.json` rewrites everything to `/index.html` so react-router
handles the URL. Vercel checks the filesystem before rewrites, so the hashed
bundles under `/static/` are still served as files — only paths with no file
behind them fall through to the app.

The rule excludes `/api/`. `API_BASE` is `` `${REACT_APP_BACKEND_URL}/api` ``,
so an unset or empty `REACT_APP_BACKEND_URL` makes the app call same-origin
`/api` — and a blanket catch-all would answer those with the HTML shell, which
surfaces as every request failing to parse rather than as the misconfiguration
it is. Excluded, they 404 honestly. Set `REACT_APP_BACKEND_URL` to the Railway
URL and the calls are absolute anyway.

---

## Still outstanding

- **`/terms` and `/privacy` are placeholders.** They describe what the product
  actually does with data, and say so, but they are not legal text. Replace
  them and bump `TERMS_VERSION`.
- **The admin password in git history.** It's out of `auth_testing.md`, but the
  old value is still in earlier commits. Treat it as compromised and rotate it.
- **No escrow.** The landing page no longer claims funds are held — closing that
  gap needs a payment gateway and a merchant account.
- **The integration suite hasn't been run** against a live server since it was
  updated; it needs a running backend and MongoDB. `cd backend && pytest tests/`
  once you have the stack up. The unit suite (`pytest tests/unit`) runs anywhere
  and is green.
