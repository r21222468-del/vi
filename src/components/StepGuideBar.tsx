import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Loader2,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { formatErrorMessage } from '../lib/firebase';
import {
  computeVerificationMilestones,
  evaluateEmployeeWorkflow,
  getStepForPage,
} from '../lib/workflow';
import {
  assignStepOwner,
  reviewStepApproval,
  setStepDueDate,
  submitStepForApproval,
} from '../services/firestoreService';
import type { NavPageId, StepApprovalStatus } from '../types/models';

const APPROVAL_META: Record<StepApprovalStatus, { label: string; cls: string }> = {
  unassigned: { label: 'Unassigned', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  in_progress: { label: 'In Progress', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  submitted: { label: 'Awaiting Founder Review', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  approved: { label: 'Founder Approved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  revisions_requested: { label: 'Revisions Requested', cls: 'bg-red-50 text-red-800 border-red-200' },
};

export function StepGuideBar({
  pageId,
  onNavigate,
}: {
  pageId: NavPageId;
  onNavigate: (page: NavPageId) => void;
}) {
  const { member } = useAuth();
  const {
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
    stepWorkflows,
    teamMembers,
    isInvestor,
    isFounder,
    canEditResearch,
    pushToast,
  } = useWorkspace();

  const [submittingNote, setSubmittingNote] = useState('');
  const [showSubmitBox, setShowSubmitBox] = useState(false);
  const [founderNote, setFounderNote] = useState('');
  const [savingFlow, setSavingFlow] = useState(false);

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
  const stepKey = `step-${step.stepNumber}`;
  const wf = stepWorkflows[stepKey];
  const approvalStatus: StepApprovalStatus = wf?.approvalStatus || (wf?.ownerUid ? 'in_progress' : 'unassigned');
  const approvalMeta = APPROVAL_META[approvalStatus];
  const activeAssignableMembers = teamMembers.filter((m) => m.status === 'active' && m.role !== 'investor');

  const handleAssignOwner = async (ownerUid: string) => {
    if (!member || !isFounder) return;
    const found = activeAssignableMembers.find((m) => m.uid === ownerUid);
    setSavingFlow(true);
    try {
      await assignStepOwner({
        actor: member,
        stepId: stepKey,
        ownerUid,
        ownerName: found?.displayName || '',
        existingStatus: wf?.approvalStatus,
      });
      pushToast(found ? `Assigned Step ${step.stepNumber} to ${found.displayName}.` : `Cleared owner for Step ${step.stepNumber}.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingFlow(false);
    }
  };

  const handleSubmitApproval = async () => {
    if (!member || !canEditResearch) return;
    setSavingFlow(true);
    try {
      const founderUids = teamMembers
        .filter((m) => m.status === 'active' && (m.role === 'founder_1' || m.role === 'founder_2'))
        .map((m) => m.uid);
      await submitStepForApproval({
        actor: member,
        stepId: stepKey,
        submissionNote: submittingNote,
        hasExistingDoc: Boolean(wf),
        founderUids,
      });
      setSubmittingNote('');
      setShowSubmitBox(false);
      pushToast(`Step ${step.stepNumber} submitted for founder approval (founders notified).`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingFlow(false);
    }
  };

  const handleDueDateChange = async (dueDate: string) => {
    if (!member || !isFounder) return;
    setSavingFlow(true);
    try {
      await setStepDueDate({
        actor: member,
        stepId: stepKey,
        dueDate,
        existingStatus: wf?.approvalStatus,
      });
      pushToast(dueDate ? `Due date set to ${dueDate}.` : 'Due date cleared.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingFlow(false);
    }
  };

  const handleFounderDecision = async (decision: 'approved' | 'revisions_requested') => {
    if (!member || !isFounder) return;
    setSavingFlow(true);
    try {
      await reviewStepApproval({
        actor: member,
        stepId: stepKey,
        decision,
        founderFeedback: founderNote,
        notifyUid: wf?.submittedBy || wf?.ownerUid,
      });
      setFounderNote('');
      pushToast(
        decision === 'approved'
          ? `Approved Step ${step.stepNumber}.`
          : `Requested revisions on Step ${step.stepNumber}.`,
        'success'
      );
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingFlow(false);
    }
  };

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
            const stepApproved = stepWorkflows[`step-${s.stepNumber}`]?.approvalStatus === 'approved';
            return (
              <button
                key={s.pageId}
                type="button"
                onClick={() => onNavigate(s.pageId)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0b1528] text-white'
                    : stepApproved || done
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {stepApproved || done ? (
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
          <span>{isComplete ? 'Checks Verified' : `${step.completedChecks} of ${step.totalChecks} checks done`}</span>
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

      {/* Step Ownership & Founder Approval Bar */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <UserCheck className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="font-medium text-slate-700">Step Owner:</span>
            {isFounder ? (
              <select
                aria-label={`Assign owner for step ${step.stepNumber}`}
                disabled={savingFlow}
                value={wf?.ownerUid || ''}
                onChange={(e) => void handleAssignOwner(e.target.value)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="">Unassigned</option>
                {activeAssignableMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.role.replace('_', ' ')})
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-semibold text-slate-900">{wf?.ownerName || 'Unassigned'}</span>
            )}

            <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${approvalMeta.cls}`}>
              {approvalMeta.label}
            </span>

            <span className="text-slate-500 ml-1">Due:</span>
            {isFounder ? (
              <input
                type="date"
                aria-label={`Due date for step ${step.stepNumber}`}
                disabled={savingFlow}
                value={wf?.dueDate || ''}
                onChange={(e) => void handleDueDateChange(e.target.value)}
                className="px-2 py-0.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              />
            ) : (
              <span className="font-mono text-slate-800">{wf?.dueDate || 'None'}</span>
            )}
            {wf?.dueDate && wf.dueDate < new Date().toISOString().slice(0, 10) && approvalStatus !== 'approved' && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-800 border border-red-200">
                Overdue
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditResearch && approvalStatus !== 'approved' && (
              <button
                type="button"
                disabled={savingFlow}
                onClick={() => setShowSubmitBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{approvalStatus === 'submitted' ? 'Update Submission' : 'Submit for Founder Approval'}</span>
              </button>
            )}
          </div>
        </div>

        {(wf?.submissionNote || wf?.founderFeedback) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {wf?.submissionNote && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700">
                <span className="font-semibold text-slate-900">Submitted by {wf.submittedByName || 'Team'}: </span>
                {wf.submissionNote}
              </div>
            )}
            {wf?.founderFeedback && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5 text-amber-950">
                <span className="font-semibold">Founder feedback ({wf.approvedByName || 'Founder'}): </span>
                {wf.founderFeedback}
              </div>
            )}
          </div>
        )}

        {showSubmitBox && canEditResearch && (
          <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-3 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={submittingNote}
              onChange={(e) => setSubmittingNote(e.target.value)}
              placeholder="Optional summary note for founder (e.g., Added 3 JCI hospitals with quotes)..."
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-blue-200 rounded-md"
            />
            <button
              type="button"
              disabled={savingFlow}
              onClick={() => void handleSubmitApproval()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-45 cursor-pointer"
            >
              {savingFlow && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Send for Review</span>
            </button>
          </div>
        )}

        {isFounder && approvalStatus === 'submitted' && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={founderNote}
              onChange={(e) => setFounderNote(e.target.value)}
              placeholder="Optional approval note or revision instructions..."
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            />
            <button
              type="button"
              disabled={savingFlow}
              onClick={() => void handleFounderDecision('approved')}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-45 cursor-pointer"
            >
              Approve Step
            </button>
            <button
              type="button"
              disabled={savingFlow}
              onClick={() => void handleFounderDecision('revisions_requested')}
              className="px-3.5 py-1.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 disabled:opacity-45 cursor-pointer"
            >
              Request Revisions
            </button>
          </div>
        )}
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
