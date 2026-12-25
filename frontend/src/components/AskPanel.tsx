import {
  AlertCircle,
  Bot,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import {
  askDataset,
  deleteConversation,
  fetchConversationDetail,
  listConversations,
} from "../api/analytics";
import { ApiError } from "../api/client";
import type {
  ChatTurn,
  ConversationMessageOut,
  ConversationSummary,
  NLQueryResponse,
  QueryMode,
} from "../types/analytics";
import { formatDate } from "../utils/format";
import { ChartRenderer } from "./ChartRenderer";
import { ResultsTable } from "./ResultsTable";
import { SqlInspector } from "./SqlInspector";

interface AskPanelProps {
  datasetId: string;
  datasetName: string;
}

const STARTER_PROMPTS = [
  "How many total rows are in this dataset?",
  "Show the top 5 categories by count.",
  "Summarize key trends over time if a date column exists.",
];

function deriveColumns(rows: Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      seen.add(key);
    }
  }
  return Array.from(seen);
}

function normalizeMode(raw: string): QueryMode {
  return raw === "plan" ? "plan" : "sql";
}

function mapMessageToTurn(msg: ConversationMessageOut): ChatTurn {
  const rows = Array.isArray(msg.result_preview) ? msg.result_preview : [];
  return {
    id: msg.id,
    mode: normalizeMode(msg.mode),
    question: msg.question,
    intentSummary: msg.intent_summary,
    generatedSql: msg.generated_sql,
    explanation: msg.explanation,
    columns: deriveColumns(rows),
    rows,
    rowCount: rows.length,
    chart: msg.chart_spec ?? null,
    isPreview: true,
    createdAt: msg.created_at,
  };
}

function mapResponseToTurn(res: NLQueryResponse, mode: QueryMode): ChatTurn {
  return {
    id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    mode,
    question: res.question,
    intentSummary: res.intent_summary,
    generatedSql: res.generated_sql,
    explanation: res.explanation,
    columns: res.columns,
    rows: res.rows,
    rowCount: res.row_count,
    chart: res.chart,
    isPreview: false,
  };
}

export function AskPanel({ datasetId, datasetName }: AskPanelProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(
    null,
  );
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);

  const [mode, setMode] = useState<QueryMode>("sql");
  const [question, setQuestion] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSeqRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const refreshConversations = useCallback(async () => {
    setHistoryError(null);
    try {
      const items = await listConversations(datasetId);
      setConversations(items);
    } catch (err) {
      if (err instanceof ApiError) {
        setHistoryError(err.message);
      } else {
        setHistoryError("Failed to load conversation history.");
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [datasetId]);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length, pendingQuestion]);

  async function handleSelectConversation(conversationId: string) {
    if (isSending || deletingConvId !== null) return;
    const reqId = ++loadSeqRef.current;
    setError(null);
    setConfirmDeleteConvId(null);
    setActiveConversationId(conversationId);
    setThreadLoading(true);

    try {
      const detail = await fetchConversationDetail(datasetId, conversationId);
      if (reqId !== loadSeqRef.current) return;
      setTurns(detail.messages.map(mapMessageToTurn));
    } catch (err) {
      if (reqId !== loadSeqRef.current) return;
      setTurns([]);
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to load conversation messages.");
      }
    } finally {
      if (reqId === loadSeqRef.current) {
        setThreadLoading(false);
      }
    }
  }

  function handleNewConversation() {
    if (isSending) return;
    loadSeqRef.current += 1;
    setActiveConversationId(null);
    setConfirmDeleteConvId(null);
    setTurns([]);
    setError(null);
    setThreadLoading(false);
  }

  async function handleConfirmDeleteConversation(conversationId: string) {
    if (isSending || deletingConvId !== null) return;
    setHistoryError(null);
    setDeletingConvId(conversationId);

    try {
      await deleteConversation(datasetId, conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setConfirmDeleteConvId(null);
      if (activeConversationId === conversationId) {
        handleNewConversation();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setHistoryError(err.message);
      } else {
        setHistoryError("Failed to delete conversation.");
      }
    } finally {
      setDeletingConvId(null);
    }
  }

  async function submitQuestion(rawText: string) {
    const trimmed = rawText.trim();
    if (isSending) return;
    if (trimmed.length < 3) {
      setError("Please enter a question of at least 3 characters.");
      return;
    }

    setError(null);
    setIsSending(true);
    setPendingQuestion(trimmed);
    setQuestion("");

    try {
      const response = await askDataset(datasetId, mode, {
        question: trimmed,
        conversation_id: activeConversationId,
      });

      const newTurn = mapResponseToTurn(response, mode);
      setTurns((prev) => [...prev, newTurn]);

      if (response.conversation_id) {
        setActiveConversationId(response.conversation_id);
      }
      void refreshConversations();
    } catch (err) {
      setQuestion(trimmed);
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Query failed. Please try again.");
      }
    } finally {
      setPendingQuestion(null);
      setIsSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(question);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitQuestion(question);
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 lg:h-[calc(100vh-14.5rem)] lg:min-h-[560px] lg:flex-row">
      {/* History Sidebar */}
      <aside className="flex w-full shrink-0 flex-col border-b border-slate-800 bg-slate-950/60 lg:w-64 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between border-b border-slate-800 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            <History className="h-3.5 w-3.5 text-indigo-400" />
            <span>History</span>
          </div>
          <button
            type="button"
            onClick={handleNewConversation}
            disabled={isSending}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-indigo-500/60 hover:text-white disabled:opacity-50"
          >
            <MessageSquarePlus className="h-3 w-3" />
            New chat
          </button>
        </div>

        <div className="max-h-40 flex-1 overflow-y-auto p-2 lg:max-h-none">
          {historyError && (
            <div
              role="alert"
              className="mb-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300"
            >
              {historyError}
            </div>
          )}

          {historyLoading ? (
            <div className="space-y-1.5 p-1">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-11 animate-pulse rounded-lg bg-slate-900"
                />
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <p className="p-3 text-center text-xs text-slate-500">
              No saved conversations yet.
            </p>
          ) : (
            <ul className="space-y-1">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const isConfirming = confirmDeleteConvId === conv.id;
                const isDeleting = deletingConvId === conv.id;

                return (
                  <li
                    key={conv.id}
                    className={`group rounded-lg border transition ${
                      isActive
                        ? "border-indigo-500/50 bg-indigo-500/10 text-white"
                        : "border-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-start gap-1 px-2 py-1.5">
                      <button
                        type="button"
                        disabled={isSending || isDeleting}
                        onClick={() => void handleSelectConversation(conv.id)}
                        className="min-w-0 flex-1 text-left disabled:opacity-60"
                      >
                        <p
                          className="truncate text-xs font-medium"
                          title={conv.title}
                        >
                          {conv.title}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {formatDate(conv.created_at)}
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={isSending || deletingConvId !== null}
                        title="Delete conversation"
                        aria-label={`Delete conversation ${conv.title}`}
                        onClick={() => {
                          setHistoryError(null);
                          setConfirmDeleteConvId(isConfirming ? null : conv.id);
                        }}
                        className="shrink-0 rounded p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-40 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>

                    {isConfirming && (
                      <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 px-2.5 py-1.5 text-[10px]">
                        <span className="text-slate-300">Delete chat?</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteConvId(null)}
                            className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() =>
                              void handleConfirmDeleteConversation(conv.id)
                            }
                            className="inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 font-medium text-white hover:bg-rose-500 disabled:opacity-60"
                          >
                            {isDeleting && (
                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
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

      {/* Main Chat Pane */}
      <div className="flex min-h-[460px] min-w-0 flex-1 flex-col">
        <div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
          {threadLoading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
              Loading conversation...
            </div>
          ) : turns.length === 0 && !pendingQuestion ? (
            <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-white">
                Ask anything about {datasetName}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Use <strong>SQL mode</strong> for percentages, CTEs, date math,
                and follow-up questions (executed read-only after AST
                validation), or <strong>Plan mode</strong> for structured
                single-table queries.
              </p>

              <div className="mt-6 flex w-full flex-col gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitQuestion(prompt)}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-left text-xs text-slate-300 transition hover:border-indigo-500/50 hover:bg-slate-900 hover:text-white"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {turns.map((turn) => (
                <div key={turn.id} className="space-y-3">
                  <div className="flex items-start justify-end gap-2.5">
                    <div className="max-w-2xl rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-2.5 text-sm text-white">
                      {turn.question}
                    </div>
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-slate-300">
                      <UserIcon className="h-3.5 w-3.5" />
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
                      <Bot className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-3 rounded-2xl rounded-tl-sm border border-slate-800 bg-slate-900/90 p-4">
                      <p className="text-sm leading-relaxed text-slate-100">
                        {turn.explanation}
                      </p>

                      {turn.chart && (
                        <ChartRenderer
                          chart={turn.chart}
                          rows={turn.rows}
                          isPreview={turn.isPreview}
                        />
                      )}

                      <ResultsTable
                        columns={turn.columns}
                        rows={turn.rows}
                        rowCount={turn.rowCount}
                        isPreview={turn.isPreview}
                      />

                      <SqlInspector sql={turn.generatedSql} mode={turn.mode} />
                    </div>
                  </div>
                </div>
              ))}

              {pendingQuestion && (
                <div className="space-y-3">
                  <div className="flex items-start justify-end gap-2.5">
                    <div className="max-w-2xl rounded-2xl rounded-tr-sm bg-indigo-600/80 px-4 py-2.5 text-sm text-white">
                      {pendingQuestion}
                    </div>
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-slate-300">
                      <UserIcon className="h-3.5 w-3.5" />
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 text-xs text-slate-400">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    </div>
                    <span>
                      {mode === "sql"
                        ? "Generating and validating PostgreSQL query..."
                        : "Building structured analytical plan..."}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Error banner + Composer */}
        <div className="border-t border-slate-800 bg-slate-950/70 p-3 sm:p-4">
          {error && (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                {[
                  { id: "sql", label: "SQL Mode" },
                  { id: "plan", label: "Plan Mode" },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={isSending}
                    onClick={() => setMode(option.id as QueryMode)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                      mode === option.id
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <span className="text-[11px] text-slate-500">
                {activeConversationId
                  ? "Follow-up context active (last 5 turns)"
                  : "New conversation"}
              </span>
            </div>

            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                maxLength={500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isSending}
                placeholder="Ask a question about your data... (Enter to send, Shift+Enter for new line)"
                className="flex-1 resize-none rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isSending || question.trim().length < 3}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
