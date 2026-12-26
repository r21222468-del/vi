import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { buildGlobalSearchResults } from '../lib/pilotAnalytics';
import type { NavPageId } from '../types/models';

export function GlobalSearchModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: NavPageId) => void;
}) {
  const { isInvestor, researchEntries, competitors, providers, risks, tasks, documents } = useWorkspace();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const hits = useMemo(
    () =>
      buildGlobalSearchResults({
        query,
        isInvestor,
        researchEntries,
        competitors,
        providers,
        risks,
        tasks,
        documents,
        limit: 20,
      }),
    [query, isInvestor, researchEntries, competitors, providers, risks, tasks, documents]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-start justify-center pt-[10vh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page or search research, hospitals, competitors, risks..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto divide-y divide-slate-100">
          {hits.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              No matching pages or records found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={hit.id}
                type="button"
                onClick={() => {
                  onNavigate(hit.pageId);
                  onClose();
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/60 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase rounded border border-slate-200 bg-slate-50 text-slate-600 shrink-0">
                      {hit.kind}
                    </span>
                    <span className="text-sm font-medium text-slate-900 truncate">{hit.title}</span>
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">{hit.subtitle}</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>{hits.length} result{hits.length === 1 ? '' : 's'}</span>
          <span>ESC to close · ⌘K / Ctrl+K anytime</span>
        </div>
      </div>
    </div>
  );
}
