import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  computeVerificationMilestones,
  evaluateEmployeeWorkflow,
  getStepForPage,
} from '../lib/workflow';
import type { NavPageId } from '../types/models';

export function StepGuideBar({
  pageId,
  onNavigate,
}: {
  pageId: NavPageId;
  onNavigate: (page: NavPageId) => void;
}) {
  const { researchEntries, competitors, providers, assumptions, weeklyMetrics, isInvestor } = useWorkspace();

  if (isInvestor) return null;

  const data = {
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
  };

  const summary = evaluateEmployeeWorkflow(data);
  const milestones = computeVerificationMilestones(data);
  const researchMilestones = milestones.filter((m) => m.group === 'research');
  const financialMilestones = milestones.filter((m) => m.group === 'financial');
  const verifiedTotal = milestones.filter((m) => m.verified).length;

  const step = getStepForPage(summary, pageId);
  if (!step) return null;

  const isComplete = step.status === 'complete';

  return (
    <section
      aria-label={`Guided step ${step.stepNumber} checklist`}
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 mb-6 no-print"
    >
      {/* Top horizontal step indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-2 overflow-x-auto">
          {summary.steps.map((s) => {
            const active = s.pageId === pageId;
            const done = s.status === 'complete';
            return (
              <button
                key={s.pageId}
                type="button"
                onClick={() => onNavigate(s.pageId)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0b1528] text-white'
                    : done
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {done ? (
                  <BadgeCheck className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`} />
                ) : (
                  <span className="font-mono text-[11px]">{s.stepNumber}.</span>
                )}
                <span>{s.shortTitle}</span>
                {!done && s.completedChecks > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1 py-0.2 rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {s.completedChecks}/{s.totalChecks}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onNavigate('hub')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap bg-blue-50 text-[#1d4ed8] border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>Visual Hub</span>
          </button>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border ${
            isComplete
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {isComplete ? (
            <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          )}
          <span>{isComplete ? 'Step Verified' : `${step.completedChecks} of ${step.totalChecks} checks done`}</span>
        </span>
      </div>

      {/* Plain-English explanation + live checks */}
      <div className="pt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
            Step {step.stepNumber} of {summary.totalSteps}
          </div>
          <h2 className="mt-0.5 text-base font-semibold text-slate-900">{step.title}</h2>
          <p className="mt-1 text-sm text-slate-600 leading-relaxed">{step.purpose}</p>
          <p className="mt-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Tip:</span> {step.employeeTip}
          </p>
        </div>

        <div className="lg:col-span-7 space-y-2">
          {step.checks.map((check) => (
            <div
              key={check.id}
              className={`flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg border text-xs ${
                check.passed
                  ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {check.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-medium">{check.label}</div>
                  {!check.passed && <div className="text-slate-500 mt-0.5">{check.hint}</div>}
                </div>
              </div>

              <span
                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
                  check.passed
                    ? 'bg-white text-emerald-700 border-emerald-300'
                    : 'bg-white text-slate-500 border-slate-200'
                }`}
              >
                {check.passed ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span>Verified</span>
                  </>
                ) : (
                  <span>Pending</span>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Cross-Workflow Verification Check Badges (Research & Financial Setup) */}
      <div className="mt-4 pt-3.5 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1d4ed8]" />
            <span>Verification Milestones</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {verifiedTotal}/{milestones.length} milestones verified
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Research Milestones */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Research:</span>
            {researchMilestones.map((ms) => (
              <button
                key={ms.id}
                type="button"
                title={ms.detail}
                onClick={() => onNavigate(ms.pageId)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  ms.verified
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {ms.verified ? (
                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Circle className="w-3 h-3 text-slate-400 shrink-0" />
                )}
                <span>{ms.label}</span>
              </button>
            ))}
          </div>

          {/* Financial Milestones */}
          <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Financial:</span>
            {financialMilestones.map((ms) => (
              <button
                key={ms.id}
                type="button"
                title={ms.detail}
                onClick={() => onNavigate(ms.pageId)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  ms.verified
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {ms.verified ? (
                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Circle className="w-3 h-3 text-slate-400 shrink-0" />
                )}
                <span>{ms.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Navigation bar */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onNavigate(step.prevPageId || 'hub')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{step.prevPageId === 'hub' ? 'Back to Visual Hub' : 'Previous step'}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(step.nextPageId)}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white rounded-md transition-colors cursor-pointer ${
            isComplete ? 'bg-[#059669] hover:bg-emerald-700' : 'bg-[#1d4ed8] hover:bg-blue-800'
          }`}
        >
          <span>{step.nextLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
}
