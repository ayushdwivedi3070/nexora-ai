from fastapi import APIRouter
from app.api.v1 import (
    admin,
    analytics,
    auth,
    copilot,
    data_engineering,
    data_sources,
    datasets,
    decisions,
    governance_ops,
    health,
    ml,
    uploads,
    workspaces,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(workspaces.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(data_sources.router)
api_v1_router.include_router(uploads.router)
api_v1_router.include_router(datasets.router)
api_v1_router.include_router(data_engineering.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(ml.router)
api_v1_router.include_router(copilot.router)
api_v1_router.include_router(decisions.router)
api_v1_router.include_router(governance_ops.router)
