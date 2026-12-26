import io
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image

from app.config import settings
from app.database import init_db
from app.main import app


@pytest_asyncio.fixture
async def test_env(tmp_path: Path, monkeypatch):
    from app.services.folder_watcher import folder_watcher

    monkeypatch.setattr(settings, "data_dir", tmp_path)
    monkeypatch.setattr(folder_watcher, "inbox_dir", settings.sync_inbox_dir)
    folder_watcher._seen_files.clear()
    settings.ensure_dirs()
    await init_db(str(settings.db_path))
    yield tmp_path


def _make_sample_jpeg_bytes(color=(255, 0, 0)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (640, 480), color=color)
    img.save(buf, format="JPEG")
    return buf.getvalue()


@pytest.mark.asyncio
async def test_health_and_empty_media(test_env):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/api/health")
        assert resp.status_code == 200
        assert resp.json()["status"] == "ok"

        resp = await ac.get("/api/media")
        assert resp.status_code == 200
        assert resp.json()["total"] == 0


@pytest.mark.asyncio
async def test_upload_dedup_album_and_trash(test_env):
    img_bytes = _make_sample_jpeg_bytes((12, 120, 220))

    with (
        patch(
            "app.routers.media.telegram_service.upload_document",
            new=AsyncMock(return_value=(-1001234567890, 42)),
        ),
        patch(
            "app.routers.media.telegram_service.delete_message",
            new=AsyncMock(return_value=None),
        ),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            # 1. Upload photo
            resp = await ac.post(
                "/api/media/upload",
                files=[("files", ("vacation.jpg", img_bytes, "image/jpeg"))],
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data[0]["status"] == "uploaded"
            media_id = data[0]["media"]["id"]
            assert data[0]["media"]["width"] == 640
            assert data[0]["media"]["height"] == 480
            assert data[0]["media"]["has_thumbnail"] is True

            # 2. Duplicate upload should be skipped
            resp_dup = await ac.post(
                "/api/media/upload",
                files=[("files", ("vacation_copy.jpg", img_bytes, "image/jpeg"))],
            )
            assert resp_dup.status_code == 200
            assert resp_dup.json()[0]["status"] == "duplicate"

            # 3. Thumbnail should be served
            thumb_resp = await ac.get(f"/api/media/{media_id}/thumbnail")
            assert thumb_resp.status_code == 200
            assert thumb_resp.headers["content-type"] == "image/webp"

            # 4. Favorite toggle
            fav_resp = await ac.post(f"/api/media/{media_id}/favorite")
            assert fav_resp.status_code == 200
            assert fav_resp.json()["is_favorite"] is True

            # 5. Create album and add item
            alb_resp = await ac.post("/api/albums", json={"name": "Summer", "description": "2026"})
            assert alb_resp.status_code == 200
            album_id = alb_resp.json()["id"]

            add_resp = await ac.post(f"/api/albums/{album_id}/items", json={"media_ids": [media_id]})
            assert add_resp.status_code == 200

            list_alb = await ac.get("/api/albums")
            assert list_alb.json()[0]["item_count"] == 1

            # 6. Trash & restore & permanent delete
            await ac.post(f"/api/media/{media_id}/trash")
            trash_list = await ac.get("/api/media?filter=trash")
            assert trash_list.json()["total"] == 1

            await ac.post(f"/api/media/{media_id}/restore")
            all_list = await ac.get("/api/media?filter=all")
            assert all_list.json()["total"] == 1

            del_resp = await ac.delete(f"/api/media/{media_id}")
            assert del_resp.status_code == 200
            assert (await ac.get("/api/media")).json()["total"] == 0


@pytest.mark.asyncio
async def test_folder_watcher_ignores_tmp_and_ingests_photo(test_env):
    import os
    import time

    inbox = settings.sync_inbox_dir
    inbox.mkdir(parents=True, exist_ok=True)

    # Syncthing temp file should be ignored
    tmp_file = inbox / ".syncthing.IMG_001.jpg.tmp"
    tmp_file.write_bytes(_make_sample_jpeg_bytes((0, 255, 0)))

    # Valid stabilized JPEG file
    valid_file = inbox / "IMG_20261226.jpg"
    valid_file.write_bytes(_make_sample_jpeg_bytes((10, 200, 100)))
    old_ts = time.time() - 10
    os.utime(valid_file, (old_ts, old_ts))

    with (
        patch(
            "app.services.folder_watcher.telegram_service.get_status",
            new=AsyncMock(return_value={"authorized": True, "channel_id": -1001234567890}),
        ),
        patch(
            "app.services.ingestion.telegram_service.upload_document",
            new=AsyncMock(return_value=(-1001234567890, 99)),
        ),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            scan_resp = await ac.post("/api/sync/scan")
            assert scan_resp.status_code == 200
            stats = scan_resp.json()["stats"]
            assert stats["uploaded"] == 1

            # Second scan should not re-upload unchanged file
            scan_resp2 = await ac.post("/api/sync/scan")
            assert scan_resp2.json()["stats"]["uploaded"] == 0

            media_list = await ac.get("/api/media")
            assert media_list.json()["total"] == 1
            assert media_list.json()["items"][0]["filename"] == "IMG_20261226.jpg"


@pytest.mark.asyncio
async def test_custom_sync_folder_and_browse(test_env):
    custom_dir = test_env / "custom_camera_sync"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/api/sync/folder", json={"folder_path": str(custom_dir)})
        assert res.status_code == 200
        assert Path(res.json()["inbox_dir"]) == custom_dir.resolve()
        assert custom_dir.exists()

        browse_res = await ac.get("/api/sync/browse", params={"path": str(test_env)})
        assert browse_res.status_code == 200
        names = [f["name"] for f in browse_res.json()["folders"]]
        assert "custom_camera_sync" in names
