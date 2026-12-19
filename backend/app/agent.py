from __future__ import annotations

import os
from collections import OrderedDict
from typing import Any

from dotenv import load_dotenv

from .models import Issue, ScanJob

load_dotenv()


def _build_deterministic_report(job: ScanJob) -> str:
    """Fallback executive summary when no free-tier LLM key / Ollama is configured."""
    s = job.summary
    sev_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}

    # Group repeated identical findings by (severity, layer, title)
    grouped: OrderedDict[tuple[str, int, str], dict[str, Any]] = OrderedDict()
    for issue in sorted(
        job.issues,
        key=lambda i: (sev_order.get(i.severity, 4), i.layer, i.title),
    ):
        key = (issue.severity, issue.layer, issue.title)
        if key not in grouped:
            grouped[key] = {
                "issue": issue,
                "count": 0,
                "viewports": [],
                "targets": [],
            }
        entry = grouped[key]
        entry["count"] += 1
        if issue.viewport and issue.viewport not in entry["viewports"]:
            entry["viewports"].append(issue.viewport)
        if issue.target and issue.target not in entry["targets"] and len(entry["targets"]) < 3:
            entry["targets"].append(issue.target)

    top_groups = list(grouped.values())[:5]

    lines = [
        f"## BlindSpot Executive Audit — `{job.url}`",
        "",
        f"**Overall Health Score:** `{s.score}/100` | "
        f"**Total Issues:** `{s.total_issues}` "
        f"(Critical: `{s.critical}`, High: `{s.high}`, Medium: `{s.medium}`, Low: `{s.low}`)",
        "",
        f"- **Layer 1 (UI & Accessibility):** {s.layer_counts.get('1', 0)} issues",
        f"- **Layer 2 (Interactive Flows):** {s.layer_counts.get('2', 0)} issues",
        f"- **Layer 3 (API & Security):** {s.layer_counts.get('3', 0)} issues",
        f"- **Discovered API Endpoints:** {len(job.discovered_endpoints)}",
        "",
    ]

    if top_groups:
        lines.append("### Top Priority Fixes")
        for idx, entry in enumerate(top_groups, start=1):
            issue: Issue = entry["issue"]
            count: int = entry["count"]
            count_tag = f" (×{count})" if count > 1 else ""
            ctx_parts: list[str] = []
            if entry["viewports"]:
                ctx_parts.append("/".join(entry["viewports"]))
            if entry["targets"]:
                sample = ", ".join(entry["targets"][:2])
                if len(entry["targets"]) > 2:
                    sample += ", …"
                ctx_parts.append(sample)
            ctx_str = f" — `{'; '.join(ctx_parts)}`" if ctx_parts else ""
            rec = issue.recommendation or "Investigate and resolve this finding."
            lines.append(
                f"{idx}. **[{issue.severity.upper()} · L{issue.layer}] {issue.title}{count_tag}**"
                f"{ctx_str}: {rec}"
            )
    else:
        lines.append("### Result")
        lines.append("No issues were detected across the enabled audit layers.")

    lines.extend(
        [
            "",
            "> Built with AWS Strands Agents SDK. Deterministic summary shown; add a free "
            "`GEMINI_API_KEY`, `GROQ_API_KEY`, or local Ollama in `backend/.env` for live LLM synthesis.",
        ]
    )
    return "\n".join(lines)


def _try_strands_agent(job: ScanJob) -> str | None:
    """Use AWS Strands Agents SDK with a $0 LLM provider if configured."""
    try:
        from strands import Agent, tool
    except Exception:
        return None

    summary_dict: dict[str, Any] = {
        "url": job.url,
        "score": job.summary.score,
        "counts": {
            "total": job.summary.total_issues,
            "critical": job.summary.critical,
            "high": job.summary.high,
            "medium": job.summary.medium,
            "low": job.summary.low,
        },
        "layer_counts": job.summary.layer_counts,
        "discovered_endpoints": len(job.discovered_endpoints),
    }
    compact_issues = [
        {
            "id": i.id,
            "layer": i.layer,
            "severity": i.severity,
            "category": i.category,
            "title": i.title,
            "target": i.target,
            "recommendation": i.recommendation,
        }
        for i in job.issues[:25]
    ]

    @tool
    def get_scan_summary() -> dict[str, Any]:
        """Return overall BlindSpot scan score, severity counts, and layer totals."""
        return summary_dict

    @tool
    def get_top_findings() -> list[dict[str, Any]]:
        """Return up to 25 detected issues across UI, Interactive Flows, and API layers."""
        return compact_issues

    model = None
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    ollama_host = os.getenv("OLLAMA_HOST", "").strip()

    try:
        if gemini_key:
            from strands.models.gemini import GeminiModel

            model = GeminiModel(
                client_args={"api_key": gemini_key},
                model_id="gemini-2.0-flash",
            )
        elif groq_key:
            from strands.models.openai import OpenAIModel

            model = OpenAIModel(
                client_args={
                    "api_key": groq_key,
                    "base_url": "https://api.groq.com/openai/v1",
                },
                model_id="llama-3.3-70b-versatile",
            )
        elif ollama_host:
            from strands.models.ollama import OllamaModel

            model = OllamaModel(
                host=ollama_host,
                model_id=os.getenv("OLLAMA_MODEL", "llama3.2"),
            )
        else:
            return None

        agent = Agent(
            model=model,
            tools=[get_scan_summary, get_top_findings],
            system_prompt=(
                "You are BlindSpot AI, a senior web QA and security auditor built with "
                "AWS Strands Agents. Call get_scan_summary and get_top_findings, then "
                "produce a concise Markdown executive report with: (1) Overall Verdict, "
                "(2) Top 5 Prioritized Fixes across UI, Flows, and API, and (3) Quick Win checklist."
            ),
        )
        result = agent(f"Generate the audit report for {job.url}.")
        return str(result)
    except Exception:
        return None


def generate_ai_report(job: ScanJob) -> str:
    """Generate an executive report via AWS Strands Agents, with safe deterministic fallback."""
    llm_report = _try_strands_agent(job)
    if llm_report:
        return llm_report
    return _build_deterministic_report(job)
