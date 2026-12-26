import React from 'react';
import { CheckCircle2, AlertTriangle, X, Loader2, ShieldCheck } from 'lucide-react';
import type { DecisionEvaluationResult, ResearchEntry } from '../types/models';

function ProbabilityRow({ label, probability, hint }: { label: string; probability: number; hint: string }) {
  const pct = Math.round(probability * 100);
  const ok = pct >= 70;
  return (
    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          {ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>{label}</span>
        </div>
        <span className={`font-mono text-xs font-semibold tabular-nums ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>
          {pct}% yes
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${ok ? 'bg-emerald-600' : 'bg-amber-500'}`}
          style={{ width: `${Math.max(4, pct)}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-slate-600">{hint}</p>
    </div>
  );
}

export function QualityCheckModal({
  open,
  entry,
  loading,
  error,
  result,
  onClose,
  onApplyRecommendation,
}: {
  open: boolean;
  entry: ResearchEntry | null;
  loading: boolean;
  error: string | null;
  result: DecisionEvaluationResult | null;
  onClose: () => void;
  onApplyRecommendation?: (categoryLabel: string, markValidated: boolean) => void;
}) {
  if (!open || !entry) return null;

  const canValidate =
    result &&
    result.hasCitation.probability >= 0.7 &&
    result.isPhiFree.probability >= 0.8 &&
    result.evidenceQuality.score >= 2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quality-check-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#1d4ed8]">
              <ShieldCheck className="w-4 h-4" />
              <span>Automated Quality Check</span>
            </div>
            <h2 id="quality-check-title" className="mt-1 text-base font-semibold text-slate-900">
              {entry.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close quality check"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-4 space-y-4">
          {loading && (
            <div className="py-10 flex flex-col items-center justify-center text-sm text-slate-600 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#1d4ed8]" />
              <span>Scoring citations, privacy safety, category, and evidence strength...</span>
            </div>
          )}

          {!loading && error && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
              {error}
            </div>
          )}

          {!loading && !error && result && (
            <>
              <div className="grid grid-cols-1 gap-2.5">
                <ProbabilityRow
                  label="Has a verifiable citation or source link"
                  probability={result.hasCitation.probability}
                  hint="Make sure a public https:// link or official publication is saved."
                />
                <ProbabilityRow
                  label="Free of patient-identifiable health data (PHI)"
                  probability={result.isPhiFree.probability}
                  hint="Never paste patient names, birthdays, records, or personal diagnoses."
                />
                <ProbabilityRow
                  label="Ready for investor memo review"
                  probability={result.isInvestorReady.probability}
                  hint="Objective business facts with clear backing score highest."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Suggested Category
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-900">
                    {result.suggestedCategory.label}
                  </div>
                  <div className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                    Confidence: {Math.round(result.suggestedCategory.confidence * 100)}%
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Evidence Quality Score
                  </div>
                  <div className="mt-1 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
                    {result.evidenceQuality.score.toFixed(1)}
                    <span className="text-sm text-slate-400 font-normal"> / {result.evidenceQuality.maxScore}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 leading-snug">
                    {result.evidenceQuality.topLabel}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
          {result && onApplyRecommendation && (
            <>
              <button
                type="button"
                onClick={() => onApplyRecommendation(result.suggestedCategory.label, false)}
                className="px-4 py-2 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
              >
                Apply suggested category
              </button>
              <button
                type="button"
                disabled={!canValidate}
                onClick={() => onApplyRecommendation(result.suggestedCategory.label, true)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#059669] rounded-md hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                title={canValidate ? 'Mark entry as Validated' : 'Add a stronger citation and remove any sensitive details before validating'}
              >
                Apply &amp; Mark Validated
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
