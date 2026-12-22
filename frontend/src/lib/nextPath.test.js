// The open-redirect half is the reason this file exists.
//
// `next` is read off the address bar and handed to `navigate()`, and the one
// place a creator has been told to expect a link from us is exactly where a
// crafted one would be clicked. So every refusal below is tested by name
// rather than trusting one `startsWith("/")`.
import { NEXT_PARAM, hereAsNext, readNext, safeNext, withNext } from "./nextPath";

describe("safeNext", () => {
    it("takes a root-relative path", () => {
        expect(safeNext("/campaigns/abc123")).toBe("/campaigns/abc123");
        expect(safeNext("/campaigns/abc123?from=share")).toBe(
            "/campaigns/abc123?from=share",
        );
    });

    it("trims, because a copied link brings whitespace", () => {
        expect(safeNext("  /campaigns/abc  ")).toBe("/campaigns/abc");
    });

    it.each([
        ["an absolute URL", "https://evil.example/login"],
        ["a javascript: URL", "javascript:alert(1)"],
        ["a data: URL", "data:text/html,<script>alert(1)</script>"],
        // Reads as protocol-relative and so as another origin, while looking
        // like an ordinary path — the one that gets past a naive check.
        ["a protocol-relative URL", "//evil.example/login"],
        // Some browsers normalise the backslash to a slash, so this *is* the
        // one above by the time it is followed.
        ["a backslash", "/\\evil.example"],
        ["a bare word", "campaigns/abc"],
        ["an empty string", ""],
        ["a newline", "/campaigns\nSet-Cookie: x=1"],
    ])("refuses %s", (_label, value) => {
        expect(safeNext(value)).toBeNull();
    });

    it("refuses anything that is not a string", () => {
        expect(safeNext(null)).toBeNull();
        expect(safeNext(undefined)).toBeNull();
        expect(safeNext(42)).toBeNull();
        expect(safeNext(["/campaigns/abc"])).toBeNull();
    });
});

describe("readNext", () => {
    it("reads the parameter and validates it", () => {
        expect(readNext("?next=%2Fcampaigns%2Fabc")).toBe("/campaigns/abc");
        expect(readNext("?role=creator&next=%2Fcampaigns%2Fabc")).toBe(
            "/campaigns/abc",
        );
    });

    it("is null when there is nothing to read, or nothing safe", () => {
        expect(readNext("")).toBeNull();
        expect(readNext("?role=creator")).toBeNull();
        expect(readNext("?next=https%3A%2F%2Fevil.example")).toBeNull();
    });
});

describe("withNext", () => {
    it("adds the parameter, keeping a query the path already has", () => {
        expect(withNext("/login", "/campaigns/abc")).toBe(
            "/login?next=%2Fcampaigns%2Fabc",
        );
        expect(withNext("/signup?role=creator", "/campaigns/abc")).toBe(
            "/signup?role=creator&next=%2Fcampaigns%2Fabc",
        );
    });

    it("returns the path untouched when there is nothing worth carrying", () => {
        expect(withNext("/login", null)).toBe("/login");
        expect(withNext("/login", "https://evil.example")).toBe("/login");
    });

    it("round-trips through readNext", () => {
        const url = withNext("/signup?role=creator", "/campaigns/abc?x=1");
        expect(readNext(url.slice(url.indexOf("?")))).toBe("/campaigns/abc?x=1");
    });
});

describe("hereAsNext", () => {
    it("is the path and its query", () => {
        expect(hereAsNext({ pathname: "/campaigns/abc", search: "?x=1" })).toBe(
            "/campaigns/abc?x=1",
        );
        expect(hereAsNext({ pathname: "/campaigns/abc", search: "" })).toBe(
            "/campaigns/abc",
        );
    });

    it("is null for a location that is not one", () => {
        expect(hereAsNext(null)).toBeNull();
        expect(hereAsNext({})).toBeNull();
    });
});

it("spells the key once", () => {
    expect(NEXT_PARAM).toBe("next");
});
