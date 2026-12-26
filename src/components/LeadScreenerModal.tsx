import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { TREATMENT_CATEGORIES } from '../lib/constants';
import { screenPatientLead, type LeadScreenerInput } from '../lib/pilotTools';
import { BUDGET_THRESHOLD_PRESETS } from '../lib/selectionTools';

export function LeadScreenerModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { providers, hospitalScorecards } = useWorkspace();
  const [input, setInput] = useState<LeadScreenerInput>({
    corridor: 'United States',
    specialty: 'Orthopedics & Joint Replacement',
    budgetReadiness: 'unknown',
    visaStatus: 'needs_e_visa',
    urgency: 'elective_planned',
    companionAvailable: true,
  });

  const result = useMemo(
    () => screenPatientLead(input, providers, hospitalScorecards),
    [input, providers, hospitalScorecards]
  );

  if (!open) return null;

  const tierCls =
    result.tier === 'Green — Ready to Quote'
      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
      : result.tier === 'Red — Stop / Refer Locally'
        ? 'bg-red-50 border-red-300 text-red-950'
        : 'bg-amber-50 border-amber-300 text-amber-950';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screener-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
        <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              No-PHI Intake Qualification · Zero Patient Data Saved
            </div>
            <h2 id="screener-modal-title" className="text-lg font-semibold text-slate-900 mt-0.5">
              Lead Financial &amp; Safety Screener
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Runs locally in your browser. Never enter names, contact info, or medical records.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close screener"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block font-medium text-slate-700 mb-1">Source Corridor</span>
              <select
                value={input.corridor}
                onChange={(e) => setInput((p) => ({ ...p, corridor: e.target.value }))}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
              >
                {BUDGET_THRESHOLD_PRESETS.map((p) => (
                  <option key={p.corridor} value={p.corridor}>
                    {p.corridor} (Min ~${p.minOutOfPocketUsd.toLocaleString()})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-medium text-slate-700 mb-1">Specialty</span>
              <select
                value={input.specialty}
                onChange={(e) => setInput((p) => ({ ...p, specialty: e.target.value }))}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
              >
                <option value="all">Any Specialty</option>
                {TREATMENT_CATEGORIES.filter((c) => c !== 'All Specialties').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-medium text-slate-700 mb-1">Trip Budget Readiness</span>
              <select
                value={input.budgetReadiness}
                onChange={(e) =>
                  setInput((p) => ({
                    ...p,
                    budgetReadiness: e.target.value as LeadScreenerInput['budgetReadiness'],
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
              >
                <option value="ready_cash">Ready — Liquid cash / pre-approved funds</option>
                <option value="financing_needed">Gap — Needs financing before booking</option>
                <option value="under_budget">Under estimated corridor trip floor</option>
                <option value="unknown">Not yet confirmed</option>
              </select>
            </label>

            <label className="block">
              <span className="block font-medium text-slate-700 mb-1">Passport &amp; Visa Status</span>
              <select
                value={input.visaStatus}
                onChange={(e) =>
                  setInput((p) => ({
                    ...p,
                    visaStatus: e.target.value as LeadScreenerInput['visaStatus'],
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
              >
                <option value="valid_passport_ready">Valid passport &amp; eligible</option>
                <option value="needs_e_visa">Needs Indian e-Medical Visa letter</option>
                <option value="unclear">Unclear / needs check</option>
              </select>
            </label>

            <label className="block">
              <span className="block font-medium text-slate-700 mb-1">Medical Urgency Safety Check</span>
              <select
                value={input.urgency}
                onChange={(e) =>
                  setInput((p) => ({
                    ...p,
                    urgency: e.target.value as LeadScreenerInput['urgency'],
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
              >
                <option value="elective_planned">Elective / planned, stable for travel</option>
                <option value="urgent_red_flag">Urgent / emergency / unstable symptoms</option>
              </select>
            </label>

            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={input.companionAvailable}
                onChange={(e) => setInput((p) => ({ ...p, companionAvailable: e.target.checked }))}
                className="accent-[#1d4ed8]"
              />
              <span className="font-medium text-slate-700">Travel companion available for recovery</span>
            </label>
          </div>

          {/* Qualification Outcome Banner */}
          <div className={`p-4 rounded-xl border space-y-2 ${tierCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-semibold text-sm">
                {result.ethicalStop ? (
                  <ShieldAlert className="w-4 h-4 text-red-700" />
                ) : result.tier.startsWith('Green') ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                )}
                <span>{result.tier}</span>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums">
                Score: {result.score}/100
              </span>
            </div>

            {result.reasons.length > 0 && (
              <ul className="list-disc pl-4 space-y-1">
                {result.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}

            {result.nextActions.length > 0 && (
              <div className="pt-2 border-t border-black/10">
                <div className="font-semibold uppercase tracking-wider text-[10px] mb-1">
                  Recommended Next Steps
                </div>
                <ol className="list-decimal pl-4 space-y-1">
                  {result.nextActions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          {/* Matched Shortlisted Hospitals */}
          {!result.ethicalStop && (
            <div>
              <h3 className="font-semibold text-slate-900 mb-2">
                Top Matching Hospitals (from Step 3 Scorecard)
              </h3>
              {result.recommendedHospitals.length === 0 ? (
                <p className="text-slate-500">
                  No active hospitals match this specialty yet. Add and score partner hospitals in Step 3.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {result.recommendedHospitals.map((h) => (
                    <div key={h.providerId} className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                      <div className="font-semibold text-slate-900 truncate">{h.name}</div>
                      <div className="text-[11px] text-slate-500">{h.city}</div>
                      <div className="mt-1 font-mono text-[11px] font-semibold text-[#1d4ed8]">
                        {h.score > 0 ? `${h.score}/100 · ${h.tier}` : 'Unrated'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
