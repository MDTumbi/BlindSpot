from __future__ import annotations

import time
from typing import Any
from urllib.parse import urlparse
import httpx

from ..models import Issue

REQUIRED_SECURITY_HEADERS: dict[str, tuple[str, str, str]] = {
    "x-content-type-options": (
        "medium",
        "Missing X-Content-Type-Options header",
        "Add 'X-Content-Type-Options: nosniff' to prevent MIME-sniffing.",
    ),
    "x-frame-options": (
        "medium",
        "Missing X-Frame-Options header",
        "Add 'X-Frame-Options: DENY' or 'SAMEORIGIN' (or CSP frame-ancestors) to prevent clickjacking.",
    ),
    "content-security-policy": (
        "medium",
        "Missing Content-Security-Policy (CSP) header",
        "Define a strict Content-Security-Policy header to mitigate XSS and data injection risks.",
    ),
    "referrer-policy": (
        "low",
        "Missing Referrer-Policy header",
        "Add 'Referrer-Policy: strict-origin-when-cross-origin' to limit referrer data leakage.",
    ),
}

SENSITIVE_PATH_HINTS = (
    "/admin",
    "/user",
    "/users",
    "/account",
    "/profile",
    "/settings",
    "/order",
    "/orders",
    "/private",
    "/dashboard",
    "/config",
)

STACK_TRACE_MARKERS = (
    "traceback (most recent call last)",
    "at object.",
    "syntaxerror:",
    "typeerror:",
    "sqlite_error",
    "postgresql",
    "mysql",
    "exception in thread",
)


def _check_headers(
    url: str,
    headers: httpx.Headers,
    is_https: bool,
    add_issue: Any,
) -> None:
    lower_headers = {k.lower(): v for k, v in headers.items()}

    if is_https and "strict-transport-security" not in lower_headers:
        add_issue(
            severity="medium",
            category="Security Headers",
            title="Missing Strict-Transport-Security (HSTS) header",
            description=f"{url} is served over HTTPS without an HSTS header.",
            target=url,
            recommendation="Add 'Strict-Transport-Security: max-age=31536000; includeSubDomains'.",
            metadata={"http_evidence": f"GET {url} -> HTTPS | Missing: Strict-Transport-Security"},
        )

    for header_key, (sev, title, rec) in REQUIRED_SECURITY_HEADERS.items():
        if header_key not in lower_headers:
            add_issue(
                severity=sev,
                category="Security Headers",
                title=title,
                description=f"Response from {url} did not include the '{header_key}' header.",
                target=url,
                recommendation=rec,
                metadata={"http_evidence": f"GET {url} | Missing: {header_key}"},
            )

    # Check overly permissive CORS
    acao = lower_headers.get("access-control-allow-origin", "")
    acac = lower_headers.get("access-control-allow-credentials", "").lower()
    if acao == "*" and acac == "true":
        add_issue(
            severity="high",
            category="CORS Security",
            title="Wildcard CORS origin combined with credentials",
            description=f"{url} sets Access-Control-Allow-Origin: * alongside Allow-Credentials: true.",
            target=url,
            recommendation="Restrict Access-Control-Allow-Origin to explicit trusted origins.",
        )

    # Check server/framework version disclosure
    for leak_key in ("x-powered-by", "server"):
        val = lower_headers.get(leak_key, "")
        if val and any(ch.isdigit() for ch in val):
            add_issue(
                severity="low",
                category="Info Disclosure",
                title=f"Version header exposed ({leak_key})",
                description=f"{url} returned '{leak_key}: {val}', which exposes server/framework version info.",
                target=url,
                recommendation=f"Remove or genericize the '{leak_key}' response header in production.",
            )


def _check_latency(url: str, elapsed_ms: float, add_issue: Any) -> None:
    if elapsed_ms > 5000:
        add_issue(
            severity="high",
            category="Latency",
            title=f"Very slow response ({int(elapsed_ms)}ms)",
            description=f"GET {url} took {int(elapsed_ms)}ms to respond (> 5000ms threshold).",
            target=url,
            recommendation="Profile database queries, add caching, or optimize upstream API latency.",
            metadata={"latency_ms": round(elapsed_ms, 1)},
        )
    elif elapsed_ms > 2000:
        add_issue(
            severity="medium",
            category="Latency",
            title=f"Slow response ({int(elapsed_ms)}ms)",
            description=f"GET {url} took {int(elapsed_ms)}ms to respond (> 2000ms threshold).",
            target=url,
            recommendation="Consider caching, pagination, or compression to keep responses under 500ms.",
            metadata={"latency_ms": round(elapsed_ms, 1)},
        )


def _looks_like_stack_trace(body: str) -> str | None:
    lower = body[:2000].lower()
    for marker in STACK_TRACE_MARKERS:
        if marker in lower:
            return marker
    return None


async def run_layer3_scan(
    url: str, discovered_endpoints: list[dict[str, Any]]
) -> list[Issue]:
    """Run Layer 3 safe API & security surface audit on the target URL and same-origin endpoints."""
    issues: list[Issue] = []
    seen_keys: set[str] = set()
    issue_counter = 1

    parsed_base = urlparse(url)
    base_origin = f"{parsed_base.scheme}://{parsed_base.netloc}"
    is_https = parsed_base.scheme == "https"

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
                id=f"L3-{issue_counter}",
                layer=3,
                severity=severity,  # type: ignore[arg-type]
                category=category,
                title=title,
                description=description,
                target=target,
                viewport="all",
                page_url=url,
                location=f"HTTP Response Header ({urlparse(target or url).path or '/'})"
                if category in ("Security Headers", "CORS Security", "Info Disclosure")
                else f"API Endpoint ({urlparse(target or url).path or '/'})",
                recommendation=recommendation,
                metadata=metadata or {},
            )
        )
        issue_counter += 1

    is_local = parsed_base.hostname in ("localhost", "127.0.0.1", "::1")
    timeout = httpx.Timeout(10.0, connect=5.0)
    async with httpx.AsyncClient(
        timeout=timeout, follow_redirects=True, trust_env=not is_local
    ) as client:
        # 1. Main target URL headers & latency
        try:
            t0 = time.perf_counter()
            resp = await client.get(url)
            elapsed_ms = (time.perf_counter() - t0) * 1000
            _check_headers(url, resp.headers, is_https, add_issue)
            _check_latency(url, elapsed_ms, add_issue)
        except Exception as exc:
            add_issue(
                severity="high",
                category="Connectivity",
                title="Target URL unreachable via HTTP probe",
                description=f"Could not complete GET {url}: {str(exc)[:200]}",
                target=url,
                recommendation="Verify the target server is reachable and accepting connections.",
            )

        # 2. Safe probing of discovered same-origin API endpoints (capped at 10)
        same_origin_eps = [
            ep
            for ep in discovered_endpoints
            if str(ep.get("url", "")).startswith(base_origin)
        ][:10]

        for ep in same_origin_eps:
            ep_url = str(ep["url"])
            ep_method = str(ep.get("method", "GET")).upper()
            ep_path = urlparse(ep_url).path.lower()

            try:
                t0 = time.perf_counter()
                probe_resp = await client.get(ep_url)
                elapsed_ms = (time.perf_counter() - t0) * 1000
                _check_latency(ep_url, elapsed_ms, add_issue)

                # Unauthenticated access heuristic on sensitive-looking paths
                if probe_resp.status_code == 200 and any(
                    hint in ep_path for hint in SENSITIVE_PATH_HINTS
                ):
                    add_issue(
                        severity="medium",
                        category="Auth Check",
                        title="Potentially unprotected endpoint returns HTTP 200",
                        description=(
                            f"Unauthenticated GET {ep_url} returned HTTP 200 on a path "
                            f"that looks sensitive ({ep_path})."
                        ),
                        target=ep_url,
                        recommendation="Verify whether this endpoint should require authentication/authorization (401/403).",
                        metadata={"status": probe_resp.status_code},
                    )

                # Check if response leaks stack trace/debug details
                marker = _looks_like_stack_trace(probe_resp.text)
                if marker:
                    add_issue(
                        severity="high",
                        category="Error Leakage",
                        title="Endpoint response exposes debug/stack-trace details",
                        description=f"GET {ep_url} body contained debug marker '{marker}'.",
                        target=ep_url,
                        recommendation="Disable debug tracebacks in API responses and return generic error messages.",
                    )

                # Safe edge-case probe for write endpoints: empty JSON & malformed JSON
                if ep_method in ("POST", "PUT", "PATCH"):
                    for probe_label, raw_body in [
                        ("empty JSON object {}", b"{}"),
                        ("malformed JSON payload", b"{invalid"),
                    ]:
                        try:
                            edge_resp = await client.request(
                                ep_method,
                                ep_url,
                                content=raw_body,
                                headers={"Content-Type": "application/json"},
                            )
                            if edge_resp.status_code >= 500:
                                add_issue(
                                    severity="critical",
                                    category="API Edge Case",
                                    title=f"HTTP {edge_resp.status_code} on {probe_label}",
                                    description=(
                                        f"{ep_method} {ep_url} crashed with HTTP {edge_resp.status_code} "
                                        f"when sent {probe_label}."
                                    ),
                                    target=ep_url,
                                    recommendation="Validate incoming JSON payloads and return HTTP 400/422 instead of 500.",
                                    metadata={
                                        "method": ep_method,
                                        "probe": probe_label,
                                        "status": edge_resp.status_code,
                                    },
                                )
                        except Exception:
                            pass
            except Exception:
                pass

    return issues
