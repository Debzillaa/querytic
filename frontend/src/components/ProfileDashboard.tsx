import { AlertCircle, RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";

import type { ColumnProfile, DatasetProfileResponse } from "../types/dataset";
import { formatNumber, formatPercent } from "../utils/format";

interface ProfileDashboardProps {
  profile: DatasetProfileResponse | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

const TYPE_BADGE_STYLES: Record<string, string> = {
  numeric: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  categorical: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  datetime: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  boolean: "border-violet-500/30 bg-violet-500/10 text-violet-300",
  text: "border-slate-600/50 bg-slate-800 text-slate-300",
};

function getTypeBadgeClass(inferredType: string): string {
  return (
    TYPE_BADGE_STYLES[inferredType.toLowerCase()] ??
    "border-slate-700 bg-slate-800 text-slate-300"
  );
}

function ColumnCard({ column }: { column: ColumnProfile }) {
  const topValues = column.top_values ?? [];
  const maxTopCount = topValues.reduce(
    (max, item) => Math.max(max, item.count),
    0,
  );
  const hasNumericStats =
    column.numeric_stats !== null && column.numeric_stats !== undefined;

  return (
    <article className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3
            title={column.name}
            className="truncate font-mono text-sm font-semibold text-white"
          >
            {column.name}
          </h3>
          {column.dtype && (
            <p className="mt-0.5 text-[11px] text-slate-500">{column.dtype}</p>
          )}
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${getTypeBadgeClass(column.inferred_type)}`}
        >
          {column.inferred_type}
        </span>
      </div>

      {(column.missing_count !== undefined ||
        column.missing_percentage !== undefined ||
        column.unique_count !== undefined) && (
        <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            {column.unique_count !== undefined && (
              <span>
                Unique:{" "}
                <strong className="font-medium text-slate-200">
                  {formatNumber(column.unique_count, 0)}
                </strong>
              </span>
            )}
            {(column.missing_count !== undefined ||
              column.missing_percentage !== undefined) && (
              <span>
                Missing:{" "}
                <strong
                  className={`font-medium ${
                    (column.missing_count ?? 0) > 0
                      ? "text-amber-300"
                      : "text-slate-200"
                  }`}
                >
                  {column.missing_count !== undefined
                    ? formatNumber(column.missing_count, 0)
                    : ""}
                  {column.missing_count !== undefined &&
                  column.missing_percentage !== undefined
                    ? " "
                    : ""}
                  {column.missing_percentage !== undefined
                    ? `(${formatPercent(column.missing_percentage, 1)})`
                    : ""}
                </strong>
              </span>
            )}
          </div>

          {column.missing_percentage !== undefined && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${
                  column.missing_percentage > 0
                    ? "bg-amber-400/80"
                    : "bg-emerald-500/70"
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, 100 - column.missing_percentage))}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {hasNumericStats && column.numeric_stats && (
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-3 sm:grid-cols-5">
          {[
            { label: "Min", value: column.numeric_stats.min },
            { label: "Mean", value: column.numeric_stats.mean },
            { label: "Median", value: column.numeric_stats.median },
            { label: "Max", value: column.numeric_stats.max },
            { label: "Std", value: column.numeric_stats.std },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg bg-slate-950/70 px-2 py-1.5 ring-1 ring-slate-800/80"
            >
              <p className="text-[10px] tracking-wide text-slate-500 uppercase">
                {stat.label}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-slate-100">
                {formatNumber(stat.value, 2)}
              </p>
            </div>
          ))}
        </div>
      )}

      {topValues.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-3">
          <p className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Top values
          </p>
          {topValues.slice(0, 5).map((entry, idx) => {
            const widthPct =
              maxTopCount > 0
                ? Math.max(4, (entry.count / maxTopCount) * 100)
                : 0;
            const label =
              entry.value === null || entry.value === ""
                ? "(empty)"
                : String(entry.value);
            return (
              <div key={`${label}-${idx}`} className="space-y-0.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span title={label} className="truncate text-slate-300">
                    {label}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">
                    {formatNumber(entry.count, 0)}
                    {entry.percentage !== null && entry.percentage !== undefined
                      ? ` (${formatPercent(entry.percentage, 1)})`
                      : ""}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-indigo-500/80"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function ProfileDashboard({
  profile,
  isLoading,
  error,
  onRetry,
}: ProfileDashboardProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const availableTypes = useMemo(() => {
    if (!profile) return [];
    const set = new Set(
      profile.columns.map((c) => c.inferred_type.toLowerCase()),
    );
    return Array.from(set).sort();
  }, [profile]);

  const filteredColumns = useMemo(() => {
    if (!profile) return [];
    const query = search.trim().toLowerCase();
    return profile.columns.filter((col) => {
      const matchesType =
        typeFilter === "all" || col.inferred_type.toLowerCase() === typeFilter;
      const matchesSearch =
        query === "" || col.name.toLowerCase().includes(query);
      return matchesType && matchesSearch;
    });
  }, [profile, search, typeFilter]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-24 animate-pulse rounded-xl border border-slate-800 bg-slate-900"
            />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-44 animate-pulse rounded-xl border border-slate-800 bg-slate-900"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-300"
      >
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry profile
        </button>
      </div>
    );
  }

  if (!profile) {
    return null;
  }

  const kpis = [
    {
      label: "Total Rows",
      value: formatNumber(profile.row_count, 0),
      hint: "Loaded records",
    },
    {
      label: "Columns",
      value: formatNumber(profile.column_count, 0),
      hint: `${availableTypes.length} inferred type${availableTypes.length === 1 ? "" : "s"}`,
    },
    {
      label: "Missing Values",
      value: formatNumber(profile.missing_values_total, 0),
      hint: `${formatPercent(profile.missing_percentage, 2)} of all cells`,
      highlight: profile.missing_values_total > 0,
    },
    {
      label: "Duplicate Rows",
      value: formatNumber(profile.duplicate_rows, 0),
      hint:
        profile.duplicate_rows > 0
          ? "Exact duplicate records"
          : "No exact duplicates",
      highlight: profile.duplicate_rows > 0,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
          >
            <p className="text-xs font-medium text-slate-400">{kpi.label}</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tracking-tight ${
                kpi.highlight ? "text-amber-300" : "text-white"
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">{kpi.hint}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTypeFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              typeFilter === "all"
                ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-200"
                : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
            }`}
          >
            All ({profile.columns.length})
          </button>
          {availableTypes.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTypeFilter(type)}
              className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                typeFilter === type
                  ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-200"
                  : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter columns..."
            className="w-full rounded-lg border border-slate-800 bg-slate-900 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>
      </div>

      {filteredColumns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
          No columns match your filter.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredColumns.map((column) => (
            <ColumnCard key={column.name} column={column} />
          ))}
        </div>
      )}
    </div>
  );
}
