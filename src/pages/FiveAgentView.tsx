import React, { useState } from 'react';
import { Play, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { FIVE_AGENTS } from '../lib/constants';
import { calculateFinancialModel, formatCurrency } from '../lib/financialModel';
import { formatErrorMessage, getAuthBearerToken } from '../lib/firebase';
import { reviewAgentAnalysis, saveAgentAnalysis } from '../services/firestoreService';
import { CommentThread } from '../components/CommentThread';
import { EmptyState, PageHeader } from '../components/ui';
import type { AgentAnalysis, AgentKey } from '../types/models';

export function FiveAgentView() {
  const { member } = useAuth();
  const {
    assumptions,
    researchEntries,
    competitors,
    agentAnalyses,
    canEditResearch,
    isFounder,
    serverStatus,
    pushToast,
  } = useWorkspace();

  const [activeAgent, setActiveAgent] = useState<AgentKey>('investor');
  const [promptContext, setPromptContext] = useState('');
  const [running, setRunning] = useState(false);
  const [selectedRun, setSelectedRun] = useState<AgentAnalysis | null>(null);
  const [challengeNotes, setChallengeNotes] = useState('');

  const spec = FIVE_AGENTS.find((a) => a.key === activeAgent)!;
  const runsForAgent = [...agentAnalyses]
    .filter((a) => a.agentKey === activeAgent)
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

  const currentRun = selectedRun && selectedRun.agentKey === activeAgent ? selectedRun : runsForAgent[0] || null;

  const handleRun = async () => {
    if (!member || !canEditResearch) return;
    setRunning(true);
    try {
      const token = await getAuthBearerToken();
      const base = assumptions.base;
      const calc = base ? calculateFinancialModel(base) : null;
      const financialSnapshot = base && calc
        ? `Leads/mo: ${base.qualifiedLeadsPerMonth}, Conv: ${base.bookingConversionPct}%, Completion: ${base.treatmentCompletionPct}%, Fee: $${base.coordinationFeeUsd}, Variable Cost: $${base.directVariableCostUsd}, CPL: $${base.marketingCostPerLeadUsd}, Overhead: $${base.fixedOverheadPerMonthUsd}, Projected Monthly Rev: ${formatCurrency(calc.grossRevenue)}, Operating Result: ${formatCurrency(calc.operatingResult)}, Break-even: ${calc.breakEvenLeads ?? 'Not viable'}`
        : 'No financial assumptions entered yet.';

      const researchSummary = researchEntries
        .slice(0, 12)
        .map((r) => `- [${r.reviewStatus}] ${r.title} (${r.country}, ${r.confidenceRating}): ${(r.findings || r.description || '').slice(0, 200)}`)
        .join('\n');

      const competitorSummary = competitors
        .slice(0, 10)
        .map((c) => `- ${c.companyName} | Funding: ${c.publicFunding || 'Not publicly disclosed'} | Revenue: ${c.publicRevenue || 'Not publicly disclosed'} | Model: ${c.businessModel || 'Not specified'}`)
        .join('\n');

      const resp = await fetch('/api/agents/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agentKey: activeAgent,
          promptContext,
          financialSnapshot,
          researchSummary,
          competitorSummary,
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
        pushToast(data.error || 'Analysis failed.', 'error');
        return;
      }

      await saveAgentAnalysis(member, {
        agentKey: activeAgent,
        agentTitle: data.agentTitle || spec.title,
        promptContext,
        findings: data.analysis.findings,
        evidenceAndCitations: data.analysis.evidenceAndCitations,
        assumptions: data.analysis.assumptions,
        risks: data.analysis.risks,
        recommendation: data.analysis.recommendation,
        founderQuestions: data.analysis.founderQuestions,
        founderChallengeNotes: '',
        reviewStatus: 'Draft',
      });
      pushToast(`${spec.title} analysis generated and saved.`, 'success');
      setPromptContext('');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleReview = async (status: 'Challenged' | 'Approved' | 'Rejected') => {
    if (!member || !isFounder || !currentRun) return;
    try {
      await reviewAgentAnalysis(member, currentRun, status, challengeNotes || currentRun.founderChallengeNotes || '');
      pushToast(`Analysis marked as ${status}.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Five-Agent Investment Validation"
        description="Five distinct analytical AI perspectives powered by server-side Gemini. These represent structured viewpoints—not independent human researchers."
        actions={
          <span className="text-xs font-medium text-slate-600">
            {serverStatus.geminiConfigured ? 'Gemini server route ready' : 'GEMINI_API_KEY not configured'}
          </span>
        }
      />

      {/* Perspective Tabs */}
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
              <div className={`text-[11px] font-mono ${active ? 'text-blue-300' : 'text-slate-500'}`}>
                Perspective 0{idx + 1} · {count} runs
              </div>
              <div className="mt-1 text-xs font-semibold leading-snug">{a.title}</div>
            </button>
          );
        })}
      </div>

      {/* Runner Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{spec.title}</h2>
            <p className="text-xs text-slate-600 mt-0.5">{spec.subtitle}</p>
          </div>
          <div className="text-xs text-slate-500">Focus: {spec.focusAreas.join(' · ')}</div>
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
          description="Click Run Perspective above to synthesize your real financial assumptions, research entries, and competitor records into a 6-part validation memo."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* History List */}
          <div className="lg:col-span-3 space-y-2">
            <h3 className="text-xs font-semibold text-slate-600 px-1">Saved Runs</h3>
            {runsForAgent.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedRun(r);
                  setChallengeNotes(r.founderChallengeNotes || '');
                }}
                className={`w-full text-left p-3 rounded-lg border text-xs cursor-pointer ${
                  currentRun.id === r.id
                    ? 'bg-white border-[#1d4ed8]'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="font-semibold text-slate-900">{r.reviewStatus}</div>
                <div className="text-slate-500 mt-0.5 truncate">{r.createdByName}</div>
                <div className="text-slate-400 mt-0.5">
                  {r.createdAt?.toDate ? r.createdAt.toDate().toLocaleString() : 'Saving...'}
                </div>
              </button>
            ))}
          </div>

          {/* 6-Part Output */}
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
                ['1. Findings', currentRun.findings],
                ['2. Evidence & Citations', currentRun.evidenceAndCitations],
                ['3. Assumptions', currentRun.assumptions],
                ['4. Risks', currentRun.risks],
                ['5. Recommendation', currentRun.recommendation],
                ['6. Questions for Founders', currentRun.founderQuestions],
              ] as const
            ).map(([heading, content]) => (
              <div key={heading}>
                <h4 className="text-xs font-semibold text-slate-700">{heading}</h4>
                <p className="mt-1.5 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{content}</p>
              </div>
            ))}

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
    </div>
  );
}
