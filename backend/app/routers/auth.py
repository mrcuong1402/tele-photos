from fastapi import APIRouter, HTTPException

from app.config import settings
from app.models import (
    CreateChannelIn,
    SelectChannelIn,
    SendCodeIn,
    TelegramAuthStatus,
    TelegramCredentialsIn,
    VerifyCodeIn,
)
from app.services.telegram_client import telegram_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status", response_model=TelegramAuthStatus)
async def auth_status():
    return await telegram_service.get_status()


@router.post("/credentials")
async def set_credentials(payload: TelegramCredentialsIn):
    try:
        await telegram_service.configure_credentials(payload.api_id, payload.api_hash)
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/send-code")
async def send_code(payload: SendCodeIn):
    try:
        await telegram_service.send_code(payload.phone)
        return {"ok": True, "message": "Verification code sent to Telegram."}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/verify-code")
async def verify_code(payload: VerifyCodeIn):
    try:
        await telegram_service.verify_code(payload.phone, payload.code, payload.password)
        return {"ok": True}
    except RuntimeError as e:
        if str(e) == "2FA_REQUIRED":
            raise HTTPException(status_code=401, detail="2FA_REQUIRED")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/channels")
async def list_channels():
    try:
        channels = await telegram_service.list_channels()
        return {"channels": channels}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/channels/create")
async def create_channel(payload: CreateChannelIn):
    try:
        ch = await telegram_service.create_private_channel(payload.title)
        return ch
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/channels/select")
async def select_channel(payload: SelectChannelIn):
    try:
        await telegram_service.select_channel(payload.channel_id, payload.title)
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/backup-db")
async def backup_database():
    """Upload a snapshot of gallery.db to the configured Telegram channel."""
    if not settings.db_path.exists():
        raise HTTPException(status_code=404, detail="Database file not found.")
    try:
        channel_id, msg_id = await telegram_service.upload_document(
            settings.db_path,
            filename="gallery_backup.db",
            caption="[Gallery Cloud] Automated Metadata DB Backup",
        )
        return {"ok": True, "channel_id": channel_id, "message_id": msg_id}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
