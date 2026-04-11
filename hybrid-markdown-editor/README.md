# Hybrid Markdown Editor  -  Segment-Aware Editing with Live Chart & Layout Blocks

> **Origin:** Selected code from shipped production software

## Problem

Editing a pitch deck as raw markdown is powerful but painful  -  you can't see charts, layout blocks, or stat grids inline. WYSIWYG editors lose the markdown source. We need a hybrid: show rich previews for charts and layouts, but keep editable text areas for everything else  -  all backed by a single markdown string.

The hard part: edits to any segment must splice back into the correct line positions in the source, without corrupting adjacent segments.

## Solution

A segment-based editor (`MarkdownEditor.tsx`) that parses markdown into typed segments, renders each appropriately, and maps edits back to exact line ranges.

### Segment Parser (`parseSegments`)

Splits the full markdown into an ordered array of typed segments:

- **Text segments**  -  contiguous markdown lines (frontmatter, headings, paragraphs, lists)
- **Chart segments**  -  single-line `data-chart` divs with parsed JSON config
- **Layout segments**  -  multi-line HTML blocks (stat grids, columns, compare panels) with div-depth tracking
- **Widget segments**  -  single-line HTML widgets (images, QR codes, signatures)

Each segment records its **start line** and **line count** in the source, enabling precise splicing.

### Line-Accurate Editing

- `handleSegmentTextChange`  -  replaces lines `[startLine, startLine + oldLineCount)` with new text lines
- `handleChartUpdate`  -  replaces a single line at `lineIndex`
- `handleLayoutUpdate`  -  replaces `lineCount` lines starting at `startLine`
- `handleSwapSegments`  -  extracts two line ranges and swaps them (later range first to preserve indices)
- `handleInsertAtSegment`  -  splices new lines after a segment's end line
- `handleDeleteChart` / `handleDeleteLayout`  -  removes lines from source

### Slide Mapping

A second pass maps segments to slides:

- Tracks frontmatter boundaries (first two `---` lines)
- In **slides mode**: splits on `---` separators, extracts slide titles from `# headings`
- In **headings mode**: splits on `#` / `##` headings for one-pager documents
- Produces `slideMap[]` with slide names and numbers for accordion grouping

### Accordion UI

- Slides rendered as collapsible accordion sections
- `IntersectionObserver` tracks which slide header is visible for the dropdown navigator
- Keyboard shortcut (⌘S) for save with dirty tracking
- Change summary shows `+N / -M` line diff counts
- Syncs with external `activeSlide` prop (sidebar click → expand correct accordion)

## Key Design Decisions

- **Source of truth is always the markdown string**  -  no intermediate AST that could drift
- **Line-indexed segments**  -  every edit operation works on line numbers, not character offsets, making splicing predictable
- **Swap-later-first**  -  when swapping two segments, the one at the higher line index is replaced first so the lower index stays valid
- **Frontmatter as a text segment**  -  displayed with `---` delimiters stripped, restored on save

## Concepts Demonstrated

- Segment-based document model with line-accurate source mapping
- Mixed rendering modes (rich preview + raw text) in a single editor
- Line-range splicing for non-destructive edits
- Slide boundary detection across two splitting strategies
- IntersectionObserver for scroll-aware navigation
- Accordion state management synced with external navigation