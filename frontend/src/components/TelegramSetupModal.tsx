"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Cloud, Database, Folder, FolderOpen, FolderSync, Loader2, Plus, RefreshCw, ShieldCheck, X } from "lucide-react";
import { api } from "@/lib/api";
import type { SyncStatus, TelegramAuthStatus, TelegramChannel } from "@/types/gallery";

interface Props {
  open: boolean;
  onClose: () => void;
  status: TelegramAuthStatus | null;
  onUpdated: () => void;
}

export function TelegramSetupModal({ open, onClose, status, onUpdated }: Props) {
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [needs2FA, setNeeds2FA] = useState(false);

  const [channels, setChannels] = useState<TelegramChannel[]>([]);
  const [newChannelTitle, setNewChannelTitle] = useState("TelePhotos Vault");
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncFolderInput, setSyncFolderInput] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const [browseData, setBrowseData] = useState<{
    current: string;
    parent: string | null;
    folders: { name: string; path: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      api
        .getSyncStatus()
        .then((s) => {
          setSyncStatus(s);
          setSyncFolderInput(s.inbox_dir);
        })
        .catch(() => {});
    }
    if (open && status?.authorized) {
      loadChannels();
    }
  }, [open, status?.authorized]);

  if (!open) return null;

  async function loadChannels() {
    try {
      const res = await api.listChannels();
      setChannels(res.channels);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Failed to load channels");
    }
  }

  async function handleSaveCredentials(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await api.setCredentials(Number(apiId), apiHash.trim());
      setMsg("Đã lưu API ID & API Hash.");
      onUpdated();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Lỗi cấu hình API");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await api.sendCode(phone.trim());
      setCodeSent(true);
      setMsg("Đã gửi mã xác thực tới ứng dụng Telegram của bạn.");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Không gửi được mã");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await api.verifyCode(phone.trim(), code.trim(), needs2FA ? password : undefined);
      setMsg("Đăng nhập Telegram thành công!");
      onUpdated();
      await loadChannels();
    } catch (e: unknown) {
      const m = e instanceof Error ? e.message : "Xác thực thất bại";
      if (m === "2FA_REQUIRED") {
        setNeeds2FA(true);
        setErr("Tài khoản bật 2FA. Vui lòng nhập mật khẩu Cloud Password.");
      } else {
        setErr(m);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateChannel() {
    if (!newChannelTitle.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await api.createChannel(newChannelTitle.trim());
      setMsg(`Đã tạo & chọn kênh "${newChannelTitle.trim()}"!`);
      onUpdated();
      await loadChannels();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Tạo kênh thất bại");
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectChannel(ch: TelegramChannel) {
    setBusy(true);
    setErr(null);
    try {
      await api.selectChannel(ch.id, ch.title);
      setMsg(`Đã chọn kênh lưu trữ: ${ch.title}`);
      onUpdated();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Lỗi chọn kênh");
    } finally {
      setBusy(false);
    }
  }

  async function handleBackupDb() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.backupDatabase();
      setMsg(`Đã sao lưu gallery.db lên Telegram (Message #${res.message_id}).`);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Backup thất bại");
    } finally {
      setBusy(false);
    }
  }

  async function handleScanSync() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.triggerSyncScan();
      setSyncStatus(res.status);
      setMsg(
        `Đã quét thư mục sync: ${res.stats.uploaded} mới, ${res.stats.duplicate} trùng lặp.`
      );
      onUpdated();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Quét sync thất bại");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSyncFolder(pathOverride?: string) {
    const target = (pathOverride ?? syncFolderInput).trim();
    if (!target) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.setSyncFolder(target);
      setSyncStatus(res.status);
      setSyncFolderInput(res.inbox_dir);
      setBrowsing(false);
      setMsg(`Đã đổi thư mục sync sang: ${res.inbox_dir}`);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Không thể đổi thư mục sync");
    } finally {
      setBusy(false);
    }
  }

  async function handleBrowse(path?: string) {
    setErr(null);
    try {
      const data = await api.browseFolders(path);
      setBrowseData(data);
      setBrowsing(true);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Không đọc được thư mục");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-xl rounded-2xl border border-white/10 bg-[#15181e] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">Cấu hình Telegram Cloud Storage</h2>
            <p className="text-xs text-zinc-400">
              Kết nối MTProto để lưu ảnh/video gốc không nén (tối đa 2GB–4GB/file)
            </p>
          </div>
        </div>

        {msg && (
          <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            {msg}
          </div>
        )}
        {err && (
          <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {err}
          </div>
        )}

        {/* Step 1: API Credentials */}
        <div className="mb-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-white">1. Telegram App API (my.telegram.org)</h3>
            {status?.configured && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Đã cấu hình
              </span>
            )}
          </div>
          <form onSubmit={handleSaveCredentials} className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
            <input
              type="text"
              placeholder="API ID (vd: 12345678)"
              value={apiId}
              onChange={(e) => setApiId(e.target.value)}
              className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
              required
            />
            <input
              type="text"
              placeholder="API Hash"
              value={apiHash}
              onChange={(e) => setApiHash(e.target.value)}
              className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="sm:col-span-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/15 disabled:opacity-50"
            >
              Lưu API Credentials
            </button>
          </form>
        </div>

        {/* Step 2: Login */}
        <div className="mb-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-medium text-white">2. Đăng nhập tài khoản Telegram</h3>
            {status?.authorized && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" /> {status.user_name} (+{status.phone})
              </span>
            )}
          </div>

          {!status?.authorized && (
            <div className="space-y-3 mt-2">
              <form onSubmit={handleSendCode} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Số điện thoại (vd: +84901234567)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                  required
                />
                <button
                  type="submit"
                  disabled={busy || !status?.configured}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Gửi mã"}
                </button>
              </form>

              {codeSent && (
                <form onSubmit={handleVerifyCode} className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Mã OTP từ Telegram"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                      required
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      Xác nhận
                    </button>
                  </div>
                  {needs2FA && (
                    <input
                      type="password"
                      placeholder="Mật khẩu 2FA (Cloud Password)"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                      required
                    />
                  )}
                </form>
              )}
            </div>
          )}
        </div>

        {/* Step 3: Private Channel & DB Backup */}
        {status?.authorized && (
          <div className="space-y-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-white">3. Kênh lưu trữ (Private Channel)</h3>
              {status.channel_id && (
                <span className="text-xs text-sky-400">
                  Đang dùng: {status.channel_title || status.channel_id}
                </span>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newChannelTitle}
                onChange={(e) => setNewChannelTitle(e.target.value)}
                placeholder="Tên kênh mới..."
                className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateChannel}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> Tạo kênh mới
              </button>
            </div>

            {channels.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChannel(ch)}
                    className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                      status.channel_id === ch.id
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                        : "bg-black/30 text-zinc-300 hover:bg-white/5 border border-transparent"
                    }`}
                  >
                    <span className="truncate">{ch.title}</span>
                    <span className="text-xs text-zinc-500">{ch.id}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-white/10 flex items-center justify-between">
              <span className="text-xs text-zinc-400">
                Sao lưu index SQLite lên Telegram để phòng mất dữ liệu local
              </span>
              <button
                type="button"
                onClick={handleBackupDb}
                disabled={busy || !status.channel_id}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" /> Backup DB ngay
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Auto-Sync Folder Watcher (Syncthing) */}
        {syncStatus && (
          <div className="mt-5 space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-medium text-white">
                <FolderSync className="h-4 w-4 text-sky-400" />
                4. Auto-Sync từ Android (Syncthing)
              </h3>
              <span
                className={`text-xs ${
                  syncStatus.running ? "text-emerald-400" : "text-zinc-400"
                }`}
              >
                {syncStatus.running ? "Đang theo dõi" : "Tạm dừng"} • Đã sync {syncStatus.total_synced}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Chọn thư mục trên máy để theo dõi — đồng bộ thư mục <code className="text-zinc-200">DCIM/Camera</code> trên Android vào đây bằng Syncthing (Send Only), ảnh mới sẽ tự động lên Telegram:
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={syncFolderInput}
                onChange={(e) => setSyncFolderInput(e.target.value)}
                placeholder="Đường dẫn thư mục sync..."
                className="flex-1 min-w-0 rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-mono text-sky-300 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleBrowse(syncFolderInput || undefined)}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-50"
                title="Duyệt thư mục"
              >
                <FolderOpen className="h-3.5 w-3.5" /> Chọn
              </button>
              <button
                type="button"
                onClick={() => handleSaveSyncFolder()}
                disabled={busy || !syncFolderInput.trim()}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                Lưu
              </button>
            </div>

            {browsing && browseData && (
              <div className="rounded-lg border border-white/10 bg-[#0d1015] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-zinc-300 truncate">
                    {browseData.current || "Danh sách ổ đĩa"}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {browseData.parent !== null && (
                      <button
                        type="button"
                        onClick={() => handleBrowse(browseData.parent || undefined)}
                        className="rounded bg-white/10 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/15"
                      >
                        .. Lên
                      </button>
                    )}
                    {browseData.current && (
                      <button
                        type="button"
                        onClick={() => handleSaveSyncFolder(browseData.current)}
                        className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
                      >
                        Chọn thư mục này
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setBrowsing(false)}
                      className="rounded px-1.5 py-1 text-[11px] text-zinc-400 hover:text-white"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-0.5">
                  {browseData.folders.length === 0 ? (
                    <div className="py-2 text-center text-xs text-zinc-500">Không có thư mục con</div>
                  ) : (
                    browseData.folders.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => handleBrowse(f.path)}
                        className="w-full flex items-center gap-2 rounded px-2 py-1 text-left text-xs text-zinc-200 hover:bg-white/10"
                      >
                        <Folder className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                        <span className="truncate">{f.name}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-500">
                Quét mỗi {syncStatus.poll_interval_sec}s
                {syncStatus.last_scan_at ? ` • Lần cuối: ${new Date(syncStatus.last_scan_at).toLocaleTimeString("vi-VN")}` : ""}
              </span>
              <button
                type="button"
                onClick={handleScanSync}
                disabled={busy || !status?.authorized || !status?.channel_id}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Quét ngay
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
