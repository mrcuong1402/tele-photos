from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.routers import albums, auth, media, sync
from app.services.folder_watcher import folder_watcher
from app.services.telegram_client import telegram_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.ensure_dirs()
    await init_db()
    await telegram_service.connect_if_configured()
    await folder_watcher.load_persisted_folder()
    folder_watcher.start()
    yield
    await folder_watcher.stop()
    await telegram_service.disconnect()


app = FastAPI(
    title="Telegram Cloud Gallery API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(media.router)
app.include_router(albums.router)
app.include_router(sync.router)


@app.get("/")
async def root():
    return {
        "app": "TelePhotos API",
        "docs": "/docs",
        "health": "/api/health",
        "frontend": "http://localhost:3000",
    }


@app.get("/api/health")
async def health():
    return {"status": "ok"}
