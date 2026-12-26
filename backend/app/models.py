from pydantic import BaseModel, Field


class MediaItemOut(BaseModel):
    id: int
    sha256: str
    filename: str
    mime_type: str
    media_type: str
    file_size: int
    width: int | None = None
    height: int | None = None
    duration_sec: float | None = None
    taken_at: str
    uploaded_at: str
    camera_make: str | None = None
    camera_model: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    location_name: str | None = None
    telegram_channel_id: int
    telegram_message_id: int
    has_thumbnail: bool = False
    is_favorite: bool = False
    is_trashed: bool = False
    trashed_at: str | None = None


class MediaListResponse(BaseModel):
    items: list[MediaItemOut]
    total: int
    has_more: bool


class UploadResultItem(BaseModel):
    filename: str
    status: str  # "uploaded", "duplicate", "error"
    media: MediaItemOut | None = None
    error: str | None = None


class AlbumCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class AlbumOut(BaseModel):
    id: int
    name: str
    description: str
    cover_media_id: int | None = None
    item_count: int = 0
    created_at: str
    updated_at: str


class AlbumItemsModify(BaseModel):
    media_ids: list[int]


class TelegramAuthStatus(BaseModel):
    configured: bool
    connected: bool
    authorized: bool
    user_name: str | None = None
    phone: str | None = None
    channel_id: int | None = None
    channel_title: str | None = None


class TelegramCredentialsIn(BaseModel):
    api_id: int
    api_hash: str = Field(..., min_length=10)


class SendCodeIn(BaseModel):
    phone: str = Field(..., min_length=6)


class VerifyCodeIn(BaseModel):
    phone: str
    code: str
    password: str | None = None


class SelectChannelIn(BaseModel):
    channel_id: int
    title: str | None = None


class CreateChannelIn(BaseModel):
    title: str = Field(default="Gallery Cloud Vault", min_length=1, max_length=100)
