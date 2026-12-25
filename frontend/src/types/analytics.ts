export type QueryMode = "sql" | "plan";

export type ChartType = "bar" | "line" | "scatter" | "histogram";

export interface ChartSpec {
  chart_type: ChartType;
  title: string;
  x_axis: string;
  y_axis: string | null;
  x_label: string;
  y_label: string | null;
  reason: string;
}

export interface NLQueryRequest {
  question: string;
  conversation_id?: string | null;
}

export interface NLQueryResponse {
  dataset_id: string;
  conversation_id: string | null;
  question: string;
  intent_summary: string;
  generated_sql: string;
  row_count: number;
  columns: string[];
  rows: Record<string, unknown>[];
  explanation: string;
  chart: ChartSpec | null;
}

export interface ConversationSummary {
  id: string;
  dataset_id: string;
  title: string;
  created_at: string;
}

export interface ConversationMessageOut {
  id: string;
  turn_number: number;
  mode: string;
  question: string;
  intent_summary: string;
  generated_sql: string;
  explanation: string;
  result_preview: Record<string, unknown>[];
  chart_spec: ChartSpec | null;
  created_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessageOut[];
}

/** Unified UI view model for both live query responses and reloaded history turns. */
export interface ChatTurn {
  id: string;
  mode: QueryMode;
  question: string;
  intentSummary: string;
  generatedSql: string;
  explanation: string;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  chart: ChartSpec | null;
  isPreview: boolean;
  createdAt?: string;
}
