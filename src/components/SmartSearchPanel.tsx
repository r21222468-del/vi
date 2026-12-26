import React, { useRef, useState } from 'react';
import { FileImage, Loader2, Search, X, ArrowUpRight } from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatSimilarityPct } from '../lib/similarity';
import { useWorkspace } from '../contexts/WorkspaceContext';
import type { NavPageId, SemanticSearchResultItem } from '../types/models';

const KIND_LABELS: Record<SemanticSearchResultItem['kind'], string> = {
  research: 'Research',
  competitor: 'Competitor',
  provider: 'Hospital',
  risk: 'Risk',
  document: 'Document',
};

export function SmartSearchPanel({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { researchEntries, competitors, providers, risks, documents, serverStatus, pushToast } = useWorkspace();
  const [query, setQuery] = useState('');
  const [mediaFile, setMediaFile] = useState<{ name: string; mimeType: string; data: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SemanticSearchResultItem[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const totalRecords = researchEntries.length + competitors.length + providers.length + risks.length + documents.length;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('audio/')) {
      pushToast('Attach an image or audio file for multimodal search.', 'error');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      pushToast('Attached file must be under 3.5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const base64 = str.includes(',') ? str.split(',')[1] : '';
      if (base64) {
        setMediaFile({ name: file.name, mimeType: file.type, data: base64 });
      }
    };
    reader.readAsDataURL(file);
  };

  const buildCandidates = () => {
    const items: Array<{
      id: string;
      kind: SemanticSearchResultItem['kind'];
      title: string;
      subtitle: string;
      snippet: string;
      pageId: NavPageId;
      meta?: string;
    }> = [];

    for (const r of researchEntries) {
      items.push({
        id: r.id,
        kind: 'research',
        title: r.title,
        subtitle: `${r.category} · ${r.country}`,
        snippet: `${r.description || ''} ${r.findings || ''}`.trim().slice(0, 500),
        pageId: 'research',
        meta: r.reviewStatus,
      });
    }
    for (const c of competitors) {
      items.push({
        id: c.id,
        kind: 'competitor',
        title: c.companyName,
        subtitle: c.headquarters || 'Competitor profile',
        snippet: `${c.services || ''} ${c.businessModel || ''} ${c.strengths || ''} ${c.weaknesses || ''}`.trim().slice(0, 500),
        pageId: 'competitors',
      });
    }
    for (const p of providers) {
      items.push({
        id: p.id,
        kind: 'provider',
        title: p.name,
        subtitle: p.city,
        snippet: `${p.specialties || ''} ${p.partnershipModel || ''} ${p.internalNotes || ''}`.trim().slice(0, 500),
        pageId: 'providers',
        meta: p.partnershipStatus,
      });
    }
    for (const k of risks) {
      items.push({
        id: k.id,
        kind: 'risk',
        title: k.title,
        subtitle: `${k.domain} · ${k.country}`,
        snippet: `${k.description || ''} ${k.mitigationPlan || ''}`.trim().slice(0, 500),
        pageId: 'risk',
        meta: k.verificationStatus,
      });
    }
    for (const d of documents) {
      items.push({
        id: d.id,
        kind: 'document',
        title: d.fileName,
        subtitle: d.category,
        snippet: d.description || '',
        pageId: 'documents',
        meta: d.reviewStatus,
      });
    }
    return items.slice(0, 40);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() && !mediaFile) {
      setError('Type a question or attach an image/audio note to search.');
      return;
    }
    if (totalRecords === 0) {
      setError('Add at least one research note, competitor, or hospital first so there is data to match.');
      return;
    }

    setSearching(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Please sign in again to search.');
      const resp = await fetch('/api/search/semantic', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          query: query.trim(),
          media: mediaFile ? { mimeType: mediaFile.mimeType, data: mediaFile.data } : undefined,
          candidates: buildCandidates(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Smart search failed.');
      }
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Smart search failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Smart Search &amp; Match</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Find related research, hospitals, competitors, and risks by meaning (or match an image/audio note).
          </p>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          {totalRecords} workspace items indexed
        </span>
      </div>

      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try: orthopedic cost advantage in Chennai, or US patient trust concerns..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*,audio/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
          title="Attach image or audio snippet"
        >
          <FileImage className="w-4 h-4" />
          <span>{mediaFile ? 'Change file' : 'Attach image/audio'}</span>
        </button>

        <button
          type="submit"
          disabled={searching || !serverStatus.embeddingsReady}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer shrink-0"
        >
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>{searching ? 'Matching...' : 'Match'}</span>
        </button>
      </form>

      {mediaFile && (
        <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 text-xs bg-blue-50 text-blue-900 rounded-md border border-blue-200">
          <span className="truncate max-w-[240px]">Attached: {mediaFile.name}</span>
          <button
            type="button"
            onClick={() => {
              setMediaFile(null);
              if (fileRef.current) fileRef.current.value = '';
            }}
            className="text-blue-700 hover:text-blue-950 cursor-pointer"
            aria-label="Remove attachment"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!serverStatus.embeddingsReady && (
        <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          Semantic search needs `GEMINI_API_KEY` configured on the server.
        </p>
      )}

      {error && (
        <div className="mt-3 text-xs text-red-900 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {error}
        </div>
      )}

      {results && (
        <div className="mt-4">
          {results.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
              No closely matching items were found. Try adding more detail to your research entries.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {results.map((item) => {
                const pct = formatSimilarityPct(item.score);
                return (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    onClick={() => onNavigate(item.pageId)}
                    className="w-full text-left flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {KIND_LABELS[item.kind]}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 truncate">{item.title}</span>
                        {item.meta && (
                          <span className="text-[11px] text-slate-500">· {item.meta}</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                        {item.snippet || item.subtitle}
                      </p>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-[#1d4ed8] tabular-nums">
                        {pct}% match
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
