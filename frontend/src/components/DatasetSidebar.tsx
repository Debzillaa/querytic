import {
  Database,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { ApiError } from "../api/client";
import type { DatasetSummary, DatasetUploadResponse } from "../types/dataset";
import { formatBytes, formatDate, formatNumber } from "../utils/format";
import { CsvUploader } from "./CsvUploader";

interface DatasetSidebarProps {
  datasets: DatasetSummary[];
  selectedDatasetId: string | null;
  isLoading: boolean;
  isLoadingSample: boolean;
  error: string | null;
  onSelect: (datasetId: string) => void;
  onRetry: () => void;
  onDelete: (datasetId: string) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onUploadComplete: (uploaded: DatasetUploadResponse) => Promise<void> | void;
}

export function DatasetSidebar({
  datasets,
  selectedDatasetId,
  isLoading,
  isLoadingSample,
  error,
  onSelect,
  onRetry,
  onDelete,
  onLoadSample,
  onUploadComplete,
}: DatasetSidebarProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleConfirmDelete(datasetId: string) {
    setDeleteError(null);
    setDeletingId(datasetId);
    try {
      await onDelete(datasetId);
      setConfirmDeleteId(null);
    } catch (err) {
      if (err instanceof ApiError) {
        setDeleteError(err.message);
      } else {
        setDeleteError("Failed to delete dataset.");
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-800 bg-slate-900/50 md:w-72 md:border-r md:border-b-0">
      <div className="space-y-2.5 border-b border-slate-800 p-4">
        <div className="flex items-center justify-between">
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

        <button
          type="button"
          disabled={isLoadingSample}
          onClick={() => void onLoadSample()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-indigo-500/50 hover:bg-slate-900 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoadingSample ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
          )}
          {isLoadingSample ? "Loading sample..." : "Try sample dataset"}
        </button>
      </div>

      <div className="max-h-64 flex-1 overflow-y-auto p-3 md:max-h-none">
        {deleteError && (
          <div
            role="alert"
            className="mb-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300"
          >
            {deleteError}
          </div>
        )}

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
            No datasets yet. Upload a CSV or load the sample above.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {datasets.map((dataset) => {
              const isSelected = dataset.id === selectedDatasetId;
              const isConfirming = confirmDeleteId === dataset.id;
              const isDeleting = deletingId === dataset.id;

              return (
                <li
                  key={dataset.id}
                  className={`group rounded-lg border transition ${
                    isSelected
                      ? "border-indigo-500/50 bg-indigo-500/10 text-white"
                      : "border-transparent bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70"
                  }`}
                >
                  <div className="flex items-start gap-1 p-2.5">
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => {
                        setDeleteError(null);
                        onSelect(dataset.id);
                      }}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60"
                    >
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
                    </button>

                    <button
                      type="button"
                      disabled={deletingId !== null}
                      title={`Delete ${dataset.original_filename}`}
                      aria-label={`Delete ${dataset.original_filename}`}
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDeleteId(isConfirming ? null : dataset.id);
                      }}
                      className="shrink-0 rounded-md p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isConfirming && (
                    <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 px-3 py-2 text-[11px]">
                      <span className="text-slate-300">
                        Delete table and chats?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-slate-700 px-2 py-0.5 text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleConfirmDelete(dataset.id)}
                          className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 font-medium text-white transition hover:bg-rose-500 disabled:opacity-60"
                        >
                          {isDeleting && (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
