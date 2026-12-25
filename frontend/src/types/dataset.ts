export interface DatasetSummary {
  id: string;
  original_filename: string;
  table_name: string;
  size_bytes: number;
  row_count: number;
  column_count: number;
  created_at: string;
}

export interface DatasetUploadResponse {
  dataset_id: string;
  original_filename: string;
  table_name: string;
  size_bytes: number;
  row_count: number;
  column_count: number;
  columns: string[];
  status: string;
}

export interface DatasetRowsResponse {
  dataset_id: string;
  total_rows: number;
  limit: number;
  offset: number;
  has_more: boolean;
  columns: string[];
  rows: Record<string, unknown>[];
}

export interface TopValue {
  value: string | number | boolean | null;
  count: number;
  percentage?: number | null;
}

export interface NumericStats {
  min?: number | null;
  max?: number | null;
  mean?: number | null;
  median?: number | null;
  std?: number | null;
}

export interface ColumnProfile {
  name: string;
  dtype?: string;
  inferred_type: string;
  missing_count?: number;
  missing_percentage?: number;
  unique_count?: number;
  numeric_stats?: NumericStats | null;
  top_values?: TopValue[] | null;
}

export interface DatasetProfileResponse {
  dataset_id: string;
  row_count: number;
  column_count: number;
  missing_values_total: number;
  missing_percentage: number;
  duplicate_rows: number;
  columns: ColumnProfile[];
}

export type CorrelationMethod = "pearson" | "spearman";

export interface CorrelationPair {
  column_a: string;
  column_b: string;
  correlation: number;
}

export interface CorrelationResponse {
  dataset_id: string;
  method: CorrelationMethod;
  numeric_columns: string[];
  matrix: Record<string, Record<string, number | null>>;
  top_pairs: CorrelationPair[];
}

export type TimeSeriesFreq = "D" | "W" | "M" | "Q" | "Y";
export type TimeSeriesAgg = "sum" | "mean" | "count" | "min" | "max";

export interface TimeSeriesRequest {
  date_column: string;
  value_column: string;
  freq: TimeSeriesFreq;
  agg: TimeSeriesAgg;
}

export interface TimeSeriesPoint {
  period?: string;
  date?: string;
  timestamp?: string;
  value: number | null;
}

export interface TimeSeriesResponse {
  dataset_id: string;
  date_column: string;
  value_column: string;
  freq: TimeSeriesFreq;
  agg: TimeSeriesAgg;
  points: TimeSeriesPoint[];
}
