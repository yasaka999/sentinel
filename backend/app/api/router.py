from fastapi import APIRouter

from app.api import alerts, auth, coverage, ingest, metric_groups, overview, settings, sites, sync

api_router = APIRouter()

api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(sites.router, prefix="/sites", tags=["sites"])
api_router.include_router(ingest.router, prefix="/ingest", tags=["ingest"])
api_router.include_router(alerts.router, prefix="/alerts", tags=["alerts"])
api_router.include_router(coverage.router, prefix="/coverage", tags=["coverage"])
api_router.include_router(sync.router, prefix="/sync", tags=["sync"])
api_router.include_router(overview.router, prefix="/overview", tags=["overview"])
api_router.include_router(settings.router, prefix="/settings", tags=["settings"])
api_router.include_router(metric_groups.router, prefix="/settings", tags=["metric-groups"])
