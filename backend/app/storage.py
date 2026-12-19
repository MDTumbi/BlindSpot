from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Optional

from .models import ScanJob

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
SCREENSHOTS_DIR = DATA_DIR / "screenshots"
DB_PATH = DATA_DIR / "blindspot.db"


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scans (
                job_id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                payload TEXT NOT NULL,
                user_id TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS otp_codes (
                email TEXT PRIMARY KEY,
                code TEXT NOT NULL,
                name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                expires_at TEXT NOT NULL
            )
            """
        )
        # Migrate existing DBs created before user accounts were added
        cols = [
            r[1] for r in conn.execute("PRAGMA table_info(scans)").fetchall()
        ]
        if "user_id" not in cols:
            conn.execute("ALTER TABLE scans ADD COLUMN user_id TEXT")
        conn.commit()


def save_job(job: ScanJob, user_id: Optional[str] = None) -> None:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO scans (job_id, url, status, created_at, payload, user_id)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(job_id) DO UPDATE SET
                status = excluded.status,
                payload = excluded.payload,
                user_id = COALESCE(scans.user_id, excluded.user_id)
            """,
            (
                job.job_id,
                job.url,
                job.status,
                job.created_at,
                job.model_dump_json(),
                user_id,
            ),
        )
        conn.commit()


def get_job(job_id: str) -> Optional[ScanJob]:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT payload FROM scans WHERE job_id = ?", (job_id,)
        ).fetchone()
    if not row:
        return None
    return ScanJob.model_validate_json(row[0])


def get_job_owner(job_id: str) -> Optional[str]:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT user_id FROM scans WHERE job_id = ?", (job_id,)
        ).fetchone()
    return row[0] if row else None


def list_jobs(user_id: Optional[str] = None, limit: int = 20) -> list[ScanJob]:
    """Return scans strictly belonging to the given user_id; empty if signed out."""
    if not user_id:
        return []
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            "SELECT payload FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    return [ScanJob.model_validate_json(r[0]) for r in rows]
