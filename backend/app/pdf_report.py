from __future__ import annotations

import base64
import html
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from playwright.async_api import async_playwright

from .models import Issue, ScanJob

# Plain-English explanations so non-technical founders/clients understand impact immediately
PLAIN_ENGLISH_IMPACT: dict[str, str] = {
    "Layout Break": "Parts of the page spill off the screen, forcing visitors to scroll sideways—especially on phones.",
    "Accessibility": "Visitors using screen readers, keyboards, or assistive tools may struggle to read or use this part of your site.",
    "Contrast": "Text blends too closely into the background, making it hard to read on bright screens or for low-vision visitors.",
    "Keyboard Navigation": "Users navigating with the Tab key jump out of order, which feels confusing or broken.",
    "Keyboard Trap": "Keyboard-only users can get stuck in one spot and cannot tab away to continue using the site.",
    "JS Crash": "A background script crashed during interaction—buttons, forms, or menus may silently stop working.",
    "Console Error": "The browser logged a hidden error while loading or clicking around, which can cause broken behavior.",
    "CORS Error": "The browser blocked your website from fetching data or resources due to mismatched server permissions.",
    "Broken Asset": "An image, script, or resource failed to load, leaving missing visuals or broken features.",
    "API 5xx Error": "Your backend server crashed while handling a request, causing a broken experience for visitors.",
    "API 4xx Error": "A request from the site asked for something missing or unauthorized.",
    "Security Headers": "The site is missing a standard browser safety setting that helps protect visitors from spoofing or malicious code.",
    "CORS Security": "Your server's sharing rules are overly broad, which can expose private data to other websites.",
    "Info Disclosure": "The server reveals software version details that are better kept hidden from outsiders.",
    "Latency": "The page or API responded slowly—slow sites lose visitors and feel sluggish.",
    "Auth Check": "A page/endpoint that looks private responded without asking for a login. Double-check if it should be protected.",
    "Error Leakage": "An error response accidentally exposed internal code details to the public.",
    "API Edge Case": "Sending unexpected or empty data crashed the server instead of showing a clean error message.",
    "Connectivity": "The server could not be reached reliably during the scan.",
}

SEVERITY_COLORS: dict[str, tuple[str, str]] = {
    "critical": ("#b91c1c", "#fee2e2"),
    "high": ("#c2410c", "#ffedd5"),
    "medium": ("#a16207", "#fef3c7"),
    "low": ("#0369a1", "#e0f2fe"),
}


def _plain_english(category: str) -> str:
    return PLAIN_ENGLISH_IMPACT.get(
        category,
        "This issue may affect usability, reliability, or basic security for visitors.",
    )


def _score_verdict(score: int) -> tuple[str, str, str]:
    if score >= 80:
        return (
            "Healthy",
            "#15803d",
            "Your site looks solid overall. A few minor tweaks will make it even smoother and safer for visitors.",
        )
    if score >= 50:
        return (
            "Needs Attention",
            "#b45309",
            "Several issues could hurt readability, usability, or visitor trust. Fixing the top items below will give a quick boost.",
        )
    return (
        "Urgent Fixes Needed",
        "#b91c1c",
        "Multiple high-impact problems were found that can stop visitors from reading, navigating, or safely using your site.",
    )


def _img_to_data_uri(path: Path) -> str | None:
    if not path.exists():
        return None
    try:
        raw = path.read_bytes()
        encoded = base64.b64encode(raw).decode("ascii")
        return f"data:image/png;base64,{encoded}"
    except Exception:
        return None


def _build_report_html(job: ScanJob, screenshots_dir: Path) -> str:
    esc = html.escape
    s = job.summary
    verdict, verdict_color, verdict_plain = _score_verdict(s.score)
    generated_at = datetime.now(timezone.utc).strftime("%b %d, %Y · %H:%M UTC")
    urgent = s.critical + s.high

    # Embed annotated screenshots (fallback to raw)
    job_dir = screenshots_dir / job.job_id
    desktop_uri = _img_to_data_uri(job_dir / "desktop_annotated.png") or _img_to_data_uri(
        job_dir / "desktop.png"
    )
    mobile_uri = _img_to_data_uri(job_dir / "mobile_annotated.png") or _img_to_data_uri(
        job_dir / "mobile.png"
    )

    # Plain-English top 3 priorities (grouped by category)
    seen_cats: list[str] = []
    sev_rank = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    sorted_issues = sorted(
        job.issues, key=lambda i: (sev_rank.get(i.severity, 4), i.layer, i.id)
    )
    for iss in sorted_issues:
        if iss.category not in seen_cats:
            seen_cats.append(iss.category)
        if len(seen_cats) >= 4:
            break

    plain_summary_items = "".join(
        f"<li><strong>{esc(cat)}:</strong> {esc(_plain_english(cat))}</li>"
        for cat in seen_cats
    )
    if not plain_summary_items:
        plain_summary_items = (
            "<li>No major usability, interactive, or security issues were found during this automated check.</li>"
        )

    # Screenshots section
    shot_blocks = ""
    if desktop_uri or mobile_uri:
        desktop_html = (
            f'<div class="shot-card shot-desktop">'
            f'<div class="shot-label">Desktop View (1440×900 · Annotated)</div>'
            f'<img src="{desktop_uri}" alt="Desktop annotated screenshot" />'
            f"</div>"
            if desktop_uri
            else ""
        )
        mobile_html = (
            f'<div class="shot-card shot-mobile">'
            f'<div class="shot-label">Mobile View (390×844)</div>'
            f'<img src="{mobile_uri}" alt="Mobile annotated screenshot" />'
            f"</div>"
            if mobile_uri
            else ""
        )
        shot_blocks = f"""
        <div class="section page-break-before">
          <div class="eyebrow">02 / VISUAL EVIDENCE</div>
          <h2>Annotated Screenshots</h2>
          <p class="muted">Numbered boxes highlight where BlindSpot detected UI, layout, or accessibility issues.</p>
          <div class="shots-grid">{desktop_html}{mobile_html}</div>
        </div>
        """

    # Detailed findings cards
    issue_cards = ""
    for iss in sorted_issues:
        fg, bg = SEVERITY_COLORS.get(iss.severity, ("#374151", "#f3f4f6"))
        target_html = (
            f'<div class="issue-target"><strong>Technical Target:</strong> <code>{esc(iss.target)}</code></div>'
            if iss.target
            else ""
        )
        rec_html = (
            f'<div class="issue-fix"><strong>How to Fix:</strong> {esc(iss.recommendation)}</div>'
            if iss.recommendation
            else ""
        )
        issue_cards += f"""
        <div class="issue-card">
          <div class="issue-head">
            <span class="badge" style="color:{fg};background:{bg};border-color:{fg}33;">{esc(iss.severity.upper())}</span>
            <span class="badge-layer">L{iss.layer}</span>
            <span class="issue-cat">{esc(iss.category)}</span>
            <span class="issue-id">{esc(iss.id)} · {esc(iss.viewport or 'all')}</span>
          </div>
          <div class="issue-title">{esc(iss.title)}</div>
          <div class="issue-plain"><strong>Why it matters (Plain English):</strong> {esc(_plain_english(iss.category))}</div>
          <div class="issue-desc"><strong>Technical Detail:</strong> {esc(iss.description)}</div>
          {target_html}
          {rec_html}
        </div>
        """
    if not issue_cards:
        issue_cards = '<div class="empty-box">No issues detected across the enabled audit layers.</div>'

    # Endpoints table
    ep_rows = ""
    for ep in job.discovered_endpoints:
        status = int(ep.get("status", 0))
        st_color = "#b91c1c" if status >= 500 else "#c2410c" if status >= 400 else "#15803d"
        ep_rows += (
            f"<tr>"
            f'<td class="mono bold">{esc(str(ep.get("method", "GET")))}</td>'
            f'<td class="mono break">{esc(str(ep.get("url", "")))}</td>'
            f'<td class="mono bold" style="color:{st_color}">{status}</td>'
            f"</tr>"
        )
    ep_section = (
        f"""
        <div class="section">
          <div class="eyebrow">04 / DISCOVERED API ENDPOINTS</div>
          <h2>Network &amp; API Surface ({len(job.discovered_endpoints)})</h2>
          <table>
            <thead><tr><th>Method</th><th>Endpoint URL</th><th>Status</th></tr></thead>
            <tbody>{ep_rows}</tbody>
          </table>
        </div>
        """
        if job.discovered_endpoints
        else ""
    )

    ai_report_html = ""
    if job.ai_report:
        ai_report_html = f"""
        <div class="section">
          <div class="eyebrow">05 / AWS STRANDS AGENTS SYNTHESIS</div>
          <h2>Executive Summary Text</h2>
          <pre class="ai-pre">{esc(job.ai_report)}</pre>
        </div>
        """

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>BlindSpot Audit Report — {esc(job.url)}</title>
<style>
  * {{ box-sizing: border-box; }}
  body {{
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #111827;
    background: #ffffff;
    margin: 0;
    padding: 0;
    font-size: 12px;
    line-height: 1.5;
  }}
  .header {{
    background: #08090d;
    color: #f9fafb;
    padding: 20px 24px;
    border-radius: 10px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }}
  .brand {{ font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }}
  .brand span {{ color: #54e78b; }}
  .sub {{ font-size: 11px; color: #9ca3af; margin-top: 2px; }}
  .meta {{ text-align: right; font-size: 10px; color: #cbd5e1; font-family: ui-monospace, SFMono-Regular, monospace; }}
  .section {{ margin-top: 20px; }}
  .page-break-before {{ page-break-before: always; }}
  .eyebrow {{
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 9.5px;
    letter-spacing: 0.12em;
    color: #6b7280;
    text-transform: uppercase;
    margin-bottom: 4px;
  }}
  h2 {{ font-size: 16px; margin: 0 0 8px 0; color: #0f172a; }}
  .muted {{ color: #64748b; font-size: 11px; margin: 0 0 10px 0; }}
  .summary-grid {{
    display: grid;
    grid-template-columns: 160px 1fr;
    gap: 14px;
    align-items: stretch;
  }}
  .score-box {{
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 16px;
    text-align: center;
    background: #f8fafc;
  }}
  .score-num {{ font-size: 38px; font-weight: 800; line-height: 1; color: {verdict_color}; }}
  .score-denom {{ font-size: 11px; color: #64748b; margin-top: 2px; }}
  .score-verdict {{ font-size: 12px; font-weight: 700; color: {verdict_color}; margin-top: 8px; }}
  .plain-box {{
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 14px 16px;
    background: #ffffff;
  }}
  .plain-box ul {{ margin: 8px 0 0 0; padding-left: 16px; }}
  .plain-box li {{ margin-bottom: 4px; color: #334155; }}
  .stats-row {{
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 8px;
    margin-top: 12px;
  }}
  .stat {{
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 8px 10px;
    text-align: center;
    background: #f8fafc;
  }}
  .stat .num {{ font-size: 18px; font-weight: 800; color: #0f172a; }}
  .stat .lbl {{ font-size: 9.5px; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em; }}
  .shots-grid {{ display: grid; grid-template-columns: 1.8fr 1fr; gap: 12px; align-items: start; }}
  .shot-card {{ border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; background: #f8fafc; }}
  .shot-label {{
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 9.5px;
    padding: 6px 10px;
    background: #0f172a;
    color: #e2e8f0;
  }}
  .shot-card img {{ display: block; width: 100%; height: auto; }}
  .issue-card {{
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 10px 12px;
    margin-bottom: 8px;
    page-break-inside: avoid;
    background: #ffffff;
  }}
  .issue-head {{ display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }}
  .badge {{
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 9px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid;
  }}
  .badge-layer {{
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 9px;
    font-weight: 700;
    padding: 2px 5px;
    border-radius: 4px;
    background: #ecfeff;
    color: #0e7490;
    border: 1px solid #a5f3fc;
  }}
  .issue-cat {{ font-size: 10px; color: #475569; font-weight: 600; }}
  .issue-id {{ margin-left: auto; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 9px; color: #94a3b8; }}
  .issue-title {{ font-size: 12.5px; font-weight: 700; color: #0f172a; margin-bottom: 4px; }}
  .issue-plain {{ font-size: 11px; color: #1e293b; background: #f0fdf4; border-left: 3px solid #22c55e; padding: 5px 8px; margin-bottom: 4px; border-radius: 0 4px 4px 0; }}
  .issue-desc {{ font-size: 10.5px; color: #475569; margin-bottom: 4px; }}
  .issue-target {{ font-size: 10px; color: #334155; margin-bottom: 4px; word-break: break-all; }}
  .issue-target code {{ font-family: ui-monospace, SFMono-Regular, monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }}
  .issue-fix {{ font-size: 10.5px; color: #0f172a; background: #f8fafc; border: 1px solid #e2e8f0; padding: 5px 8px; border-radius: 4px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 10.5px; }}
  th, td {{ border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }}
  th {{ font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; background: #f8fafc; }}
  .mono {{ font-family: ui-monospace, SFMono-Regular, monospace; }}
  .bold {{ font-weight: 700; }}
  .break {{ word-break: break-all; }}
  .ai-pre {{
    white-space: pre-wrap;
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 10px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 12px;
    color: #1e293b;
  }}
  .empty-box {{
    border: 1px dashed #cbd5e1;
    border-radius: 8px;
    padding: 14px;
    text-align: center;
    color: #64748b;
  }}
  .footer {{
    margin-top: 24px;
    padding-top: 10px;
    border-top: 1px solid #e2e8f0;
    font-size: 9.5px;
    color: #64748b;
    display: flex;
    justify-content: space-between;
  }}
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Blind<span>Spot</span> Audit Report</div>
      <div class="sub">3-Layer Website Audit · Plain-English + Technical Edition</div>
    </div>
    <div class="meta">
      <div>{esc(job.url)}</div>
      <div>Job #{esc(job.job_id)} · {esc(generated_at)}</div>
    </div>
  </div>

  <div class="section">
    <div class="eyebrow">01 / EXECUTIVE SUMMARY (NON-TECHNICAL)</div>
    <h2>What This Audit Means for Your Website</h2>
    <div class="summary-grid">
      <div class="score-box">
        <div class="score-num">{s.score}</div>
        <div class="score-denom">out of 100</div>
        <div class="score-verdict">{esc(verdict)}</div>
      </div>
      <div class="plain-box">
        <div><strong>In plain English:</strong> {esc(verdict_plain)}</div>
        <div style="margin-top:6px;font-size:11px;color:#475569;">
          <strong>Status:</strong> {"Needs you: " + str(urgent) + " high-priority issue(s) to review." if urgent > 0 else "All clear: 0 critical or high-priority issues found."}
        </div>
        <ul>{plain_summary_items}</ul>
      </div>
    </div>

    <div class="stats-row">
      <div class="stat"><div class="num">{s.total_issues}</div><div class="lbl">Total</div></div>
      <div class="stat"><div class="num" style="color:#b91c1c">{s.critical}</div><div class="lbl">Critical</div></div>
      <div class="stat"><div class="num" style="color:#c2410c">{s.high}</div><div class="lbl">High</div></div>
      <div class="stat"><div class="num" style="color:#a16207">{s.medium}</div><div class="lbl">Medium</div></div>
      <div class="stat"><div class="num" style="color:#0369a1">{s.low}</div><div class="lbl">Low</div></div>
    </div>
  </div>

  {shot_blocks}

  <div class="section page-break-before">
    <div class="eyebrow">03 / DETAILED FINDINGS (PLAIN ENGLISH + TECHNICAL)</div>
    <h2>Issues Detected ({len(sorted_issues)})</h2>
    {issue_cards}
  </div>

  {ep_section}
  {ai_report_html}

  <div class="footer">
    <span>Generated by BlindSpot · Team Cold Start (Winter Hacks)</span>
    <span>Playwright · Pillow · FastAPI · AWS Strands Agents SDK</span>
  </div>
</body>
</html>"""


async def render_pdf_bytes(job: ScanJob, screenshots_dir: Path) -> bytes:
    """Render a self-contained A4 PDF report using Playwright Chromium."""
    html_doc = _build_report_html(job, screenshots_dir)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            page = await browser.new_page()
            await page.set_content(html_doc, wait_until="load")
            pdf_bytes = await page.pdf(
                format="A4",
                print_background=True,
                margin={
                    "top": "14mm",
                    "right": "12mm",
                    "bottom": "14mm",
                    "left": "12mm",
                },
            )
            return pdf_bytes
        finally:
            await browser.close()
