import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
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
import {
  buildCashRunwaySeries,
  buildFiveCorridorScorecard,
  evaluateChannelRoi,
} from '../lib/pilotAnalytics';
import { computeTripBudget, type TripBudgetInput } from '../lib/selectionTools';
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
  const { assumptions, valueChainStates, researchEntries, weeklyMetrics, canEditFinancials, isInvestor, pushToast } = useWorkspace();
  const [scenario, setScenario] = useState<ScenarioKey>('base');
  const [draft, setDraft] = useState<FinancialAssumptionInput>(createBlankAssumption());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [startingCashUsd, setStartingCashUsd] = useState(50000);
  const [channelInputs, setChannelInputs] = useState([
    { channelName: 'Search Ads (High Intent)', monthlyBudgetUsd: 3000, estimatedCplUsd: 60 },
    { channelName: 'Organic Content / SEO', monthlyBudgetUsd: 1500, estimatedCplUsd: 30 },
    { channelName: 'Doctor / Clinic Referrals', monthlyBudgetUsd: 1000, estimatedCplUsd: 25 },
  ]);
  const [tripInput, setTripInput] = useState<TripBudgetInput>({
    procedureUsd: 8000,
    coordinationFeeUsd: 1500,
    roundTripFlightUsd: 1600,
    companionFlightUsd: 1600,
    lodgingUsd: 1300,
    contingencyPct: 15,
    homeCountryCostUsd: 45000,
    availableBudgetUsd: 18000,
  });

  const saved = assumptions[scenario] || null;
  const tripBudget = useMemo(
    () =>
      computeTripBudget({
        ...tripInput,
        coordinationFeeUsd: draft.coordinationFeeUsd || tripInput.coordinationFeeUsd,
      }),
    [tripInput, draft.coordinationFeeUsd]
  );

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
  const runway = useMemo(
    () =>
      buildCashRunwaySeries({
        startingCashUsd,
        monthlyNetOperatingUsd: outputs.operatingResult,
        months: 12,
      }),
    [startingCashUsd, outputs.operatingResult]
  );
  const corridorScorecard = useMemo(
    () =>
      buildFiveCorridorScorecard({
        valueChainStates,
        researchEntries,
        weeklyMetrics,
        monthlyBaseRevenueUsd: outputs.grossRevenue > 0 ? outputs.grossRevenue : null,
      }),
    [valueChainStates, researchEntries, weeklyMetrics, outputs.grossRevenue]
  );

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

      {/* Patient Total Trip Budget & Affordability Estimator */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Patient Total Trip Budget Estimator</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Illustrative calculator checking whether a patient can truly afford the full trip (linked to this model&apos;s coordination fee).
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-md text-xs font-semibold border ${
              tripBudget.affordabilityStatus === 'Ready'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : tripBudget.affordabilityStatus === 'Gap — Financing Needed'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {tripBudget.affordabilityStatus}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(
            [
              ['procedureUsd', 'Hospital procedure ($)'],
              ['roundTripFlightUsd', 'Patient flight ($)'],
              ['companionFlightUsd', 'Companion flight ($)'],
              ['lodgingUsd', 'Recovery hotel / stay ($)'],
              ['contingencyPct', 'Contingency buffer (%)'],
              ['homeCountryCostUsd', 'Home-country quote ($)'],
              ['availableBudgetUsd', 'Patient cash/credit ($)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block">
              <span className="block text-[11px] font-medium text-slate-700 mb-1">{label}</span>
              <input
                type="number"
                min={0}
                max={key === 'contingencyPct' ? 50 : undefined}
                value={tripInput[key]}
                onChange={(e) => setTripInput((p) => ({ ...p, [key]: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </label>
          ))}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 flex flex-col justify-center">
            <span className="text-[11px] text-slate-500">Coordination fee (from model)</span>
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {formatCurrency(draft.coordinationFeeUsd || tripInput.coordinationFeeUsd)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
          <div className="bg-[#0b1528] text-white rounded-lg p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-300">All-In Trip Cost</div>
            <div className="font-mono text-lg font-semibold tabular-nums mt-0.5">
              {formatCurrency(tripBudget.totalTripUsd)}
            </div>
            <div className="text-[11px] text-slate-300">Incl. {formatCurrency(tripBudget.contingencyUsd)} buffer</div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-emerald-700">Honest Net Savings</div>
            <div className="font-mono text-lg font-semibold text-emerald-900 tabular-nums mt-0.5">
              {formatCurrency(tripBudget.savingsUsd)}
            </div>
            <div className="text-[11px] text-emerald-800">
              {tripBudget.savingsPct !== null ? `${tripBudget.savingsPct}% vs home quote` : 'Enter home quote'}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Subtotal Before Buffer</div>
            <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatCurrency(tripBudget.subtotalUsd)}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Budget Gap / Surplus</div>
            <div
              className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                tripBudget.budgetGapUsd > 0 ? 'text-amber-800' : 'text-emerald-700'
              }`}
            >
              {tripBudget.budgetGapUsd > 0
                ? `-${formatCurrency(tripBudget.budgetGapUsd)}`
                : `+${formatCurrency(Math.abs(tripBudget.budgetGapUsd))}`}
            </div>
          </div>
        </div>
      </section>

      {/* Monthly Cash Runway & Break-Even Burn Chart */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Cash Runway &amp; Burn Planner</h2>
              <p className="text-xs text-slate-500 mt-0.5">12-month cash balance projection using active scenario operating result.</p>
            </div>
            <span
              className={`px-2.5 py-1 rounded text-xs font-mono font-semibold border ${
                runway.cashFlowPositive
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : runway.runwayMonths !== null && runway.runwayMonths <= 6
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
              }`}
            >
              {runway.cashFlowPositive
                ? 'Cash-flow positive'
                : `${runway.runwayMonths ?? 0} mo runway`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-700">Starting cash ($)</span>
              <input
                type="number"
                min={0}
                step={5000}
                value={startingCashUsd}
                onChange={(e) => setStartingCashUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-32 px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </label>
            <span className="text-slate-600">
              Net monthly:{' '}
              <strong className={`font-mono tabular-nums ${outputs.operatingResult >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                {formatCurrency(outputs.operatingResult)}
              </strong>
            </span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={runway.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="cashBalanceUsd" name="Cash Balance ($)" stroke="#1d4ed8" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Marketing Channel ROI Estimator */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Marketing Channel ROI Estimator</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Planning calculator (not benchmarks) using this model&apos;s conversion %, completion %, and fee contribution.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[460px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 text-left font-medium">Channel</th>
                  <th className="py-2 px-2 text-right font-medium">Budget ($)</th>
                  <th className="py-2 px-2 text-right font-medium">Est. CPL ($)</th>
                  <th className="py-2 px-2 text-right font-medium">Leads</th>
                  <th className="py-2 px-2 text-right font-medium">Bookings</th>
                  <th className="py-2 pl-2 text-right font-medium">Net / ROI</th>
                </tr>
              </thead>
              <tbody>
                {channelInputs.map((ch, idx) => {
                  const res = evaluateChannelRoi({
                    ...ch,
                    bookingConvPct: draft.bookingConversionPct,
                    completionPct: draft.treatmentCompletionPct,
                    coordinationFeeUsd: draft.coordinationFeeUsd,
                    directVariableCostUsd: draft.directVariableCostUsd,
                  });
                  return (
                    <tr key={ch.channelName} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 pr-2 font-medium text-slate-900">{ch.channelName}</td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step={250}
                          aria-label={`${ch.channelName} budget`}
                          value={ch.monthlyBudgetUsd}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setChannelInputs((prev) => prev.map((x, i) => (i === idx ? { ...x, monthlyBudgetUsd: val } : x)));
                          }}
                          className="w-20 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={1}
                          step={5}
                          aria-label={`${ch.channelName} CPL`}
                          value={ch.estimatedCplUsd}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setChannelInputs((prev) => prev.map((x, i) => (i === idx ? { ...x, estimatedCplUsd: val } : x)));
                          }}
                          className="w-16 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">{res.leads}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">{res.bookings}</td>
                      <td className={`py-2 pl-2 text-right font-mono tabular-nums font-semibold ${res.netContributionUsd >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatCurrency(res.netContributionUsd)} ({res.roiPct}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Side-by-Side 5-Corridor Comparison Scorecard (Internal Only) */}
      {!isInvestor && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">5-Corridor Comparison Scorecard</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Internal side-by-side view comparing Value Chain survival hypotheses, ethical flags, validated evidence, and logged weekly actuals.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500">Internal founders &amp; team only</span>
          </div>
          <table className="w-full text-xs border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-3 text-left font-medium">Corridor</th>
                <th className="py-2.5 px-3 text-left font-medium">Flight</th>
                <th className="py-2.5 px-3 text-right font-medium">Survival Hyp.</th>
                <th className="py-2.5 px-3 text-right font-medium">Critical / Ethical</th>
                <th className="py-2.5 px-3 text-right font-medium">Rev. Exposed / mo</th>
                <th className="py-2.5 px-3 text-right font-medium">Validated Docs</th>
                <th className="py-2.5 px-3 text-right font-medium">Logged Leads / Book</th>
                <th className="py-2.5 px-3 text-right font-medium">Actual Rev ($)</th>
              </tr>
            </thead>
            <tbody>
              {corridorScorecard.map((c) => (
                <tr key={c.corridorId} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-semibold text-slate-900">
                    {c.label} {c.locked && <span className="ml-1 text-[10px] font-mono text-amber-700">[Locked]</span>}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{c.flightHours}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#1d4ed8]">{c.survivalPct}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    <span className={c.criticalCount > 0 ? 'text-red-700 font-semibold' : 'text-slate-600'}>{c.criticalCount}</span>
                    {' / '}
                    <span className="text-red-700">{c.ethicalDangerCount}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                    {c.monthlyRevenueAtRiskUsd !== null ? formatCurrency(c.monthlyRevenueAtRiskUsd) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.validatedResearch}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.weeklyLeads} / {c.weeklyBookings}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">{formatCurrency(c.weeklyRevenueUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
