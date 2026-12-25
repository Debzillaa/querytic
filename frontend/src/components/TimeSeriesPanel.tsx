import { AlertCircle, Info, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ApiError } from "../api/client";
import { fetchDatasetTimeSeries } from "../api/datasets";
import type {
  DatasetProfileResponse,
  TimeSeriesAgg,
  TimeSeriesFreq,
  TimeSeriesResponse,
} from "../types/dataset";
import { formatNumber } from "../utils/format";

interface TimeSeriesPanelProps {
  datasetId: string;
  profile: DatasetProfileResponse | null;
}

const FREQ_OPTIONS: { value: TimeSeriesFreq; label: string }[] = [
  { value: "D", label: "Daily" },
  { value: "W", label: "Weekly" },
  { value: "M", label: "Monthly" },
  { value: "Q", label: "Quarterly" },
  { value: "Y", label: "Yearly" },
];

const AGG_OPTIONS: TimeSeriesAgg[] = ["sum", "mean", "count", "min", "max"];

const DATE_NAME_HINT =
  /date|time|year|month|day|week|quarter|period|created|updated|timestamp/i;

const TOOLTIP_STYLE = {
  backgroundColor: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "0.5rem",
  fontSize: "12px",
  color: "#f1f5f9",
};

export function TimeSeriesPanel({ datasetId, profile }: TimeSeriesPanelProps) {
  const { dateCandidates, otherDateOptions, numericColumns } = useMemo(() => {
    const cols = profile?.columns ?? [];
    const likelyDates = cols.filter(
      (c) => /date|time/i.test(c.inferred_type) || DATE_NAME_HINT.test(c.name),
    );
    const likelySet = new Set(likelyDates.map((c) => c.name));
    const fallbackDates = cols.filter((c) => !likelySet.has(c.name));
    const numerics = cols.filter(
      (c) => c.inferred_type.toLowerCase() === "numeric",
    );
    return {
      dateCandidates: likelyDates,
      otherDateOptions: fallbackDates,
      numericColumns: numerics,
    };
  }, [profile]);

  const defaultDateCol =
    dateCandidates[0]?.name ?? otherDateOptions[0]?.name ?? "";
  const defaultValueCol = numericColumns[0]?.name ?? "";

  const [dateColumn, setDateColumn] = useState<string>(defaultDateCol);
  const [valueColumn, setValueColumn] = useState<string>(defaultValueCol);
  const [freq, setFreq] = useState<TimeSeriesFreq>("M");
  const [agg, setAgg] = useState<TimeSeriesAgg>("sum");

  const [data, setData] = useState<TimeSeriesResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Keep selections valid once profile finishes loading
  useEffect(() => {
    if (!dateColumn && defaultDateCol) {
      setDateColumn(defaultDateCol);
    }
    if (!valueColumn && defaultValueCol) {
      setValueColumn(defaultValueCol);
    }
  }, [dateColumn, valueColumn, defaultDateCol, defaultValueCol]);

  useEffect(() => {
    if (!dateColumn || !valueColumn) {
      setData(null);
      return;
    }

    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      setNotice(null);
      try {
        const result = await fetchDatasetTimeSeries(datasetId, {
          date_column: dateColumn,
          value_column: valueColumn,
          freq,
          agg,
        });
        if (!cancelled) {
          setData(result);
        }
      } catch (err) {
        if (!cancelled) {
          setData(null);
          if (err instanceof ApiError && err.status === 400) {
            setNotice(err.message);
          } else if (err instanceof ApiError) {
            setError(err.message);
          } else {
            setError("Failed to compute time series.");
          }
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [datasetId, dateColumn, valueColumn, freq, agg]);

  const chartPoints = useMemo(() => {
    if (!data) return [];
    return data.points
      .map((pt) => ({
        x: pt.period ?? pt.date ?? pt.timestamp ?? "",
        y: pt.value,
      }))
      .filter(
        (pt): pt is { x: string; y: number } => pt.y !== null && pt.x !== "",
      );
  }, [data]);

  const summary = useMemo(() => {
    if (chartPoints.length === 0) return null;
    const values = chartPoints.map((p) => p.y);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = values.reduce((acc, v) => acc + v, 0) / values.length;
    return { count: values.length, min, max, avg };
  }, [chartPoints]);

  if (!profile) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 py-14 text-sm text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
        Loading column metadata...
      </div>
    );
  }

  if (numericColumns.length === 0) {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <span>This dataset has no numeric columns to aggregate over time.</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-400">Date column</span>
            <select
              value={dateColumn}
              onChange={(e) => setDateColumn(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-500"
            >
              {dateCandidates.length > 0 && (
                <optgroup label="Detected date columns">
                  {dateCandidates.map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherDateOptions.length > 0 && (
                <optgroup label="Other columns">
                  {otherDateOptions.map((col) => (
                    <option key={col.name} value={col.name}>
                      {col.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-400">Metric column</span>
            <select
              value={valueColumn}
              onChange={(e) => setValueColumn(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-500"
            >
              {numericColumns.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-400">Aggregation</span>
            <select
              value={agg}
              onChange={(e) => setAgg(e.target.value as TimeSeriesAgg)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 capitalize outline-none focus:border-indigo-500"
            >
              {AGG_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-1 text-xs">
          <span className="block font-medium text-slate-400">Frequency</span>
          <div className="inline-flex flex-wrap rounded-lg border border-slate-800 bg-slate-950 p-1">
            {FREQ_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setFreq(option.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  freq === option.value
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 py-16 text-sm text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
          Resampling time series...
        </div>
      ) : notice ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <span>{notice}</span>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : chartPoints.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No valid time-series points were produced for this column pair.
        </div>
      ) : (
        <>
          {summary && (
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                { label: "Periods", value: formatNumber(summary.count, 0) },
                { label: "Min", value: formatNumber(summary.min, 2) },
                { label: "Average", value: formatNumber(summary.avg, 2) },
                { label: "Max", value: formatNumber(summary.max, 2) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
                >
                  <p className="text-[11px] font-medium text-slate-400">
                    {stat.label}
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-white">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-200">
                {agg.toUpperCase()}({valueColumn}) over {dateColumn}
              </h3>
              <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-medium text-slate-400 uppercase">
                {freq}
              </span>
            </div>

            <div className="h-[320px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartPoints}
                  margin={{ top: 10, right: 16, left: 0, bottom: 16 }}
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
                    name={`${agg}(${valueColumn})`}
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
            </div>
          </div>
        </>
      )}
    </div>
  );
}
