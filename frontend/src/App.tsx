import { AuthForm } from "./components/AuthForm";
import { AuthProvider, useAuth } from "./context/AuthContext";

function WorkspaceShell() {
  const { user, isLoading, logout } = useAuth();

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

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="flex h-14 items-center justify-between border-b border-slate-800 bg-slate-900/70 px-6 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-sm font-bold text-indigo-400 ring-1 ring-indigo-500/30">
            Q
          </div>
          <span className="font-semibold tracking-tight text-white">
            Querytic
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="rounded-full border border-slate-800 bg-slate-950 px-3 py-1 text-xs text-slate-300">
            {user.email}
          </span>
          <button
            type="button"
            onClick={logout}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center p-8">
        <div className="w-full rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
          <h2 className="text-lg font-medium text-white">
            Signed in as {user.email}
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Authentication and CORS are connected. Next up (Step 20): dataset
            sidebar, CSV upload, and profiling dashboard.
          </p>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
