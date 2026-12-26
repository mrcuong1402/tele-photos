import asyncio
import time
from pathlib import Path

from app.config import settings
from app.services.ingestion import ingest_media_file
from app.services.media_processor import IMAGE_EXTENSIONS, VIDEO_EXTENSIONS
from app.services.telegram_client import telegram_service

SUPPORTED_EXTENSIONS = IMAGE_EXTENSIONS | VIDEO_EXTENSIONS


def _is_syncthing_temp(path: Path) -> bool:
    """Ignore temporary, hidden, and Syncthing partial transfer files."""
    name = path.name
    if name.startswith(".") or name.startswith("~"):
        return True
    if name.endswith(".tmp") or ".syncthing." in name:
        return True
    if any(part.startswith(".st") for part in path.parts):
        return True
    return False


class FolderWatcherService:
    """Watches sync_inbox_dir for new photos/videos and ingests them automatically."""

    def __init__(self) -> None:
        self._task: asyncio.Task | None = None
        self._running = False
        self._seen_files: dict[str, tuple[int, float]] = {}
        self.last_scan_at: str | None = None
        self.total_synced: int = 0
        self.last_error: str | None = None
        self._scan_lock = asyncio.Lock()

    def start(self) -> None:
        if not settings.sync_enabled or self._task is not None:
            return
        self._running = True
        self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _loop(self) -> None:
        while self._running:
            try:
                await self.scan_once()
            except Exception as e:
                self.last_error = str(e)
            await asyncio.sleep(settings.sync_poll_interval_sec)

    async def scan_once(self) -> dict[str, int]:
        """Scan sync_inbox_dir once and ingest any newly stabilized media files."""
        settings.ensure_dirs()
        stats = {"uploaded": 0, "duplicate": 0, "skipped": 0, "errors": 0}

        if self._scan_lock.locked():
            return stats

        async with self._scan_lock:
            status = await telegram_service.get_status()
            if not status["authorized"] or not status["channel_id"]:
                return stats

            now = time.time()
            self.last_scan_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now))

            for path in settings.sync_inbox_dir.rglob("*"):
                if not path.is_file() or _is_syncthing_temp(path):
                    continue
                if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
                    continue

                try:
                    st = path.stat()
                except OSError:
                    continue

                key = str(path.resolve())
                sig = (st.st_size, st.st_mtime)
                if self._seen_files.get(key) == sig:
                    continue

                # Wait until file has stopped being written for at least 2 seconds
                if (now - st.st_mtime) < 2.0 and st.st_size > 0:
                    stats["skipped"] += 1
                    continue

                try:
                    result_status, _ = await ingest_media_file(path)
                    self._seen_files[key] = sig
                    if result_status == "uploaded":
                        stats["uploaded"] += 1
                        self.total_synced += 1
                    else:
                        stats["duplicate"] += 1

                    if settings.sync_delete_after_upload:
                        path.unlink(missing_ok=True)
                except Exception as e:
                    stats["errors"] += 1
                    self.last_error = str(e)

        return stats

    def get_status(self) -> dict:
        return {
            "enabled": settings.sync_enabled,
            "running": self._running,
            "inbox_dir": str(settings.sync_inbox_dir.resolve()),
            "poll_interval_sec": settings.sync_poll_interval_sec,
            "delete_after_upload": settings.sync_delete_after_upload,
            "last_scan_at": self.last_scan_at,
            "total_synced": self.total_synced,
            "last_error": self.last_error,
        }


folder_watcher = FolderWatcherService()
