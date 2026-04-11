import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  Save,
  Code,
  Loader2,
  BarChart3,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { Button } from "./ui/button";
import { ChartBlockEditor } from "./ChartBlockEditor";
import { LayoutBlockEditor } from "./LayoutBlockEditor";
import { ColorAwareTextarea } from "./ColorPicker";
import { AddSlideButton, AddElementMenu } from "./InsertMenu";
import { WidgetEditor } from "./WidgetEditor";

interface Props {
  deckName: string;
  initialContent: string;
  onChange: (content: string) => void;
  onSave: (content: string) => Promise<void>;
  activeSlide?: number;
  defaultMode?: "hybrid" | "source";
  /** "slides" splits on ---, "headings" splits on ## headings */
  sectionMode?: "slides" | "headings";
  /** Document title to show in the sticky bar */
  docTitle?: string;
}

/** Regex to match chart div lines */
const CHART_RE =
  /<div\s+data-chart="([^"]+)"\s+data-config='([^']+)'\s*><\/div>/;

/** Layout classes we recognize */
const LAYOUT_RE =
  /^<div\s+class="(grid-\d(?:x\d)?|cols(?:-3)?|compare|center)">/;

/** Widget divs */
const WIDGET_RE = /^<div\s+data-widget="[^"]+"/;

/** Split content into segments: text blocks, chart blocks, layout blocks, and widgets */
interface TextSegment {
  type: "text";
  content: string;
  startLine: number;
}
interface ChartSegment {
  type: "chart";
  chartType: string;
  config: Record<string, any>;
  rawLine: string;
  lineIndex: number;
}
interface LayoutSegment {
  type: "layout";
  rawHtml: string;
  startLine: number;
  lineCount: number;
}
interface WidgetSegment {
  type: "widget";
  rawHtml: string;
  lineIndex: number;
}
type Segment = TextSegment | ChartSegment | LayoutSegment | WidgetSegment;

function parseSegments(
  content: string,
  sectionMode: "slides" | "headings" = "slides",
): Segment[] {
  const lines = content.split("\n");
  const segments: Segment[] = [];
  let textLines: string[] = [];
  let textStart = 0;

  // Find where frontmatter ends (second ---)
  let fmEndLine = -1;
  let dc = 0;
  for (let l = 0; l < lines.length; l++) {
    if (/^-{3,}\s*$/.test(lines[l].trim())) {
      dc++;
      if (dc === 2) {
        fmEndLine = l;
        break;
      }
    }
  }

  function flushText() {
    if (textLines.length > 0) {
      segments.push({
        type: "text",
        content: textLines.join("\n"),
        startLine: textStart,
      });
      textLines = [];
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Frontmatter: lines up to and including fmEndLine are one block
    if (i === fmEndLine && fmEndLine >= 0) {
      if (textLines.length === 0) textStart = i;
      textLines.push(line);
      flushText();
      textStart = i + 1;
      continue;
    }
    if (i <= fmEndLine) {
      if (textLines.length === 0) textStart = i;
      textLines.push(line);
      continue;
    }

    // After frontmatter, split on section boundaries
    if (sectionMode === "slides" && /^-{3,}\s*$/.test(line.trim())) {
      flushText();
      segments.push({ type: "text", content: line, startLine: i });
      textStart = i + 1;
      continue;
    }
    if (sectionMode === "headings" && /^#{1,2}\s+/.test(line)) {
      // Flush text before the heading, then start a new text block with the heading
      flushText();
      textStart = i;
      // The heading line starts the new section's text
    }

    // Chart block (single line)
    const chartMatch = line.match(CHART_RE);
    if (chartMatch) {
      flushText();
      try {
        segments.push({
          type: "chart",
          chartType: chartMatch[1],
          config: JSON.parse(chartMatch[2]),
          rawLine: line,
          lineIndex: i,
        });
      } catch {
        textLines.push(line);
        if (textLines.length === 1) textStart = i;
      }
      textStart = i + 1;
      continue;
    }

    // Widget block (single line)
    if (WIDGET_RE.test(line.trim())) {
      flushText();
      segments.push({ type: "widget", rawHtml: line, lineIndex: i });
      textStart = i + 1;
      continue;
    }

    // Layout block (multi-line HTML with div depth)
    const layoutMatch = line.trim().match(LAYOUT_RE);
    if (layoutMatch) {
      flushText();
      const blockStart = i;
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
      segments.push({
        type: "layout",
        rawHtml: htmlBlock,
        startLine: blockStart,
        lineCount: i - blockStart + 1,
      });
      textStart = i + 1;
      continue;
    }

    // Regular text
    if (textLines.length === 0) textStart = i;
    textLines.push(line);
  }
  flushText();
  return segments;
}

export function MarkdownEditor({
  deckName,
  initialContent,
  onChange,
  onSave,
  activeSlide,
  defaultMode = "hybrid",
  sectionMode = "slides",
  docTitle,
}: Props) {
  const [mode, setMode] = useState<"hybrid" | "source">(defaultMode);
  const [sourceContent, setSourceContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const contentRef = useRef(initialContent); // always-current content for save

  const segments = useMemo(
    () => parseSegments(sourceContent, sectionMode),
    [sourceContent, sectionMode],
  );
  const hasBlocks = segments.some(
    (s) => s.type === "chart" || s.type === "layout",
  );

  /** Compute slide boundaries: map each segment to a slide name */
  const slideMap = useMemo(() => {
    const allLines = sourceContent.split("\n");
    let fmEndLine = -1;
    let dashCount = 0;
    for (let l = 0; l < allLines.length; l++) {
      if (/^-{3,}\s*$/.test(allLines[l].trim())) {
        dashCount++;
        if (dashCount === 2) {
          fmEndLine = l;
          break;
        }
      }
    }

    const map: {
      segIndex: number;
      slideName: string;
      slideNum: number;
      showDivider: boolean;
    }[] = [];

    if (sectionMode === "headings") {
      // Headings mode: split on # and ## headings, first section = "Variables"
      let currentSection = "Variables";
      let sectionNum = 0;
      let prevSection = -1;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.type === "text") {
          const lines = seg.content.split("\n");
          for (const line of lines) {
            const hm = line.match(/^#{1,2}\s+(.+)$/);
            if (hm) {
              sectionNum++;
              currentSection = hm[1];
            }
          }
        }
        const showDivider = sectionNum > prevSection && sectionNum > 0;
        if (showDivider) prevSection = sectionNum;
        map.push({
          segIndex: i,
          slideName: currentSection,
          slideNum: sectionNum,
          showDivider,
        });
      }
    } else {
      // Slides mode: split on --- separators
      let currentSlide = "Intro";
      let slideNum = 0;
      let prevSlideForDivider = -1;

      const slideNames = new Map<number, string>();
      let sn = 1,
        pastFm = false,
        dashes = 0,
        firstSlideFound = false;
      for (const line of allLines) {
        const t = line.trim();
        if (!pastFm) {
          if (/^-{3,}$/.test(t)) {
            dashes++;
            if (dashes >= 2) pastFm = true;
          }
          continue;
        }
        if (/^-{3,}$/.test(t)) {
          if (firstSlideFound) sn++;
        }
        const hm = line.match(/^#\s+(.+)$/);
        if (hm && !slideNames.has(sn)) {
          slideNames.set(sn, hm[1]);
          firstSlideFound = true;
        }
      }

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.type === "text") {
          const lines = seg.content.split("\n");
          for (let li = 0; li < lines.length; li++) {
            const absLine = seg.startLine + li;
            const trimmed = lines[li].trim();
            if (absLine <= fmEndLine) continue;
            if (/^-{3,}$/.test(trimmed)) {
              if (slideNum > 0) {
                slideNum++;
                currentSlide = slideNames.get(slideNum) || `Slide ${slideNum}`;
              }
            }
            const hm = lines[li].match(/^#\s+(.+)$/);
            if (hm) {
              if (slideNum === 0) {
                slideNum = 1;
                currentSlide = slideNames.get(1) || hm[1];
              } else currentSlide = hm[1];
            }
          }
        }
        const showDivider = slideNum > prevSlideForDivider && slideNum > 0;
        if (showDivider) prevSlideForDivider = slideNum;
        map.push({
          segIndex: i,
          slideName: currentSlide,
          slideNum,
          showDivider,
        });
      }
    }
    return map;
  }, [segments, sourceContent, sectionMode]);

  /** Track current visible slide via scroll + IntersectionObserver */
  const [currentSlideName, setCurrentSlideName] = useState("Intro");
  const slideHeaderRefs = useRef<Map<number, HTMLElement>>(new Map());
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  /** Group segments into slides for accordion rendering */
  const slideGroups = useMemo(() => {
    const groups: {
      slideNum: number;
      slideName: string;
      segIndices: number[];
    }[] = [];
    let currentGroup: {
      slideNum: number;
      slideName: string;
      segIndices: number[];
    } | null = null;

    for (let i = 0; i < segments.length; i++) {
      const info = slideMap[i];
      const seg = segments[i];
      // Skip --- separator segments
      const isSep =
        seg.type === "text" && /^-{3,}\s*$/.test(seg.content.trim());
      if (isSep) continue;

      if (!currentGroup || info.slideNum !== currentGroup.slideNum) {
        currentGroup = {
          slideNum: info.slideNum,
          slideName: info.slideName,
          segIndices: [],
        };
        groups.push(currentGroup);
      }
      currentGroup.slideName = info.slideName; // keep updating to latest name
      currentGroup.segIndices.push(i);
    }
    return groups;
  }, [segments, slideMap]);

  /** Accordion state — which slide is expanded (by slideNum) */
  const [expandedSlide, setExpandedSlide] = useState<number>(activeSlide ?? 0);

  // Sync accordion to active slide from sidebar
  useEffect(() => {
    if (activeSlide != null) {
      setExpandedSlide(activeSlide);
      // Update dropdown label
      const group = slideGroups.find((g) => g.slideNum === activeSlide);
      if (group) setCurrentSlideName(group.slideName);
    }
  }, [activeSlide, slideGroups]);

  // Compute a simple change summary
  const changeSummary = useMemo(() => {
    if (!dirty) return null;
    const oldLines = initialContent.split("\n");
    const newLines = sourceContent.split("\n");
    const oldSet = new Set(oldLines);
    const newSet = new Set(newLines);
    const added = newLines.filter((l) => !oldSet.has(l)).length;
    const removed = oldLines.filter((l) => !newSet.has(l)).length;
    if (added === 0 && removed === 0) return null;
    const parts: string[] = [];
    if (added > 0) parts.push(`+${added}`);
    if (removed > 0) parts.push(`-${removed}`);
    return parts.join(" ");
  }, [dirty, initialContent, sourceContent]);

  // Sync when deck changes (not on our own edits)
  const prevDeckRef = useRef(deckName);
  const prevInitialRef = useRef(initialContent);
  useEffect(() => {
    const deckChanged = prevDeckRef.current !== deckName;
    const contentChanged = prevInitialRef.current !== initialContent;
    prevDeckRef.current = deckName;
    prevInitialRef.current = initialContent;

    if (deckChanged || (contentChanged && !dirty)) {
      setSourceContent(initialContent);
      contentRef.current = initialContent;
      setDirty(false);
    }
  }, [deckName, initialContent]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await onSave(contentRef.current);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }, [onSave]);

  // Ctrl/Cmd+S to save
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleSave]);

  const updateContent = useCallback(
    (value: string) => {
      setSourceContent(value);
      contentRef.current = value;
      setDirty(true);
      onChange(value);
    },
    [onChange],
  );

  /** Update a specific text segment in hybrid mode */
  const handleSegmentTextChange = useCallback(
    (segmentIndex: number, newText: string) => {
      const lines = sourceContent.split("\n");
      const seg = segments[segmentIndex];
      if (seg.type !== "text") return;
      const oldLines = seg.content.split("\n");
      const newLines = newText.split("\n");
      lines.splice(seg.startLine, oldLines.length, ...newLines);
      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  /** Update a chart block's raw line */
  const handleChartUpdate = useCallback(
    (segmentIndex: number, newRawLine: string) => {
      const lines = sourceContent.split("\n");
      const seg = segments[segmentIndex];
      if (seg.type !== "chart") return;
      lines[seg.lineIndex] = newRawLine;
      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  /** Update a layout block's raw HTML */
  const handleLayoutUpdate = useCallback(
    (segmentIndex: number, newHtml: string) => {
      const lines = sourceContent.split("\n");
      const seg = segments[segmentIndex];
      if (seg.type !== "layout") return;
      const newLines = newHtml.split("\n");
      lines.splice(seg.startLine, seg.lineCount, ...newLines);
      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  /** Delete a chart segment */
  const handleDeleteChart = useCallback(
    (segmentIndex: number) => {
      const lines = sourceContent.split("\n");
      const seg = segments[segmentIndex];
      if (seg.type !== "chart") return;
      lines.splice(seg.lineIndex, 1);
      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  /** Delete a layout segment */
  const handleDeleteLayout = useCallback(
    (segmentIndex: number) => {
      const lines = sourceContent.split("\n");
      const seg = segments[segmentIndex];
      if (seg.type !== "layout") return;
      lines.splice(seg.startLine, seg.lineCount);
      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  /** Swap two segments in the markdown (for move up/down) */
  const handleSwapSegments = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (toIdx < 0 || toIdx >= segments.length) return;
      const from = segments[fromIdx];
      const to = segments[toIdx];

      // Get the raw lines for each segment
      const lines = sourceContent.split("\n");
      const getLines = (seg: Segment) => {
        if (seg.type === "text")
          return {
            start: seg.startLine,
            count: seg.content.split("\n").length,
          };
        if (seg.type === "chart") return { start: seg.lineIndex, count: 1 };
        if (seg.type === "layout")
          return { start: seg.startLine, count: seg.lineCount };
        return { start: 0, count: 0 };
      };

      const a = getLines(from);
      const b = getLines(to);

      // Extract both blocks
      const aLines = lines.slice(a.start, a.start + a.count);
      const bLines = lines.slice(b.start, b.start + b.count);

      // Swap: replace the later one first to preserve indices
      if (a.start < b.start) {
        lines.splice(b.start, b.count, ...aLines);
        lines.splice(a.start, a.count, ...bLines);
      } else {
        lines.splice(a.start, a.count, ...bLines);
        lines.splice(b.start, b.count, ...aLines);
      }

      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  // Build slide list for dropdown navigation
  const slideList = useMemo(() => {
    return slideGroups.map((g) => ({
      name: g.slideName,
      slideNum: g.slideNum,
    }));
  }, [slideGroups]);

  const scrollToSlide = useCallback(
    (slideNum: number) => {
      setExpandedSlide(slideNum);
      setCurrentSlideName(
        slideGroups.find((g) => g.slideNum === slideNum)?.slideName || "",
      );
      // Scroll to the header after render
      requestAnimationFrame(() => {
        const el = slideHeaderRefs.current.get(slideNum);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    },
    [slideGroups],
  );

  /** Add a new slide before the last slide (typically "Thank You") */
  const handleAddSlide = useCallback(() => {
    if (sectionMode === "headings") {
      // Add a new ## section at the end
      updateContent(sourceContent + "\n\n## New Section\n\nContent here.\n");
      return;
    }

    // Slides mode: add before the last ---
    const lines = sourceContent.split("\n");
    let lastSepLine = -1;
    let fmDashes = 0;
    let pastFm = false;
    for (let i = 0; i < lines.length; i++) {
      if (!pastFm && /^-{3,}\s*$/.test(lines[i].trim())) {
        fmDashes++;
        if (fmDashes >= 2) pastFm = true;
        continue;
      }
      if (pastFm && /^-{3,}\s*$/.test(lines[i].trim())) {
        lastSepLine = i;
      }
    }

    const newSlide = "\n---\n\n# New Slide\n\nContent here.\n";

    if (lastSepLine > 0) {
      lines.splice(lastSepLine, 0, ...newSlide.split("\n"));
      updateContent(lines.join("\n"));
    } else {
      updateContent(sourceContent + newSlide);
    }
  }, [sourceContent, updateContent, sectionMode]);

  /** Insert a snippet after a specific segment */
  const handleInsertAtSegment = useCallback(
    (segmentIndex: number, snippet: string) => {
      const lines = sourceContent.split("\n");
      const seg = segments[segmentIndex];
      // Find the end line of this segment
      let endLine: number;
      if (seg.type === "text") {
        endLine = seg.startLine + seg.content.split("\n").length;
      } else if (seg.type === "layout") {
        endLine = seg.startLine + seg.lineCount;
      } else if (seg.type === "chart") {
        endLine = seg.lineIndex + 1;
      } else {
        endLine = lines.length;
      }
      const snippetLines = snippet.split("\n");
      lines.splice(endLine, 0, ...snippetLines);
      updateContent(lines.join("\n"));
    },
    [sourceContent, segments, updateContent],
  );

  // Track visible slide via IntersectionObserver
  useEffect(() => {
    if (mode !== "hybrid") return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const name = (entry.target as HTMLElement).dataset.slideName;
            if (name) setCurrentSlideName(name);
          }
        }
      },
      { root: container, rootMargin: "-30px 0px -80% 0px", threshold: 0 },
    );

    slideHeaderRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [mode, segments, slideMap]);

  return (
    <div className="flex flex-col h-full border-l border-border bg-background">
      {/* Editor toolbar */}
      <div className="h-9 flex items-center justify-between px-2 border-b border-border bg-card/50 flex-shrink-0">
        <div className="flex items-center gap-1">
          {(hasBlocks || defaultMode === "hybrid") && (
            <button
              onClick={() => setMode("hybrid")}
              className={`h-6 px-2 rounded text-[11px] font-medium transition-colors ${
                mode === "hybrid"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}>
              <BarChart3 className="h-3 w-3 inline mr-1" />
              Hybrid
            </button>
          )}
          <button
            onClick={() => setMode("source")}
            className={`h-6 px-2 rounded text-[11px] font-medium transition-colors ${
              mode === "source"
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}>
            <Code className="h-3 w-3 inline mr-1" />
            Source
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {dirty && (
            <div className="flex items-center gap-1.5">
              {changeSummary && (
                <span className="text-[10px] font-mono text-muted-foreground">
                  {changeSummary.split(" ").map((part, i) => (
                    <span
                      key={i}
                      className={
                        part.startsWith("+")
                          ? "text-emerald-500"
                          : "text-red-400"
                      }>
                      {i > 0 ? " " : ""}
                      {part}
                    </span>
                  ))}
                </span>
              )}
              <span className="text-[10px] text-amber-500 font-medium">
                unsaved
              </span>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleSave}
            disabled={saving || !dirty}
            title="Save (⌘S)"
            className="h-6 w-6">
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Save className="h-3 w-3" />
            )}
          </Button>
        </div>
      </div>

      {/* Editor content */}
      <div className="flex-1 overflow-auto relative" ref={scrollContainerRef}>
        {/* Sticky bar with + button */}
        {mode === "hybrid" && (
          <div className="sticky top-0 z-10 h-7 flex items-center gap-1.5 px-2 bg-card/90 backdrop-blur-sm border-b border-border">
            {docTitle && (
              <span className="text-[11px] font-medium text-foreground truncate">
                {docTitle}
              </span>
            )}
            <div className="flex-1" />
            <AddSlideButton onAdd={handleAddSlide} />
          </div>
        )}

        {mode === "source" && (
          <textarea
            ref={textareaRef}
            value={sourceContent}
            onChange={(e) => updateContent(e.target.value)}
            spellCheck={false}
            className="w-full h-full resize-none bg-background text-foreground font-mono text-[13px] leading-relaxed p-4 focus:outline-none"
            style={{ tabSize: 2 }}
          />
        )}

        {mode === "hybrid" && (
          <div className="p-2">
            {slideGroups.map((group, gi) => {
              const isExpanded = expandedSlide === group.slideNum;
              return (
                <div key={`slide-${group.slideNum}`} className="mb-1">
                  {/* Slide accordion header */}
                  <button
                    ref={(el) => {
                      if (el) slideHeaderRefs.current.set(group.slideNum, el);
                    }}
                    data-slide-name={group.slideName}
                    onClick={() =>
                      setExpandedSlide(isExpanded ? -1 : group.slideNum)
                    }
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition-colors ${
                      isExpanded
                        ? "bg-primary/5 text-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}>
                    {isExpanded ? (
                      <ChevronDown className="h-3 w-3 flex-shrink-0" />
                    ) : (
                      <ChevronRight className="h-3 w-3 flex-shrink-0" />
                    )}
                    <span className="text-[12px] font-medium truncate">
                      {group.slideName}
                    </span>
                    <span className="text-[10px] text-muted-foreground ml-auto flex-shrink-0">
                      {group.segIndices.length} blocks
                    </span>
                  </button>

                  {/* Slide content (expanded) */}
                  {isExpanded && (
                    <div className="pl-2 pr-1 pt-1 pb-2">
                      {group.segIndices.map((segIdx) => {
                        const seg = segments[segIdx];
                        return (
                          <div key={`seg-${segIdx}`}>
                            {seg.type === "text" &&
                              (() => {
                                // Strip --- frontmatter delimiters for display
                                const isFrontmatter = seg.content
                                  .trimStart()
                                  .startsWith("---");
                                const displayContent = isFrontmatter
                                  ? seg.content
                                      .replace(/^---\s*\n/, "")
                                      .replace(/\n---\s*$/, "")
                                  : seg.content;
                                return (
                                  <ColorAwareTextarea
                                    value={displayContent}
                                    onChange={(newText) => {
                                      const restored = isFrontmatter
                                        ? `---\n${newText}\n---`
                                        : newText;
                                      handleSegmentTextChange(segIdx, restored);
                                    }}
                                    rows={displayContent.split("\n").length}
                                  />
                                );
                              })()}
                            {seg.type === "chart" && (
                              <ChartBlockEditor
                                chartType={seg.chartType}
                                config={seg.config}
                                rawLine={seg.rawLine}
                                onUpdate={(newLine) =>
                                  handleChartUpdate(segIdx, newLine)
                                }
                                onDelete={() => handleDeleteChart(segIdx)}
                                onMoveUp={
                                  segIdx > 0
                                    ? () =>
                                        handleSwapSegments(segIdx, segIdx - 1)
                                    : undefined
                                }
                                onMoveDown={
                                  segIdx < segments.length - 1
                                    ? () =>
                                        handleSwapSegments(segIdx, segIdx + 1)
                                    : undefined
                                }
                              />
                            )}
                            {seg.type === "layout" && (
                              <LayoutBlockEditor
                                rawHtml={seg.rawHtml}
                                onUpdate={(newHtml) =>
                                  handleLayoutUpdate(segIdx, newHtml)
                                }
                                onDelete={() => handleDeleteLayout(segIdx)}
                                onMoveUp={
                                  segIdx > 0
                                    ? () =>
                                        handleSwapSegments(segIdx, segIdx - 1)
                                    : undefined
                                }
                                onMoveDown={
                                  segIdx < segments.length - 1
                                    ? () =>
                                        handleSwapSegments(segIdx, segIdx + 1)
                                    : undefined
                                }
                              />
                            )}
                            {seg.type === "widget" && (
                              <WidgetEditor
                                rawHtml={seg.rawHtml}
                                onUpdate={(newHtml) => {
                                  const lines = sourceContent.split("\n");
                                  lines[seg.lineIndex] = newHtml;
                                  updateContent(lines.join("\n"));
                                }}
                                onDelete={() => {
                                  const lines = sourceContent.split("\n");
                                  lines.splice(seg.lineIndex, 1);
                                  updateContent(lines.join("\n"));
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                      <div className="flex justify-end mt-1">
                        <AddElementMenu
                          variant={
                            sectionMode === "headings" ? "onepager" : "slides"
                          }
                          onInsert={(snippet) => {
                            if (snippet === "__BG_COLOR__") {
                              // Insert bg comment before the first heading of this slide
                              const firstIdx = group.segIndices[0];
                              const seg = segments[firstIdx];
                              const lines = sourceContent.split("\n");
                              // Find the start line of the first segment in this slide
                              const startLine =
                                seg.type === "text"
                                  ? seg.startLine
                                  : seg.type === "chart"
                                    ? seg.lineIndex
                                    : seg.type === "layout"
                                      ? seg.startLine
                                      : 0;
                              lines.splice(
                                startLine,
                                0,
                                "<!-- bg: #4f46e5 -->",
                              );
                              updateContent(lines.join("\n"));
                            } else {
                              const lastIdx =
                                group.segIndices[group.segIndices.length - 1];
                              handleInsertAtSegment(lastIdx, snippet);
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
