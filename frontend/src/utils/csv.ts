const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NUMERIC_STRING = /^-?\d+(\.\d+)?$/;

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "querytic-results";
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let text: string;
  if (typeof value === "boolean" || typeof value === "number") {
    text = String(value);
  } else if (typeof value === "object") {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  } else {
    text = String(value);
    // Defend against spreadsheet formula injection without mutating plain numbers
    if (FORMULA_PREFIX.test(text) && !NUMERIC_STRING.test(text.trim())) {
      text = `'${text}`;
    }
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function exportRowsToCsv(
  columns: string[],
  rows: Record<string, unknown>[],
  baseName = "querytic-results",
): void {
  if (columns.length === 0 || rows.length === 0) {
    return;
  }

  const csvContent = buildCsvContent(columns, rows);
  if (!csvContent) return;

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `${sanitizeFilename(baseName)}-${dateStamp}.csv`;

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildCsvContent(
  columns: string[],
  rows: Record<string, unknown>[],
): string {
  if (columns.length === 0 || rows.length === 0) {
    return "";
  }
  const headerLine = columns.map((col) => escapeCsvCell(col)).join(",");
  const bodyLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col])).join(","),
  );
  return [headerLine, ...bodyLines].join("\r\n");
}
