from __future__ import annotations

import asyncio
import sys
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Coroutine
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from .agent import generate_ai_report
from .models import Issue, ScanJob, ScanRequest, ScanSummary
from .pdf_report import render_pdf_bytes
from .scanners.layer1_ui import run_layer1_scan
from .scanners.layer2_flows import run_layer2_scan
from .scanners.layer3_api import run_layer3_scan
from .storage import SCREENSHOTS_DIR, get_job, init_db, list_jobs, save_job

app = FastAPI(title="BlindSpot API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()
app.mount("/screenshots", StaticFiles(directory=str(SCREENSHOTS_DIR)), name="screenshots")


def _compute_summary(issues: list[Issue]) -> ScanSummary:
    counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    layer_counts: dict[str, int] = {"1": 0, "2": 0, "3": 0}
    for issue in issues:
        counts[issue.severity] = counts.get(issue.severity, 0) + 1
        key = str(issue.layer)
        layer_counts[key] = layer_counts.get(key, 0) + 1

    penalty = (
        counts["critical"] * 18
        + counts["high"] * 10
        + counts["medium"] * 4
        + counts["low"] * 1
    )
    score = max(0, min(100, 100 - penalty))
    return ScanSummary(
        total_issues=len(issues),
        critical=counts["critical"],
        high=counts["high"],
        medium=counts["medium"],
        low=counts["low"],
        layer_counts=layer_counts,
        score=score,
    )


def _run_playwright_coro(
    coro_fn: Callable[..., Coroutine[Any, Any, Any]], *args: Any
) -> Any:
    """Run an async Playwright coroutine in a fresh ProactorEventLoop on Windows."""
    if sys.platform == "win32":
        loop = asyncio.ProactorEventLoop()
        asyncio.set_event_loop(loop)
        try:
            return loop.run_until_complete(coro_fn(*args))
        finally:
            loop.close()
    return asyncio.run(coro_fn(*args))


async def _execute_scan(job_id: str) -> None:
    job = get_job(job_id)
    if not job:
        return

    try:
        job.status = "running"
        all_issues: list[Issue] = []
        screenshots: dict[str, str] = {}
        discovered_endpoints: list[dict] = []

        if 1 in job.layers:
            job.progress_message = "Running Layer 1: UI & Accessibility scan..."
            save_job(job)
            l1_issues, l1_shots = await asyncio.to_thread(
                _run_playwright_coro, run_layer1_scan, job.url, job.job_id, SCREENSHOTS_DIR
            )
            all_issues.extend(l1_issues)
            screenshots.update(l1_shots)

        if 2 in job.layers:
            job.progress_message = "Running Layer 2: Interactive Flows & Network scan..."
            save_job(job)
            l2_issues, l2_endpoints, l2_shots = await asyncio.to_thread(
                _run_playwright_coro, run_layer2_scan, job.url, job.job_id, SCREENSHOTS_DIR
            )
            all_issues.extend(l2_issues)
            discovered_endpoints.extend(l2_endpoints)
            screenshots.update(l2_shots)

        if 3 in job.layers:
            job.progress_message = "Running Layer 3: API & Security Surface audit..."
            save_job(job)
            l3_issues = await run_layer3_scan(job.url, discovered_endpoints)
            all_issues.extend(l3_issues)

        job.issues = all_issues
        job.discovered_endpoints = discovered_endpoints
        job.screenshots = screenshots
        job.summary = _compute_summary(all_issues)

        job.progress_message = "Generating AWS Strands Agents executive report..."
        save_job(job)
        job.ai_report = await asyncio.to_thread(generate_ai_report, job)

        job.status = "completed"
        job.progress_message = "Scan completed"
        job.completed_at = datetime.now(timezone.utc).isoformat()
        save_job(job)
    except Exception as exc:
        err_msg = f"{type(exc).__name__}: {exc}" if str(exc) else type(exc).__name__
        job.status = "failed"
        job.error = err_msg
        job.progress_message = f"Failed: {err_msg}"
        job.completed_at = datetime.now(timezone.utc).isoformat()
        save_job(job)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "blindspot-backend"}


@app.post("/api/scans", response_model=ScanJob)
async def create_scan(req: ScanRequest) -> ScanJob:
    job_id = uuid.uuid4().hex[:10]
    job = ScanJob(
        job_id=job_id,
        url=str(req.url),
        layers=req.layers,
        status="queued",
        progress_message="Queued for scan",
    )
    save_job(job)
    asyncio.create_task(_execute_scan(job_id))
    return job


@app.get("/api/scans", response_model=list[ScanJob])
def get_scans() -> list[ScanJob]:
    return list_jobs(limit=20)


@app.get("/api/scans/{job_id}", response_model=ScanJob)
def get_scan(job_id: str) -> ScanJob:
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Scan job not found")
    return job


@app.get("/api/scans/{job_id}/report.pdf")
async def download_scan_pdf(job_id: str) -> Response:
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Scan job not found")
    if job.status != "completed":
        raise HTTPException(
            status_code=400, detail="PDF report is only available for completed scans"
        )
    pdf_bytes = await asyncio.to_thread(
        _run_playwright_coro, render_pdf_bytes, job, SCREENSHOTS_DIR
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="blindspot-report-{job_id}.pdf"'
        },
    )
