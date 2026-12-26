# TelePhotos — Personal Cloud Gallery on Telegram

Hệ thống lưu trữ ảnh & video cá nhân sử dụng Telegram làm Cloud Storage (MTProto) với giao diện và tính năng tương tự Google Photos.

## Tính năng chính
- **Lưu trữ không nén (Lossless):** Upload file dạng `Document` lên Private Channel trên Telegram (tối đa 2GB/file, 4GB với Premium), giữ nguyên EXIF & chất lượng gốc.
- **Thumbnail Cache cục bộ:** Sinh ảnh thu nhỏ `WebP` và thumbnail video qua `FFmpeg` giúp cuộn trang tức thì.
- **Chống trùng lặp (Deduplication):** Kiểm tra `SHA-256` trước khi upload.
- **Stream Video & Xem ảnh gốc:** Hỗ trợ HTTP `Range` requests để tua video trực tiếp từ Telegram.
- **Album, Yêu thích, Thùng rác & Backup DB:** Quản lý album, lọc theo ảnh/video/yêu thích, tìm kiếm theo tên file/thiết bị/ngày chụp, và sao lưu `gallery.db` lên Telegram.

## Hướng dẫn chạy

### 1. Backend (FastAPI + Telethon)
```powershell
cd e:\gallery-lib\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)
```powershell
cd e:\gallery-lib\frontend
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`, nhấn **Thiết lập ngay** (hoặc biểu tượng bánh răng) để nhập `API ID` & `API Hash` từ [my.telegram.org](https://my.telegram.org), đăng nhập Telegram và chọn/tạo Private Channel lưu trữ.
