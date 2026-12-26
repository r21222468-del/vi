import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Archive, CalendarClock, Check, Copy, Download, FileSignature, Trash2, UploadCloud, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { DOCUMENT_CATEGORIES } from '../lib/constants';
import { exportLegalPackHtml } from '../lib/exports';
import { formatErrorMessage } from '../lib/firebase';
import { sanitizeExternalUrl } from '../lib/metrics';
import { buildPilotLegalTemplates, type LegalTemplateDoc } from '../lib/pilotAnalytics';
import { evaluateDocumentExpiry } from '../lib/workspaceOps';
import {
  deleteDocumentAndFile,
  saveWorkspaceConfig,
  updateDocumentMeta,
  uploadDocumentFile,
} from '../services/firestoreService';
import { CommentThread } from '../components/CommentThread';
import { ConfirmDialog, EmptyState, PageHeader, TableScrollShell } from '../components/ui';
import type { AccessScope, DocExpiryRecord, DocumentRecord, DocumentReviewStatus } from '../types/models';

export function DocumentsView() {
  const { member } = useAuth();
  const { documents, researchEntries, docExpiries, canEditResearch, isFounder, isInvestor, pushToast } = useWorkspace();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [expiryOnly, setExpiryOnly] = useState(false);
  const [category, setCategory] = useState<string>(DOCUMENT_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [accessScope, setAccessScope] = useState<AccessScope>('team');
  const [relatedResearchId, setRelatedResearchId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<LegalTemplateDoc | null>(null);
  const [copiedTpl, setCopiedTpl] = useState(false);

  // Expiry editor state for selected doc (saved via workspaceConfigs doc_expiries)
  const [expDate, setExpDate] = useState('');
  const [expNoticeDays, setExpNoticeDays] = useState(30);
  const [expNote, setExpNote] = useState('');
  const [savingExpiry, setSavingExpiry] = useState(false);

  useEffect(() => {
    if (!selected) {
      setExpDate('');
      setExpNoticeDays(30);
      setExpNote('');
      return;
    }
    const existing = docExpiries[selected.id];
    setExpDate(existing?.expiryDate || '');
    setExpNoticeDays(existing?.noticeDays ?? 30);
    setExpNote(existing?.renewalNote || '');
  }, [selected?.id, docExpiries]);

  const legalTemplates = useMemo(() => buildPilotLegalTemplates(), []);

  const expiryStatusById = useMemo(() => {
    const map: Record<string, ReturnType<typeof evaluateDocumentExpiry>> = {};
    if (!isInvestor) {
      for (const d of documents) {
        map[d.id] = evaluateDocumentExpiry(docExpiries[d.id]);
      }
    }
    return map;
  }, [documents, docExpiries, isInvestor]);

  const expirySummary = useMemo(() => {
    let expired = 0;
    let soon = 0;
    let tracked = 0;
    Object.values(expiryStatusById).forEach((s) => {
      if (s.status !== 'none') tracked += 1;
      if (s.status === 'expired') expired += 1;
      if (s.status === 'expiring_soon') soon += 1;
    });
    return { expired, soon, tracked };
  }, [expiryStatusById]);

  const handleSaveExpiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch || !selected || isInvestor) return;
    setSavingExpiry(true);
    try {
      const next: Record<string, DocExpiryRecord> = { ...docExpiries };
      if (!expDate.trim()) {
        delete next[selected.id];
      } else {
        next[selected.id] = {
          expiryDate: expDate.trim(),
          noticeDays: Math.min(365, Math.max(1, Number(expNoticeDays) || 30)),
          renewalNote: expNote.trim().slice(0, 200),
        };
      }
      await saveWorkspaceConfig({ actor: member, configType: 'doc_expiries', payload: next });
      pushToast(expDate.trim() ? 'Renewal date saved.' : 'Renewal date cleared.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingExpiry(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (catFilter !== 'All' && d.category !== catFilter) return false;
      if (expiryOnly && !isInvestor) {
        const st = expiryStatusById[d.id]?.status;
        if (st !== 'expired' && st !== 'expiring_soon') return false;
      }
      if (!q) return true;
      return d.fileName.toLowerCase().includes(q) || (d.description || '').toLowerCase().includes(q);
    });
  }, [documents, search, catFilter, expiryOnly, isInvestor, expiryStatusById]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !member || !canEditResearch) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await uploadDocumentFile({
          actor: member,
          file,
          category,
          description,
          accessScope,
          relatedResearchId,
        });
      }
      pushToast(`Uploaded ${files.length} file${files.length === 1 ? '' : 's'} to Firebase Storage.`, 'success');
      setDescription('');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setUploading(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Library"
        description="Centralized Firebase Storage repository for reports, financial models, proposals, legal citations, and pilot legal templates."
      />

      {/* Printable Legal & Pilot Document Pack Templates */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Printable Pilot Legal &amp; Consent Pack (Drafts for Counsel)</h2>
            <p className="text-xs text-slate-500">Starter outlines to localize with qualified healthcare lawyers before your first pilot referral.</p>
          </div>
          <span className="text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
            Not legal advice
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {legalTemplates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                setActiveTemplate(tpl);
                setCopiedTpl(false);
              }}
              className="text-left p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 hover:border-[#1d4ed8] hover:bg-blue-50/30 transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <FileSignature className="w-4 h-4 text-[#1d4ed8] shrink-0" />
                <span>{tpl.title}</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">{tpl.subtitle}</p>
            </button>
          ))}
        </div>
      </section>

      {canEditResearch && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="doc-cat" className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select id="doc-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                {DOCUMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="doc-scope" className="block text-xs font-medium text-slate-700 mb-1">Access visibility</label>
              <select id="doc-scope" value={accessScope} onChange={(e) => setAccessScope(e.target.value as AccessScope)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="team">Internal team</option>
                <option value="founders">Founders only</option>
                <option value="investor">Investor approved</option>
              </select>
            </div>
            <div>
              <label htmlFor="doc-rel" className="block text-xs font-medium text-slate-700 mb-1">Related research entry</label>
              <select id="doc-rel" value={relatedResearchId} onChange={(e) => setRelatedResearchId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="">None</option>
                {researchEntries.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="doc-desc" className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input id="doc-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief context..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center px-6 py-8 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
              dragOver ? 'border-[#1d4ed8] bg-blue-50/50' : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
            }`}
          >
            <UploadCloud className="w-7 h-7 text-slate-500" />
            <span className="mt-2 text-sm font-medium text-slate-900">
              {uploading ? 'Uploading to Firebase Storage...' : 'Drop PDF, Excel, Word, PowerPoint, or image files here'}
            </span>
            <span className="mt-1 text-xs text-slate-500">or click to browse · Max 25 MB per file · No patient medical records</span>
            <input
              type="file"
              multiple
              disabled={uploading}
              onChange={(e) => void handleFiles(e.target.files)}
              className="hidden"
            />
          </label>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-3">
        <input
          type="search"
          aria-label="Search documents"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search file name or description..."
          className="flex-1 min-w-[200px] px-3 py-1.5 text-sm border border-slate-300 rounded-md"
        />
        <select
          aria-label="Filter documents by category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
        >
          <option value="All">All Categories</option>
          {DOCUMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {!isInvestor && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md bg-white cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={expiryOnly}
              onChange={(e) => setExpiryOnly(e.target.checked)}
              className="accent-amber-600"
            />
            <span>Expiring / Expired{expirySummary.expired + expirySummary.soon > 0 ? ` (${expirySummary.expired + expirySummary.soon})` : ''}</span>
          </label>
        )}
      </div>

      {!isInvestor && (expirySummary.expired > 0 || expirySummary.soon > 0) && (
        <div
          className={`rounded-lg px-4 py-3 border flex flex-wrap items-center justify-between gap-3 text-xs ${
            expirySummary.expired > 0
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <span className="font-mono font-semibold tabular-nums">{expirySummary.expired}</span> expired ·{' '}
              <span className="font-mono font-semibold tabular-nums">{expirySummary.soon}</span> expiring soon
              {' '}(across <span className="font-mono tabular-nums">{expirySummary.tracked}</span> tracked document{expirySummary.tracked === 1 ? '' : 's'}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExpiryOnly((v) => !v)}
            className="px-3 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer shrink-0"
          >
            {expiryOnly ? 'Show All Documents' : 'Show Attention Needed'}
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No documents uploaded yet"
          description="Uploaded files sync live to all authorized team members with uploader identity and version tracking."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7">
            <TableScrollShell hint="Swipe to inspect document columns">
              <table className="w-full text-sm border-collapse min-w-[580px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                    <th className="py-3 px-4 text-left font-medium">File</th>
                    <th className="py-3 px-3 text-left font-medium">Category &amp; Scope</th>
                    <th className="py-3 px-3 text-left font-medium">Uploaded By</th>
                    <th className="py-3 px-3 text-right font-medium">Ver / Size</th>
                    <th className="py-3 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((docItem) => {
                    const safeUrl = sanitizeExternalUrl(docItem.downloadUrl);
                    const exp = !isInvestor ? expiryStatusById[docItem.id] : undefined;
                    return (
                      <tr
                        key={docItem.id}
                        onClick={() => setSelected(docItem)}
                        className={`border-b border-slate-100 cursor-pointer ${
                          selected?.id === docItem.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-medium text-slate-900 truncate max-w-[200px]">{docItem.fileName}</td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          <div>{docItem.category}</div>
                          <div className="text-slate-400">{docItem.accessScope} · {docItem.reviewStatus}</div>
                          {exp && exp.status !== 'none' && (
                            <div
                              className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                                exp.status === 'expired'
                                  ? 'text-red-700 font-semibold'
                                  : exp.status === 'expiring_soon'
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {exp.status === 'expired'
                                ? `Expired ${Math.abs(exp.daysRemaining ?? 0)}d ago`
                                : exp.status === 'expiring_soon'
                                  ? `Renews in ${exp.daysRemaining}d (${exp.expiryDate})`
                                  : `Valid until ${exp.expiryDate}`}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">{docItem.uploadedByName}</td>
                        <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-600">
                          <div>v{docItem.version}</div>
                          <div>{formatBytes(docItem.sizeBytes)}</div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {safeUrl && (
                            <a href={safeUrl} target="_blank" rel="noopener noreferrer" aria-label={`Download ${docItem.fileName}`} className="inline-block p-1.5 text-slate-600 hover:text-blue-700">
                              <Download className="w-4 h-4" />
                            </a>
                          )}
                          {isFounder && (
                            <button
                              type="button"
                              aria-label={`Delete ${docItem.fileName}`}
                              onClick={() => setDeleteTarget(docItem)}
                              className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScrollShell>
          </div>

          <div className="lg:col-span-5">
            {selected ? (
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 break-words">{selected.fileName}</h3>
                  <div className="mt-1 text-xs text-slate-500">
                    {selected.category} · v{selected.version} · {formatBytes(selected.sizeBytes)} · Uploaded by {selected.uploadedByName}
                  </div>
                </div>
                {selected.description && <p className="text-sm text-slate-700">{selected.description}</p>}

                {canEditResearch && member && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {(['Under review', 'Approved', 'Archived'] as DocumentReviewStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          void updateDocumentMeta(member, selected, {
                            category: selected.category,
                            description: selected.description || '',
                            version: selected.version,
                            accessScope: selected.accessScope,
                            reviewStatus: st,
                          })
                            .then(() => pushToast(`Marked ${st}.`, 'success'))
                            .catch((e) => pushToast(formatErrorMessage(e), 'error'))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        {st === 'Archived' && <Archive className="w-3 h-3" />}
                        {st}
                      </button>
                    ))}
                  </div>
                )}

                {!isInvestor && canEditResearch && member && (
                  <form onSubmit={handleSaveExpiry} className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <CalendarClock className="w-3.5 h-3.5 text-[#1d4ed8]" />
                      Renewal &amp; Expiry Tracking
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="doc-exp-date" className="block text-[11px] text-slate-600 mb-1">Expiry / renewal date</label>
                        <input
                          id="doc-exp-date"
                          type="date"
                          value={expDate}
                          onChange={(e) => setExpDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label htmlFor="doc-exp-notice" className="block text-[11px] text-slate-600 mb-1">Alert window (days)</label>
                        <input
                          id="doc-exp-notice"
                          type="number"
                          min={1}
                          max={365}
                          value={expNoticeDays}
                          onChange={(e) => setExpNoticeDays(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="doc-exp-note" className="block text-[11px] text-slate-600 mb-1">Renewal note (optional)</label>
                      <input
                        id="doc-exp-note"
                        type="text"
                        maxLength={200}
                        value={expNote}
                        onChange={(e) => setExpNote(e.target.value)}
                        placeholder="e.g. Auto-renews unless 30d notice sent"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingExpiry}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                      >
                        {savingExpiry ? 'Saving...' : 'Save Renewal'}
                      </button>
                      {docExpiries[selected.id] && (
                        <button
                          type="button"
                          disabled={savingExpiry}
                          onClick={() => {
                            setExpDate('');
                            setExpNote('');
                          }}
                          className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Clear date
                        </button>
                      )}
                    </div>
                  </form>
                )}

                <CommentThread targetType="document" targetId={selected.id} />
              </div>
            ) : (
              <div className="bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center text-sm text-slate-500">
                Select a document to inspect metadata, update review status, or post comments.
              </div>
            )}
          </div>
        </div>
      )}

      {activeTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-amber-800">Draft Template · Counsel Review Required</div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">{activeTemplate.title}</h2>
                <p className="text-xs text-slate-500">{activeTemplate.subtitle}</p>
              </div>
              <button type="button" aria-label="Close template preview" onClick={() => setActiveTemplate(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <pre className="text-xs text-slate-800 whitespace-pre-wrap font-serif leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4">
                {activeTemplate.body}
              </pre>
            </div>
            <div className="p-4 border-t border-slate-200 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(activeTemplate.body);
                    setCopiedTpl(true);
                    pushToast('Template copied.', 'success');
                  } catch {
                    pushToast('Select and copy manually.', 'info');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                {copiedTpl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTpl ? 'Copied' : 'Copy Text'}
              </button>
              <button
                type="button"
                onClick={() => exportLegalPackHtml(activeTemplate.title, activeTemplate.body, `medtravel-${activeTemplate.id}.html`)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Printable HTML
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete document and stored file?"
        message={`Permanently delete ${deleteTarget?.fileName} from Firestore and Firebase Storage?`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteDocumentAndFile(member, deleteTarget);
            if (selected?.id === deleteTarget.id) setSelected(null);
            pushToast('Document deleted.', 'success');
          } catch (err) {
            pushToast(formatErrorMessage(err), 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
