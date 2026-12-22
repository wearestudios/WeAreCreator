// The backend, served from this site's own address.
//
// Two problems, one answer. The site is on Vercel and the API is on another
// host, so (a) the auth cookie is `SameSite=None` on a different site, which
// Safari discards silently — an iPhone creator signs in and is immediately
// signed out — and (b) the shareable brief at `/c/{id}` is rendered by the
// backend, so on Vercel it fell through to the React app, which has no route
// for it and shows "page not found". Forwarding both through this origin
// fixes each: the cookie is first-party, and the link resolves.
//
// **The backend's address is an environment variable, not a literal.**
// `vercel.json` is parsed at deploy time and cannot read `process.env`, so a
// rewrite destination has to be committed — which would publish the address in
// the repository. A function reads it at runtime instead, so it is set once in
// the Vercel dashboard and appears in neither the repository nor the browser.
//
// What a creator's browser sees is this origin and nothing else.

// **Only the scheme and the host are used, whatever the variable says.**
// A dashboard field is typed by a person, and the two spellings that reach it
// are a trailing slash and a path — `host/api` with a scheme on the front,
// written by somebody reasoning that the API lives under `/api`. Either one
// is appended to a path
// that already carries it, so the backend is asked for `/api/api/health` and
// answers with its own generic 404: the forwarder looks broken and the value
// looks right. Measured against the real backend — `/api/health` is 200 and
// `/api/api/health` is that 404. Quotes are stripped for the same reason:
// pasting a value with them is a thing that happens, and a quoted host is
// not a host. (The examples here carry no scheme because a literal `https://`
// in this file is what `test_no_hostname_is_committed_in_either_file` sweeps
// for, and the one it must keep catching is a real address.)
//
// `new URL` is what decides, so there is no second parser here: `.origin` is
// scheme, host and port and nothing else. A value with no scheme is read as
// `https://`, which is the only scheme this can be. An unusable value leaves
// `ORIGIN` empty and the refusal below says so, rather than being forwarded
// somewhere unintended.
function backendOrigin(raw) {
    const value = (raw || "").trim().replace(/^["']|["']$/g, "").trim();
    if (!value) return "";
    try {
        return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`)
            .origin;
    } catch {
        return "";
    }
}

const ORIGIN = backendOrigin(process.env.BACKEND_ORIGIN);

// **Every route into this function is an explicit rewrite, and the path it
// should ask the backend for arrives in this query parameter.**
//
// The first version was `api/[...path].js`, reading the segments off
// `req.query.path`, and both halves of that failed on a real deployment:
//
//   - Outside Next.js, Vercel generates a filesystem route for that filename
//     that matches **one** segment, so `/api/__public/c/abc123` never reached
//     the function at all — the edge answered with its own `404 NOT_FOUND`
//     before any code ran. Measured on the PR 69 preview.
//   - `req.query.path` was not populated either, so `/api/health` forwarded as
//     a bare `/api/` and came back as the backend's generic `Not Found`. Field
//     reports disagree about whether the key is `path` or `...path`, which is
//     reason enough never to depend on it.
//
// So the filename carries no dynamic segment, `vercel.json` names each path it
// forwards, and the path is read from the URL. Nothing here infers a route
// from Vercel's own conventions. Keep the two in step — PREVIEW.md says so
// too, and `test_vercel_proxy.py` fails them if they drift.
//
// **And the destination must not match a source.** The API rewrite was
// `/api/:path*`, which in Vercel's matcher matches a bare `/api` as well —
// the `*` allows zero segments — and every destination here *is* `/api` with
// a query. So each forwarded request was rewritten a second time, the marker
// was rebuilt with an empty path, and the backend was asked for `/api`
// whatever had been requested: one generic 404 for `/api/health`,
// `/c/{id}` and `/sitemap.xml` alike, which reads as a backend fault and is
// a routing one. `:path+` requires at least one segment, so `/api` no longer
// matches and the loop cannot close. Measured against path-to-regexp 6, the
// version Vercel matches with: `*` matches `/api`, `+` does not.
//
// **Every capture in `vercel.json` is named `__path`, including this marker,
// and that is deliberate rather than untidy.** Vercel appends a source's
// captured groups to the destination's query, so with the captures named
// `:id`, `:slug` and `:path` the backend was asked for `/api/health` *with
// `?path=health` on it* — a query parameter nobody sent, forwarded to every
// route, visible in `x-weare-forwarded-path`. Deleting it by name is not
// enough on its own: `id` and `path` are perfectly ordinary query parameters
// a real caller might send, and dropping those would be a second bug. Sharing
// one name with the marker means one `delete` takes the marker and the leak
// together, and the only parameter it can swallow is one literally called
// `__path`, which was already true.
const PATH_PARAM = "__path";

// The path this function asked the backend for, echoed on every response.
//
// The header exists because this is the failure the whole arrangement is
// prone to and the only one it cannot report: a forwarder that reaches the
// right host and asks for the wrong path is answered by the real backend,
// with the real backend's own 404, and nothing anywhere says which path was
// asked for. Two deploys were spent guessing at that. It carries the path and
// never the hostname, which is the thing being kept out of the browser.
const PATH_HEADER = "x-weare-forwarded-path";

// Hop-by-hop headers belong to one connection and must not be forwarded.
// `host` above all: sending this origin's host to the backend is how a
// redirect or an absolute link comes back pointing at the wrong place.
const DROP_REQUEST = new Set([
    "host",
    "connection",
    "keep-alive",
    "transfer-encoding",
    "upgrade",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "content-length",
]);

const DROP_RESPONSE = new Set([
    "connection",
    "keep-alive",
    "transfer-encoding",
    "upgrade",
    "content-encoding",
    "content-length",
]);

export const config = {
    api: {
        // The body is forwarded as received. Parsing it would turn every
        // upload into a JSON error, and re-encoding a multipart form is how a
        // signature or a byte boundary stops matching.
        bodyParser: false,
    },
};

// The path the backend should be asked for, built from the request's own URL.
//
// Vercel merges the incoming query string with the destination's, so a request
// for `/api/campaigns?city=bengaluru` arrives here as
// `/api?__path=/api/campaigns&city=bengaluru`: the marker comes off and
// everything else is forwarded untouched.
//
// A request that arrives without the marker is one nothing rewrote, so its own
// URL is the path. That is also what makes a crafted `?__path=` harmless: the
// worst it can do is ask the backend for a path the sender could have asked
// for directly, and every one of them is behind the same guard it always was.
function targetPath(req) {
    const raw = req.url || "/";
    const cut = raw.indexOf("?");
    const params = new URLSearchParams(cut === -1 ? "" : raw.slice(cut + 1));

    // The marker arrives twice — the destination's own, which is the path, and
    // the capture Vercel appends, which is one segment of it — so which of the
    // two is read must not rest on which Vercel happened to write first. The
    // marker is always an absolute path and the capture never is, so that is
    // what picks it. Both are then deleted, the appended one being the leak
    // this is here to stop.
    //
    // Trimmed because a path with whitespace on either end is never a path
    // somebody meant, and this is how the last one arrived: the destination
    // said `:path+`, the `+` was substituted literally, and form decoding
    // turned it into a trailing space — `/api/health ` reaching the backend as
    // a route it has never had. The destination carries no modifier now; this
    // is the belt, and `x-weare-forwarded-path` is what made it visible.
    const marked = params.getAll(PATH_PARAM).map((v) => v.trim());
    let path = marked.find((v) => v.startsWith("/")) || marked[0] || "";
    params.delete(PATH_PARAM);
    if (!path) path = cut === -1 ? raw : raw.slice(0, cut);
    if (!path.startsWith("/")) path = `/${path}`;

    const rest = params.toString();
    return rest ? `${path}?${rest}` : path;
}

// Exported so `test_vercel_proxy.py` can drive them in node against the shapes
// that broke each version — a deep path, a path with a query string beside the
// marker, the appended capture, and an origin with `/api` on the end. A
// structural test cannot see any of them.
export { targetPath, backendOrigin };

async function readBody(req) {
    if (req.method === "GET" || req.method === "HEAD") return undefined;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (!chunks.length) return undefined;
    return Buffer.concat(chunks);
}

export default async function handler(req, res) {
    // Set before anything else, so a deployment with no BACKEND_ORIGIN still
    // reports the path — which is what makes a preview a usable place to check
    // the routing without the backend's address being set on it.
    const path = targetPath(req);
    res.setHeader(PATH_HEADER, path);

    if (!ORIGIN) {
        // Said plainly rather than as a 502, because the one way to reach this
        // is a deploy with the variable unset and the fix is a dashboard field.
        res.status(500).json({
            detail:
                "BACKEND_ORIGIN is not set on this deployment, so there is " +
                "nowhere to forward the request to.",
        });
        return;
    }

    const headers = {};
    for (const [key, value] of Object.entries(req.headers)) {
        if (DROP_REQUEST.has(key.toLowerCase())) continue;
        headers[key] = Array.isArray(value) ? value.join(", ") : value;
    }
    // The backend builds absolute links (share URLs, `og:image`) from the
    // request, and its CORS and cookie handling read the origin. Telling it
    // which site the browser is actually on is what keeps those right.
    const forwardedHost = req.headers["x-forwarded-host"] || req.headers.host;
    if (forwardedHost) {
        headers["x-forwarded-host"] = forwardedHost;
        headers["x-forwarded-proto"] = "https";
    }

    let upstream;
    try {
        upstream = await fetch(`${ORIGIN}${path}`, {
            method: req.method,
            headers,
            body: await readBody(req),
            redirect: "manual",
        });
    } catch (err) {
        res.status(502).json({
            detail: `The server could not be reached: ${err?.message || "unknown error"}`,
        });
        return;
    }

    // `Set-Cookie` is the whole point and is the one header that legitimately
    // repeats, so it is taken through `getSetCookie()` rather than through the
    // iteration below, which would join several cookies into one string and
    // set none of them.
    const cookies =
        typeof upstream.headers.getSetCookie === "function"
            ? upstream.headers.getSetCookie()
            : [];
    if (cookies.length) res.setHeader("set-cookie", cookies);

    upstream.headers.forEach((value, key) => {
        const name = key.toLowerCase();
        if (DROP_RESPONSE.has(name) || name === "set-cookie") return;
        res.setHeader(key, value);
    });

    res.status(upstream.status);
    const body = Buffer.from(await upstream.arrayBuffer());
    res.end(body);
}
