"""The sample brands belong on a laptop, never on a site people can open.

They carry real businesses' names. Seeding them on every boot put campaigns
those businesses never posted on the public site, and brought them back after
the data had been cleared.
"""

import asyncio
import inspect

import pytest
from mongomock_motor import AsyncMongoMockClient

import server


def _boot(monkeypatch, env):
    monkeypatch.delenv("ENV", raising=False)
    if env is None:
        monkeypatch.delenv("APP_ENV", raising=False)
    else:
        monkeypatch.setenv("APP_ENV", env)

    async def go():
        db = AsyncMongoMockClient()["demo_feed"]
        monkeypatch.setattr(server, "db", db)
        await server._seed_demo_feed()
        return [
            await db[name].count_documents({})
            for name in ("users", "brand_profiles", "campaigns", "creator_profiles")
        ]

    return asyncio.run(go())


@pytest.mark.parametrize("env", [None, "", "staging", "production", "prod", "live"])
def test_a_deployment_gets_no_sample_records(monkeypatch, env):
    assert _boot(monkeypatch, env) == [0, 0, 0, 0]


@pytest.mark.parametrize("env", ["development", "local"])
def test_a_laptop_still_gets_them(monkeypatch, env):
    assert all(_boot(monkeypatch, env))


def test_startup_reaches_them_only_through_the_check():
    source = inspect.getsource(server._startup)
    assert "_seed_demo_feed()" in source
    assert "_seed_demo_campaigns" not in source and "_seed_demo_creators" not in source
