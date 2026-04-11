# Chart Hydration System  -  Lazy Loading with Skeleton-First Rendering

> **Origin:** Selected code from shipped production software

## Problem

Slides can contain any of 28+ chart types (bar, candlestick, sankey, treemap, force graph, 3D scenes, etc.). Loading all chart components upfront would bloat the initial bundle. But charts need to appear instantly when a slide is shown  -  no layout shift, no blank space.

Two rendering contexts make this harder: the **browser preview** (React app) and the **PDF export** (headless Puppeteer). Both need to render the same charts from the same `data-chart` / `data-config` HTML attributes.

## Solution

Two complementary systems that solve the same problem in different contexts:

### Browser: Lazy Registry (`ChartRegistry.tsx`)

- **28 lazy-loaded components**  -  each chart type is `React.lazy(() => import(...))`, so only the charts actually used on a slide are loaded
- **Registry map**  -  `Record<string, LazyExoticComponent>` maps chart type strings to lazy components
- **ResizeObserver measurement**  -  the container measures its own height via `ResizeObserver` and passes it to the chart, so charts fill their available space
- **Suspense fallback**  -  a pulsing skeleton placeholder shows while the chunk loads
- **Unknown type handling**  -  graceful fallback UI for unrecognized chart types

### PDF Export: DOM Hydration (`hydrate.tsx`)

- **Static registry**  -  all 28 components imported directly (no code splitting in Puppeteer)
- **WeakMap root tracking**  -  `WeakMap<HTMLElement, Root>` tracks which DOM nodes have been hydrated, preventing double-renders
- **Skeleton → Chart swap**  -  on first pass, renders a `ChartSkeleton` into each `[data-chart]` element. On the next `requestAnimationFrame`, swaps in the real chart. This ensures the skeleton paints before the chart's heavier render kicks in.
- **Config parsing**  -  reads `data-config` JSON from DOM attributes, with error handling for malformed JSON
- **Cleanup function**  -  `cleanupCharts()` unmounts all roots in a container, preventing memory leaks on slide transitions
- **Default heights**  -  per-chart-type height defaults (3D scenes get 400px, code viewers get 200px)

### The Bridge

The markdown parser produces tokens with `{ type: "chart", chartType, config }`. In the browser, `SlideViewer` renders `<ChartBlock>` from the registry. In the PDF pipeline, `build.js` emits `<div data-chart="..." data-config='...'>` and the hydration script finds and renders them.

## Key Design Decisions

- **Two registries, one interface**  -  both systems consume the same chart type string + config object, so adding a new chart type means adding one entry to each registry
- **WeakMap for root tracking**  -  automatically garbage-collected when DOM nodes are removed, no manual cleanup needed
- **requestAnimationFrame for swap**  -  ensures the skeleton actually paints before the chart renders, avoiding a flash of empty space
- **No global state**  -  hydration is scoped to a container element, so multiple slide previews can coexist

## Concepts Demonstrated

- Code splitting with React.lazy and Suspense
- DOM hydration from data attributes (framework-agnostic rendering)
- WeakMap-based resource tracking with automatic cleanup
- Skeleton-first rendering pattern
- Dual-context rendering (React app vs headless browser)
- Registry pattern for extensible component systems