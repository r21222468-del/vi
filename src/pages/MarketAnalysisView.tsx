import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { RESEARCH_CATEGORIES, TARGET_COUNTRIES } from '../lib/constants';
import { EmptyState, PageHeader } from '../components/ui';
import type { NavPageId } from '../types/models';

export function MarketAnalysisView({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { researchEntries, weeklyMetrics, isInvestor } = useWorkspace();

  const byCategory = useMemo(() => {
    return RESEARCH_CATEGORIES.map((cat) => {
      const items = researchEntries.filter((r) => r.category === cat);
      return {
        category: cat.split('.')[0],
        fullLabel: cat,
        total: items.length,
        validated: items.filter((i) => i.reviewStatus === 'Validated').length,
      };
    });
  }, [researchEntries]);

  const byCountry = useMemo(() => {
    return TARGET_COUNTRIES.filter((c) => c !== 'All Markets').map((country) => {
      const researchCount = researchEntries.filter((r) => r.country === country).length;
      const enquiries = weeklyMetrics
        .filter((m) => m.country === country)
        .reduce((acc, m) => acc + (m.newEnquiries || 0), 0);
      const qualified = weeklyMetrics
        .filter((m) => m.country === country)
        .reduce((acc, m) => acc + (m.qualifiedLeads || 0), 0);
      return { country, researchCount, enquiries, qualified };
    });
  }, [researchEntries, weeklyMetrics]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Analysis"
        description="Synthesizes real research coverage across categories A–J and corridor demand from logged weekly enquiries."
        actions={
          !isInvestor && (
            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              Add Market Evidence
            </button>
          )
        }
      />

      {researchEntries.length === 0 && weeklyMetrics.length === 0 ? (
        <EmptyState
          title="No market evidence collected yet"
          description="Market coverage charts and international corridor demand breakdowns populate automatically from Research Workspace entries and Weekly Metrics."
          actionLabel={!isInvestor ? 'Open Research Workspace' : undefined}
          onAction={!isInvestor ? () => onNavigate('research') : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900">Research Coverage by Category (A–J)</h3>
            <p className="text-xs text-slate-500 mt-0.5">Total entries vs founder-validated entries</p>
            <div className="h-64 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCategory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="total" name="Total Entries" fill="#94a3b8" />
                  <Bar dataKey="validated" name="Validated" fill="#059669" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900">International Corridor Breakdown</h3>
            <p className="text-xs text-slate-500 mt-0.5">Actual enquiries and qualified leads by source country</p>
            <div className="h-64 mt-4 overflow-y-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 text-left font-medium">Market</th>
                    <th className="py-2 text-right font-medium">Research</th>
                    <th className="py-2 text-right font-medium">Enquiries</th>
                    <th className="py-2 text-right font-medium">Qualified</th>
                  </tr>
                </thead>
                <tbody>
                  {byCountry.map((row) => (
                    <tr key={row.country} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 text-slate-800">{row.country}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">{row.researchCount}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-900">{row.enquiries}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700">{row.qualified}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
