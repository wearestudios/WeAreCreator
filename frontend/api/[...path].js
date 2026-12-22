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

const ORIGIN = (process.env.BACKEND_ORIGIN || "").trim().replace(/\/$/, "");

// Paths that reach the backend but do not live under `/api`: the
// server-rendered public pages. `vercel.json` rewrites each into this function
// under the prefix below, and the prefix comes back off here, so the backend
// sees the path it actually serves. Keep the two lists in step — PREVIEW.md
// says so too, and `test_vercel_proxy.py` fails them if they drift.
const PUBLIC_PREFIX = "__public";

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

function targetPath(req) {
    const url = req.url || "/";
    const query = url.includes("?") ? url.slice(url.indexOf("?")) : "";
    const segments = [].concat(req.query?.path || []);
    const joined = segments.join("/");

    if (segments[0] === PUBLIC_PREFIX) {
        return `/${segments.slice(1).join("/")}${query}`;
    }
    return `/api/${joined}${query}`;
}

async function readBody(req) {
    if (req.method === "GET" || req.method === "HEAD") return undefined;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (!chunks.length) return undefined;
    return Buffer.concat(chunks);
}

export default async function handler(req, res) {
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
        upstream = await fetch(`${ORIGIN}${targetPath(req)}`, {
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
