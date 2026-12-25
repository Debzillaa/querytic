import { Check, ChevronDown, ChevronRight, Code2, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { QueryMode } from "../types/analytics";

interface SqlInspectorProps {
  sql: string;
  mode: QueryMode;
}

export function SqlInspector({ sql, mode }: SqlInspectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950/70">
      <div className="flex items-center justify-between px-3 py-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center gap-2 text-xs font-medium text-slate-300 transition hover:text-white"
        >
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
          <Code2 className="h-3.5 w-3.5 text-indigo-400" />
          <span>{isOpen ? "Hide generated SQL" : "Inspect generated SQL"}</span>
          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-400 uppercase">
            {mode === "sql" ? "SQL · read-only" : "Plan"}
          </span>
        </button>

        {isOpen && (
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy
              </>
            )}
          </button>
        )}
      </div>

      {isOpen && (
        <pre className="overflow-x-auto border-t border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-indigo-200">
          <code>{sql}</code>
        </pre>
      )}
    </div>
  );
}
