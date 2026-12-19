from __future__ import annotations

import os
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage

from dotenv import load_dotenv

load_dotenv()


def send_auth_email(to_email: str, user_name: str, event: str, method: str) -> None:
    """Send a welcome or sign-in alert email via SMTP (no-op if SMTP creds aren't set)."""
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_password = os.getenv("SMTP_PASSWORD", "").strip()
    if not smtp_user or not smtp_password:
        return

    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "465").strip() or "465")
    smtp_from = os.getenv("SMTP_FROM", smtp_user).strip() or smtp_user

    timestamp = datetime.now(timezone.utc).strftime("%b %d, %Y at %H:%M UTC")
    is_signup = event == "signup"

    subject = (
        "Welcome to BlindSpot — Account Created"
        if is_signup
        else "BlindSpot — New Sign-In Detected"
    )
    heading = "Welcome to BlindSpot!" if is_signup else "New sign-in to your account"
    body_line = (
        f"Your BlindSpot account has been created using <strong>{method}</strong>."
        if is_signup
        else f"We noticed a new sign-in to your BlindSpot account using <strong>{method}</strong>."
    )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"BlindSpot <{smtp_from}>"
    msg["To"] = to_email
    msg.set_content(
        f"Hi {user_name or 'there'},\n\n"
        f"{'Your BlindSpot account has been created' if is_signup else 'New sign-in detected'} "
        f"via {method} on {timestamp}.\n\n"
        f"— BlindSpot · 3-Layer AI Website Auditor"
    )
    msg.add_alternative(
        f"""<!doctype html>
<html>
  <body style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#08090d;color:#f4f4f5;padding:24px;">
    <div style="max-width:480px;margin:0 auto;background:#0c0e13;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:24px;">
      <div style="font-size:18px;font-weight:700;color:#ffffff;">Blind<span style="color:#54e78b;">Spot</span></div>
      <h2 style="margin:14px 0 8px 0;font-size:20px;color:#ffffff;">{heading}</h2>
      <p style="margin:0 0 12px 0;font-size:14px;color:#d4d4d8;line-height:1.5;">Hi {user_name or 'there'},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#d4d4d8;line-height:1.5;">{body_line}</p>
      <div style="background:#08090d;border:1px solid rgba(255,255,255,0.08);border-radius:6px;padding:10px 12px;font-family:monospace;font-size:12px;color:#a1a1aa;">
        Time: {timestamp}<br/>Method: {method}
      </div>
      <p style="margin:18px 0 0 0;font-size:11px;color:#71717a;">BlindSpot · 3-Layer AI Website Auditor</p>
    </div>
  </body>
</html>""",
        subtype="html",
    )

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=10) as server:
                server.login(smtp_user, smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                server.starttls()
                server.login(smtp_user, smtp_password)
                server.send_message(msg)
    except Exception:
        # Never block or fail auth if SMTP delivery fails
        pass


def send_otp_email(to_email: str, user_name: str, code: str) -> bool:
    """Send a 6-digit email verification OTP via SMTP. Returns True if sent."""
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_password = os.getenv("SMTP_PASSWORD", "").strip()
    if not smtp_user or not smtp_password:
        return False

    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "465").strip() or "465")
    smtp_from = os.getenv("SMTP_FROM", smtp_user).strip() or smtp_user

    msg = EmailMessage()
    msg["Subject"] = f"Your BlindSpot verification code: {code}"
    msg["From"] = f"BlindSpot <{smtp_from}>"
    msg["To"] = to_email
    msg.set_content(
        f"Hi {user_name or 'there'},\n\n"
        f"Your BlindSpot verification code is: {code}\n"
        f"This code expires in 10 minutes.\n\n"
        f"— BlindSpot · 3-Layer AI Website Auditor"
    )
    msg.add_alternative(
        f"""<!doctype html>
<html>
  <body style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#08090d;color:#f4f4f5;padding:24px;">
    <div style="max-width:480px;margin:0 auto;background:#0c0e13;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:24px;">
      <div style="font-size:18px;font-weight:700;color:#ffffff;">Blind<span style="color:#54e78b;">Spot</span></div>
      <h2 style="margin:14px 0 8px 0;font-size:20px;color:#ffffff;">Verify your email</h2>
      <p style="margin:0 0 14px 0;font-size:14px;color:#d4d4d8;">Hi {user_name or 'there'}, enter this 6-digit code to finish creating your account:</p>
      <div style="background:#08090d;border:1px solid rgba(84,231,139,0.4);border-radius:8px;padding:16px;text-align:center;font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.35em;color:#54e78b;">
        {code}
      </div>
      <p style="margin:14px 0 0 0;font-size:12px;color:#a1a1aa;">This code expires in 10 minutes. If you didn&apos;t request this, you can safely ignore this email.</p>
    </div>
  </body>
</html>""",
        subtype="html",
    )

    try:
        if smtp_port == 465:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=10) as server:
                server.login(smtp_user, smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                server.starttls()
                server.login(smtp_user, smtp_password)
                server.send_message(msg)
        return True
    except Exception:
        return False
