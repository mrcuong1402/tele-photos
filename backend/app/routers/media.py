import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse

from app.config import settings
from app.database import get_db
from app.models import MediaItemOut, MediaListResponse, UploadResultItem
from app.services.ingestion import ingest_media_file, row_to_media
from app.services.telegram_client import telegram_service

router = APIRouter(prefix="/api/media", tags=["media"])


def _row_to_media(row) -> MediaItemOut:
    return row_to_media(row)


@router.get("", response_model=MediaListResponse)
async def list_media(
    filter: str = Query("all", pattern="^(all|photos|videos|favorites|trash)$"),
    album_id: int | None = Query(None),
    q: str | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    where_clauses: list[str] = []
    params: list = []

    if filter == "trash":
        where_clauses.append("m.is_trashed = 1")
    else:
        where_clauses.append("m.is_trashed = 0")
        if filter == "photos":
            where_clauses.append("m.media_type = 'photo'")
        elif filter == "videos":
            where_clauses.append("m.media_type = 'video'")
        elif filter == "favorites":
            where_clauses.append("m.is_favorite = 1")

    join_clause = ""
    if album_id is not None:
        join_clause = "JOIN album_items ai ON ai.media_id = m.id"
        where_clauses.append("ai.album_id = ?")
        params.append(album_id)

    if q and q.strip():
        like = f"%{q.strip()}%"
        where_clauses.append(
            "(m.filename LIKE ? OR m.camera_make LIKE ? OR m.camera_model LIKE ? "
            "OR m.location_name LIKE ? OR m.taken_at LIKE ?)"
        )
        params.extend([like, like, like, like, like])

    where_sql = " AND ".join(where_clauses)

    async with get_db() as db:
        count_sql = f"SELECT COUNT(*) AS cnt FROM media_items m {join_clause} WHERE {where_sql}"
        cur = await db.execute(count_sql, params)
        total = (await cur.fetchone())["cnt"]

        query_sql = (
            f"SELECT m.* FROM media_items m {join_clause} "
            f"WHERE {where_sql} "
            f"ORDER BY m.taken_at DESC, m.id DESC LIMIT ? OFFSET ?"
        )
        cur = await db.execute(query_sql, [*params, limit, offset])
        rows = await cur.fetchall()

    items = [_row_to_media(r) for r in rows]
    return MediaListResponse(
        items=items,
        total=total,
        has_more=(offset + len(items)) < total,
    )


@router.post("/upload", response_model=list[UploadResultItem])
async def upload_media(files: list[UploadFile] = File(...)):
    settings.ensure_dirs()
    results: list[UploadResultItem] = []

    for upload in files:
        filename = upload.filename or f"upload_{uuid.uuid4().hex[:8]}"
        mime_type = upload.content_type or "application/octet-stream"
        tmp_path = settings.temp_dir / f"{uuid.uuid4().hex}_{Path(filename).name}"

        try:
            with tmp_path.open("wb") as buffer:
                shutil.copyfileobj(upload.file, buffer)

            status, media_out = await ingest_media_file(
                tmp_path, filename=filename, mime_type=mime_type
            )
            results.append(
                UploadResultItem(
                    filename=filename,
                    status=status,
                    media=media_out,
                )
            )
        except Exception as e:
            results.append(
                UploadResultItem(
                    filename=filename,
                    status="error",
                    error=str(e),
                )
            )
        finally:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)

    return results


@router.get("/{media_id}/thumbnail")
async def get_thumbnail(media_id: int):
    async with get_db() as db:
        cur = await db.execute("SELECT thumbnail_path FROM media_items WHERE id = ?", (media_id,))
        row = await cur.fetchone()

    if not row or not row["thumbnail_path"]:
        raise HTTPException(status_code=404, detail="Thumbnail not found")

    thumb_path = settings.thumbnail_dir / row["thumbnail_path"]
    if not thumb_path.exists():
        raise HTTPException(status_code=404, detail="Thumbnail file missing on disk")

    return FileResponse(
        thumb_path,
        media_type="image/webp",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.get("/{media_id}/stream")
async def stream_media(media_id: int, request: Request, download: bool = False):
    async with get_db() as db:
        cur = await db.execute("SELECT * FROM media_items WHERE id = ?", (media_id,))
        row = await cur.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Media not found")

    msg, file_size = await telegram_service.get_message_file_info(
        row["telegram_channel_id"], row["telegram_message_id"]
    )
    if not msg:
        raise HTTPException(status_code=404, detail="File not found on Telegram")

    total_size = file_size or row["file_size"]
    range_header = request.headers.get("range")

    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
    }
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{row["filename"]}"'

    if range_header and total_size > 0:
        try:
            unit, rng = range_header.split("=", 1)
            if unit.strip() != "bytes":
                raise ValueError
            start_str, end_str = rng.split("-", 1)
            start = int(start_str) if start_str else 0
            end = int(end_str) if end_str else total_size - 1
            end = min(end, total_size - 1)
            if start > end or start >= total_size:
                raise HTTPException(status_code=416, detail="Range Not Satisfiable")
        except ValueError:
            raise HTTPException(status_code=416, detail="Invalid Range header")

        content_length = end - start + 1
        headers["Content-Range"] = f"bytes {start}-{end}/{total_size}"
        headers["Content-Length"] = str(content_length)

        return StreamingResponse(
            telegram_service.stream_file_range(msg, offset=start, limit=content_length),
            status_code=206,
            media_type=row["mime_type"],
            headers=headers,
        )

    if total_size > 0:
        headers["Content-Length"] = str(total_size)

    return StreamingResponse(
        telegram_service.stream_file_range(msg, offset=0),
        media_type=row["mime_type"],
        headers=headers,
    )


@router.post("/{media_id}/favorite")
async def toggle_favorite(media_id: int):
    async with get_db() as db:
        cur = await db.execute("SELECT is_favorite FROM media_items WHERE id = ?", (media_id,))
        row = await cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Media not found")
        new_val = 0 if row["is_favorite"] else 1
        await db.execute("UPDATE media_items SET is_favorite = ? WHERE id = ?", (new_val, media_id))
        await db.commit()
    return {"id": media_id, "is_favorite": bool(new_val)}


@router.post("/{media_id}/trash")
async def move_to_trash(media_id: int):
    now_iso = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        cur = await db.execute(
            "UPDATE media_items SET is_trashed = 1, trashed_at = ? WHERE id = ?",
            (now_iso, media_id),
        )
        await db.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Media not found")
    return {"id": media_id, "is_trashed": True}


@router.post("/{media_id}/restore")
async def restore_from_trash(media_id: int):
    async with get_db() as db:
        cur = await db.execute(
            "UPDATE media_items SET is_trashed = 0, trashed_at = NULL WHERE id = ?",
            (media_id,),
        )
        await db.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Media not found")
    return {"id": media_id, "is_trashed": False}


@router.delete("/{media_id}")
async def delete_permanently(media_id: int):
    async with get_db() as db:
        cur = await db.execute("SELECT * FROM media_items WHERE id = ?", (media_id,))
        row = await cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Media not found")

        try:
            await telegram_service.delete_message(
                row["telegram_channel_id"], row["telegram_message_id"]
            )
        except Exception:
            # Proceed with local cleanup even if message was already removed on Telegram
            pass

        if row["thumbnail_path"]:
            thumb_abs = settings.thumbnail_dir / row["thumbnail_path"]
            thumb_abs.unlink(missing_ok=True)

        await db.execute("DELETE FROM media_items WHERE id = ?", (media_id,))
        await db.commit()

    return {"id": media_id, "deleted": True}
