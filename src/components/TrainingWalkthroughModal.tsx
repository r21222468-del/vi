import React, { useState } from 'react';
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, ShieldAlert, X } from 'lucide-react';
import type { NavPageId } from '../types/models';

const LESSONS: Array<{
  title: string;
  tag: string;
  summary: string;
  rules: string[];
  targetPage: NavPageId;
  targetLabel: string;
}> = [
  {
    title: '1. Zero-PHI Safety Rule (Read First)',
    tag: 'Compliance',
    summary: 'MedTravel Intelligence is strictly a business research and validation workspace — never a medical record system.',
    rules: [
      'Never type patient names, passport numbers, diagnoses, lab results, or medical images anywhere.',
      'Use the No-PHI Lead Screener in memory only — urgent or unstable patients must stop immediately and seek local emergency care.',
      'Legal notes and draft templates must always be reviewed by qualified counsel before live use.',
    ],
    targetPage: 'risk',
    targetLabel: 'Inspect Risk & Compliance',
  },
  {
    title: '2. Evidence-First Market Research (Step 1)',
    tag: 'Step 1',
    summary: 'Every market claim must carry a traceable source URL and confidence rating before founders treat it as fact.',
    rules: [
      'Add primary citations (government health data, accredited hospital publications, official visa rules).',
      'Flag unverified assumptions clearly rather than guessing numbers.',
      'Submit Step 1 for founder approval when core corridors have cited evidence.',
    ],
    targetPage: 'research',
    targetLabel: 'Open Market Research',
  },
  {
    title: '3. Honest Competitor Transparency (Step 2)',
    tag: 'Step 2',
    summary: 'Track what competitors publicly disclose and leave undisclosed funding, revenue, or pricing explicitly marked "Not publicly disclosed".',
    rules: [
      'Use the Pricing & Disclosure Transparency chart to spot gaps in market clarity.',
      'Compare 2–3 competitors side by side before drafting positioning.',
    ],
    targetPage: 'competitors',
    targetLabel: 'Open Competitors',
  },
  {
    title: '4. Hospital Scorecards & Quote SLAs (Step 3)',
    tag: 'Step 3',
    summary: 'Rank partner hospitals objectively using JCI/NABH accreditation, quote turnaround SLA, price transparency, and specialty fit.',
    rules: [
      'Log quote turnaround hours after every international desk inquiry — breached SLAs automatically alert founders.',
      'Use the built-in Email & WhatsApp outreach templates with zero patient identifiers.',
    ],
    targetPage: 'providers',
    targetLabel: 'Open Hospital CRM',
  },
  {
    title: '5. Unit Economics, Runway & Corridor Risk (Step 4)',
    tag: 'Step 4',
    summary: 'Keep planning hypotheses strictly separated from logged operating actuals.',
    rules: [
      'Check Break-Even Leads, Cash Runway, and Patient Total Trip Budget (including 15% contingency).',
      'Compare all 5 corridors in the internal scorecard to decide where to run your first pilot.',
    ],
    targetPage: 'financials',
    targetLabel: 'Open Financial Model',
  },
  {
    title: '6. Weekly Actuals & Founder Approvals (Step 5)',
    tag: 'Step 5',
    summary: 'Log actual enquiries, qualified leads, bookings, spend, and revenue once per ISO week so reality recalibrates your Value Chain.',
    rules: [
      'Watch the CAC Payback Alert banner before scaling paid ads.',
      'Check the Founder Daily Review Queue on Visual Hub each morning for pending approvals, overdue steps, and SLA breaches.',
    ],
    targetPage: 'weekly',
    targetLabel: 'Open Weekly Actuals',
  },
];

export function TrainingWalkthroughModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: NavPageId) => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  if (!open) return null;
  const lesson = LESSONS[stepIdx];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Read-only new-hire training walkthrough"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="p-5 bg-[#0b1528] text-white flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-blue-200">
              <BookOpen className="w-3.5 h-3.5" /> Read-Only Sandbox Training · No Data Modified
            </div>
            <h2 className="text-lg font-semibold mt-1">{lesson.title}</h2>
          </div>
          <button type="button" aria-label="Close training walkthrough" onClick={onClose} className="p-1 text-slate-300 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-1.5">
            {LESSONS.map((l, idx) => (
              <button
                key={l.title}
                type="button"
                aria-label={`Lesson ${idx + 1}`}
                onClick={() => setStepIdx(idx)}
                className={`h-1.5 flex-1 rounded-full transition-colors cursor-pointer ${
                  idx === stepIdx ? 'bg-[#1d4ed8]' : idx < stepIdx ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              />
            ))}
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{lesson.summary}</p>

          <div className={`rounded-lg border p-3.5 space-y-2 ${stepIdx === 0 ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
            {lesson.rules.map((r) => (
              <div key={r} className="flex items-start gap-2 text-xs text-slate-800">
                {stepIdx === 0 ? (
                  <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                )}
                <span>{r}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onNavigate(lesson.targetPage);
              onClose();
            }}
            className="text-xs font-semibold text-[#1d4ed8] hover:underline cursor-pointer"
          >
            Jump to: {lesson.targetLabel} →
          </button>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Previous
          </button>
          <span className="text-[11px] font-mono text-slate-500">
            {stepIdx + 1} / {LESSONS.length}
          </span>
          {stepIdx < LESSONS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(LESSONS.length - 1, i + 1))}
              className="inline-flex items-center gap-1 px-4 py-1.5 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium text-white bg-[#0b1528] rounded-md cursor-pointer"
            >
              Finish Training
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
