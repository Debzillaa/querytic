import {
  BarChart3,
  LayoutGrid,
  Loader2,
  LogOut,
  Sparkles,
  Table2,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "./api/client";
import {
  deleteDataset,
  fetchDatasetProfile,
  listDatasets,
  loadSampleDataset,
} from "./api/datasets";
import { AskPanel } from "./components/AskPanel";
import { AuthForm } from "./components/AuthForm";
import { CorrelationsPanel } from "./components/CorrelationsPanel";
import { CsvUploader } from "./components/CsvUploader";
import { DatasetSidebar } from "./components/DatasetSidebar";
import { PreviewTable } from "./components/PreviewTable";
import { ProfileDashboard } from "./components/ProfileDashboard";
import { TimeSeriesPanel } from "./components/TimeSeriesPanel";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type {
  DatasetProfileResponse,
  DatasetSummary,
  DatasetUploadResponse,
} from "./types/dataset";
import { formatBytes, formatDate, formatNumber } from "./utils/format";

type WorkspaceTab =
  | "profile"
  | "preview"
  | "correlations"
  | "timeseries"
  | "ask";

function AuthenticatedWorkspace() {
  const { user, logout } = useAuth();
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(
    null,
  );
  const [datasetsLoading, setDatasetsLoading] = useState(true);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);
  const [datasetsReloadKey, setDatasetsReloadKey] = useState(0);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);

  const [profile, setProfile] = useState<DatasetProfileResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileReloadKey, setProfileReloadKey] = useState(0);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("profile");
  const datasetsRef = useRef<DatasetSummary[]>([]);

  useEffect(() => {
    datasetsRef.current = datasets;
  }, [datasets]);

  useEffect(() => {
    let cancelled = false;

    async function loadDatasets() {
      setDatasetsLoading(true);
      setDatasetsError(null);
      try {
        const items = await listDatasets();
        if (cancelled) return;
        setDatasets(items);
        setSelectedDatasetId((current) => {
          if (current && items.some((d) => d.id === current)) {
            return current;
          }
          return items[0]?.id ?? null;
        });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setDatasetsError(err.message);
        } else {
          setDatasetsError("Failed to load datasets.");
        }
      } finally {
        if (!cancelled) {
          setDatasetsLoading(false);
        }
      }
    }

    void loadDatasets();
    return () => {
      cancelled = true;
    };
  }, [datasetsReloadKey]);

  useEffect(() => {
    if (!selectedDatasetId) {
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return;
    }

    let cancelled = false;

    async function loadProfile(datasetId: string) {
      setProfileLoading(true);
      setProfileError(null);
      try {
        const result = await fetchDatasetProfile(datasetId);
        if (!cancelled) {
          setProfile(result);
        }
      } catch (err) {
        if (!cancelled) {
          setProfile(null);
          if (err instanceof ApiError) {
            setProfileError(err.message);
          } else {
            setProfileError("Failed to load dataset profile.");
          }
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    }

    void loadProfile(selectedDatasetId);
    return () => {
      cancelled = true;
    };
  }, [selectedDatasetId, profileReloadKey]);

  const handleUploadComplete = useCallback(
    async (uploaded: DatasetUploadResponse) => {
      setSampleError(null);
      setSelectedDatasetId(uploaded.dataset_id);
      setActiveTab("profile");
      try {
        const items = await listDatasets();
        setDatasets(items);
        setDatasetsError(null);
      } catch {
        setDatasetsReloadKey((k) => k + 1);
      }
    },
    [],
  );

  const handleLoadSample = useCallback(async () => {
    setSampleError(null);
    setIsLoadingSample(true);
    try {
      const sample = await loadSampleDataset();
      await handleUploadComplete(sample);
    } catch (err) {
      if (err instanceof ApiError) {
        setSampleError(err.message);
      } else {
        setSampleError("Failed to load sample dataset.");
      }
    } finally {
      setIsLoadingSample(false);
    }
  }, [handleUploadComplete]);

  const handleDeleteDataset = useCallback(async (datasetId: string) => {
    await deleteDataset(datasetId);
    const remaining = datasetsRef.current.filter((d) => d.id !== datasetId);
    setDatasets(remaining);
    setSelectedDatasetId((current) =>
      current === datasetId ? (remaining[0]?.id ?? null) : current,
    );
    if (remaining.length === 0) {
      setActiveTab("profile");
    }
  }, []);

  const selectedDataset =
    datasets.find((item) => item.id === selectedDatasetId) ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900/80 px-4 backdrop-blur sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-sm font-bold text-indigo-400 ring-1 ring-indigo-500/30">
            Q
          </div>
          <span className="font-semibold tracking-tight text-white">
            Querytic
          </span>
          {selectedDataset && (
            <>
              <span className="hidden text-slate-600 sm:inline">/</span>
              <span className="hidden truncate text-sm text-slate-300 sm:inline">
                {selectedDataset.original_filename}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden rounded-full border border-slate-800 bg-slate-950 px-3 py-1 text-xs text-slate-300 sm:inline">
            {user?.email}
          </span>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        <DatasetSidebar
          datasets={datasets}
          selectedDatasetId={selectedDatasetId}
          isLoading={datasetsLoading}
          isLoadingSample={isLoadingSample}
          error={datasetsError}
          onSelect={(id) => setSelectedDatasetId(id)}
          onRetry={() => setDatasetsReloadKey((k) => k + 1)}
          onDelete={handleDeleteDataset}
          onLoadSample={handleLoadSample}
          onUploadComplete={handleUploadComplete}
        />

        <main className="min-w-0 flex-1 overflow-y-auto p-5 sm:p-8">
          {sampleError && (
            <div
              role="alert"
              className="mx-auto mb-4 max-w-6xl rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {sampleError}
            </div>
          )}

          {!selectedDataset ? (
            <div className="mx-auto max-w-xl space-y-5 py-10">
              <div className="text-center">
                <h1 className="text-xl font-semibold text-white">
                  Upload a CSV to begin analyzing
                </h1>
                <p className="mt-2 text-sm text-slate-400">
                  Querytic will profile every column, store the table safely in
                  PostgreSQL, and prepare it for natural-language SQL queries.
                </p>
              </div>
              <CsvUploader onUploadComplete={handleUploadComplete} />

              <div className="flex items-center gap-3 text-xs text-slate-500">
                <div className="h-px flex-1 bg-slate-800" />
                <span>or</span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={isLoadingSample}
                onClick={() => void handleLoadSample()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-4 py-3 text-sm font-medium text-indigo-200 transition hover:bg-indigo-500/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoadingSample ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {isLoadingSample
                  ? "Loading sample sales dataset..."
                  : "Try sample dataset (sample_sales.csv)"}
              </button>
            </div>
          ) : (
            <div className="mx-auto max-w-6xl space-y-6">
              <div className="flex flex-col gap-4 border-b border-slate-800 pb-5 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0">
                  <h1 className="truncate text-xl font-semibold text-white">
                    {selectedDataset.original_filename}
                  </h1>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 ring-1 ring-slate-800">
                      {formatNumber(selectedDataset.row_count, 0)} rows
                    </span>
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 ring-1 ring-slate-800">
                      {formatNumber(selectedDataset.column_count, 0)} columns
                    </span>
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 ring-1 ring-slate-800">
                      {formatBytes(selectedDataset.size_bytes)}
                    </span>
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 ring-1 ring-slate-800">
                      Uploaded {formatDate(selectedDataset.created_at)}
                    </span>
                  </div>
                </div>

                <nav className="inline-flex flex-wrap self-start rounded-lg border border-slate-800 bg-slate-900 p-1 lg:self-auto">
                  {[
                    { id: "profile", label: "Profile", icon: BarChart3 },
                    { id: "preview", label: "Preview", icon: Table2 },
                    {
                      id: "correlations",
                      label: "Correlations",
                      icon: LayoutGrid,
                    },
                    {
                      id: "timeseries",
                      label: "Time Series",
                      icon: TrendingUp,
                    },
                    { id: "ask", label: "Ask AI", icon: Sparkles },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id as WorkspaceTab)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                          isActive
                            ? "bg-indigo-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </nav>
              </div>

              {activeTab === "profile" && (
                <ProfileDashboard
                  profile={profile}
                  isLoading={profileLoading}
                  error={profileError}
                  onRetry={() => setProfileReloadKey((k) => k + 1)}
                />
              )}

              {activeTab === "preview" && (
                <PreviewTable
                  key={selectedDataset.id}
                  datasetId={selectedDataset.id}
                  datasetName={selectedDataset.original_filename}
                />
              )}

              {activeTab === "correlations" && (
                <CorrelationsPanel datasetId={selectedDataset.id} />
              )}

              {activeTab === "timeseries" && (
                <TimeSeriesPanel
                  key={selectedDataset.id}
                  datasetId={selectedDataset.id}
                  profile={profile}
                />
              )}

              {activeTab === "ask" && (
                <AskPanel
                  key={selectedDataset.id}
                  datasetId={selectedDataset.id}
                  datasetName={selectedDataset.original_filename}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function WorkspaceShell() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Restoring session...
      </div>
    );
  }

  if (!user) {
    return <AuthForm />;
  }

  return <AuthenticatedWorkspace />;
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
