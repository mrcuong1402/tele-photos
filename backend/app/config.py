from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env."""

    telegram_api_id: int | None = None
    telegram_api_hash: str = ""
    telegram_session_name: str = "gallery_session"
    telegram_channel_id: int | None = None

    data_dir: Path = Path("./data")
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Rate-limit & processing tuning
    max_concurrent_telegram_ops: int = 2
    thumbnail_max_size: int = 480
    thumbnail_quality: int = 80
    trash_retention_days: int = 30

    # Auto-Sync Folder Watcher (for Syncthing / FolderSync)
    sync_enabled: bool = True
    sync_poll_interval_sec: int = 5
    sync_delete_after_upload: bool = False

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def db_path(self) -> Path:
        return self.data_dir / "gallery.db"

    @property
    def thumbnail_dir(self) -> Path:
        return self.data_dir / "thumbnails"

    @property
    def session_path(self) -> Path:
        return self.data_dir / self.telegram_session_name

    @property
    def temp_dir(self) -> Path:
        return self.data_dir / "tmp"

    @property
    def sync_inbox_dir(self) -> Path:
        return self.data_dir / "sync_inbox"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.thumbnail_dir.mkdir(parents=True, exist_ok=True)
        self.temp_dir.mkdir(parents=True, exist_ok=True)
        self.sync_inbox_dir.mkdir(parents=True, exist_ok=True)


settings = Settings()
