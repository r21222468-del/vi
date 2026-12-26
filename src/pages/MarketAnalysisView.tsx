import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { RESEARCH_CATEGORIES, TARGET_COUNTRIES } from '../lib/constants';
import { formatErrorMessage } from '../lib/firebase';
import {
  DEFAULT_MARKET_MATRIX,
  evaluateMarketMatrix,
  type MarketMatrixEntryInput,
  type MarketQuadrant,
} from '../lib/selectionTools';
import { saveWorkspaceConfig } from '../services/firestoreService';
import { EmptyState, PageHeader } from '../components/ui';
import type { NavPageId } from '../types/models';

const QUADRANT_COLOR: Record<MarketQuadrant, string> = {
  'Launch First': '#059669',
  'High Reward / High Friction': '#1d4ed8',
  Opportunistic: '#d97706',
  Deprioritize: '#64748b',
};

export function MarketAnalysisView({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { member } = useAuth();
  const {
    researchEntries,
    weeklyMetrics,
    marketMatrixEntries,
    canEditResearch,
    isInvestor,
    pushToast,
  } = useWorkspace();

  const [draftEntries, setDraftEntries] = useState<MarketMatrixEntryInput[]>(DEFAULT_MARKET_MATRIX);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!dirty) {
      setDraftEntries(
        marketMatrixEntries && marketMatrixEntries.length > 0
          ? marketMatrixEntries
          : DEFAULT_MARKET_MATRIX
      );
    }
  }, [marketMatrixEntries, dirty]);

  const evaluated = useMemo(
    () =>
      evaluateMarketMatrix({
        entries: draftEntries,
        researchEntries,
        weeklyMetrics,
      }),
    [draftEntries, researchEntries, weeklyMetrics]
  );

  const updateScore = (country: string, field: 'demandSavingsScore' | 'frictionScore', val: number) => {
    setDraftEntries((prev) =>
      prev.map((e) => (e.country === country ? { ...e, [field]: val } : e))
    );
    setDirty(true);
  };

  const saveMatrix = async () => {
    if (!member || !canEditResearch) return;
    setSaving(true);
    try {
      await saveWorkspaceConfig({
        actor: member,
        configType: 'market_matrix',
        payload: draftEntries,
      });
      setDirty(false);
      pushToast('Saved shared Market Priority Matrix.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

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
        title="Market Analysis & Launch Priority Matrix"
        description="Balance Demand/Savings Potential against Flight, Visa, Regulatory & Trust Friction to pick 1–2 launch corridors. Matrix scores are editable team hypotheses."
        actions={
          !isInvestor && (
            <div className="flex items-center gap-2 flex-wrap">
              {canEditResearch && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftEntries(DEFAULT_MARKET_MATRIX);
                      setDirty(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Defaults</span>
                  </button>
                  <button
                    type="button"
                    disabled={!dirty || saving}
                    onClick={() => void saveMatrix()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{dirty ? 'Save Matrix' : 'Synced'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onNavigate('research')}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                Add Market Evidence
              </button>
            </div>
          )
        }
      />

      {/* Interactive Market Proximity & Priority Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h2 className="text-sm font-semibold text-slate-900">Market Proximity &amp; Priority Matrix</h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              {(['Launch First', 'High Reward / High Friction', 'Opportunistic', 'Deprioritize'] as const).map((q) => (
                <span key={q} className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: QUADRANT_COLOR[q] }} />
                  <span>{q}</span>
                </span>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Left-top = highest priority (strong demand, lower friction). Drag sliders to update team consensus.
          </p>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 20, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="frictionScore"
                  name="Friction"
                  domain={[0, 100]}
                  label={{ value: 'Distance / Regulatory / Trust Friction →', position: 'insideBottom', offset: -10, fontSize: 11, fill: '#475569' }}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="demandSavingsScore"
                  name="Demand"
                  domain={[0, 100]}
                  label={{ value: 'Demand & Savings →', angle: -90, position: 'insideLeft', fontSize: 11, fill: '#475569' }}
                  tick={{ fontSize: 11 }}
                />
                <ZAxis type="number" dataKey="priorityIndex" range={[180, 420]} />
                <ReferenceLine x={50} stroke="#94a3b8" strokeDasharray="4 4" />
                <ReferenceLine y={60} stroke="#94a3b8" strokeDasharray="4 4" />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof evaluated)[number];
                    return (
                      <div className="bg-white border border-slate-300 rounded-lg p-2.5 shadow-sm text-xs max-w-[230px]">
                        <div className="font-semibold text-slate-900">{p.country}</div>
                        <div className="text-[11px] font-medium mt-0.5" style={{ color: QUADRANT_COLOR[p.quadrant] }}>
                          {p.quadrant} · Index {p.priorityIndex}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-600">
                          Demand: {p.demandSavingsScore} · Friction: {p.frictionScore}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {p.validatedResearchCount}/{p.researchCount} cited · {p.weeklyLeads} leads
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter data={evaluated} name="Corridors">
                  {evaluated.map((entry) => (
                    <Cell key={entry.country} fill={QUADRANT_COLOR[entry.quadrant]} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Editable Corridor Priority Sliders */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Ranked Launch Shortlist</h3>
          <div className="space-y-3 max-h-[305px] overflow-y-auto pr-1">
            {evaluated.map((m, idx) => (
              <div key={m.country} className="border border-slate-200 rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-slate-400 mr-1.5">#{idx + 1}</span>
                    <span className="font-semibold text-slate-900">{m.country}</span>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-semibold text-white"
                    style={{ backgroundColor: QUADRANT_COLOR[m.quadrant] }}
                  >
                    {m.quadrant} · {m.priorityIndex}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">{m.rationale}</p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="block">
                    <div className="flex justify-between text-[10px] text-slate-600">
                      <span>Demand</span>
                      <span className="font-mono font-semibold">{m.demandSavingsScore}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={!canEditResearch}
                      value={m.demandSavingsScore}
                      onChange={(e) => updateScore(m.country, 'demandSavingsScore', Number(e.target.value))}
                      className="w-full accent-emerald-600 cursor-pointer disabled:opacity-45"
                    />
                  </label>
                  <label className="block">
                    <div className="flex justify-between text-[10px] text-slate-600">
                      <span>Friction</span>
                      <span className="font-mono font-semibold">{m.frictionScore}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={!canEditResearch}
                      value={m.frictionScore}
                      onChange={(e) => updateScore(m.country, 'frictionScore', Number(e.target.value))}
                      className="w-full accent-[#1d4ed8] cursor-pointer disabled:opacity-45"
                    />
                  </label>
                </div>
                <div className="text-[10px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-100">
                  <span>Evidence: {m.validatedResearchCount}/{m.researchCount} validated</span>
                  <span>Weekly leads: {m.weeklyLeads}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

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
