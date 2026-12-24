"""Continue with Google, driven over HTTP with Google's answer planted.

What is being held is whose account an identity opens. The dangerous mistakes
here all look like a working sign-in.
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

import httpx
import jwt
import pytest

import google_signin
import server
from test_email_auth import EMAIL, FRONTEND, GOOD, PHONE, client, refused, run, signup, world  # noqa: F401

GMAIL = "asha.rao@gmail.com"


def claims(**over):
    return {
        "iss": "https://accounts.google.com", "aud": "client-id", "sub": "g-1",
        "email": GMAIL, "email_verified": True, "name": "Asha Rao",
        "exp": time.time() + 600, **over,
    }


@pytest.fixture
def google(world, monkeypatch):  # noqa: F811
    """Google, answering with whatever `who` says. `calls` is what it was sent."""
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "client-id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "client-secret")

    class Google:
        who = {}
        nonce = None
        status = 200
        calls = []

    Google.calls = []
    real = httpx.AsyncClient

    def answer(request):
        assert str(request.url) == google_signin.TOKEN_URL
        Google.calls.append({k: v[0] for k, v in parse_qs(request.content.decode()).items()})
        if Google.status != 200:
            return httpx.Response(Google.status, json={"error": "invalid_grant"})
        token = jwt.encode({"nonce": Google.nonce, **claims(**Google.who)}, "x" * 32)
        return httpx.Response(200, json={"id_token": token})

    monkeypatch.setattr(
        google_signin.httpx, "AsyncClient",
        lambda **kw: real(**{"transport": httpx.MockTransport(answer), **kw}),
    )
    return Google


async def go_to_google(c, google, **params):
    r = await c.get("/auth/google/start", params=params)
    assert r.status_code == 200, r.text
    query = {k: v[0] for k, v in parse_qs(urlparse(r.json()["url"]).query).items()}
    google.nonce = query["nonce"]
    return query


async def come_back(c, google, *, who=None, **params):
    google.who = who or {}
    query = await go_to_google(c, google, **params)
    return await c.post("/auth/google", json={"code": "one-time", "state": query["state"]})


def form(**over):
    return {"name": "Asha Rao", "role": "creator", "phone": PHONE, "accept_terms": True, **over}


def test_it_is_offered_only_where_it_can_work(world, monkeypatch):  # noqa: F811
    async def go():
        async with client() as c:
            refused(await c.get("/auth/google/start"), 503, "google_unavailable")
            return (await c.get("/auth/methods")).json()["google"]

    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "s")
    assert run(go()) is False


class TestSomebodyNew:
    def test_they_finish_the_form_and_get_an_ordinary_account(self, google):
        async def go():
            async with client() as c:
                r = await come_back(c, google, next="/campaigns/1", role="creator")
                body = r.json()
                assert body["user"] is None
                assert body["signup"] == {"email": GMAIL, "name": "Asha Rao"}
                assert body["next"] == "/campaigns/1"
                # Nothing is written until the terms are accepted.
                assert await server.db.users.count_documents({}) == 0
                assert (await c.post("/auth/google/register", json=form(accept_terms=False))).status_code == 400
                assert await server.db.users.count_documents({}) == 0

                r = await c.post("/auth/google/register", json=form(email="other@example.com"))
                assert r.status_code == 200, r.text
                assert (await c.get("/auth/me")).json()["email"] == GMAIL
            user = await server.db.users.find_one({})
            assert user["google_sub"] == "g-1" and user["email_verified"] is True
            assert user["password_hash"] is None and user["terms_accepted_at"]
            # Google vouches for the address, not for the number they typed.
            assert user["phone"] == PHONE and user["phone_verified"] is False
            assert await server.db.creator_profiles.count_documents({"user_id": user["_id"]}) == 1

        run(go())

    def test_a_brand_gets_its_profile(self, google):
        async def go():
            async with client() as c:
                assert (await come_back(c, google, role="brand")).json()["role"] == "brand"
                r = await c.post("/auth/google/register", json=form(
                    role="brand", name="Kettle Cafe", manager_name="Asha Rao"))
                assert r.json()["role"] == "brand_manager"
            brand = await server.db.brand_profiles.find_one({})
            assert brand["contact_email"] == GMAIL and brand["verified"] is False

        run(go())

    def test_the_form_alone_makes_nobody(self, google):
        """The address comes from Google or not at all, and a session token
        signed with the same key is not one of Google's answers."""
        async def go():
            async with client() as c:
                refused(await c.post("/auth/google/register", json=form(email=GMAIL)), 400, "google_expired")
                c.cookies.set(server.GOOGLE_IDENTITY_COOKIE, server.create_access_token("x", GMAIL, "creator"))
                refused(await c.post("/auth/google/register", json=form()), 400, "google_expired")
            assert await server.db.users.count_documents({}) == 0

        run(go())


class TestComingBack:
    def test_the_second_time_is_a_login_even_after_the_address_changes(self, google):
        async def go():
            async with client() as c:
                await come_back(c, google)
                await c.post("/auth/google/register", json=form())
            async with client() as c:
                r = await come_back(c, google, who={"email": "new.name@gmail.com"})
                assert r.json()["user"]["email"] == GMAIL
                assert r.json()["password_removed"] is False
                assert (await c.get("/auth/me")).status_code == 200
                refused(await c.post("/auth/login", json={"email": GMAIL, "password": GOOD}), 403, "use_google")
            assert await server.db.users.count_documents({}) == 1

        run(go())

    def test_a_confirmed_account_is_linked_and_keeps_its_password(self, google):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup(email=GMAIL))
            await server.db.users.update_one({}, {"$set": {"email_verified": True}})
            async with client() as c:
                r = await come_back(c, google)
                assert r.json()["user"]["has_password"] is True
            async with client() as c:
                assert (await c.post("/auth/login", json={"email": GMAIL, "password": GOOD})).status_code == 200
            assert (await server.db.users.find_one({}))["google_sub"] == "g-1"

        run(go())

    def test_whoever_squatted_on_the_address_is_shut_out(self, google):
        """Somebody signs up with an address that is not theirs and waits."""
        async def go():
            async with client() as squatter:
                await squatter.post("/auth/register", json=signup(email=GMAIL))
                assert (await squatter.get("/auth/me")).status_code == 200
                async with client() as owner:
                    r = await come_back(owner, google)
                    assert r.json()["password_removed"] is True
                    assert (await owner.get("/auth/me")).json()["email_verified"] is True
                assert (await squatter.get("/auth/me")).status_code == 401
                refused(await squatter.post("/auth/login", json={"email": GMAIL, "password": GOOD}), 403, "use_google")

        run(go())

    @pytest.mark.parametrize("who,ok", [
        ({"email": EMAIL}, False),
        ({"email": EMAIL, "hd": "example.com"}, True),
    ])
    def test_a_matching_address_links_only_where_google_runs_the_mailbox(self, google, who, ok):
        async def go():
            async with client() as c:
                await c.post("/auth/register", json=signup())
            async with client() as c:
                r = await come_back(c, google, who=who)
                if ok:
                    assert r.status_code == 200, r.text
                else:
                    refused(r, 409, "use_password")
                    assert (await c.get("/auth/me")).status_code == 401
            assert ("google_sub" in await server.db.users.find_one({})) is ok

        run(go())

    def test_a_second_google_account_does_not_take_over_the_first(self, google):
        async def go():
            async with client() as c:
                await come_back(c, google)
                await c.post("/auth/google/register", json=form())
            async with client() as c:
                refused(await come_back(c, google, who={"sub": "g-2"}), 409, "use_password")
            assert (await server.db.users.find_one({}))["google_sub"] == "g-1"

        run(go())

    @pytest.mark.parametrize("role", ["admin", "weare_team", "campaign_manager"])
    def test_staff_keep_their_password(self, google, role):
        async def go():
            await server.db.users.insert_one({
                "email": GMAIL, "role": role, "name": "Staff",
                "password_hash": "x", "created_at": datetime.now(timezone.utc)})
            async with client() as c:
                refused(await come_back(c, google), 403, "staff_use_password")
            assert "google_sub" not in await server.db.users.find_one({})

        run(go())


class TestTheJourney:
    def test_what_google_is_asked_and_told(self, google):
        async def go():
            async with client() as c:
                query = await go_to_google(c, google)
                assert query["redirect_uri"] == "https://creators.example/auth/google"
                assert query["scope"] == "openid email profile"
                await c.post("/auth/google", json={"code": "one-time", "state": query["state"]})
            sent = google.calls[0]
            assert (sent["code"], sent["redirect_uri"]) == ("one-time", query["redirect_uri"])
            assert google_signin.authorize_url(
                redirect_uri="r", state="s", nonce="n", verifier=sent["code_verifier"]
            ).count(query["code_challenge"]) == 1

        run(go())

    def test_a_return_this_browser_did_not_start_is_refused(self, google):
        async def go():
            async with client() as attacker, client() as victim:
                query = await go_to_google(attacker, google)
                back = {"code": "one-time", "state": query["state"]}
                refused(await victim.post("/auth/google", json=back), 400, "google_expired")
                await go_to_google(victim, google)
                refused(await victim.post("/auth/google", json=back), 400, "google_expired")
            assert google.calls == []

        run(go())

    @pytest.mark.parametrize("bad", [
        {"iss": "https://evil.example"}, {"aud": "another-app"}, {"exp": 1},
        {"nonce": "replayed"}, {"email_verified": False}, {"email": ""}, {"sub": ""},
    ])
    def test_an_identity_that_does_not_add_up_is_refused(self, google, bad):
        async def go():
            async with client() as c:
                refused(await come_back(c, google, who=bad), 502, "google_failed")
                assert (await c.get("/auth/me")).status_code == 401

        run(go())

    def test_google_refusing_is_said_plainly(self, google, caplog):
        google.status = 400

        async def go():
            async with client() as c:
                refused(await come_back(c, google), 502, "google_failed")

        run(go())
        assert "invalid_grant" in caplog.text and "client-secret" not in caplog.text


def test_google_returns_to_a_page_that_exists():
    assert f'path="{server.GOOGLE_RETURN_PATH}"' in (FRONTEND / "src" / "App.js").read_text()


def test_an_erased_account_forgets_google():
    assert "google_sub" in server._ERASE_ACCOUNT
