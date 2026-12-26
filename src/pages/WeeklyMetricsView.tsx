import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Download, FileSpreadsheet, Info, Pencil, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { TARGET_COUNTRIES, TREATMENT_CATEGORIES } from '../lib/constants';
import { downloadCsv, exportWeeklyMetricsToExcel, weeklyMetricsToCsv } from '../lib/exports';
import { formatCurrency, formatNumber } from '../lib/financialModel';
import { formatErrorMessage } from '../lib/firebase';
import { getCurrentIsoWeek, isValidIsoWeek } from '../lib/metrics';
import {
  buildWeeklyTrendSeries,
  evaluateWeeklyCacAlert,
  generateWeeklyExecutiveSummary,
} from '../lib/pilotAnalytics';
import {
  formatBudgetBandBlock,
  parseBudgetBands,
  stripBudgetBandBlock,
  type BudgetBandCounts,
} from '../lib/selectionTools';
import { deleteProjectDoc, saveWeeklyMetricRecord } from '../services/firestoreService';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
import type { WeeklyMetric } from '../types/models';

export function WeeklyMetricsView() {
  const { member } = useAuth();
  const { weeklyMetrics, assumptions, canEditFinancials, isFounder, pushToast } = useWorkspace();

  const blank = {
    reportingWeek: getCurrentIsoWeek(),
    country: 'United States',
    treatmentCategory: 'Orthopedics & Joint Replacement',
    newEnquiries: 0,
    qualifiedLeads: 0,
    providerQuotesRequested: 0,
    bookingsConfirmed: 0,
    treatmentsCompleted: 0,
    actualRevenueUsd: 0,
    marketingSpendUsd: 0,
    notes: '',
  };

  const [form, setForm] = useState(blank);
  const [bands, setBands] = useState<BudgetBandCounts>({
    readyCash: 0,
    financingNeeded: 0,
    underBudget: 0,
    unknown: 0,
  });
  const [saving, setSaving] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<WeeklyMetric | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WeeklyMetric | null>(null);

  const sorted = useMemo(
    () => [...weeklyMetrics].sort((a, b) => b.reportingWeek.localeCompare(a.reportingWeek)),
    [weeklyMetrics]
  );

  const trendSeries = useMemo(() => buildWeeklyTrendSeries(weeklyMetrics), [weeklyMetrics]);
  const cacAlert = useMemo(
    () => evaluateWeeklyCacAlert(weeklyMetrics, assumptions.base),
    [weeklyMetrics, assumptions.base]
  );
  const [summaryPreview, setSummaryPreview] = useState<string | null>(null);

  const copyWeeklySummary = async () => {
    const text = generateWeeklyExecutiveSummary(weeklyMetrics, assumptions.base);
    setSummaryPreview(text);
    try {
      await navigator.clipboard.writeText(text);
      pushToast('Weekly executive summary copied to clipboard.', 'success');
    } catch {
      pushToast('Summary generated below — copy manually.', 'info');
    }
  };

  const submitRecord = async (isUpdateConfirmed: boolean) => {
    if (!member || !canEditFinancials) return;
    if (!isValidIsoWeek(form.reportingWeek)) {
      pushToast('Reporting week must follow ISO format YYYY-W## (e.g., 2026-W52).', 'error');
      return;
    }
    const existing = weeklyMetrics.find((w) => w.reportingWeek === form.reportingWeek) || null;
    if (existing && !isUpdateConfirmed) {
      setDuplicatePrompt(existing);
      return;
    }
    setSaving(true);
    try {
      const hasBands = bands.readyCash + bands.financingNeeded + bands.underBudget + bands.unknown > 0;
      const cleanNotes = stripBudgetBandBlock(form.notes);
      const composedNotes = hasBands
        ? `${cleanNotes ? `${cleanNotes}\n` : ''}${formatBudgetBandBlock(bands)}`.slice(0, 2000)
        : cleanNotes;
      await saveWeeklyMetricRecord({
        actor: member,
        data: { ...form, notes: composedNotes },
        isUpdateConfirmed,
        existing,
      });
      pushToast(
        isUpdateConfirmed ? `Updated week ${form.reportingWeek}.` : `Saved weekly metrics for ${form.reportingWeek}.`,
        'success'
      );
      setDuplicatePrompt(null);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('DUPLICATE_WEEK:')) {
        setDuplicatePrompt(existing);
      } else {
        pushToast(formatErrorMessage(err), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const loadForEdit = (item: WeeklyMetric) => {
    setForm({
      reportingWeek: item.reportingWeek,
      country: item.country || 'United States',
      treatmentCategory: item.treatmentCategory || 'Orthopedics & Joint Replacement',
      newEnquiries: item.newEnquiries,
      qualifiedLeads: item.qualifiedLeads,
      providerQuotesRequested: item.providerQuotesRequested,
      bookingsConfirmed: item.bookingsConfirmed,
      treatmentsCompleted: item.treatmentsCompleted,
      actualRevenueUsd: item.actualRevenueUsd,
      marketingSpendUsd: item.marketingSpendUsd,
      notes: stripBudgetBandBlock(item.notes),
    });
    setBands(
      parseBudgetBands(item.notes) || {
        readyCash: 0,
        financingNeeded: 0,
        underBudget: 0,
        unknown: 0,
      }
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Weekly Operating Metrics"
        description="Log actual performance once per ISO week. Duplicate weeks require explicit edit confirmation to prevent double-counting."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={weeklyMetrics.length === 0}
              onClick={() => void copyWeeklySummary()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <ClipboardList className="w-3.5 h-3.5" /> Weekly Brief
            </button>
            <button
              type="button"
              disabled={weeklyMetrics.length === 0}
              onClick={() => downloadCsv('medtravel-weekly-metrics.csv', weeklyMetricsToCsv(weeklyMetrics))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              disabled={weeklyMetrics.length === 0}
              onClick={() => exportWeeklyMetricsToExcel(weeklyMetrics)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
          </div>
        }
      />

      {/* CAC Payback Alert Banner */}
      <div
        className={`rounded-lg border px-4 py-3 flex items-start gap-3 text-xs ${
          cacAlert.severity === 'critical'
            ? 'bg-red-50 border-red-200 text-red-900'
            : cacAlert.severity === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : cacAlert.severity === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        {cacAlert.severity === 'critical' || cacAlert.severity === 'warning' ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        ) : cacAlert.severity === 'ok' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <div className="font-semibold">{cacAlert.headline}</div>
          <div className="opacity-90 mt-0.5">{cacAlert.detail}</div>
        </div>
      </div>

      {summaryPreview && (
        <div className="bg-white border border-blue-200 rounded-lg p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Generated Weekly Executive Summary</span>
            <button type="button" onClick={() => setSummaryPreview(null)} className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer">
              Dismiss
            </button>
          </div>
          <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono bg-slate-50 border border-slate-200 rounded p-3">
            {summaryPreview}
          </pre>
        </div>
      )}

      {trendSeries.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-900">WoW Conversion Rates (%)</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">Qualification &amp; booking conversion per week</p>
            <div className="h-48 mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="qualRatePct" name="Qual %" stroke="#1d4ed8" strokeWidth={2} />
                  <Line type="monotone" dataKey="bookingConvPct" name="Book %" stroke="#059669" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-900">Actual Revenue vs Spend ($)</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">Cash collected compared to marketing spend</p>
            <div className="h-48 mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="revenueUsd" name="Revenue" fill="#059669" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="spendUsd" name="Spend" fill="#0b1528" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-900">Lead Financial Readiness</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">Logged budget-band distribution by week</p>
            <div className="h-48 mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="readyCash" stackId="b" name="Ready" fill="#059669" />
                  <Bar dataKey="financingNeeded" stackId="b" name="Financing" fill="#d97706" />
                  <Bar dataKey="underBudget" stackId="b" name="Under" fill="#dc2626" />
                  <Bar dataKey="unknown" stackId="b" name="Unchecked" fill="#94a3b8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {canEditFinancials && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitRecord(false);
          }}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">Record Reporting Week</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="wm-week" className="block text-xs font-medium text-slate-700 mb-1">
                Reporting week (YYYY-W##)
              </label>
              <input
                id="wm-week"
                type="text"
                required
                pattern="^[0-9]{4}-W[0-9]{2}$"
                value={form.reportingWeek}
                onChange={(e) => setForm((f) => ({ ...f, reportingWeek: e.target.value.trim().toUpperCase() }))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="wm-country" className="block text-xs font-medium text-slate-700 mb-1">
                Primary source market
              </label>
              <select
                id="wm-country"
                value={form.country}
                onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {TARGET_COUNTRIES.filter((c) => c !== 'All Markets').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="wm-category" className="block text-xs font-medium text-slate-700 mb-1">
                Treatment category
              </label>
              <select
                id="wm-category"
                value={form.treatmentCategory}
                onChange={(e) => setForm((f) => ({ ...f, treatmentCategory: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {TREATMENT_CATEGORIES.filter((c) => c !== 'All Specialties').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {(
              [
                ['newEnquiries', 'New enquiries'],
                ['qualifiedLeads', 'Qualified leads'],
                ['providerQuotesRequested', 'Provider quotes requested'],
                ['bookingsConfirmed', 'Bookings confirmed'],
                ['treatmentsCompleted', 'Treatments completed'],
                ['actualRevenueUsd', 'Actual revenue collected ($)'],
                ['marketingSpendUsd', 'Marketing spend ($)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label htmlFor={`wm-${key}`} className="block text-xs font-medium text-slate-700 mb-1">
                  {label}
                </label>
                <input
                  id={`wm-${key}`}
                  type="number"
                  min={0}
                  step={key.includes('Usd') ? '0.01' : '1'}
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
            ))}
          </div>

          {/* Optional Lead Financial-Readiness Budget Bands */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Optional: Lead Financial-Readiness Breakdown
              </span>
              <span className="text-[11px] text-slate-500">
                Tracks whether enquiries could cover total trip cost (no PHI or income records stored)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  ['readyCash', 'Ready (Cash/Approved)'],
                  ['financingNeeded', 'Needs Financing'],
                  ['underBudget', 'Under Trip Minimum'],
                  ['unknown', 'Not Yet Checked'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block">
                  <span className="block text-[11px] text-slate-600 mb-1">{label}</span>
                  <input
                    type="number"
                    min={0}
                    value={bands[key]}
                    onChange={(e) =>
                      setBands((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="wm-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Operational notes
            </label>
            <textarea
              id="wm-notes"
              rows={2}
              maxLength={1800}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Summarize acquisition channel shifts, hospital quote turnaround times, or blockers (no patient names or health data)."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Reporting Week'}
            </button>
          </div>
        </form>
      )}

      {sorted.length === 0 ? (
        <EmptyState
          title="No weekly records submitted"
          description="Submit your first reporting week above to populate the Executive Dashboard and track actual progress."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Week</th>
                <th className="py-3 px-3 text-left font-medium">Market / Specialty</th>
                <th className="py-3 px-3 text-right font-medium">Enquiries</th>
                <th className="py-3 px-3 text-right font-medium">Qualified</th>
                <th className="py-3 px-3 text-right font-medium">Bookings</th>
                <th className="py-3 px-3 text-right font-medium">Completed</th>
                <th className="py-3 px-3 text-right font-medium">Revenue</th>
                <th className="py-3 px-3 text-right font-medium">Spend</th>
                <th className="py-3 px-3 text-left font-medium">Updated By</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-medium text-slate-900">{r.reportingWeek}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">
                    <div>{r.country || '—'}</div>
                    <div className="text-slate-400">{r.treatmentCategory || '—'}</div>
                    {(() => {
                      const b = parseBudgetBands(r.notes);
                      if (!b) return null;
                      return (
                        <div className="mt-1 text-[10px] font-mono text-blue-700">
                          Budget: {b.readyCash}R / {b.financingNeeded}F / {b.underBudget}U
                        </div>
                      );
                    })()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(r.newEnquiries)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(r.qualifiedLeads)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(r.bookingsConfirmed)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(r.treatmentsCompleted)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">{formatCurrency(r.actualRevenueUsd)}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{formatCurrency(r.marketingSpendUsd)}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">{r.updatedByName}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {canEditFinancials && (
                      <button
                        type="button"
                        aria-label={`Edit week ${r.reportingWeek}`}
                        onClick={() => loadForEdit(r)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    {isFounder && (
                      <button
                        type="button"
                        aria-label={`Delete week ${r.reportingWeek}`}
                        onClick={() => setDeleteTarget(r)}
                        className="p-1.5 text-slate-500 hover:text-red-700 cursor-pointer ml-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(duplicatePrompt)}
        title={`Week ${duplicatePrompt?.reportingWeek} already exists`}
        message="A record for this reporting week is already saved. Do you want to update the existing record with these values instead of creating a duplicate?"
        confirmLabel="Update Existing Week"
        onConfirm={() => void submitRecord(true)}
        onCancel={() => setDuplicatePrompt(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete week ${deleteTarget?.reportingWeek}?`}
        message="This will remove the weekly operating record from Firestore and recalculate dashboard actuals."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteProjectDoc(member, 'weeklyMetrics', deleteTarget.id, deleteTarget.reportingWeek);
            pushToast(`Deleted ${deleteTarget.reportingWeek}.`, 'success');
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
