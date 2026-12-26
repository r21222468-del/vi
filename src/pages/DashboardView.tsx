import React, { useMemo, useState } from 'react';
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
import { useWorkspace } from '../contexts/WorkspaceContext';
import { TARGET_COUNTRIES, TREATMENT_CATEGORIES } from '../lib/constants';
import { calculateFinancialModel, formatCurrency, formatNumber } from '../lib/financialModel';
import { filterAndCompareMetrics } from '../lib/metrics';
import { EmptyState, PageHeader } from '../components/ui';
import type { NavPageId } from '../types/models';

function KpiCard({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'neutral' | 'actual' | 'projected';
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
        <span className="font-medium truncate">{label}</span>
        {tone !== 'neutral' && (
          <span className={tone === 'actual' ? 'text-emerald-700 font-medium' : 'text-blue-700 font-medium'}>
            {tone === 'actual' ? 'Actual' : 'Projected'}
          </span>
        )}
      </div>
      <div className="mt-2 text-xl font-semibold font-mono tabular-nums text-slate-900">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500 tabular-nums">{sub}</div>}
    </div>
  );
}

function fmtDelta(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return 'No prior period comparison';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(1)}% vs prior period`;
}

export function DashboardView({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { weeklyMetrics, assumptions, researchEntries, competitors, providers, risks, loading, isInvestor } =
    useWorkspace();

  const [windowWeeks, setWindowWeeks] = useState<number | 'all'>('all');
  const [granularity, setGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [country, setCountry] = useState<string>('All Markets');
  const [category, setCategory] = useState<string>('All Specialties');

  const { comparison, chartSeries } = useMemo(
    () => filterAndCompareMetrics(weeklyMetrics, { country, category, windowWeeks, granularity }),
    [weeklyMetrics, country, category, windowWeeks, granularity]
  );

  const baseAssumption = assumptions.base || null;
  const projected = useMemo(
    () => (baseAssumption ? calculateFinancialModel(baseAssumption) : null),
    [baseAssumption]
  );

  const validatedResearchCount = researchEntries.filter((r) => r.reviewStatus === 'Validated').length;
  const partneredCount = providers.filter((p) => p.partnershipStatus === 'Partnered').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Validation Dashboard"
        description="Live operational actuals separated strictly from modeled financial projections. No placeholder business figures are displayed."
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

      {/* Section 1: Actual Performance KPIs */}
      <section aria-labelledby="actuals-heading">
        <div className="flex items-baseline justify-between mb-3">
          <h2 id="actuals-heading" className="text-sm font-semibold text-slate-900">
            Actual Operating Performance
          </h2>
          <span className="text-xs text-slate-500">
            {comparison.current.weekCount} reporting {comparison.current.weekCount === 1 ? 'week' : 'weeks'} logged
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            label="International Enquiries"
            value={formatNumber(comparison.current.totalEnquiries)}
            sub="Logged actual enquiries"
            tone="actual"
          />
          <KpiCard
            label="Qualified Leads"
            value={formatNumber(comparison.current.qualifiedLeads)}
            sub={fmtDelta(comparison.leadsDeltaPct)}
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
            sub="Actual confirmed bookings"
            tone="actual"
          />
          <KpiCard
            label="Completed Treatments"
            value={formatNumber(comparison.current.completedTreatments)}
            sub={fmtDelta(comparison.completedDeltaPct)}
            tone="actual"
          />
          <KpiCard
            label="Actual Revenue Collected"
            value={formatCurrency(comparison.current.actualRevenue)}
            sub={fmtDelta(comparison.revenueDeltaPct)}
            tone="actual"
          />
          <KpiCard
            label="Marketing Expenditure"
            value={formatCurrency(comparison.current.marketingSpend)}
            sub={fmtDelta(comparison.spendDeltaPct)}
            tone="actual"
          />
          <KpiCard
            label="Cost per Qualified Lead"
            value={formatCurrency(comparison.current.costPerQualifiedLead)}
            sub="Spend ÷ qualified leads"
            tone="actual"
          />
          <KpiCard
            label="Cost per Completed Patient"
            value={formatCurrency(comparison.current.costPerCompletedPatient)}
            sub="Spend ÷ completed treatments"
            tone="actual"
          />
          <KpiCard
            label="Net After Marketing"
            value={formatCurrency(comparison.current.netAfterMarketing)}
            sub="Actual revenue − ad spend"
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
            sub={projected ? `${formatNumber(projected.completedPatients, 1)} modeled patients / mo` : 'Configure Base scenario'}
            tone="projected"
          />
          <KpiCard
            label="Operating Profit / Loss"
            value={projected ? formatCurrency(projected.operatingResult) : '—'}
            sub={projected ? `Margin ${projected.operatingMarginPct.toFixed(1)}%` : 'Configure Base scenario'}
            tone="projected"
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
            tone="projected"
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
            <p className="text-xs text-slate-500 mt-0.5">USD collected vs expenditure per {granularity === 'weekly' ? 'week' : 'month'}</p>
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

      {/* Validation Progress Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-2 md:grid-cols-4 gap-6">
        <div>
          <div className="text-xs text-slate-500">Research Validated</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
            {validatedResearchCount} / {researchEntries.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Competitors Tracked</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">{competitors.length}</div>
        </div>
        {!isInvestor && (
          <div>
            <div className="text-xs text-slate-500">Hospital Partners</div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
              {partneredCount} / {providers.length}
            </div>
          </div>
        )}
        <div>
          <div className="text-xs text-slate-500">Risks Logged</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">{risks.length}</div>
        </div>
      </div>
    </div>
  );
}
