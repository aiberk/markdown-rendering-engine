import React from "react";
import { createRoot, Root } from "react-dom/client";
import ChartSkeleton from "./ChartSkeleton";
import EfficientFrontierChart from "./EfficientFrontierChart";
import ScatterPlotChart from "./ScatterPlotChart";
import LineComparisonChart from "./LineComparisonChart";
import BarChartComponent from "./BarChart";
import AreaChartComponent from "./AreaChart";
import ThreeScene from "./ThreeScene";
import ForceGraph from "./ForceGraph";
import CodeViewer from "./CodeViewer";
import MermaidDiagram from "./MermaidDiagram";
import CandlestickChart from "./CandlestickChart";
import RadarChartComponent from "./RadarChartComponent";
import WaterfallChart from "./WaterfallChart";
import BoxPlotChart from "./BoxPlotChart";
import TreemapChart from "./TreemapChart";
import ComposedChartComponent from "./ComposedChartComponent";
import PyramidChart from "./PyramidChart";
import TimelineChart from "./TimelineChart";
import BandedChart from "./BandedChart";
import RadialBarChartComponent from "./RadialBarChart";
import BubbleChart from "./BubbleChart";
import DataTable from "./DataTable";
import VerticalTimeline from "./VerticalTimeline";
import ComparisonCards from "./ComparisonCards";
import CalloutBlock from "./CalloutBlock";
import AnnotatedImage from "./AnnotatedImage";
import FunnelChart from "./FunnelChart";
import SankeyChart from "./SankeyChart";

// Registry: map data-chart value to a React component
const chartRegistry: Record<string, React.ComponentType<any>> = {
  "efficient-frontier": EfficientFrontierChart,
  "scatter-plot": ScatterPlotChart,
  "line-comparison": LineComparisonChart,
  "bar-chart": BarChartComponent,
  "area-chart": AreaChartComponent,
  "three-scene": ThreeScene,
  "force-graph": ForceGraph,
  "code-viewer": CodeViewer,
  mermaid: MermaidDiagram,
  candlestick: CandlestickChart,
  "radar-chart": RadarChartComponent,
  waterfall: WaterfallChart,
  "box-plot": BoxPlotChart,
  treemap: TreemapChart,
  "composed-chart": ComposedChartComponent,
  pyramid: PyramidChart,
  timeline: TimelineChart,
  "banded-chart": BandedChart,
  "radial-bar": RadialBarChartComponent,
  "bubble-chart": BubbleChart,
  "data-table": DataTable,
  "vertical-timeline": VerticalTimeline,
  "comparison-cards": ComparisonCards,
  callout: CalloutBlock,
  "annotated-image": AnnotatedImage,
  "funnel-chart": FunnelChart,
  "sankey-chart": SankeyChart,
};

// Track roots so we can clean up on unmount
const rootMap = new WeakMap<HTMLElement, Root>();

// Default heights per chart type
const defaultHeights: Record<string, number> = {
  "three-scene": 400,
  "force-graph": 400,
  "code-viewer": 200,
  mermaid: 250,
};

/**
 * Find all <div data-chart="..."> elements inside a container,
 * show a skeleton loader, then render the matching React component.
 */
export function hydrateCharts(container: HTMLElement) {
  const nodes = container.querySelectorAll<HTMLElement>("[data-chart]");
  nodes.forEach((node) => {
    const chartType = node.getAttribute("data-chart");
    if (!chartType || !chartRegistry[chartType]) return;

    // Already hydrated?
    if (rootMap.has(node)) return;

    let config: Record<string, any> = {};
    const raw = node.getAttribute("data-config");
    if (raw) {
      try {
        config = JSON.parse(raw);
      } catch (e) {
        console.warn(`Invalid data-config JSON for chart "${chartType}":`, e);
        return;
      }
    }

    const height = config.height || defaultHeights[chartType] || 320;
    const Component = chartRegistry[chartType];
    const root = createRoot(node);

    // Show skeleton first
    root.render(React.createElement(ChartSkeleton, { height }));
    rootMap.set(node, root);

    // Swap in real chart after a tick (lets skeleton paint)
    requestAnimationFrame(() => {
      // Clear CSS skeleton styles so they don't show behind the chart
      node.style.background = "none";
      node.style.animation = "none";
      node.style.minHeight = "0";
      root.render(React.createElement(Component, config));
    });
  });
}

/**
 * Unmount all hydrated chart roots inside a container.
 */
export function cleanupCharts(container: HTMLElement) {
  const nodes = container.querySelectorAll<HTMLElement>("[data-chart]");
  nodes.forEach((node) => {
    const root = rootMap.get(node);
    if (root) {
      root.unmount();
      rootMap.delete(node);
    }
  });
}
