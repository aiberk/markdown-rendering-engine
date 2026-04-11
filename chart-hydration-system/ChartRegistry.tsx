/**
 * Chart registry for the slide viewer.
 * Maps data-chart type names to the main app's chart components.
 */
import React, { lazy, Suspense, useRef, useState, useEffect } from "react";

// Lazy-load chart components from the main app
const BarChart = lazy(() => import("@charts/BarChart"));
const LineComparisonChart = lazy(() => import("@charts/LineComparisonChart"));
const AreaChart = lazy(() => import("@charts/AreaChart"));
const ScatterPlotChart = lazy(() => import("@charts/ScatterPlotChart"));
const RadarChartComponent = lazy(() => import("@charts/RadarChartComponent"));
const CandlestickChart = lazy(() => import("@charts/CandlestickChart"));
const WaterfallChart = lazy(() => import("@charts/WaterfallChart"));
const BoxPlotChart = lazy(() => import("@charts/BoxPlotChart"));
const TreemapChart = lazy(() => import("@charts/TreemapChart"));
const ComposedChartComponent = lazy(
  () => import("@charts/ComposedChartComponent"),
);
const PyramidChart = lazy(() => import("@charts/PyramidChart"));
const TimelineChart = lazy(() => import("@charts/TimelineChart"));
const BandedChart = lazy(() => import("@charts/BandedChart"));
const RadialBarChart = lazy(() => import("@charts/RadialBarChart"));
const BubbleChart = lazy(() => import("@charts/BubbleChart"));
const DataTable = lazy(() => import("@charts/DataTable"));
const FunnelChart = lazy(() => import("@charts/FunnelChart"));
const SankeyChart = lazy(() => import("@charts/SankeyChart"));

const registry: Record<string, React.LazyExoticComponent<any>> = {
  "bar-chart": BarChart,
  "line-comparison": LineComparisonChart,
  "area-chart": AreaChart,
  "scatter-plot": ScatterPlotChart,
  "radar-chart": RadarChartComponent,
  candlestick: CandlestickChart,
  waterfall: WaterfallChart,
  "box-plot": BoxPlotChart,
  treemap: TreemapChart,
  "composed-chart": ComposedChartComponent,
  pyramid: PyramidChart,
  timeline: TimelineChart,
  "banded-chart": BandedChart,
  "radial-bar": RadialBarChart,
  "bubble-chart": BubbleChart,
  "data-table": DataTable,
  "funnel-chart": FunnelChart,
  "sankey-chart": SankeyChart,
};

interface Props {
  chartType: string;
  config: Record<string, any>;
}

export function ChartBlock({ chartType, config }: Props) {
  const Component = registry[chartType];
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(config.height || 320);

  useEffect(() => {
    if (!ref.current) return;
    const measure = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (rect && rect.height > 50) setH(Math.floor(rect.height));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  if (!Component) {
    return (
      <div className="flex items-center justify-center h-full rounded-lg border border-dashed border-border text-muted-foreground text-sm">
        Unknown chart type: {chartType}
      </div>
    );
  }

  return (
    <div ref={ref} className="w-full h-full">
      <Suspense
        fallback={
          <div className="h-full rounded-lg bg-muted animate-pulse flex items-center justify-center text-muted-foreground text-sm">
            Loading chart...
          </div>
        }>
        <Component {...config} height={h} />
      </Suspense>
    </div>
  );
}
