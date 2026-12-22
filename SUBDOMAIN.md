# creators.wearestudios.in

The product sits on a Vercel-generated hostname today, so every link we send a
brand or a creator reads as infrastructure. It moves to
**`creators.wearestudios.in`** — a subdomain of the studio's own domain, which
costs nothing, needs no new registration, and says what the thing is.

This is the operator's half: the record to add, the settings to change, and
the one thing that has to be true before anybody can actually register. The
code half — routing the API through the site's own address, share links and
auth cookies — is being built in its own thread and is not described here, so
that one arrangement is not written down twice in two states of
half-correctness.

---

## The record to add

One record, at whoever hosts DNS for `wearestudios.in`.

| Host / name | Type | Value | TTL |
| --- | --- | --- | --- |
| `creators` | `CNAME` | `cname.vercel-dns.com.` | automatic / 300 |

Then in Vercel: Project → Settings → Domains → Add `creators.wearestudios.in`.
It verifies the record and issues the certificate itself.

Three things that cost an afternoon if missed:

- **The "name" field is the label, not the whole address.** At most providers
  — Cloudflare, GoDaddy, Namecheap, Hostinger, BigRock — typing `creators`
  gives you `creators.wearestudios.in`. Typing the full address gives you
  `creators.wearestudios.in.wearestudios.in`, which resolves to nothing and
  looks exactly like a propagation delay.
- **On Cloudflare, set it to "DNS only" (grey cloud), not proxied.** An
  orange-cloud record puts Cloudflare's certificate in front of Vercel's and
  breaks Vercel's own domain verification.
- **Nothing here touches the apex.** `wearestudios.in` itself keeps whatever
  records it has, so the studio's site is untouched.

---

## Why there is no `api.` subdomain

The obvious shape is a second subdomain for the backend, and it was what this
document originally said to do. The reason was the session cookies: they are
set `SameSite=None; Secure`, which is permission to send a cookie across
sites rather than a guarantee that it arrives. Safari blocks third-party
cookies outright and Brave and Firefox partition them, so with the API on a
hosting-provider hostname the sign-in request would return `200` and the next
request would arrive signed out — no error, just a login screen that never
sticks, for an audience that is mostly on phones.

A sibling subdomain fixes that. **Routing the API through the site's own
address fixes it better**, and that is what is being built: Vercel forwards
`/api/*` to the backend, reading the backend's address from a `BACKEND_ORIGIN`
variable rather than from anything committed here. The browser then only ever
talks to `creators.wearestudios.in`, so the cookie is plainly first-party — no
browser has a policy to apply to it — and there is one DNS record, one
certificate and one origin instead of two of each.

It also moves the backend's address out of the repository and into a variable,
which is what lets the host change without a commit.

---

## What to set, and who sets it

### Yours — the Vercel project and the backend's own settings

| Where | Variable | Value |
| --- | --- | --- |
| Vercel | `BACKEND_ORIGIN` | The backend's current origin, e.g. `https://<app>.up.railway.app`. No trailing slash. |
| Backend | `APP_ENV` | `production`, set explicitly. Unset reads as production anyway, but the explicit value is what stops a future `development` default from being a surprise. |
| Backend | `CORS_ORIGINS` | `https://creators.wearestudios.in` — exact origin, no trailing slash, never `*`. |

`CORS_ORIGINS` is worth setting even though the forwarder means the browser
never makes a cross-origin call: `_share_base()` falls back to it when
`PUBLIC_SHARE_BASE_URL` is unset, so it is doing a second job.

### The forwarder thread's — don't set these from here

`REACT_APP_BACKEND_URL`, `PUBLIC_SHARE_BASE_URL`, the seven server-rendered
rewrites in `frontend/vercel.json` and the `Sitemap:` line in
`frontend/public/robots.txt` are all part of one arrangement, and that
arrangement is being made in the thread building the forwarder. Setting half
of it from here is how a deploy ends up with share links on one origin and
pages on another.

### Registered with somebody else, against the old origin

Each of these names a hostname somewhere outside this repository and will
start refusing requests the moment the site moves:

- **The Google Maps browser key.** The HTTP-referrer restriction is the only
  thing protecting it. Add `https://creators.wearestudios.in/*` in the Google
  Cloud console. Without it the creator address field silently falls back to a
  plain textarea — no error, just no map.
- **`INSTAGRAM_REDIRECT_URI`, and its twin on the Meta app.** These must match
  byte for byte, scheme and trailing slash included.
- **The S3 bucket's CORS `AllowedOrigins`.** A private file is served as a
  `307` to a signed URL, so the browser fetches the object from the bucket
  itself — that request is cross-origin whatever the forwarder does. Without
  the new origin listed, verification documents and drafts fail to open in the
  console with a CORS error while `curl` against the same signed URL works.

---

## The domain is not what stops people registering

Worth being plain about, because the subdomain is necessary and not
sufficient. Creators and brands sign up with an email and a password.

- **`RESEND_API_KEY` and `EMAIL_FROM` have to be set**, and `EMAIL_FROM` has to
  be on a domain verified in Resend. Without them people can still sign up and
  log in, but nobody can confirm an address or reset a forgotten password.
- **`AISENSY_API_KEY` and `AISENSY_CAMPAIGN_NAME` are optional.** They add
  WhatsApp codes as a second way in; without them the screens do not offer it.
- **`ALLOW_OTP_SIMULATION` and `OTP_TEST_CODE` must stay unset.** Both are
  refused outright when `APP_ENV` reads as production and the boot log says
  so, but a box with either set is handing a login bypass to anyone who knows
  a phone number.
- **`ADMIN_EMAIL` and `ADMIN_PASSWORD` have to be set**, or nobody can sign in
  at `/admin` to verify the creators and brands who do register.
- **Storage has to be S3.** `DEPLOYMENT.md` covers why; the process refuses to
  start in production on local disk.

---

## In order

1. Add the `creators` CNAME.
2. Add `creators.wearestudios.in` in Vercel; wait for the certificate.
3. Set `BACKEND_ORIGIN` in Vercel, and `APP_ENV` and `CORS_ORIGINS` on the
   backend; restart the backend and redeploy the frontend.
4. Update the Maps referrer restriction, the Instagram redirect URI and the S3
   CORS origins.
5. Confirm AiSensy is configured.
6. Register a real account end to end, from a phone.

### Before calling it done

```bash
# The site answers on the new name.
curl -sI https://creators.wearestudios.in | head -1

# The API answers through the site's own address, not a second hostname.
curl -s https://creators.wearestudios.in/api/public/proof | head -c 200

# Private uploads are still not public. Must be 403 or 404.
curl -sI "https://YOUR-BUCKET.s3.REGION.amazonaws.com/private/x.pdf" | head -1
```

Then **sign in on an iPhone, in Safari** — not only in Chrome on a laptop.
Safari's cookie policy is the thing the whole single-origin arrangement above
exists for, and it is the one that fails quietly.
