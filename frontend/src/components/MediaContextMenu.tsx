"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Download,
  Eye,
  FolderPlus,
  Heart,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { Album, MediaItem } from "@/types/gallery";

interface Props {
  item: MediaItem;
  x: number;
  y: number;
  albums: Album[];
  onClose: () => void;
  onOpen: (item: MediaItem) => void;
  onToggleFavorite: (item: MediaItem) => void;
  onAddToAlbum: (albumId: number, mediaId: number) => void;
  onTrash: (item: MediaItem) => void;
  onRestore: (item: MediaItem) => void;
  onDeletePermanent: (item: MediaItem) => void;
}

export function MediaContextMenu({
  item,
  x,
  y,
  albums,
  onClose,
  onOpen,
  onToggleFavorite,
  onAddToAlbum,
  onTrash,
  onRestore,
  onDeletePermanent,
}: Props) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [albumSubmenuOpen, setAlbumSubmenuOpen] = useState(false);

  // Clamp position so menu stays inside viewport
  const menuWidth = 224;
  const menuHeight = item.is_trashed ? 150 : 230;
  const left = typeof window !== "undefined" ? Math.min(x, window.innerWidth - menuWidth - 12) : x;
  const top = typeof window !== "undefined" ? Math.min(y, window.innerHeight - menuHeight - 12) : y;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="fixed z-50 w-56 rounded-xl border border-white/10 bg-[#171b22]/95 p-1.5 shadow-2xl backdrop-blur-md"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 truncate border-b border-white/10 mb-1">
        {item.filename}
      </div>

      <button
        onClick={() => {
          onOpen(item);
          onClose();
        }}
        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-200 hover:bg-white/10"
      >
        <Eye className="h-4 w-4 text-zinc-400" />
        Xem chi tiết
      </button>

      {!item.is_trashed ? (
        <>
          <button
            onClick={() => {
              onToggleFavorite(item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-200 hover:bg-white/10"
          >
            <Heart
              className={`h-4 w-4 ${
                item.is_favorite ? "fill-rose-400 text-rose-400" : "text-zinc-400"
              }`}
            />
            {item.is_favorite ? "Bỏ yêu thích" : "Yêu thích"}
          </button>

          <div className="relative">
            <button
              onClick={() => setAlbumSubmenuOpen((v) => !v)}
              className="w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-zinc-200 hover:bg-white/10"
            >
              <span className="flex items-center gap-2.5">
                <FolderPlus className="h-4 w-4 text-zinc-400" />
                Thêm vào Album
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
            </button>

            {albumSubmenuOpen && (
              <div className="mt-1 ml-2 max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-[#111419] p-1 space-y-0.5">
                {albums.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-zinc-500">Chưa có album nào</div>
                ) : (
                  albums.map((alb) => (
                    <button
                      key={alb.id}
                      onClick={() => {
                        onAddToAlbum(alb.id, item.id);
                        onClose();
                      }}
                      className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/10 truncate"
                    >
                      {alb.name}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <a
            href={`/api/media/${item.id}/stream?download=true`}
            download={item.filename}
            onClick={() => onClose()}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-200 hover:bg-white/10"
          >
            <Download className="h-4 w-4 text-zinc-400" />
            Tải xuống bản gốc
          </a>

          <div className="my-1 border-t border-white/10" />

          <button
            onClick={() => {
              onTrash(item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-rose-400 hover:bg-rose-500/15"
          >
            <Trash2 className="h-4 w-4" />
            Chuyển vào thùng rác
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => {
              onRestore(item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-emerald-400 hover:bg-emerald-500/15"
          >
            <RotateCcw className="h-4 w-4" />
            Khôi phục
          </button>

          <button
            onClick={() => {
              onDeletePermanent(item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-rose-400 hover:bg-rose-500/15"
          >
            <Trash2 className="h-4 w-4" />
            Xóa vĩnh viễn
          </button>
        </>
      )}
    </div>
  );
}
