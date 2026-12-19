from __future__ import annotations

from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from PIL import Image, ImageDraw, ImageFont
from playwright.async_api import async_playwright, Page

from ..models import BoundingBox, Issue

SEVERITY_COLORS: dict[str, tuple[int, int, int]] = {
    "critical": (220, 38, 38),
    "high": (234, 88, 12),
    "medium": (217, 119, 6),
    "low": (37, 99, 235),
}

DOM_AUDIT_JS = """
() => {
  const issues = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scrollW = document.documentElement.scrollWidth;

  const isVisible = (el) => {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const getSelector = (el) => {
    if (el.id) return '#' + el.id;
    let sel = el.tagName.toLowerCase();
    if (el.className && typeof el.className === 'string') {
      const cls = el.className.trim().split(/\\s+/).slice(0, 2).join('.');
      if (cls) sel += '.' + cls;
    }
    return sel;
  };

  const getLandmark = (el) => {
    const lm = el.closest('header, nav, main, footer, form, section, aside');
    return lm ? lm.tagName.toLowerCase() : 'body';
  };

  const toBox = (rect) => ({
    x: Math.max(0, rect.left),
    y: Math.max(0, rect.top),
    width: Math.max(4, Math.min(rect.width, vw)),
    height: Math.max(4, Math.min(rect.height, vh)),
  });

  // 1. Horizontal overflow / layout breaks
  if (scrollW > vw + 2) {
    const offenders = [];
    for (const el of document.querySelectorAll('*')) {
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 2 && r.width < scrollW) {
        offenders.push({ el, r, overflow: Math.round(r.right - vw) });
      }
    }
    offenders.sort((a, b) => b.overflow - a.overflow);
    if (offenders.length > 0) {
      const top = offenders[0];
      issues.push({
        severity: 'high',
        category: 'Layout Break',
        title: `Horizontal overflow (+${top.overflow}px beyond viewport)`,
        description: `Page scrollWidth (${scrollW}px) exceeds viewport (${vw}px). Element ${getSelector(top.el)} overflows by ${top.overflow}px.`,
        target: getSelector(top.el),
        bbox: toBox(top.r),
        recommendation: 'Add max-width: 100%, overflow-x checks, or responsive flex/grid wrapping.'
      });
    } else {
      issues.push({
        severity: 'high',
        category: 'Layout Break',
        title: `Horizontal overflow (${scrollW}px > ${vw}px)`,
        description: `Document width (${scrollW}px) exceeds viewport width (${vw}px), causing horizontal scrolling.`,
        target: 'html',
        bbox: { x: 0, y: 0, width: vw, height: 40 },
        recommendation: 'Inspect wide containers or fixed pixel widths on smaller viewports.'
      });
    }
  }

  // 2. Missing image alt text
  let imgCount = 0;
  for (const img of document.querySelectorAll('img')) {
    if (imgCount >= 8) break;
    if (!isVisible(img)) continue;
    if (img.getAttribute('aria-hidden') === 'true' || img.getAttribute('role') === 'presentation') continue;
    const alt = img.getAttribute('alt');
    if (alt === null || alt.trim() === '') {
      const r = img.getBoundingClientRect();
      if (r.top < vh * 2) {
        issues.push({
          severity: 'medium',
          category: 'Accessibility',
          title: 'Image missing alt attribute',
          description: `Visible <img> (${getSelector(img)}) has no descriptive alt text for screen readers.`,
          target: getSelector(img),
          bbox: toBox(r),
          recommendation: 'Add a concise alt="..." attribute, or alt="" with role="presentation" if decorative.'
        });
        imgCount++;
      }
    }
  }

  // 3. Buttons & links without accessible labels
  let btnCount = 0;
  for (const el of document.querySelectorAll('button, a[href]')) {
    if (btnCount >= 8) break;
    if (!isVisible(el)) continue;
    const text = (el.innerText || el.textContent || '').trim();
    const aria = (el.getAttribute('aria-label') || '').trim();
    const title = (el.getAttribute('title') || '').trim();
    const labelledBy = el.getAttribute('aria-labelledby');
    const imgAlt = el.querySelector('img[alt]:not([alt=""])');
    if (!text && !aria && !title && !labelledBy && !imgAlt) {
      const r = el.getBoundingClientRect();
      if (r.top < vh * 2) {
        issues.push({
          severity: 'high',
          category: 'Accessibility',
          title: `Unlabeled ${el.tagName.toLowerCase()} element`,
          description: `Interactive ${el.tagName.toLowerCase()} (${getSelector(el)}) has no visible text or aria-label.`,
          target: getSelector(el),
          bbox: toBox(r),
          recommendation: 'Provide visible button/link text or an aria-label attribute.'
        });
        btnCount++;
      }
    }
  }

  // 4. Form inputs without labels
  let inputCount = 0;
  for (const inp of document.querySelectorAll('input, select, textarea')) {
    if (inputCount >= 6) break;
    if (inp.type === 'hidden' || !isVisible(inp)) continue;
    const id = inp.id;
    const hasForLabel = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
    const hasWrapLabel = inp.closest('label');
    const aria = (inp.getAttribute('aria-label') || '').trim();
    const labelledBy = inp.getAttribute('aria-labelledby');
    if (!hasForLabel && !hasWrapLabel && !aria && !labelledBy) {
      const r = inp.getBoundingClientRect();
      issues.push({
        severity: 'high',
        category: 'Accessibility',
        title: `Form ${inp.tagName.toLowerCase()} missing label`,
        description: `Input (${getSelector(inp)}) has no associated <label>, aria-label, or aria-labelledby.`,
        target: getSelector(inp),
        bbox: toBox(r),
        recommendation: 'Associate a <label for="..."> or add aria-label (placeholder alone is not enough).'
      });
      inputCount++;
    }
  }

  // 5. Contrast check (WCAG AA)
  const parseRgba = (str) => {
    const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if (!m) return null;
    return [parseInt(m[1]), parseInt(m[2]), parseInt(m[3]), m[4] !== undefined ? parseFloat(m[4]) : 1];
  };
  const luminance = ([r, g, b]) => {
    const a = [r, g, b].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  };
  const getBg = (el) => {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const c = parseRgba(window.getComputedStyle(cur).backgroundColor);
      if (c && c[3] > 0.1) return c;
      cur = cur.parentElement;
    }
    return [255, 255, 255, 1];
  };

  let contrastCount = 0;
  for (const el of document.querySelectorAll('p, span, a, button, h1, h2, h3, h4, li, label')) {
    if (contrastCount >= 6) break;
    if (!isVisible(el)) continue;
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join('');
    if (directText.length < 3) continue;
    const r = el.getBoundingClientRect();
    if (r.top >= vh || r.bottom <= 0) continue;

    const style = window.getComputedStyle(el);
    // Skip gradient-clipped transparent text (e.g. bg-clip-text text-transparent)
    if (style.webkitBackgroundClip === 'text' || style.backgroundClip === 'text') continue;
    const fg = parseRgba(style.color);
    if (!fg || fg[3] < 0.1) continue;
    const bg = getBg(el);
    if (!bg) continue;
    const l1 = luminance(fg);
    const l2 = luminance(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const fontSize = parseFloat(style.fontSize);
    const isBold = parseInt(style.fontWeight, 10) >= 700;
    const isLarge = fontSize >= 24 || (isBold && fontSize >= 18.66);
    const minRatio = isLarge ? 3.0 : 4.5;

    if (ratio < minRatio) {
      issues.push({
        severity: 'medium',
        category: 'Contrast',
        title: `Low text contrast (${ratio.toFixed(2)}:1 < ${minRatio}:1)`,
        description: `Text "${directText.slice(0, 35)}" on ${getSelector(el)} has contrast ${ratio.toFixed(2)}:1 (WCAG AA requires ${minRatio}:1).`,
        target: getSelector(el),
        bbox: toBox(r),
        recommendation: 'Darken text or lighten/darken background to meet WCAG AA contrast.'
      });
      contrastCount++;
    }
  }

  // 6. Positive tabindex anti-pattern
  const badTab = document.querySelector('[tabindex]');
  if (badTab) {
    for (const el of document.querySelectorAll('[tabindex]')) {
      const val = parseInt(el.getAttribute('tabindex') || '0', 10);
      if (val > 0 && isVisible(el)) {
        const r = el.getBoundingClientRect();
        issues.push({
          severity: 'low',
          category: 'Keyboard Navigation',
          title: `Positive tabindex="${val}" disrupts tab order`,
          description: `Element ${getSelector(el)} uses tabindex="${val}", which overrides natural DOM focus order.`,
          target: getSelector(el),
          bbox: toBox(r),
          recommendation: 'Use tabindex="0" or native interactive elements (<button>, <a>) instead.'
        });
        break;
      }
    }
  }

  return issues;
}
"""


async def _check_keyboard_trap(page: Page) -> list[dict[str, Any]]:
    """Press Tab up to 12 times and detect if focus gets stuck on a single element."""
    seen: list[str] = []
    for _ in range(12):
        await page.keyboard.press("Tab")
        active = await page.evaluate(
            """() => {
                const el = document.activeElement;
                if (!el || el === document.body || el === document.documentElement) return 'BODY';
                return el.tagName + '#' + (el.id || '') + '.' + (el.className || '');
            }"""
        )
        seen.append(active)

    non_body = [s for s in seen if s != "BODY"]
    if len(non_body) >= 6 and len(set(non_body[-5:])) == 1:
        return [
            {
                "severity": "critical",
                "category": "Keyboard Trap",
                "title": "Potential keyboard focus trap detected",
                "description": f"Pressing Tab repeatedly kept focus locked on {non_body[-1]}.",
                "target": non_body[-1],
                "bbox": None,
                "recommendation": "Ensure Tab/Shift+Tab and Escape can exit modals, menus, or custom widgets.",
            }
        ]
    return []


def _annotate_screenshot(
    raw_path: Path, annotated_path: Path, issues: list[Issue]
) -> None:
    """Draw color-coded bounding boxes and issue index badges on the screenshot."""
    img = Image.open(raw_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    for idx, issue in enumerate(issues, start=1):
        if not issue.bbox:
            continue
        x1 = max(0, int(issue.bbox.x))
        y1 = max(0, int(issue.bbox.y))
        x2 = min(img.width - 1, int(issue.bbox.x + issue.bbox.width))
        y2 = min(img.height - 1, int(issue.bbox.y + issue.bbox.height))
        if x2 <= x1 or y2 <= y1:
            continue

        color = SEVERITY_COLORS.get(issue.severity, (220, 38, 38))
        draw.rectangle([x1, y1, x2, y2], outline=color, width=3)

        label = f"#{idx}"
        label_y = max(0, y1 - 16)
        draw.rectangle([x1, label_y, x1 + 28, label_y + 16], fill=color)
        draw.text((x1 + 4, label_y + 2), label, fill=(255, 255, 255), font=font)

    img.save(annotated_path, format="PNG")


def _annotate_single_issue(
    raw_path: Path, issue_path: Path, issue: Issue
) -> None:
    """Crop a padded region around this issue's element and draw a highlight box."""
    if not issue.bbox:
        return
    issue_path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(raw_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()

    x1 = max(0, int(issue.bbox.x))
    y1 = max(0, int(issue.bbox.y))
    x2 = min(img.width - 1, int(issue.bbox.x + issue.bbox.width))
    y2 = min(img.height - 1, int(issue.bbox.y + issue.bbox.height))
    if x2 <= x1 or y2 <= y1:
        return

    color = SEVERITY_COLORS.get(issue.severity, (220, 38, 38))
    draw.rectangle([x1, y1, x2, y2], outline=color, width=3)

    tag = f"{issue.id}"
    tag_w = max(36, len(tag) * 7 + 10)
    label_y = max(0, y1 - 18)
    draw.rectangle([x1, label_y, x1 + tag_w, label_y + 18], fill=color)
    draw.text((x1 + 5, label_y + 3), tag, fill=(255, 255, 255), font=font)

    # Crop padded region around the highlighted element
    pad_x, pad_y = 90, 65
    cx1 = max(0, x1 - pad_x)
    cy1 = max(0, label_y - pad_y)
    cx2 = min(img.width, x2 + pad_x)
    cy2 = min(img.height, y2 + pad_y)
    cropped = img.crop((cx1, cy1, cx2, cy2))
    cropped.save(issue_path, format="PNG")


def stamp_annotation_summary(
    screenshots_dir: Path, job_id: str, issues: list[Issue]
) -> None:
    """Draw a compact L1/L2/L3 summary banner onto annotated screenshots when any layer has issues."""
    if not issues:
        return
    job_dir = screenshots_dir / job_id
    l1 = sum(1 for i in issues if i.layer == 1)
    l2 = sum(1 for i in issues if i.layer == 2)
    l3 = sum(1 for i in issues if i.layer == 3)
    banner_text = f"BlindSpot Findings  |  L1 UI: {l1}   L2 Flows: {l2}   L3 API/Sec: {l3}"
    font = ImageFont.load_default()

    for vp_name in ("desktop", "mobile"):
        annotated_path = job_dir / f"{vp_name}_annotated.png"
        if not annotated_path.exists():
            continue
        img = Image.open(annotated_path).convert("RGBA")
        overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        bar_h = 28
        draw.rectangle([0, img.height - bar_h, img.width, img.height], fill=(8, 9, 13, 215))
        draw.line([(0, img.height - bar_h), (img.width, img.height - bar_h)], fill=(84, 231, 139, 180), width=2)
        draw.text((12, img.height - bar_h + 8), banner_text, fill=(84, 231, 139, 255), font=font)
        combined = Image.alpha_composite(img, overlay).convert("RGB")
        combined.save(annotated_path, format="PNG")


SKIP_EXTENSIONS = (".pdf", ".zip", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".csv", ".doc", ".docx")


async def _discover_same_origin_links(page: Page, base_url: str, max_pages: int) -> list[str]:
    """Discover up to max_pages unique same-origin URLs starting with base_url."""
    urls: list[str] = [base_url]
    if max_pages <= 1:
        return urls
    parsed_base = urlparse(base_url)
    base_origin = f"{parsed_base.scheme}://{parsed_base.netloc}"
    try:
        hrefs: list[str] = await page.evaluate(
            "() => Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href') || '').slice(0, 60)"
        )
    except Exception:
        return urls

    seen = {base_url.rstrip("/")}
    for href in hrefs:
        if len(urls) >= max_pages:
            break
        raw = href.strip()
        if not raw or raw.startswith(("#", "mailto:", "tel:", "javascript:")):
            continue
        lower = raw.lower()
        if "logout" in lower or "signout" in lower or "sign-out" in lower:
            continue
        abs_url = urljoin(base_url, raw).split("#")[0]
        p = urlparse(abs_url)
        if f"{p.scheme}://{p.netloc}" != base_origin:
            continue
        if p.path.lower().endswith(SKIP_EXTENSIONS):
            continue
        norm = abs_url.rstrip("/")
        if norm in seen:
            continue
        seen.add(norm)
        urls.append(abs_url)
    return urls


async def discover_same_origin_pages(url: str, max_pages: int = 15) -> list[str]:
    """Launch a quick headless page to discover up to max_pages unique same-origin URLs."""
    max_pages = max(1, min(15, max_pages))
    if max_pages <= 1:
        return [url]
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1440, "height": 900})
        page = await context.new_page()
        try:
            await page.goto(url, wait_until="domcontentloaded", timeout=20000)
            return await _discover_same_origin_links(page, url, max_pages)
        except Exception:
            return [url]
        finally:
            await context.close()
            await browser.close()


async def run_layer1_scan(
    url: str,
    job_id: str,
    screenshots_dir: Path,
    max_pages: int = 15,
    progress_cb: Any = None,
    pages_override: list[str] | None = None,
) -> tuple[list[Issue], dict[str, str]]:
    """Run Layer 1 UI & Accessibility scan with auto same-origin crawl (up to 15 pages)."""
    job_dir = screenshots_dir / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    max_pages = max(1, min(15, max_pages))

    issues: list[Issue] = []
    screenshots: dict[str, str] = {}
    issue_counter = 1

    viewports = [
        ("desktop", {"width": 1440, "height": 900}, False),
        ("mobile", {"width": 390, "height": 844}, True),
    ]

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            # Reuse caller-provided pages list when available
            pages_to_scan = list(pages_override) if pages_override else [url]
            if not pages_override and max_pages > 1:
                disc_ctx = await browser.new_context(viewport={"width": 1440, "height": 900})
                disc_page = await disc_ctx.new_page()
                try:
                    await disc_page.goto(url, wait_until="domcontentloaded", timeout=20000)
                    pages_to_scan = await _discover_same_origin_links(disc_page, url, max_pages)
                except Exception:
                    pages_to_scan = [url]
                finally:
                    await disc_ctx.close()

            for page_idx, target_url in enumerate(pages_to_scan):
                is_landing = page_idx == 0
                page_path = urlparse(target_url).path or "/"
                if progress_cb:
                    try:
                        progress_cb(
                            f"Scanning page {page_idx + 1} of {len(pages_to_scan)}: {page_path}"
                        )
                    except Exception:
                        pass
                for vp_name, vp_size, is_mobile in viewports:
                    context = await browser.new_context(
                        viewport=vp_size,
                        is_mobile=is_mobile,
                        has_touch=is_mobile,
                    )
                    page = await context.new_page()
                    try:
                        await page.goto(target_url, wait_until="domcontentloaded", timeout=25000)
                        try:
                            await page.wait_for_load_state("networkidle", timeout=4000)
                        except Exception:
                            pass
                        # Scroll briefly to trigger lazy-loaded elements
                        try:
                            await page.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
                            await page.wait_for_timeout(200)
                            await page.evaluate("() => window.scrollTo(0, 0)")
                            await page.wait_for_timeout(150)
                        except Exception:
                            pass

                        raw_file = job_dir / (
                            f"{vp_name}.png" if is_landing else f"p{page_idx}_{vp_name}.png"
                        )
                        annotated_file = job_dir / f"{vp_name}_annotated.png"
                        await page.screenshot(path=str(raw_file), full_page=False)

                        raw_findings = []
                        for attempt in range(2):
                            try:
                                raw_findings = await page.evaluate(DOM_AUDIT_JS)
                                break
                            except Exception:
                                if attempt == 1:
                                    raise
                                await page.wait_for_load_state("domcontentloaded", timeout=10000)
                                await page.wait_for_timeout(500)

                        if vp_name == "desktop" and is_landing:
                            try:
                                raw_findings.extend(await _check_keyboard_trap(page))
                            except Exception:
                                pass

                        vp_issues: list[Issue] = []
                        for f in raw_findings:
                            bbox_data = f.get("bbox")
                            bbox = BoundingBox(**bbox_data) if bbox_data else None
                            issue_id = f"L1-{issue_counter}"
                            issue_shot_path = f"/screenshots/{job_id}/{vp_name}_annotated.png"
                            issue = Issue(
                                id=issue_id,
                                layer=1,
                                severity=f["severity"],
                                category=f["category"],
                                title=f["title"],
                                description=f["description"],
                                target=f.get("target"),
                                viewport=vp_name,
                                bbox=bbox,
                                page_url=target_url,
                                location=f"{page_path} → {f.get('target') or vp_name}",
                                screenshot_path=issue_shot_path,
                                recommendation=f.get("recommendation"),
                            )
                            if bbox:
                                per_issue_file = job_dir / f"{job_id}_{issue_id}.png"
                                _annotate_single_issue(raw_file, per_issue_file, issue)
                                if per_issue_file.exists():
                                    issue.screenshot_path = f"/screenshots/{job_id}/{job_id}_{issue_id}.png"
                            vp_issues.append(issue)
                            issues.append(issue)
                            issue_counter += 1

                        if is_landing:
                            _annotate_screenshot(raw_file, annotated_file, vp_issues)
                            screenshots[f"{vp_name}_raw"] = f"/screenshots/{job_id}/{vp_name}.png"
                            screenshots[f"{vp_name}_annotated"] = (
                                f"/screenshots/{job_id}/{vp_name}_annotated.png"
                            )
                    except Exception:
                        pass
                    finally:
                        await context.close()
        finally:
            await browser.close()

    return issues, screenshots
