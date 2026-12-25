import { apiRequest } from "./client";
import type {
  CorrelationMethod,
  CorrelationResponse,
  DatasetProfileResponse,
  DatasetSummary,
  DatasetUploadResponse,
} from "../types/dataset";

export function listDatasets(): Promise<DatasetSummary[]> {
  return apiRequest<DatasetSummary[]>("/api/datasets");
}

export function uploadDataset(file: File): Promise<DatasetUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);

  return apiRequest<DatasetUploadResponse>("/api/datasets/upload", {
    method: "POST",
    body: formData,
  });
}

export function fetchDatasetProfile(
  datasetId: string,
): Promise<DatasetProfileResponse> {
  return apiRequest<DatasetProfileResponse>(
    `/api/datasets/${datasetId}/profile`,
  );
}

export function deleteDataset(datasetId: string): Promise<void> {
  return apiRequest<void>(`/api/datasets/${datasetId}`, {
    method: "DELETE",
  });
}

export function fetchDatasetCorrelations(
  datasetId: string,
  method: CorrelationMethod = "pearson",
): Promise<CorrelationResponse> {
  const params = new URLSearchParams({ method });
  return apiRequest<CorrelationResponse>(
    `/api/datasets/${datasetId}/correlations?${params.toString()}`,
  );
}
