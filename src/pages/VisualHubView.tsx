import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Printer,
  Rocket,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { calculateFinancialModel } from '../lib/financialModel';
import { aggregateWeeklyMetrics } from '../lib/metrics';
import { evaluateEmployeeWorkflow } from '../lib/workflow';
import { evaluateValueChain } from '../lib/valueChain';
import { buildFounderReviewQueue } from '../lib/pilotTools';
import { saveResearchEntry, saveTaskItem } from '../services/firestoreService';
import { auth } from '../lib/firebase';
import { PageHeader } from '../components/ui';
import { SmartSearchPanel } from '../components/SmartSearchPanel';
import { QualityCheckModal } from '../components/QualityCheckModal';
import { LeadScreenerModal } from '../components/LeadScreenerModal';
import type { DecisionEvaluationResult, NavPageId, ResearchEntry, TaskItem } from '../types/models';

const fmtUsd = (n: number | null) =>
  n === null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

export function VisualHubView({
  onNavigate,
  onOpenWizard,
}: {
  onNavigate: (page: NavPageId) => void;
  onOpenWizard?: () => void;
}) {
  const { member } = useAuth();
  const {
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
    tasks,
    researchSources,
    risks,
    stepWorkflows,
    valueChainStates,
    hospitalSlas,
    canEditResearch,
    serverStatus,
    pushToast,
  } = useWorkspace();

  const [checkingEntry, setCheckingEntry] = useState<ResearchEntry | null>(null);
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<DecisionEvaluationResult | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [screenerOpen, setScreenerOpen] = useState(false);

  const reviewQueue = useMemo(
    () =>
      buildFounderReviewQueue({
        stepWorkflows,
        researchSources,
        risks,
        providers,
        hospitalSlas,
      }),
    [stepWorkflows, researchSources, risks, providers, hospitalSlas]
  );

  const workflow = useMemo(
    () =>
      evaluateEmployeeWorkflow({
        researchEntries,
        competitors,
        providers,
        assumptions,
        weeklyMetrics,
      }),
    [researchEntries, competitors, providers, assumptions, weeklyMetrics]
  );

  const actuals = useMemo(() => aggregateWeeklyMetrics(weeklyMetrics), [weeklyMetrics]);
  const baseProjection = useMemo(
    () => (assumptions.base ? calculateFinancialModel(assumptions.base) : null),
    [assumptions.base]
  );

  const valueChainPulse = useMemo(
    () =>
      evaluateValueChain({
        corridorId: 'us_india',
        probabilityOverrides: valueChainStates.us_india?.overrides,
        monthlyBaseRevenueUsd: baseProjection?.grossRevenue ?? null,
      }),
    [baseProjection?.grossRevenue, valueChainStates.us_india?.overrides]
  );

  const chartData = useMemo(() => {
    const sorted = [...weeklyMetrics]
      .sort((a, b) => a.reportingWeek.localeCompare(b.reportingWeek))
      .slice(-8);
    return sorted.map((w) => ({
      week: w.reportingWeek.replace(/^\d{4}-/, ''),
      actualRevenue: w.actualRevenueUsd,
      spend: w.marketingSpendUsd,
      leads: w.qualifiedLeads,
    }));
  }, [weeklyMetrics]);

  const unvalidatedResearch = useMemo(
    () => researchEntries.filter((r) => r.reviewStatus !== 'Validated' && r.reviewStatus !== 'Rejected').slice(0, 5),
    [researchEntries]
  );

  const openTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'Done').slice(0, 6),
    [tasks]
  );

  const runQualityCheck = async (entry: ResearchEntry) => {
    setCheckingEntry(entry);
    setCheckLoading(true);
    setCheckError(null);
    setCheckResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const resp = await fetch('/api/decisions/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: entry.title,
          content: `${entry.description || ''}\n${entry.findings || ''}`.trim(),
          sourceUrl: entry.sourceUrl || '',
          evidenceType: entry.evidenceType || '',
          country: entry.country,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Quality check failed.');
      setCheckResult(data as DecisionEvaluationResult);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Quality check failed.');
    } finally {
      setCheckLoading(false);
    }
  };

  const applyCheckRecommendation = async (categoryLabel: string, markValidated: boolean) => {
    if (!checkingEntry || !member) return;
    try {
      await saveResearchEntry(
        member,
        {
          title: checkingEntry.title,
          category: categoryLabel.startsWith('Other') ? checkingEntry.category : categoryLabel,
          country: checkingEntry.country,
          description: checkingEntry.description,
          findings: checkingEntry.findings,
          sourceUrl: checkingEntry.sourceUrl,
          sourcePublicationDate: checkingEntry.sourcePublicationDate,
          retrievalDate: checkingEntry.retrievalDate,
          evidenceType: checkingEntry.evidenceType,
          confidenceRating: checkingEntry.confidenceRating,
          reviewStatus: markValidated ? 'Validated' : checkingEntry.reviewStatus,
          supportingDocIds: checkingEntry.supportingDocIds,
        },
        checkingEntry.id
      );
      pushToast(
        markValidated ? 'Category updated and entry marked Validated.' : 'Suggested category applied.',
        'success'
      );
      setCheckingEntry(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not update entry.', 'error');
    }
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !newTaskTitle.trim()) return;
    setAddingTask(true);
    try {
      await saveTaskItem(member, {
        title: newTaskTitle.trim(),
        description: '',
        assigneeUid: member.uid,
        assigneeName: member.displayName,
        priority: 'Medium',
        status: 'Todo',
        dueDate: '',
      });
      setNewTaskTitle('');
      pushToast('Task added for the team.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to add task.', 'error');
    } finally {
      setAddingTask(false);
    }
  };

  const handleCompleteTask = async (task: TaskItem) => {
    if (!member) return;
    try {
      await saveTaskItem(
        member,
        {
          title: task.title,
          description: task.description,
          assigneeUid: task.assigneeUid,
          assigneeName: task.assigneeName,
          priority: task.priority,
          status: 'Done',
          dueDate: task.dueDate,
        },
        task.id
      );
      pushToast('Task marked done.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visual Command Center"
        description="Follow the 5 simple steps to validate MedTravel India. Once complete, use this single clean page to search, check evidence, monitor real results vs projections, and coordinate work."
        actions={
          <div className="flex items-center gap-2 no-print flex-wrap">
            {onOpenWizard && (
              <button
                type="button"
                onClick={onOpenWizard}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>Launch Wizard</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Summary</span>
            </button>
            <button
              type="button"
              onClick={() => setScreenerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Lead Screener</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(workflow.recommendedNextStep?.pageId || 'research')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
            >
              <span>
                {workflow.recommendedNextStep
                  ? `Continue Step ${workflow.recommendedNextStep.stepNumber}: ${workflow.recommendedNextStep.shortTitle}`
                  : 'Review Step 1: Research'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        }
      />

      {/* Setup Readiness Progress Card */}
      <section className="bg-[#0b1528] text-white rounded-xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
              Employee Onboarding Roadmap
            </div>
            <h2 className="mt-1 text-xl font-semibold">
              {workflow.allReady
                ? 'All 5 validation steps are complete'
                : `${workflow.completedSteps} of ${workflow.totalSteps} steps validated`}
            </h2>
            <p className="mt-1 text-sm text-slate-300 max-w-2xl">
              {workflow.allReady
                ? 'Your core research, competitors, hospitals, financial model, and weekly actuals are ready. Work directly from this page below.'
                : `Next recommended step: ${workflow.recommendedNextStep?.title}. Every step tells you exactly what to fill in.`}
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-4">
            <div className="text-right">
              <div className="text-3xl font-mono font-semibold tabular-nums">{workflow.completionPct}%</div>
              <div className="text-[11px] text-slate-400">checks passed</div>
            </div>
          </div>
        </div>

        <div className="mt-4 h-2 w-full bg-white/10 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              workflow.allReady ? 'bg-emerald-400' : 'bg-blue-400'
            }`}
            style={{ width: `${Math.max(2, workflow.completionPct)}%` }}
          />
        </div>

        {/* 5 Step Cards */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {workflow.steps.map((step) => {
            const done = step.status === 'complete';
            const inProg = step.status === 'in_progress';
            const isNext = workflow.recommendedNextStep?.stepNumber === step.stepNumber;
            const wf = stepWorkflows[`step-${step.stepNumber}`];
            const approved = wf?.approvalStatus === 'approved';
            const submitted = wf?.approvalStatus === 'submitted';
            return (
              <button
                key={step.pageId}
                type="button"
                onClick={() => onNavigate(step.pageId)}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                  approved || done
                    ? 'bg-emerald-500/15 border-emerald-400/40 hover:bg-emerald-500/20'
                    : isNext
                      ? 'bg-[#1d4ed8]/30 border-blue-400 hover:bg-[#1d4ed8]/40'
                      : 'bg-white/5 border-white/15 hover:bg-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-300">STEP {step.stepNumber}</span>
                    {approved || done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Circle className={`w-4 h-4 shrink-0 ${submitted || inProg ? 'text-amber-300' : 'text-slate-400'}`} />
                    )}
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-white">{step.shortTitle}</div>
                  <p className="mt-1 text-[11px] text-slate-300 line-clamp-2">{step.purpose}</p>
                  <div className="mt-2 text-[10px] text-slate-300 flex flex-wrap items-center gap-1.5">
                    <span className="truncate max-w-[130px]">{wf?.ownerName ? `Owner: ${wf.ownerName}` : 'Unassigned'}</span>
                    {approved && <span className="text-emerald-300 font-semibold">· Approved</span>}
                    {submitted && <span className="text-amber-300 font-semibold">· In Review</span>}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-white/10">
                  <span className={done ? 'text-emerald-300 font-medium' : 'text-slate-300'}>
                    {step.completedChecks}/{step.totalChecks} checks
                  </span>
                  <span className="font-medium text-white inline-flex items-center gap-0.5">
                    {done ? 'Review' : 'Open'}
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Reality Check KPIs: Actuals vs Base Projections */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-700">
            Actual Revenue (Step 5)
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
            {weeklyMetrics.length > 0 ? fmtUsd(actuals.actualRevenue) : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {weeklyMetrics.length > 0
              ? `${actuals.completedTreatments} completed treatments`
              : 'No weekly actuals logged yet'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-700">
            Actual Qualified Leads
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
            {weeklyMetrics.length > 0 ? actuals.qualifiedLeads : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {weeklyMetrics.length > 0
              ? `CPL: ${fmtUsd(actuals.costPerQualifiedLead)}`
              : 'Track real enquiries in Step 5'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#1d4ed8]">
            Projected Monthly Rev (Step 4)
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
            {baseProjection ? fmtUsd(baseProjection.grossRevenue) : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {baseProjection ? 'Base scenario estimate (not actual)' : 'Save Base model in Step 4'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#1d4ed8]">
            Break-even Leads / Month
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-900 tabular-nums">
            {baseProjection?.breakEvenLeads !== null && baseProjection?.breakEvenLeads !== undefined
              ? baseProjection.breakEvenLeads
              : '—'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {!baseProjection
              ? 'Save assumptions in Step 4'
              : baseProjection.breakEvenStatus === 'achievable'
                ? 'Unit economics positive'
                : 'Costs exceed fee contribution'}
          </p>
        </div>
      </section>

      {/* Value Chain & Ethical Risk Pulse */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">Value Chain &amp; Ethical Risk Map (US → India)</h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-red-50 text-red-800 border border-red-200 rounded">
                {valueChainPulse.ethicalDangerCount} ethical safety flags
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 max-w-2xl">
              Tracks patient psychology, founder troubles, competitor attacks, flight/visa timeline delays, legal risks, and ethical danger protocols with editable probabilities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <div className="text-left md:text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Journey Survival</div>
              <div className="font-mono text-lg font-semibold text-[#1d4ed8] tabular-nums">
                {valueChainPulse.cumulativeCompletionPct}%
              </div>
            </div>
            <div className="text-left md:text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Top Risk Stage</div>
              <div className="text-xs font-semibold text-slate-900">
                Stage {valueChainPulse.topRiskStage.order}: {valueChainPulse.topRiskStage.title}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('value_chain')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <span>Open Map</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Single Founder Daily Review Queue */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Founder Daily Review Queue</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggregates pending step approvals, overdue deadlines, extracted sources, unverified high-impact risks, and hospital SLA breaches.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border ${
              reviewQueue.length > 0
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {reviewQueue.length} item{reviewQueue.length === 1 ? '' : 's'} open
          </span>
        </div>

        {reviewQueue.length === 0 ? (
          <p className="text-xs text-emerald-800 bg-emerald-50/60 border border-emerald-200 rounded-lg p-3">
            Nothing blocked today — no pending step approvals, overdue dates, or breached hospital SLAs.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {reviewQueue.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.pageId)}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  item.severity === 'high'
                    ? 'bg-red-50/40 border-red-200 hover:bg-red-50'
                    : 'bg-amber-50/40 border-amber-200 hover:bg-amber-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">{item.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </div>
                <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{item.detail}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Main Search Bar (gemini-embedding-2) */}
      <SmartSearchPanel onNavigate={onNavigate} />

      {/* Bottom Visual Split: Chart + Research Quality Inbox + Tasks */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Actual Weekly Performance Chart */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Actual Weekly Revenue vs Spend</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Real logged numbers only — never mixed with Step 4 projections.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('weekly')}
              className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer whitespace-nowrap"
            >
              Log week →
            </button>
          </div>

          {chartData.length === 0 ? (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg p-6 text-center">
              <p className="text-sm font-medium text-slate-700">No weekly numbers logged yet</p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm">
                Once you record real leads, ad spend, or revenue in Step 5, this chart compares your real performance week by week.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('weekly')}
                className="mt-4 px-3.5 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
              >
                Open Step 5: Weekly Actuals
              </button>
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="week" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip
                    formatter={(val) => fmtUsd(Number(val ?? 0))}
                    contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                  />
                  <Bar dataKey="actualRevenue" name="Actual Revenue" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spend" name="Marketing Spend" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right Column: Quality Check Inbox */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1d4ed8]" />
              <h2 className="text-base font-semibold text-slate-900">Research Quality Inbox</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer whitespace-nowrap"
            >
              View all →
            </button>
          </div>
          <p className="text-xs text-slate-600 mb-3">
            Score unvalidated notes for citations, privacy safety, category fit, and evidence strength before approving them.
          </p>

          {unvalidatedResearch.length === 0 ? (
            <div className="flex-1 min-h-[160px] flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg p-5 text-center">
              <p className="text-xs text-slate-600">
                {researchEntries.length === 0
                  ? 'Add your first research finding in Step 1 to run automated quality checks.'
                  : 'Every research entry has been reviewed.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {unvalidatedResearch.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{entry.title}</div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {entry.country} · {entry.reviewStatus}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canEditResearch || !serverStatus.decisionsReady}
                    onClick={() => void runQualityCheck(entry)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#1d4ed8] bg-white border border-blue-200 rounded-md hover:bg-blue-50 disabled:opacity-45 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Check</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Team Tasks Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">Quick Team Tasks</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
          >
            Open full board →
          </button>
        </div>

        <form onSubmit={handleQuickAddTask} className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Add a quick to-do for yourself or your teammate..."
            className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
          <button
            type="submit"
            disabled={addingTask || !newTaskTitle.trim()}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-lg hover:bg-slate-800 disabled:opacity-45 cursor-pointer shrink-0"
          >
            {addingTask ? 'Adding...' : 'Add Task'}
          </button>
        </form>

        {openTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-3 text-center">No open tasks right now.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {openTasks.map((t) => (
              <div
                key={t.id}
                className="flex items-start justify-between gap-2.5 p-3 rounded-lg border border-slate-200 bg-white"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{t.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {t.assigneeName || 'Unassigned'} · {t.priority} priority
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCompleteTask(t)}
                  className="shrink-0 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 px-2 py-1 rounded border border-emerald-200 cursor-pointer"
                >
                  Done
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <QualityCheckModal
        open={Boolean(checkingEntry)}
        entry={checkingEntry}
        loading={checkLoading}
        error={checkError}
        result={checkResult}
        onClose={() => setCheckingEntry(null)}
        onApplyRecommendation={canEditResearch ? applyCheckRecommendation : undefined}
      />

      <LeadScreenerModal open={screenerOpen} onClose={() => setScreenerOpen(false)} />
    </div>
  );
}
