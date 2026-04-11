/**
 * Browser-side markdown parser for the slide preview.
 * Splits on --- and extracts frontmatter + tokens per slide.
 */
import type {
  ParsedDeck,
  Slide,
  SlideToken,
  StatItem,
  PanelItem,
} from "./types";

/** Simple YAML frontmatter extraction */
function extractFrontmatter(md: string): {
  frontmatter: Record<string, string>;
  content: string;
} {
  const fmMatch = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!fmMatch) return { frontmatter: {}, content: md };

  const fm: Record<string, string> = {};
  for (const line of fmMatch[1].split("\n")) {
    const m = line.match(/^(\w+):\s*"?([^"]*)"?\s*$/);
    if (m) fm[m[1]] = m[2];
  }
  return { frontmatter: fm, content: fmMatch[2] };
}

/** Split content into slides on horizontal rules */
function splitSlides(content: string): string[] {
  const lines = content.split("\n");
  const slides: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (
      /^-{3,}\s*$/.test(line.trim()) ||
      /^\*{3,}\s*$/.test(line.trim()) ||
      /^_{3,}\s*$/.test(line.trim())
    ) {
      if (current.length > 0 || slides.length === 0) {
        slides.push(current.join("\n"));
        current = [];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) slides.push(current.join("\n"));
  return slides.filter((s) => s.trim().length > 0);
}

/** Try to parse an HTML block into a structured layout token */
function tryParseLayoutToken(html: string): SlideToken | null {
  const trimmed = html.trim();

  // Stat grids: grid-2, grid-3, grid-2x3
  const gridMatch = trimmed.match(/^<div\s+class="(grid-\d(?:x\d)?)">/);
  if (gridMatch) {
    const stats: StatItem[] = [];
    const statRe =
      /<div class="stat(?:-flat)?">.*?<div class="num">(.*?)<\/div>.*?<div class="label">(.*?)<\/div>(.*?)<\/div>/gs;
    let m;
    while ((m = statRe.exec(trimmed)) !== null) {
      const extra = m[3].trim();
      const extraMatch = extra.match(/<p[^>]*>(.*?)<\/p>/s);
      stats.push({ num: m[1], label: m[2], extra: extraMatch?.[1] });
    }
    return { type: "stat-grid", gridClass: gridMatch[1], stats, raw: html };
  }

  // Cols: cols, cols-3
  const colsMatch = trimmed.match(/^<div\s+class="(cols(?:-3)?)">/);
  if (colsMatch) {
    const panels: PanelItem[] = [];
    const panelRe = /<div>\s*(?:<h3>(.*?)<\/h3>)?([\s\S]*?)<\/div>/g;
    const inner = trimmed
      .replace(/^<div class="cols(?:-3)?">/, "")
      .replace(/<\/div>\s*$/, "");
    let pm;
    while ((pm = panelRe.exec(inner)) !== null) {
      panels.push({ heading: pm[1], html: pm[2].trim() });
    }
    return { type: "cols", gridClass: colsMatch[1], panels, raw: html };
  }

  // Compare
  if (trimmed.startsWith('<div class="compare">')) {
    const panels: PanelItem[] = [];
    const panelRe = /<div>\s*(?:<h3>(.*?)<\/h3>)?([\s\S]*?)<\/div>/g;
    const inner = trimmed
      .replace(/^<div class="compare">/, "")
      .replace(/<\/div>\s*$/, "");
    let pm;
    while ((pm = panelRe.exec(inner)) !== null) {
      panels.push({ heading: pm[1], html: pm[2].trim() });
    }
    return { type: "compare", panels, raw: html };
  }

  // Center
  if (trimmed.startsWith('<div class="center">')) {
    const inner = trimmed
      .replace(/^<div class="center">/, "")
      .replace(/<\/div>\s*$/, "");
    return { type: "center", centerHtml: inner.trim(), raw: html };
  }

  return null;
}

/** Tokenize a slide's markdown into renderable tokens */
function tokenizeSlide(raw: string): SlideToken[] {
  const tokens: SlideToken[] = [];
  const lines = raw.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Chart div
    const chartMatch = line.match(
      /<div\s+data-chart="([^"]+)"\s+data-config='([^']+)'\s*><\/div>/,
    );
    if (chartMatch) {
      try {
        tokens.push({
          type: "chart",
          chartType: chartMatch[1],
          config: JSON.parse(chartMatch[2]),
        });
      } catch {
        tokens.push({
          type: "paragraph",
          text: `[Chart parse error: ${chartMatch[1]}]`,
        });
      }
      i++;
      continue;
    }

    // HTML block — properly collect with div depth counting
    if (
      line.trim().startsWith("<") &&
      !line.trim().startsWith("<div data-chart")
    ) {
      let htmlBlock = line;
      let depth =
        (line.match(/<div[\s>]/g) || []).length -
        (line.match(/<\/div>/g) || []).length;
      while (i + 1 < lines.length && depth > 0) {
        i++;
        htmlBlock += "\n" + lines[i];
        depth += (lines[i].match(/<div[\s>]/g) || []).length;
        depth -= (lines[i].match(/<\/div>/g) || []).length;
      }
      tokens.push(
        tryParseLayoutToken(htmlBlock) || { type: "html", raw: htmlBlock },
      );
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      tokens.push({
        type: "heading",
        depth: headingMatch[1].length,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    // Code block
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      tokens.push({ type: "code", text: codeLines.join("\n"), lang });
      i++; // skip closing ```
      continue;
    }

    // Blockquote
    if (line.trim().startsWith("> ")) {
      const bqLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        bqLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      tokens.push({ type: "blockquote", text: bqLines.join("\n") });
      continue;
    }

    // Unordered list
    if (line.match(/^\s*[-*]\s+/)) {
      const items: { text: string; index: number }[] = [];
      let idx = 0;
      while (i < lines.length && lines[i].match(/^\s*[-*]\s+/)) {
        items.push({ text: lines[i].replace(/^\s*[-*]\s+/, ""), index: idx++ });
        i++;
      }
      tokens.push({ type: "list", ordered: false, items });
      continue;
    }

    // Ordered list
    if (line.match(/^\s*\d+\.\s+/)) {
      const items: { text: string; index: number }[] = [];
      let idx = 0;
      while (i < lines.length && lines[i].match(/^\s*\d+\.\s+/)) {
        items.push({
          text: lines[i].replace(/^\s*\d+\.\s+/, ""),
          index: idx++,
        });
        i++;
      }
      tokens.push({ type: "list", ordered: true, items });
      continue;
    }

    // Table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      lines[i + 1]?.match(/^\|?\s*-+/)
    ) {
      const headerCells = line
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|")) {
        rows.push(
          lines[i]
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean),
        );
        i++;
      }
      tokens.push({ type: "table", header: headerCells, rows });
      continue;
    }

    // Paragraph (non-empty line)
    if (line.trim()) {
      const paraLines: string[] = [line];
      while (
        i + 1 < lines.length &&
        lines[i + 1].trim() &&
        !lines[i + 1].match(/^#{1,3}\s/) &&
        !lines[i + 1].match(/^[-*>\d]/) &&
        !lines[i + 1].includes("|") &&
        !lines[i + 1].startsWith("```") &&
        !lines[i + 1].startsWith("<")
      ) {
        i++;
        paraLines.push(lines[i]);
      }
      tokens.push({ type: "paragraph", text: paraLines.join(" ") });
    }

    i++;
  }

  return tokens;
}

/** Extract slide title from first heading token */
function getSlideTitle(tokens: SlideToken[]): string {
  const heading = tokens.find((t) => t.type === "heading");
  return heading?.text || "";
}

export function parseDeckBrowser(md: string): ParsedDeck {
  const { frontmatter, content } = extractFrontmatter(md);
  const rawSlides = splitSlides(content);

  const slides: Slide[] = [];

  // Inject title slide if frontmatter has a title
  if (frontmatter.title) {
    slides.push({
      index: 0,
      raw: "",
      title: frontmatter.title,
      tokens: [{ type: "heading", depth: 1, text: "__TITLE_SLIDE__" }],
    });
  }

  rawSlides.forEach((raw, i) => {
    const trimmed = raw.trim();
    const bgMatch = trimmed.match(
      /^<!--\s*bg:\s*(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s*-->/,
    );
    const bg = bgMatch ? bgMatch[1] : undefined;
    const clean = bgMatch ? trimmed.replace(bgMatch[0], "").trim() : trimmed;
    const tokens = tokenizeSlide(clean);
    slides.push({
      index: slides.length,
      raw: clean,
      title: getSlideTitle(tokens),
      tokens,
      bg,
    });
  });

  return {
    frontmatter: {
      title: frontmatter.title || "",
      subtitle: frontmatter.subtitle || "",
      author: frontmatter.author || "",
      date: frontmatter.date || "",
      theme: (frontmatter.theme as "light" | "dark") || "light",
      brand: frontmatter.brand || frontmatter.author || "",
      footer: frontmatter.footer || "",
      accentColor: frontmatter.accentColor || frontmatter.accentcolor || "",
      ...frontmatter,
    },
    slides,
  };
}
