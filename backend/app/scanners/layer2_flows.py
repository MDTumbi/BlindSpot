from __future__ import annotations

from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from playwright.async_api import async_playwright, Request, Response

from ..models import Issue

SKIP_KEYWORDS = (
    "delete",
    "remove",
    "destroy",
    "logout",
    "log out",
    "sign out",
    "signout",
    "unsubscribe",
    "purchase",
    "checkout",
    "pay ",
)


def _is_safe_label(text: str) -> bool:
    lower = text.strip().lower()
    return not any(kw in lower for kw in SKIP_KEYWORDS)


async def run_layer2_scan(
    url: str, job_id: str, screenshots_dir: Path
) -> tuple[list[Issue], list[dict[str, Any]], dict[str, str]]:
    """Run Layer 2 Interactive Flow scan: JS crashes, CORS, broken assets, 4xx/5xx APIs."""
    job_dir = screenshots_dir / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    issues: list[Issue] = []
    seen_keys: set[str] = set()
    discovered_endpoints: dict[str, dict[str, Any]] = {}
    screenshots: dict[str, str] = {}
    issue_counter = 1
    current_action = "Initial page load"

    parsed_base = urlparse(url)
    base_origin = f"{parsed_base.scheme}://{parsed_base.netloc}"

    def add_issue(
        severity: str,
        category: str,
        title: str,
        description: str,
        target: str | None = None,
        recommendation: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        nonlocal issue_counter
        dedup_key = f"{category}:{title}:{target or ''}"
        if dedup_key in seen_keys:
            return
        seen_keys.add(dedup_key)
        issues.append(
            Issue(
                id=f"L2-{issue_counter}",
                layer=2,
                severity=severity,  # type: ignore[arg-type]
                category=category,
                title=title,
                description=description,
                target=target,
                viewport="desktop",
                page_url=url,
                location=f"{parsed_base.path or '/'} → {current_action}",
                screenshot_path=f"/screenshots/{job_id}/layer2_flow.png",
                recommendation=recommendation,
                metadata=metadata or {},
            )
        )
        issue_counter += 1

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1440, "height": 900})
        page = await context.new_page()

        def on_page_error(exc: Exception) -> None:
            add_issue(
                severity="critical",
                category="JS Crash",
                title="Uncaught JavaScript exception",
                description=f"During '{current_action}': {str(exc)[:300]}",
                target=page.url,
                recommendation="Check browser console stack trace and add error handling / null guards.",
            )

        def on_console(msg: Any) -> None:
            if msg.type != "error":
                return
            text = msg.text or ""
            lower = text.lower()
            if "cors" in lower or "access-control-allow-origin" in lower:
                add_issue(
                    severity="high",
                    category="CORS Error",
                    title="CORS policy blocked request",
                    description=f"During '{current_action}': {text[:300]}",
                    target=page.url,
                    recommendation="Configure Access-Control-Allow-Origin and preflight OPTIONS headers on the backend.",
                )
            elif "failed to load resource" not in lower:
                add_issue(
                    severity="high",
                    category="Console Error",
                    title="Console error logged",
                    description=f"During '{current_action}': {text[:300]}",
                    target=page.url,
                    recommendation="Resolve the console error to prevent broken client-side state.",
                )

        def on_request_failed(req: Request) -> None:
            failure = req.failure or "Request failed"
            if "ERR_ABORTED" in failure:
                return
            is_cors = "CORS" in failure.upper() or "BLOCKED" in failure.upper()
            add_issue(
                severity="high" if is_cors else "medium",
                category="CORS Error" if is_cors else "Broken Asset",
                title=f"Failed {req.resource_type} request",
                description=f"During '{current_action}': {req.method} {req.url} failed ({failure}).",
                target=req.url,
                recommendation="Verify the asset/API URL, DNS/server availability, and CORS headers.",
            )

        def on_response(resp: Response) -> None:
            req = resp.request
            status = resp.status
            if req.resource_type in ("xhr", "fetch") or "application/json" in (
                resp.headers.get("content-type", "").lower()
            ):
                ep_key = f"{req.method} {resp.url.split('?')[0]}"
                discovered_endpoints[ep_key] = {
                    "method": req.method,
                    "url": resp.url,
                    "status": status,
                    "resource_type": req.resource_type,
                }

            if status >= 500:
                add_issue(
                    severity="critical",
                    category="API 5xx Error",
                    title=f"HTTP {status} Server Error on {req.method}",
                    description=f"During '{current_action}': {req.method} {resp.url} returned HTTP {status}.",
                    target=resp.url,
                    recommendation="Inspect backend logs for unhandled exceptions on this endpoint.",
                    metadata={"status": status, "method": req.method},
                )
            elif status >= 400:
                is_asset = req.resource_type in ("image", "stylesheet", "script", "font")
                add_issue(
                    severity="medium" if is_asset else "high",
                    category="Broken Asset" if is_asset else "API 4xx Error",
                    title=f"HTTP {status} on {req.resource_type} ({req.method})",
                    description=f"During '{current_action}': {req.method} {resp.url} returned HTTP {status}.",
                    target=resp.url,
                    recommendation="Fix broken asset path or handle client request/auth error gracefully.",
                    metadata={"status": status, "method": req.method},
                )

        page.on("pageerror", on_page_error)
        page.on("console", on_console)
        page.on("requestfailed", on_request_failed)
        request_counter = 0

        def on_request(_req: Request) -> None:
            nonlocal request_counter
            request_counter += 1

        page.on("request", on_request)
        page.on("response", on_response)

        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=25000)
            try:
                await page.wait_for_load_state("networkidle", timeout=4000)
            except Exception:
                pass

            # Fill visible non-password text/email/search inputs safely
            current_action = "Form input interaction"
            inputs = page.locator(
                'input[type="text"]:visible, input[type="email"]:visible, input[type="search"]:visible, input:not([type]):visible'
            )
            input_count = min(await inputs.count(), 4)
            for idx in range(input_count):
                inp = inputs.nth(idx)
                try:
                    itype = (await inp.get_attribute("type") or "text").lower()
                    val = "test@example.com" if itype == "email" else "blindspot"
                    await inp.fill(val, timeout=1500)
                except Exception:
                    pass

            # Click up to 8 safe visible buttons / interactive controls
            buttons = page.locator('button:visible, [role="button"]:visible, input[type="submit"]:visible')
            btn_count = min(await buttons.count(), 8)
            for idx in range(btn_count):
                btn = buttons.nth(idx)
                try:
                    label = (await btn.inner_text(timeout=1000) or await btn.get_attribute("aria-label") or f"button#{idx}").strip()
                    if not _is_safe_label(label):
                        continue
                    current_action = f"Click '{label[:40]}'"
                    before_url = page.url
                    before_req_count = request_counter
                    try:
                        before_dom = await page.evaluate(
                            "() => document.body ? document.body.innerHTML.length : 0"
                        )
                    except Exception:
                        before_dom = -1

                    await btn.click(timeout=2000)
                    await page.wait_for_timeout(500)

                    after_url = page.url
                    after_req_count = request_counter
                    try:
                        after_dom = await page.evaluate(
                            "() => document.body ? document.body.innerHTML.length : 0"
                        )
                    except Exception:
                        after_dom = before_dom

                    # Flag button if clicking it caused zero observable effect
                    if (
                        after_url == before_url
                        and after_req_count == before_req_count
                        and before_dom != -1
                        and after_dom == before_dom
                    ):
                        add_issue(
                            severity="low",
                            category="Interactive Flow",
                            title="Possibly unresponsive button",
                            description=f"Clicking button '{label[:40]}' produced no navigation, DOM change, or network request.",
                            target=f"button:{label[:40]}",
                            recommendation="Verify this button has a working click handler or remove dead UI controls.",
                        )

                    # If click navigated off-origin, return to base URL
                    if not page.url.startswith(base_origin):
                        await page.goto(url, wait_until="domcontentloaded", timeout=15000)
                except Exception:
                    pass

            # Check for broken images (naturalWidth === 0)
            current_action = "Broken image check"
            try:
                broken_imgs = await page.evaluate(
                    """() => {
                        return Array.from(document.querySelectorAll('img'))
                            .filter(img => img.complete && img.naturalWidth === 0 && img.getAttribute('src'))
                            .slice(0, 8)
                            .map(img => img.getAttribute('src'));
                    }"""
                )
            except Exception:
                broken_imgs = []
            for src in broken_imgs:
                add_issue(
                    severity="medium",
                    category="Broken Asset",
                    title="Broken image failed to render",
                    description=f"Image element has naturalWidth === 0 for src: {src}",
                    target=src,
                    recommendation="Verify the image URL exists and returns a valid image Content-Type.",
                )

            flow_shot = job_dir / "layer2_flow.png"
            await page.screenshot(path=str(flow_shot), full_page=False)
            screenshots["layer2_flow"] = f"/screenshots/{job_id}/layer2_flow.png"
        finally:
            await context.close()
            await browser.close()

    return issues, list(discovered_endpoints.values()), screenshots
