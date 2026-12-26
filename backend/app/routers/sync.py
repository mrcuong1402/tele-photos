import os
import string
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.services.folder_watcher import folder_watcher

router = APIRouter(prefix="/api/sync", tags=["sync"])


class SyncFolderIn(BaseModel):
    folder_path: str = Field(..., min_length=1)


@router.get("/status")
async def get_sync_status():
    return folder_watcher.get_status()


@router.post("/folder")
async def set_sync_folder(payload: SyncFolderIn):
    try:
        resolved = await folder_watcher.set_inbox_dir(payload.folder_path)
        return {"ok": True, "inbox_dir": str(resolved), "status": folder_watcher.get_status()}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/browse")
async def browse_folders(path: str | None = Query(None)):
    """List subdirectories (or drives on Windows) to help pick a sync folder in UI."""
    if not path:
        if os.name == "nt":
            drives = [
                f"{letter}:\\"
                for letter in string.ascii_uppercase
                if Path(f"{letter}:\\").exists()
            ]
            return {
                "current": "",
                "parent": None,
                "folders": [{"name": d, "path": d} for d in drives],
            }
        target = Path("/")
    else:
        target = Path(path).expanduser()

    if not target.exists() or not target.is_dir():
        raise HTTPException(status_code=400, detail="Directory does not exist.")

    resolved = target.resolve()
    parent = str(resolved.parent) if resolved.parent != resolved else ("" if os.name == "nt" else None)

    folders = []
    try:
        for entry in sorted(resolved.iterdir(), key=lambda p: p.name.lower()):
            if entry.is_dir() and not entry.name.startswith("."):
                folders.append({"name": entry.name, "path": str(entry)})
    except PermissionError:
        pass

    return {
        "current": str(resolved),
        "parent": parent,
        "folders": folders,
    }


@router.post("/scan")
async def trigger_sync_scan():
    stats = await folder_watcher.scan_once()
    return {"ok": True, "stats": stats, "status": folder_watcher.get_status()}
