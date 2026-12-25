import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { ChartSpec } from "../types/analytics";

interface ChartRendererProps {
  chart: ChartSpec;
  rows: Record<string, unknown>[];
  isPreview?: boolean;
}

interface HistogramBin {
  range: string;
  count: number;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "0.5rem",
  fontSize: "12px",
  color: "#f1f5f9",
};

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === "boolean") {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function shortenLabel(value: unknown, maxLength = 14): string {
  const text = String(value ?? "");
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function formatEdge(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function buildHistogramBins(values: number[]): HistogramBin[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);

  if (min === max) {
    return [{ range: formatEdge(min), count: values.length }];
  }

  const binCount = Math.min(
    12,
    Math.max(5, Math.ceil(Math.sqrt(values.length))),
  );
  const step = (max - min) / binCount;
  const counts = new Array<number>(binCount).fill(0);

  for (const v of values) {
    const rawIdx = Math.floor((v - min) / step);
    const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
    counts[idx] += 1;
  }

  return counts.map((count, idx) => ({
    range: `${formatEdge(min + idx * step)}–${formatEdge(min + (idx + 1) * step)}`,
    count,
  }));
}

export function ChartRenderer({
  chart,
  rows,
  isPreview = false,
}: ChartRendererProps) {
  if (rows.length === 0) {
    return null;
  }

  const yKey = chart.y_axis;

  const renderChartBody = () => {
    if (chart.chart_type === "histogram") {
      const numericValues = rows
        .map((row) => toFiniteNumber(row[chart.x_axis]))
        .filter((v): v is number => v !== null);
      const bins = buildHistogramBins(numericValues);
      if (bins.length === 0) return null;

      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={bins}
            margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
          >
            <CartesianGrid
              stroke="#1e293b"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="range"
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
              interval={0}
              angle={-20}
              textAnchor="end"
              height={46}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "#c7d2fe" }}
              labelStyle={{ color: "#f8fafc", fontWeight: 600 }}
              cursor={{ fill: "rgba(99, 102, 241, 0.1)" }}
            />
            <Bar
              dataKey="count"
              name={chart.y_label ?? "Frequency"}
              fill="#6366f1"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (!yKey) {
      return null;
    }

    if (chart.chart_type === "bar") {
      const barData = rows
        .map((row) => {
          const yVal = toFiniteNumber(row[yKey]);
          if (yVal === null) return null;
          return {
            x: String(row[chart.x_axis] ?? "(empty)"),
            y: yVal,
          };
        })
        .filter((item): item is { x: string; y: number } => item !== null);
      if (barData.length === 0) return null;

      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={barData}
            margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
          >
            <CartesianGrid
              stroke="#1e293b"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="x"
              tickFormatter={(value) => shortenLabel(value)}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
              interval={0}
              angle={barData.length > 6 ? -25 : 0}
              textAnchor={barData.length > 6 ? "end" : "middle"}
              height={barData.length > 6 ? 52 : 30}
            />
            <YAxis
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "#c7d2fe" }}
              labelStyle={{ color: "#f8fafc", fontWeight: 600 }}
              cursor={{ fill: "rgba(99, 102, 241, 0.1)" }}
            />
            <Bar
              dataKey="y"
              name={chart.y_label ?? yKey}
              fill="#6366f1"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (chart.chart_type === "line") {
      const lineData = rows
        .map((row) => {
          const yVal = toFiniteNumber(row[yKey]);
          if (yVal === null) return null;
          return {
            x: String(row[chart.x_axis] ?? ""),
            y: yVal,
          };
        })
        .filter((item): item is { x: string; y: number } => item !== null);
      if (lineData.length === 0) return null;

      return (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={lineData}
            margin={{ top: 10, right: 16, left: 0, bottom: 12 }}
          >
            <CartesianGrid
              stroke="#1e293b"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="x"
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "#c7d2fe" }}
              labelStyle={{ color: "#f8fafc", fontWeight: 600 }}
            />
            <Line
              type="monotone"
              dataKey="y"
              name={chart.y_label ?? yKey}
              stroke="#818cf8"
              strokeWidth={2.5}
              dot={{
                r: 3.5,
                fill: "#6366f1",
                stroke: "#0f172a",
                strokeWidth: 1.5,
              }}
              activeDot={{ r: 5, fill: "#a5b4fc" }}
            />
          </LineChart>
        </ResponsiveContainer>
      );
    }

    if (chart.chart_type === "scatter") {
      const scatterData = rows
        .map((row) => {
          const xVal = toFiniteNumber(row[chart.x_axis]);
          const yVal = toFiniteNumber(row[yKey]);
          if (xVal === null || yVal === null) return null;
          return { x: xVal, y: yVal };
        })
        .filter((item): item is { x: number; y: number } => item !== null);
      if (scatterData.length === 0) return null;

      return (
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 12 }}>
            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
            <XAxis
              type="number"
              dataKey="x"
              name={chart.x_label}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={chart.y_label ?? yKey}
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={{ stroke: "#334155" }}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: "#c7d2fe" }}
              labelStyle={{ color: "#f8fafc", fontWeight: 600 }}
              cursor={{ strokeDasharray: "3 3", stroke: "#475569" }}
            />
            <Scatter
              name={`${chart.x_label} vs ${chart.y_label ?? yKey}`}
              data={scatterData}
              fill="#6366f1"
            />
          </ScatterChart>
        </ResponsiveContainer>
      );
    }

    return null;
  };

  const content = renderChartBody();
  if (!content) {
    return null;
  }

  return (
    <figure className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-slate-100">
            {chart.title}
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-400">{chart.reason}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {isPreview && (
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              Preview rows
            </span>
          )}
          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-400 uppercase">
            {chart.chart_type}
          </span>
        </div>
      </div>

      <div className="h-[260px] w-full min-w-0">{content}</div>

      <figcaption className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span>X: {chart.x_label}</span>
        <span>Y: {chart.y_label ?? "Value"}</span>
      </figcaption>
    </figure>
  );
}
