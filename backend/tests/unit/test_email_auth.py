"""Signing up, in, and back in, with an email and a password.

Driven over HTTP against the real app and read back off the database, because
almost every rule here lives between requests: a link works once, a changed
password ends the sessions before it, a wrong guess is counted. Emails are
caught at `emailer.send_email`, so a test follows the link somebody would have
been sent.
"""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from mongomock_motor import AsyncMongoMockClient

import emailer
import server

FRONTEND = Path(server.__file__).resolve().parents[1] / "frontend"
EMAIL = "asha@example.com"
PHONE = "+919900000077"
GOOD = "monsoon-kettle"


@pytest.fixture
def world(monkeypatch):
    server.db = AsyncMongoMockClient()["email_auth"]
    server._RESET_RATE.clear()
    sent = []

    async def catch(**message):
        sent.append(message)
        return emailer.SENT

    monkeypatch.setattr(emailer, "send_email", catch)
    monkeypatch.setenv("CORS_ORIGINS", "https://creators.example,https://old.example")
    monkeypatch.delenv("PUBLIC_SHARE_BASE_URL", raising=False)
    return sent


def client():
    # https, or the client would not send the Secure cookies back.
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=server.app), base_url="https://test/api"
    )


def run(coro):
    return asyncio.run(coro)


def signup(**over):
    return {
        "email": EMAIL, "password": GOOD, "name": "Asha Rao", "role": "creator",
        "phone": PHONE, "accept_terms": True, **over,
    }


def token_in(message):
    return re.search(r"token=([\w\-]+)", message["text"]).group(1)


def refused(response, status, code):
    assert (response.status_code, response.json()["detail"]["code"]) == (status, code), response.text
    return response.json()["detail"]


class TestSigningUp:
    def test_a_creator_is_signed_in_and_asked_to_confirm(self, world):
        async def go():
            async with client() as c:
                r = await c.post("/auth/register", json=signup(email="Asha@Example.com"))
                assert r.status_code == 200, r.text
                assert r.json()["verification_email"] == "sent"
                me = (await c.get("/auth/me")).json()
                assert (me["role"], me["email"]) == ("creator", EMAIL)
                assert me["email_verified"] is False and me["has_password"] is True
            user = await server.db.users.find_one({})
            assert user["phone"] == PHONE and user["phone_verified"] is False
            assert user["password_hash"] != GOOD and user["terms_accepted_at"]
            profile = await server.db.creator_profiles.find_one({"user_id": user["_id"]})
            assert profile["verification_status"] == "pending" and profile["reference"]

        run(go())
        assert world[0]["to"] == EMAIL
        # The first CORS origin, which is the address people use.
        assert "https://creators.example/verify-email?token=" in world[0]["text"]

    def test_a_brand_gets_the_same_account_the_whatsapp_door_makes(self, world):
        async def go():
            async with client() as c:
                r = await c.post("/auth/register", json=signup(
                    role="brand", name="Kettle Cafe", manager_name="Asha Rao"))
                assert r.json()["role"] == "brand_manager"
            user = await server.db.users.find_one({})
            assert user["brand_id"] == user["_id"]
            assert (user["manager_name"], user["manager_email"]) == ("Asha Rao", EMAIL)
            brand = await server.db.brand_profiles.find_one({"user_id": user["_id"]})
            assert brand["verified"] is False and brand["contact_email"] == EMAIL

        run(go())

    @pytest.mark.parametrize("over,status,code", [
        ({"password": "short"}, 400, "weak_password"),
        ({"password": "password123"}, 400, "weak_password"),
        ({"password": "é" * 40}, 400, "weak_password"),
        ({"password": "asha rao"}, 400, "weak_password"),
        ({"phone": "+919900000078"}, 409, "email_taken"),
        ({"email": "other@example.com"}, 409, "phone_taken"),
    ])
    def test_a_refusal_writes_nothing(self, world, over, status, code):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
            async with client() as c:
                refused(await c.post("/auth/register", json=signup(**over)), status, code)
                assert (await c.get("/auth/me")).status_code == 401
            assert await server.db.users.count_documents({}) == 1

        run(go())

    def test_terms_and_role_are_not_optional(self, world):
        async def go():
            async with client() as c:
                assert (await c.post("/auth/register", json=signup(accept_terms=False))).status_code == 400
                # Nobody makes themselves staff.
                assert (await c.post("/auth/register", json=signup(role="admin"))).status_code == 422
            assert await server.db.users.count_documents({}) == 0

        run(go())

    def test_an_email_that_cannot_be_sent_does_not_cost_the_account(self, world, monkeypatch):
        async def fail(**_):
            return emailer.FAILED

        monkeypatch.setattr(emailer, "send_email", fail)

        async def go():
            async with client() as c:
                r = await c.post("/auth/register", json=signup())
                assert r.status_code == 200 and r.json()["verification_email"] == "failed"
                assert (await c.get("/auth/me")).status_code == 200

        run(go())


class TestSigningIn:
    def test_right_and_wrong(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
            async with client() as c:
                bad = refused(await c.post("/auth/login", json={"email": EMAIL, "password": "nope-nope"}), 401, "bad_credentials")
                nobody = refused(await c.post("/auth/login", json={"email": "x@example.com", "password": "nope-nope"}), 401, "bad_credentials")
                assert bad == nobody
                r = await c.post("/auth/login", json={"email": EMAIL.upper(), "password": GOOD})
                assert r.status_code == 200
                assert (await c.get("/auth/me")).json()["name"] == "Asha Rao"

        run(go())

    @pytest.mark.parametrize("role", ["creator", "brand", "brand_manager", "admin", "campaign_manager", "weare_team"])
    def test_no_role_gets_in_without_a_password_on_the_account(self, world, role):
        async def go():
            await server.db.users.insert_one({"email": EMAIL, "name": "A", "role": role, "password_hash": None})
            async with client() as c:
                r = await c.post("/auth/login", json={"email": EMAIL, "password": GOOD})
                assert r.status_code in (401, 403)
                assert (await c.get("/auth/me")).status_code == 401

        run(go())

    def test_guessing_locks_the_account_and_the_right_password_waits_too(self, world, monkeypatch):
        monkeypatch.setenv("LOGIN_MAX_ATTEMPTS", "3")

        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
            async with client() as c:
                async def attempt(p):
                    return await c.post("/auth/login", json={"email": EMAIL, "password": p})

                refused(await attempt("wrong-1"), 401, "bad_credentials")
                refused(await attempt("wrong-2"), 401, "bad_credentials")
                assert refused(await attempt("wrong-3"), 429, "locked_out")["retry_after"] > 0
                refused(await attempt(GOOD), 429, "locked_out")
                await server.db.users.update_one({}, {"$set": {
                    "login_locked_until": datetime.now(timezone.utc) - timedelta(seconds=1)}})
                assert (await attempt(GOOD)).status_code == 200
            assert "failed_login_count" not in await server.db.users.find_one({})

        run(go())

    def test_the_whatsapp_door_refuses_a_number_nobody_proved(self, world):
        """Otherwise whoever holds the phone signs in to an account somebody
        else made, and that somebody still has the password."""
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
            async with client() as c:
                refused(await c.post("/auth/otp/request", json={"phone": PHONE, "purpose": "login"}), 403, "use_password")
            assert await server.db.otp_codes.count_documents({}) == 0

        run(go())

    def test_whatsapp_is_offered_only_where_a_code_can_be_sent(self, world, monkeypatch):
        async def go():
            async with client() as c:
                return (await c.get("/auth/methods")).json()

        monkeypatch.setenv("APP_ENV", "production")
        for key in ("ALLOW_OTP_SIMULATION", "AISENSY_API_KEY", "AISENSY_CAMPAIGN_NAME"):
            monkeypatch.delenv(key, raising=False)
        assert run(go()) ["whatsapp"] is False
        monkeypatch.setenv("AISENSY_API_KEY", "k")
        assert run(go()) ["whatsapp"] is False
        monkeypatch.setenv("AISENSY_CAMPAIGN_NAME", "otp")
        assert run(go()) ["whatsapp"] is True


class TestConfirming:
    def test_the_link_works_once_and_needs_no_session(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
            async with client() as c:
                token = token_in(world[0])
                assert (await c.post("/auth/email/verify", json={"token": token})).status_code == 200
                refused(await c.post("/auth/email/verify", json={"token": token}), 400, "invalid_token")
            assert (await server.db.users.find_one({}))["email_verified"] is True

        run(go())

    def test_only_the_hash_is_stored_and_an_old_link_is_dead(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
                token = token_in(world[0])
                row = await server.db.email_tokens.find_one({})
                assert token not in str(row)
                await server.db.email_tokens.update_one({}, {"$set": {
                    "expires_at": datetime.now(timezone.utc) - timedelta(seconds=1)}})
                refused(await c.post("/auth/email/verify", json={"token": token}), 400, "invalid_token")
            assert (await server.db.users.find_one({}))["email_verified"] is False

        run(go())

    def test_a_confirmation_link_cannot_reset_a_password(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
                refused(await c.post("/auth/password/reset", json={
                    "token": token_in(world[0]), "password": "another-kettle"}), 400, "invalid_token")

        run(go())

    def test_sending_again_is_paced_and_replaces_the_link(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
                assert refused(await c.post("/auth/email/verify/resend"), 429, "cooldown")["retry_after"] <= 60
                for _ in range(server.VERIFY_RESEND_HOURLY_LIMIT):
                    await server.db.email_tokens.update_many({}, {"$set": {
                        "created_at": datetime.now(timezone.utc) - timedelta(minutes=2)}})
                    assert (await c.post("/auth/email/verify/resend")).json()["delivery"] == "sent"
                await server.db.email_tokens.update_many({}, {"$set": {
                    "created_at": datetime.now(timezone.utc) - timedelta(minutes=2)}})
                refused(await c.post("/auth/email/verify/resend"), 429, "hourly_limit")
                refused(await c.post("/auth/email/verify", json={"token": token_in(world[0])}), 400, "invalid_token")
                assert (await c.post("/auth/email/verify", json={"token": token_in(world[-1])})).status_code == 200
                assert (await c.post("/auth/email/verify/resend")).json()["already_verified"] is True

        run(go())


class TestForgetting:
    def test_the_answer_does_not_say_who_is_registered(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
                world.clear()
                known = await c.post("/auth/password/forgot", json={"email": EMAIL})
                unknown = await c.post("/auth/password/forgot", json={"email": "x@example.com"})
                assert known.status_code == unknown.status_code == 200
                assert known.json() == unknown.json()

        run(go())
        assert [m["to"] for m in world] == [EMAIL]

    def test_resetting_lets_them_in_and_everybody_else_out(self, world):
        async def go():
            async with client() as thief, client() as owner:
                await thief.post("/auth/register", json=signup())
                await server.db.users.update_one({}, {"$set": {
                    "login_locked_until": datetime.now(timezone.utc) + timedelta(minutes=9)}})
                await owner.post("/auth/password/forgot", json={"email": EMAIL})
                token = token_in(world[-1])
                # A refused password does not spend the link.
                refused(await owner.post("/auth/password/reset", json={"token": token, "password": "short"}), 400, "weak_password")
                r = await owner.post("/auth/password/reset", json={"token": token, "password": "another-kettle"})
                assert r.status_code == 200 and r.json()["email_verified"] is True
                assert (await owner.get("/auth/me")).status_code == 200
                assert (await thief.get("/auth/me")).status_code == 401
                assert (await thief.post("/auth/refresh")).status_code == 401
                refused(await owner.post("/auth/password/reset", json={"token": token, "password": "third-kettle"}), 400, "invalid_token")
                refused(await thief.post("/auth/login", json={"email": EMAIL, "password": GOOD}), 401, "bad_credentials")
                assert (await thief.post("/auth/login", json={"email": EMAIL, "password": "another-kettle"})).status_code == 200

        run(go())
        assert world[-1]["tag"] == "password changed"

    def test_requests_are_limited_per_account_without_saying_so(self, world):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
                world.clear()
                for _ in range(server.PASSWORD_RESET_HOURLY_LIMIT + 2):
                    assert (await c.post("/auth/password/forgot", json={"email": EMAIL})).status_code == 200

        run(go())
        assert len(world) == server.PASSWORD_RESET_HOURLY_LIMIT

    def test_with_no_email_set_up_it_says_so(self, world, monkeypatch):
        monkeypatch.setenv("APP_ENV", "production")
        monkeypatch.delenv("ALLOW_OTP_SIMULATION", raising=False)
        monkeypatch.delenv("RESEND_API_KEY", raising=False)

        async def go():
            async with client() as c:
                refused(await c.post("/auth/password/forgot", json={"email": EMAIL}), 503, "email_unavailable")

        run(go())


class TestChanging:
    def test_it_needs_the_old_one_and_ends_other_sessions(self, world):
        async def go():
            async with client() as here, client() as there:
                await there.post("/auth/register", json=signup())
                await here.post("/auth/login", json={"email": EMAIL, "password": GOOD})
                body = {"current_password": "not-it-at-all", "password": "another-kettle"}
                refused(await here.post("/auth/password/change", json=body), 400, "bad_credentials")
                assert (await there.get("/auth/me")).status_code == 200
                r = await here.post("/auth/password/change", json={**body, "current_password": GOOD})
                assert r.status_code == 200
                assert (await here.get("/auth/me")).status_code == 200
                assert (await there.get("/auth/me")).status_code == 401
            # Knowing the old password proves nothing about the mailbox.
            assert (await server.db.users.find_one({}))["email_verified"] is False

        run(go())

    def test_guessing_here_is_counted_too(self, world, monkeypatch):
        monkeypatch.setenv("LOGIN_MAX_ATTEMPTS", "3")

        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
                for _ in range(3):
                    await c.post("/auth/password/change", json={"current_password": "wrong-one", "password": "another-kettle"})
                refused(await c.post("/auth/password/change", json={"current_password": GOOD, "password": "another-kettle"}), 429, "locked_out")

        run(go())


class TestTheSender:
    def send(self, **over):
        return run(emailer.send_email(**{
            "to": EMAIL, "subject": "s", "html": "<p>h</p>", "text": "SECRET-LINK", "tag": "t", **over}))

    def test_a_live_link_reaches_the_log_only_in_simulation(self, monkeypatch, caplog):
        monkeypatch.delenv("RESEND_API_KEY", raising=False)
        caplog.set_level("DEBUG")
        assert self.send(simulate=False) == emailer.UNCONFIGURED
        assert "SECRET-LINK" not in caplog.text and EMAIL not in caplog.text
        assert self.send(simulate=True) == emailer.SIMULATED
        assert "SECRET-LINK" in caplog.text

    @pytest.mark.parametrize("status,outcome", [(200, "sent"), (403, "failed"), (500, "failed")])
    def test_the_provider_s_answer_is_the_outcome(self, monkeypatch, caplog, status, outcome):
        seen = {}

        def handler(request):
            seen["auth"], seen["body"] = request.headers["authorization"], request.read().decode()
            return httpx.Response(status, json={"id": "1"})

        real = httpx.AsyncClient
        monkeypatch.setattr(emailer.httpx, "AsyncClient",
                            lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
        monkeypatch.setenv("RESEND_API_KEY", "re_test")
        monkeypatch.setenv("EMAIL_FROM", "WeAre <hello@creators.example>")
        assert self.send() == outcome
        assert seen["auth"] == "Bearer re_test" and "hello@creators.example" in seen["body"]
        assert "SECRET-LINK" not in caplog.text and "re_test" not in caplog.text

    def test_a_name_cannot_put_markup_in_an_email(self):
        _, html, _ = emailer.verification_email(name="<img src=x>", link="https://a.example/x", hours=48)
        assert "<img src=x>" not in html


def test_an_erased_account_leaves_no_link_behind(world):
    async def go():
        async with client() as c:
            await c.post("/auth/register", json=signup())
        user = await server.db.users.find_one({})
        await server._erase_personal_data(user)
        assert await server.db.email_tokens.count_documents({}) == 0
        left = await server.db.users.find_one({"_id": user["_id"]})
        assert not left.get("password_hash") and not left.get("email")

    run(go())


def test_the_links_open_on_pages_that_exist():
    app = (FRONTEND / "src" / "App.js").read_text()
    for path in (server.VERIFY_EMAIL_PATH, server.RESET_PASSWORD_PATH, server.FORGOT_PASSWORD_PATH):
        assert f'path="{path}"' in app


def test_the_form_and_the_server_agree_on_length():
    src = (FRONTEND / "src" / "lib" / "passwords.js").read_text()
    assert f"PASSWORD_MIN_LENGTH = {server.PASSWORD_MIN_LENGTH};" in src
    assert f"PASSWORD_MAX_LENGTH = {server.PASSWORD_MAX_LENGTH};" in src


def test_every_auth_route_has_a_caller():
    """The same rule `test_router_callers.py` holds for the other routers."""
    src = "\n".join(p.read_text() for p in (FRONTEND / "src").rglob("*.js*"))
    for path in ("register", "login", "methods", "email/verify", "email/verify/resend",
                 "password/forgot", "password/reset", "password/change",
                 "google", "google/start", "google/register"):
        assert re.search(rf'api\s*\.(?:post|get)\("/auth/{path}"', src), path
