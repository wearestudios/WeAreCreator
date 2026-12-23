# Design and review tooling

Two tools were asked for. They do different jobs, so both are here, in two
different ways — one is committed, the other cannot sensibly be.

## Which one leads

Where they disagree about design, the order is:

1. **This repository's own `CLAUDE.md`.** Its design system is measured — real
   contrast ratios, real CLS numbers, real screenshots — against this product.
   A general database has not seen any of that.
2. **ui-ux-pro-max**, for deciding what to build.
3. **gstack's design pack**, for judging what was built.

A tool's recommendation is never a reason to break a rule in `CLAUDE.md`. If one
looks wrong, say so and ask, rather than following the tool.

## ui-ux-pro-max — committed

`.claude/skills/ui-ux-pro-max/`. See `VENDORED.md` in that directory for the
version, what was checked before committing it, and how to upgrade it.

It activates on its own description, so no setup is needed: a session working on
UI picks it up from a fresh clone.

## gstack — not committed, installed per session

https://github.com/garrytan/gstack (MIT, Garry Tan). Code review, QA and a design
review pack — `/design-review`, `/design-taste`, `/design-consultation`,
`/review`, `/qa`, `/ship`.

It is **deliberately not in this repository**, for three reasons worth stating
rather than discovering later:

- It is about 126MB and is a toolchain rather than a dataset.
- It needs Bun (1.4.2 or newer) at runtime, which a fresh environment may not have.
- Its `setup` writes hooks into `~/.claude/settings.json` — outside the repository
  — and it has an update channel and a `/gstack-upgrade` command, so a committed
  copy would go stale against a tool that expects to update itself.

Two things to know before running it:

- **It has telemetry.** `bin/gstack-telemetry-log` appends events to a local JSONL
  file and spawns a background sync; `setup` fires an onboarding event unless
  telemetry is turned off. It redacts absolute paths and URLs. Turn it off if you
  would rather it sent nothing.
- **Its hooks are optional and are off in the command below.** `setup` otherwise
  installs a guard on Bash commands, a Stop hook and plan-tuning hooks.

To install it for a session:

```sh
git clone --depth 1 https://github.com/garrytan/gstack ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --yes --pack core,design \
  --no-destructive-guard --no-timeline-stop-hook --no-plan-tune-hooks
```

Its browser-driven skills (`/qa`, `/design-review`, `/browse`) need a Chromium it
bootstraps itself; where that fails they are unavailable and the rest still works.
