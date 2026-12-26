import mimetypes
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import settings
from app.database import get_db
from app.models import MediaItemOut
from app.services.media_processor import (
    compute_sha256,
    detect_media_type,
    process_photo,
    process_video,
)
from app.services.telegram_client import telegram_service


def row_to_media(row: Any) -> MediaItemOut:
    """Convert a SQLite Row from media_items into MediaItemOut."""
    return MediaItemOut(
        id=row["id"],
        sha256=row["sha256"],
        filename=row["filename"],
        mime_type=row["mime_type"],
        media_type=row["media_type"],
        file_size=row["file_size"],
        width=row["width"],
        height=row["height"],
        duration_sec=row["duration_sec"],
        taken_at=row["taken_at"],
        uploaded_at=row["uploaded_at"],
        camera_make=row["camera_make"],
        camera_model=row["camera_model"],
        latitude=row["latitude"],
        longitude=row["longitude"],
        location_name=row["location_name"],
        telegram_channel_id=row["telegram_channel_id"],
        telegram_message_id=row["telegram_message_id"],
        has_thumbnail=bool(row["thumbnail_path"]),
        is_favorite=bool(row["is_favorite"]),
        is_trashed=bool(row["is_trashed"]),
        trashed_at=row["trashed_at"],
    )


async def ingest_media_file(
    src_path: Path,
    filename: str | None = None,
    mime_type: str | None = None,
) -> tuple[str, MediaItemOut]:
    """
    Process, deduplicate, upload to Telegram, and index a media file into SQLite.
    Returns (status, MediaItemOut) where status is 'uploaded' or 'duplicate'.
    """
    settings.ensure_dirs()
    resolved_name = filename or src_path.name
    resolved_mime = (
        mime_type
        or mimetypes.guess_type(resolved_name)[0]
        or "application/octet-stream"
    )

    file_size = src_path.stat().st_size
    sha256 = compute_sha256(src_path)

    async with get_db() as db:
        cur = await db.execute("SELECT * FROM media_items WHERE sha256 = ?", (sha256,))
        existing = await cur.fetchone()
        if existing:
            return "duplicate", row_to_media(existing)

    media_type = detect_media_type(resolved_name, resolved_mime)
    thumb_rel = f"{sha256}.webp"
    thumb_abs = settings.thumbnail_dir / thumb_rel

    if media_type == "video":
        meta = process_video(src_path, thumb_abs)
    else:
        meta = process_photo(src_path, thumb_abs)

    has_thumb = thumb_abs.exists()
    channel_id, message_id = await telegram_service.upload_document(
        src_path,
        filename=resolved_name,
        caption=f"{resolved_name} | {meta['taken_at']}",
    )
    now_iso = datetime.now(timezone.utc).isoformat()

    async with get_db() as db:
        cur = await db.execute(
            """
            INSERT INTO media_items (
                sha256, filename, mime_type, media_type, file_size,
                width, height, duration_sec, taken_at, uploaded_at,
                camera_make, camera_model, latitude, longitude,
                telegram_channel_id, telegram_message_id, thumbnail_path
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sha256,
                resolved_name,
                resolved_mime,
                media_type,
                file_size,
                meta["width"],
                meta["height"],
                meta["duration_sec"],
                meta["taken_at"],
                now_iso,
                meta["camera_make"],
                meta["camera_model"],
                meta["latitude"],
                meta["longitude"],
                channel_id,
                message_id,
                thumb_rel if has_thumb else None,
            ),
        )
        await db.commit()
        new_id = cur.lastrowid
        cur = await db.execute("SELECT * FROM media_items WHERE id = ?", (new_id,))
        row = await cur.fetchone()

    return "uploaded", row_to_media(row)
