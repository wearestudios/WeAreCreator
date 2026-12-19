# Putting WeAre Creators on a subdomain of the studio's domain

The goal: a creator or a brand types one address, lands on the product, and can
register. Today the frontend is on a Vercel-generated hostname and the backend
is on its own hosting-provider hostname, which is why every link we send looks
like infrastructure rather than like us.

Throughout, replace:

- `STUDIO` — the studio's registrable domain, e.g. `wearestudios.com`
- `creator.STUDIO` — the site people visit
- `api.creator.STUDIO` — the API

Two names, not one, and **both must sit under the same registrable domain**.
That is the one decision in here that is not cosmetic; see "Why the API needs a
sibling subdomain" below.

---

## The records to add at the DNS provider

Only the person who owns the DNS zone can add these. Two records, plus whatever
certificate-validation record the backend host asks for.

| Host / name | Type | Value | TTL |
| --- | --- | --- | --- |
| `creator` | `CNAME` | `cname.vercel-dns.com.` | automatic / 300 |
| `api.creator` | `CNAME` | *the hostname the backend host gives you* | automatic / 300 |

Notes that cost an afternoon if missed:

- **The "name" field is the label, not the full address.** At most providers
  (Cloudflare, GoDaddy, Namecheap, Hostinger, BigRock) typing `creator` yields
  `creator.STUDIO`. Typing `creator.STUDIO` yields
  `creator.STUDIO.STUDIO`, which resolves to nothing and looks like a
  propagation delay.
- **On Cloudflare, set both records to "DNS only" (grey cloud), not proxied.**
  An orange-cloud record puts Cloudflare's certificate in front of Vercel's,
  which breaks Vercel's own domain verification, and in front of the API, which
  breaks the `307` redirect to signed S3 URLs.
- The backend host's value differs by provider: Railway gives a
  `*.up.railway.app` hostname to `CNAME` to, Render gives
  `*.onrender.com`, Fly gives you an `A`/`AAAA` pair instead. Use what the
  host's "custom domain" screen prints — do not guess.
- Nothing here needs an apex (`STUDIO` itself) record, so the studio's own
  site is untouched.

Then, in each dashboard:

- **Vercel** → Project → Settings → Domains → Add `creator.STUDIO`. It
  verifies the CNAME and issues the certificate itself.
- **The backend host** → Settings → Custom domain → Add `api.creator.STUDIO`,
  and add whatever `TXT`/`CNAME` validation record it asks for.

---

## Why the API needs a sibling subdomain

The session cookies are set with `SameSite=None; Secure` (`_set_auth_cookies`
in `backend/server.py`). That is correct for a cross-site setup, but
`SameSite=None` is not a guarantee that the cookie arrives — it is permission
to send it, which the browser can still refuse.

Safari blocks third-party cookies outright, and Brave and Firefox partition
them. With the site on `creator.STUDIO` and the API on a provider hostname,
every cookie the API sets is third-party, so on an iPhone the sign-in request
would succeed, return `200`, and the next request would arrive signed out. That
is the worst shape of the failure: no error, just a login screen that never
sticks — for an audience that is mostly on phones.

Put the API on `api.creator.STUDIO` and the two are the same site. The cookie
is first-party, no browser partitions it, and nothing in the code has to
change.

---

## Environment variables to change

### Backend

| Variable | Value |
| --- | --- |
| `CORS_ORIGINS` | `https://creator.STUDIO` — exact origin, no trailing slash, no `*`. |
| `PUBLIC_SHARE_BASE_URL` | `https://creator.STUDIO` **if** the Vercel rewrites below are repointed. Otherwise `https://api.creator.STUDIO`. |
| `APP_ENV` | `production`, set explicitly. |

If the studio's own site should also be able to call the API later,
`CORS_ORIGINS` takes a comma-separated list. Add origins one at a time; never
`*`, because the cookie is credentialed.

### Frontend (Vercel — build-time, so redeploy after changing)

| Variable | Value |
| --- | --- |
| `REACT_APP_BACKEND_URL` | `https://api.creator.STUDIO` — the bare origin; the app appends `/api` itself. |
| `REACT_APP_SHARE_BASE_URL` | `https://creator.STUDIO` |
| `REACT_APP_STUDIO_URL` | `https://STUDIO` — makes the "A WeAre Studios offering" line a real link. |

These are inlined into the bundle at build time. Changing one in the Vercel UI
does nothing until the next deploy.

### Everything else that names a hostname

Each of these is registered with a third party against the old origin and will
start refusing requests the moment the site moves:

- **Google Maps browser key** — the HTTP-referrer restriction is the only thing
  protecting it. Add `https://creator.STUDIO/*`. Without this the address
  field silently falls back to a plain textarea.
- **`INSTAGRAM_REDIRECT_URI`** and the matching value on the Meta app — these
  must match byte for byte, scheme and trailing slash included.
- **S3 bucket CORS** — `AllowedOrigins` gains `https://creator.STUDIO`, or
  verification documents and drafts fail to open in the console with a CORS
  error while `curl` against the same signed URL works.

---

## The seven rewrites, which can finally be repointed

Seven paths are rendered by the backend, not by the React app: `/c/:id`,
`/brands/:id`, `/work`, `/work/:slug`, `/sitemap.xml`, `/survey` and
`/influencer-marketing/:slug`. They are the pages a crawler reads and the
pages a WhatsApp preview is built from.

`frontend/vercel.json` currently points all seven at `/index.html`, which is
what the catch-all below them does anyway — they are inert, and the deploy
relies on `PUBLIC_SHARE_BASE_URL` pointing at the API host instead. The reason
recorded in `PREVIEW.md` is that **Vercel parses `vercel.json` at deploy time,
before the build runs**, so a destination cannot come from an environment
variable; it has to be a literal hostname committed to this repository, and
nothing here knew the API origin.

**A fixed subdomain answers that.** `api.creator.STUDIO` is ours, it does not
change when the hosting provider does, and committing it costs nothing. With
the seven repointed, every public link reads `creator.STUDIO` rather than the
API hostname — which is the half of this change a brand actually sees.

That edit is deliberately **not** in this document's change: it needs the real
domain, and a placeholder hostname committed to `vercel.json` is a deploy that
404s rather than one that is obviously unfinished.

When it is made, three files move together or none do:

1. `frontend/vercel.json` — the seven destinations.
2. `frontend/public/robots.txt` — the `Sitemap:` line, which is static and
   which no environment variable can set.
3. `PREVIEW.md` — the record of which arrangement is live.

Verify by asking for the sitemap rather than by reading the config, because an
inert rewrite and a working one look identical in the file:

```bash
curl -sS https://creator.STUDIO/sitemap.xml | head -c 200
```

XML means it reached the backend. `<!doctype html>` means it did not.

---

## Can people actually register once this is done?

The subdomain is necessary and not sufficient. Public sign-up is the WhatsApp
OTP flow — `POST /auth/otp/request` then `/auth/otp/verify` — and
`/auth/register` (email and password) is staff only. So:

- **`AISENSY_API_KEY` and `AISENSY_CAMPAIGN_NAME` must be set.** Without an
  AiSensy credential the server refuses to issue a code and returns `503`;
  the sign-up screen reads as broken. This is the one hard blocker between a
  working subdomain and a creator with an account.
- **`ALLOW_OTP_SIMULATION` and `OTP_TEST_CODE` must stay unset.** Both are
  refused outright when `APP_ENV` reads as production, and the boot log says
  so, but a box with either set is handing out a login bypass to anyone who
  knows a phone number.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` must be set, or nobody can sign in at
  `/admin` to verify the creators and brands who register.
- Storage must be S3, not local disk — `DEPLOYMENT.md` covers why, and the
  process refuses to start in production otherwise.

---

## In order

1. Add the two DNS records.
2. Add `creator.STUDIO` in Vercel and `api.creator.STUDIO` on the backend host;
   wait for both certificates.
3. Set `CORS_ORIGINS`, `PUBLIC_SHARE_BASE_URL` and `APP_ENV` on the backend and
   restart it.
4. Set the three `REACT_APP_*` variables in Vercel and redeploy.
5. Update the Maps referrer restriction, the Instagram redirect URI and the S3
   CORS origins.
6. Confirm AiSensy is configured, then register a real account end to end from
   a phone.
7. Optionally repoint the seven rewrites and move `PUBLIC_SHARE_BASE_URL` to
   the site origin.

### Checks worth making before calling it done

```bash
# The site answers on the new name.
curl -sI https://creator.STUDIO | head -1

# The API answers, and the certificate is for our name.
curl -sI https://api.creator.STUDIO/api/public/proof | head -1

# CORS names the exact origin and not a wildcard.
curl -sS -o /dev/null -D- -H "Origin: https://creator.STUDIO" \
  https://api.creator.STUDIO/api/public/proof | grep -i access-control-allow

# Private uploads are still not public. Must be 403 or 404.
curl -sI "https://YOUR-BUCKET.s3.REGION.amazonaws.com/private/x.pdf" | head -1
```

Then sign in on an **iPhone, in Safari**, not only in Chrome on a laptop. That
is the browser the cookie arrangement above exists for, and it is the one that
fails quietly.
