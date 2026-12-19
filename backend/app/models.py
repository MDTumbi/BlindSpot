from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, HttpUrl


Severity = Literal["critical", "high", "medium", "low"]
JobStatus = Literal["queued", "running", "completed", "failed"]


class BoundingBox(BaseModel):
    x: float
    y: float
    width: float
    height: float


class Issue(BaseModel):
    id: str
    layer: Literal[1, 2, 3]
    severity: Severity
    category: str
    title: str
    description: str
    target: Optional[str] = None
    viewport: Optional[Literal["desktop", "mobile", "all"]] = "all"
    bbox: Optional[BoundingBox] = None
    screenshot_path: Optional[str] = None
    page_url: Optional[str] = None
    location: Optional[str] = None
    recommendation: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class ScanRequest(BaseModel):
    url: HttpUrl
    layers: list[Literal[1, 2, 3]] = Field(default_factory=lambda: [1, 2, 3])
    max_pages: int = Field(default=15, ge=1, le=15)
    github_repo_url: Optional[str] = None


class ScanSummary(BaseModel):
    total_issues: int = 0
    critical: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0
    layer_counts: dict[str, int] = Field(default_factory=dict)
    score: int = 100


class ScanJob(BaseModel):
    job_id: str
    url: str
    layers: list[int]
    max_pages: int = 15
    status: JobStatus = "queued"
    progress_message: str = "Queued"
    created_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    completed_at: Optional[str] = None
    error: Optional[str] = None
    summary: ScanSummary = Field(default_factory=ScanSummary)
    issues: list[Issue] = Field(default_factory=list)
    discovered_endpoints: list[dict[str, Any]] = Field(default_factory=list)
    screenshots: dict[str, str] = Field(default_factory=dict)
    ai_report: Optional[str] = None
