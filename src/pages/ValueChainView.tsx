import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Clock,
  Loader2,
  Plane,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { calculateFinancialModel } from '../lib/financialModel';
import { formatErrorMessage, getAuthBearerToken } from '../lib/firebase';
import {
  evaluateValueChain,
  PERSPECTIVE_META,
  ROUTE_CORRIDORS,
  type EvaluatedScenario,
  type RouteCorridorId,
  type ValueChainPerspective,
  type ValueChainStageId,
} from '../lib/valueChain';
import { saveRiskEntry } from '../services/firestoreService';
import { PageHeader } from '../components/ui';
import type { NavPageId, RiskEvaluationResult } from '../types/models';

const fmtUsd = (n: number | null) =>
  n === null
    ? '—'
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

const OVERRIDE_KEY_PREFIX = 'medtravel_vc_overrides_';

function loadOverrides(corridorId: RouteCorridorId): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(`${OVERRIDE_KEY_PREFIX}${corridorId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function ValueChainView({ onNavigate }: { onNavigate: (page: NavPageId) => void }) {
  const { member } = useAuth();
  const { assumptions, canEditResearch, serverStatus, risks, pushToast } = useWorkspace();

  const [corridorId, setCorridorId] = useState<RouteCorridorId>('us_india');
  const [selectedStageId, setSelectedStageId] = useState<ValueChainStageId | 'all'>('all');
  const [perspectiveFilter, setPerspectiveFilter] = useState<ValueChainPerspective | 'all' | 'ethical_only'>('all');
  const [overrides, setOverrides] = useState<Record<string, number>>(() => loadOverrides('us_india'));
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [aiScores, setAiScores] = useState<Record<string, RiskEvaluationResult>>({});
  const [savingRiskId, setSavingRiskId] = useState<string | null>(null);

  const baseRevenue = useMemo(() => {
    if (!assumptions.base) return null;
    return calculateFinancialModel(assumptions.base).grossRevenue;
  }, [assumptions.base]);

  const summary = useMemo(
    () =>
      evaluateValueChain({
        corridorId,
        probabilityOverrides: overrides,
        monthlyBaseRevenueUsd: baseRevenue,
      }),
    [corridorId, overrides, baseRevenue]
  );

  const switchCorridor = (nextId: RouteCorridorId) => {
    setCorridorId(nextId);
    setOverrides(loadOverrides(nextId));
    setAiScores({});
  };

  const updateOverride = (scenarioId: string, pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const next = { ...overrides, [scenarioId]: clamped };
    setOverrides(next);
    try {
      window.localStorage.setItem(`${OVERRIDE_KEY_PREFIX}${corridorId}`, JSON.stringify(next));
    } catch {
      // Ignore restricted storage
    }
  };

  const resetHypotheses = () => {
    setOverrides({});
    setAiScores({});
    try {
      window.localStorage.removeItem(`${OVERRIDE_KEY_PREFIX}${corridorId}`);
    } catch {
      // Ignore
    }
    pushToast('Reset probabilities to baseline planning hypotheses.', 'info');
  };

  const runLiveProbabilityCheck = async (sc: EvaluatedScenario) => {
    const stageTitle = summary.stages.find((s) => s.id === sc.stageId)?.title || sc.stageId;
    setScoringId(sc.id);
    try {
      const token = await getAuthBearerToken();
      const resp = await fetch('/api/decisions/evaluate-risk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          corridor: summary.corridor.label,
          stageTitle,
          perspective: PERSPECTIVE_META[sc.perspective].label,
          title: sc.title,
          problemSummary: sc.problemSummary,
          founderImpact: sc.founderImpact,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Probability check failed.');
      setAiScores((prev) => ({ ...prev, [sc.id]: data as RiskEvaluationResult }));
      pushToast('Calibrated probability check complete.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setScoringId(null);
    }
  };

  const saveScenarioToRegister = async (sc: EvaluatedScenario) => {
    if (!member) return;
    setSavingRiskId(sc.id);
    try {
      const likelihood =
        sc.effectiveProbabilityPct >= 50 ? 'High' : sc.effectiveProbabilityPct >= 25 ? 'Medium' : 'Low';
      const impact = sc.impactScore >= 4 ? 'High' : sc.impactScore >= 3 ? 'Medium' : 'Low';
      await saveRiskEntry(member, {
        domain: sc.legalDomain || PERSPECTIVE_META[sc.perspective].label,
        country: summary.corridor.origin,
        title: sc.title,
        description: `${sc.problemSummary}\n\nFounder impact: ${sc.founderImpact}\nRoute: ${summary.corridor.label} · Planning probability: ${sc.effectiveProbabilityPct}%${sc.isEthicalDanger ? '\n[ETHICAL SAFETY FLAG]' : ''}`,
        likelihood,
        impact,
        mitigationPlan: sc.ethicalProtocol ? `${sc.mitigation}\n\nProtocol: ${sc.ethicalProtocol}` : sc.mitigation,
        sourceCitation: 'Value Chain Planning Hypothesis — requires primary / legal verification',
        verificationStatus: sc.isEthicalDanger ? 'Under legal review' : 'Unverified',
      });
      pushToast('Saved to Risk & Compliance Register.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingRiskId(null);
    }
  };

  const selectedStage = selectedStageId === 'all' ? null : summary.stages.find((s) => s.id === selectedStageId) ?? null;

  const filteredScenarios = useMemo(() => {
    return summary.scenarios
      .filter((sc) => (selectedStageId === 'all' ? true : sc.stageId === selectedStageId))
      .filter((sc) => {
        if (perspectiveFilter === 'all') return true;
        if (perspectiveFilter === 'ethical_only') return sc.isEthicalDanger;
        return sc.perspective === perspectiveFilter;
      })
      .sort((a, b) => {
        if (a.isEthicalDanger !== b.isEthicalDanger) return a.isEthicalDanger ? -1 : 1;
        return b.riskScore - a.riskScore;
      });
  }, [summary.scenarios, selectedStageId, perspectiveFilter]);

  const funnelData = summary.stages.map((s) => ({
    name: `S${s.order}: ${s.title.split(' ')[0]}`,
    fullTitle: s.title,
    survival: s.cumulativeSurvivalPct,
    dropOff: s.effectiveDropOffPct,
  }));

  const scatterStandard = summary.scenarios
    .filter((s) => !s.isEthicalDanger)
    .map((s) => ({ x: s.effectiveProbabilityPct, y: s.impactScore, z: s.revenueSharePct * 8, name: s.title, score: s.riskScore }));
  const scatterEthical = summary.scenarios
    .filter((s) => s.isEthicalDanger)
    .map((s) => ({ x: s.effectiveProbabilityPct, y: s.impactScore, z: s.revenueSharePct * 10, name: s.title, score: s.riskScore }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Value Chain & Probabilistic Risk Map"
        description="End-to-end patient, founder, competitor, timeline, and ethical-safety analysis for each travel corridor. Baseline percentages are editable planning hypotheses—not verified market statistics."
        actions={
          <div className="flex items-center gap-2 flex-wrap no-print">
            <button
              type="button"
              onClick={resetHypotheses}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Estimates</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <span>Risk Register ({risks.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        }
      />

      {/* Route Corridor Picker */}
      <section className="bg-[#0b1528] text-white rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <Plane className="w-5 h-5 text-blue-300 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-blue-300">
                Route Map &amp; Travel Stress Corridor
              </div>
              <h2 className="mt-0.5 text-lg font-semibold">{summary.corridor.label}</h2>
              <p className="mt-1 text-xs text-slate-300 max-w-2xl">
                {summary.corridor.primaryDriver}. {summary.corridor.visaNote}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs shrink-0">
            <div className="bg-white/10 rounded-lg px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-300">Flight</div>
              <div className="font-mono font-semibold text-white">{summary.corridor.flightHours}</div>
            </div>
            <div className="bg-white/10 rounded-lg px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-300">Time Gap</div>
              <div className="font-mono font-semibold text-white">{summary.corridor.timeZoneDelta}</div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {ROUTE_CORRIDORS.map((c) => {
            const active = c.id === corridorId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => switchCorridor(c.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active ? 'bg-[#1d4ed8] text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Top Probabilistic KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Cumulative Journey Survival
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#1d4ed8] tabular-nums">
            {summary.cumulativeCompletionPct}%
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Compound chance a qualified lead finishes treatment &amp; follow-up (hypothesis)
          </p>
        </div>

        <div className="bg-red-50/60 border border-red-200 rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-700">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Ethical Danger Flags</span>
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-red-800 tabular-nums">
            {summary.ethicalDangerCount}
          </div>
          <p className="mt-1 text-xs text-red-900/80">
            Scenarios where a person could face safety, medical, or privacy harm
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Highest-Risk Stage
          </div>
          <div className="mt-1.5 text-base font-semibold text-slate-900 leading-snug">
            Stage {summary.topRiskStage.order}: {summary.topRiskStage.title}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {summary.topRiskStage.timelineWindow} · Peak risk {summary.topRiskStage.maxRiskScore}/100
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Est. Monthly Revenue Exposed
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
            {summary.totalMonthlyRevenueAtRiskUsd !== null ? fmtUsd(summary.totalMonthlyRevenueAtRiskUsd) : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {baseRevenue !== null
              ? `Based on ${fmtUsd(baseRevenue)} Base monthly model`
              : 'Save Step 4 Financial Model to compute $ exposure'}
          </p>
        </div>
      </section>

      {/* Interactive 6-Stage Horizontal Visual Value Chain Flow */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">End-to-End Value Chain Timeline</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Click any stage to filter its psychological, founder, competitor, timeline, and ethical risks below.
            </p>
          </div>
          {selectedStageId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedStageId('all')}
              className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
            >
              Show all 6 stages
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {summary.stages.map((st) => {
            const active = selectedStageId === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedStageId(active ? 'all' : st.id)}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  active
                    ? 'bg-[#0b1528] text-white border-[#0b1528]'
                    : st.ethicalDangerCount > 0
                      ? 'bg-red-50/30 border-red-200 hover:border-red-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 hover:border-blue-300 text-slate-900'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className={`font-mono text-[10px] ${active ? 'text-blue-300' : 'text-slate-500'}`}>
                      STAGE {st.order}
                    </span>
                    {st.ethicalDangerCount > 0 && (
                      <span
                        className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          active ? 'bg-red-500 text-white' : 'bg-red-100 text-red-800'
                        }`}
                      >
                        <ShieldAlert className="w-3 h-3" />
                        {st.ethicalDangerCount}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold leading-snug">{st.title}</div>
                  <div className={`mt-1 inline-flex items-center gap-1 text-[10px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{st.timelineWindow}</span>
                  </div>
                </div>

                <div className={`pt-2 border-t text-[11px] space-y-1 ${active ? 'border-white/15' : 'border-slate-200'}`}>
                  <div className="flex items-center justify-between">
                    <span className={active ? 'text-slate-300' : 'text-slate-500'}>Drop-off</span>
                    <span className="font-mono font-semibold tabular-nums">-{st.effectiveDropOffPct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={active ? 'text-slate-300' : 'text-slate-500'}>Surviving</span>
                    <span className={`font-mono font-semibold tabular-nums ${active ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {st.cumulativeSurvivalPct}%
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Stage Ideal vs Bottleneck Callout */}
        {selectedStage && (
          <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="font-semibold text-emerald-800 uppercase tracking-wider text-[10px]">
                Ideal Situation
              </div>
              <p className="mt-1 text-slate-700 leading-relaxed">{selectedStage.idealSituation}</p>
            </div>
            <div>
              <div className="font-semibold text-red-800 uppercase tracking-wider text-[10px]">
                Top Bottleneck
              </div>
              <p className="mt-1 text-slate-700 leading-relaxed">{selectedStage.topBottleneck}</p>
            </div>
            <div>
              <div className="font-semibold text-[#1d4ed8] uppercase tracking-wider text-[10px]">
                Revenue Impact
              </div>
              <p className="mt-1 text-slate-700 leading-relaxed">{selectedStage.revenueLink}</p>
            </div>
          </div>
        )}
      </section>

      {/* Dual Visual Analytics: Compound Survival + Probability/Impact Scatter */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900">Compound Journey Survival Probability (%)</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Shows how small drop-offs multiply across the full {summary.corridor.label} timeline.
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData} margin={{ top: 6, right: 8, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} unit="%" />
                <Tooltip
                  formatter={(val) => `${Number(val ?? 0)}%`}
                  contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                />
                <Bar dataKey="survival" name="Cumulative Surviving" radius={[4, 4, 0, 0]}>
                  {funnelData.map((entry, idx) => (
                    <Cell key={entry.name} fill={idx === funnelData.length - 1 ? '#059669' : '#1d4ed8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h2 className="text-sm font-semibold text-slate-900">Risk Matrix: Probability vs. Impact</h2>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#dc2626]" /> Ethical Danger
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1d4ed8]" /> Operational / Market
              </span>
            </div>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Top-right items represent highest priority. Adjust sliders below to stress-test assumptions.
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name="Probability"
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="Impact"
                  domain={[1, 5.5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <ZAxis type="number" dataKey="z" range={[80, 320]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as { name: string; x: number; y: number; score: number };
                    return (
                      <div className="bg-white border border-slate-300 rounded-lg p-2.5 shadow-sm text-xs max-w-[240px]">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="mt-1 font-mono text-[11px] text-slate-600">
                          Prob: {p.x}% · Impact: {p.y}/5 · Risk: {p.score}
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter name="Operational / Market" data={scatterStandard} fill="#1d4ed8" fillOpacity={0.75} />
                <Scatter name="Ethical Danger" data={scatterEthical} fill="#dc2626" fillOpacity={0.9} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Perspective Filter Bar */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All Perspectives'],
                ['ethical_only', `Ethical Dangers (${summary.ethicalDangerCount})`],
                ['patient_psych', 'Psychology'],
                ['founder_ops', 'Founder Ops'],
                ['competitor', 'Competitors'],
                ['timeline', 'Timeline'],
                ['legal_ethical', 'Legal & Ethical'],
              ] as const
            ).map(([key, label]) => {
              const active = perspectiveFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPerspectiveFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    active
                      ? key === 'ethical_only'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-[#0b1528] text-white border-[#0b1528]'
                      : key === 'ethical_only'
                        ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-slate-500 font-mono">
            {filteredScenarios.length} scenario{filteredScenarios.length === 1 ? '' : 's'} shown
          </span>
        </div>

        {/* Scenario Breakdown Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredScenarios.map((sc) => {
            const pMeta = PERSPECTIVE_META[sc.perspective];
            const stageObj = summary.stages.find((s) => s.id === sc.stageId);
            const aiRes = aiScores[sc.id];
            const isOverridden = typeof overrides[sc.id] === 'number';
            const bandClass =
              sc.severityBand === 'Critical'
                ? 'bg-red-50 text-red-800 border-red-200'
                : sc.severityBand === 'High'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : sc.severityBand === 'Moderate'
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200';

            return (
              <div
                key={sc.id}
                className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                  sc.isEthicalDanger ? 'border-red-300' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{pMeta.shortLabel}</span>
                        <span>·</span>
                        <span>
                          Stage {stageObj?.order}: {stageObj?.timelineWindow}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900">{sc.title}</h3>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {sc.isEthicalDanger && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-red-700 text-white rounded">
                          <AlertTriangle className="w-3 h-3" />
                          ETHICAL
                        </span>
                      )}
                      <span className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${bandClass}`}>
                        {sc.severityBand} · {sc.riskScore}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 space-y-2">
                    <p>
                      <span className="font-semibold text-slate-900">Problem: </span>
                      {sc.problemSummary}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-900">Founder Trouble: </span>
                      {sc.founderImpact}
                    </p>
                    <p>
                      <span className="font-semibold text-emerald-800">Safeguard: </span>
                      {sc.mitigation}
                    </p>
                  </div>

                  {sc.isEthicalDanger && sc.ethicalProtocol && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-950">
                      <div className="font-semibold uppercase tracking-wider text-[10px] text-red-800">
                        Stop / Escalate Ethical Protocol
                      </div>
                      <p className="mt-1 leading-relaxed">{sc.ethicalProtocol}</p>
                    </div>
                  )}

                  {/* Editable Probability Slider */}
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label htmlFor={`slider-${sc.id}`} className="font-medium text-slate-700">
                        Probability {isOverridden ? '(Custom estimate)' : '(Planning hypothesis)'}
                      </label>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {sc.effectiveProbabilityPct}% · Impact {sc.impactScore}/5
                      </span>
                    </div>
                    <input
                      id={`slider-${sc.id}`}
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={sc.effectiveProbabilityPct}
                      onChange={(e) => updateOverride(sc.id, Number(e.target.value))}
                      className="w-full accent-[#1d4ed8] cursor-pointer"
                    />
                    {sc.monthlyRevenueAtRiskUsd !== null && (
                      <div className="text-[11px] text-slate-600 flex items-center justify-between">
                        <span>Estimated monthly revenue exposed:</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {fmtUsd(sc.monthlyRevenueAtRiskUsd)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Live Decisions API Probability Output */}
                  {aiRes && (
                    <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-blue-950">Live Calibrated Assessment</span>
                        <button
                          type="button"
                          onClick={() => updateOverride(sc.id, Math.round(aiRes.likelihoodProbability * 100))}
                          className="text-[11px] font-semibold text-[#1d4ed8] hover:underline cursor-pointer"
                        >
                          Apply {Math.round(aiRes.likelihoodProbability * 100)}% to slider
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-white rounded p-2 border border-blue-100">
                          <div className="text-[10px] text-slate-500">Likelihood</div>
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {Math.round(aiRes.likelihoodProbability * 100)}%
                          </div>
                        </div>
                        <div className="bg-white rounded p-2 border border-blue-100">
                          <div className="text-[10px] text-slate-500">Ethical Hazard</div>
                          <div className="font-mono font-semibold text-red-700 tabular-nums">
                            {Math.round(aiRes.ethicalDangerProbability * 100)}%
                          </div>
                        </div>
                        <div className="bg-white rounded p-2 border border-blue-100">
                          <div className="text-[10px] text-slate-500">Severity</div>
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {aiRes.impactRubricScore.toFixed(1)}/{aiRes.impactMaxScore}
                          </div>
                        </div>
                      </div>
                      {aiRes.impactTopLabel && (
                        <p className="text-[11px] text-blue-900 leading-snug">{aiRes.impactTopLabel}</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={scoringId === sc.id || !serverStatus.decisionsReady}
                    onClick={() => void runLiveProbabilityCheck(sc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-45 cursor-pointer"
                  >
                    {scoringId === sc.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{scoringId === sc.id ? 'Scoring...' : 'Score Probability'}</span>
                  </button>

                  {canEditResearch && (
                    <button
                      type="button"
                      disabled={savingRiskId === sc.id}
                      onClick={() => void saveScenarioToRegister(sc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                    >
                      {savingRiskId === sc.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      )}
                      <span>Track in Risk Register</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
