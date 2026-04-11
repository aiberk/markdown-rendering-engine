# Browser-Side Markdown Parser  -  Hand-Rolled Tokenizer with Layout Recognition

> **Origin:** Selected code from shipped production software

## Problem

The app needs a markdown parser that runs entirely in the browser (no Node dependencies), handles the same slide/frontmatter/chart syntax as the PDF pipeline, and additionally recognizes structured HTML layout blocks (stat grids, columns, compare panels)  -  turning them into typed tokens that React components can render directly.

Standard markdown parsers (marked, remark) don't understand custom `data-chart` divs, slide separators as structural boundaries, or HTML layout patterns as first-class token types.

## Solution

A zero-dependency TypeScript parser (`parser-browser.ts`) that tokenizes markdown into a discriminated union of slide tokens:

### Frontmatter Extraction

- Regex-based YAML parsing (no `gray-matter` dependency in the browser)
- Extracts key-value pairs, handles quoted and unquoted values

### Slide Splitting

- Splits on `---` / `***` / `___` horizontal rules
- Injects a synthetic title slide from frontmatter if present
- Per-slide background color via `<!-- bg: #hex -->` comments

### Layout Token Recognition (`tryParseLayoutToken`)

The most interesting part  -  pattern-matches HTML blocks into structured tokens:

- **Stat grids** (`grid-2`, `grid-3`, `grid-2x3`)  -  extracts `.num`, `.label`, and optional extra text from each stat card
- **Columns** (`cols`, `cols-3`)  -  extracts panel headings and HTML content
- **Compare panels**  -  two-column comparison with headings
- **Center blocks**  -  centered content extraction

Each uses targeted regex to pull structured data from the HTML, falling back to raw HTML passthrough if no pattern matches.

### Line-by-Line Tokenizer (`tokenizeSlide`)

A single-pass tokenizer that handles:

- Chart divs (JSON config extraction)
- HTML blocks with div-depth tracking (same state machine as the Node parser)
- Headings, code blocks, blockquotes
- Ordered and unordered lists
- Tables (header + separator + rows detection)
- Multi-line paragraph aggregation (stops at any structural element)

### Reuse Across Document Types

The same tokenization logic is reused by `email-parser.ts` and `onepager-parser.ts`  -  each wraps the core tokenizer with different splitting strategies (no slide splits for emails, heading-based sections for one-pagers).

## Key Design Decisions

- **No dependencies**  -  runs in any browser without bundling a markdown library
- **Typed tokens**  -  discriminated union (`SlideToken`) means the renderer gets type-safe access to chart configs, stat arrays, panel lists
- **Fallback to raw HTML**  -  unrecognized HTML blocks pass through as `{ type: "html", raw }` so nothing is lost
- **Single-pass**  -  one iteration through lines, no backtracking

## Concepts Demonstrated

- Hand-rolled recursive-descent-style tokenizer
- Pattern matching HTML into structured data via regex
- Div-depth tracking for multi-line HTML block extraction
- Discriminated union token types for type-safe rendering
- Parser reuse across multiple document formats