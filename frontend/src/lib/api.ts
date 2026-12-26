import type {
  Album,
  MediaListResponse,
  SyncStatus,
  TelegramAuthStatus,
  TelegramChannel,
  UploadResultItem,
} from "@/types/gallery";

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.detail || msg;
    } catch {
      if (res.status === 500) {
        msg = "Lỗi kết nối Backend (HTTP 500). Hãy đảm bảo Backend đang chạy ở cổng 8000.";
      }
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getAuthStatus: () => apiFetch<TelegramAuthStatus>("/api/auth/status"),

  setCredentials: (api_id: number, api_hash: string) =>
    apiFetch<{ ok: boolean }>("/api/auth/credentials", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_id, api_hash }),
    }),

  sendCode: (phone: string) =>
    apiFetch<{ ok: boolean }>("/api/auth/send-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    }),

  verifyCode: (phone: string, code: string, password?: string) =>
    apiFetch<{ ok: boolean }>("/api/auth/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code, password: password || null }),
    }),

  listChannels: () => apiFetch<{ channels: TelegramChannel[] }>("/api/auth/channels"),

  createChannel: (title: string) =>
    apiFetch<{ id: number; title: string }>("/api/auth/channels/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }),

  selectChannel: (channel_id: number, title?: string) =>
    apiFetch<{ ok: boolean }>("/api/auth/channels/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel_id, title }),
    }),

  backupDatabase: () =>
    apiFetch<{ ok: boolean; channel_id: number; message_id: number }>("/api/auth/backup-db", {
      method: "POST",
    }),

  listMedia: (params: {
    filter?: string;
    album_id?: number | null;
    q?: string;
    limit?: number;
    offset?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.filter) sp.set("filter", params.filter);
    if (params.album_id != null) sp.set("album_id", String(params.album_id));
    if (params.q) sp.set("q", params.q);
    if (params.limit != null) sp.set("limit", String(params.limit));
    if (params.offset != null) sp.set("offset", String(params.offset));
    return apiFetch<MediaListResponse>(`/api/media?${sp.toString()}`);
  },

  uploadFiles: async (files: File[]): Promise<UploadResultItem[]> => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));
    return apiFetch<UploadResultItem[]>("/api/media/upload", {
      method: "POST",
      body: formData,
    });
  },

  toggleFavorite: (id: number) =>
    apiFetch<{ id: number; is_favorite: boolean }>(`/api/media/${id}/favorite`, {
      method: "POST",
    }),

  moveToTrash: (id: number) =>
    apiFetch<{ id: number; is_trashed: boolean }>(`/api/media/${id}/trash`, {
      method: "POST",
    }),

  restoreFromTrash: (id: number) =>
    apiFetch<{ id: number; is_trashed: boolean }>(`/api/media/${id}/restore`, {
      method: "POST",
    }),

  deletePermanently: (id: number) =>
    apiFetch<{ id: number; deleted: boolean }>(`/api/media/${id}`, {
      method: "DELETE",
    }),

  listAlbums: () => apiFetch<Album[]>("/api/albums"),

  createAlbum: (name: string, description = "") =>
    apiFetch<Album>("/api/albums", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    }),

  deleteAlbum: (id: number) =>
    apiFetch<{ id: number; deleted: boolean }>(`/api/albums/${id}`, {
      method: "DELETE",
    }),

  addItemsToAlbum: (albumId: number, mediaIds: number[]) =>
    apiFetch<{ ok: boolean }>(`/api/albums/${albumId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ media_ids: mediaIds }),
    }),

  getSyncStatus: () => apiFetch<SyncStatus>("/api/sync/status"),

  setSyncFolder: (folder_path: string) =>
    apiFetch<{ ok: boolean; inbox_dir: string; status: SyncStatus }>("/api/sync/folder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder_path }),
    }),

  browseFolders: (path?: string) => {
    const q = path != null ? `?path=${encodeURIComponent(path)}` : "";
    return apiFetch<{
      current: string;
      parent: string | null;
      folders: { name: string; path: string }[];
    }>(`/api/sync/browse${q}`);
  },

  triggerSyncScan: () =>
    apiFetch<{
      ok: boolean;
      stats: { uploaded: number; duplicate: number; skipped: number; errors: number };
      status: SyncStatus;
    }>("/api/sync/scan", { method: "POST" }),
};
