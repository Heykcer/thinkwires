from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings, logger
from app.api.router import api_router
from app.services.llm_client import close_shared_http_client


@asynccontextmanager
async def lifespan(application: FastAPI):
    yield
    await close_shared_http_client()


def create_app() -> FastAPI:
    """FastAPI application factory."""
    application = FastAPI(
        title=settings.APP_TITLE,
        description=settings.APP_DESCRIPTION,
        version=settings.APP_VERSION,
        docs_url="/docs" if settings.DEBUG else None,
        redoc_url="/redoc" if settings.DEBUG else None,
        openapi_url="/openapi.json" if settings.DEBUG else None,
        lifespan=lifespan,
    )

    # Configure CORS middleware
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "X-Internal-AI-Key",
            "X-Internal-AI-Timestamp",
            "X-Internal-AI-Signature",
        ],
    )

    # Register central router
    application.include_router(api_router)

    logger.info(f"Initialized {settings.APP_TITLE} v{settings.APP_VERSION}")
    return application

app = create_app()
