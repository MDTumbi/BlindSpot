from __future__ import annotations

import asyncio
import os
import sys
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Coroutine
from urllib.parse import urlencode, urlparse
import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .agent import generate_ai_report
import sqlite3
from datetime import datetime, timedelta, timezone
from .email_service import send_auth_email, send_otp_email
from .storage import DB_PATH, SCREENSHOTS_DIR, get_job, get_job_owner, init_db, list_jobs, save_job
from .auth import (
    authenticate_user,
    create_user,
    get_user_by_token,
    hash_password,
    revoke_token,
    upsert_oauth_user,
)
from .models import Issue, ScanJob, ScanRequest, ScanSummary
from .pdf_report import render_pdf_bytes
from .scanners.layer1_ui import (
    discover_same_origin_pages,
    run_layer1_scan,
    stamp_annotation_summary,
)
from .scanners.layer2_flows import run_layer2_scan
from .scanners.layer3_api import run_layer3_scan
from .storage import SCREENSHOTS_DIR, get_job, get_job_owner, init_db, list_jobs, save_job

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


def _dedupe_endpoints(endpoints: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deduplicate discovered API endpoints by (method, origin + path)."""
    seen: dict[tuple[str, str], dict[str, Any]] = {}
    for ep in endpoints:
        method = str(ep.get("method", "GET")).upper()
        raw_url = str(ep.get("url", ""))
        p = urlparse(raw_url)
        key = (method, f"{p.scheme}://{p.netloc}{p.path}")
        if key not in seen:
            seen[key] = ep
    return list(seen.values())


def _dedupe_issues_across_pages(issues: list[Issue]) -> list[Issue]:
    """Deduplicate repeated findings across crawled pages by (layer, title, target) with a page count."""
    grouped: dict[tuple[int, str, str], dict[str, Any]] = {}
    ordered: list[tuple[int, str, str]] = []
    for issue in issues:
        key = (issue.layer, issue.title, issue.target or "")
        page_label = urlparse(issue.page_url).path or "/" if issue.page_url else "/"
        if key not in grouped:
            grouped[key] = {"issue": issue, "pages": [page_label]}
            ordered.append(key)
        else:
            if page_label not in grouped[key]["pages"]:
                grouped[key]["pages"].append(page_label)

    result: list[Issue] = []
    for key in ordered:
        entry = grouped[key]
        iss: Issue = entry["issue"]
        pages: list[str] = entry["pages"]
        if len(pages) > 1:
            iss.metadata["page_count"] = len(pages)
            iss.metadata["pages"] = pages
            suffix = f" (seen on {len(pages)} pages)"
            if iss.location and suffix not in iss.location:
                iss.location = f"{iss.location}{suffix}"
        result.append(iss)
    return result


async def _execute_scan(job_id: str) -> None:
    job = get_job(job_id)
    if not job:
        return

    try:
        job.status = "running"
        all_issues: list[Issue] = []
        screenshots: dict[str, str] = {}
        discovered_endpoints: list[dict] = []

        # Discover same-origin pages once so both L1 and L2 crawl the same set
        job.progress_message = "Discovering same-origin pages..."
        save_job(job)
        crawled_pages = await asyncio.to_thread(
            _run_playwright_coro, discover_same_origin_pages, job.url, job.max_pages
        )

        if 1 in job.layers:
            def _on_l1_progress(msg: str) -> None:
                job.progress_message = msg
                save_job(job)

            job.progress_message = f"Running Layer 1 across {len(crawled_pages)} page(s)..."
            save_job(job)
            l1_issues, l1_shots = await asyncio.to_thread(
                _run_playwright_coro,
                run_layer1_scan,
                job.url,
                job.job_id,
                SCREENSHOTS_DIR,
                job.max_pages,
                _on_l1_progress,
                crawled_pages,
            )
            all_issues.extend(l1_issues)
            screenshots.update(l1_shots)

        if 2 in job.layers:
            l2_counter = 1
            for idx, page_url in enumerate(crawled_pages):
                page_path = urlparse(page_url).path or "/"
                job.progress_message = (
                    f"Running Layer 2 on page {idx + 1} of {len(crawled_pages)}: {page_path}"
                )
                save_job(job)
                l2_issues, l2_endpoints, l2_shots = await asyncio.to_thread(
                    _run_playwright_coro,
                    run_layer2_scan,
                    page_url,
                    job.job_id,
                    SCREENSHOTS_DIR,
                )
                for iss in l2_issues:
                    iss.id = f"L2-{l2_counter}"
                    l2_counter += 1
                all_issues.extend(l2_issues)
                discovered_endpoints.extend(l2_endpoints)
                if idx == 0:
                    screenshots.update(l2_shots)

        discovered_endpoints = _dedupe_endpoints(discovered_endpoints)

        if 3 in job.layers:
            job.progress_message = "Running Layer 3: API & Security Surface audit..."
            save_job(job)
            l3_issues = await run_layer3_scan(job.url, discovered_endpoints)
            all_issues.extend(l3_issues)

        all_issues = _dedupe_issues_across_pages(all_issues)
        job.issues = all_issues
        job.discovered_endpoints = discovered_endpoints
        job.screenshots = screenshots
        job.summary = _compute_summary(all_issues)

        if all_issues:
            await asyncio.to_thread(
                stamp_annotation_summary, SCREENSHOTS_DIR, job.job_id, all_issues
            )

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


class SignUpBody(BaseModel):
    name: str
    email: str
    password: str


class SignInBody(BaseModel):
    email: str
    password: str


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip() or None
    return None


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "blindspot-backend"}


class OtpVerifyBody(BaseModel):
    email: str
    code: str


@app.post("/api/auth/signup/request-otp")
def request_signup_otp(body: SignUpBody) -> dict[str, Any]:
    name = body.name.strip()
    email = body.email.strip().lower()
    if not name or not email:
        raise HTTPException(status_code=400, detail="Name and email are required.")
    if len(body.password) < 6:
        raise HTTPException(
            status_code=400, detail="Password must be at least 6 characters long."
        )
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        existing = conn.execute(
            "SELECT id FROM users WHERE email = ?", (email,)
        ).fetchone()
        if existing:
            raise HTTPException(
                status_code=409, detail="An account with this email already exists."
            )
        import random
        code = f"{random.randint(0, 999999):06d}"
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()
        pw_hash = hash_password(body.password)
        conn.execute(
            """
            INSERT INTO otp_codes (email, code, name, password_hash, expires_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(email) DO UPDATE SET
                code = excluded.code,
                name = excluded.name,
                password_hash = excluded.password_hash,
                expires_at = excluded.expires_at
            """,
            (email, code, name, pw_hash, expires_at),
        )
        conn.commit()

    sent = send_otp_email(email, name, code)
    if not sent:
        raise HTTPException(
            status_code=503,
            detail="Could not send verification email. Please check SMTP_USER and SMTP_PASSWORD in backend/.env.",
        )
    return {"ok": True, "message": "Verification code sent to your email."}


@app.post("/api/auth/signup/verify-otp")
def verify_signup_otp(body: OtpVerifyBody) -> dict[str, Any]:
    email = body.email.strip().lower()
    code = body.code.strip()
    if not email or len(code) != 6:
        raise HTTPException(status_code=400, detail="Enter a valid 6-digit code.")

    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT code, name, password_hash, expires_at FROM otp_codes WHERE email = ?",
            (email,),
        ).fetchone()
        if not row:
            raise HTTPException(
                status_code=404, detail="No pending verification found. Request a new code."
            )
        stored_code, name, pw_hash, expires_at = row
        if datetime.now(timezone.utc) > datetime.fromisoformat(expires_at):
            conn.execute("DELETE FROM otp_codes WHERE email = ?", (email,))
            conn.commit()
            raise HTTPException(
                status_code=400, detail="Verification code expired. Please request a new one."
            )
        if code != stored_code:
            raise HTTPException(status_code=400, detail="Incorrect verification code.")

        import secrets
        user_id = uuid.uuid4().hex[:12]
        created_at = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
            (user_id, name, email, pw_hash, created_at),
        )
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, user_id, created_at),
        )
        conn.execute("DELETE FROM otp_codes WHERE email = ?", (email,))
        conn.commit()

    user = {"id": user_id, "name": name, "email": email}
    threading.Thread(
        target=send_auth_email,
        args=(user["email"], user["name"], "signup", "Email & OTP"),
        daemon=True,
    ).start()
    return {"token": token, "user": user}


@app.post("/api/auth/signup")
def signup(body: SignUpBody) -> dict[str, Any]:
    if not body.name.strip() or not body.email.strip():
        raise HTTPException(status_code=400, detail="Name and email are required.")
    if len(body.password) < 6:
        raise HTTPException(
            status_code=400, detail="Password must be at least 6 characters."
        )
    try:
        user, token = create_user(body.name, body.email, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    threading.Thread(
        target=send_auth_email,
        args=(user["email"], user["name"], "signup", "Email & Password"),
        daemon=True,
    ).start()
    return {"token": token, "user": user}


@app.post("/api/auth/signin")
def signin(body: SignInBody) -> dict[str, Any]:
    try:
        user, token = authenticate_user(body.email, body.password)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))
    threading.Thread(
        target=send_auth_email,
        args=(user["email"], user["name"], "signin", "Email & Password"),
        daemon=True,
    ).start()
    return {"token": token, "user": user}


@app.post("/api/auth/signout")
def signout(authorization: str | None = Header(default=None)) -> dict[str, bool]:
    revoke_token(_extract_bearer(authorization))
    return {"ok": True}


@app.get("/api/auth/me")
def me(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    user = get_user_by_token(_extract_bearer(authorization))
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    return {"user": user}


BACKEND_PUBLIC_URL = os.getenv("BACKEND_PUBLIC_URL", "http://localhost:8000").rstrip("/")
GOOGLE_REDIRECT_URI = f"{BACKEND_PUBLIC_URL}/api/auth/google/callback"
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000").rstrip("/")


@app.get("/api/auth/google/login")
def google_login() -> RedirectResponse:
    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_CLIENT_ID is not configured in backend/.env.",
        )
    params = {
        "client_id": client_id,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "online",
        "prompt": "select_account",
    }
    return RedirectResponse(
        url=f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"
    )


@app.get("/api/auth/google/callback")
async def google_callback(
    code: str | None = None, error: str | None = None
) -> RedirectResponse:
    if error or not code:
        return RedirectResponse(url=f"{FRONTEND_ORIGIN}/signin?error=google_cancelled")

    client_id = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    client_secret = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        return RedirectResponse(
            url=f"{FRONTEND_ORIGIN}/signin?error=google_not_configured"
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code != 200:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=google_token_failed"
            )

        access_token = token_resp.json().get("access_token")
        info_resp = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if info_resp.status_code != 200:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=google_profile_failed"
            )

        profile = info_resp.json()
        email = profile.get("email")
        name = profile.get("name") or ""
        if not email:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=google_no_email"
            )

    _, session_token = upsert_oauth_user(name, email)
    return RedirectResponse(
        url=f"{FRONTEND_ORIGIN}/auth/callback?token={session_token}"
    )


GITHUB_REDIRECT_URI = f"{BACKEND_PUBLIC_URL}/api/auth/github/callback"


@app.get("/api/auth/github/login")
def github_login() -> RedirectResponse:
    client_id = os.getenv("GITHUB_CLIENT_ID", "").strip()
    if not client_id:
        raise HTTPException(
            status_code=503,
            detail="GITHUB_CLIENT_ID is not configured in backend/.env.",
        )
    params = {
        "client_id": client_id,
        "redirect_uri": GITHUB_REDIRECT_URI,
        "scope": "read:user user:email",
    }
    return RedirectResponse(
        url=f"https://github.com/login/oauth/authorize?{urlencode(params)}"
    )


@app.get("/api/auth/github/callback")
async def github_callback(
    code: str | None = None, error: str | None = None
) -> RedirectResponse:
    if error or not code:
        return RedirectResponse(url=f"{FRONTEND_ORIGIN}/signin?error=github_cancelled")

    client_id = os.getenv("GITHUB_CLIENT_ID", "").strip()
    client_secret = os.getenv("GITHUB_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        return RedirectResponse(
            url=f"{FRONTEND_ORIGIN}/signin?error=github_not_configured"
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": GITHUB_REDIRECT_URI,
            },
            headers={"Accept": "application/json"},
        )
        if token_resp.status_code != 200:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=github_token_failed"
            )
        access_token = token_resp.json().get("access_token")
        if not access_token:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=github_no_token"
            )

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
        }
        user_resp = await client.get("https://api.github.com/user", headers=headers)
        if user_resp.status_code != 200:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=github_profile_failed"
            )
        profile = user_resp.json()
        name = profile.get("name") or profile.get("login") or ""
        email = profile.get("email")

        if not email:
            emails_resp = await client.get(
                "https://api.github.com/user/emails", headers=headers
            )
            if emails_resp.status_code == 200:
                for entry in emails_resp.json():
                    if entry.get("primary") and entry.get("verified"):
                        email = entry.get("email")
                        break
                if not email and emails_resp.json():
                    email = emails_resp.json()[0].get("email")

        if not email:
            return RedirectResponse(
                url=f"{FRONTEND_ORIGIN}/signin?error=github_no_email"
            )

    _, session_token = upsert_oauth_user(name, email)
    return RedirectResponse(
        url=f"{FRONTEND_ORIGIN}/auth/callback?token={session_token}"
    )


@app.post("/api/scans", response_model=ScanJob)
async def create_scan(
    req: ScanRequest, authorization: str | None = Header(default=None)
) -> ScanJob:
    user = get_user_by_token(_extract_bearer(authorization))
    if not user:
        raise HTTPException(
            status_code=401, detail="Please sign in to run an audit."
        )
    job_id = uuid.uuid4().hex[:10]
    job = ScanJob(
        job_id=job_id,
        url=str(req.url),
        layers=req.layers,
        max_pages=req.max_pages,
        status="queued",
        progress_message="Queued for scan",
    )
    save_job(job, user_id=user["id"])
    asyncio.create_task(_execute_scan(job_id))
    return job


@app.get("/api/scans", response_model=list[ScanJob])
def get_scans(authorization: str | None = Header(default=None)) -> list[ScanJob]:
    user = get_user_by_token(_extract_bearer(authorization))
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in to view scans.")
    return list_jobs(user_id=user["id"], limit=20)


@app.get("/api/scans/{job_id}", response_model=ScanJob)
def get_scan(
    job_id: str, authorization: str | None = Header(default=None)
) -> ScanJob:
    user = get_user_by_token(_extract_bearer(authorization))
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in to view this scan.")
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Scan job not found")
    owner = get_job_owner(job_id)
    if owner and user["id"] != owner:
        raise HTTPException(status_code=403, detail="Access denied")
    return job


@app.get("/api/scans/{job_id}/report.pdf")
async def download_scan_pdf(
    job_id: str, authorization: str | None = Header(default=None)
) -> Response:
    user = get_user_by_token(_extract_bearer(authorization))
    if not user:
        raise HTTPException(
            status_code=401, detail="Please sign in to download this PDF report."
        )
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Scan job not found")
    owner = get_job_owner(job_id)
    if owner and user["id"] != owner:
        raise HTTPException(status_code=403, detail="Access denied")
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
