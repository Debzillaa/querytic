import { Database, FileSpreadsheet, RefreshCw } from "lucide-react";

import type { DatasetSummary, DatasetUploadResponse } from "../types/dataset";
import { formatBytes, formatDate, formatNumber } from "../utils/format";
import { CsvUploader } from "./CsvUploader";

interface DatasetSidebarProps {
  datasets: DatasetSummary[];
  selectedDatasetId: string | null;
  isLoading: boolean;
  error: string | null;
  onSelect: (datasetId: string) => void;
  onRetry: () => void;
  onUploadComplete: (uploaded: DatasetUploadResponse) => Promise<void> | void;
}

export function DatasetSidebar({
  datasets,
  selectedDatasetId,
  isLoading,
  error,
  onSelect,
  onRetry,
  onUploadComplete,
}: DatasetSidebarProps) {
  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-800 bg-slate-900/50 md:w-72 md:border-r md:border-b-0">
      <div className="border-b border-slate-800 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            <Database className="h-3.5 w-3.5 text-indigo-400" />
            <span>Datasets</span>
            <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
              {datasets.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            title="Refresh datasets"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        <CsvUploader compact onUploadComplete={onUploadComplete} />
      </div>

      <div className="max-h-64 flex-1 overflow-y-auto p-3 md:max-h-none">
        {isLoading && datasets.length === 0 ? (
          <div className="space-y-2">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-16 animate-pulse rounded-lg border border-slate-800/80 bg-slate-900"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <p>{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 font-medium text-rose-200 underline hover:text-white"
            >
              Try again
            </button>
          </div>
        ) : datasets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
            No datasets yet. Upload a CSV above to start exploring.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {datasets.map((dataset) => {
              const isSelected = dataset.id === selectedDatasetId;
              return (
                <li key={dataset.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(dataset.id)}
                    className={`w-full rounded-lg border p-3 text-left transition ${
                      isSelected
                        ? "border-indigo-500/50 bg-indigo-500/10 text-white"
                        : "border-transparent bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <FileSpreadsheet
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isSelected ? "text-indigo-400" : "text-slate-500"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          title={dataset.original_filename}
                          className="truncate text-sm font-medium"
                        >
                          {dataset.original_filename}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {formatNumber(dataset.row_count, 0)} rows ·{" "}
                          {formatNumber(dataset.column_count, 0)} cols
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatBytes(dataset.size_bytes)} ·{" "}
                          {formatDate(dataset.created_at)}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
