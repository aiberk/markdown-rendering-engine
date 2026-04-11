/**
 * Parses markdown into slide objects.
 * Splits on `---` (horizontal rule) and tokenizes each slide's content.
 */

const matter = require("gray-matter");
const { marked } = require("marked");

/**
 * Parse a markdown string into { frontmatter, slides[] }
 * Each slide is an array of tokens from marked's lexer.
 */
function parseDeck(mdContent) {
  const { data: frontmatter, content } = matter(mdContent);

  // Split on --- that acts as slide separator (hr in markdown)
  // We need to be careful: --- in frontmatter is already stripped by gray-matter
  // A line with just --- (or *** or ___) is a thematic break
  const slides = splitSlides(content);

  return {
    frontmatter: {
      title: frontmatter.title || "",
      subtitle: frontmatter.subtitle || "",
      author: frontmatter.author || "",
      date: frontmatter.date || "",
      theme: frontmatter.theme || "light",
      ...frontmatter,
    },
    slides: slides.map((slideContent, i) => {
      const trimmed = slideContent.trim();
      const bgMatch = trimmed.match(
        /^<!--\s*bg:\s*(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s*-->/,
      );
      const bg = bgMatch ? bgMatch[1] : null;
      const clean = bgMatch ? trimmed.replace(bgMatch[0], "").trim() : trimmed;
      return {
        index: i,
        raw: clean,
        bg,
        tokens: tokenizeSlide(clean),
      };
    }),
  };
}

/**
 * Split markdown content into slides on horizontal rules.
 * A horizontal rule is a line matching /^(-{3,}|\*{3,}|_{3,})$/
 */
function splitSlides(content) {
  const lines = content.split("\n");
  const slides = [];
  let current = [];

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

  if (current.length > 0) {
    slides.push(current.join("\n"));
  }

  // Filter out empty slides
  return slides.filter((s) => s.trim().length > 0);
}

/**
 * Tokenize a single slide's markdown into renderable tokens.
 * Extracts data-chart divs and raw HTML layout blocks as special tokens.
 */
function tokenizeSlide(slideContent) {
  // First, split content into HTML blocks and markdown segments.
  // HTML blocks start with <div on a new line and end when all divs are closed.
  const segments = splitHtmlAndMarkdown(slideContent);
  const tokens = [];

  for (const seg of segments) {
    if (seg.type === "html") {
      // Check if it's a data-chart div (single line)
      const chartMatch = seg.text.match(
        /^<div\s+data-chart="([^"]+)"\s+data-config='([^']+)'\s*><\/div>$/,
      );
      if (chartMatch) {
        try {
          tokens.push({
            type: "chart",
            chartType: chartMatch[1],
            config: JSON.parse(chartMatch[2]),
          });
        } catch (e) {
          tokens.push({
            type: "paragraph",
            text: `[Chart parse error: ${chartMatch[1]}]`,
          });
        }
      } else {
        // Raw HTML layout block — pass through as-is
        tokens.push({ type: "html", raw: seg.text });
      }
    } else {
      tokens.push(...tokenizeMarkdown(seg.text));
    }
  }

  return tokens;
}

/**
 * Split slide content into alternating markdown and HTML block segments.
 * An HTML block starts with a line beginning with <div and ends when
 * all opened divs are closed (tracking nesting depth).
 */
function splitHtmlAndMarkdown(content) {
  const lines = content.split("\n");
  const segments = [];
  let mdLines = [];
  let htmlLines = [];
  let depth = 0;

  for (const line of lines) {
    if (depth === 0 && /^\s*<div[\s>]/.test(line)) {
      // Starting an HTML block — flush any accumulated markdown
      if (mdLines.length > 0) {
        const text = mdLines.join("\n").trim();
        if (text) segments.push({ type: "md", text });
        mdLines = [];
      }
      htmlLines.push(line);
      depth += (line.match(/<div[\s>]/g) || []).length;
      depth -= (line.match(/<\/div>/g) || []).length;
      if (depth <= 0) {
        segments.push({ type: "html", text: htmlLines.join("\n").trim() });
        htmlLines = [];
        depth = 0;
      }
    } else if (depth > 0) {
      // Inside an HTML block
      htmlLines.push(line);
      depth += (line.match(/<div[\s>]/g) || []).length;
      depth -= (line.match(/<\/div>/g) || []).length;
      if (depth <= 0) {
        segments.push({ type: "html", text: htmlLines.join("\n").trim() });
        htmlLines = [];
        depth = 0;
      }
    } else {
      mdLines.push(line);
    }
  }

  // Flush remaining
  if (htmlLines.length > 0) {
    segments.push({ type: "html", text: htmlLines.join("\n").trim() });
  }
  if (mdLines.length > 0) {
    const text = mdLines.join("\n").trim();
    if (text) segments.push({ type: "md", text });
  }

  return segments;
}

/**
 * Convert markdown text to simplified tokens for PDF rendering.
 */
function tokenizeMarkdown(md) {
  const rawTokens = marked.lexer(md);
  const tokens = [];

  for (const token of rawTokens) {
    switch (token.type) {
      case "heading":
        tokens.push({
          type: "heading",
          depth: token.depth,
          text: stripInlineMarkdown(token.text),
        });
        break;

      case "paragraph":
        tokens.push({
          type: "paragraph",
          text: stripInlineMarkdown(token.text),
          segments: parseInlineSegments(token.text),
        });
        break;

      case "list":
        tokens.push({
          type: "list",
          ordered: token.ordered,
          items: token.items.map((item, i) => ({
            text: stripInlineMarkdown(item.text),
            segments: parseInlineSegments(item.text),
            index: i,
          })),
        });
        break;

      case "blockquote":
        const bqText = token.tokens
          .map((t) =>
            t.type === "paragraph" ? stripInlineMarkdown(t.text) : "",
          )
          .join("\n");
        tokens.push({ type: "blockquote", text: bqText });
        break;

      case "code":
        tokens.push({
          type: "code",
          text: token.text,
          lang: token.lang || "",
        });
        break;

      case "table":
        tokens.push({
          type: "table",
          header: token.header.map((h) => stripInlineMarkdown(h.text)),
          rows: token.rows.map((row) =>
            row.map((cell) => stripInlineMarkdown(cell.text)),
          ),
        });
        break;

      case "space":
        // skip
        break;

      default:
        if (token.text) {
          tokens.push({
            type: "paragraph",
            text: stripInlineMarkdown(token.text || ""),
          });
        }
        break;
    }
  }

  return tokens;
}

/** Strip markdown inline formatting for plain text */
function stripInlineMarkdown(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, "");
}

/** Parse inline segments for rich text rendering (bold, italic, code) */
function parseInlineSegments(text) {
  const segments = [];
  const regex =
    /(\*\*(.+?)\*\*)|(\*(.+?)\*)|(`(.+?)`)|(\[([^\]]+)\]\(([^)]+)\))|([^*`[\]]+)/g;
  let m;

  while ((m = regex.exec(text)) !== null) {
    if (m[1]) {
      segments.push({ type: "bold", text: m[2] });
    } else if (m[3]) {
      segments.push({ type: "italic", text: m[4] });
    } else if (m[5]) {
      segments.push({ type: "code", text: m[6] });
    } else if (m[7]) {
      segments.push({ type: "link", text: m[8], url: m[9] });
    } else if (m[10]) {
      segments.push({ type: "text", text: m[10] });
    }
  }

  return segments.length > 0
    ? segments
    : [{ type: "text", text: stripInlineMarkdown(text) }];
}

module.exports = { parseDeck };
