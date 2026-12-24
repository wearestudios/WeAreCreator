"""Letting one of our own staff in, and shutting the door behind them.

Driven over HTTP and read back off the database, the way `test_email_auth.py`
is: what matters is whether a person can still reach the roster, which no
single function answers.
"""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

import emailer
import server

ADMIN = {"email": "admin@example.com", "password": "harbour-lantern"}
EMAIL = "ravi@example.com"
GOOD = "monsoon-kettle"
WHY = {"reason": "Left the company"}
ROLES = [("managers", "campaign_manager"), ("team", "weare_team")]
HOME = {"campaign_manager": "/manager/campaigns", "weare_team": "/admin/campaigns"}


@pytest.fixture
def world(monkeypatch):
    server.db = AsyncMongoMockClient()["staff_accounts"]
    server._RESET_RATE.clear()
    sent = []

    async def catch(**message):
        sent.append(message)
        return emailer.SENT

    monkeypatch.setattr(emailer, "send_email", catch)
    monkeypatch.setenv("CORS_ORIGINS", "https://creators.example")
    monkeypatch.delenv("PUBLIC_SHARE_BASE_URL", raising=False)
    monkeypatch.delenv("STAFF_INVITE_TTL_HOURS", raising=False)
    return sent


def client():
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=server.app), base_url="https://test/api"
    )


async def admin(c):
    if not await server.db.users.find_one({"email": ADMIN["email"]}):
        await server.db.users.insert_one(
            {"email": ADMIN["email"], "name": "Admin", "role": "admin",
             "password_hash": server.hash_password(ADMIN["password"])}
        )
    assert (await c.post("/auth/login", json=ADMIN)).status_code == 200


async def add(c, path="managers", **over):
    r = await c.post(f"/admin/{path}", json={"name": "Ravi Menon", "email": EMAIL, **over})
    assert r.status_code == 200, r.text
    return r.json()


def token_in(message):
    return re.search(r"token=([\w\-]+)", message["text"]).group(1)


def code(response):
    return response.status_code, response.json()["detail"]["code"]


def run(coro):
    return asyncio.run(coro)


@pytest.mark.parametrize("path,role", ROLES)
def test_an_invited_person_chooses_their_own_password_and_is_in(world, path, role):
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            made = await add(a, path)
            assert made["invite_email"] == "sent" and "password" not in str(made)
            assert (await a.get(f"/admin/{path}")).json()[0]["access"] == "invited"

            [mail] = world
            assert mail["to"] == EMAIL and "&invite=1" in mail["text"]
            assert "https://creators.example/reset-password?token=" in mail["text"]
            assert token_in(mail) not in str(made)

            # Nothing opens the account before the link does.
            assert code(await c.post("/auth/login", json={"email": EMAIL, "password": GOOD}))[0] == 401
            # A refused password does not cost them the link.
            weak = {"token": token_in(mail), "password": "short"}
            assert code(await c.post("/auth/password/reset", json=weak)) == (400, "weak_password")
            r = await c.post("/auth/password/reset", json={**weak, "password": GOOD})
            assert r.status_code == 200 and r.json()["role"] == role
            assert r.json()["email_verified"] is True
            assert (await c.get(HOME[role])).status_code == 200
            # Once.
            again = await c.post("/auth/password/reset", json={**weak, "password": GOOD + "2"})
            assert code(again) == (400, "invalid_token")
            assert (await a.get(f"/admin/{path}")).json()[0]["access"] == "active"
        # No "your password was changed" about a password that never existed.
        assert len(world) == 1

    run(go())


def test_a_typed_password_still_works_and_sends_nothing(world):
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            assert (await add(a, password=GOOD))["invite_email"] is None
            assert world == []
            assert (await c.post("/auth/login", json={"email": EMAIL, "password": GOOD})).status_code == 200

    run(go())


def test_an_invite_that_did_not_send_says_so_and_can_be_sent_again(world, monkeypatch):
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            catch = emailer.send_email

            async def fail(**_):
                return emailer.FAILED

            monkeypatch.setattr(emailer, "send_email", fail)
            made = await add(a)
            assert made["invite_email"] == "failed"
            monkeypatch.setattr(emailer, "send_email", catch)

            for _ in range(2):
                r = await a.post(f"/admin/staff/{made['id']}/invite")
                assert r.json()["invite_email"] == "sent"
            first, second = (token_in(m) for m in world)
            spent = {"password": GOOD}
            assert code(await c.post("/auth/password/reset", json={"token": first, **spent})) == (400, "invalid_token")
            assert (await c.post("/auth/password/reset", json={"token": second, **spent})).status_code == 200
            assert (await a.post(f"/admin/staff/{made['id']}/invite")).status_code == 409

    run(go())


def test_an_invite_lasts_days_and_then_says_it_ran_out(world):
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            await add(a)
            row = await server.db.email_tokens.find_one({"purpose": "invite"})
            assert row["expires_at"] - row["created_at"] == timedelta(hours=72)
            assert (await a.get("/admin/managers")).json()[0]["invite_lapsed"] is False
            old = datetime.now(timezone.utc) - timedelta(hours=73)
            await server.db.users.update_one({"email": EMAIL}, {"$set": {"invited_at": old}})
            await server.db.email_tokens.update_one({}, {"$set": {"expires_at": old}})
            assert (await a.get("/admin/managers")).json()[0]["invite_lapsed"] is True
            r = await c.post("/auth/password/reset", json={"token": token_in(world[0]), "password": GOOD})
            assert code(r) == (400, "invalid_token")

    run(go())


@pytest.mark.parametrize("path,role", ROLES)
def test_switching_off_ends_it_now_and_everywhere(world, path, role):
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            who = (await add(a, path, password=GOOD))["id"]
            login = {"email": EMAIL, "password": GOOD}
            assert (await c.post("/auth/login", json=login)).status_code == 200
            await c.post("/auth/password/forgot", json={"email": EMAIL})
            link = {"token": token_in(world[-1]), "password": "another-kettle"}

            assert (await a.post(f"/admin/staff/{who}/switch-off", json={})).status_code == 422
            assert (await c.get("/auth/me")).status_code == 200
            assert (await a.post(f"/admin/staff/{who}/switch-off", json=WHY)).status_code == 200

            assert (await c.get(HOME[role])).status_code == 401
            assert (await c.post("/auth/refresh")).status_code == 401
            assert code(await c.post("/auth/login", json=login)) == (403, "account_off")
            # Only somebody holding the password learns the account is off.
            assert code(await c.post("/auth/login", json={**login, "password": "guess-guess"})) == (401, "bad_credentials")
            assert code(await c.post("/auth/password/reset", json=link)) == (400, "invalid_token")
            before = len(world)
            await c.post("/auth/password/forgot", json={"email": EMAIL})
            assert len(world) == before
            assert (await a.post(f"/admin/staff/{who}/invite")).status_code == 409
            assert (await a.post(f"/admin/staff/{who}/switch-off", json=WHY)).status_code == 409
            assert (await a.get(f"/admin/{path}")).json()[0]["access"] == "off"
            line = await server.db.audit_log.find_one({"action": "staff.switch_off"})
            assert line["note"] == WHY["reason"]

            # Back on: the password works, the old session does not.
            assert (await a.post(f"/admin/staff/{who}/switch-on", json=WHY)).json()["access"] == "active"
            assert (await c.get("/auth/me")).status_code == 401
            assert (await c.post("/auth/login", json=login)).status_code == 200
            assert (await c.get(HOME[role])).status_code == 200
            assert (await a.post(f"/admin/staff/{who}/switch-on", json=WHY)).status_code == 409

    run(go())


@pytest.mark.parametrize("path,role", ROLES)
def test_the_switch_and_the_ended_session_each_hold_on_their_own(world, path, role):
    """Two locks on one door, so each is tried with the other one open."""
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            who = (await add(a, path, password=GOOD))["id"]
            assert (await c.post("/auth/login", json={"email": EMAIL, "password": GOOD})).status_code == 200
            held = dict(c.cookies)
            await a.post(f"/admin/staff/{who}/switch-off", json=WHY)
            one = {"_id": ObjectId(who)}

            async def tries():
                out = []
                for method, url in (("GET", HOME[role]), ("POST", "/auth/refresh")):
                    async with client() as again:
                        again.cookies.update(held)
                        out.append((await again.request(method, url)).status_code)
                return out

            ended = (await server.db.users.find_one(one))["sessions_ended_at"]
            await server.db.users.update_one(one, {"$unset": {"sessions_ended_at": ""}})
            assert await tries() == [401, 401]
            await server.db.users.update_one(one, {"$set": {"sessions_ended_at": ended}})
            await a.post(f"/admin/staff/{who}/switch-on", json=WHY)
            assert await tries() == [401, 401]
            # And the cookies were good ones: nothing else refuses them.
            await server.db.users.update_one(one, {"$unset": {"sessions_ended_at": ""}})
            assert await tries() == [200, 200]

    run(go())


def test_a_link_that_outlived_the_switch_opens_nothing(world):
    async def go():
        async with client() as a, client() as c:
            await admin(a)
            who = (await add(a))["id"]
            kept = await server.db.email_tokens.find_one({"purpose": "invite"})
            await a.post(f"/admin/staff/{who}/switch-off", json=WHY)
            assert await server.db.email_tokens.count_documents({}) == 0
            assert (await a.post(f"/admin/staff/{who}/invite")).status_code == 409
            assert len(world) == 1
            await server.db.email_tokens.insert_one(kept)
            r = await c.post("/auth/password/reset", json={"token": token_in(world[0]), "password": GOOD})
            assert code(r) == (400, "invalid_token")
            assert (await server.db.users.find_one({"_id": ObjectId(who)}))["password_hash"] is None

    run(go())


def test_a_phone_number_is_not_a_way_back_in(world, monkeypatch):
    monkeypatch.setenv("ALLOW_OTP_SIMULATION", "true")
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("OTP_TEST_CODE", "424242")

    async def go():
        async with client() as a, client() as c:
            await admin(a)
            who = (await add(a, password=GOOD, phone="+919900000071"))["id"]
            ask = {"phone": "+919900000071", "purpose": "login"}
            assert (await c.post("/auth/otp/request", json=ask)).status_code == 200
            await a.post(f"/admin/staff/{who}/switch-off", json=WHY)
            # The code they were already holding is no use either.
            r = await c.post("/auth/otp/verify", json={**ask, "code": "424242"})
            assert code(r) == (404, "no_account")
            assert code(await c.post("/auth/otp/request", json=ask)) == (404, "no_account")

    run(go())


def test_their_open_campaigns_go_back_to_having_no_manager(world):
    async def go():
        async with client() as a:
            await admin(a)
            who = (await add(a, password=GOOD, phone="+919900000071"))["id"]
            brand = ObjectId()

            async def campaign(status):
                return (await server.db.campaigns.insert_one(
                    {"title": status, "status": status, "brand_id": brand, "execution_owner": "weare",
                     "manager_id": ObjectId(who), "manager_name": "Ravi Menon", "manager_phone": "+919900000071"}
                )).inserted_id

            live, done = await campaign("open"), await campaign("completed")
            r = await a.post(f"/admin/staff/{who}/switch-off", json=WHY)
            assert [c["id"] for c in r.json()["campaigns_unassigned"]] == [str(live)]

            row = await server.db.campaigns.find_one({"_id": live})
            assert (row["manager_id"], row["manager_name"], row["manager_phone"]) == (None, None, None)
            assert row["execution_owner"] == "weare"
            assert (await server.db.campaigns.find_one({"_id": done}))["manager_name"] == "Ravi Menon"
            line = await server.db.audit_log.find_one({"action": "campaign.unassign_manager"})
            assert line["campaign_id"] == live and line["before"] == {"manager_name": "Ravi Menon"}

            # The message that was theirs reaches an admin instead of nobody.
            await server.notify_weare_team(row, "question_asked", title="A question", body="?")
            boss = await server.db.users.find_one({"role": "admin"})
            assert await server.db.notifications.count_documents({"user_id": boss["_id"]}) == 1

            assert await server.list_managers({"_id": str(ObjectId()), "role": "weare_team"}) == []

            # And nobody can hand them the next one.
            r = await a.post(f"/admin/campaigns/{live}/assign-manager", json={"manager_user_id": who})
            assert r.status_code == 409

    run(go())


def test_a_switched_off_team_member_is_off_the_brand_until_they_are_back(world):
    async def go():
        async with client() as a:
            await admin(a)
            brand = ObjectId()
            await server.db.users.insert_one({"_id": brand, "role": "brand_manager", "name": "Cafe"})
            await server.db.brand_profiles.insert_one({"user_id": brand, "business_name": "Cafe"})
            who = (await add(a, "team", password=GOOD, brand_ids=[str(brand)]))["id"]
            team = f"/admin/brands/{brand}/team"
            assert len((await a.get(team)).json()) == 1
            await a.post(f"/admin/staff/{who}/switch-off", json=WHY)
            assert (await a.get(team)).json() == []
            assert (await a.post(team, json={"user_id": who})).status_code == 409
            await a.post(f"/admin/staff/{who}/switch-on", json=WHY)
            assert len((await a.get(team)).json()) == 1

    run(go())


@pytest.mark.parametrize("role", ["admin", "creator", "brand_manager"])
def test_only_staff_accounts_have_the_switch(world, role):
    async def go():
        async with client() as a:
            await admin(a)
            who = (await server.db.users.insert_one({"role": role, "name": "X", "status": "active"})).inserted_id
            for act in ("invite", "switch-off", "switch-on"):
                assert (await a.post(f"/admin/staff/{who}/{act}", json=WHY)).status_code == 404
            assert (await server.db.users.find_one({"_id": who}))["status"] == "active"

    run(go())


def test_a_suspended_creator_can_still_sign_in():
    assert server._staff_is_off({"role": "creator", "status": "suspended"}) is False
    assert server._staff_is_off({"role": "admin", "status": "suspended"}) is False
