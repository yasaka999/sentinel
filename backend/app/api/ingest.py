"""Data ingest API routes — .spkg package upload and import."""

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.ingest import (
    ImportLogListResponse,
    ImportLogResponse,
    IngestPreviewResponse,
    IngestResultResponse,
)
from app.services import ingest_service

router = APIRouter()


@router.post(
    "/preview",
    response_model=IngestPreviewResponse,
    summary="预览导入包",
)
async def preview_upload(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> IngestPreviewResponse:
    """Preview a .spkg package — validate without importing data."""
    file_bytes = await file.read()
    return ingest_service.preview_package(db, file_bytes)


@router.post(
    "/",
    response_model=IngestResultResponse,
    status_code=status.HTTP_201_CREATED,
    summary="导入数据包",
)
async def ingest_upload(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> IngestResultResponse:
    """Import a .spkg package — full pipeline with validation and state merge."""
    file_bytes = await file.read()
    filename = file.filename or "unknown.spkg"
    result = ingest_service.process_ingest(db, file_bytes, filename)
    if result.status == "failed":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="导入失败，请检查日志",
        )
    return result


@router.get(
    "/logs",
    response_model=ImportLogListResponse,
    summary="导入日志列表",
)
def list_logs(
    site_id: str | None = Query(None, description="站点ID"),
    status_filter: str | None = Query(None, alias="status", description="状态筛选"),
    skip: int = Query(0, ge=0, description="跳过条数"),
    limit: int = Query(20, ge=1, le=100, description="每页条数"),
    db: Session = Depends(get_db),
) -> ImportLogListResponse:
    """List import logs with optional filters."""
    items, total = ingest_service.list_import_logs(
        db, site_id=site_id, status=status_filter, skip=skip, limit=limit
    )
    return ImportLogListResponse(
        items=[ImportLogResponse.model_validate(item) for item in items],
        total=total,
    )


@router.get(
    "/logs/{log_id}",
    response_model=ImportLogResponse,
    summary="导入日志详情",
)
def get_log(
    log_id: int,
    db: Session = Depends(get_db),
) -> ImportLogResponse:
    """Get a single import log by id."""
    log = ingest_service.get_import_log(db, log_id)
    if log is None:
        raise HTTPException(status_code=404, detail="日志不存在")
    return ImportLogResponse.model_validate(log)
