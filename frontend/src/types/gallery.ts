export interface MediaItem {
  id: number;
  sha256: string;
  filename: string;
  mime_type: string;
  media_type: "photo" | "video";
  file_size: number;
  width: number | null;
  height: number | null;
  duration_sec: number | null;
  taken_at: string;
  uploaded_at: string;
  camera_make: string | null;
  camera_model: string | null;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  telegram_channel_id: number;
  telegram_message_id: number;
  has_thumbnail: boolean;
  is_favorite: boolean;
  is_trashed: boolean;
  trashed_at: string | null;
}

export interface MediaListResponse {
  items: MediaItem[];
  total: number;
  has_more: boolean;
}

export interface Album {
  id: number;
  name: string;
  description: string;
  cover_media_id: number | null;
  item_count: number;
  created_at: string;
  updated_at: string;
}

export interface TelegramAuthStatus {
  configured: boolean;
  connected: boolean;
  authorized: boolean;
  user_name: string | null;
  phone: string | null;
  channel_id: number | null;
  channel_title: string | null;
}

export interface TelegramChannel {
  id: number;
  title: string;
  is_creator: boolean;
}

export interface UploadResultItem {
  filename: string;
  status: "uploaded" | "duplicate" | "error";
  media: MediaItem | null;
  error: string | null;
}

export interface SyncStatus {
  enabled: boolean;
  running: boolean;
  inbox_dir: string;
  poll_interval_sec: number;
  delete_after_upload: boolean;
  last_scan_at: string | null;
  total_synced: number;
  last_error: string | null;
}
