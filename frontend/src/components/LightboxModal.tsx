"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderPlus,
  Heart,
  Info,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { Album, MediaItem } from "@/types/gallery";

interface Props {
  item: MediaItem | null;
  hasPrev: boolean;
  hasNext: boolean;
  albums: Album[];
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (item: MediaItem) => void;
  onTrash: (item: MediaItem) => void;
  onRestore: (item: MediaItem) => void;
  onDeletePermanent: (item: MediaItem) => void;
  onAddToAlbum: (albumId: number, mediaId: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function LightboxModal({
  item,
  hasPrev,
  hasNext,
  albums,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onTrash,
  onRestore,
  onDeletePermanent,
  onAddToAlbum,
}: Props) {
  const [showInfo, setShowInfo] = useState(false);
  const [showAlbumPicker, setShowAlbumPicker] = useState(false);

  useEffect(() => {
    if (!item) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && hasPrev) onPrev();
      if (e.key === "ArrowRight" && hasNext) onNext();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, hasPrev, hasNext, onClose, onPrev, onNext]);

  if (!item) return null;

  const streamUrl = `/api/media/${item.id}/stream`;
  const downloadUrl = `/api/media/${item.id}/stream?download=true`;

  return (
    <div className="fixed inset-0 z-50 flex bg-black/95 backdrop-blur-md">
      {/* Main viewer */}
      <div className="relative flex-1 flex flex-col">
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/70 to-transparent z-10">
          <button
            onClick={onClose}
            className="rounded-full p-2 text-zinc-300 hover:bg-white/10 hover:text-white"
            title="Đóng (Esc)"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-1.5">
            {!item.is_trashed && (
              <>
                <button
                  onClick={() => onToggleFavorite(item)}
                  className={`rounded-full p-2 transition ${
                    item.is_favorite
                      ? "text-rose-400 bg-rose-500/15"
                      : "text-zinc-300 hover:bg-white/10 hover:text-white"
                  }`}
                  title="Yêu thích"
                >
                  <Heart className={`h-5 w-5 ${item.is_favorite ? "fill-rose-400" : ""}`} />
                </button>

                <div className="relative">
                  <button
                    onClick={() => setShowAlbumPicker((v) => !v)}
                    className="rounded-full p-2 text-zinc-300 hover:bg-white/10 hover:text-white"
                    title="Thêm vào Album"
                  >
                    <FolderPlus className="h-5 w-5" />
                  </button>
                  {showAlbumPicker && (
                    <div className="absolute right-0 mt-2 w-52 rounded-xl border border-white/10 bg-[#1a1e26] p-1.5 shadow-2xl z-30">
                      <div className="px-2.5 py-1 text-xs font-medium text-zinc-400">
                        Chọn Album
                      </div>
                      {albums.length === 0 ? (
                        <div className="px-2.5 py-2 text-xs text-zinc-500">Chưa có album nào</div>
                      ) : (
                        albums.map((alb) => (
                          <button
                            key={alb.id}
                            onClick={() => {
                              onAddToAlbum(alb.id, item.id);
                              setShowAlbumPicker(false);
                            }}
                            className="w-full rounded-lg px-2.5 py-1.5 text-left text-sm text-zinc-200 hover:bg-white/10 truncate"
                          >
                            {alb.name}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <a
                  href={downloadUrl}
                  download={item.filename}
                  className="rounded-full p-2 text-zinc-300 hover:bg-white/10 hover:text-white"
                  title="Tải file gốc"
                >
                  <Download className="h-5 w-5" />
                </a>
              </>
            )}

            <button
              onClick={() => setShowInfo((v) => !v)}
              className={`rounded-full p-2 transition ${
                showInfo ? "bg-white/15 text-white" : "text-zinc-300 hover:bg-white/10 hover:text-white"
              }`}
              title="Thông tin EXIF"
            >
              <Info className="h-5 w-5" />
            </button>

            {item.is_trashed ? (
              <>
                <button
                  onClick={() => onRestore(item)}
                  className="rounded-full p-2 text-emerald-400 hover:bg-emerald-500/15"
                  title="Khôi phục"
                >
                  <RotateCcw className="h-5 w-5" />
                </button>
                <button
                  onClick={() => onDeletePermanent(item)}
                  className="rounded-full p-2 text-rose-400 hover:bg-rose-500/15"
                  title="Xóa vĩnh viễn"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </>
            ) : (
              <button
                onClick={() => onTrash(item)}
                className="rounded-full p-2 text-zinc-300 hover:bg-white/10 hover:text-rose-400"
                title="Chuyển vào thùng rác"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        {/* Media canvas */}
        <div className="relative flex-1 flex items-center justify-center overflow-hidden px-12 pb-6">
          {hasPrev && (
            <button
              onClick={onPrev}
              className="absolute left-3 z-10 rounded-full bg-black/50 p-2.5 text-white/80 hover:bg-black/80 hover:text-white"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          {item.media_type === "video" ? (
            <video
              key={item.id}
              src={streamUrl}
              controls
              autoPlay
              className="max-h-full max-w-full rounded-lg shadow-2xl"
            />
          ) : (
            <img
              key={item.id}
              src={streamUrl}
              alt={item.filename}
              className="max-h-full max-w-full object-contain select-none"
            />
          )}

          {hasNext && (
            <button
              onClick={onNext}
              className="absolute right-3 z-10 rounded-full bg-black/50 p-2.5 text-white/80 hover:bg-black/80 hover:text-white"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
        </div>
      </div>

      {/* Info sidebar */}
      {showInfo && (
        <aside className="w-80 border-l border-white/10 bg-[#12151b] p-5 overflow-y-auto">
          <h3 className="text-base font-semibold text-white mb-4">Thông tin chi tiết</h3>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-zinc-500">Tên file</dt>
              <dd className="text-zinc-200 break-all">{item.filename}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Ngày chụp</dt>
              <dd className="text-zinc-200">
                {new Date(item.taken_at).toLocaleString("vi-VN")}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Kích thước & Dung lượng</dt>
              <dd className="text-zinc-200">
                {item.width && item.height ? `${item.width} × ${item.height} px • ` : ""}
                {formatBytes(item.file_size)}
              </dd>
            </div>
            {(item.camera_make || item.camera_model) && (
              <div>
                <dt className="text-xs text-zinc-500">Thiết bị</dt>
                <dd className="text-zinc-200">
                  {[item.camera_make, item.camera_model].filter(Boolean).join(" ")}
                </dd>
              </div>
            )}
            {item.latitude != null && item.longitude != null && (
              <div>
                <dt className="text-xs text-zinc-500">Tọa độ GPS</dt>
                <dd className="text-sky-400">
                  <a
                    href={`https://maps.google.com/?q=${item.latitude},${item.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline"
                  >
                    {item.latitude}, {item.longitude}
                  </a>
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-zinc-500">Telegram Storage</dt>
              <dd className="text-zinc-400 text-xs">
                Channel {item.telegram_channel_id} • Msg #{item.telegram_message_id}
              </dd>
            </div>
          </dl>
        </aside>
      )}
    </div>
  );
}
