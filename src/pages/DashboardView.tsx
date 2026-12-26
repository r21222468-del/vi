import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { TARGET_COUNTRIES, TREATMENT_CATEGORIES } from '../lib/constants';
import { calculateFinancialModel, formatCurrency, formatNumber } from '../lib/financialModel';
import { buildMonthlyGrowthSeries, filterAndCompareMetrics } from '../lib/metrics';
import {
  computeDashboardGoals,
  DEFAULT_DASHBOARD_GOALS,
  type DashboardGoalsConfig,
} from '../lib/workspaceInsights';
import { EmptyState, KpiCard, PageHeader } from '../components/ui';
import type { NavPageId } from '../types/models';

const GOALS_STORAGE_KEY = 'medtravel_dashboard_goals_v1';

function fmtDelta(delta: number | null): { text: string; positive: boolean | null } {
  if (delta === null || !Number.isFinite(delta)) {
    return { text: 'No prior period comparison', positive: null };
  }
  const sign = delta > 0 ? '+' : '';
  return {
    text: `${sign}${delta.toFixed(1)}% vs prior period`,
    positive: delta > 0 ? true : delta < 0 ? false : null,
  };
}

export function DashboardView({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const {
    weeklyMetrics,
    assumptions,
    researchEntries,
    competitors,
    providers,
    risks,
    loading,
    isFounder,
    isInvestor,
  } = useWorkspace();

  const [windowWeeks, setWindowWeeks] = useState<number | 'all'>('all');
  const [granularity, setGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [country, setCountry] = useState<string>('All Markets');
  const [category, setCategory] = useState<string>('All Specialties');
  const [editingGoals, setEditingGoals] = useState(false);
  const [goals, setGoals] = useState<DashboardGoalsConfig>(() => {
    try {
      const saved = window.localStorage.getItem(GOALS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DashboardGoalsConfig>;
        return { ...DEFAULT_DASHBOARD_GOALS, ...parsed };
      }
    } catch {
      // Fallback to default targets
    }
    return DEFAULT_DASHBOARD_GOALS;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(goals));
    } catch {
      // Ignore storage error
    }
  }, [goals]);

  const { comparison, chartSeries } = useMemo(
    () => filterAndCompareMetrics(weeklyMetrics, { country, category, windowWeeks, granularity }),
    [weeklyMetrics, country, category, windowWeeks, granularity]
  );

  const monthlyGrowth = useMemo(
    () => buildMonthlyGrowthSeries(weeklyMetrics, { country, category }),
    [weeklyMetrics, country, category]
  );

  const baseAssumption = assumptions.base || null;
  const projected = useMemo(
    () => (baseAssumption ? calculateFinancialModel(baseAssumption) : null),
    [baseAssumption]
  );

  const validatedResearchCount = researchEntries.filter((r) => r.reviewStatus === 'Validated').length;
  const partneredCount = providers.filter((p) => p.partnershipStatus === 'Partnered').length;

  const goalItems = useMemo(
    () =>
      computeDashboardGoals({
        goals,
        validatedResearchCount,
        partneredHospitalsCount: partneredCount,
        loggedWeeksCount: weeklyMetrics.length,
        qualifiedLeadsCount: comparison.current.qualifiedLeads,
        includeHospitals: !isInvestor,
      }),
    [goals, validatedResearchCount, partneredCount, weeklyMetrics.length, comparison.current.qualifiedLeads, isInvestor]
  );

  const leadsDelta = fmtDelta(comparison.leadsDeltaPct);
  const completedDelta = fmtDelta(comparison.completedDeltaPct);
  const revenueDelta = fmtDelta(comparison.revenueDeltaPct);
  const spendDelta = fmtDelta(comparison.spendDeltaPct);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Validation Dashboard"
        description="Live operational actuals strictly separated from modeled Base projections. Track pilot goals against verified workspace records."
        actions={
          !isInvestor && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('weekly')}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                Log Weekly Metrics
              </button>
              <button
                type="button"
                onClick={() => onNavigate('financials')}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Edit Financial Model
              </button>
            </>
          )
        }
      />

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(['weekly', 'monthly'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGranularity(g)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors capitalize cursor-pointer ${
                granularity === g ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {g}
            </button>
          ))}
        </div>

        <select
          aria-label="Date window filter"
          value={windowWeeks === 'all' ? 'all' : String(windowWeeks)}
          onChange={(e) => setWindowWeeks(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800"
        >
          <option value="all">All logged weeks</option>
          <option value="4">Last 4 weeks</option>
          <option value="8">Last 8 weeks</option>
          <option value="12">Last 12 weeks</option>
        </select>

        <select
          aria-label="Country filter"
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800"
        >
          {TARGET_COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Treatment category filter"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800"
        >
          {TREATMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Pilot Validation Goals Tracker */}
      <section aria-labelledby="goals-heading" className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="goals-heading" className="text-sm font-semibold text-slate-900">
              Validation Milestone Targets
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare verified workspace progress against your current pilot targets.
            </p>
          </div>
          {isFounder && (
            <button
              type="button"
              onClick={() => setEditingGoals((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {editingGoals ? 'Done Editing' : 'Edit Targets'}
            </button>
          )}
        </div>

        {editingGoals && isFounder && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md">
            {(
              [
                ['validatedResearchTarget', 'Validated Research'],
                ['partneredHospitalsTarget', 'Partnered Hospitals'],
                ['loggedWeeksTarget', 'Weeks Logged'],
                ['qualifiedLeadsTarget', 'Qualified Leads'],
              ] as Array<[keyof DashboardGoalsConfig, string]>
            ).map(([key, label]) => (
              <label key={key} className="block text-xs text-slate-700">
                <span className="font-medium">{label}</span>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={goals[key]}
                  onChange={(e) =>
                    setGoals((prev) => ({
                      ...prev,
                      [key]: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                />
              </label>
            ))}
          </div>
        )}

        <div className={`grid grid-cols-1 sm:grid-cols-2 ${isInvestor ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
          {goalItems.map((item) => (
            <div key={item.id} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 truncate">{item.label}</span>
                <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                  {formatNumber(item.actual)} / {formatNumber(item.target)}
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    item.met ? 'bg-emerald-600' : 'bg-[#1d4ed8]'
                  }`}
                  style={{ width: `${item.pct}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {item.met ? 'Target reached' : `${item.pct}% of target`}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 1: Actual Performance KPIs */}
      <section aria-labelledby="actuals-heading">
        <div className="flex items-baseline justify-between mb-3">
          <h2 id="actuals-heading" className="text-sm font-semibold text-slate-900">
            Actual Operating Performance
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {comparison.current.weekCount} reporting {comparison.current.weekCount === 1 ? 'week' : 'weeks'} logged
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <KpiCard
            label="Actual Revenue"
            value={formatCurrency(comparison.current.actualRevenue)}
            sub={revenueDelta.text}
            deltaPositive={revenueDelta.positive}
            tone="actual"
          />
          <KpiCard
            label="Marketing Spend"
            value={formatCurrency(comparison.current.marketingSpend)}
            sub={spendDelta.text}
            deltaPositive={spendDelta.positive === null ? null : !spendDelta.positive}
            tone="actual"
          />
          <KpiCard
            label="Net After Marketing"
            value={formatCurrency(comparison.current.netAfterMarketing)}
            sub="Revenue minus ad spend"
            tone={comparison.current.netAfterMarketing < 0 ? 'warning' : 'actual'}
            metaLabel="Actual"
          />
          <KpiCard
            label="Qualified Leads"
            value={formatNumber(comparison.current.qualifiedLeads)}
            sub={leadsDelta.text}
            deltaPositive={leadsDelta.positive}
            tone="actual"
          />
          <KpiCard
            label="Completed Treatments"
            value={formatNumber(comparison.current.completedTreatments)}
            sub={completedDelta.text}
            deltaPositive={completedDelta.positive}
            tone="actual"
          />
          <KpiCard
            label="International Enquiries"
            value={formatNumber(comparison.current.totalEnquiries)}
            sub="Logged actual enquiries"
            tone="actual"
          />
          <KpiCard
            label="Provider Quotations"
            value={formatNumber(comparison.current.providerQuotes)}
            sub="Quotes requested"
            tone="actual"
          />
          <KpiCard
            label="Bookings Confirmed"
            value={formatNumber(comparison.current.bookings)}
            sub="Confirmed bookings"
            tone="actual"
          />
          <KpiCard
            label="Cost per Qualified Lead"
            value={formatCurrency(comparison.current.costPerQualifiedLead)}
            sub="Spend ÷ qualified leads"
            tone="actual"
          />
          <KpiCard
            label="Cost per Completed Case"
            value={formatCurrency(comparison.current.costPerCompletedPatient)}
            sub="Spend ÷ completed cases"
            tone="actual"
          />
        </div>
      </section>

      {/* Section 2: Modeled Projections (Base Case Assumptions) */}
      <section aria-labelledby="projections-heading">
        <div className="flex items-baseline justify-between mb-3">
          <h2 id="projections-heading" className="text-sm font-semibold text-slate-900">
            Projected Monthly Economics (Base Case Assumptions)
          </h2>
          <span className="text-xs text-slate-500">
            {baseAssumption ? `Updated by ${baseAssumption.updatedByName}` : 'No assumptions saved yet'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <KpiCard
            label="Projected Monthly Revenue"
            value={projected ? formatCurrency(projected.grossRevenue) : '—'}
            sub={
              projected
                ? `${formatNumber(projected.completedPatients, 1)} modeled patients / mo`
                : 'Configure Base scenario'
            }
            tone="projected"
          />
          <KpiCard
            label="Operating Profit / Loss"
            value={projected ? formatCurrency(projected.operatingResult) : '—'}
            sub={projected ? `Margin ${projected.operatingMarginPct.toFixed(1)}%` : 'Configure Base scenario'}
            tone={projected && projected.operatingResult < 0 ? 'danger' : 'projected'}
            metaLabel="Projected"
          />
          <KpiCard
            label="Break-even Leads"
            value={
              !projected
                ? '—'
                : projected.breakEvenStatus === 'non_positive_unit_economics'
                  ? 'Not viable'
                  : formatNumber(projected.breakEvenLeads)
            }
            sub={
              !projected
                ? 'Requires Base scenario assumptions'
                : projected.breakEvenStatus === 'non_positive_unit_economics'
                  ? 'Contribution per lead ≤ $0'
                  : 'Leads required per month'
            }
            tone={
              projected?.breakEvenStatus === 'non_positive_unit_economics'
                ? 'danger'
                : 'projected'
            }
            metaLabel="Projected"
          />
        </div>
      </section>

      {/* Charts or Empty State */}
      {loading ? (
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      ) : chartSeries.length === 0 ? (
        <EmptyState
          title="No weekly operating metrics logged yet"
          description="Actual revenue, lead funnel trends, and period comparisons will appear here once you log your first weekly operating report."
          actionLabel={!isInvestor ? 'Log First Week' : undefined}
          onAction={!isInvestor ? () => onNavigate('weekly') : undefined}
          secondaryLabel={!isInvestor ? 'Open Financial Model' : undefined}
          onSecondaryAction={!isInvestor ? () => onNavigate('financials') : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900">Lead &amp; Treatment Funnel (Actuals)</h3>
            <p className="text-xs text-slate-500 mt-0.5">Aggregated by {granularity} period</p>
            <div className="h-64 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="enquiries" name="Enquiries" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="qualifiedLeads" name="Qualified" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="bookings" name="Bookings" fill="#0284c7" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="completed" name="Completed" fill="#059669" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900">Actual Revenue vs Marketing Spend</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              USD collected vs expenditure per {granularity === 'weekly' ? 'week' : 'month'}
            </p>
            <div className="h-64 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="actualRevenue" name="Actual Revenue ($)" stroke="#059669" strokeWidth={2} />
                  <Line type="monotone" dataKey="marketingSpend" name="Marketing Spend ($)" stroke="#1d4ed8" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Historical Month-over-Month Growth Section */}
      {!loading && monthlyGrowth.series.length > 0 && (
        <section aria-labelledby="mom-trends-heading" className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="mom-trends-heading" className="text-sm font-semibold text-slate-900">
                Historical Month-over-Month (MoM) Growth Trends
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Full chronological trajectory across {monthlyGrowth.summary.monthsLogged} calendar{' '}
                {monthlyGrowth.summary.monthsLogged === 1 ? 'month' : 'months'} matching current market and specialty filters.
              </p>
            </div>
            {monthlyGrowth.series.length < 2 && (
              <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
                Log weekly actuals across at least 2 months to calculate MoM % growth rates
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              label="Months Logged"
              value={formatNumber(monthlyGrowth.summary.monthsLogged)}
              sub={
                monthlyGrowth.summary.latestMonthLabel
                  ? `Latest: ${monthlyGrowth.summary.latestMonthLabel}`
                  : 'No months yet'
              }
              tone="actual"
            />
            <KpiCard
              label="Latest Month Qualified Leads"
              value={formatNumber(monthlyGrowth.summary.latestLeads)}
              sub={
                monthlyGrowth.summary.latestLeadsMomPct === null
                  ? 'Awaiting prior month baseline'
                  : `${monthlyGrowth.summary.latestLeadsMomPct > 0 ? '+' : ''}${monthlyGrowth.summary.latestLeadsMomPct.toFixed(1)}% MoM vs ${monthlyGrowth.summary.previousMonthLabel}`
              }
              deltaPositive={
                monthlyGrowth.summary.latestLeadsMomPct === null
                  ? null
                  : monthlyGrowth.summary.latestLeadsMomPct > 0
                    ? true
                    : monthlyGrowth.summary.latestLeadsMomPct < 0
                      ? false
                      : null
              }
              tone="actual"
            />
            <KpiCard
              label="Latest Month Revenue"
              value={formatCurrency(monthlyGrowth.summary.latestRevenue)}
              sub={
                monthlyGrowth.summary.latestRevenueMomPct === null
                  ? 'Awaiting prior month baseline'
                  : `${monthlyGrowth.summary.latestRevenueMomPct > 0 ? '+' : ''}${monthlyGrowth.summary.latestRevenueMomPct.toFixed(1)}% MoM vs ${monthlyGrowth.summary.previousMonthLabel}`
              }
              deltaPositive={
                monthlyGrowth.summary.latestRevenueMomPct === null
                  ? null
                  : monthlyGrowth.summary.latestRevenueMomPct > 0
                    ? true
                    : monthlyGrowth.summary.latestRevenueMomPct < 0
                      ? false
                      : null
              }
              tone="actual"
            />
            <KpiCard
              label="Peak Monthly Revenue"
              value={formatCurrency(monthlyGrowth.summary.peakRevenueUsd)}
              sub={
                monthlyGrowth.summary.peakRevenueMonthLabel
                  ? `Achieved in ${monthlyGrowth.summary.peakRevenueMonthLabel}`
                  : 'No revenue logged'
              }
              tone="actual"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-slate-900">MoM Patient Volume &amp; Lead Growth (%)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Monthly patient enquiries, qualified leads, completed cases, and MoM qualified lead growth rate
              </p>
              <div className="h-72 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthlyGrowth.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis yAxisId="vol" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      yAxisId="pct"
                      orientation="right"
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: '#b45309' }}
                    />
                    <Tooltip
                      formatter={(val, name) => {
                        if (String(name).includes('%')) {
                          return val === null || val === undefined ? ['—', name] : [`${val}%`, name];
                        }
                        return [formatNumber(Number(val) || 0), name];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="vol" dataKey="enquiries" name="Enquiries" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="vol" dataKey="qualifiedLeads" name="Qualified Leads" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="vol" dataKey="completed" name="Completed Cases" fill="#059669" radius={[3, 3, 0, 0]} />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="leadsMomPct"
                      name="MoM Lead Growth (%)"
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-slate-900">MoM Revenue Growth &amp; Spend Trend ($)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Monthly actual revenue, marketing spend, cumulative revenue, and MoM revenue growth rate
              </p>
              <div className="h-72 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={monthlyGrowth.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      yAxisId="usd"
                      tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <YAxis
                      yAxisId="pct"
                      orientation="right"
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: '#1d4ed8' }}
                    />
                    <Tooltip
                      formatter={(val, name) => {
                        if (String(name).includes('%')) {
                          return val === null || val === undefined ? ['—', name] : [`${val}%`, name];
                        }
                        return [formatCurrency(Number(val) || 0), name];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="usd" dataKey="actualRevenue" name="Monthly Revenue ($)" fill="#059669" radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="usd" dataKey="marketingSpend" name="Marketing Spend ($)" fill="#64748b" radius={[3, 3, 0, 0]} />
                    <Line
                      yAxisId="usd"
                      type="monotone"
                      dataKey="cumulativeRevenue"
                      name="Cumulative Revenue ($)"
                      stroke="#0f766e"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 2 }}
                    />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="revenueMomPct"
                      name="MoM Revenue Growth (%)"
                      stroke="#1d4ed8"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Validation Progress Strip */}
      <div className={`bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-2 ${isInvestor ? 'md:grid-cols-3' : 'md:grid-cols-4'} gap-6`}>
        <button
          type="button"
          onClick={() => onNavigate('research')}
          className="text-left group cursor-pointer"
        >
          <div className="text-xs text-slate-500 group-hover:text-[#1d4ed8] transition-colors">Research Validated</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
            {validatedResearchCount} / {researchEntries.length}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('competitors')}
          className="text-left group cursor-pointer"
        >
          <div className="text-xs text-slate-500 group-hover:text-[#1d4ed8] transition-colors">Competitors Tracked</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">{competitors.length}</div>
        </button>
        {!isInvestor && (
          <button
            type="button"
            onClick={() => onNavigate('providers')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs text-slate-500 group-hover:text-[#1d4ed8] transition-colors">Hospital Partners</div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
              {partneredCount} / {providers.length}
            </div>
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('risk')}
          className="text-left group cursor-pointer"
        >
          <div className="text-xs text-slate-500 group-hover:text-[#1d4ed8] transition-colors">Risks Logged</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">{risks.length}</div>
        </button>
      </div>
    </div>
  );
}
