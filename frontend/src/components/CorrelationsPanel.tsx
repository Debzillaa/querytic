import { AlertCircle, Info, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "../api/client";
import { fetchDatasetCorrelations } from "../api/datasets";
import type { CorrelationMethod, CorrelationResponse } from "../types/dataset";

interface CorrelationsPanelProps {
  datasetId: string;
}

function getCellStyle(value: number | null): React.CSSProperties {
  if (value === null || !Number.isFinite(value)) {
    return {};
  }
  const strength = Math.min(1, Math.abs(value));
  const alpha = (0.1 + strength * 0.65).toFixed(2);
  if (value >= 0) {
    return { backgroundColor: `rgba(16, 185, 129, ${alpha})` };
  }
  return { backgroundColor: `rgba(244, 63, 94, ${alpha})` };
}

export function CorrelationsPanel({ datasetId }: CorrelationsPanelProps) {
  const [method, setMethod] = useState<CorrelationMethod>("pearson");
  const [data, setData] = useState<CorrelationResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      setNotice(null);
      try {
        const result = await fetchDatasetCorrelations(datasetId, method);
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
            setError("Failed to compute correlations.");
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
  }, [datasetId, method]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Numeric Correlations
          </h2>
          <p className="text-xs text-slate-400">
            Pairwise relationships across numeric columns (-1.00 to +1.00).
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
          {(["pearson", "spearman"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setMethod(option)}
              className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition ${
                method === option
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 py-14 text-sm text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
          Computing {method} matrix...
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
      ) : data ? (
        <>
          <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Strongest Pairs
            </h3>
            {data.top_pairs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No valid numeric pairs were found.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.top_pairs.map((pair) => {
                  const isPositive = pair.correlation >= 0;
                  const widthPct = Math.min(
                    100,
                    Math.abs(pair.correlation) * 100,
                  );
                  return (
                    <div
                      key={`${pair.column_a}-${pair.column_b}`}
                      className="space-y-1"
                    >
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="truncate font-mono text-slate-200">
                          {pair.column_a}{" "}
                          <span className="text-slate-500">↔</span>{" "}
                          {pair.column_b}
                        </span>
                        <span
                          className={`shrink-0 font-mono font-medium ${
                            isPositive ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          {pair.correlation >= 0 ? "+" : ""}
                          {pair.correlation.toFixed(4)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            isPositive ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
            <div className="border-b border-slate-800 px-4 py-3">
              <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Correlation Matrix
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70">
                    <th className="sticky left-0 bg-slate-950 px-3 py-2 font-mono font-medium text-slate-500">
                      Column
                    </th>
                    {data.numeric_columns.map((col) => (
                      <th
                        key={col}
                        className="px-3 py-2 text-center font-mono font-medium text-slate-300"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.numeric_columns.map((rowCol) => (
                    <tr
                      key={rowCol}
                      className="border-b border-slate-800/70 last:border-b-0"
                    >
                      <td className="sticky left-0 bg-slate-900 px-3 py-2 font-mono font-medium text-slate-300">
                        {rowCol}
                      </td>
                      {data.numeric_columns.map((colName) => {
                        const value = data.matrix[rowCol]?.[colName] ?? null;
                        return (
                          <td
                            key={colName}
                            style={getCellStyle(value)}
                            className="px-3 py-2 text-center font-mono text-slate-100"
                          >
                            {value === null ? "—" : value.toFixed(2)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
