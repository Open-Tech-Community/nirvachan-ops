from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers import (
    admin,
    auth,
    campaign,
    dashboard,
    events,
    finance,
    health,
    issues,
    platform,
    polling,
    public,
    reports,
    toles,
    visits,
    voters,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(HTTPException)
    async def structured_http_exception_handler(request: Request, exc: HTTPException):
        if isinstance(exc.detail, dict) and "detail" in exc.detail:
            return JSONResponse(status_code=exc.status_code, content=exc.detail)
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(public.router)
    app.include_router(campaign.router)
    app.include_router(dashboard.router)
    app.include_router(toles.router)
    app.include_router(visits.router)
    app.include_router(voters.router)
    app.include_router(issues.router)
    app.include_router(finance.router)
    app.include_router(events.router)
    app.include_router(polling.router)
    app.include_router(reports.router)
    app.include_router(admin.router)
    app.include_router(platform.router)

    return app


app = create_app()
