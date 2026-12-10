from functools import lru_cache
from typing import Annotated

import httpx
from fastapi import Depends
from sqlalchemy.orm import Session

from app.clients.exam_analysis import ExamAnalysisClient
from app.clients.file_service import FileServiceClient
from app.clients.user import UserClient
from app.config import Settings, get_settings
from app.db import get_session
from app.omr.layout import load_layout
from app.omr.reader import ReadOptions
from app.scans.service import ScanService


@lru_cache
def get_scan_service() -> ScanService:
    settings = get_settings()

    def http(base_url: str) -> httpx.Client:
        return httpx.Client(base_url=base_url, timeout=settings.http_timeout_seconds)

    return ScanService(
        ExamAnalysisClient(http(settings.exam_analysis_url)),
        UserClient(http(settings.user_service_url)),
        FileServiceClient(
            http(settings.file_service_url),
            token_url=settings.oidc_token_url,
            client_id=settings.file_client_id,
            client_secret=settings.file_client_secret,
        ),
        load_layout(settings.sheet_form),
        ReadOptions(
            scale=settings.read_scale,
            fill_threshold=settings.fill_threshold,
            min_sharpness=settings.min_sharpness,
            max_pixels=settings.image_max_pixels,
        ),
    )


SessionDep = Annotated[Session, Depends(get_session)]
ScanServiceDep = Annotated[ScanService, Depends(get_scan_service)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
