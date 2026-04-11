import React from "react";
import type { ParsedDeck, SlideToken } from "../types";
import { ChartBlock } from "./ChartRegistry";
import {
  StatGrid,
  Columns,
  ComparePanel,
  CenterBlock,
} from "./LayoutComponents";

interface Props {
  deck: ParsedDeck;
  currentSlide: number;
  theme: "light" | "dark";
}

export function SlideViewer({ deck, currentSlide }: Props) {
  const slide = deck.slides[currentSlide];
  if (!slide) return null;
  const fm = deck.frontmatter;
  const isDark = fm.theme === "dark";
  const accent = fm.accentColor || (isDark ? "#818cf8" : "#4f46e5");
  const c = {
    bg: isDark ? "#18181B" : "#ffffff",
    text: isDark ? "#f4f4f5" : "#18181B",
    muted: isDark ? "#d4d4d8" : "#a1a1aa",
    accent,
    border: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
  };
  const num = currentSlide + 1;
  const total = deck.slides.length;

  // Check if this is the title slide
  const isTitleSlide =
    slide.tokens.length === 1 && slide.tokens[0].text === "__TITLE_SLIDE__";
  const meta = [fm.author, fm.date].filter(Boolean).join("  ·  ");
  const colorCover =
    isTitleSlide && fm.colorCover !== "false" && fm.colorCover !== false;
  const hasSlideBg = !isTitleSlide && !!slide.bg;
  const slideBg = colorCover ? accent : hasSlideBg ? slide.bg : c.bg;
  const slideTxt = colorCover || hasSlideBg ? "#ffffff" : c.text;
  const slideSub = colorCover || hasSlideBg ? "#ffffff" : c.muted;
  const hideBar = colorCover || hasSlideBg;

  return (
    <div className="slide-scale-wrapper">
      <div
        className="slide-frame rounded-xl shadow-2xl overflow-hidden flex flex-col"
        style={{
          background: slideBg,
          color: slideTxt,
          border: "1px solid " + c.border,
          width: 960,
          aspectRatio: "16 / 9",
        }}>
        {!hideBar && (
          <div
            className="w-full flex-shrink-0"
            style={{ background: c.accent, height: isTitleSlide ? 5 : 3 }}
          />
        )}

        {isTitleSlide ? (
          <div className="flex-1 flex flex-col justify-center px-14">
            <h1
              style={{
                fontSize: 38,
                fontWeight: 700,
                lineHeight: 1.15,
                marginBottom: 10,
                color: slideTxt,
              }}>
              {fm.title}
            </h1>
            {fm.subtitle && (
              <p style={{ fontSize: 17, color: slideSub, margin: 0 }}>
                {fm.subtitle}
              </p>
            )}
            {meta && (
              <p style={{ fontSize: 11, color: slideSub, marginTop: 24 }}>
                {meta}
              </p>
            )}
          </div>
        ) : (
          <div
            className="flex-1 px-10 py-6 min-h-0 overflow-hidden flex flex-col slide-content"
            style={{ color: slideTxt }}>
            {slide.tokens.map((token, i) => (
              <TokenRenderer key={i} token={token} />
            ))}
          </div>
        )}
        <div
          className="h-8 flex-shrink-0 flex items-center px-10"
          style={{
            borderTop:
              "1px solid " + (hideBar ? "rgba(255,255,255,0.15)" : c.border),
          }}>
          <span
            className="flex-1 text-[10px] font-normal tracking-wide text-left"
            style={{ color: hideBar ? slideSub : c.muted }}>
            {fm.brand || fm.author || ""}
          </span>
          <span
            className="flex-1 text-[9px] uppercase tracking-widest font-light text-center"
            style={{ color: hideBar ? slideSub : c.muted, opacity: 0.5 }}>
            {fm.footer || ""}
          </span>
          <span
            className="flex-1 text-[10px] font-mono tabular-nums text-right"
            style={{ color: hideBar ? slideSub : c.muted }}>
            {num} / {total}
          </span>
        </div>
      </div>
    </div>
  );
}

function TokenRenderer({ token }: { token: SlideToken }) {
  switch (token.type) {
    case "heading":
      if (token.depth === 1)
        return (
          <h1>
            <InlineMarkdown text={token.text || ""} />
          </h1>
        );
      if (token.depth === 2)
        return (
          <h2>
            <InlineMarkdown text={token.text || ""} />
          </h2>
        );
      return (
        <h3>
          <InlineMarkdown text={token.text || ""} />
        </h3>
      );
    case "paragraph":
      return (
        <p>
          <InlineMarkdown text={token.text || ""} />
        </p>
      );
    case "list":
      if (token.ordered)
        return (
          <ol>
            {token.items?.map((i) => (
              <li key={i.index}>
                <InlineMarkdown text={i.text} />
              </li>
            ))}
          </ol>
        );
      return (
        <ul>
          {token.items?.map((i) => (
            <li key={i.index}>
              <InlineMarkdown text={i.text} />
            </li>
          ))}
        </ul>
      );
    case "blockquote":
      return (
        <blockquote>
          <InlineMarkdown text={token.text || ""} />
        </blockquote>
      );
    case "code":
      return (
        <pre>
          <code>{token.text}</code>
        </pre>
      );
    case "table":
      return (
        <table>
          <thead>
            <tr>
              {token.header?.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {token.rows?.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci}>
                    <InlineMarkdown text={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "chart":
      return (
        <div className="my-1 flex-1 min-h-0">
          <ChartBlock chartType={token.chartType!} config={token.config!} />
        </div>
      );
    case "stat-grid":
      return <StatGrid gridClass={token.gridClass!} stats={token.stats!} />;
    case "cols":
      return <Columns gridClass={token.gridClass!} panels={token.panels!} />;
    case "compare":
      return <ComparePanel panels={token.panels!} />;
    case "center":
      return <CenterBlock html={token.centerHtml!} />;
    case "html": {
      const raw = token.raw || "";
      // Image widget
      const imgMatch = raw.match(
        /data-widget="image"\s+data-src="([^"]*)"\s+data-alt="([^"]*)"/,
      );
      if (imgMatch) {
        return (
          <div className="my-1">
            <img
              src={imgMatch[1]}
              alt={imgMatch[2]}
              style={{ width: "100%", borderRadius: 8 }}
            />
          </div>
        );
      }
      // QR widget
      const qrMatch = raw.match(
        /data-widget="qr-code"\s+data-url="([^"]*)"\s+data-label="([^"]*)"/,
      );
      if (qrMatch) {
        return (
          <div style={{ textAlign: "center", margin: "8px 0" }}>
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(qrMatch[1])}`}
              alt="QR"
              style={{ width: 100, height: 100 }}
            />
            <p style={{ fontSize: 9, color: "#888", marginTop: 4 }}>
              {qrMatch[2]}
            </p>
          </div>
        );
      }
      // Signature widget
      const sigMatch = raw.match(
        /data-widget="signature"\s+data-signers='([^']*)'/,
      );
      if (sigMatch) {
        try {
          const signers = JSON.parse(sigMatch[1]) as {
            name: string;
            title: string;
          }[];
          return (
            <div
              style={{
                marginTop: 16,
                paddingTop: 12,
                borderTop: "1px solid rgba(128,128,128,0.2)",
              }}>
              <div style={{ display: "flex", gap: 32 }}>
                {signers.map((s, i) => (
                  <div key={i}>
                    <div
                      style={{
                        width: 160,
                        borderBottom: "1px solid currentColor",
                        marginBottom: 4,
                        height: 28,
                        opacity: 0.3,
                      }}
                    />
                    <p style={{ fontSize: 11, margin: 0, fontWeight: 600 }}>
                      {s.name}
                    </p>
                    <p style={{ fontSize: 9, opacity: 0.6, margin: "2px 0" }}>
                      {s.title}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          );
        } catch {}
      }
      return <div dangerouslySetInnerHTML={{ __html: raw }} />;
    }
    default:
      return null;
  }
}

function InlineMarkdown({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const regex =
    /(\*\*(.+?)\*\*)|(\*(.+?)\*)|(`(.+?)`)|(\[([^\]]+)\]\(([^)]+)\))/g;
  let lastIndex = 0,
    match,
    key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    if (match[1]) parts.push(<strong key={key++}>{match[2]}</strong>);
    else if (match[3]) parts.push(<em key={key++}>{match[4]}</em>);
    else if (match[5]) parts.push(<code key={key++}>{match[6]}</code>);
    else if (match[7])
      parts.push(
        <a
          key={key++}
          href={match[9]}
          className="underline"
          target="_blank"
          rel="noopener noreferrer">
          {match[8]}
        </a>,
      );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return <>{parts.length > 0 ? parts : text}</>;
}
