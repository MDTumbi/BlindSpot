# BlindSpot

**3-Layer End-to-End Website Auditor from a Single URL**

**Live Demo:** [https://blindspot-neon.vercel.app](https://blindspot-neon.vercel.app)

BlindSpot crawls a website from a single URL and audits it across three layers—visual UI & accessibility, interactive flows & network reliability, and API/security posture—then produces an executive summary and a downloadable dual-audience A4 PDF report (plain-English + technical).

---

## Features

- **Layer 1 — Frontend UI & Accessibility**
  - Audits both **desktop (`1440×900`)** and **mobile (`390×844`)** viewports.
  - Detects horizontal overflow/layout breaks, missing `alt` text, unlabeled buttons/links/form inputs, WCAG AA text contrast violations, positive `tabindex`, and keyboard focus traps.
  - Generates **per-issue cropped screenshots** highlighting each defect with exact `(x, y, width × height px)` coordinates and page location.

- **Layer 2 — Interactive Flows & Network**
  - Safely fills visible text/email/search inputs and clicks non-destructive controls (skipping actions like `delete`, `logout`, `checkout`, and `pay`).
  - Detects **uncaught JS crashes**, **CORS errors**, **broken images/assets**, **4xx/5xx API failures**, and **unresponsive buttons** that produce no observable effect.
  - Records discovered API endpoints for Layer 3.

- **Layer 3 — Backend API & Security Surface**
  - Checks HTTP security headers (`HSTS`, `CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), wildcard CORS with credentials, server/framework version leaks, and response latency.
  - Safely probes discovered same-origin API endpoints for unauthenticated access on sensitive-looking paths, debug/stack-trace leakage, and `500` crashes on empty `{}` or malformed JSON payloads.
  - Renders compact monospace **HTTP Evidence** snippets on every Layer 3 finding.

- **Automatic Multi-Page Crawl & Deduplication**
  - Automatically discovers and crawls up to 15 unique same-origin pages across both Layer 1 and Layer 2.
  - Deduplicates discovered API endpoints by `(method, origin + path)` before Layer 3 probing, and deduplicates repeated cross-page findings with a page count.

- **Executive Synthesis (AWS Strands Agents)**
  - Uses the open-source [`strands-agents`](https://github.com/strands-agents/sdk-python) SDK with custom `@tool` functions (`get_scan_summary`, `get_top_findings`).
  - Supports free-tier LLM providers (`GEMINI_API_KEY`, `GROQ_API_KEY`, or local **Ollama**) with a deterministic fallback summary when no key is configured.

- **Downloadable Dual-Audience PDF Report**
  - Exports a self-contained A4 PDF via Playwright Chromium combining **plain-English impact explanations** for non-technical stakeholders with **technical details, cropped evidence, coordinates, HTTP snippets, and recommended fixes**.

- **Authentication & Private Scan History**
  - Email/Password sign-up with **6-digit email OTP verification** (via SMTP) and salted `scrypt` password hashing.
  - Optional **Google OAuth 2.0** and **GitHub OAuth 2.0** sign-in.
  - Strict per-user scan history isolation and revocable SQLite sessions.

---

## Tech Stack

- **Backend:** Python 3.12, FastAPI, Playwright, Pillow, HTTPX, SQLite, AWS Strands Agents
- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons

---

## Quickstart

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python -m playwright install chromium
copy .env.example .env
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:3000`**, create an account (or sign in), enter a URL, and click **Run Audit**.

---

## Environment Variables (`backend/.env`)

All variables are optional unless using that specific integration:

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` / `GROQ_API_KEY` | Optional free-tier LLM key for Strands Agents |
| `OLLAMA_HOST` / `OLLAMA_MODEL` | Optional local Ollama endpoint and model |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google OAuth 2.0 sign-in |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | Optional GitHub OAuth 2.0 sign-in |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` | Optional SMTP settings for OTP & auth emails |
| `FRONTEND_ORIGIN` | Frontend URL for OAuth redirects (default: `http://localhost:3000`) |
| `BACKEND_PUBLIC_URL` | Public backend URL for OAuth callbacks (default: `http://localhost:8000`) |

---

## Safety Note

Only scan websites you own or have explicit permission to audit. Layer 2 skips destructive button labels and Layer 3 performs non-destructive edge-case checks on same-origin endpoints only.
