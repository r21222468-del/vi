import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Compass } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { evaluateEmployeeWorkflow, getStepForPage } from '../lib/workflow';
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

  const summary = evaluateEmployeeWorkflow({
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
  });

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
                      ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {done ? (
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`} />
                ) : (
                  <span className="font-mono text-[11px]">{s.stepNumber}.</span>
                )}
                <span>{s.shortTitle}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onNavigate('hub')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap bg-blue-50 text-[#1d4ed8] hover:bg-blue-100 transition-colors cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>Visual Hub</span>
          </button>
        </div>

        <span
          className={`text-xs font-medium px-2.5 py-1 rounded ${
            isComplete ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
          }`}
        >
          {isComplete ? 'Step validated' : `${step.completedChecks} of ${step.totalChecks} checks done`}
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
              className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs ${
                check.passed
                  ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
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
          ))}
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
