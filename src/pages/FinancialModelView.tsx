import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  buildAnnualProjection,
  buildSensitivityMatrix,
  calculateFinancialModel,
  createBlankAssumption,
  formatCurrency,
  formatNumber,
} from '../lib/financialModel';
import { formatErrorMessage } from '../lib/firebase';
import { saveFinancialScenario } from '../services/firestoreService';
import { PageHeader } from '../components/ui';
import type { FinancialAssumptionInput, ScenarioKey } from '../types/models';

const SCENARIO_LABELS: Record<ScenarioKey, string> = {
  conservative: 'Conservative',
  base: 'Base',
  optimistic: 'Optimistic',
};

const FEE_DELTAS = [-400, -200, 0, 200, 400];
const CONV_DELTAS = [-5, -2, 0, 2, 5];

export function FinancialModelView() {
  const { member } = useAuth();
  const { assumptions, canEditFinancials, pushToast } = useWorkspace();
  const [scenario, setScenario] = useState<ScenarioKey>('base');
  const [draft, setDraft] = useState<FinancialAssumptionInput>(createBlankAssumption());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const saved = assumptions[scenario] || null;

  useEffect(() => {
    if (saved) {
      setDraft({
        qualifiedLeadsPerMonth: saved.qualifiedLeadsPerMonth,
        bookingConversionPct: saved.bookingConversionPct,
        treatmentCompletionPct: saved.treatmentCompletionPct,
        coordinationFeeUsd: saved.coordinationFeeUsd,
        directVariableCostUsd: saved.directVariableCostUsd,
        marketingCostPerLeadUsd: saved.marketingCostPerLeadUsd,
        fixedOverheadPerMonthUsd: saved.fixedOverheadPerMonthUsd,
      });
      setNotes(saved.notes || '');
    } else {
      setDraft(createBlankAssumption());
      setNotes('');
    }
  }, [scenario, saved?.updatedAt?.toMillis?.()]);

  const outputs = useMemo(() => calculateFinancialModel(draft), [draft]);
  const annual = useMemo(() => buildAnnualProjection(draft), [draft]);
  const sensitivity = useMemo(() => buildSensitivityMatrix(draft, CONV_DELTAS, FEE_DELTAS), [draft]);

  const handleField = (key: keyof FinancialAssumptionInput, raw: string) => {
    const val = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(val)) return;
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditFinancials) return;
    setSaving(true);
    try {
      await saveFinancialScenario({ actor: member, scenario, values: draft, notes, previous: saved });
      pushToast(`${SCENARIO_LABELS[scenario]} scenario saved and synced to team.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputsMeta: Array<{ key: keyof FinancialAssumptionInput; label: string; step: string; max?: number }> = [
    { key: 'qualifiedLeadsPerMonth', label: 'Qualified leads / month', step: '1' },
    { key: 'bookingConversionPct', label: 'Lead-to-booking conversion (%)', step: '0.1', max: 100 },
    { key: 'treatmentCompletionPct', label: 'Treatment completion (%)', step: '0.1', max: 100 },
    { key: 'coordinationFeeUsd', label: 'Coordination fee / completed patient ($)', step: '50' },
    { key: 'directVariableCostUsd', label: 'Direct variable cost / patient ($)', step: '25' },
    { key: 'marketingCostPerLeadUsd', label: 'Marketing cost / lead ($)', step: '1' },
    { key: 'fixedOverheadPerMonthUsd', label: 'Fixed overhead / month ($)', step: '250' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Model"
        description="Interactive unit economics synced in real time to Firestore. Assumptions remain separate from actual operating metrics."
        actions={
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(['conservative', 'base', 'optimistic'] as ScenarioKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setScenario(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  scenario === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {SCENARIO_LABELS[key]}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Editable Assumptions */}
        <form onSubmit={handleSave} className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">{SCENARIO_LABELS[scenario]} Assumptions</h2>
            <span className="text-xs text-slate-500">
              {saved ? `By ${saved.updatedByName}` : 'Not saved yet'}
            </span>
          </div>

          <div className="space-y-3">
            {inputsMeta.map((f) => (
              <div key={f.key}>
                <label htmlFor={`fin-${f.key}`} className="block text-xs font-medium text-slate-700 mb-1">
                  {f.label}
                </label>
                <input
                  id={`fin-${f.key}`}
                  type="number"
                  min={0}
                  max={f.max}
                  step={f.step}
                  disabled={!canEditFinancials}
                  value={draft[f.key]}
                  onChange={(e) => handleField(f.key, e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md bg-white disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            ))}

            <div>
              <label htmlFor="fin-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Assumption rationale &amp; citations
              </label>
              <textarea
                id="fin-notes"
                rows={3}
                maxLength={1000}
                disabled={!canEditFinancials}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Document where these cost and conversion estimates originate."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
              />
            </div>
          </div>

          {canEditFinancials ? (
            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : `Save ${SCENARIO_LABELS[scenario]} Scenario`}
            </button>
          ) : (
            <p className="text-xs text-slate-500">Read-only access. Founders and Co-founders can update assumptions.</p>
          )}
        </form>

        {/* Computed Outputs & Charts */}
        <div className="xl:col-span-8 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Bookings / mo</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
                {formatNumber(outputs.bookings, 1)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Completed Patients</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
                {formatNumber(outputs.completedPatients, 1)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Gross Revenue / mo</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
                {formatCurrency(outputs.grossRevenue)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Operating Result / mo</div>
              <div
                className={`mt-1 font-mono tabular-nums text-lg font-semibold ${
                  outputs.operatingResult >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatCurrency(outputs.operatingResult)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Direct Costs / mo</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900">
                {formatCurrency(outputs.directCosts)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Marketing Spend / mo</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900">
                {formatCurrency(outputs.marketingSpend)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Contribution / Patient</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900">
                {formatCurrency(outputs.contributionPerPatient)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Break-even Leads</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900">
                {outputs.breakEvenStatus === 'non_positive_unit_economics'
                  ? 'Not viable'
                  : formatNumber(outputs.breakEvenLeads)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {outputs.breakEvenStatus === 'non_positive_unit_economics'
                  ? 'Unit economics ≤ $0 / lead'
                  : outputs.breakEvenStatus === 'zero_fixed_cost'
                    ? 'Zero fixed overhead'
                    : 'Monthly qualified leads'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900">Annual Revenue vs Total Costs</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Annualized operating result:{' '}
                <span className="font-mono tabular-nums font-semibold">{formatCurrency(annual.annualOperatingResult)}</span>
              </p>
              <div className="h-56 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      {
                        label: 'Annual Total',
                        revenue: annual.annualRevenue,
                        directCosts: annual.annualDirectCosts,
                        marketing: annual.annualMarketingSpend,
                        overhead: annual.annualFixedOverhead,
                      },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="revenue" name="Gross Revenue" fill="#059669" />
                    <Bar dataKey="directCosts" name="Direct Costs" fill="#64748b" />
                    <Bar dataKey="marketing" name="Marketing Spend" fill="#1d4ed8" />
                    <Bar dataKey="overhead" name="Fixed Overhead" fill="#0f1b2e" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900">12-Month Cumulative Operating Result</h3>
              <p className="text-xs text-slate-500 mt-0.5">Steady-state cash trajectory under {SCENARIO_LABELS[scenario]} inputs</p>
              <div className="h-56 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={annual.rows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="cumulativeResult" name="Cumulative ($)" stroke="#1d4ed8" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Sensitivity Analysis Matrix */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 overflow-x-auto">
            <h3 className="text-sm font-semibold text-slate-900">Sensitivity Matrix: Monthly Operating Result</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Rows: booking conversion rate · Columns: coordination fee per completed patient
            </p>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 text-left font-medium">Conv % \ Fee</th>
                  {FEE_DELTAS.map((d) => (
                    <th key={d} className="py-2 px-2 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(Math.max(0, draft.coordinationFeeUsd + d))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sensitivity.map((row, ri) => (
                  <tr key={ri} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-3 font-mono tabular-nums font-medium text-slate-700">
                      {row[0].conversionPct.toFixed(1)}%
                    </td>
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`py-2 px-2 text-right font-mono tabular-nums ${
                          cell.operatingResult > 0
                            ? 'text-emerald-800 bg-emerald-50/50'
                            : cell.operatingResult < 0
                              ? 'text-red-800 bg-red-50/50'
                              : 'text-slate-600'
                        }`}
                      >
                        {formatCurrency(cell.operatingResult)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
