import type {
  CompetitorProfile,
  FinancialAssumption,
  NavPageId,
  ProviderProfile,
  ResearchEntry,
  ScenarioKey,
  WeeklyMetric,
} from '../types/models';
import { calculateFinancialModel } from './financialModel';
import { sanitizeExternalUrl } from './metrics';

export interface StepCheckItem {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
}

export type StepStatus = 'complete' | 'in_progress' | 'not_started';

export interface GuidedStepEvaluation {
  stepNumber: number;
  pageId: NavPageId;
  shortTitle: string;
  title: string;
  purpose: string;
  employeeTip: string;
  status: StepStatus;
  completedChecks: number;
  totalChecks: number;
  checks: StepCheckItem[];
  nextPageId: NavPageId;
  nextLabel: string;
  prevPageId: NavPageId | null;
  recordCount: number;
}

export interface WorkspaceWorkflowData {
  researchEntries: ResearchEntry[];
  competitors: CompetitorProfile[];
  providers: ProviderProfile[];
  assumptions: Partial<Record<ScenarioKey, FinancialAssumption>>;
  weeklyMetrics: WeeklyMetric[];
}

export interface WorkflowSummary {
  steps: GuidedStepEvaluation[];
  completedSteps: number;
  totalSteps: number;
  completionPct: number;
  allReady: boolean;
  recommendedNextStep: GuidedStepEvaluation | null;
}

export function evaluateEmployeeWorkflow(data: WorkspaceWorkflowData): WorkflowSummary {
  // Step 1: Market Research
  const resCount = data.researchEntries.length;
  const resWithValidUrl = data.researchEntries.filter((r) => Boolean(r.sourceUrl && sanitizeExternalUrl(r.sourceUrl))).length;
  const resValidated = data.researchEntries.filter((r) => r.reviewStatus === 'Validated').length;
  const step1Checks: StepCheckItem[] = [
    {
      id: 'res_has_entry',
      label: 'Add at least 1 research finding',
      passed: resCount >= 1,
      hint: 'Use "Find Web Sources" or add a manual finding with notes.',
    },
    {
      id: 'res_has_source',
      label: 'Include a real source link on your research',
      passed: resWithValidUrl >= 1,
      hint: 'Paste a public https:// link so founders can verify every claim.',
    },
    {
      id: 'res_validated',
      label: 'Mark at least 1 entry as Validated',
      passed: resValidated >= 1,
      hint: 'Run the Quality Check button or change status to Validated after review.',
    },
  ];

  // Step 2: Competitors
  const compCount = data.competitors.length;
  const compDetailed = data.competitors.filter(
    (c) => Boolean((c.businessModel && c.businessModel !== 'Not publicly disclosed') || (c.strengths && c.strengths.trim().length >= 15))
  ).length;
  const compCited = data.competitors.filter((c) => Boolean(c.sourceCitations && c.sourceCitations.trim().length >= 8)).length;
  const step2Checks: StepCheckItem[] = [
    {
      id: 'comp_min_3',
      label: 'Track at least 3 competitors (5 recommended)',
      passed: compCount >= 3,
      hint: 'Click "Load 5 Target Competitors" to add Vaidam, Bookimed, PlacidWay, MediGence & MTC.',
    },
    {
      id: 'comp_details',
      label: 'Record business model or strengths for at least 1 competitor',
      passed: compDetailed >= 1,
      hint: 'Open a competitor card and write verified strengths, weaknesses, or business model.',
    },
    {
      id: 'comp_source',
      label: 'Add source citations for competitor research',
      passed: compCited >= 1,
      hint: 'Keep website or article links inside the Source Citations box.',
    },
  ];

  // Step 3: Hospitals & Providers
  const provCount = data.providers.length;
  const provWithContact = data.providers.filter(
    (p) => Boolean((p.website && p.website.trim()) || (p.publishedContact && p.publishedContact.trim()))
  ).length;
  const provAdvanced = data.providers.filter((p) => p.partnershipStatus !== 'Discovered').length;
  const step3Checks: StepCheckItem[] = [
    {
      id: 'prov_has_entry',
      label: 'Add at least 1 Indian hospital or clinic',
      passed: provCount >= 1,
      hint: 'Enter the hospital name, city, and medical specialties.',
    },
    {
      id: 'prov_contact',
      label: 'Save a public website or international desk contact',
      passed: provWithContact >= 1,
      hint: 'Never guess personal emails—use published hospital contact info.',
    },
    {
      id: 'prov_progress',
      label: 'Move at least 1 provider past "Discovered"',
      passed: provAdvanced >= 1,
      hint: 'Update status to Researched, Contacted, or Negotiating as outreach progresses.',
    },
  ];

  // Step 4: Financial Model (Base scenario)
  const base = data.assumptions.base;
  const baseHasInputs = Boolean(base && base.qualifiedLeadsPerMonth > 0 && base.coordinationFeeUsd > 0);
  const baseOutput = base ? calculateFinancialModel(base) : null;
  const baseAchievable = Boolean(baseOutput && baseOutput.breakEvenStatus === 'achievable');
  const step4Checks: StepCheckItem[] = [
    {
      id: 'fin_base_saved',
      label: 'Save your Base scenario assumptions',
      passed: Boolean(base),
      hint: 'Click "Save Scenario" after filling leads, conversion, fee, and cost estimates.',
    },
    {
      id: 'fin_nonzero',
      label: 'Enter monthly leads and expected fee per patient',
      passed: baseHasInputs,
      hint: 'Set realistic numbers for Qualified Leads/Month and Coordination Fee (USD).',
    },
    {
      id: 'fin_breakeven',
      label: 'Verify break-even status (unit economics check)',
      passed: baseAchievable,
      hint: 'If break-even cannot be reached, review fee vs acquisition and direct cost per patient.',
    },
  ];

  // Step 5: Weekly Actual Metrics
  const weekCount = data.weeklyMetrics.length;
  const hasAnyActualActivity = data.weeklyMetrics.some(
    (w) => w.newEnquiries > 0 || w.qualifiedLeads > 0 || w.marketingSpendUsd > 0 || w.actualRevenueUsd > 0
  );
  const step5Checks: StepCheckItem[] = [
    {
      id: 'wk_has_entry',
      label: 'Log at least 1 weekly actuals report',
      passed: weekCount >= 1,
      hint: 'Use the real ISO week (for example 2026-W52). Never enter projections here.',
    },
    {
      id: 'wk_real_data',
      label: 'Record actual enquiries, spend, or revenue figures',
      passed: hasAnyActualActivity,
      hint: 'Enter verified counts from your real pipeline or ad account.',
    },
  ];

  const makeStatus = (checks: StepCheckItem[]): StepStatus => {
    const passed = checks.filter((c) => c.passed).length;
    if (passed === checks.length) return 'complete';
    if (passed > 0) return 'in_progress';
    return 'not_started';
  };

  const steps: GuidedStepEvaluation[] = [
    {
      stepNumber: 1,
      pageId: 'research',
      shortTitle: 'Market Research',
      title: 'Step 1: Collect Market Evidence',
      purpose: 'Gather real, cited facts about international demand, India pricing, trust barriers, and rules.',
      employeeTip: 'Start by searching real web sources below, save good ones, then run Quality Check before validating.',
      status: makeStatus(step1Checks),
      completedChecks: step1Checks.filter((c) => c.passed).length,
      totalChecks: step1Checks.length,
      checks: step1Checks,
      prevPageId: 'hub',
      nextPageId: 'competitors',
      nextLabel: 'Next: Track Competitors',
      recordCount: resCount,
    },
    {
      stepNumber: 2,
      pageId: 'competitors',
      shortTitle: 'Competitors',
      title: 'Step 2: Map Key Competitors',
      purpose: 'Record what existing platforms offer, how they charge, and where they fall short.',
      employeeTip: 'If revenue or funding is private, always leave it as "Not publicly disclosed"—never guess numbers.',
      status: makeStatus(step2Checks),
      completedChecks: step2Checks.filter((c) => c.passed).length,
      totalChecks: step2Checks.length,
      checks: step2Checks,
      prevPageId: 'research',
      nextPageId: 'providers',
      nextLabel: 'Next: Add Hospitals',
      recordCount: compCount,
    },
    {
      stepNumber: 3,
      pageId: 'providers',
      shortTitle: 'Hospitals',
      title: 'Step 3: Build Hospital Pipeline',
      purpose: 'List Indian hospitals and clinics you want to partner with and track outreach status.',
      employeeTip: 'Only record published hospital contact channels and never enter patient medical details.',
      status: makeStatus(step3Checks),
      completedChecks: step3Checks.filter((c) => c.passed).length,
      totalChecks: step3Checks.length,
      checks: step3Checks,
      prevPageId: 'competitors',
      nextPageId: 'financials',
      nextLabel: 'Next: Financial Model',
      recordCount: provCount,
    },
    {
      stepNumber: 4,
      pageId: 'financials',
      shortTitle: 'Financials',
      title: 'Step 4: Test Business Economics',
      purpose: 'Enter realistic fee, conversion, and cost assumptions to see if the startup can break even.',
      employeeTip: 'These are projections only—keep them clearly separate from your real weekly results in Step 5.',
      status: makeStatus(step4Checks),
      completedChecks: step4Checks.filter((c) => c.passed).length,
      totalChecks: step4Checks.length,
      checks: step4Checks,
      prevPageId: 'providers',
      nextPageId: 'weekly',
      nextLabel: 'Next: Weekly Numbers',
      recordCount: Object.keys(data.assumptions).length,
    },
    {
      stepNumber: 5,
      pageId: 'weekly',
      shortTitle: 'Weekly Actuals',
      title: 'Step 5: Log Real Weekly Results',
      purpose: 'Record actual leads, quotes, bookings, revenue, and ad spend each week as pilots run.',
      employeeTip: 'Enter only verified actual numbers. Once done, open your Visual Hub to see everything together.',
      status: makeStatus(step5Checks),
      completedChecks: step5Checks.filter((c) => c.passed).length,
      totalChecks: step5Checks.length,
      checks: step5Checks,
      prevPageId: 'financials',
      nextPageId: 'hub',
      nextLabel: 'Finish: Open Visual Hub',
      recordCount: weekCount,
    },
  ];

  const completedSteps = steps.filter((s) => s.status === 'complete').length;
  const totalChecksAll = steps.reduce((acc, s) => acc + s.totalChecks, 0);
  const passedChecksAll = steps.reduce((acc, s) => acc + s.completedChecks, 0);
  const completionPct = totalChecksAll > 0 ? Math.round((passedChecksAll / totalChecksAll) * 100) : 0;
  const recommendedNextStep = steps.find((s) => s.status !== 'complete') ?? null;

  return {
    steps,
    completedSteps,
    totalSteps: steps.length,
    completionPct,
    allReady: completedSteps === steps.length,
    recommendedNextStep,
  };
}

export function getStepForPage(summary: WorkflowSummary, pageId: NavPageId): GuidedStepEvaluation | null {
  return summary.steps.find((s) => s.pageId === pageId) ?? null;
}

export function getWizardStorageKey(uid: string): string {
  return `medtravel_wizard_dismissed_${uid}`;
}

export function shouldAutoOpenWizard(params: {
  isInvestor: boolean;
  dismissedFlag: string | null;
  allReady: boolean;
}): boolean {
  if (params.isInvestor) return false;
  if (params.dismissedFlag === '1') return false;
  if (params.allReady) return false;
  return true;
}

export interface VerificationMilestone {
  id: string;
  group: 'research' | 'financial';
  label: string;
  verified: boolean;
  pageId: NavPageId;
  detail: string;
}

export function computeVerificationMilestones(data: WorkspaceWorkflowData): VerificationMilestone[] {
  const hasCitedResearch = data.researchEntries.some((r) => Boolean(r.sourceUrl && sanitizeExternalUrl(r.sourceUrl)));
  const hasValidatedResearch = data.researchEntries.some((r) => r.reviewStatus === 'Validated');
  const hasCompetitors = data.competitors.length >= 3;
  const base = data.assumptions.base;
  const baseOutput = base ? calculateFinancialModel(base) : null;
  const hasBreakEven = Boolean(baseOutput && baseOutput.breakEvenStatus === 'achievable');
  const hasWeeklyActuals = data.weeklyMetrics.some(
    (w) => w.newEnquiries > 0 || w.qualifiedLeads > 0 || w.marketingSpendUsd > 0 || w.actualRevenueUsd > 0
  );

  return [
    {
      id: 'ms_cited_research',
      group: 'research',
      label: 'Source Cited',
      verified: hasCitedResearch,
      pageId: 'research',
      detail: hasCitedResearch ? 'At least 1 research entry has a valid source URL' : 'Add a valid https:// link in Step 1',
    },
    {
      id: 'ms_validated_research',
      group: 'research',
      label: 'Evidence Validated',
      verified: hasValidatedResearch,
      pageId: 'research',
      detail: hasValidatedResearch ? 'Research entry reviewed and marked Validated' : 'Validate at least 1 entry in Step 1',
    },
    {
      id: 'ms_competitors',
      group: 'research',
      label: 'Competitors Mapped',
      verified: hasCompetitors,
      pageId: 'competitors',
      detail: hasCompetitors ? `${data.competitors.length} competitors tracked` : 'Track at least 3 competitors in Step 2',
    },
    {
      id: 'ms_base_model',
      group: 'financial',
      label: 'Base Model Saved',
      verified: Boolean(base),
      pageId: 'financials',
      detail: base ? 'Base scenario saved in Step 4' : 'Save Base assumptions in Step 4',
    },
    {
      id: 'ms_breakeven',
      group: 'financial',
      label: 'Break-Even Verified',
      verified: hasBreakEven,
      pageId: 'financials',
      detail: hasBreakEven ? 'Unit economics show achievable break-even' : 'Adjust fees/costs in Step 4 for positive margin',
    },
    {
      id: 'ms_weekly_actuals',
      group: 'financial',
      label: 'Weekly Actuals',
      verified: hasWeeklyActuals,
      pageId: 'weekly',
      detail: hasWeeklyActuals ? `${data.weeklyMetrics.length} actual week(s) logged` : 'Log real weekly figures in Step 5',
    },
  ];
}
