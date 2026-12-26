import React, { useMemo, useState } from 'react';
import { Trash2, Pencil } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { TARGET_COUNTRIES, TREATMENT_CATEGORIES } from '../lib/constants';
import { formatCurrency, formatNumber } from '../lib/financialModel';
import { formatErrorMessage } from '../lib/firebase';
import { getCurrentIsoWeek, isValidIsoWeek } from '../lib/metrics';
import { deleteProjectDoc, saveWeeklyMetricRecord } from '../services/firestoreService';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
import type { WeeklyMetric } from '../types/models';

export function WeeklyMetricsView() {
  const { member } = useAuth();
  const { weeklyMetrics, canEditFinancials, isFounder, pushToast } = useWorkspace();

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
  const [saving, setSaving] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<WeeklyMetric | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WeeklyMetric | null>(null);

  const sorted = useMemo(
    () => [...weeklyMetrics].sort((a, b) => b.reportingWeek.localeCompare(a.reportingWeek)),
    [weeklyMetrics]
  );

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
      await saveWeeklyMetricRecord({
        actor: member,
        data: form,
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
      notes: item.notes || '',
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Weekly Operating Metrics"
        description="Log actual performance once per ISO week. Duplicate weeks require explicit edit confirmation to prevent double-counting."
      />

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

          <div>
            <label htmlFor="wm-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Operational notes
            </label>
            <textarea
              id="wm-notes"
              rows={2}
              maxLength={2000}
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
