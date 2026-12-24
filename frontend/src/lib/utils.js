import { clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge ships knowing Tailwind's own scales and nothing else. This
// codebase invented several of its own — a font-size scale (`text-body`,
// `text-meta`, `text-h2`, every `text-fluid-*`), a spacing scale (`p-card`,
// `gap-section`, `py-row`) and a few one-offs — and an unconfigured
// `twMerge` is wrong about every one of them, in two different ways:
//
//   - **A size silently deleted the colour beside it.** `text-meta` is not a
//     t-shirt size, so it fell through the font-size group into the *colour*
//     group, where `text-primary-foreground` already was. Last one wins, so
//     `cn("bg-primary text-primary-foreground", "text-meta")` resolved to
//     `bg-primary text-meta` — a navy button with no label colour, which on
//     the light surface is navy ink on navy. The visible instance was "New
//     creator" on `/admin/creators` at 1.07:1, and 61 `size="sm"` buttons
//     were in the same shape.
//   - **Two paddings both survived**, so `cn("p-4", className)` with
//     `p-card` in `className` did not override anything: both emit
//     `padding`, and which one wins is then stylesheet order rather than the
//     order they were written in. Quieter than the first, and the same bug.
//
// Registering the scales is the whole fix — `extend` appends, so Tailwind's
// own values keep working. **These lists mirror `tailwind.config.js`**, the
// arrangement `lib/followerTiers.js` already uses, because importing the
// config here would pull it into the bundle; `utils.test.js` fails if the
// two drift.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      // theme.extend.fontSize
      text: [
        "eyebrow",
        "label",
        "meta",
        "body",
        "body-lg",
        "h3",
        "h2",
        "h1",
        "fluid-2xl",
        "fluid-3xl",
        "fluid-4xl",
        "fluid-5xl",
        "fluid-5xl-wide",
        "fluid-6xl",
        "fluid-6xl-wide",
        "fluid-hero",
      ],
      // theme.extend.spacing — reaches p-*, m-*, gap-*, w-*, h-* and the rest.
      spacing: ["card-sm", "card", "card-lg", "inner", "section", "row"],
      // theme.extend.borderRadius; sm/md/lg/xl are Tailwind's own names and
      // merge already.
      radius: ["pill", "control"],
      // theme.extend.letterSpacing
      tracking: ["tightest", "eyebrow"],
    },
    classGroups: {
      // theme.extend.height. There is no `height` theme key in
      // tailwind-merge, so the name goes on the group.
      h: [{ h: ["list-row"] }],
      // theme.extend.maxWidth
      "max-w": [{ "max-w": ["measure"] }],
    },
  },
});

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
