import React, { useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Globe, Loader2, Plus, ShieldCheck, Sparkles, Trash2, Check, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  EVIDENCE_TYPES,
  RESEARCH_CATEGORIES,
  RESEARCH_STATUSES,
  TARGET_COUNTRIES,
} from '../lib/constants';
import { formatErrorMessage, getAuthBearerToken } from '../lib/firebase';
import { sanitizeExternalUrl } from '../lib/metrics';
import { BUDGET_THRESHOLD_PRESETS } from '../lib/selectionTools';
import { evaluateEvidenceFreshness } from '../lib/workspaceOps';
import {
  deleteProjectDoc,
  reviewResearchSource,
  saveResearchEntry,
  saveResearchSource,
} from '../services/firestoreService';
import { CommentThread } from '../components/CommentThread';
import { QualityCheckModal } from '../components/QualityCheckModal';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
import type {
  ConfidenceRating,
  DecisionEvaluationResult,
  GroundedSourceResult,
  ResearchEntry,
  ResearchReviewStatus,
} from '../types/models';

export function ResearchWorkspaceView() {
  const { member } = useAuth();
  const {
    researchEntries,
    researchSources,
    canEditResearch,
    isFounder,
    isInvestor,
    serverStatus,
    pushToast,
  } = useWorkspace();

  const [tab, setTab] = useState<'entries' | 'queue'>('entries');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [staleOnly, setStaleOnly] = useState(false);
  const [selected, setSelected] = useState<ResearchEntry | null>(null);
  const [editing, setEditing] = useState<ResearchEntry | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ResearchEntry | null>(null);
  const [showBudgetGuide, setShowBudgetGuide] = useState(false);
  const [budgetCorridor, setBudgetCorridor] = useState('United States');

  // Entry form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(RESEARCH_CATEGORIES[0]);
  const [country, setCountry] = useState<string>('United States');
  const [description, setDescription] = useState('');
  const [findings, setFindings] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourcePublicationDate, setSourcePublicationDate] = useState('');
  const [evidenceType, setEvidenceType] = useState<string>(EVIDENCE_TYPES[0]);
  const [confidenceRating, setConfidenceRating] = useState<ConfidenceRating>('Medium');
  const [reviewStatus, setReviewStatus] = useState<ResearchReviewStatus>('In progress');
  const [saving, setSaving] = useState(false);

  // Firecrawl / extraction queue form
  const [fcMode, setFcMode] = useState<'search' | 'scrape'>('search');
  const [fcInput, setFcInput] = useState('');
  const [fcCategory, setFcCategory] = useState<string>(RESEARCH_CATEGORIES[0]);
  const [fcRunning, setFcRunning] = useState(false);

  // Grounded Web Source Finder (gemini-helium + google_search)
  const [webQuery, setWebQuery] = useState('');
  const [webSearching, setWebSearching] = useState(false);
  const [webResult, setWebResult] = useState<GroundedSourceResult | null>(null);

  // Automated Quality Check (gemini-decision-2)
  const [checkingEntry, setCheckingEntry] = useState<ResearchEntry | null>(null);
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<DecisionEvaluationResult | null>(null);

  const freshnessById = useMemo(() => {
    const map: Record<string, ReturnType<typeof evaluateEvidenceFreshness>> = {};
    for (const entry of researchEntries) {
      map[entry.id] = evaluateEvidenceFreshness(entry);
    }
    return map;
  }, [researchEntries]);

  const staleCount = useMemo(
    () => researchEntries.filter((e) => freshnessById[e.id]?.isStale).length,
    [researchEntries, freshnessById]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return researchEntries.filter((e) => {
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && e.reviewStatus !== statusFilter) return false;
      if (staleOnly && !freshnessById[e.id]?.isStale) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.findings || '').toLowerCase().includes(q) ||
        e.country.toLowerCase().includes(q)
      );
    });
  }, [researchEntries, search, categoryFilter, statusFilter, staleOnly, freshnessById]);

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setCategory(RESEARCH_CATEGORIES[0]);
    setCountry('United States');
    setDescription('');
    setFindings('');
    setSourceUrl('');
    setSourcePublicationDate('');
    setEvidenceType(EVIDENCE_TYPES[0]);
    setConfidenceRating('Medium');
    setReviewStatus('In progress');
  };

  const openEdit = (entry: ResearchEntry) => {
    setEditing(entry);
    setTitle(entry.title);
    setCategory(entry.category);
    setCountry(entry.country);
    setDescription(entry.description || '');
    setFindings(entry.findings || '');
    setSourceUrl(entry.sourceUrl || '');
    setSourcePublicationDate(entry.sourcePublicationDate || '');
    setEvidenceType(entry.evidenceType || EVIDENCE_TYPES[0]);
    setConfidenceRating(entry.confidenceRating);
    setReviewStatus(entry.reviewStatus);
    setShowForm(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch) return;
    setSaving(true);
    try {
      await saveResearchEntry(
        member,
        {
          title,
          category,
          country,
          description,
          findings,
          sourceUrl,
          sourcePublicationDate,
          retrievalDate: editing?.retrievalDate || new Date().toISOString().slice(0, 10),
          evidenceType,
          confidenceRating,
          reviewStatus,
          supportingDocIds: editing?.supportingDocIds || [],
        },
        editing?.id
      );
      pushToast(editing ? 'Research entry updated.' : 'Research entry saved.', 'success');
      setShowForm(false);
      resetForm();
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const runFirecrawl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !fcInput.trim()) return;
    setFcRunning(true);
    try {
      const token = await getAuthBearerToken();
      const resp = await fetch('/api/research/firecrawl', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          fcMode === 'scrape' ? { mode: 'scrape', url: fcInput.trim() } : { mode: 'search', query: fcInput.trim() }
        ),
      });
      const data = (await resp.json()) as {
        error?: string;
        items?: Array<{ title: string; sourceUrl: string; publisher?: string; extractedContent?: string }>;
      };
      if (!resp.ok) {
        pushToast(data.error || 'Firecrawl extraction unavailable.', 'error');
        return;
      }
      const items = data.items || [];
      for (const item of items) {
        await saveResearchSource(member, {
          title: item.title,
          sourceUrl: item.sourceUrl,
          publisher: item.publisher,
          extractedContent: item.extractedContent,
          category: fcCategory,
          confidenceRating: 'Low',
        });
      }
      pushToast(`Queued ${items.length} extracted source${items.length === 1 ? '' : 's'} for founder review.`, 'success');
      setFcInput('');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setFcRunning(false);
    }
  };

  const runGroundedSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webQuery.trim()) return;
    setWebSearching(true);
    setWebResult(null);
    try {
      const token = await getAuthBearerToken();
      const resp = await fetch('/api/research/grounded', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: webQuery.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        pushToast(data.error || 'Web source search failed.', 'error');
        return;
      }
      setWebResult({
        summary: String(data.summary || ''),
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setWebSearching(false);
    }
  };

  const prefillFromWebSource = (url: string, titleText?: string) => {
    resetForm();
    setTitle((titleText || webQuery.trim()).slice(0, 180));
    setSourceUrl(url);
    setDescription(webQuery.trim());
    setFindings(webResult?.summary || '');
    setEvidenceType('Industry Report');
    setReviewStatus('Under review');
    setShowForm(true);
  };

  const runQualityCheck = async (entry: ResearchEntry) => {
    setCheckingEntry(entry);
    setCheckLoading(true);
    setCheckError(null);
    setCheckResult(null);
    try {
      const token = await getAuthBearerToken();
      const resp = await fetch('/api/decisions/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: entry.title,
          content: `${entry.description || ''}\n${entry.findings || ''}`.trim(),
          sourceUrl: entry.sourceUrl || '',
          evidenceType: entry.evidenceType || '',
          country: entry.country,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Quality check failed.');
      setCheckResult(data as DecisionEvaluationResult);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Quality check failed.');
    } finally {
      setCheckLoading(false);
    }
  };

  const applyCheckRecommendation = async (categoryLabel: string, markValidated: boolean) => {
    if (!checkingEntry || !member) return;
    try {
      await saveResearchEntry(
        member,
        {
          title: checkingEntry.title,
          category: categoryLabel.startsWith('Other') ? checkingEntry.category : categoryLabel,
          country: checkingEntry.country,
          description: checkingEntry.description,
          findings: checkingEntry.findings,
          sourceUrl: checkingEntry.sourceUrl,
          sourcePublicationDate: checkingEntry.sourcePublicationDate,
          retrievalDate: checkingEntry.retrievalDate,
          evidenceType: checkingEntry.evidenceType,
          confidenceRating: checkingEntry.confidenceRating,
          reviewStatus: markValidated ? 'Validated' : checkingEntry.reviewStatus,
          supportingDocIds: checkingEntry.supportingDocIds,
        },
        checkingEntry.id
      );
      pushToast(
        markValidated ? 'Entry updated and marked Validated.' : 'Suggested category applied.',
        'success'
      );
      if (selected?.id === checkingEntry.id) {
        setSelected({
          ...selected,
          category: categoryLabel.startsWith('Other') ? selected.category : categoryLabel,
          reviewStatus: markValidated ? 'Validated' : selected.reviewStatus,
        });
      }
      setCheckingEntry(null);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Research Workspace"
        description="Evidence-tracked validation entries across categories A–J plus the Firecrawl / Alexandria extraction review queue."
        actions={
          <>
            {!isInvestor && (
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTab('entries')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    tab === 'entries' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Entries ({researchEntries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('queue')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    tab === 'queue' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Source Queue ({researchSources.filter((s) => s.verificationStatus === 'Pending').length})
                </button>
              </div>
            )}
            {canEditResearch && tab === 'entries' && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                New Research Entry
              </button>
            )}
          </>
        }
      />

      {/* Compact Corridor Patient Budget Threshold Checklist */}
      {!isInvestor && (
        <section className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Patient Financial-Capability Qualification Checklist
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Minimum planning trip budgets per corridor so employees qualify realistic leads early (hypotheses — confirm with real hospital quotes).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBudgetGuide((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
            >
              {showBudgetGuide ? 'Hide Checklist' : 'Show Corridor Thresholds'}
            </button>
          </div>
          {showBudgetGuide && (
            <div className="mt-4 space-y-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap gap-1.5">
                {BUDGET_THRESHOLD_PRESETS.map((p) => (
                  <button
                    key={p.corridor}
                    type="button"
                    onClick={() => setBudgetCorridor(p.corridor)}
                    className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${
                      budgetCorridor === p.corridor
                        ? 'bg-[#0b1528] text-white border-[#0b1528]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {p.corridor}
                  </button>
                ))}
              </div>
              {(() => {
                const preset =
                  BUDGET_THRESHOLD_PRESETS.find((p) => p.corridor === budgetCorridor) ||
                  BUDGET_THRESHOLD_PRESETS[0];
                return (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div className="text-slate-500">Min. Out-of-Pocket Trip</div>
                      <div className="font-mono text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                        ${preset.minOutOfPocketUsd.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Est. flights &amp; stay: ${preset.typicalFlightAndStayUsd.toLocaleString()}
                      </div>
                    </div>
                    <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div className="font-semibold text-slate-800 mb-1.5">
                        Verify Before Marking Lead &ldquo;Qualified&rdquo;
                      </div>
                      <ul className="space-y-1 list-disc pl-4 text-slate-700">
                        {preset.checklist.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </section>
      )}

      {tab === 'entries' ? (
        <>
          {canEditResearch && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#1d4ed8]" />
                  <h2 className="text-sm font-semibold text-slate-900">Find Real Web Sources</h2>
                </div>
                <span className="text-[11px] text-slate-500">Live Google Search citations — saves straight to your form</span>
              </div>
              <form onSubmit={runGroundedSearch} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={webQuery}
                  onChange={(e) => setWebQuery(e.target.value)}
                  placeholder="Ask e.g. India knee replacement cost vs United States accredited hospitals"
                  className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={webSearching || !serverStatus.geminiConfigured || webQuery.trim().length < 4}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-lg hover:bg-slate-800 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  {webSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  <span>{webSearching ? 'Searching...' : 'Find Sources'}</span>
                </button>
              </form>

              {webResult && (
                <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                  <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">{webResult.summary}</div>
                  {webResult.sources.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Cited Sources (click Use to save as Step 1 entry)
                      </div>
                      {webResult.sources.map((src) => (
                        <div key={src.url} className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3 py-2">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 min-w-0 truncate max-w-[75%]"
                          >
                            <span className="truncate">{src.title || src.url}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <button
                            type="button"
                            onClick={() => prefillFromWebSource(src.url, src.title)}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-[#1d4ed8] rounded hover:bg-blue-800 cursor-pointer shrink-0"
                          >
                            Use in Entry
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-3">
            <input
              type="search"
              aria-label="Search research entries"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, findings, or market..."
              className="flex-1 min-w-[200px] px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
            >
              <option value="All">All Categories (A–J)</option>
              {RESEARCH_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Filter by review status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
            >
              <option value="All">All Statuses</option>
              {RESEARCH_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md bg-white cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={staleOnly}
                onChange={(e) => setStaleOnly(e.target.checked)}
                className="accent-amber-600"
              />
              <span>Stale only (&gt;90d){staleCount > 0 ? ` (${staleCount})` : ''}</span>
            </label>
          </div>

          {staleCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  <span className="font-mono font-semibold tabular-nums">{staleCount}</span> research{' '}
                  {staleCount === 1 ? 'entry is' : 'entries are'} older than 90 days based on publication or retrieval date. Review citations before relying on them in pilot decisions.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStaleOnly((v) => !v)}
                className="px-3 py-1 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 cursor-pointer shrink-0"
              >
                {staleOnly ? 'Show All Entries' : 'Show Stale Only'}
              </button>
            </div>
          )}

          {showForm && (
            <form onSubmit={handleSaveEntry} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  {editing ? 'Edit Research Entry' : 'New Research Entry'}
                </h2>
                <button type="button" onClick={() => setShowForm(false)} className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="res-title" className="block text-xs font-medium text-slate-700 mb-1">Research title</label>
                  <input id="res-title" required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label htmlFor="res-country" className="block text-xs font-medium text-slate-700 mb-1">Country / Market</label>
                  <select id="res-country" value={country} onChange={(e) => setCountry(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    {TARGET_COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="res-cat" className="block text-xs font-medium text-slate-700 mb-1">Research category</label>
                  <select id="res-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    {RESEARCH_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="res-ev" className="block text-xs font-medium text-slate-700 mb-1">Evidence type</label>
                  <select id="res-ev" value={evidenceType} onChange={(e) => setEvidenceType(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    {EVIDENCE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="res-url" className="block text-xs font-medium text-slate-700 mb-1">Source URL</label>
                  <input id="res-url" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} maxLength={500} placeholder="https://..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label htmlFor="res-pubdate" className="block text-xs font-medium text-slate-700 mb-1">Source publication date</label>
                  <input id="res-pubdate" type="date" value={sourcePublicationDate} onChange={(e) => setSourcePublicationDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label htmlFor="res-conf" className="block text-xs font-medium text-slate-700 mb-1">Confidence rating</label>
                  <select id="res-conf" value={confidenceRating} onChange={(e) => setConfidenceRating(e.target.value as ConfidenceRating)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="res-status" className="block text-xs font-medium text-slate-700 mb-1">Review status</label>
                  <select id="res-status" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value as ResearchReviewStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    {RESEARCH_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="res-desc" className="block text-xs font-medium text-slate-700 mb-1">Description / Research question</label>
                <textarea id="res-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div>
                <label htmlFor="res-find" className="block text-xs font-medium text-slate-700 mb-1">Findings &amp; sourced evidence</label>
                <textarea id="res-find" rows={4} value={findings} onChange={(e) => setFindings(e.target.value)} maxLength={6000} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
                  {saving ? 'Saving...' : 'Save Entry'}
                </button>
              </div>
            </form>
          )}

          {filtered.length === 0 ? (
            <EmptyState
              title="No research entries match"
              description="Create structured entries backed by primary citations to prove or disprove market demand, pricing advantage, and willingness to travel."
              actionLabel={canEditResearch ? 'Add Research Entry' : undefined}
              onAction={canEditResearch ? () => { resetForm(); setShowForm(true); } : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-3">
                {filtered.map((entry) => {
                  const active = selected?.id === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className={`bg-white border rounded-lg p-4 transition-colors ${
                        active ? 'border-[#1d4ed8]' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelected(entry)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="text-xs text-slate-500">
                            {entry.category} · {entry.country} · {entry.reviewStatus}
                          </div>
                          <h3 className="mt-1 text-sm font-semibold text-slate-900">{entry.title}</h3>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {entry.findings || entry.description || 'No findings logged yet.'}
                          </p>
                          <div className="mt-2 text-xs text-slate-500">
                            Confidence: <span className="font-medium text-slate-700">{entry.confidenceRating}</span> · By {entry.researcherName}
                            {freshnessById[entry.id]?.isStale && (
                              <>
                                {' · '}
                                <span className="font-medium text-amber-700 font-mono tabular-nums">
                                  Stale · {freshnessById[entry.id].ageDays}d old
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {canEditResearch && (
                            <button
                              type="button"
                              disabled={!serverStatus.decisionsReady}
                              onClick={() => void runQualityCheck(entry)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#1d4ed8] hover:bg-blue-50 rounded disabled:opacity-40 cursor-pointer"
                              title="Run automated quality check"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Check</span>
                            </button>
                          )}
                          {canEditResearch && (
                            <button type="button" onClick={() => openEdit(entry)} className="px-2 py-1 text-xs text-blue-700 hover:underline cursor-pointer">
                              Edit
                            </button>
                          )}
                          {isFounder && (
                            <button
                              type="button"
                              aria-label={`Delete ${entry.title}`}
                              onClick={() => setDeleteTarget(entry)}
                              className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-5">
                {selected ? (
                  <div className="bg-white border border-slate-200 rounded-lg p-5 sticky top-20 space-y-4">
                    <div>
                      <div className="text-xs text-slate-500">{selected.category}</div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900">{selected.title}</h3>
                      <div className="mt-1 text-xs text-slate-500">
                        {selected.country} · {selected.reviewStatus} · {selected.confidenceRating} confidence
                      </div>
                    </div>
                    {selected.description && (
                      <div>
                        <div className="text-xs font-semibold text-slate-700">Research Question</div>
                        <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap">{selected.description}</p>
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-semibold text-slate-700">Findings</div>
                      <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap">{selected.findings || 'Not documented yet.'}</p>
                    </div>
                    <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                      <div>Evidence type: {selected.evidenceType || 'Not specified'}</div>
                      <div>Published: {selected.sourcePublicationDate || 'Not specified'} · Retrieved: {selected.retrievalDate || '—'}</div>
                      {freshnessById[selected.id]?.isStale && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 mt-2 bg-amber-50 border border-amber-200 rounded-md text-amber-900">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Stale evidence · {freshnessById[selected.id].ageDays} days old ({freshnessById[selected.id].source} date)
                          </span>
                          {canEditResearch && (
                            <button
                              type="button"
                              onClick={() => openEdit(selected)}
                              className="font-semibold text-amber-900 underline cursor-pointer"
                            >
                              Edit to refresh
                            </button>
                          )}
                        </div>
                      )}
                      {sanitizeExternalUrl(selected.sourceUrl) && (
                        <a
                          href={sanitizeExternalUrl(selected.sourceUrl)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline mt-1"
                        >
                          Open source citation <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {canEditResearch && (
                        <div className="pt-2">
                          <button
                            type="button"
                            disabled={!serverStatus.decisionsReady}
                            onClick={() => void runQualityCheck(selected)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-45 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Run Quality Check</span>
                          </button>
                        </div>
                      )}
                    </div>
                    <CommentThread targetType="research" targetId={selected.id} />
                  </div>
                ) : (
                  <div className="bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center text-sm text-slate-500">
                    Select any research entry to inspect citations, findings, and team comments.
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Firecrawl / Alexandria Web Extraction</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Server-side extraction preserves original URLs and retrieval dates inside an approval queue before promotion.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600">
                {serverStatus.firecrawlConfigured ? 'Server integration ready' : 'FIRECRAWL_API_KEY not configured'}
              </span>
            </div>

            {canEditResearch && (
              <form onSubmit={runFirecrawl} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3">
                <select
                  aria-label="Extraction mode"
                  value={fcMode}
                  onChange={(e) => setFcMode(e.target.value as 'search' | 'scrape')}
                  className="md:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="search">Search web</option>
                  <option value="scrape">Scrape URL</option>
                </select>
                <input
                  required
                  value={fcInput}
                  onChange={(e) => setFcInput(e.target.value)}
                  placeholder={fcMode === 'scrape' ? 'https://www.vaidam.com' : 'India medical tourism accreditation statistics'}
                  className="md:col-span-5 px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <select
                  aria-label="Target research category"
                  value={fcCategory}
                  onChange={(e) => setFcCategory(e.target.value)}
                  className="md:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {RESEARCH_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <button
                  type="submit"
                  disabled={fcRunning}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0f1b2e] rounded-md hover:bg-[#16253e] disabled:opacity-50 cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  {fcRunning ? 'Running...' : 'Extract'}
                </button>
              </form>
            )}
          </div>

          {researchSources.length === 0 ? (
            <EmptyState
              title="Research extraction queue is empty"
              description="Extracted sources from Firecrawl / Alexandria wait here until a founder approves them as research entries or rejects them."
            />
          ) : (
            <div className="space-y-3">
              {researchSources.map((src) => {
                const safeUrl = sanitizeExternalUrl(src.sourceUrl);
                return (
                  <div key={src.id} className="bg-white border border-slate-200 rounded-lg p-4">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-500">
                          {src.verificationStatus} · {src.category} · Retrieved {src.retrievalDate || '—'} · Queued by {src.createdByName}
                        </div>
                        <h3 className="mt-1 text-sm font-semibold text-slate-900">{src.title}</h3>
                        {safeUrl && (
                          <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 mt-0.5">
                            {safeUrl} <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <p className="mt-2 text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">
                          {src.extractedContent || 'No extracted excerpt available.'}
                        </p>
                      </div>
                      {isFounder && src.verificationStatus === 'Pending' && member && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void reviewResearchSource(member, src, 'Approved').then(() => pushToast('Promoted to Research Workspace.', 'success')).catch((e) => pushToast(formatErrorMessage(e), 'error'))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void reviewResearchSource(member, src, 'Rejected').then(() => pushToast('Source rejected.', 'info')).catch((e) => pushToast(formatErrorMessage(e), 'error'))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete research entry?"
        message={`Delete "${deleteTarget?.title}" permanently from Firestore?`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteProjectDoc(member, 'researchEntries', deleteTarget.id, deleteTarget.title);
            if (selected?.id === deleteTarget.id) setSelected(null);
            pushToast('Research entry deleted.', 'success');
          } catch (err) {
            pushToast(formatErrorMessage(err), 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <QualityCheckModal
        open={Boolean(checkingEntry)}
        entry={checkingEntry}
        loading={checkLoading}
        error={checkError}
        result={checkResult}
        onClose={() => setCheckingEntry(null)}
        onApplyRecommendation={canEditResearch ? applyCheckRecommendation : undefined}
      />
    </div>
  );
}
