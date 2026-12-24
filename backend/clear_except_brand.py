#!/usr/bin/env python3
"""Clear the marketplace, keeping named brands and their campaigns.

    python clear_except_brand.py --keep "Anand Sweets"               # lists, deletes nothing
    python clear_except_brand.py --keep "Anand Sweets" --apply CODE  # deletes for good

There is no undo, so the order is fixed: the first run prints what would go, by
name, and a code. Only that code makes the second run delete.

- **The code is a fingerprint of the exact rows.** Somebody signing up between
  the two runs changes it, and the second run then refuses and prints the new
  list. It cannot delete anything nobody has seen listed.
- **What stays**: every staff account, the named brands, their campaigns and
  everything hanging off those, and the settings. The audit log, contact
  enquiries and survey answers are counted and left alone.
- **Every creator goes** except those named with `--keep-creator`. One who has
  applied to a kept campaign stops the run until `--with-applicants` says that
  is meant.
- **`--keep` is an exact name and must match one real brand.** A misspelling
  would otherwise clear the one thing it was meant to protect.
- Files go with their rows, after the rows: a leftover file is a smaller
  problem than a row pointing at nothing.

Output carries names and never an email, a phone number or an address, because
it is read out of a deploy log.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import sys
from pathlib import Path

from bson import ObjectId
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

import server  # noqa: E402  (env has to load first)

STAFF_ROLES = ("admin", "weare_team", "campaign_manager")

# Rows that belong to a person, a brand, a campaign or a collaboration, and go
# when any one of those does. A collection in none of these three tuples stops
# the run: it is one nobody has decided about.
OWNED = (
    "brand_documents", "brand_profiles", "brief_writer_uses",
    "campaign_invitations", "campaign_questions", "campaign_slots",
    "campaign_summaries", "campaign_templates", "case_studies",
    "circumvention_reports", "collaboration_notes", "collaboration_ratings",
    "content_performance", "creator_lists", "creator_profiles", "creator_tags",
    "deletion_requests", "email_token_sends", "email_tokens",
    "held_applications", "instagram_connections", "instagram_oauth_states",
    "instagram_stats_cache", "notifications", "payments",
    "performance_snapshots", "post_performance",
)
# Computed from the rows above and rebuilt on a schedule.
CACHES = ("analytics_cache", "brand_wall_cache", "leaderboard_cache")
LEFT_ALONE = (
    "ai_calls", "audit_log", "contact_enquiries", "creator_survey_responses",
    "otp_codes", "platform_settings", "reference_counters",
)
CORE = ("users", "campaigns", "collaborations")


class Refused(Exception):
    """Something needs a person to look before anything is deleted."""


def _oid(value):
    if isinstance(value, str) and ObjectId.is_valid(value):
        return ObjectId(value)
    return value


def _goes(row: dict, kept: dict) -> bool:
    """Whether any owner this row names is not being kept."""
    for field, kind in (
        ("campaign_id", "campaigns"), ("collaboration_id", "collaborations"),
        ("creator_id", "people"), ("brand_id", "people"),
        ("user_id", "people"),
    ):
        value = _oid(row.get(field))
        if isinstance(value, ObjectId) and value not in kept[kind]:
            return True
    # A summary names the creators it is about, in prose nobody can edit.
    if row.get("campaign_id") and any(
        c not in kept["people"] for c in row.get("creator_ids") or []
    ):
        return True
    # A list belongs to a brand or to WeAre, whose owner is a word not an id.
    owner = _oid(row.get("owner_id"))
    return isinstance(owner, ObjectId) and owner not in kept["people"]


def _files(value) -> tuple:
    """(private names, public addresses) held anywhere in a row.

    Found by shape rather than by a list of fields, so a new kind of upload is
    not left behind because nobody added it here.
    """
    private, public = [], []
    if isinstance(value, dict):
        for key, inner in value.items():
            if key == "stored_name" and isinstance(inner, str):
                private.append(inner)
            else:
                found = _files(inner)
                private += found[0]
                public += found[1]
    elif isinstance(value, list):
        for inner in value:
            found = _files(inner)
            private += found[0]
            public += found[1]
    elif isinstance(value, str) and value.startswith(f"{server.UPLOAD_URL_PREFIX}/"):
        public.append(value)
    return private, public


async def build_plan(db, keep: list, keep_creators: list = ()) -> dict:
    present = set(await db.list_collection_names())
    unknown = {
        n for n in present - set(OWNED) - set(CACHES) - set(LEFT_ALONE) - set(CORE)
        if not n.startswith("system.")
    }
    if unknown:
        raise Refused(f"Nobody has decided about: {', '.join(sorted(unknown))}")

    profiles = await db.brand_profiles.find({}).to_list(length=None)
    kept_brands = set()
    for name in keep:
        wanted = name.strip().casefold()
        found = [p for p in profiles
                 if (p.get("business_name") or "").strip().casefold() == wanted]
        if len(found) != 1:
            raise Refused(f"{len(found)} brands are called {name!r}; expected exactly one.")
        kept_brands.add(found[0]["user_id"])

    users = await db.users.find({}).to_list(length=None)
    campaigns = await db.campaigns.find({}).to_list(length=None)
    collabs = await db.collaborations.find({}).to_list(length=None)
    held = await db.held_applications.find({}).to_list(length=None)

    kept_creators = set()
    for name in keep_creators:
        wanted = name.strip().casefold()
        found = [u for u in users if u.get("role") == "creator"
                 and (u.get("name") or "").strip().casefold() == wanted]
        if len(found) != 1:
            raise Refused(f"{len(found)} creators are called {name!r}; expected exactly one.")
        kept_creators.add(found[0]["_id"])

    kept = {
        "people": {
            u["_id"] for u in users
            if u.get("role") in STAFF_ROLES
            or u["_id"] in kept_brands
            or u["_id"] in kept_creators
            or (server.is_brand_side(u) and u.get("brand_id") in kept_brands)
        },
        "campaigns": {c["_id"] for c in campaigns if c.get("brand_id") in kept_brands},
    }
    # Kept brands' profiles hang off the brand id, which is not always a login.
    kept["people"] |= kept_brands
    kept["collaborations"] = {
        c["_id"] for c in collabs
        if c["campaign_id"] in kept["campaigns"] and c["creator_id"] in kept["people"]
    }

    rows = {
        "users": [u for u in users if u["_id"] not in kept["people"]],
        "campaigns": [c for c in campaigns if c["_id"] not in kept["campaigns"]],
        "collaborations": [c for c in collabs if c["_id"] not in kept["collaborations"]],
    }
    for name in OWNED:
        if name in present:
            found = await db[name].find({}).to_list(length=None)
            rows[name] = [r for r in found if _goes(r, kept)]

    names = {u["_id"]: u.get("name") or "No name" for u in users}
    brand_names = {p["user_id"]: p.get("business_name") or "No name" for p in profiles}
    titles = {c["_id"]: c.get("title") or "Untitled" for c in campaigns}
    return {
        "rows": rows,
        "kept": kept,
        "kept_brands": [brand_names[b] for b in sorted(kept_brands)],
        "kept_campaigns": [
            f"{c.get('title')} ({c.get('status')})" for c in campaigns
            if c["_id"] in kept["campaigns"]
        ],
        "kept_creators": sorted(
            u.get("name") or "No name" for u in users if u["_id"] in kept_creators
        ),
        "kept_staff": [
            f"{u.get('name') or 'No name'} ({u['role']})" for u in users
            if u.get("role") in STAFF_ROLES
        ],
        "brands": sorted(
            brand_names[p["user_id"]] for p in profiles if p["user_id"] not in kept_brands
        ),
        "creators": sorted(
            f"{names[u['_id']]}, joined {str(u.get('created_at') or 'unknown')[:10]}"
            for u in rows["users"] if u.get("role") == "creator"
        ),
        "campaigns": sorted(f"{c.get('title')} ({c.get('status')})" for c in rows["campaigns"]),
        "applicants": sorted(
            f"{names.get(c['creator_id'], 'No name')} on {titles[c['campaign_id']]} ({c.get('state')})"
            for c in [*rows["collaborations"], *held]
            if c["campaign_id"] in kept["campaigns"] and c["creator_id"] not in kept["people"]
        ),
        "caches": [n for n in CACHES if n in present],
        "left": {
            n: await db[n].count_documents({}) for n in LEFT_ALONE if n in present
        },
        "code": hashlib.sha256(
            "\n".join(sorted(f"{n}:{r['_id']}" for n, rs in rows.items() for r in rs)).encode()
        ).hexdigest()[:12],
    }


def describe(plan: dict) -> str:
    out = []

    def block(title, lines):
        out.append(f"{title} ({len(lines)})")
        out.extend(f"    {line}" for line in lines)

    block("STAYS, brands", plan["kept_brands"])
    block("STAYS, their campaigns", plan["kept_campaigns"])
    block("STAYS, creators", plan["kept_creators"])
    block("STAYS, staff", plan["kept_staff"])
    block("GOES, brands", plan["brands"])
    block("GOES, creators", plan["creators"])
    block("GOES, campaigns", plan["campaigns"])
    block("CREATORS WHO APPLIED TO A CAMPAIGN THAT STAYS", plan["applicants"])
    block("GOES, rows", [f"{len(r)} {n}" for n, r in sorted(plan["rows"].items()) if r])
    block("LEFT ALONE, rows", [f"{n} {name}" for name, n in plan["left"].items() if n])
    return "\n".join(out)


async def clear(db, plan: dict) -> int:
    """Delete exactly the rows in the plan, then their files."""
    removed = 0
    files = [_files(r) for rs in plan["rows"].values() for r in rs]
    # Leaves first and accounts last, so a run that dies half way leaves the
    # accounts it still has to clear, and running it again finishes the job.
    order = [n for n in plan["rows"] if n not in CORE] + ["collaborations", "campaigns", "users"]
    for name in order:
        ids = [r["_id"] for r in plan["rows"][name]]
        if ids:
            removed += (await db[name].delete_many({"_id": {"$in": ids}})).deleted_count
    for name in plan["caches"]:
        await db[name].delete_many({})

    gone = [u["_id"] for u in plan["rows"]["users"]]
    gone += [p["user_id"] for p in plan["rows"].get("brand_profiles", [])]
    if gone:
        await db.users.update_many(
            {"assigned_brand_ids": {"$in": gone}}, {"$pull": {"assigned_brand_ids": {"$in": gone}}}
        )
        await db.creator_lists.update_many(
            {"creator_ids": {"$in": gone}}, {"$pull": {"creator_ids": {"$in": gone}}}
        )

        # A seat held by somebody who has gone is a seat on sale again.
        for slot in await db.campaign_slots.find({}).to_list(length=None):
            held = await db.collaborations.count_documents({
                "slot_id": slot["_id"], "state": {"$nin": list(server.TERMINAL_COLLAB_STATES)},
            })
            if held < int(slot.get("booked_count") or 0):
                await db.campaign_slots.update_one(
                    {"_id": slot["_id"]}, {"$set": {"booked_count": held}}
                )

    for private, public in files:
        for name in private:
            try:
                server._delete_private_upload(name)
            except Exception as exc:  # the row is gone; say so and carry on
                print(f"  A private file could not be removed: {type(exc).__name__}")
        for url in public:
            try:
                server._delete_upload(url)
            except Exception as exc:
                print(f"  A picture could not be removed: {type(exc).__name__}")
    await server.audit(
        server._SYSTEM_ACTOR, "platform.cleared", "platform", None,
        after={n: len(r) for n, r in plan["rows"].items() if r},
        note=f"Kept {', '.join(plan['kept_brands'])}.",
    )
    return removed


async def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--keep", action="append", required=True, help="a brand name, exactly")
    parser.add_argument("--keep-creator", action="append", default=[],
                        help="a creator's name, exactly")
    parser.add_argument("--apply", metavar="CODE", help="the code the listing printed")
    parser.add_argument("--with-applicants", action="store_true",
                        help="also remove creators who applied to a kept campaign")
    args = parser.parse_args(argv)
    try:
        plan = await build_plan(server.db, args.keep, args.keep_creator)
        print(describe(plan))
        if not args.apply:
            print(f"\nNothing was deleted. Code for this exact list: {plan['code']}")
            return 0
        if args.apply != plan["code"]:
            raise Refused("The data is not what that code was given for. Read the list above again.")
        if plan["applicants"] and not args.with_applicants:
            raise Refused("Creators have applied to a campaign that stays. See the list above.")
    except Refused as refusal:
        print(f"\nREFUSED, nothing was deleted: {refusal}")
        return 1
    print(f"\nDeleted {await clear(server.db, plan)} rows. This cannot be undone.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
