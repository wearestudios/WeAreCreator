# Vendored, not a dependency

This directory is a copy of the `ui-ux-pro-max` skill from
https://github.com/nextlevelbuilder/ui-ux-pro-max-skill (MIT, Next Level Builder).

- Upstream version: 2.15.0
- Upstream commit: 8b5fb8cac306bca82d2842e99231f3ff561955ef
- Copied: 23 December 2026
- Copied from: `.claude/skills/ui-ux-pro-max/` in that repository, unchanged except
  that `scripts/tests/` was left out — those test the skill's own search ranking,
  not anything in this product, and this repository's CI does not run them.

It is committed rather than installed so that a fresh clone has it with no setup
step, no `npx`, and no network access at the moment somebody needs it.

## What it is

A searchable local dataset: 80 UI styles, 194 palettes, 74 font pairings, 141 UX
guidelines, 105 icons, 25 chart types and 23 stack guides, with a BM25 search over
CSV files. `python3 scripts/search.py "<query>" --domain style` from this directory.

## What it does not do

Checked before committing, and worth re-checking on any upgrade:

- **No network.** Every import across the five scripts is Python standard library
  (`csv`, `json`, `re`, `hashlib`, `argparse`, `pathlib`, `urllib.parse` for
  parsing only). There is no HTTP client, no socket and no `subprocess`. The
  `https://fonts.googleapis.com` strings in `preview.py` are written *into*
  generated preview HTML; the script does not fetch them.
- **No telemetry.** Nothing is logged, counted or sent anywhere.
- **No install step and no writes outside a path you pass it.**

## Upgrading

Replace the directory from upstream, delete `scripts/tests/`, update the version
and commit above, and re-run the two checks: that every import is standard
library, and that nothing in `scripts/` opens a connection.
