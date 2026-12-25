import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "../api/client";
import { fetchDatasetRows } from "../api/datasets";
import type { DatasetRowsResponse } from "../types/dataset";
import { exportRowsToCsv } from "../utils/csv";
import { formatNumber } from "../utils/format";

interface PreviewTableProps {
  datasetId: string;
  datasetName: string;
}

const PAGE_SIZES = [25, 50, 100] as const;

function renderCellValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export function PreviewTable({ datasetId, datasetName }: PreviewTableProps) {
  const [pageSize, setPageSize] = useState<number>(50);
  const [offset, setOffset] = useState<number>(0);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [data, setData] = useState<DatasetRowsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const result = await fetchDatasetRows(datasetId, pageSize, offset);
        if (!cancelled) {
          setData(result);
        }
      } catch (err) {
        if (!cancelled) {
          setData(null);
          if (err instanceof ApiError) {
            setError(err.message);
          } else {
            setError("Failed to load dataset rows.");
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
  }, [datasetId, pageSize, offset, reloadKey]);

  const totalRows = data?.total_rows ?? 0;
  const rowStart = totalRows === 0 ? 0 : offset + 1;
  const rowEnd = data ? Math.min(offset + data.rows.length, totalRows) : 0;
  const canGoPrev = offset > 0 && !isLoading;
  const canGoNext = Boolean(data?.has_more) && !isLoading;
  const exportBaseName = datasetName.replace(/\.csv$/i, "");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Raw Data Preview</h2>
          <p className="text-xs text-slate-400">
            {data
              ? `Showing ${formatNumber(rowStart, 0)}–${formatNumber(rowEnd, 0)} of ${formatNumber(totalRows, 0)} rows`
              : "Paginated view straight from PostgreSQL."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setOffset(0);
              }}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={!data || data.rows.length === 0}
            onClick={() =>
              data &&
              exportRowsToCsv(data.columns, data.rows, `${exportBaseName}-page`)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-indigo-400" />
            Export page CSV
          </button>

          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            title="Refresh rows"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {isLoading && !data ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 py-14 text-sm text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
          Loading rows...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="rounded-lg border border-rose-500/40 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
          >
            Retry
          </button>
        </div>
      ) : data && data.rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No rows found at this offset.
        </div>
      ) : data ? (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-950">
                <tr className="border-b border-slate-800">
                  <th className="w-12 whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] font-medium text-slate-500">
                    #
                  </th>
                  {data.columns.map((col) => (
                    <th
                      key={col}
                      className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] font-medium text-slate-300"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, rowIdx) => (
                  <tr
                    key={offset + rowIdx}
                    className="border-b border-slate-800/60 last:border-b-0 hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] text-slate-500">
                      {offset + rowIdx + 1}
                    </td>
                    {data.columns.map((col) => {
                      const raw = row[col];
                      const isNull = raw === null || raw === undefined;
                      return (
                        <td
                          key={col}
                          title={isNull ? "null" : renderCellValue(raw)}
                          className={`max-w-xs truncate whitespace-nowrap px-3 py-2 font-mono text-[11px] ${
                            isNull ? "italic text-slate-600" : "text-slate-200"
                          }`}
                        >
                          {isNull ? "null" : renderCellValue(raw)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/70 px-4 py-2.5 text-xs text-slate-400">
            <span>
              Page {Math.floor(offset / pageSize) + 1} of{" "}
              {Math.max(1, Math.ceil(totalRows / pageSize))}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={() =>
                  setOffset((prev) => Math.max(0, prev - pageSize))
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => setOffset((prev) => prev + pageSize)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
