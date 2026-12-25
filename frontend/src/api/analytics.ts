import { apiRequest } from "./client";
import type {
  ConversationDetail,
  ConversationSummary,
  NLQueryRequest,
  NLQueryResponse,
  QueryMode,
} from "../types/analytics";

export function askDataset(
  datasetId: string,
  mode: QueryMode,
  payload: NLQueryRequest,
): Promise<NLQueryResponse> {
  const endpoint = mode === "sql" ? "ask-sql" : "ask";
  return apiRequest<NLQueryResponse>(`/api/datasets/${datasetId}/${endpoint}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listConversations(
  datasetId: string,
): Promise<ConversationSummary[]> {
  return apiRequest<ConversationSummary[]>(
    `/api/datasets/${datasetId}/conversations`,
  );
}

export function fetchConversationDetail(
  datasetId: string,
  conversationId: string,
): Promise<ConversationDetail> {
  return apiRequest<ConversationDetail>(
    `/api/datasets/${datasetId}/conversations/${conversationId}`,
  );
}

export function deleteConversation(
  datasetId: string,
  conversationId: string,
): Promise<void> {
  return apiRequest<void>(
    `/api/datasets/${datasetId}/conversations/${conversationId}`,
    {
      method: "DELETE",
    },
  );
}
