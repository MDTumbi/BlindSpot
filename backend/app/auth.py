from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Optional

from .storage import DB_PATH, init_db


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=bytes.fromhex(salt),
        n=2**14,
        r=8,
        p=1,
    )
    return f"{salt}:{dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, expected_hex = stored_hash.split(":", 1)
        dk = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=2**14,
            r=8,
            p=1,
        )
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def create_user(name: str, email: str, password: str) -> tuple[dict, str]:
    init_db()
    normalized_email = email.strip().lower()
    user_id = uuid.uuid4().hex[:12]
    created_at = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(password)

    with sqlite3.connect(DB_PATH) as conn:
        existing = conn.execute(
            "SELECT id FROM users WHERE email = ?", (normalized_email,)
        ).fetchone()
        if existing:
            raise ValueError("An account with this email already exists.")
        conn.execute(
            "INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
            (user_id, name.strip(), normalized_email, pw_hash, created_at),
        )
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, user_id, created_at),
        )
        conn.commit()

    return {"id": user_id, "name": name.strip(), "email": normalized_email}, token


def authenticate_user(email: str, password: str) -> tuple[dict, str]:
    init_db()
    normalized_email = email.strip().lower()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT id, name, email, password_hash FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if not row:
            raise LookupError(
                "It looks like you have no account associated with this email ID."
            )
        if not verify_password(password, row[3]):
            raise ValueError("Incorrect password.")
        token = secrets.token_urlsafe(32)
        created_at = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, row[0], created_at),
        )
        conn.commit()
    return {"id": row[0], "name": row[1], "email": row[2]}, token


def get_user_by_token(token: Optional[str]) -> Optional[dict]:
    if not token:
        return None
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            """
            SELECT u.id, u.name, u.email
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
    if not row:
        return None
    return {"id": row[0], "name": row[1], "email": row[2]}


def revoke_token(token: Optional[str]) -> None:
    if not token:
        return
    init_db()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        conn.commit()


def upsert_oauth_user(name: str, email: str) -> tuple[dict, str]:
    """Find an existing user by email or create one for OAuth sign-in, returning (user, token)."""
    init_db()
    normalized_email = email.strip().lower()
    display_name = (name or normalized_email.split("@")[0]).strip()
    created_at = datetime.now(timezone.utc).isoformat()

    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT id, name, email FROM users WHERE email = ?", (normalized_email,)
        ).fetchone()
        if row:
            user_id, display_name = row[0], row[1]
        else:
            user_id = uuid.uuid4().hex[:12]
            random_pw_hash = hash_password(secrets.token_urlsafe(32))
            conn.execute(
                "INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                (user_id, display_name, normalized_email, random_pw_hash, created_at),
            )
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, user_id, created_at),
        )
        conn.commit()

    return {"id": user_id, "name": display_name, "email": normalized_email}, token
