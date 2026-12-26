"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Cloud,
  Film,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Album, MediaItem, TelegramAuthStatus } from "@/types/gallery";
import { TelegramSetupModal } from "@/components/TelegramSetupModal";
import { LightboxModal } from "@/components/LightboxModal";
import { MediaContextMenu } from "@/components/MediaContextMenu";

type NavFilter = "all" | "photos" | "videos" | "favorites" | "trash";

function groupByDate(items: MediaItem[]): { dateLabel: string; items: MediaItem[] }[] {
  const groups = new Map<string, MediaItem[]>();
  const formatter = new Intl.DateTimeFormat("vi-VN", {
    weekday: "short",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  for (const item of items) {
    const d = new Date(item.taken_at);
    const label = isNaN(d.getTime()) ? "Không rõ ngày" : formatter.format(d);
    const list = groups.get(label) || [];
    list.push(item);
    groups.set(label, list);
  }
  return Array.from(groups.entries()).map(([dateLabel, list]) => ({
    dateLabel,
    items: list,
  }));
}

export default function GalleryPage() {
  const [authStatus, setAuthStatus] = useState<TelegramAuthStatus | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const [filter, setFilter] = useState<NavFilter>("all");
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [albums, setAlbums] = useState<Album[]>([]);
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState("");

  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    item: MediaItem;
    x: number;
    y: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await api.getAuthStatus();
      setAuthStatus(s);
    } catch {
      // backend might still be starting
    }
  }, []);

  const refreshAlbums = useCallback(async () => {
    try {
      const data = await api.listAlbums();
      setAlbums(data);
    } catch {
      // ignore
    }
  }, []);

  const refreshMedia = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listMedia({
        filter,
        album_id: selectedAlbumId,
        q: searchQuery.trim() || undefined,
        limit: 200,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [filter, selectedAlbumId, searchQuery]);

  useEffect(() => {
    refreshStatus();
    refreshAlbums();
  }, [refreshStatus, refreshAlbums]);

  useEffect(() => {
    const t = setTimeout(() => {
      refreshMedia();
    }, 180);
    return () => clearTimeout(t);
  }, [refreshMedia]);

  const grouped = useMemo(() => groupByDate(items), [items]);

  async function handleFilesUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    if (!authStatus?.authorized || !authStatus?.channel_id) {
      setSetupOpen(true);
      return;
    }

    const files = Array.from(fileList);
    setUploading(true);
    setUploadNotice(`Đang xử lý & tải ${files.length} file lên Telegram...`);
    try {
      const results = await api.uploadFiles(files);
      const uploaded = results.filter((r) => r.status === "uploaded").length;
      const dup = results.filter((r) => r.status === "duplicate").length;
      const err = results.filter((r) => r.status === "error").length;
      setUploadNotice(
        `Hoàn tất: ${uploaded} đã tải lên, ${dup} trùng lặp${err ? `, ${err} lỗi` : ""}.`
      );
      await refreshMedia();
    } catch (e: unknown) {
      setUploadNotice(e instanceof Error ? e.message : "Upload thất bại");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setTimeout(() => setUploadNotice(null), 5000);
    }
  }

  async function handleCreateAlbum(e: React.FormEvent) {
    e.preventDefault();
    if (!newAlbumName.trim()) return;
    await api.createAlbum(newAlbumName.trim());
    setNewAlbumName("");
    setCreatingAlbum(false);
    await refreshAlbums();
  }

  async function handleToggleFavorite(item: MediaItem) {
    const res = await api.toggleFavorite(item.id);
    setItems((prev) =>
      prev.map((m) => (m.id === item.id ? { ...m, is_favorite: res.is_favorite } : m))
    );
  }

  async function handleTrash(item: MediaItem) {
    await api.moveToTrash(item.id);
    setActiveIndex(null);
    await refreshMedia();
  }

  async function handleRestore(item: MediaItem) {
    await api.restoreFromTrash(item.id);
    setActiveIndex(null);
    await refreshMedia();
  }

  async function handleDeletePermanent(item: MediaItem) {
    await api.deletePermanently(item.id);
    setActiveIndex(null);
    await refreshMedia();
  }

  async function handleAddToAlbum(albumId: number, mediaId: number) {
    await api.addItemsToAlbum(albumId, [mediaId]);
    await refreshAlbums();
  }

  const activeItem = activeIndex !== null ? items[activeIndex] ?? null : null;

  return (
    <div
      className="flex h-screen overflow-hidden bg-[#0b0d10] text-zinc-100"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        handleFilesUpload(e.dataTransfer.files);
      }}
    >
      {/* Drag & drop overlay */}
      {dragActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/70 border-4 border-dashed border-sky-400 backdrop-blur-sm pointer-events-none">
          <div className="text-center">
            <Upload className="mx-auto h-12 w-12 text-sky-300 mb-3" />
            <p className="text-xl font-semibold text-white">Thả ảnh hoặc video để tải lên Telegram</p>
            <p className="text-sm text-sky-200 mt-1">Giữ nguyên chất lượng gốc & EXIF</p>
          </div>
        </div>
      )}

      {/* Left Sidebar */}
      <aside className="hidden md:flex w-64 flex-col border-r border-white/10 bg-[#101318] p-4">
        <div className="flex items-center gap-2.5 px-2 mb-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 shadow-lg shadow-sky-500/20">
            <Cloud className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white">TelePhotos</h1>
            <p className="text-[11px] text-zinc-400">Personal Cloud</p>
          </div>
        </div>

        <nav className="space-y-1">
          {[
            { id: "all" as const, label: "Ảnh & Video", icon: ImageIcon },
            { id: "photos" as const, label: "Chỉ ảnh", icon: ImageIcon },
            { id: "videos" as const, label: "Video", icon: Film },
            { id: "favorites" as const, label: "Yêu thích", icon: Heart },
            { id: "trash" as const, label: "Thùng rác", icon: Trash2 },
          ].map((nav) => {
            const Icon = nav.icon;
            const active = selectedAlbumId === null && filter === nav.id;
            return (
              <button
                key={nav.id}
                onClick={() => {
                  setSelectedAlbumId(null);
                  setFilter(nav.id);
                }}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-sky-500/15 text-sky-300"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {nav.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-6 pt-4 border-t border-white/10 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Albums
            </span>
            <button
              onClick={() => setCreatingAlbum((v) => !v)}
              className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              title="Tạo album"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {creatingAlbum && (
            <form onSubmit={handleCreateAlbum} className="mb-2 px-1 flex gap-1">
              <input
                type="text"
                value={newAlbumName}
                onChange={(e) => setNewAlbumName(e.target.value)}
                placeholder="Tên album..."
                className="flex-1 min-w-0 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                className="rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Tạo
              </button>
            </form>
          )}

          <div className="space-y-1">
            {albums.map((alb) => (
              <button
                key={alb.id}
                onClick={() => {
                  setFilter("all");
                  setSelectedAlbumId(alb.id);
                }}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-sm transition ${
                  selectedAlbumId === alb.id
                    ? "bg-sky-500/15 text-sky-300"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <FolderOpen className="h-4 w-4 shrink-0" />
                  <span className="truncate">{alb.name}</span>
                </span>
                <span className="text-xs text-zinc-500">{alb.item_count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Telegram Connection Card */}
        <button
          onClick={() => setSetupOpen(true)}
          className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left hover:bg-white/[0.06] transition"
        >
          <Settings className="h-4 w-4 text-zinc-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-white truncate">
              {authStatus?.authorized ? authStatus.user_name || "Đã kết nối" : "Chưa kết nối Telegram"}
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              {authStatus?.channel_title || (authStatus?.channel_id ? `Channel ${authStatus.channel_id}` : "Nhấn để cấu hình")}
            </div>
          </div>
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              authStatus?.authorized && authStatus?.channel_id ? "bg-emerald-400" : "bg-amber-400"
            }`}
          />
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0b0d10]/80 px-5 py-3 backdrop-blur-md">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên file, thiết bị chụp, ngày (vd: 2026)..."
              className="w-full rounded-full border border-white/10 bg-[#15181e] py-2 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setSetupOpen(true)}
              className="md:hidden rounded-lg border border-white/10 p-2 text-zinc-300 hover:bg-white/10"
            >
              <Settings className="h-5 w-5" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,.heic,.heif"
              className="hidden"
              onChange={(e) => handleFilesUpload(e.target.files)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-sky-600/20 hover:bg-sky-500 disabled:opacity-50 transition"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>Tải lên</span>
            </button>
          </div>
        </header>

        {uploadNotice && (
          <div className="bg-sky-500/15 border-b border-sky-500/30 px-5 py-2 text-xs text-sky-200">
            {uploadNotice}
          </div>
        )}

        {/* Timeline Grid */}
        <main className="flex-1 overflow-y-auto p-5">
          {!authStatus?.authorized && !loading && (
            <div className="mb-6 flex items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div>
                <h2 className="text-sm font-semibold text-amber-200">
                  Kết nối Telegram để bắt đầu lưu trữ
                </h2>
                <p className="text-xs text-amber-200/80 mt-0.5">
                  Nhập API ID / API Hash từ my.telegram.org và chọn Private Channel làm kho lưu trữ.
                </p>
              </div>
              <button
                onClick={() => setSetupOpen(true)}
                className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-black hover:bg-amber-400"
              >
                Thiết lập ngay
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex h-64 items-center justify-center text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin mr-2" /> Đang tải thư viện...
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-80 flex-col items-center justify-center text-center text-zinc-500">
              <ImageIcon className="h-12 w-12 mb-3 opacity-40" />
              <p className="text-base font-medium text-zinc-300">Chưa có ảnh hoặc video nào</p>
              <p className="text-sm mt-1">
                Kéo thả file vào đây hoặc nhấn nút <strong>Tải lên</strong> ở góc trên.
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="text-xs text-zinc-500">Hiển thị {items.length} / {total} mục</div>
              {grouped.map((group) => (
                <section key={group.dateLabel}>
                  <h2 className="sticky top-0 z-10 mb-3 bg-[#0b0d10]/90 py-1.5 text-sm font-semibold text-zinc-200 backdrop-blur-sm">
                    {group.dateLabel}
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                    {group.items.map((item) => {
                      const idx = items.findIndex((x) => x.id === item.id);
                      return (
                        <div
                          key={item.id}
                          onClick={() => setActiveIndex(idx)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({ item, x: e.clientX, y: e.clientY });
                          }}
                          className="group relative aspect-square cursor-pointer overflow-hidden rounded-lg bg-[#15181e]"
                        >
                          {item.has_thumbnail ? (
                            <img
                              src={`/api/media/${item.id}/thumbnail`}
                              alt={item.filename}
                              loading="lazy"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-600">
                              <ImageIcon className="h-8 w-8" />
                            </div>
                          )}

                          {/* Video duration badge */}
                          {item.media_type === "video" && (
                            <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
                              <Film className="h-3 w-3" />
                              {item.duration_sec
                                ? `${Math.floor(item.duration_sec / 60)}:${String(
                                    Math.floor(item.duration_sec % 60)
                                  ).padStart(2, "0")}`
                                : "Video"}
                            </div>
                          )}

                          {/* Favorite badge */}
                          {item.is_favorite && (
                            <div className="absolute left-2 bottom-2 rounded-full bg-black/50 p-1">
                              <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                            </div>
                          )}

                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition" />
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </main>
      </div>

      <TelegramSetupModal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        status={authStatus}
        onUpdated={refreshStatus}
      />

      <LightboxModal
        item={activeItem}
        hasPrev={activeIndex !== null && activeIndex > 0}
        hasNext={activeIndex !== null && activeIndex < items.length - 1}
        albums={albums}
        onClose={() => setActiveIndex(null)}
        onPrev={() => setActiveIndex((i) => (i !== null && i > 0 ? i - 1 : i))}
        onNext={() => setActiveIndex((i) => (i !== null && i < items.length - 1 ? i + 1 : i))}
        onToggleFavorite={handleToggleFavorite}
        onTrash={handleTrash}
        onRestore={handleRestore}
        onDeletePermanent={handleDeletePermanent}
        onAddToAlbum={handleAddToAlbum}
      />

      {contextMenu && (
        <MediaContextMenu
          item={contextMenu.item}
          x={contextMenu.x}
          y={contextMenu.y}
          albums={albums}
          onClose={() => setContextMenu(null)}
          onOpen={(it) => {
            const idx = items.findIndex((x) => x.id === it.id);
            if (idx !== -1) setActiveIndex(idx);
          }}
          onToggleFavorite={handleToggleFavorite}
          onAddToAlbum={handleAddToAlbum}
          onTrash={handleTrash}
          onRestore={handleRestore}
          onDeletePermanent={handleDeletePermanent}
        />
      )}
    </div>
  );
}
