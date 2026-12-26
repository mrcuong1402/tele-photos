import aiosqlite
from contextlib import asynccontextmanager
from typing import AsyncIterator

from app.config import settings


SCHEMA_SQL = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sha256 TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK(media_type IN ('photo', 'video')),
    file_size INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    duration_sec REAL,
    taken_at TEXT NOT NULL,
    uploaded_at TEXT NOT NULL,
    camera_make TEXT,
    camera_model TEXT,
    latitude REAL,
    longitude REAL,
    location_name TEXT,
    telegram_channel_id INTEGER NOT NULL,
    telegram_message_id INTEGER NOT NULL,
    thumbnail_path TEXT,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    is_trashed INTEGER NOT NULL DEFAULT 0,
    trashed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_media_taken_at ON media_items(is_trashed, taken_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_favorite ON media_items(is_trashed, is_favorite, taken_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_type ON media_items(is_trashed, media_type, taken_at DESC);

CREATE TABLE IF NOT EXISTS albums (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    cover_media_id INTEGER REFERENCES media_items(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS album_items (
    album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
    media_id INTEGER NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL,
    PRIMARY KEY (album_id, media_id)
);
"""


async def init_db(db_path: str | None = None) -> None:
    """Initialize SQLite schema and pragmas."""
    path = db_path or str(settings.db_path)
    async with aiosqlite.connect(path) as db:
        await db.executescript(SCHEMA_SQL)
        await db.commit()


@asynccontextmanager
async def get_db(db_path: str | None = None) -> AsyncIterator[aiosqlite.Connection]:
    """Yield an async SQLite connection with row_factory set to Row."""
    path = db_path or str(settings.db_path)
    conn = await aiosqlite.connect(path)
    conn.row_factory = aiosqlite.Row
    await conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
    finally:
        await conn.close()
