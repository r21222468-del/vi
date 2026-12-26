import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, HardDriveDownload, UploadCloud } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { downloadCsv } from '../lib/exports';
import { formatErrorMessage } from '../lib/firebase';
import {
  buildWorkspaceBackupPayload,
  downloadJsonFile,
  getImportTemplateCsv,
  parseProviderImportRows,
  parseResearchImportRows,
  parseWeeklyImportRows,
  type ImportDatasetKind,
} from '../lib/workspaceOps';
import {
  saveProviderProfile,
  saveResearchEntry,
  saveWeeklyMetricRecord,
} from '../services/firestoreService';
import { TableScrollShell } from './ui';

const DATASET_LABELS: Record<ImportDatasetKind, string> = {
  providers: 'Hospitals & Providers',
  research: 'Research Entries',
  weekly: 'Weekly Metrics',
};

export function DataImportBackupPanel() {
  const { member } = useAuth();
  const {
    project,
    assumptions,
    weeklyMetrics,
    researchEntries,
    competitors,
    risks,
    agentAnalyses,
    investorReports,
    providers,
    tasks,
    documents,
    valueChainStates,
    stepWorkflows,
    docExpiries,
    activityLogs,
    canEditResearch,
    isInvestor,
    pushToast,
  } = useWorkspace();

  const [dataset, setDataset] = useState<ImportDatasetKind>('providers');
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState('');
  const [overwriteWeeks, setOverwriteWeeks] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [lastResult, setLastResult] = useState<{ saved: number; skipped: number; failed: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const backupSummary = useMemo(
    () =>
      buildWorkspaceBackupPayload({
        isInvestor,
        exportedBy: member?.displayName || 'Workspace Member',
        project,
        assumptions,
        weeklyMetrics,
        researchEntries,
        competitors,
        risks,
        agentAnalyses,
        investorReports,
        providers,
        tasks,
        documents,
        valueChainStates,
        stepWorkflows,
        docExpiries,
        activityLogs,
      }),
    [
      isInvestor,
      member?.displayName,
      project,
      assumptions,
      weeklyMetrics,
      researchEntries,
      competitors,
      risks,
      agentAnalyses,
      investorReports,
      providers,
      tasks,
      documents,
      valueChainStates,
      stepWorkflows,
      docExpiries,
      activityLogs,
    ]
  );

  const preview = useMemo(() => {
    if (!csvText.trim()) return null;
    if (dataset === 'providers') {
      return {
        kind: 'providers' as const,
        result: parseProviderImportRows(csvText, providers),
      };
    }
    if (dataset === 'research') {
      return {
        kind: 'research' as const,
        result: parseResearchImportRows(csvText, researchEntries),
      };
    }
    return {
      kind: 'weekly' as const,
      result: parseWeeklyImportRows(
        csvText,
        weeklyMetrics.map((w) => w.reportingWeek)
      ),
    };
  }, [csvText, dataset, providers, researchEntries, weeklyMetrics]);

  const handleDownloadBackup = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const scopeSuffix = isInvestor ? 'investor' : 'full';
    downloadJsonFile(`medtravel-backup-${scopeSuffix}-${stamp}.json`, backupSummary);
    pushToast('Workspace JSON backup downloaded.', 'success');
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      pushToast('CSV file exceeds the 5 MB limit.', 'error');
      return;
    }
    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
    setLastResult(null);
  };

  const handleDatasetChange = (next: ImportDatasetKind) => {
    setDataset(next);
    setCsvText('');
    setFileName('');
    setOverwriteWeeks(false);
    setLastResult(null);
  };

  const handleCommitImport = async () => {
    if (!member || !canEditResearch || !preview) return;
    const validCount = preview.result.validRows.length;
    const existingWeekUpdates =
      preview.kind === 'weekly' && overwriteWeeks
        ? preview.result.duplicateRows.filter((r) => r.duplicateOf === 'Existing week')
        : [];
    const totalToSave = validCount + existingWeekUpdates.length;

    if (totalToSave === 0) {
      pushToast('No valid rows ready to import.', 'info');
      return;
    }

    setImporting(true);
    let saved = 0;
    let failed = 0;
    const skipped = preview.result.duplicateRows.length - existingWeekUpdates.length + preview.result.errorRows.length;

    try {
      if (preview.kind === 'providers') {
        for (let i = 0; i < preview.result.validRows.length; i += 1) {
          const item = preview.result.validRows[i];
          setProgressText(`Importing hospital ${i + 1} of ${totalToSave}...`);
          try {
            await saveProviderProfile(member, {
              ...item.data,
              assignedMemberUid: member.uid,
              assignedMemberName: member.displayName,
            });
            saved += 1;
          } catch {
            failed += 1;
          }
        }
      } else if (preview.kind === 'research') {
        for (let i = 0; i < preview.result.validRows.length; i += 1) {
          const item = preview.result.validRows[i];
          setProgressText(`Importing research entry ${i + 1} of ${totalToSave}...`);
          try {
            await saveResearchEntry(member, item.data);
            saved += 1;
          } catch {
            failed += 1;
          }
        }
      } else {
        const rowsToCommit = [...preview.result.validRows, ...existingWeekUpdates];
        for (let i = 0; i < rowsToCommit.length; i += 1) {
          const item = rowsToCommit[i];
          setProgressText(`Importing weekly metric ${i + 1} of ${totalToSave}...`);
          const existing = weeklyMetrics.find((w) => w.reportingWeek === item.data.reportingWeek) || null;
          try {
            await saveWeeklyMetricRecord({
              actor: member,
              data: item.data,
              isUpdateConfirmed: Boolean(existing && overwriteWeeks),
              existing,
            });
            saved += 1;
          } catch {
            failed += 1;
          }
        }
      }

      setLastResult({ saved, skipped, failed });
      pushToast(
        `Import complete: ${saved} saved${skipped > 0 ? `, ${skipped} skipped` : ''}${failed > 0 ? `, ${failed} failed` : ''}.`,
        failed > 0 ? 'info' : 'success'
      );
      if (failed === 0 && saved > 0) {
        setCsvText('');
        setFileName('');
      }
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setImporting(false);
      setProgressText('');
    }
  };

  const previewRows = useMemo(() => {
    if (!preview) return [];
    const items: Array<{ rowNumber: number; status: 'Valid' | 'Duplicate' | 'Error'; summary: string; detail: string }> = [];
    for (const err of preview.result.errorRows) {
      items.push({ rowNumber: err.rowNumber, status: 'Error', summary: err.summary, detail: err.reason });
    }
    for (const dup of preview.result.duplicateRows) {
      const summary =
        preview.kind === 'providers'
          ? `${(dup as typeof preview.result.validRows[number] & { data: { name: string; city: string } }).data.name} (${(dup as typeof preview.result.validRows[number] & { data: { name: string; city: string } }).data.city})`
          : preview.kind === 'research'
            ? (dup as { data: { title: string } }).data.title
            : (dup as { data: { reportingWeek: string } }).data.reportingWeek;
      items.push({
        rowNumber: dup.rowNumber,
        status: 'Duplicate',
        summary,
        detail:
          preview.kind === 'weekly' && overwriteWeeks && dup.duplicateOf === 'Existing week'
            ? 'Will update existing week'
            : dup.duplicateOf || 'Duplicate',
      });
    }
    for (const ok of preview.result.validRows) {
      const summary =
        preview.kind === 'providers'
          ? `${(ok as { data: { name: string; city: string } }).data.name} (${(ok as { data: { name: string; city: string } }).data.city})`
          : preview.kind === 'research'
            ? (ok as { data: { title: string } }).data.title
            : (ok as { data: { reportingWeek: string } }).data.reportingWeek;
      const detail =
        preview.kind === 'providers'
          ? (ok as { data: { partnershipStatus: string } }).data.partnershipStatus
          : preview.kind === 'research'
            ? (ok as { data: { category: string } }).data.category
            : `Rev $${(ok as { data: { actualRevenueUsd: number } }).data.actualRevenueUsd.toLocaleString()}`;
      items.push({ rowNumber: ok.rowNumber, status: 'Valid', summary, detail });
    }
    return items.sort((a, b) => a.rowNumber - b.rowNumber);
  }, [preview, overwriteWeeks]);

  const readyToSaveCount = preview
    ? preview.result.validRows.length +
      (preview.kind === 'weekly' && overwriteWeeks
        ? preview.result.duplicateRows.filter((d) => d.duplicateOf === 'Existing week').length
        : 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* Workspace Backup Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <HardDriveDownload className="w-4 h-4 text-[#1d4ed8]" />
              Workspace Backup (JSON Snapshot)
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              {isInvestor
                ? 'Download a portable JSON archive of investor-approved reports, research, competitors, risks, and assumptions.'
                : 'Export a complete JSON snapshot of workspace records including assumptions, weekly metrics, research, hospitals, risks, tasks, expiry dates, and audit history. Excludes API secrets and patient PHI.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download Backup JSON
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <span className="text-slate-500">Research Entries</span>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">{backupSummary.counts.researchEntries}</div>
          </div>
          <div>
            <span className="text-slate-500">Weekly Metrics</span>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">{backupSummary.counts.weeklyMetrics}</div>
          </div>
          <div>
            <span className="text-slate-500">{isInvestor ? 'Approved Docs' : 'Hospitals'}</span>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {isInvestor ? backupSummary.counts.documents : backupSummary.counts.providers}
            </div>
          </div>
          <div>
            <span className="text-slate-500">Risks Logged</span>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">{backupSummary.counts.riskRegister}</div>
          </div>
        </div>
      </section>

      {/* Bulk CSV Import Card (Internal Team Only) */}
      {!isInvestor && canEditResearch && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#1d4ed8]" />
                Bulk CSV Import
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Validate columns, URLs, ISO weeks, and duplicates in a live preview before saving records to Firestore.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                downloadCsv(`medtravel-template-${dataset}.csv`, getImportTemplateCsv(dataset));
                pushToast(`Downloaded ${DATASET_LABELS[dataset]} CSV template.`, 'info');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download Template
            </button>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md" role="tablist" aria-label="Import dataset">
            {(['providers', 'research', 'weekly'] as ImportDatasetKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={dataset === kind}
                onClick={() => handleDatasetChange(kind)}
                className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors ${
                  dataset === kind ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {DATASET_LABELS[kind]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4">
              <label className="flex flex-col items-center justify-center h-full min-h-[124px] px-4 py-6 border-2 border-dashed border-slate-300 rounded-lg bg-slate-50/50 hover:border-[#1d4ed8] hover:bg-blue-50/30 cursor-pointer transition-colors text-center">
                <UploadCloud className="w-6 h-6 text-slate-500" />
                <span className="mt-2 text-xs font-medium text-slate-900">
                  {fileName || 'Upload .csv file'}
                </span>
                <span className="mt-1 text-[11px] text-slate-500">Max 5 MB · UTF-8 CSV</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <div className="lg:col-span-8">
              <label htmlFor="bulk-csv-paste" className="block text-xs font-medium text-slate-700 mb-1">
                Or paste CSV text directly
              </label>
              <textarea
                id="bulk-csv-paste"
                rows={5}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setLastResult(null);
                }}
                placeholder={getImportTemplateCsv(dataset)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {preview && (
            <div className="space-y-4 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">{preview.result.validRows.length}</span> valid
                  </span>
                  <span className="text-amber-700 font-medium">
                    <span className="font-mono tabular-nums">{preview.result.duplicateRows.length}</span> duplicate
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">{preview.result.errorRows.length}</span> invalid
                  </span>
                </div>

                {preview.kind === 'weekly' && preview.result.duplicateRows.some((d) => d.duplicateOf === 'Existing week') && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overwriteWeeks}
                      onChange={(e) => setOverwriteWeeks(e.target.checked)}
                      className="accent-[#1d4ed8]"
                    />
                    Overwrite existing duplicate weeks
                  </label>
                )}
              </div>

              {previewRows.length > 0 && (
                <TableScrollShell hint="Swipe to inspect parsed CSV rows">
                  <table className="w-full text-xs border-collapse min-w-[540px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="py-2 px-3 text-left font-medium w-16">Row</th>
                        <th className="py-2 px-3 text-left font-medium w-24">Status</th>
                        <th className="py-2 px-3 text-left font-medium">Record</th>
                        <th className="py-2 px-3 text-left font-medium">Details / Validation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.slice(0, 15).map((r) => (
                        <tr key={`${r.rowNumber}-${r.status}-${r.summary}`} className="border-b border-slate-100">
                          <td className="py-2 px-3 font-mono text-slate-500">{r.rowNumber}</td>
                          <td
                            className={`py-2 px-3 font-medium ${
                              r.status === 'Valid'
                                ? 'text-emerald-700'
                                : r.status === 'Duplicate'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {r.status}
                          </td>
                          <td className="py-2 px-3 text-slate-900 font-medium truncate max-w-[240px]">{r.summary}</td>
                          <td className="py-2 px-3 text-slate-600">{r.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScrollShell>
              )}

              {previewRows.length > 15 && (
                <p className="text-[11px] text-slate-500">
                  Showing first 15 of {previewRows.length} parsed rows. All valid rows will be imported when you confirm.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  {progressText ||
                    (readyToSaveCount > 0
                      ? `Ready to save ${readyToSaveCount} ${DATASET_LABELS[dataset].toLowerCase()} record${readyToSaveCount === 1 ? '' : 's'}.`
                      : 'Fix validation errors or add new non-duplicate rows to enable import.')}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => {
                      setCsvText('');
                      setFileName('');
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={importing || readyToSaveCount === 0}
                    onClick={() => void handleCommitImport()}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-45 cursor-pointer"
                  >
                    {importing ? 'Importing...' : `Import ${readyToSaveCount} Row${readyToSaveCount === 1 ? '' : 's'}`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {lastResult && (
            <div className="px-3.5 py-2.5 rounded-md border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
              Last import: <span className="font-mono font-semibold">{lastResult.saved}</span> saved ·{' '}
              <span className="font-mono">{lastResult.skipped}</span> skipped ·{' '}
              <span className="font-mono">{lastResult.failed}</span> failed.
            </div>
          )}
        </section>
      )}
    </div>
  );
}
