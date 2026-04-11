#!/usr/bin/env node
/**
 * Pitch Deck Maker — Puppeteer PDF export.
 * Renders each slide individually at exactly 960x540, merges into one PDF.
 * No overflow, no extra pages. What you see is what you get.
 *
 * Usage: node pitchdeckmaker/build.js <input.md> [output.pdf]
 */
const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");
const { PDFDocument } = require("pdf-lib");
const { parseDeck } = require("./parser");

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    console.log(
      "  Usage: node pitchdeckmaker/build.js <input.md> [output.pdf]",
    );
    process.exit(0);
  }
  const inputPath = args.find((a) => !a.startsWith("--"));
  if (!inputPath || !fs.existsSync(inputPath)) {
    console.error("Not found:", inputPath);
    process.exit(1);
  }
  const outputArg = args.find((a, i) => i > 0 && !a.startsWith("--"));
  const outputPath = outputArg || inputPath.replace(/\.md$/, ".pdf");
  const themeFlag = args.find((a) => a.startsWith("--theme="));
  const skipCharts = args.includes("--no-charts");

  const deck = parseDeck(fs.readFileSync(inputPath, "utf-8"));
  if (themeFlag) deck.frontmatter.theme = themeFlag.split("=")[1];
  const theme = deck.frontmatter.theme || "light";
  const fm = deck.frontmatter;

  // Brand name for footer (from frontmatter or default)
  const brand = fm.brand || fm.author || "abyiber.com";
  const footerMsg = fm.footer || "";
  const accentOverride = fm.accentColor || fm.accentcolor || "";

  const bundlePath = path.join(__dirname, "chart-bundle.js");
  const chartBundle =
    !skipCharts && fs.existsSync(bundlePath)
      ? fs.readFileSync(bundlePath, "utf-8")
      : "";

  // Build all slide HTMLs (title + content)
  const allSlides = [];
  const total = (fm.title ? 1 : 0) + deck.slides.length;

  if (fm.title) {
    allSlides.push(
      titleSlideHTML(fm, theme, brand, footerMsg, accentOverride, 1, total),
    );
  }
  deck.slides.forEach((s, i) => {
    const num = fm.title ? i + 2 : i + 1;
    allSlides.push(
      contentSlideHTML(
        s,
        theme,
        chartBundle,
        brand,
        footerMsg,
        accentOverride,
        num,
        total,
      ),
    );
  });

  console.log("  " + allSlides.length + " slides, rendering...");

  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const merged = await PDFDocument.create();

  for (let i = 0; i < allSlides.length; i++) {
    const page = await browser.newPage();
    await page.setViewport({ width: 960, height: 540 });
    await page.setContent(allSlides[i], {
      waitUntil: "networkidle0",
      timeout: 20000,
    });
    await new Promise((r) => setTimeout(r, i === 0 ? 500 : 1200)); // extra time for chart slides

    const buf = await page.pdf({
      width: "960px",
      height: "540px",
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      preferCSSPageSize: true,
    });
    await page.close();

    const src = await PDFDocument.load(buf);
    const [pg] = await merged.copyPages(src, [0]);
    merged.addPage(pg);
    process.stdout.write("  ✓ " + (i + 1) + "/" + allSlides.length + "\r");
    // Flush a progress line for SSE streaming
    console.log("PROGRESS:" + (i + 1) + "/" + allSlides.length);
  }

  await browser.close();
  const pdfBytes = await merged.save();
  fs.writeFileSync(outputPath, pdfBytes);
  const kb = (pdfBytes.length / 1024).toFixed(1);
  console.log("  Done! " + kb + " KB — " + outputPath + "\n");
}

// ── Shared CSS ──
function css(c) {
  return `
@import url('https://fonts.googleapis.com/css2?family=Figtree:wght@300;400;500;600;700;800;900&display=swap');
@page{size:960px 540px;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:960px;height:540px;overflow:hidden;font-family:'Figtree',-apple-system,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.slide{width:960px;height:540px;position:relative;overflow:hidden;background:${c.bg}}
.bar{position:absolute;top:0;left:0;right:0;height:3px;background:${c.accent};z-index:2}
.sc{position:absolute;top:3px;left:0;right:0;bottom:32px;padding:28px 56px 0;overflow:hidden;display:flex;flex-direction:column}
.foot{position:absolute;bottom:0;left:0;right:0;height:32px;display:flex;align-items:center;padding:0 56px;font-size:10px;font-weight:400;color:${c.muted};letter-spacing:0.3px}
.foot span{flex:1}
.foot .c{text-align:center}
.foot .num{text-align:right;font-variant-numeric:tabular-nums}
.sc h1{font-size:26px;font-weight:700;line-height:1.2;margin-bottom:6px;color:${c.text}}
.sc h2{font-size:20px;font-weight:600;line-height:1.3;margin-bottom:6px;color:${c.accent}}
.sc h3{font-size:16px;font-weight:600;line-height:1.3;margin-bottom:4px;color:${c.text}}
.sc p{font-size:13px;line-height:1.55;margin-bottom:5px;color:${c.text}}
.sc ul,.sc ol{font-size:13px;line-height:1.55;margin-bottom:5px;padding-left:20px;color:${c.text}}
.sc li{margin-bottom:2px}
.sc strong{font-weight:600}
.sc em{font-style:italic}
.sc code{font-family:'SF Mono',Menlo,monospace;font-size:11.5px;background:${c.codeBg};padding:1px 4px;border-radius:3px;color:${c.accent}}
.sc pre{background:${c.codeBg};border-radius:6px;padding:10px 14px;font-size:11px;line-height:1.5;overflow:hidden;margin-bottom:7px;border:1px solid ${c.border}}
.sc pre code{background:none;padding:0;color:${c.codeText}}
.sc blockquote{border-left:3px solid ${c.accent};background:${c.accentBg};padding:8px 12px;border-radius:0 5px 5px 0;margin-bottom:7px}
.sc table{width:100%;border-collapse:collapse;margin-bottom:7px;font-size:12.5px}
.sc th{text-align:left;padding:5px 10px;border-bottom:2px solid ${c.border};font-weight:600;background:${c.thBg};color:${c.text}}
.sc td{padding:4px 10px;border-bottom:1px solid ${c.border};color:${c.text}}
.cc{margin:4px 0;flex:1;min-height:0}
.cols{display:flex;gap:24px;margin-bottom:8px}.cols>*{flex:1;min-width:0}
.cols-3{display:flex;gap:16px;margin-bottom:8px}.cols-3>*{flex:1;min-width:0}
.grid-2{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-bottom:8px}
.grid-3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:8px}
.stat{padding:14px 18px;border-radius:10px;background:${c.thBg};border:1px solid ${c.border}}
.stat .num{font-size:28px;font-weight:700;line-height:1.1;margin-bottom:2px;color:${c.text}}
.stat .label{font-size:11px;opacity:0.55;text-transform:uppercase;letter-spacing:0.5px;color:${c.text}}
.compare{display:flex;gap:16px;margin-bottom:8px}.compare>*{flex:1;min-width:0;padding:14px 18px;border-radius:10px;background:${c.thBg};border:1px solid ${c.border}}
.center{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;flex:1;min-height:0;height:100%}
.grid-2x3{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,1fr);gap:12px;flex:1;min-height:0}
.stat-flat{padding:8px 0}
.stat-flat .num{font-size:28px;font-weight:700;line-height:1.1;margin-bottom:2px}
.stat-flat .label{font-size:11px;opacity:0.55;text-transform:uppercase;letter-spacing:0.5px}
.slide-bg .sc h1,.slide-bg .sc h2,.slide-bg .sc h3,.slide-bg .sc p,.slide-bg .sc li,.slide-bg .sc td,.slide-bg .sc th,.slide-bg .sc blockquote{color:#fff}
.slide-bg .sc blockquote{border-left-color:rgba(255,255,255,0.4);background:rgba(255,255,255,0.1)}
.slide-bg .stat{background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.2)}
.slide-bg .stat .num,.slide-bg .stat .label{color:#fff}`;
}

function colors(theme, accentOverride) {
  const d = theme === "dark";
  const accent = accentOverride || (d ? "#818cf8" : "#4f46e5");
  return {
    bg: d ? "#18181B" : "#ffffff",
    text: d ? "#ffffff" : "#18181B",
    muted: d ? "#d4d4d8" : "#a1a1aa",
    accent,
    accentBg: d ? "#1e1b4b" : "#f0efff",
    border: d ? "#374151" : "#e5e7eb",
    codeBg: d ? "#1e1e2e" : "#f5f5f5",
    codeText: d ? "#e2e8f0" : "#1e293b",
    thBg: d ? "#27272a" : "#f9fafb",
  };
}

function wrap(inner, theme, chartBundle, accentOverride) {
  const c = colors(theme, accentOverride);
  return `<!DOCTYPE html><html><head><style>${css(c)}</style></head><body>${inner}${chartBundle ? "<script>" + chartBundle + "</script>" : ""}</body></html>`;
}

// ── Title slide ──
function titleSlideHTML(
  fm,
  theme,
  brand,
  footerMsg,
  accentOverride,
  num,
  total,
) {
  const c = colors(theme, accentOverride);
  const colorCover = fm.colorCover !== false && fm.colorCover !== "false";
  const bg = colorCover ? c.accent : c.bg;
  const txt = colorCover ? "#ffffff" : c.text;
  const sub = colorCover ? "#ffffff" : c.muted;
  const meta = [fm.author, fm.date].filter(Boolean).join("  ·  ");
  const footerCenter = footerMsg
    ? `<span class="c" style="font-size:9px;text-transform:uppercase;letter-spacing:2px;opacity:0.5">${esc(footerMsg)}</span>`
    : '<span class="c"></span>';
  const inner = `<div class="slide" style="background:${bg}">
    ${colorCover ? "" : '<div class="bar" style="height:5px"></div>'}
    <div style="display:flex;flex-direction:column;justify-content:center;height:calc(100% - 32px);padding:0 56px">
      <h1 style="font-size:38px;font-weight:700;color:${txt};margin:0 0 10px;line-height:1.15">${esc(fm.title)}</h1>
      ${fm.subtitle ? `<p style="font-size:17px;color:${sub};margin:0;font-weight:400">${esc(fm.subtitle)}</p>` : ""}
      ${meta ? `<p style="margin-top:24px;font-size:11px;color:${sub}">${esc(meta)}</p>` : ""}
    </div>
    <div class="foot" style="color:${sub}"><span>${esc(brand)}</span>${footerCenter}<span class="num">${num} / ${total}</span></div>
  </div>`;
  return wrap(inner, theme, "", accentOverride);
}

// ── Content slide ──
function contentSlideHTML(
  slide,
  theme,
  chartBundle,
  brand,
  footerMsg,
  accentOverride,
  num,
  total,
) {
  const c = colors(theme, accentOverride);
  const isDark = theme === "dark";
  const hasBg = !!slide.bg;
  const slideBg = hasBg ? slide.bg : c.bg;
  const slideTxt = hasBg ? "#ffffff" : c.text;
  const slideMuted = hasBg ? "rgba(255,255,255,0.7)" : c.muted;
  const body = slide.tokens.map((t) => tokenHTML(t, c, isDark)).join("\n");
  const footerCenter = footerMsg
    ? `<span class="c" style="font-size:9px;text-transform:uppercase;letter-spacing:2px;opacity:0.5">${esc(footerMsg)}</span>`
    : '<span class="c"></span>';
  const inner = `<div class="slide${hasBg ? " slide-bg" : ""}" style="background:${slideBg}">
    ${hasBg ? "" : '<div class="bar"></div>'}
    <div class="sc">${body}</div>
    <div class="foot" style="color:${slideMuted}"><span>${esc(brand)}</span>${footerCenter}<span class="num">${num} / ${total}</span></div>
  </div>`;
  return wrap(inner, theme, chartBundle, accentOverride);
}

function tokenHTML(t, c, isDark) {
  switch (t.type) {
    case "heading": {
      const tag = t.depth === 1 ? "h1" : t.depth === 2 ? "h2" : "h3";
      return `<${tag}>${inline(t.text)}</${tag}>`;
    }
    case "paragraph":
      return `<p>${inline(t.text)}</p>`;
    case "list": {
      const tag = t.ordered ? "ol" : "ul";
      return `<${tag}>${t.items.map((it) => `<li>${inline(it.text)}</li>`).join("")}</${tag}>`;
    }
    case "blockquote":
      return `<blockquote><p>${inline(t.text)}</p></blockquote>`;
    case "code":
      return `<pre><code>${esc(t.text)}</code></pre>`;
    case "table": {
      const h = t.header.map((x) => `<th>${esc(x)}</th>`).join("");
      const r = t.rows
        .map(
          (row) =>
            `<tr>${row.map((x) => `<td>${inline(x)}</td>`).join("")}</tr>`,
        )
        .join("");
      return `<table><thead><tr>${h}</tr></thead><tbody>${r}</tbody></table>`;
    }
    case "chart": {
      const cfg = isDark ? { ...t.config, dark: true } : t.config;
      return `<div class="cc" data-chart="${t.chartType}" data-config='${JSON.stringify(cfg).replace(/'/g, "&#39;")}' style="width:100%;height:${t.config.height || 400}px"></div>`;
    }
    case "html":
      return t.raw;
    default:
      return "";
  }
}

function inline(s) {
  if (!s) return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}
function esc(s) {
  return s
    ? s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    : "";
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
