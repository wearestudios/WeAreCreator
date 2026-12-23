/**
 * `cn` is every component's className merge, and an unconfigured
 * `tailwind-merge` was wrong about every scale this codebase invented. Two
 * halves are pinned here:
 *
 *   - the behaviour, by merging real class pairs from the product; and
 *   - the drift, by reading `tailwind.config.js` and failing when a custom
 *     scale is added there and not registered in `utils.js`.
 *
 * The second is what keeps the first true next month. A size that is not
 * registered does not throw — it quietly rejoins the colour group and starts
 * deleting the colour beside it again, which is exactly how this shipped.
 */
import { cn } from "./utils";

// eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
const tailwindConfig = require("../../tailwind.config.js");

const extend = tailwindConfig.theme.extend;

describe("cn keeps a size and a colour apart", () => {
  // The left half is what a component writes; the right half is what a call
  // site or a `size` variant adds. Before the fix the right half won outright
  // and the colour was gone.
  const pairs = [
    ["bg-primary text-primary-foreground", "text-meta"],
    ["bg-destructive text-destructive-foreground", "text-meta"],
    ["text-foreground", "text-body"],
    ["text-muted-foreground", "text-label"],
    ["text-destructive", "text-h3"],
    ["text-accent-ink", "text-eyebrow"],
    // Spelled with the token rather than `text-white`: the colour sweep in
    // test_brand.py refuses a literal `*-white` anywhere under `src/`, and a
    // test file is not an exemption worth carving.
    ["text-background", "text-fluid-hero"],
  ];

  test.each(pairs)("%s + %s keeps both", (base, added) => {
    const out = cn(base, added).split(" ");
    for (const token of `${base} ${added}`.split(" ")) {
      expect(out).toContain(token);
    }
  });
});

describe("cn still overrides within one group", () => {
  // The registration must not be so broad that nothing collides any more —
  // a merge that keeps everything is as wrong as one that keeps nothing.
  const cases = [
    ["text-body text-meta", "text-meta"],
    ["text-foreground text-muted-foreground", "text-muted-foreground"],
    ["text-sm text-lg", "text-lg"],
    ["p-4 p-card", "p-card"],
    ["p-card p-inner", "p-inner"],
    ["gap-2 gap-section", "gap-section"],
    ["py-2 py-row", "py-row"],
    ["rounded-md rounded-pill", "rounded-pill"],
    ["max-w-md max-w-measure", "max-w-measure"],
    ["tracking-tight tracking-eyebrow", "tracking-eyebrow"],
    ["h-10 h-list-row", "h-list-row"],
  ];

  test.each(cases)("%s resolves to %s", (input, expected) => {
    expect(cn(input)).toBe(expected);
  });
});

describe("every custom scale in tailwind.config.js is registered", () => {
  // Reading the config rather than re-listing it: the failure this catches is
  // a scale added to Tailwind and not to `cn`, which is silent at runtime.
  test("font sizes", () => {
    for (const name of Object.keys(extend.fontSize)) {
      // An unregistered size rejoins the colour group, so it stops colliding
      // with another size and both survive. A registered one wins outright.
      expect(cn(`text-base text-${name}`)).toBe(`text-${name}`);
    }
  });

  test("spacing", () => {
    for (const name of Object.keys(extend.spacing)) {
      expect(cn(`p-4 p-${name}`)).toBe(`p-${name}`);
    }
  });

  test("letter spacing", () => {
    for (const name of Object.keys(extend.letterSpacing)) {
      expect(cn(`tracking-tight tracking-${name}`)).toBe(`tracking-${name}`);
    }
  });

  test("border radius", () => {
    for (const name of Object.keys(extend.borderRadius)) {
      expect(cn(`rounded-none rounded-${name}`)).toBe(`rounded-${name}`);
    }
  });

  test("max width", () => {
    for (const name of Object.keys(extend.maxWidth)) {
      expect(cn(`max-w-md max-w-${name}`)).toBe(`max-w-${name}`);
    }
  });

  test("height", () => {
    for (const name of Object.keys(extend.height)) {
      expect(cn(`h-10 h-${name}`)).toBe(`h-${name}`);
    }
  });
});
