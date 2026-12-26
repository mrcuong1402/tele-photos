from fastapi import APIRouter

from app.services.folder_watcher import folder_watcher

router = APIRouter(prefix="/api/sync", tags=["sync"])


@router.get("/status")
async def get_sync_status():
    return folder_watcher.get_status()


@router.post("/scan")
async def trigger_sync_scan():
    stats = await folder_watcher.scan_once()
    return {"ok": True, "stats": stats, "status": folder_watcher.get_status()}
