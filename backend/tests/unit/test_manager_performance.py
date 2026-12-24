"""A campaign manager records what a post did, on their own campaigns only.

The route sent every manager a 404: it looked the collaboration up through the
console's door, which reads assigned brands, and a manager is assigned
campaigns. The screen had the button and the button never worked.
"""

import asyncio

import pytest
from bson import ObjectId
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient

import server


@pytest.mark.parametrize("theirs", [True, False])
def test_a_manager_records_performance_on_their_own_campaign_only(theirs):
    manager, campaign, creator, collab = (ObjectId() for _ in range(4))

    async def go():
        db = AsyncMongoMockClient()["performance"]
        await db.campaigns.insert_one({
            "_id": campaign, "brand_id": ObjectId(), "title": "Dinner",
            "manager_id": manager if theirs else ObjectId(),
        })
        await db.collaborations.insert_one({
            "_id": collab, "campaign_id": campaign, "creator_id": creator,
            "state": "content_approved", "content_urls": ["https://instagram.com/p/x1"],
        })
        original, server.db = server.db, db
        try:
            user = {"_id": str(manager), "role": "campaign_manager", "name": "Priya"}
            payload = server.PerformancePayload(reach=1200, likes=80)
            if theirs:
                await server.manager_record_performance(str(collab), payload, user)
            else:
                with pytest.raises(HTTPException) as refused:
                    await server.manager_record_performance(str(collab), payload, user)
                assert refused.value.status_code == 404
            return await db.content_performance.find_one({"collaboration_id": collab})
        finally:
            server.db = original

    saved = asyncio.run(go())
    assert (saved or {}).get("reach") == (1200 if theirs else None)
