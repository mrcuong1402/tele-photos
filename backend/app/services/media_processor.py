import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import ExifTags, Image, ImageOps
from pillow_heif import register_heif_opener

from app.config import settings

register_heif_opener()

IMAGE_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".bmp", ".tiff", ".tif", ".gif"
}
VIDEO_EXTENSIONS = {
    ".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v", ".3gp"
}


def compute_sha256(file_path: Path, chunk_size: int = 1024 * 1024) -> str:
    """Compute SHA-256 hex digest of a file."""
    h = hashlib.sha256()
    with file_path.open("rb") as f:
        while chunk := f.read(chunk_size):
            h.update(chunk)
    return h.hexdigest()


def detect_media_type(filename: str, mime_type: str | None = None) -> str:
    """Return 'photo' or 'video' based on MIME type or extension."""
    if mime_type:
        if mime_type.startswith("video/"):
            return "video"
        if mime_type.startswith("image/"):
            return "photo"
    ext = Path(filename).suffix.lower()
    if ext in VIDEO_EXTENSIONS:
        return "video"
    return "photo"


def _dms_to_decimal(dms: Any, ref: str | None) -> float | None:
    """Convert EXIF GPS (deg, min, sec) tuple to decimal degrees."""
    try:
        deg = float(dms[0])
        minute = float(dms[1])
        sec = float(dms[2])
        val = deg + minute / 60.0 + sec / 3600.0
        if ref in ("S", "W"):
            val = -val
        return round(val, 6)
    except Exception:
        return None


def _parse_exif_datetime(raw: str | None) -> str | None:
    """Parse EXIF 'YYYY:MM:DD HH:MM:SS' into ISO-8601 UTC string."""
    if not raw or not isinstance(raw, str):
        return None
    raw = raw.strip().strip("\x00")
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d"):
        try:
            dt = datetime.strptime(raw, fmt).replace(tzinfo=timezone.utc)
            return dt.isoformat()
        except ValueError:
            continue
    return None


def process_photo(src_path: Path, thumb_path: Path) -> dict[str, Any]:
    """Extract EXIF metadata and generate a WebP thumbnail for a photo."""
    meta: dict[str, Any] = {
        "width": None,
        "height": None,
        "duration_sec": None,
        "taken_at": None,
        "camera_make": None,
        "camera_model": None,
        "latitude": None,
        "longitude": None,
    }

    with Image.open(src_path) as img:
        exif = img.getexif()
        if exif:
            tag_map = {ExifTags.TAGS.get(k, k): v for k, v in exif.items()}
            meta["camera_make"] = str(tag_map.get("Make", "")).strip() or None
            meta["camera_model"] = str(tag_map.get("Model", "")).strip() or None

            # Check ExifIFD (0x8769) for DateTimeOriginal
            exif_ifd = exif.get_ifd(0x8769) if hasattr(exif, "get_ifd") else {}
            dt_raw = None
            if exif_ifd:
                ifd_map = {ExifTags.TAGS.get(k, k): v for k, v in exif_ifd.items()}
                dt_raw = ifd_map.get("DateTimeOriginal") or ifd_map.get("DateTimeDigitized")
            if not dt_raw:
                dt_raw = tag_map.get("DateTime")
            meta["taken_at"] = _parse_exif_datetime(dt_raw)

            # Check GPSInfo (0x8825)
            gps_ifd = exif.get_ifd(0x8825) if hasattr(exif, "get_ifd") else {}
            if gps_ifd:
                gps_map = {ExifTags.GPSTAGS.get(k, k): v for k, v in gps_ifd.items()}
                lat = _dms_to_decimal(gps_map.get("GPSLatitude"), gps_map.get("GPSLatitudeRef"))
                lon = _dms_to_decimal(gps_map.get("GPSLongitude"), gps_map.get("GPSLongitudeRef"))
                if lat is not None and lon is not None:
                    meta["latitude"] = lat
                    meta["longitude"] = lon

        # Apply EXIF orientation before reading dimensions and generating thumbnail
        transposed = ImageOps.exif_transpose(img)
        meta["width"], meta["height"] = transposed.size

        if transposed.mode not in ("RGB", "RGBA"):
            transposed = transposed.convert("RGB")

        transposed.thumbnail(
            (settings.thumbnail_max_size, settings.thumbnail_max_size),
            Image.Resampling.LANCZOS,
        )
        thumb_path.parent.mkdir(parents=True, exist_ok=True)
        transposed.save(thumb_path, format="WEBP", quality=settings.thumbnail_quality)

    if not meta["taken_at"]:
        mtime = datetime.fromtimestamp(src_path.stat().st_mtime, tz=timezone.utc)
        meta["taken_at"] = mtime.isoformat()

    return meta


def process_video(src_path: Path, thumb_path: Path) -> dict[str, Any]:
    """Extract video metadata via ffprobe and generate a WebP thumbnail via ffmpeg."""
    meta: dict[str, Any] = {
        "width": None,
        "height": None,
        "duration_sec": None,
        "taken_at": None,
        "camera_make": None,
        "camera_model": None,
        "latitude": None,
        "longitude": None,
    }

    try:
        probe_cmd = [
            "ffprobe",
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            str(src_path),
        ]
        res = subprocess.run(probe_cmd, capture_output=True, text=True, timeout=30)
        if res.returncode == 0 and res.stdout:
            data = json.loads(res.stdout)
            fmt = data.get("format", {})
            if fmt.get("duration"):
                meta["duration_sec"] = round(float(fmt["duration"]), 2)
            tags = fmt.get("tags", {})
            creation = tags.get("creation_time")
            if creation:
                try:
                    meta["taken_at"] = datetime.fromisoformat(
                        creation.replace("Z", "+00:00")
                    ).isoformat()
                except ValueError:
                    pass

            for stream in data.get("streams", []):
                if stream.get("codec_type") == "video":
                    meta["width"] = stream.get("width")
                    meta["height"] = stream.get("height")
                    break
    except Exception:
        pass

    # Generate thumbnail frame via ffmpeg
    thumb_path.parent.mkdir(parents=True, exist_ok=True)
    seek_time = "00:00:01" if (meta["duration_sec"] or 0) >= 2 else "00:00:00"
    try:
        ffmpeg_cmd = [
            "ffmpeg",
            "-y",
            "-ss", seek_time,
            "-i", str(src_path),
            "-vframes", "1",
            "-vf", f"scale='min({settings.thumbnail_max_size},iw)':-2",
            "-c:v", "libwebp",
            "-quality", str(settings.thumbnail_quality),
            str(thumb_path),
        ]
        subprocess.run(ffmpeg_cmd, capture_output=True, timeout=30)
    except Exception:
        pass

    if not meta["taken_at"]:
        mtime = datetime.fromtimestamp(src_path.stat().st_mtime, tz=timezone.utc)
        meta["taken_at"] = mtime.isoformat()

    return meta
