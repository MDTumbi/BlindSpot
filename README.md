# BlindSpot

**3-Layer End-to-End Website Auditor from a Single URL**  
Built solo by **Team Cold Start** (Team Code: `BGFFFT`) for **Winter Hacks (WeMakeDevs × AWS Builder Center)**.

---

## What BlindSpot Does

Give BlindSpot any URL and it runs a 3-layer automated audit powered by **Playwright**, **Pillow**, **FastAPI**, **Next.js**, and **AWS Strands Agents** (open-source):

1. **Layer 1 — Frontend UI & Accessibility**
   - Audits both **desktop (`1440×900`)** and **mobile (`390×844`)** viewports.
   - Detects horizontal overflow/layout breaks, missing `alt` text, unlabeled buttons/links/form inputs, WCAG AA text contrast violations, positive `tabindex`, and keyboard focus traps.
   - Annotates screenshots with color-coded `#idx` bounding boxes using **Pillow**.

2. **Layer 2 — Interactive Flows & Network**
   - Safely fills visible text/email/search inputs and clicks non-destructive controls (skipping keywords like `delete`, `logout`, `checkout`, `pay`).
   - Captures **uncaught JS crashes**, **CORS errors**, **broken images/assets**, and **4xx/5xx API failures**, and records discovered API endpoints for Layer 3.

3. **Layer 3 — Backend API & Security Surface**
   - Checks HTTP security headers (`HSTS`, `CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), permissive CORS, server/framework version disclosure, and response latency.
   - Safely probes discovered same-origin API endpoints for unauthenticated access on sensitive-looking paths, debug/stack-trace leakage, and `500` crashes on empty `{}` or malformed JSON payloads.

4. **AWS Strands Agents — Executive Audit Report**
   - Uses AWS's open-source [`strands-agents`](https://github.com/strands-agents/sdk-python) SDK with custom `@tool` functions (`get_scan_summary`, `get_top_findings`).
   - Supports **$0 LLM providers** (`GEMINI_API_KEY`, `GROQ_API_KEY`, or local **Ollama**) with a deterministic fallback report if no API key is configured.

---

## Tech Stack

- **Backend & Scanners:** Python 3.12, FastAPI, Playwright, Pillow, HTTPX, SQLite, **AWS Strands Agents**
- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS, Lucide Icons
- **Cost:** `$0` (runs locally with AWS open-source `strands-agents` + optional free-tier LLM APIs)

---

## Quickstart

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python -m playwright install chromium
copy .env.example .env  # Optional: add GEMINI_API_KEY, GROQ_API_KEY, or Ollama host
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:3000`**, enter a URL, choose your layers, and click **Run Audit**.

---

## Hackathon Disclosure
- **Team:** Cold Start (Solo)
- **AWS / AWS Open-Source Tools Used:** AWS Strands Agents (`strands-agents` & `strands-agents-tools`)
- **AI Coding Tools Disclosure:** Built with assistance from Antigravity (Google DeepMind) for scaffolding, scanner implementation, and debugging.
