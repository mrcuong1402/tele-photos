from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from app.database import get_db
from app.models import AlbumCreate, AlbumItemsModify, AlbumOut

router = APIRouter(prefix="/api/albums", tags=["albums"])


@router.get("", response_model=list[AlbumOut])
async def list_albums():
    async with get_db() as db:
        cur = await db.execute(
            """
            SELECT a.*, COUNT(m.id) AS item_count,
                   COALESCE(a.cover_media_id, MAX(m.id)) AS resolved_cover_id
            FROM albums a
            LEFT JOIN album_items ai ON ai.album_id = a.id
            LEFT JOIN media_items m ON m.id = ai.media_id AND m.is_trashed = 0
            GROUP BY a.id
            ORDER BY a.updated_at DESC
            """
        )
        rows = await cur.fetchall()

    return [
        AlbumOut(
            id=r["id"],
            name=r["name"],
            description=r["description"] or "",
            cover_media_id=r["resolved_cover_id"],
            item_count=r["item_count"],
            created_at=r["created_at"],
            updated_at=r["updated_at"],
        )
        for r in rows
    ]


@router.post("", response_model=AlbumOut)
async def create_album(payload: AlbumCreate):
    now_iso = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        cur = await db.execute(
            """
            INSERT INTO albums (name, description, created_at, updated_at)
            VALUES (?, ?, ?, ?)
            """,
            (payload.name.strip(), payload.description.strip(), now_iso, now_iso),
        )
        await db.commit()
        album_id = cur.lastrowid

    return AlbumOut(
        id=album_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        cover_media_id=None,
        item_count=0,
        created_at=now_iso,
        updated_at=now_iso,
    )


@router.delete("/{album_id}")
async def delete_album(album_id: int):
    async with get_db() as db:
        cur = await db.execute("DELETE FROM albums WHERE id = ?", (album_id,))
        await db.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Album not found")
    return {"id": album_id, "deleted": True}


@router.post("/{album_id}/items")
async def add_items_to_album(album_id: int, payload: AlbumItemsModify):
    now_iso = datetime.now(timezone.utc).isoformat()
    async with get_db() as db:
        cur = await db.execute("SELECT id FROM albums WHERE id = ?", (album_id,))
        if not await cur.fetchone():
            raise HTTPException(status_code=404, detail="Album not found")

        for mid in payload.media_ids:
            await db.execute(
                "INSERT OR IGNORE INTO album_items (album_id, media_id, added_at) VALUES (?, ?, ?)",
                (album_id, mid, now_iso),
            )
        await db.execute("UPDATE albums SET updated_at = ? WHERE id = ?", (now_iso, album_id))
        await db.commit()
    return {"ok": True}


@router.delete("/{album_id}/items")
async def remove_items_from_album(album_id: int, payload: AlbumItemsModify):
    async with get_db() as db:
        for mid in payload.media_ids:
            await db.execute(
                "DELETE FROM album_items WHERE album_id = ? AND media_id = ?",
                (album_id, mid),
            )
        await db.commit()
    return {"ok": True}
