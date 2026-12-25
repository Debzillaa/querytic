import { Download, Table2 } from "lucide-react";

import { exportRowsToCsv } from "../utils/csv";

interface ResultsTableProps {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  isPreview?: boolean;
  exportFilename?: string;
}

function renderCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export function ResultsTable({
  columns,
  rows,
  rowCount,
  isPreview = false,
  exportFilename = "querytic-results",
}: ResultsTableProps) {
  if (rows.length === 0 || columns.length === 0) {
    return (
      <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2.5 text-xs text-slate-500">
        No rows returned.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
          <Table2 className="h-3.5 w-3.5 text-slate-500" />
          <span>
            {isPreview
              ? `Saved preview (${rows.length} row${rows.length === 1 ? "" : "s"})`
              : `${rowCount} row${rowCount === 1 ? "" : "s"} returned`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isPreview && (
            <span className="hidden text-[10px] text-slate-500 sm:inline">
              History stores up to 3 preview rows per turn
            </span>
          )}
          <button
            type="button"
            onClick={() => exportRowsToCsv(columns, rows, exportFilename)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <Download className="h-3 w-3 text-indigo-400" />
            Download CSV
          </button>
        </div>
      </div>

      <div className="max-h-72 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-slate-900">
            <tr className="border-b border-slate-800">
              {columns.map((col) => (
                <th
                  key={col}
                  className="whitespace-nowrap px-3 py-2 font-mono text-[11px] font-medium text-slate-300"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-slate-800/60 last:border-b-0 hover:bg-slate-900/60"
              >
                {columns.map((col) => {
                  const raw = row[col];
                  const isNull = raw === null || raw === undefined;
                  return (
                    <td
                      key={col}
                      className={`max-w-xs truncate whitespace-nowrap px-3 py-2 font-mono text-[11px] ${
                        isNull ? "italic text-slate-600" : "text-slate-200"
                      }`}
                      title={isNull ? "null" : renderCellValue(raw)}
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
    </div>
  );
}
