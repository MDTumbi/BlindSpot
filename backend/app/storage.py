from __future__ import annotations

import json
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
            CREATE TABLE IF NOT EXISTS scans (
                job_id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                payload TEXT NOT NULL
            )
            """
        )
        conn.commit()


def save_job(job: ScanJob) -> None:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO scans (job_id, url, status, created_at, payload)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(job_id) DO UPDATE SET
                status = excluded.status,
                payload = excluded.payload
            """,
            (job.job_id, job.url, job.status, job.created_at, job.model_dump_json()),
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


def list_jobs(limit: int = 20) -> list[ScanJob]:
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            "SELECT payload FROM scans ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return [ScanJob.model_validate_json(r[0]) for r in rows]
