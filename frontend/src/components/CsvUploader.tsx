import { AlertCircle, Loader2, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";

import { ApiError } from "../api/client";
import { uploadDataset } from "../api/datasets";
import type { DatasetUploadResponse } from "../types/dataset";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB, matches backend limit

interface CsvUploaderProps {
  onUploadComplete: (uploaded: DatasetUploadResponse) => Promise<void> | void;
  compact?: boolean;
}

export function CsvUploader({
  onUploadComplete,
  compact = false,
}: CsvUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function processFile(file: File) {
    setError(null);

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Only .csv files are currently supported.");
      return;
    }
    if (file.size === 0) {
      setError("Selected file is empty.");
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError("File exceeds the 10 MB size limit.");
      return;
    }

    setIsUploading(true);
    try {
      const uploaded = await uploadDataset(file);
      await onUploadComplete(uploaded);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Upload failed. Please try again.");
      }
    } finally {
      setIsUploading(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isUploading) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isUploading) return;

    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function openPicker() {
    if (!isUploading) {
      inputRef.current?.click();
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleInputChange}
        className="hidden"
      />

      <div
        role="button"
        tabIndex={0}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPicker();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed text-center transition outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60 ${
          compact ? "px-3 py-4" : "px-8 py-12"
        } ${
          isDragging
            ? "border-indigo-400 bg-indigo-500/10 text-indigo-200"
            : "border-slate-700 bg-slate-950/60 text-slate-300 hover:border-indigo-500/60 hover:bg-slate-900"
        } ${isUploading ? "cursor-wait opacity-75" : ""}`}
      >
        {isUploading ? (
          <Loader2
            className={`animate-spin text-indigo-400 ${
              compact ? "mb-1.5 h-5 w-5" : "mb-3 h-8 w-8"
            }`}
          />
        ) : (
          <Upload
            className={`text-indigo-400 ${
              compact ? "mb-1.5 h-5 w-5" : "mb-3 h-8 w-8"
            }`}
          />
        )}

        <p
          className={`font-medium text-white ${compact ? "text-xs" : "text-sm"}`}
        >
          {isUploading
            ? "Uploading and indexing CSV..."
            : compact
              ? "Upload CSV dataset"
              : "Drop a CSV file here, or click to browse"}
        </p>
        <p
          className={`mt-1 text-slate-500 ${compact ? "text-[11px]" : "text-xs"}`}
        >
          UTF-8 CSV up to 10 MB
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
