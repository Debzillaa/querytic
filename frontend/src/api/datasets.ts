import { apiRequest } from "./client";
import type {
  CorrelationMethod,
  CorrelationResponse,
  DatasetProfileResponse,
  DatasetRowsResponse,
  DatasetSummary,
  DatasetUploadResponse,
  TimeSeriesRequest,
  TimeSeriesResponse,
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

export function loadSampleDataset(): Promise<DatasetUploadResponse> {
  return apiRequest<DatasetUploadResponse>("/api/datasets/sample", {
    method: "POST",
  });
}

export function fetchDatasetRows(
  datasetId: string,
  limit = 50,
  offset = 0,
): Promise<DatasetRowsResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return apiRequest<DatasetRowsResponse>(
    `/api/datasets/${datasetId}/rows?${params.toString()}`,
  );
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

export function fetchDatasetTimeSeries(
  datasetId: string,
  payload: TimeSeriesRequest,
): Promise<TimeSeriesResponse> {
  return apiRequest<TimeSeriesResponse>(
    `/api/datasets/${datasetId}/timeseries`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}
