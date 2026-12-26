/** @type {import('tailwindcss').Config} */
module.exports = {
    content: ["./src/**/*.{js,jsx,ts,tsx}", "./public/index.html"],
    theme: {
        extend: {
            fontFamily: {
                // The stacks live in index.css as tokens, beside the
                // metric-matched fallback faces they name.
                serif: ["var(--font-serif)"],
                sans: ["var(--font-sans)"],
            },
            letterSpacing: {
                tightest: "-0.03em",
                eyebrow: "var(--tracking-eyebrow)",
            },
            // The low-density scale. Every value is a custom property in
            // index.css, so the compact density redefines `body` and `meta`
            // on its wrapper and these classes follow without a second
            // component. h1 and h2 clamp; nothing here is an arbitrary size.
            //
            //   text-eyebrow  11px, uppercase, 0.18em — pair with `uppercase
            //                 tracking-eyebrow text-muted-foreground`
            //   text-meta     14px (13 compact)
            //   text-body     16px (14 compact) — also the document base
            //   text-body-lg  17px
            //   text-h3/h2/h1 headings, 600, at 24 / 24→30 / 32→46px
            //
            // `max-w-measure` caps a paragraph at ~64ch.
            maxWidth: {
                measure: "var(--measure)",
            },
            spacing: {
                "card-sm": "var(--space-card-sm)",
                card: "var(--space-card)",
                "card-lg": "var(--space-card-lg)",
                inner: "var(--space-inner)",
                section: "var(--space-section)",
                row: "var(--space-row-y)",
            },
            fontSize: {
                eyebrow: ["var(--text-eyebrow)", { lineHeight: "1.4" }],
                // The app's label (12.5px, 600, sentence case) — the
                // eyebrow's replacement inside `[data-surface="app"]`.
                label: ["var(--text-label)", { lineHeight: "1.4", fontWeight: "600" }],
                meta: ["var(--text-meta)", { lineHeight: "1.45" }],
                body: ["var(--text-body)", { lineHeight: "1.55" }],
                "body-lg": ["var(--text-body-lg)", { lineHeight: "1.55" }],
                h3: ["var(--text-h3)", { lineHeight: "1.2", letterSpacing: "-0.01em", fontWeight: "600" }],
                h2: ["var(--text-h2)", { lineHeight: "1.12", letterSpacing: "-0.015em", fontWeight: "600" }],
                h1: ["var(--text-h1)", { lineHeight: "1.05", letterSpacing: "-0.025em", fontWeight: "600" }],
            },
            // The radius scale: chip 6 · sm 8 · md 10 · control 10 · lg 12 ·
            // xl 14. Read from index.css. There is no pill: a button and a
            // chip are rectangles with a small corner, and `rounded-full` is
            // for a face, a dot and a progress bar. `rounded` (4px) stays
            // Tailwind's, for a 16px checkbox.
            borderRadius: {
                sm: "var(--radius-sm)",
                md: "var(--radius-md)",
                lg: "var(--radius-lg)",
                xl: "var(--radius-xl)",
                control: "var(--radius-control)",
                chip: "var(--radius-chip)",
            },
            boxShadow: {
                // The hairline round a resting card. Everything that casts a
                // real shadow is floating.
                card: "var(--shadow-card)",
            },
            // **`text-primary` is a word, so it takes the ink.** `--primary`
            // is a fill: in the app it is the logo red, which fails AA as
            // text. Where the two tokens are equal (the light and navy public
            // sets) this changes nothing.
            textColor: {
                primary: {
                    DEFAULT: "hsl(var(--primary-ink) / <alpha-value>)",
                    foreground: "hsl(var(--primary-foreground))",
                    ink: "hsl(var(--primary-ink) / <alpha-value>)",
                    hover: "hsl(var(--primary-hover) / <alpha-value>)",
                },
            },
            colors: {
                "chart-quiet": "hsl(var(--chart-quiet))",
                background: "hsl(var(--background))",
                foreground: "hsl(var(--foreground))",
                heading: "hsl(var(--heading))",
                wash: "hsl(var(--wash))",
                divider: "hsl(var(--divider))",
                faint: "hsl(var(--faint-foreground))",
                card: {
                    DEFAULT: "hsl(var(--card))",
                    foreground: "hsl(var(--card-foreground))",
                    // `hover:bg-card-elevated` is how a card lifts here.
                    elevated: "hsl(var(--card-elevated))",
                },
                popover: {
                    DEFAULT: "hsl(var(--popover))",
                    foreground: "hsl(var(--popover-foreground))",
                },
                primary: {
                    DEFAULT: "hsl(var(--primary))",
                    foreground: "hsl(var(--primary-foreground))",
                    // The accent doing its other job — text or an icon on a
                    // surface rather than a button fill. Identical to
                    // DEFAULT on dark; darker on light, because #F05D14 on
                    // an off-white page is 3.0:1 and fails AA as body text
                    // while the same orange as a fill is fine.
                    ink: "hsl(var(--primary-ink) / <alpha-value>)",
                    hover: "hsl(var(--primary-hover) / <alpha-value>)",
                },
                secondary: {
                    DEFAULT: "hsl(var(--secondary))",
                    foreground: "hsl(var(--secondary-foreground))",
                },
                muted: {
                    DEFAULT: "hsl(var(--muted))",
                    foreground: "hsl(var(--muted-foreground))",
                },
                // **The red, with two jobs and two tokens.** `accent` fills —
                // a bar, a dot, a badge ground, a border — at 3.76:1 on white,
                // which is AA for large text and UI boundaries and a failure
                // for copy. `accent-ink` (#C41E27, 5.90:1) is the only red a
                // word below 24px may wear. The shadcn primitives used
                // `accent` for a neutral hover highlight; they read `muted`
                // now, or every menu item would light up red.
                accent: {
                    DEFAULT: "hsl(var(--accent) / <alpha-value>)",
                    foreground: "hsl(var(--accent-foreground))",
                    ink: "hsl(var(--accent-ink) / <alpha-value>)",
                    // Translucent by design: the alpha is in the token.
                    wash: "hsl(var(--accent-wash))",
                    border: "hsl(var(--accent-border))",
                },
                // Navy chrome inside the light app. The same under every
                // theme — it is the inverse of the page, not of the theme.
                inverse: {
                    DEFAULT: "hsl(var(--inverse) / <alpha-value>)",
                    alt: "hsl(var(--inverse-alt) / <alpha-value>)",
                    foreground: "hsl(var(--inverse-foreground) / <alpha-value>)",
                    muted: "hsl(var(--inverse-muted) / <alpha-value>)",
                },
                // For a surface that must stay one colour whichever theme is
                // mounted: the mark, and the studio's closing band. Constants.
                brand: {
                    navy: "hsl(var(--brand-navy) / <alpha-value>)",
                    red: "hsl(var(--brand-red) / <alpha-value>)",
                    white: "hsl(var(--brand-white) / <alpha-value>)",
                },
                destructive: {
                    DEFAULT: "hsl(var(--destructive))",
                    foreground: "hsl(var(--destructive-foreground))",
                },
                border: "hsl(var(--border))",
                input: "hsl(var(--input))",
                line: "hsl(var(--line))",
                ring: "hsl(var(--ring))",
                // **The base the console's alpha hairlines are applied to.**
                // `border-tint/10` is what `border-white/10` used to be, and
                // reads identically in dark — `--tint` is white there. The
                // `<alpha-value>` form is the whole point: the alpha stays at
                // the call site, so a 10% hairline and a 15% one remain two
                // different decisions rather than collapsing into one token.
                tint: "hsl(var(--tint) / <alpha-value>)",
                scrim: "hsl(var(--scrim) / <alpha-value>)",
                // The four states the console shows, named for meaning. The
                // chip fill is the same hue at low alpha, so these carry
                // `<alpha-value>` too and `bg-state-pending/10` works.
                // Each state has an ink and a wash; a chip is the ink on the
                // wash. The light washes are the brief's solid values, the
                // dark ones carry their alpha in the token.
                state: {
                    pending: "hsl(var(--state-pending) / <alpha-value>)",
                    "pending-wash": "hsl(var(--state-pending-wash))",
                    approved: "hsl(var(--state-approved) / <alpha-value>)",
                    "approved-wash": "hsl(var(--state-approved-wash))",
                    rejected: "hsl(var(--state-rejected) / <alpha-value>)",
                    "rejected-wash": "hsl(var(--state-rejected-wash))",
                    progress: "hsl(var(--state-progress) / <alpha-value>)",
                    "progress-wash": "hsl(var(--state-progress-wash))",
                    done: "hsl(var(--state-done) / <alpha-value>)",
                    "done-wash": "hsl(var(--state-done-wash))",
                },
                // The literal `navy` and `red` scales are gone: every use is
                // a semantic token or one of the `brand` constants above, and
                // a scale nobody may use is a scale somebody eventually does.
                // Standout data, and the logo. Red on both surfaces — the one
                // value that does not flip. See the note in `index.css`:
                // AA-large only on the light surface, which is what it is for.
                data: "hsl(var(--data) / <alpha-value>)",
            },
            keyframes: {
                "accordion-down": {
                    from: { height: "0" },
                    to: { height: "var(--radix-accordion-content-height)" },
                },
                "accordion-up": {
                    from: { height: "var(--radix-accordion-content-height)" },
                    to: { height: "0" },
                },
                "fade-up": {
                    "0%": { opacity: "0", transform: "translateY(12px)" },
                    "100%": { opacity: "1", transform: "translateY(0)" },
                },
            },
            animation: {
                "accordion-down": "accordion-down 0.2s ease-out",
                "accordion-up": "accordion-up 0.2s ease-out",
                "fade-up": "fade-up 0.7s cubic-bezier(0.22, 1, 0.36, 1) both",
            },
        },
    },
    plugins: [require("tailwindcss-animate")],
};
