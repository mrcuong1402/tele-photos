import asyncio
from pathlib import Path
from typing import AsyncIterator

from telethon import TelegramClient, functions, types
from telethon.errors import FloodWaitError, SessionPasswordNeededError

from app.config import settings
from app.database import get_db


def _normalize_phone(phone: str) -> str:
    """Normalize phone number to E.164 (auto-convert VN 0xxxxxxxxx -> +84xxxxxxxxx)."""
    cleaned = phone.strip().replace(" ", "").replace("-", "")
    if cleaned.startswith("0") and len(cleaned) >= 9:
        return "+84" + cleaned[1:]
    return cleaned


class TelegramStorageService:
    """Manages MTProto connection, rate-limited uploads/downloads, and channel operations."""

    def __init__(self) -> None:
        self.client: TelegramClient | None = None
        self.api_id: int | None = settings.telegram_api_id
        self.api_hash: str = settings.telegram_api_hash
        self.channel_id: int | None = settings.telegram_channel_id
        self.channel_title: str | None = None
        self._semaphore = asyncio.Semaphore(settings.max_concurrent_telegram_ops)
        self._phone_code_hashes: dict[str, str] = {}

    async def load_persisted_settings(self) -> None:
        """Load API credentials and channel selection saved in SQLite if not set in .env."""
        async with get_db() as db:
            cursor = await db.execute("SELECT key, value FROM app_settings")
            rows = await cursor.fetchall()
            kv = {r["key"]: r["value"] for r in rows}

        if not self.api_id and kv.get("telegram_api_id"):
            self.api_id = int(kv["telegram_api_id"])
        if not self.api_hash and kv.get("telegram_api_hash"):
            self.api_hash = kv["telegram_api_hash"]
        if not self.channel_id and kv.get("telegram_channel_id"):
            self.channel_id = int(kv["telegram_channel_id"])
        if kv.get("telegram_channel_title"):
            self.channel_title = kv["telegram_channel_title"]

    async def save_setting(self, key: str, value: str) -> None:
        async with get_db() as db:
            await db.execute(
                "INSERT INTO app_settings (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )
            await db.commit()

    async def configure_credentials(self, api_id: int, api_hash: str) -> None:
        self.api_id = api_id
        self.api_hash = api_hash
        await self.save_setting("telegram_api_id", str(api_id))
        await self.save_setting("telegram_api_hash", api_hash)
        await self.reconnect()

    async def connect_if_configured(self) -> None:
        await self.load_persisted_settings()
        if not self.api_id or not self.api_hash:
            return
        if self.client and self.client.is_connected():
            return
        self.client = TelegramClient(
            str(settings.session_path),
            self.api_id,
            self.api_hash,
        )
        await self.client.connect()

    async def reconnect(self) -> None:
        if self.client:
            await self.client.disconnect()
            self.client = None
        await self.connect_if_configured()

    async def disconnect(self) -> None:
        if self.client and self.client.is_connected():
            await self.client.disconnect()

    async def get_status(self) -> dict:
        configured = bool(self.api_id and self.api_hash)
        connected = bool(self.client and self.client.is_connected())
        authorized = False
        user_name = None
        phone = None

        if connected and self.client:
            authorized = await self.client.is_user_authorized()
            if authorized:
                me = await self.client.get_me()
                if me:
                    user_name = " ".join(
                        p for p in [me.first_name, me.last_name] if p
                    ).strip() or me.username
                    phone = me.phone

        return {
            "configured": configured,
            "connected": connected,
            "authorized": authorized,
            "user_name": user_name,
            "phone": phone,
            "channel_id": self.channel_id,
            "channel_title": self.channel_title,
        }

    async def send_code(self, phone: str) -> str:
        phone = _normalize_phone(phone)
        await self.connect_if_configured()
        if not self.client:
            raise RuntimeError("Telegram API ID and API Hash are not configured.")
        sent = await self.client.send_code_request(phone)
        self._phone_code_hashes[phone] = sent.phone_code_hash
        return sent.phone_code_hash

    async def verify_code(self, phone: str, code: str, password: str | None = None) -> None:
        phone = _normalize_phone(phone)
        if not self.client:
            raise RuntimeError("Telegram client not initialized.")
        phone_code_hash = self._phone_code_hashes.get(phone)
        try:
            await self.client.sign_in(
                phone=phone,
                code=code,
                phone_code_hash=phone_code_hash,
            )
        except SessionPasswordNeededError:
            if not password:
                raise RuntimeError("2FA_REQUIRED")
            await self.client.sign_in(password=password)

    async def list_channels(self) -> list[dict]:
        if not self.client or not await self.client.is_user_authorized():
            raise RuntimeError("Telegram is not authorized.")
        channels: list[dict] = []
        async for dialog in self.client.iter_dialogs():
            if dialog.is_channel:
                channels.append({
                    "id": dialog.id,
                    "title": dialog.title,
                    "is_creator": bool(getattr(dialog.entity, "creator", False)),
                })
        return channels

    async def create_private_channel(self, title: str) -> dict:
        if not self.client or not await self.client.is_user_authorized():
            raise RuntimeError("Telegram is not authorized.")
        result = await self.client(
            functions.channels.CreateChannelRequest(
                title=title,
                about="Personal Cloud Photo & Video Vault",
                broadcast=True,
            )
        )
        chat = result.chats[0]
        # Telethon dialog ID for channels is -100<channel_id>
        full_id = int(f"-100{chat.id}")
        await self.select_channel(full_id, chat.title)
        return {"id": full_id, "title": chat.title}

    async def select_channel(self, channel_id: int, title: str | None = None) -> None:
        self.channel_id = channel_id
        self.channel_title = title
        await self.save_setting("telegram_channel_id", str(channel_id))
        if title:
            await self.save_setting("telegram_channel_title", title)

    async def upload_document(self, file_path: Path, filename: str, caption: str = "") -> tuple[int, int]:
        """Upload a file losslessly as a Document to the configured private channel."""
        if not self.client or not await self.client.is_user_authorized():
            raise RuntimeError("Telegram is not authorized.")
        if not self.channel_id:
            raise RuntimeError("No target Telegram channel selected.")

        async with self._semaphore:
            while True:
                try:
                    msg = await self.client.send_file(
                        self.channel_id,
                        file=str(file_path),
                        caption=caption,
                        force_document=True,
                        attributes=[types.DocumentAttributeFilename(file_name=filename)],
                    )
                    return self.channel_id, msg.id
                except FloodWaitError as e:
                    await asyncio.sleep(e.seconds + 1)

    async def get_message_file_info(self, channel_id: int, message_id: int):
        """Fetch the Telethon message and its document/media size."""
        if not self.client or not await self.client.is_user_authorized():
            raise RuntimeError("Telegram is not authorized.")
        msg = await self.client.get_messages(channel_id, ids=message_id)
        if not msg or not msg.media:
            return None, 0
        size = getattr(msg.file, "size", 0) or 0
        return msg, size

    async def stream_file_range(
        self,
        msg,
        offset: int = 0,
        limit: int | None = None,
        chunk_size: int = 512 * 1024,
    ) -> AsyncIterator[bytes]:
        """Stream bytes from Telegram starting at byte offset."""
        if not self.client:
            raise RuntimeError("Telegram client not initialized.")
        remaining = limit
        async for chunk in self.client.iter_download(
            msg.media,
            offset=offset,
            request_size=chunk_size,
        ):
            if remaining is not None:
                if remaining <= 0:
                    break
                if len(chunk) > remaining:
                    yield chunk[:remaining]
                    break
                remaining -= len(chunk)
            yield chunk

    async def delete_message(self, channel_id: int, message_id: int) -> None:
        if not self.client or not await self.client.is_user_authorized():
            raise RuntimeError("Telegram is not authorized.")
        async with self._semaphore:
            try:
                await self.client.delete_messages(channel_id, [message_id])
            except FloodWaitError as e:
                await asyncio.sleep(e.seconds + 1)
                await self.client.delete_messages(channel_id, [message_id])


telegram_service = TelegramStorageService()
