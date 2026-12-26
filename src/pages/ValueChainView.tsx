import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  Loader2,
  Lock,
  Plane,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlock,
  Users,
  X,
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
  exportExecutiveBriefHtml,
  exportExecutiveWorkbook,
} from '../lib/exports';
import {
  buildTravelChecklist,
  computeHypothesisVsActuals,
  countLinkedResearchForScenario,
  evaluatePilotGates,
} from '../lib/pilotTools';
import {
  computeHospitalScorecard,
  evaluateMarketMatrix,
  generateViabilityReport,
  type FounderViabilityReport,
} from '../lib/selectionTools';
import {
  evaluateValueChain,
  PERSPECTIVE_META,
  ROUTE_CORRIDORS,
  type EvaluatedScenario,
  type RouteCorridorId,
  type ValueChainPerspective,
  type ValueChainStageId,
} from '../lib/valueChain';
import {
  saveInvestorReport,
  saveRiskEntry,
  saveValueChainState,
  saveWorkspaceConfig,
} from '../services/firestoreService';
import { PageHeader } from '../components/ui';
import type { NavPageId, RiskEvaluationResult } from '../types/models';

const fmtUsd = (n: number | null) =>
  n === null
    ? '—'
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

const OVERRIDE_KEY_PREFIX = 'medtravel_vc_overrides_';

function loadLocalOverrides(corridorId: RouteCorridorId): Record<string, number> {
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
  const {
    assumptions,
    canEditResearch,
    isFounder,
    serverStatus,
    risks,
    researchEntries,
    providers,
    competitors,
    weeklyMetrics,
    valueChainStates,
    hospitalScorecards,
    hospitalSlas,
    marketMatrixEntries,
    pilotGateSignoffs,
    pushToast,
  } = useWorkspace();

  const [corridorId, setCorridorId] = useState<RouteCorridorId>('us_india');
  const [storageMode, setStorageMode] = useState<'shared' | 'local'>('shared');
  const [selectedStageId, setSelectedStageId] = useState<ValueChainStageId | 'all'>('all');
  const [perspectiveFilter, setPerspectiveFilter] = useState<ValueChainPerspective | 'all' | 'ethical_only'>('all');
  const [localOverrides, setLocalOverrides] = useState<Record<string, number>>(() => loadLocalOverrides('us_india'));
  const [sharedDraft, setSharedDraft] = useState<Record<string, number>>({});
  const [sharedDirty, setSharedDirty] = useState(false);
  const [savingShared, setSavingShared] = useState(false);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [aiScores, setAiScores] = useState<Record<string, RiskEvaluationResult>>({});
  const [savingRiskId, setSavingRiskId] = useState<string | null>(null);
  const [viabilityReport, setViabilityReport] = useState<FounderViabilityReport | null>(null);
  const [savingDraftReport, setSavingDraftReport] = useState(false);
  const [interviewDebrief, setInterviewDebrief] = useState('');
  const [savingGateId, setSavingGateId] = useState<string | null>(null);

  const remoteState = valueChainStates[corridorId] ?? null;
  const isSharedLocked = Boolean(remoteState?.locked);
  const canEditShared = canEditResearch && (!isSharedLocked || isFounder);

  // Sync shared draft when corridor or remote Firestore doc updates (unless user has unsaved local edits)
  useEffect(() => {
    if (!sharedDirty) {
      setSharedDraft(remoteState?.overrides ? { ...remoteState.overrides } : {});
    }
  }, [corridorId, remoteState, sharedDirty]);

  const activeOverrides = storageMode === 'shared' ? sharedDraft : localOverrides;
  const slidersReadOnly = storageMode === 'shared' && !canEditShared;

  const baseRevenue = useMemo(() => {
    if (!assumptions.base) return null;
    return calculateFinancialModel(assumptions.base).grossRevenue;
  }, [assumptions.base]);

  const summary = useMemo(
    () =>
      evaluateValueChain({
        corridorId,
        probabilityOverrides: activeOverrides,
        monthlyBaseRevenueUsd: baseRevenue,
      }),
    [corridorId, activeOverrides, baseRevenue]
  );

  const switchCorridor = (nextId: RouteCorridorId) => {
    setCorridorId(nextId);
    setLocalOverrides(loadLocalOverrides(nextId));
    setSharedDirty(false);
    setSharedDraft(valueChainStates[nextId]?.overrides ? { ...valueChainStates[nextId].overrides } : {});
    setAiScores({});
  };

  const updateOverride = (scenarioId: string, pct: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (storageMode === 'local') {
      const next = { ...localOverrides, [scenarioId]: clamped };
      setLocalOverrides(next);
      try {
        window.localStorage.setItem(`${OVERRIDE_KEY_PREFIX}${corridorId}`, JSON.stringify(next));
      } catch {
        // Ignore restricted storage
      }
    } else if (canEditShared) {
      setSharedDraft((prev) => ({ ...prev, [scenarioId]: clamped }));
      setSharedDirty(true);
    }
  };

  const persistSharedBaseline = async (opts?: { overrideMap?: Record<string, number>; nextLocked?: boolean }) => {
    if (!member || !canEditShared) return;
    setSavingShared(true);
    const nextOverrides = opts?.overrideMap ?? sharedDraft;
    const nextLocked = opts?.nextLocked ?? isSharedLocked;
    try {
      await saveValueChainState({
        actor: member,
        corridorId,
        overrides: nextOverrides,
        locked: nextLocked,
        lockedBy: nextLocked ? member.uid : undefined,
        lockedByName: nextLocked ? member.displayName : undefined,
      });
      setSharedDraft(nextOverrides);
      setSharedDirty(false);
      pushToast(
        opts?.nextLocked === true
          ? 'Baseline locked. Only founders can edit shared probabilities.'
          : opts?.nextLocked === false
            ? 'Baseline unlocked for team editing.'
            : 'Saved shared team baseline to Firestore.',
        'success'
      );
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingShared(false);
    }
  };

  const resetHypotheses = () => {
    if (storageMode === 'local') {
      setLocalOverrides({});
      try {
        window.localStorage.removeItem(`${OVERRIDE_KEY_PREFIX}${corridorId}`);
      } catch {
        // Ignore
      }
      pushToast('Cleared your browser sandbox estimates.', 'info');
    } else if (canEditShared) {
      setSharedDraft({});
      setSharedDirty(true);
      pushToast('Reset sliders locally. Click Save Shared Baseline to sync to the team.', 'info');
    }
    setAiScores({});
  };

  const openViabilityReport = () => {
    const rep = generateViabilityReport({
      corridorId,
      probabilityOverrides: activeOverrides,
      assumptions,
      researchEntries,
      providers,
      competitors,
      weeklyMetrics,
    });
    setViabilityReport(rep);
  };

  const saveViabilityDraft = async () => {
    if (!member || !isFounder || !viabilityReport) return;
    setSavingDraftReport(true);
    try {
      await saveInvestorReport(member, {
        title: `Internal Viability Report — ${viabilityReport.corridorLabel} (${viabilityReport.generatedAtIso.slice(0, 10)})`,
        summary: `VERDICT: ${viabilityReport.verdict}\n${viabilityReport.verdictSummary}\n\nCumulative Survival Hypothesis: ${viabilityReport.cumulativeSurvivalPct}%\nMonthly Base Revenue: ${fmtUsd(viabilityReport.monthlyBaseRevenueUsd)}\nRevenue Exposed: ${fmtUsd(viabilityReport.monthlyRevenueAtRiskUsd)}`,
        problemStatement: viabilityReport.topRisks
          .map(
            (r, i) =>
              `${i + 1}. ${r.title} (${r.stageTitle}) — ${r.effectiveProbabilityPct}% prob, impact ${r.impactScore}/5${r.isEthicalDanger ? ' [ETHICAL]' : ''}\n   Mitigation: ${r.mitigation}`
          )
          .join('\n'),
        marketOpportunity: `Validated Research Entries: ${viabilityReport.validatedResearchCount}/${viabilityReport.totalResearchCount}\nActive Hospital Prospects: ${viabilityReport.partneredOrResearchedHospitals}\nCompetitors Mapped: ${viabilityReport.competitorCount}`,
        competitiveLandscape: viabilityReport.strengths.join('\n') || 'No major strengths documented yet.',
        businessModel: `Base Monthly Operating Result: ${fmtUsd(viabilityReport.operatingResultUsd)}\nBreak-even Leads/Month: ${viabilityReport.breakEvenLeads ?? 'Non-positive unit economics'}`,
        capitalRequirements: viabilityReport.gaps.join('\n') || 'No open gaps flagged.',
        outstandingQuestions: viabilityReport.actionPlan.map((a, i) => `${i + 1}. ${a}`).join('\n'),
        published: false,
      });
      pushToast('Saved as internal draft (hidden from investors).', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingDraftReport(false);
    }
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
          problemSummary: interviewDebrief.trim()
            ? `${sc.problemSummary}\n\nAnonymized interview debrief context: ${interviewDebrief.trim().slice(0, 600)}`
            : sc.problemSummary,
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
        description="Internal founder tool. Map patient, founder, competitor, timeline, and ethical-safety risks per corridor. Baseline percentages are editable planning hypotheses—not verified market statistics."
        actions={
          <div className="flex items-center gap-2 flex-wrap no-print">
            <button
              type="button"
              onClick={openViabilityReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              <span>Founder Viability Report</span>
            </button>
            <button
              type="button"
              onClick={resetHypotheses}
              disabled={slidersReadOnly}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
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

      {/* 3-Mode Storage & Founder Lock Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStorageMode('shared')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
              storageMode === 'shared'
                ? 'bg-[#0b1528] text-white border-[#0b1528]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Shared Team (Firestore)</span>
          </button>
          <button
            type="button"
            onClick={() => setStorageMode('local')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
              storageMode === 'local'
                ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span>My Browser Sandbox (Local)</span>
          </button>

          {storageMode === 'shared' && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border ${
                isSharedLocked
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {isSharedLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{isSharedLocked ? `Locked by ${remoteState?.lockedByName || 'Founder'}` : 'Unlocked for team'}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {storageMode === 'shared' && remoteState?.updatedByName && (
            <span className="text-[11px] text-slate-500">
              Synced by {remoteState.updatedByName}
            </span>
          )}
          {storageMode === 'shared' && canEditShared && (
            <button
              type="button"
              disabled={!sharedDirty || savingShared}
              onClick={() => void persistSharedBaseline()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
            >
              {savingShared ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{sharedDirty ? 'Save Shared Baseline' : 'Synced'}</span>
            </button>
          )}
          {storageMode === 'local' && canEditShared && (
            <button
              type="button"
              disabled={savingShared}
              onClick={() => {
                setStorageMode('shared');
                void persistSharedBaseline({ overrideMap: localOverrides });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Copy Sandbox to Shared</span>
            </button>
          )}
          {storageMode === 'shared' && isFounder && (
            <button
              type="button"
              disabled={savingShared}
              onClick={() => void persistSharedBaseline({ nextLocked: !isSharedLocked })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                isSharedLocked
                  ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              {isSharedLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isSharedLocked ? 'Unlock Baseline' : 'Lock Baseline'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Hypothesis vs Actuals Calibration + Interview Debrief */}
      {(() => {
        const calibration = computeHypothesisVsActuals({
          corridorId,
          probabilityOverrides: activeOverrides,
          baseAssumption: assumptions.base,
          weeklyMetrics,
        });
        const handleExcelExport = () => {
          const rep = generateViabilityReport({
            corridorId,
            probabilityOverrides: activeOverrides,
            assumptions,
            researchEntries,
            providers,
            competitors,
            weeklyMetrics,
          });
          const markets = evaluateMarketMatrix({
            entries: marketMatrixEntries || undefined,
            researchEntries,
            weeklyMetrics,
          });
          exportExecutiveWorkbook({
            corridorLabel: summary.corridor.label,
            viabilityVerdict: rep.verdict,
            survivalPct: summary.cumulativeCompletionPct,
            monthlyBaseRevenueUsd: baseRevenue,
            monthlyRevenueAtRiskUsd: summary.totalMonthlyRevenueAtRiskUsd,
            valueChainRows: summary.scenarios.map((s) => ({
              Stage: summary.stages.find((st) => st.id === s.stageId)?.title || s.stageId,
              Perspective: PERSPECTIVE_META[s.perspective].shortLabel,
              Risk: s.title,
              ProbabilityPct: s.effectiveProbabilityPct,
              Impact: s.impactScore,
              EthicalFlag: s.isEthicalDanger ? 'YES' : 'No',
              RevenueExposedUsd: s.monthlyRevenueAtRiskUsd,
              Mitigation: s.mitigation,
            })),
            hospitalRows: providers.map((p) => {
              const sc = computeHospitalScorecard(hospitalScorecards[p.id]);
              const sla = hospitalSlas[p.id];
              return {
                Hospital: p.name,
                City: p.city,
                Status: p.partnershipStatus,
                ScorecardScore: sc.weightedScore,
                Tier: sc.tier,
                TargetSlaHrs: sla?.targetSlaHrs ?? '—',
                AvgTurnaroundHrs: sla?.avgTurnaroundHrs ?? '—',
                FollowUpDate: p.followUpDate || '',
              };
            }),
            competitorRows: competitors.map((c) => ({
              Company: c.companyName,
              HQ: c.headquarters || 'Not publicly disclosed',
              BusinessModel: c.businessModel || 'Not publicly disclosed',
              EstimatedPricing: c.estimatedPricing || 'Not publicly disclosed',
              PublicFunding: c.publicFunding || 'Not publicly disclosed',
              PublicRevenue: c.publicRevenue || 'Not publicly disclosed',
            })),
            marketRows: markets.map((m) => ({
              Country: m.country,
              Quadrant: m.quadrant,
              PriorityIndex: m.priorityIndex,
              DemandScore: m.demandSavingsScore,
              FrictionScore: m.frictionScore,
              ValidatedResearch: m.validatedResearchCount,
              WeeklyLeads: m.weeklyLeads,
            })),
            weeklyMetrics,
          });
          pushToast('Downloaded multi-sheet executive Excel workbook.', 'success');
        };
        const handleHtmlExport = () => {
          const rep = generateViabilityReport({
            corridorId,
            probabilityOverrides: activeOverrides,
            assumptions,
            researchEntries,
            providers,
            competitors,
            weeklyMetrics,
          });
          exportExecutiveBriefHtml({
            title: `Founder Viability & Pilot Brief — ${summary.corridor.label}`,
            corridorLabel: summary.corridor.label,
            verdict: rep.verdict,
            verdictSummary: rep.verdictSummary,
            survivalPct: rep.cumulativeSurvivalPct,
            operatingResultUsd: rep.operatingResultUsd,
            revenueAtRiskUsd: rep.monthlyRevenueAtRiskUsd,
            breakEvenLeads: rep.breakEvenLeads,
            strengths: rep.strengths,
            gaps: rep.gaps,
            actionPlan: rep.actionPlan,
            topRisks: rep.topRisks,
          });
          pushToast('Downloaded standalone HTML executive brief.', 'success');
        };
        return (
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 no-print">
            <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Reality Check: Hypothesis vs. Actual Weekly Conversion
                  </h2>
                  <p className={`text-xs mt-0.5 ${calibration.lagCount > 0 ? 'text-amber-800 font-medium' : 'text-slate-500'}`}>
                    {calibration.headline}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleExcelExport}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Excel Workbook</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleHtmlExport}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#1d4ed8]" />
                    <span>Executive Brief (.html)</span>
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1.5 text-left font-medium">Conversion Funnel Stage</th>
                      <th className="py-1.5 text-right font-medium">Hypothesis</th>
                      <th className="py-1.5 text-right font-medium">Actual (Step 5)</th>
                      <th className="py-1.5 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calibration.rows.map((r) => (
                      <tr key={r.metric} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 pr-3 font-medium text-slate-800">{r.metric}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600">
                          {r.hypothesisPct !== null ? `${r.hypothesisPct}%` : '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {r.actualPct !== null ? `${r.actualPct}%` : 'No data'}
                        </td>
                        <td className="py-2 pl-2 text-right whitespace-nowrap">
                          {r.status === 'lagging' ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-900 border border-amber-200 rounded">
                              Lagging ({r.deltaPct} pts)
                            </span>
                          ) : r.status === 'beating' ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                              Above (+{r.deltaPct} pts)
                            </span>
                          ) : r.status === 'no_actuals' ? (
                            <span className="text-[11px] text-slate-400">Uncalibrated</span>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-medium">On track</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-2">
              <div className="text-sm font-semibold text-slate-900">Interview Debrief Calibrator</div>
              <p className="text-[11px] text-slate-500">
                Paste anonymized discovery call notes (no patient names/PHI). Every &ldquo;Score Probability&rdquo; check below factors these notes in.
              </p>
              <textarea
                rows={4}
                maxLength={600}
                value={interviewDebrief}
                onChange={(e) => setInterviewDebrief(e.target.value)}
                placeholder="e.g., 4 of 6 callers paused at total flight + companion hotel cost; 2 worried about home-country follow-up..."
                className="flex-1 w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
              {interviewDebrief.trim() && (
                <div className="text-[10px] font-medium text-[#1d4ed8]">
                  Active: next Score Probability click will calibrate using this debrief.
                </div>
              )}
            </div>
          </section>
        );
      })()}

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
            const isOverridden = typeof activeOverrides[sc.id] === 'number';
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
                      {(() => {
                        const ev = countLinkedResearchForScenario({
                          scenario: sc,
                          corridorOrigin: summary.corridor.origin,
                          researchEntries,
                          risks,
                        });
                        return (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-mono">
                              {ev.citedCount} cited · {ev.validatedCount} validated
                            </span>
                            {ev.riskTracked && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                                Tracked in Risk Register
                              </span>
                            )}
                          </div>
                        );
                      })()}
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
                      disabled={slidersReadOnly}
                      value={sc.effectiveProbabilityPct}
                      onChange={(e) => updateOverride(sc.id, Number(e.target.value))}
                      className="w-full accent-[#1d4ed8] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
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
                          disabled={slidersReadOnly}
                          onClick={() => updateOverride(sc.id, Math.round(aiRes.likelihoodProbability * 100))}
                          className="text-[11px] font-semibold text-[#1d4ed8] hover:underline disabled:opacity-45 cursor-pointer"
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

      {/* Internal Founder Viability Report Modal */}
      {viabilityReport && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="viability-report-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                  Internal Founder Report · Not Visible to Investors
                </div>
                <h2 id="viability-report-title" className="text-lg font-semibold text-slate-900 mt-0.5">
                  Startup Viability Report — {viabilityReport.corridorLabel}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Generated {viabilityReport.generatedAtIso.slice(0, 10)} using live workspace records &amp; Value Chain planning hypotheses.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close report"
                onClick={() => setViabilityReport(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer no-print"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-sm">
              {/* Verdict Banner */}
              <div
                className={`p-4 rounded-xl border ${
                  viabilityReport.verdict === 'Go — Strong Signals'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : viabilityReport.verdict === 'No-Go / Fix Economics First'
                      ? 'bg-red-50 border-red-200 text-red-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
                  Overall Feasibility Assessment
                </div>
                <div className="text-xl font-semibold mt-0.5">{viabilityReport.verdict}</div>
                <p className="text-xs mt-1 leading-relaxed">{viabilityReport.verdictSummary}</p>
              </div>

              {/* Key Numbers Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Journey Survival</div>
                  <div className="font-mono text-base font-semibold text-[#1d4ed8] tabular-nums mt-0.5">
                    {viabilityReport.cumulativeSurvivalPct}%
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Base Monthly Result</div>
                  <div className="font-mono text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                    {fmtUsd(viabilityReport.operatingResultUsd)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Revenue Exposed</div>
                  <div className="font-mono text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                    {fmtUsd(viabilityReport.monthlyRevenueAtRiskUsd)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500">Break-even Leads</div>
                  <div className="font-mono text-base font-semibold text-slate-900 tabular-nums mt-0.5">
                    {viabilityReport.breakEvenLeads ?? 'N/A'}
                  </div>
                </div>
              </div>

              {/* Strengths & Open Gaps */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-4">
                  <h3 className="font-semibold text-emerald-900 mb-2">Verified Strengths</h3>
                  {viabilityReport.strengths.length === 0 ? (
                    <p className="text-slate-600">No readiness thresholds cleared yet.</p>
                  ) : (
                    <ul className="space-y-1.5 list-disc pl-4 text-slate-700">
                      {viabilityReport.strengths.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="border border-amber-200 bg-amber-50/40 rounded-lg p-4">
                  <h3 className="font-semibold text-amber-900 mb-2">Open Gaps &amp; Blockers</h3>
                  {viabilityReport.gaps.length === 0 ? (
                    <p className="text-slate-600">All minimum launch checks cleared.</p>
                  ) : (
                    <ul className="space-y-1.5 list-disc pl-4 text-slate-700">
                      {viabilityReport.gaps.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Top 5 Weighted Risks */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Top 5 Risks &amp; Ethical Safety Flags ({viabilityReport.ethicalDangerCount} total ethical flags)
                </h3>
                <div className="space-y-2">
                  {viabilityReport.topRisks.map((r, idx) => (
                    <div
                      key={`${r.title}-${idx}`}
                      className={`p-3 rounded-lg border text-xs ${
                        r.isEthicalDanger ? 'bg-red-50/60 border-red-200' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {idx + 1}. {r.title}
                        </span>
                        <span className="font-mono text-[11px] text-slate-700 tabular-nums">
                          {r.effectiveProbabilityPct}% · Impact {r.impactScore}/5
                          {r.isEthicalDanger ? ' · ETHICAL' : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{r.stageTitle}</div>
                      <p className="text-slate-700 mt-1">
                        <span className="font-medium text-slate-900">Mitigation: </span>
                        {r.mitigation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Plan */}
              {viabilityReport.actionPlan.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
                  <h3 className="font-semibold text-slate-900 mb-2">Recommended Founder Next Actions</h3>
                  <ol className="list-decimal pl-4 space-y-1.5 text-slate-700">
                    {viabilityReport.actionPlan.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() =>
                  exportExecutiveBriefHtml({
                    title: `Founder Viability & Pilot Brief — ${viabilityReport.corridorLabel}`,
                    corridorLabel: viabilityReport.corridorLabel,
                    verdict: viabilityReport.verdict,
                    verdictSummary: viabilityReport.verdictSummary,
                    survivalPct: viabilityReport.cumulativeSurvivalPct,
                    operatingResultUsd: viabilityReport.operatingResultUsd,
                    revenueAtRiskUsd: viabilityReport.monthlyRevenueAtRiskUsd,
                    breakEvenLeads: viabilityReport.breakEvenLeads,
                    strengths: viabilityReport.strengths,
                    gaps: viabilityReport.gaps,
                    actionPlan: viabilityReport.actionPlan,
                    topRisks: viabilityReport.topRisks,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Brief (.html)</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
              {isFounder && (
                <button
                  type="button"
                  disabled={savingDraftReport}
                  onClick={() => void saveViabilityDraft()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                >
                  {savingDraftReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Internal Draft</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViabilityReport(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Launch Ethical & Legal Gate Checklist + Patient Companion Travel Checklist */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-5 no-print">
        {/* Pilot Readiness Gates */}
        {(() => {
          const gates = evaluatePilotGates({
            researchEntries,
            providers,
            scorecards: hospitalScorecards,
            risks,
            baseAssumption: assumptions.base,
            manualSignoffs: pilotGateSignoffs,
          });
          const passed = gates.filter((g) => g.verified).length;
          const toggleGate = async (gateId: string) => {
            if (!member || !isFounder) return;
            setSavingGateId(gateId);
            try {
              const next = { ...pilotGateSignoffs, [gateId]: !pilotGateSignoffs[gateId] };
              await saveWorkspaceConfig({ actor: member, configType: 'pilot_gates', payload: next });
            } catch (err) {
              pushToast(formatErrorMessage(err), 'error');
            } finally {
              setSavingGateId(null);
            }
          };
          return (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#1d4ed8]" />
                  <h2 className="text-sm font-semibold text-slate-900">Pre-Launch Ethical &amp; Legal Gate Checklist</h2>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  {passed}/{gates.length} cleared
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Complete every legal, privacy, clinical-safety, and financial gate before onboarding your first live pilot case.
              </p>
              <div className="space-y-2">
                {gates.map((g) => (
                  <div
                    key={g.id}
                    className={`p-2.5 rounded-lg border flex items-start justify-between gap-3 text-xs ${
                      g.verified ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={g.autoVerified || !isFounder || savingGateId === g.id}
                      onClick={() => void toggleGate(g.id)}
                      className="flex items-start gap-2 text-left disabled:cursor-default cursor-pointer min-w-0"
                    >
                      {g.verified ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900">{g.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {g.category} · {g.detail}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate(g.pageId)}
                      className="shrink-0 text-[11px] font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Patient Companion Travel Checklist Builder */}
        {(() => {
          const phases = buildTravelChecklist(summary.corridor.label);
          const copyChecklist = () => {
            const text = [
              `MedTravel Patient & Companion Checklist — ${summary.corridor.label}`,
              ...phases.map((p) => `\n${p.phase}\n${p.items.map((i) => `- [ ] ${i}`).join('\n')}`),
            ].join('\n');
            void navigator.clipboard?.writeText(text).then(
              () => pushToast('Copied travel checklist to clipboard.', 'success'),
              () => pushToast('Could not copy checklist automatically.', 'error')
            );
          };
          return (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Patient &amp; Companion Travel Checklist ({summary.corridor.label})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ready-to-send coordination steps covering visa, transit, recovery, and follow-up.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={copyChecklist}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              </div>
              <div className="space-y-2.5">
                {phases.map((ph) => (
                  <div key={ph.phase} className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                    <div className="text-xs font-semibold text-slate-900 mb-1.5">{ph.phase}</div>
                    <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                      {ph.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </section>
    </div>
  );
}

