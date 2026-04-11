# Markdown-to-PDF Pipeline  -  Slide-by-Slide Rendering with Puppeteer + pdf-lib

## Problem

Convert a markdown file with frontmatter, slide separators (`---`), embedded charts, and HTML layout blocks into a pixel-perfect PDF deck  -  exactly 960×540 per slide, no overflow, no extra pages. Libraries like `md-to-pdf` don't handle embedded React charts, custom layouts, or precise slide dimensions.

## Solution

A two-stage pipeline: **parse** then **render**.

### Stage 1: Parser (`parser.js`)

A hand-rolled markdown tokenizer that handles mixed content:

- **Frontmatter extraction**  -  via `gray-matter`, with theme/brand/accent overrides
- **Slide splitting**  -  splits on `---` / `***` / `___` horizontal rules
- **HTML block detection**  -  tracks `<div>` nesting depth to correctly extract multi-line HTML layout blocks (stat grids, columns, compare panels) without breaking on nested divs
- **Chart extraction**  -  pulls `data-chart` / `data-config` attributes from single-line divs, parses JSON config
- **Inline segment parsing**  -  regex-based extraction of bold, italic, code, and links into typed segments for rich text rendering
- **Background color comments**  -  `<!-- bg: #4f46e5 -->` parsed per-slide

The key complexity is `splitHtmlAndMarkdown()`  -  a state machine that alternates between markdown and HTML modes by tracking div open/close depth across lines.

### Stage 2: Renderer (`build.js`)

- **Per-slide HTML generation**  -  each slide gets a full HTML document with embedded CSS, theme colors, and the chart bundle
- **Puppeteer rendering**  -  each slide rendered in a headless browser at exactly 960×540, with `networkidle0` wait + extra delay for chart hydration
- **PDF merging**  -  individual slide PDFs merged via `pdf-lib` into a single document
- **Progress streaming**  -  `PROGRESS:n/total` lines for SSE integration
- **Theme system**  -  light/dark with accent color overrides, computed color palette (bg, text, muted, accent, borders, code backgrounds)

The CSS alone is ~80 lines handling slide frames, stat grids, columns, compare panels, code blocks, tables, and background-color slides with inverted text.

## Key Design Decisions

- **One page per slide**  -  rendering each slide as its own HTML document guarantees no overflow or page breaks mid-content
- **Chart bundle injection**  -  the pre-built React chart bundle is injected as a `<script>` tag so charts hydrate in the headless browser
- **Timing heuristics**  -  title slides get 500ms, content slides get 1200ms (charts need more time to render)
- **No markdown library for rendering**  -  tokens are converted to HTML strings directly, avoiding any library's opinions about spacing or structure

## Concepts Demonstrated

- Custom markdown tokenizer with mixed HTML/markdown parsing
- Div-depth tracking state machine for nested HTML extraction
- Headless browser automation for pixel-perfect rendering
- PDF merging from individual page buffers
- Theme-aware CSS generation with computed color palettes
- Inline markdown segment parsing (bold/italic/code/links)
