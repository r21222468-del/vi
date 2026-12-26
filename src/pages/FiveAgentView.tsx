import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  FolderPlus,
  Layers,
  Play,
  ShieldPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { FIVE_AGENTS, RISK_DOMAINS, TARGET_COUNTRIES } from '../lib/constants';
import { formatErrorMessage, getAuthBearerToken } from '../lib/firebase';
import {
  buildCombinedStressTestSummary,
  buildLiveAgentContext,
  extractActionableLines,
} from '../lib/workspaceInsights';
import {
  reviewAgentAnalysis,
  saveAgentAnalysis,
  saveRiskEntry,
  saveTaskItem,
} from '../services/firestoreService';
import { CommentThread } from '../components/CommentThread';
import { EmptyState, KpiCard, PageHeader, TableScrollShell } from '../components/ui';
import type { AgentAnalysis, AgentKey, TaskPriority } from '../types/models';

type ViewMode = 'single' | 'compare' | 'summary';

interface ActionDraft {
  mode: 'task' | 'risk';
  title: string;
  description: string;
  sourceLabel: string;
  priority: TaskPriority;
  domain: string;
  country: string;
  impact: 'Low' | 'Medium' | 'High';
  likelihood: 'Low' | 'Medium' | 'High';
}

export function FiveAgentView() {
  const { member } = useAuth();
  const {
    assumptions,
    weeklyMetrics,
    researchEntries,
    competitors,
    providers,
    risks,
    agentAnalyses,
    teamMembers,
    canEditResearch,
    isFounder,
    isInvestor,
    serverStatus,
    pushToast,
  } = useWorkspace();

  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [activeAgent, setActiveAgent] = useState<AgentKey>('investor');
  const [compareLeft, setCompareLeft] = useState<AgentKey>('investor');
  const [compareRight, setCompareRight] = useState<AgentKey>('customer');
  const [promptContext, setPromptContext] = useState('');
  const [showContextPreview, setShowContextPreview] = useState(false);
  const [running, setRunning] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [selectedRun, setSelectedRun] = useState<AgentAnalysis | null>(null);
  const [challengeNotes, setChallengeNotes] = useState('');
  const [actionDraft, setActionDraft] = useState<ActionDraft | null>(null);
  const [assigneeUid, setAssigneeUid] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  const liveContext = useMemo(
    () =>
      buildLiveAgentContext({
        assumptions,
        weeklyMetrics,
        researchEntries,
        competitors,
        providers,
        risks,
        isInvestor,
      }),
    [assumptions, weeklyMetrics, researchEntries, competitors, providers, risks, isInvestor]
  );

  const stressSummary = useMemo(
    () => buildCombinedStressTestSummary(agentAnalyses),
    [agentAnalyses]
  );

  const spec = FIVE_AGENTS.find((a) => a.key === activeAgent)!;
  const runsForAgent = [...agentAnalyses]
    .filter((a) => a.agentKey === activeAgent)
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

  const currentRun =
    selectedRun && selectedRun.agentKey === activeAgent ? selectedRun : runsForAgent[0] || null;

  const latestRunFor = (key: AgentKey) =>
    [...agentAnalyses]
      .filter((a) => a.agentKey === key)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))[0] || null;

  const runSingleAgent = async (agentKey: AgentKey, customQuestion: string): Promise<boolean> => {
    if (!member || !canEditResearch) return false;
    const targetSpec = FIVE_AGENTS.find((a) => a.key === agentKey)!;
    const token = await getAuthBearerToken();
    const resp = await fetch('/api/agents/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        agentKey,
        promptContext: customQuestion,
        financialSnapshot: liveContext.financialSnapshot,
        researchSummary: liveContext.researchSummary,
        competitorSummary: liveContext.competitorSummary,
      }),
    });
    const data = (await resp.json()) as {
      error?: string;
      agentTitle?: string;
      analysis?: {
        findings: string;
        evidenceAndCitations: string;
        assumptions: string;
        risks: string;
        recommendation: string;
        founderQuestions: string;
      };
    };
    if (!resp.ok || !data.analysis) {
      pushToast(data.error || `${targetSpec.title} failed.`, 'error');
      return false;
    }

    await saveAgentAnalysis(member, {
      agentKey,
      agentTitle: data.agentTitle || targetSpec.title,
      promptContext: customQuestion,
      findings: data.analysis.findings,
      evidenceAndCitations: data.analysis.evidenceAndCitations,
      assumptions: data.analysis.assumptions,
      risks: data.analysis.risks,
      recommendation: data.analysis.recommendation,
      founderQuestions: data.analysis.founderQuestions,
      founderChallengeNotes: '',
      reviewStatus: 'Draft',
    });
    return true;
  };

  const handleRun = async () => {
    if (!member || !canEditResearch) return;
    setRunning(true);
    try {
      const ok = await runSingleAgent(activeAgent, promptContext);
      if (ok) {
        pushToast(`${spec.title} analysis generated and saved.`, 'success');
        setPromptContext('');
      }
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleRunMissingAgents = async () => {
    if (!member || !canEditResearch || stressSummary.missingAgents.length === 0) return;
    setRunningBatch(true);
    let succeeded = 0;
    try {
      for (const missing of stressSummary.missingAgents) {
        const ok = await runSingleAgent(
          missing.key,
          promptContext || 'Baseline combined stress-test across current workspace evidence.'
        );
        if (ok) succeeded += 1;
      }
      if (succeeded > 0) {
        pushToast(`Completed ${succeeded} missing perspective run${succeeded === 1 ? '' : 's'}.`, 'success');
      }
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setRunningBatch(false);
    }
  };

  const handleReview = async (status: 'Challenged' | 'Approved' | 'Rejected') => {
    if (!member || !isFounder || !currentRun) return;
    try {
      await reviewAgentAnalysis(
        member,
        currentRun,
        status,
        challengeNotes || currentRun.founderChallengeNotes || ''
      );
      pushToast(`Analysis marked as ${status}.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  const openConvertModal = (mode: 'task' | 'risk', line: string, sourceLabel: string) => {
    const cleanTitle = line.slice(0, 140);
    setAssigneeUid(member?.uid || '');
    setActionDraft({
      mode,
      title: cleanTitle,
      description: `Promoted from ${sourceLabel}: ${line}`,
      sourceLabel,
      priority: 'High',
      domain: RISK_DOMAINS[0],
      country: 'United States',
      impact: 'High',
      likelihood: 'Medium',
    });
  };

  const handleSaveActionDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !actionDraft || !canEditResearch || isInvestor) return;
    setSavingAction(true);
    try {
      if (actionDraft.mode === 'task') {
        const assignee = teamMembers.find((tm) => tm.uid === assigneeUid);
        await saveTaskItem(member, {
          title: actionDraft.title,
          description: actionDraft.description,
          assigneeUid: assignee?.uid || member.uid,
          assigneeName: assignee?.displayName || member.displayName,
          priority: actionDraft.priority,
          status: 'Todo',
          dueDate: '',
        });
        pushToast('Created follow-up task in Tasks & Collaboration.', 'success');
      } else {
        await saveRiskEntry(member, {
          title: actionDraft.title,
          domain: actionDraft.domain,
          country: actionDraft.country,
          description: actionDraft.description,
          likelihood: actionDraft.likelihood,
          impact: actionDraft.impact,
          mitigationPlan: '',
          sourceCitation: `Flagged by ${actionDraft.sourceLabel} (requires primary verification)`,
          verificationStatus: 'Unverified',
        });
        pushToast('Added unverified item to Risk & Compliance Register.', 'success');
      }
      setActionDraft(null);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const leftRun = latestRunFor(compareLeft);
  const rightRun = latestRunFor(compareRight);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Five-Agent Investment Validation"
        description="Five analytical AI lenses auto-grounded in your live workspace data. Compare viewpoints, stress-test gaps, and turn findings straight into Tasks or Risks."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-600 whitespace-nowrap">
              {serverStatus.geminiConfigured ? 'Gemini server ready' : 'GEMINI_API_KEY not configured'}
            </span>
          </div>
        }
      />

      {/* Live Auto-Pulled Context Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              Live Project Data Auto-Included in Every Prompt
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span>{liveContext.counts.hasBaseModel ? 'Base model loaded' : 'No base model'}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{liveContext.counts.weeksLogged} actual week(s)</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                {liveContext.counts.validatedResearchCount}/{liveContext.counts.researchCount} research validated
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{liveContext.counts.competitorCount} competitors</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{liveContext.counts.riskCount} risks</span>
              {!isInvestor && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{liveContext.counts.providerCount} hospitals</span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowContextPreview((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {showContextPreview ? 'Hide Prompt Data' : 'Preview Prompt Data'}
            {showContextPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showContextPreview && (
          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] font-mono text-slate-700">
            <div className="bg-slate-50 rounded-md p-3 whitespace-pre-wrap max-h-40 overflow-y-auto">
              <div className="font-sans font-semibold text-slate-800 mb-1">Financials &amp; Actuals</div>
              {liveContext.financialSnapshot}
            </div>
            <div className="bg-slate-50 rounded-md p-3 whitespace-pre-wrap max-h-40 overflow-y-auto">
              <div className="font-sans font-semibold text-slate-800 mb-1">Research &amp; Risks</div>
              {liveContext.researchSummary || 'No research entries logged yet.'}
            </div>
            <div className="bg-slate-50 rounded-md p-3 whitespace-pre-wrap max-h-40 overflow-y-auto">
              <div className="font-sans font-semibold text-slate-800 mb-1">Competitors</div>
              {liveContext.competitorSummary || 'No competitor profiles logged yet.'}
            </div>
          </div>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md" role="tablist" aria-label="Five-Agent view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'single'}
            onClick={() => setViewMode('single')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
              viewMode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Play className="w-3.5 h-3.5" /> Single Perspective
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'compare'}
            onClick={() => setViewMode('compare')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
              viewMode === 'compare' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" /> Compare Side-by-Side
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'summary'}
            onClick={() => setViewMode('summary')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
              viewMode === 'summary' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Combined Stress-Test ({stressSummary.coveredAgents}/5)
          </button>
        </div>

        {canEditResearch && stressSummary.missingAgents.length > 0 && (
          <button
            type="button"
            disabled={runningBatch || !serverStatus.geminiConfigured}
            onClick={() => void handleRunMissingAgents()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0f1b2e] rounded-md hover:bg-[#16253e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {runningBatch
              ? 'Running missing agents...'
              : `Run ${stressSummary.missingAgents.length} Missing Perspective${stressSummary.missingAgents.length === 1 ? '' : 's'}`}
          </button>
        )}
      </div>

      {/* Mode 1: Single Perspective */}
      {viewMode === 'single' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {FIVE_AGENTS.map((a, idx) => {
              const active = activeAgent === a.key;
              const count = agentAnalyses.filter((r) => r.agentKey === a.key).length;
              return (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => {
                    setActiveAgent(a.key);
                    setSelectedRun(null);
                  }}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0f1b2e] text-white border-[#0f1b2e]'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className={`text-[11px] font-mono tabular-nums ${active ? 'text-blue-200' : 'text-slate-500'}`}>
                    0{idx + 1} · {count} run{count === 1 ? '' : 's'}
                  </div>
                  <div className="mt-1 text-xs font-semibold leading-snug">{a.title}</div>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{spec.title}</h2>
                <p className="text-xs text-slate-600 mt-0.5">{spec.subtitle}</p>
              </div>
              <div className="text-xs text-slate-500">{spec.focusAreas.join(' · ')}</div>
            </div>

            {canEditResearch && (
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  aria-label="Analysis focus question"
                  value={promptContext}
                  onChange={(e) => setPromptContext(e.target.value)}
                  maxLength={1500}
                  placeholder="Optional focus question (e.g., Stress-test US orthopedic patients vs domestic insurance deductibles)"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleRun()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  {running ? 'Running analysis...' : 'Run Perspective'}
                </button>
              </div>
            )}
          </div>

          {!currentRun ? (
            <EmptyState
              title={`No ${spec.title} runs saved yet`}
              description="Run this perspective to synthesize your real financial assumptions, weekly actuals, validated research, and competitor benchmarks into a 6-part validation memo."
              actionLabel={canEditResearch ? 'Run Perspective' : undefined}
              onAction={canEditResearch ? () => void handleRun() : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-3 space-y-2">
                <h3 className="text-xs font-semibold text-slate-600 px-1">Saved Runs ({runsForAgent.length})</h3>
                {runsForAgent.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRun(r);
                      setChallengeNotes(r.founderChallengeNotes || '');
                    }}
                    className={`w-full text-left p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                      currentRun.id === r.id
                        ? 'bg-white border-[#1d4ed8]'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-semibold text-slate-900">{r.reviewStatus}</div>
                    <div className="text-slate-500 mt-0.5 truncate">{r.createdByName}</div>
                    <div className="text-slate-400 mt-0.5 font-mono text-[11px]">
                      {r.createdAt?.toDate ? r.createdAt.toDate().toLocaleString() : 'Saving...'}
                    </div>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-9 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{currentRun.agentTitle}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Status: <span className="font-medium text-slate-800">{currentRun.reviewStatus}</span> · Run by {currentRun.createdByName}
                    </div>
                  </div>
                  {isFounder && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleReview('Approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReview('Challenged')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded hover:bg-amber-200 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" /> Challenge
                      </button>
                    </div>
                  )}
                </div>

                {(
                  [
                    ['1. Findings', currentRun.findings, false],
                    ['2. Evidence & Citations', currentRun.evidenceAndCitations, false],
                    ['3. Assumptions', currentRun.assumptions, false],
                    ['4. Risks', currentRun.risks, true],
                    ['5. Recommendation', currentRun.recommendation, true],
                    ['6. Questions for Founders', currentRun.founderQuestions, true],
                  ] as const
                ).map(([heading, content, actionable]) => {
                  const lines = actionable ? extractActionableLines(content, 4) : [];
                  return (
                    <div key={heading} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-slate-700">{heading}</h4>
                        {actionable && canEditResearch && !isInvestor && lines.length > 0 && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openConvertModal('task', lines[0], currentRun.agentTitle)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                            >
                              <FolderPlus className="w-3 h-3" /> Add top item as Task
                            </button>
                            <button
                              type="button"
                              onClick={() => openConvertModal('risk', lines[0], currentRun.agentTitle)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 hover:underline cursor-pointer"
                            >
                              <ShieldPlus className="w-3 h-3" /> Add as Risk
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{content}</p>
                    </div>
                  );
                })}

                {isFounder && (
                  <div className="pt-4 border-t border-slate-200">
                    <label htmlFor="challenge-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                      Founder challenge / review notes
                    </label>
                    <textarea
                      id="challenge-notes"
                      rows={2}
                      value={challengeNotes}
                      onChange={(e) => setChallengeNotes(e.target.value)}
                      placeholder="Record counter-evidence, rejected assumptions, or follow-up validation requirements."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                )}

                <CommentThread targetType="agent" targetId={currentRun.id} />
              </div>
            </div>
          )}
        </>
      )}

      {/* Mode 2: Side-by-Side Comparison */}
      {viewMode === 'compare' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="compare-left" className="block text-xs font-medium text-slate-600 mb-1">
                Left Perspective
              </label>
              <select
                id="compare-left"
                value={compareLeft}
                onChange={(e) => setCompareLeft(e.target.value as AgentKey)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {FIVE_AGENTS.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.title} ({latestRunFor(a.key) ? 'Saved' : 'No run yet'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="compare-right" className="block text-xs font-medium text-slate-600 mb-1">
                Right Perspective
              </label>
              <select
                id="compare-right"
                value={compareRight}
                onChange={(e) => setCompareRight(e.target.value as AgentKey)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {FIVE_AGENTS.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.title} ({latestRunFor(a.key) ? 'Saved' : 'No run yet'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {[
              { key: compareLeft, run: leftRun },
              { key: compareRight, run: rightRun },
            ].map((side, idx) => {
              const s = FIVE_AGENTS.find((a) => a.key === side.key)!;
              return (
                <div key={`${side.key}-${idx}`} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                  <div className="pb-3 border-b border-slate-100 flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{s.title}</h3>
                    <span className="text-xs text-slate-500">
                      {side.run ? side.run.reviewStatus : 'No run saved'}
                    </span>
                  </div>
                  {!side.run ? (
                    <EmptyState
                      title={`No saved ${s.title} memo`}
                      description="Run this perspective in Single Perspective mode to compare it side-by-side."
                      actionLabel="Switch to Single View"
                      onAction={() => {
                        setActiveAgent(side.key);
                        setViewMode('single');
                      }}
                    />
                  ) : (
                    <div className="space-y-4 text-xs text-slate-700 leading-relaxed">
                      <div>
                        <div className="font-semibold text-slate-900 mb-1">Key Findings</div>
                        <p className="whitespace-pre-wrap">{side.run.findings}</p>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 mb-1">Risks</div>
                        <p className="whitespace-pre-wrap">{side.run.risks}</p>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 mb-1">Recommendation</div>
                        <p className="whitespace-pre-wrap">{side.run.recommendation}</p>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 mb-1">Open Questions</div>
                        <p className="whitespace-pre-wrap">{side.run.founderQuestions}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mode 3: Combined Stress-Test Summary */}
      {viewMode === 'summary' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              label="Perspectives Covered"
              value={`${stressSummary.coveredAgents} / ${stressSummary.totalAgents}`}
              sub={
                stressSummary.missingAgents.length === 0
                  ? 'All five viewpoints recorded'
                  : `${stressSummary.missingAgents.length} remaining`
              }
              tone={stressSummary.coveredAgents === 5 ? 'actual' : 'warning'}
              metaLabel="Coverage"
            />
            <KpiCard
              label="Total Saved Runs"
              value={String(stressSummary.totalRuns)}
              sub="Historical memos stored"
            />
            <KpiCard
              label="Approved Memos"
              value={String(stressSummary.statusCounts.Approved)}
              sub={`${stressSummary.statusCounts.Draft} draft · ${stressSummary.statusCounts.Challenged} challenged`}
              tone="actual"
              metaLabel="Reviewed"
            />
            <KpiCard
              label="Flagged Risk Lines"
              value={String(stressSummary.topRisks.length)}
              sub="Extracted from latest runs"
              tone={stressSummary.topRisks.length > 0 ? 'warning' : 'neutral'}
              metaLabel="Open"
            />
          </div>

          <TableScrollShell>
            <table className="w-full text-sm border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="py-3 px-4 text-left font-medium">Perspective</th>
                  <th className="py-3 px-3 text-left font-medium">Status</th>
                  <th className="py-3 px-3 text-left font-medium">Latest Recommendation</th>
                  <th className="py-3 px-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {stressSummary.latestByAgent.map((entry) => (
                  <tr key={entry.key} className="border-b border-slate-100 hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">{entry.title}</td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {entry.run ? entry.run.reviewStatus : 'Not run yet'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 max-w-md">
                      {entry.run ? entry.run.recommendation.slice(0, 200) : 'No recommendation generated yet.'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAgent(entry.key);
                          setSelectedRun(entry.run);
                          setViewMode('single');
                        }}
                        className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                      >
                        {entry.run ? 'Open Memo' : 'Run Now'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScrollShell>

          {stressSummary.topRisks.length === 0 ? (
            <EmptyState
              title="No combined risk signals yet"
              description="Run one or more perspectives above to aggregate cross-agent risks and founder questions into a single stress-test checklist."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Aggregated Cross-Agent Risks</h3>
                <div className="divide-y divide-slate-100">
                  {stressSummary.topRisks.map((item, idx) => (
                    <div key={`${item.agentTitle}-${idx}`} className="py-2.5 flex flex-col gap-1.5">
                      <div className="text-xs text-slate-800 leading-relaxed">{item.risk}</div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{item.agentTitle} · {item.status}</span>
                        {canEditResearch && !isInvestor && (
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => openConvertModal('risk', item.risk, item.agentTitle)}
                              className="text-amber-800 font-medium hover:underline cursor-pointer"
                            >
                              Track as Risk
                            </button>
                            <button
                              type="button"
                              onClick={() => openConvertModal('task', item.risk, item.agentTitle)}
                              className="text-[#1d4ed8] font-medium hover:underline cursor-pointer"
                            >
                              Create Task
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Top Founder Questions Across Agents</h3>
                <div className="divide-y divide-slate-100">
                  {stressSummary.openQuestions.map((item, idx) => (
                    <div key={`${item.agentTitle}-q-${idx}`} className="py-2.5 flex flex-col gap-1.5">
                      <div className="text-xs text-slate-800 leading-relaxed">{item.question}</div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{item.agentTitle}</span>
                        {canEditResearch && !isInvestor && (
                          <button
                            type="button"
                            onClick={() => openConvertModal('task', item.question, item.agentTitle)}
                            className="text-[#1d4ed8] font-medium hover:underline cursor-pointer"
                          >
                            Assign as Task
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Promote Finding -> Task / Risk Modal */}
      {actionDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="promote-dialog-title"
        >
          <form
            onSubmit={handleSaveActionDraft}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="promote-dialog-title" className="text-base font-semibold text-slate-900">
                  {actionDraft.mode === 'task' ? 'Create Follow-Up Task' : 'Track in Risk & Compliance Register'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Source: {actionDraft.sourceLabel}</p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setActionDraft(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label htmlFor="promote-title" className="block text-xs font-medium text-slate-700 mb-1">
                Title
              </label>
              <input
                id="promote-title"
                required
                value={actionDraft.title}
                onChange={(e) => setActionDraft({ ...actionDraft, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="promote-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Details
              </label>
              <textarea
                id="promote-desc"
                rows={3}
                value={actionDraft.description}
                onChange={(e) => setActionDraft({ ...actionDraft, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            {actionDraft.mode === 'task' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="promote-priority" className="block text-xs font-medium text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    id="promote-priority"
                    value={actionDraft.priority}
                    onChange={(e) => setActionDraft({ ...actionDraft, priority: e.target.value as TaskPriority })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="promote-assignee" className="block text-xs font-medium text-slate-700 mb-1">
                    Assignee
                  </label>
                  <select
                    id="promote-assignee"
                    value={assigneeUid}
                    onChange={(e) => setAssigneeUid(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {teamMembers
                      .filter((tm) => tm.role !== 'investor' && tm.status === 'active')
                      .map((tm) => (
                        <option key={tm.uid} value={tm.uid}>
                          {tm.displayName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="promote-domain" className="block text-xs font-medium text-slate-700 mb-1">
                    Domain
                  </label>
                  <select
                    id="promote-domain"
                    value={actionDraft.domain}
                    onChange={(e) => setActionDraft({ ...actionDraft, domain: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {RISK_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="promote-country" className="block text-xs font-medium text-slate-700 mb-1">
                    Country
                  </label>
                  <select
                    id="promote-country"
                    value={actionDraft.country}
                    onChange={(e) => setActionDraft({ ...actionDraft, country: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {TARGET_COUNTRIES.filter((c) => c !== 'All Markets').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="promote-likelihood" className="block text-xs font-medium text-slate-700 mb-1">
                    Likelihood
                  </label>
                  <select
                    id="promote-likelihood"
                    value={actionDraft.likelihood}
                    onChange={(e) =>
                      setActionDraft({ ...actionDraft, likelihood: e.target.value as 'Low' | 'Medium' | 'High' })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="promote-impact" className="block text-xs font-medium text-slate-700 mb-1">
                    Impact
                  </label>
                  <select
                    id="promote-impact"
                    value={actionDraft.impact}
                    onChange={(e) =>
                      setActionDraft({ ...actionDraft, impact: e.target.value as 'Low' | 'Medium' | 'High' })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionDraft(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAction}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {savingAction
                  ? 'Saving...'
                  : actionDraft.mode === 'task'
                    ? 'Save Task'
                    : 'Save to Risk Register'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
