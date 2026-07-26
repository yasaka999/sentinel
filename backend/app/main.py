from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.api.router import api_router
from app.core.config import settings
from app.core.database import init_db
from app.services.auth_service import decode_access_token


AUTH_WHITELIST = {
    "/api/auth/login",
    "/api/ingest/",
    "/api/ingest",
    "/api/health",
}


def _normalize_path(path: str) -> str:
    """Remove trailing slash for comparison, except for root '/'."""
    return path.rstrip("/") if path != "/" else path


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    init_db()
    yield


app = FastAPI(title=settings.APP_NAME, lifespan=lifespan, redirect_slashes=False)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    path = request.url.path
    normalized = _normalize_path(path)

    if not path.startswith("/api/"):
        return await call_next(request)

    if normalized in {_normalize_path(p) for p in AUTH_WHITELIST}:
        return await call_next(request)

    if path.startswith("/docs") or path.startswith("/openapi.json"):
        return await call_next(request)

    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return JSONResponse(
            status_code=401,
            content={"detail": "Not authenticated"},
        )

    token = auth_header.removeprefix("Bearer ")
    username = decode_access_token(token)
    if username is None:
        return JSONResponse(
            status_code=401,
            content={"detail": "Invalid or expired token"},
        )

    return await call_next(request)


app.include_router(api_router, prefix="/api")


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok", "app": settings.APP_NAME}
