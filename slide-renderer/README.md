# Slide Viewer Renderer  -  Token-to-React Pipeline with Widget Detection

## Problem

Render a parsed slide deck as a live, interactive preview that matches the PDF output pixel-for-pixel. The renderer must handle 12+ token types (headings, lists, tables, charts, stat grids, columns, compare panels, center blocks), plus inline markdown formatting, plus HTML widget detection (images, QR codes, signature blocks)  -  all while respecting theme colors, accent overrides, background-color slides, and a consistent footer layout.

## Solution

A recursive token renderer (`SlideViewer.tsx`) that maps the parser's discriminated union tokens to React components:

### Slide Frame

- **Color cover detection**  -  title slides optionally use the accent color as full-slide background with white text
- **Per-slide backgrounds**  -  `<!-- bg: #hex -->` comments produce colored slides with inverted text/borders
- **Accent bar**  -  3px (content) or 5px (title) colored bar at the top, hidden on background-color slides
- **Footer**  -  brand name (left), optional footer message (center, uppercase tracking), slide counter (right, tabular-nums)

### Token Renderer

Recursive `TokenRenderer` component handles the full token type union:

- **Structural tokens**  -  headings (h1/h2/h3), paragraphs, ordered/unordered lists, blockquotes, code blocks, tables
- **Chart tokens**  -  delegates to `ChartBlock` from the lazy registry
- **Layout tokens**  -  `StatGrid`, `Columns`, `ComparePanel`, `CenterBlock` from dedicated layout components
- **HTML tokens with widget detection**  -  regex-matches `data-widget` attributes to render:
  - **Image widgets**  -  `data-src` + `data-alt` → `<img>` with rounded corners
  - **QR code widgets**  -  `data-url` + `data-label` → QR code via external API + label
  - **Signature widgets**  -  `data-signers` JSON → signature lines with name/title
  - **Fallback**  -  unrecognized HTML rendered via `dangerouslySetInnerHTML`

### Inline Markdown Renderer

`InlineMarkdown` component parses inline formatting within any text:

- `**bold**` → `<strong>`
- `*italic*` → `<em>`
- `` `code` `` → `<code>`
- `[text](url)` → `<a>` with `target="_blank"`

Uses a single regex with alternation groups, tracking `lastIndex` to preserve plain text between matches.

### Theme Integration

Colors computed from theme + accent override:

- Background, text, muted, accent, border colors
- Slide-level background overrides invert all text to white
- Footer adapts to slide background

## Key Design Decisions

- **Widget detection via regex on raw HTML**  -  avoids needing a separate widget token type in the parser; the renderer pattern-matches at render time
- **Inline markdown as a component**  -  reusable across headings, paragraphs, list items, and table cells
- **No dangerouslySetInnerHTML for known patterns**  -  widgets are rendered as proper React elements; only truly unknown HTML falls through to innerHTML
- **Pixel-matched to PDF**  -  same font sizes, spacing, and color logic as `build.js` so the preview matches the export

## Concepts Demonstrated

- Discriminated union token rendering (exhaustive switch)
- Recursive component composition for nested content
- Regex-based inline markdown parsing with index tracking
- Widget detection via HTML attribute pattern matching
- Theme-aware color computation with override cascading
- Pixel-accurate preview-to-export parity
