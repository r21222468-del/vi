import type {
  ActivityLog,
  AgentAnalysis,
  AgentKey,
  CompetitorProfile,
  FinancialAssumption,
  InvestorReport,
  ProviderProfile,
  ResearchEntry,
  RiskEntry,
  ScenarioKey,
  StepWorkflowDoc,
  TaskItem,
  TeamMember,
  WeeklyMetric,
} from '../types/models';
import { FIVE_AGENTS } from './constants';
import { calculateFinancialModel, formatCurrency, formatNumber } from './financialModel';
import { aggregateWeeklyMetrics } from './metrics';

export interface LiveAgentContextBundle {
  financialSnapshot: string;
  researchSummary: string;
  competitorSummary: string;
  counts: {
    hasBaseModel: boolean;
    weeksLogged: number;
    researchCount: number;
    validatedResearchCount: number;
    competitorCount: number;
    providerCount: number;
    riskCount: number;
  };
}

/**
 * Auto-pulls live workspace data into Five-Agent prompts while keeping
 * internal hospital pipeline records strictly excluded for investors.
 */
export function buildLiveAgentContext(params: {
  assumptions: Partial<Record<ScenarioKey, FinancialAssumption>>;
  weeklyMetrics: WeeklyMetric[];
  researchEntries: ResearchEntry[];
  competitors: CompetitorProfile[];
  providers: ProviderProfile[];
  risks: RiskEntry[];
  isInvestor: boolean;
}): LiveAgentContextBundle {
  const { assumptions, weeklyMetrics, researchEntries, competitors, providers, risks, isInvestor } = params;
  const base = assumptions.base;
  const calc = base ? calculateFinancialModel(base) : null;
  const actuals = aggregateWeeklyMetrics(weeklyMetrics);

  const financialParts: string[] = [];
  if (base && calc) {
    financialParts.push(
      `Base Projection (Modeled Assumptions): Leads/mo ${base.qualifiedLeadsPerMonth}, Booking Conv ${base.bookingConversionPct}%, Completion ${base.treatmentCompletionPct}%, Fee $${base.coordinationFeeUsd}, Direct Variable Cost $${base.directVariableCostUsd}, CPL $${base.marketingCostPerLeadUsd}, Fixed Overhead $${base.fixedOverheadPerMonthUsd}, Projected Monthly Rev ${formatCurrency(calc.grossRevenue)}, Operating Result ${formatCurrency(calc.operatingResult)}, Break-even Leads ${calc.breakEvenLeads ?? 'Not viable'}.`
    );
  } else {
    financialParts.push('Base Projection: Not configured yet.');
  }

  if (actuals.weekCount > 0) {
    financialParts.push(
      `Logged Weekly Actuals (${actuals.weekCount} week(s)): Enquiries ${actuals.totalEnquiries}, Qualified Leads ${actuals.qualifiedLeads}, Quotes ${actuals.providerQuotes}, Bookings ${actuals.bookings}, Completed ${actuals.completedTreatments}, Actual Revenue ${formatCurrency(actuals.actualRevenue)}, Marketing Spend ${formatCurrency(actuals.marketingSpend)}, Cost/Qualified Lead ${formatCurrency(actuals.costPerQualifiedLead)}.`
    );
  } else {
    financialParts.push('Logged Weekly Actuals: None logged yet.');
  }

  const prioritizedResearch = [...researchEntries]
    .sort((a, b) => (a.reviewStatus === 'Validated' ? -1 : 1) - (b.reviewStatus === 'Validated' ? -1 : 1))
    .slice(0, 12);

  const researchLines = prioritizedResearch.map(
    (r) =>
      `- [${r.reviewStatus}] ${r.title} (${r.country}, ${r.confidenceRating}${r.sourceUrl ? ', cited' : ', no URL'}): ${(r.findings || r.description || '').slice(0, 200)}`
  );

  if (risks.length > 0) {
    const highRisks = risks
      .filter((rk) => rk.impact === 'High' || rk.likelihood === 'High')
      .slice(0, 6)
      .map((rk) => `- [RISK ${rk.impact}/${rk.likelihood}] ${rk.title} (${rk.domain}, ${rk.country}, ${rk.verificationStatus})`);
    if (highRisks.length > 0) {
      researchLines.push('Tracked High-Priority Risks:', ...highRisks);
    }
  }

  if (!isInvestor && providers.length > 0) {
    const partnered = providers.filter((p) => p.partnershipStatus === 'Partnered').length;
    const negotiating = providers.filter((p) => p.partnershipStatus === 'Negotiating').length;
    researchLines.push(
      `Hospital Pipeline (internal): ${providers.length} total (${partnered} partnered, ${negotiating} negotiating).`
    );
  }

  const competitorSummary = competitors
    .slice(0, 10)
    .map(
      (c) =>
        `- ${c.companyName} | Funding: ${c.publicFunding || 'Not publicly disclosed'} | Revenue: ${c.publicRevenue || 'Not publicly disclosed'} | Model: ${c.businessModel || 'Not specified'} | Pricing: ${c.estimatedPricing || 'Not publicly disclosed'}`
    )
    .join('\n');

  return {
    financialSnapshot: financialParts.join('\n'),
    researchSummary: researchLines.join('\n'),
    competitorSummary,
    counts: {
      hasBaseModel: Boolean(base),
      weeksLogged: actuals.weekCount,
      researchCount: researchEntries.length,
      validatedResearchCount: researchEntries.filter((r) => r.reviewStatus === 'Validated').length,
      competitorCount: competitors.length,
      providerCount: isInvestor ? 0 : providers.length,
      riskCount: risks.length,
    },
  };
}

export interface AgentStressTestSummary {
  totalRuns: number;
  coveredAgents: number;
  totalAgents: number;
  missingAgents: Array<{ key: AgentKey; title: string }>;
  statusCounts: Record<'Draft' | 'Challenged' | 'Approved' | 'Rejected', number>;
  latestByAgent: Array<{
    key: AgentKey;
    title: string;
    run: AgentAnalysis | null;
  }>;
  topRisks: Array<{ agentTitle: string; risk: string; status: AgentAnalysis['reviewStatus'] }>;
  openQuestions: Array<{ agentTitle: string; question: string }>;
}

/**
 * Splits multi-line agent prose into clean single-line actionable candidates.
 */
export function extractActionableLines(text: string | undefined, maxItems = 5): string[] {
  if (!text) return [];
  return text
    .split(/\n+/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((line) => line.length >= 12)
    .slice(0, maxItems);
}

/**
 * Builds a deterministic cross-agent stress-test rollup strictly from saved runs.
 */
export function buildCombinedStressTestSummary(agentAnalyses: AgentAnalysis[]): AgentStressTestSummary {
  const statusCounts: Record<'Draft' | 'Challenged' | 'Approved' | 'Rejected', number> = {
    Draft: 0,
    Challenged: 0,
    Approved: 0,
    Rejected: 0,
  };

  for (const run of agentAnalyses) {
    statusCounts[run.reviewStatus] = (statusCounts[run.reviewStatus] || 0) + 1;
  }

  const latestByAgent = FIVE_AGENTS.map((spec) => {
    const runs = [...agentAnalyses]
      .filter((a) => a.agentKey === spec.key)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    return {
      key: spec.key,
      title: spec.title,
      run: runs[0] || null,
    };
  });

  const missingAgents = latestByAgent.filter((entry) => !entry.run).map(({ key, title }) => ({ key, title }));
  const topRisks: AgentStressTestSummary['topRisks'] = [];
  const openQuestions: AgentStressTestSummary['openQuestions'] = [];

  for (const entry of latestByAgent) {
    if (!entry.run) continue;
    for (const r of extractActionableLines(entry.run.risks, 2)) {
      topRisks.push({ agentTitle: entry.title, risk: r.slice(0, 220), status: entry.run.reviewStatus });
    }
    for (const q of extractActionableLines(entry.run.founderQuestions, 1)) {
      openQuestions.push({ agentTitle: entry.title, question: q.slice(0, 220) });
    }
  }

  return {
    totalRuns: agentAnalyses.length,
    coveredAgents: FIVE_AGENTS.length - missingAgents.length,
    totalAgents: FIVE_AGENTS.length,
    missingAgents,
    statusCounts,
    latestByAgent,
    topRisks: topRisks.slice(0, 10),
    openQuestions: openQuestions.slice(0, 5),
  };
}

export interface InvestorMilestoneItem {
  id: string;
  label: string;
  status: 'Verified' | 'In Progress' | 'Pending';
  detail: string;
}

export interface InvestorReadinessSnapshot {
  completedCount: number;
  totalCount: number;
  readinessLabel: 'Pilot Evidence Ready' | 'Building Validation Base' | 'Early Discovery';
  milestones: InvestorMilestoneItem[];
}

/**
 * Strictly investor-safe milestone timeline using zero internal hospital,
 * task, value chain, or ethical-risk operational fields.
 */
export function buildInvestorSafeMilestones(params: {
  researchEntries: ResearchEntry[];
  competitors: CompetitorProfile[];
  assumptions: Partial<Record<ScenarioKey, FinancialAssumption>>;
  weeklyMetrics: WeeklyMetric[];
  investorReports: InvestorReport[];
}): InvestorReadinessSnapshot {
  const { researchEntries, competitors, assumptions, weeklyMetrics, investorReports } = params;
  const validatedCount = researchEntries.filter((r) => r.reviewStatus === 'Validated').length;
  const base = assumptions.base;
  const calc = base ? calculateFinancialModel(base) : null;
  const actuals = aggregateWeeklyMetrics(weeklyMetrics);
  const publishedCount = investorReports.filter((r) => r.published).length;

  const milestones: InvestorMilestoneItem[] = [
    {
      id: 'ms-market-evidence',
      label: 'Market Evidence Validated',
      status: validatedCount >= 3 ? 'Verified' : researchEntries.length > 0 ? 'In Progress' : 'Pending',
      detail: `${validatedCount} validated of ${researchEntries.length} documented entries`,
    },
    {
      id: 'ms-competitive-map',
      label: 'Competitive Landscape Mapped',
      status: competitors.length >= 5 ? 'Verified' : competitors.length >= 1 ? 'In Progress' : 'Pending',
      detail: `${competitors.length} public platform benchmark${competitors.length === 1 ? '' : 's'} tracked`,
    },
    {
      id: 'ms-unit-economics',
      label: 'Base Unit Economics Modeled',
      status:
        calc && calc.breakEvenStatus === 'achievable'
          ? 'Verified'
          : base
            ? 'In Progress'
            : 'Pending',
      detail:
        calc && calc.breakEvenStatus === 'achievable'
          ? `Modeled break-even at ${formatNumber(calc.breakEvenLeads)} leads/mo`
          : base
            ? 'Assumptions saved; unit economics need tuning'
            : 'Awaiting Base scenario assumptions',
    },
    {
      id: 'ms-operating-actuals',
      label: 'Operating Actuals Tracked',
      status: actuals.weekCount >= 4 ? 'Verified' : actuals.weekCount >= 1 ? 'In Progress' : 'Pending',
      detail:
        actuals.weekCount > 0
          ? `${actuals.weekCount} week${actuals.weekCount === 1 ? '' : 's'} logged · ${formatCurrency(actuals.actualRevenue)} revenue`
          : 'No weekly operating reports logged yet',
    },
    {
      id: 'ms-investor-updates',
      label: 'Published Investor Memos',
      status: publishedCount >= 1 ? 'Verified' : 'Pending',
      detail: `${publishedCount} published report${publishedCount === 1 ? '' : 's'}`,
    },
  ];

  const completedCount = milestones.filter((m) => m.status === 'Verified').length;
  const readinessLabel =
    completedCount >= 4
      ? 'Pilot Evidence Ready'
      : completedCount >= 2
        ? 'Building Validation Base'
        : 'Early Discovery';

  return {
    completedCount,
    totalCount: milestones.length,
    readinessLabel,
    milestones,
  };
}

export interface AutoDraftedReport {
  title: string;
  summary: string;
  problemStatement: string;
  marketOpportunity: string;
  competitiveLandscape: string;
  businessModel: string;
  capitalRequirements: string;
  outstandingQuestions: string;
}

/**
 * Generates an honest quarterly investor memo draft strictly from real
 * logged workspace data—never inventing revenue, market sizes, or quotes.
 */
export function autoDraftQuarterlyInvestorReport(params: {
  weeklyMetrics: WeeklyMetric[];
  assumptions: Partial<Record<ScenarioKey, FinancialAssumption>>;
  researchEntries: ResearchEntry[];
  competitors: CompetitorProfile[];
  risks: RiskEntry[];
  quarterLabel?: string;
}): AutoDraftedReport {
  const { weeklyMetrics, assumptions, researchEntries, competitors, risks } = params;
  const now = new Date();
  const quarter = params.quarterLabel || `Q${Math.floor(now.getUTCMonth() / 3) + 1} ${now.getUTCFullYear()}`;
  const actuals = aggregateWeeklyMetrics(weeklyMetrics);
  const base = assumptions.base;
  const calc = base ? calculateFinancialModel(base) : null;
  const validated = researchEntries.filter((r) => r.reviewStatus === 'Validated');
  const verifiedRisks = risks.filter((r) => r.verificationStatus === 'Verified with source');
  const unverifiedHighRisks = risks.filter((r) => r.impact === 'High' && r.verificationStatus !== 'Verified with source');

  const summary =
    actuals.weekCount > 0
      ? `Across ${actuals.weekCount} logged operating week(s), the team recorded ${formatNumber(actuals.totalEnquiries)} enquiries, ${formatNumber(actuals.qualifiedLeads)} qualified leads, ${formatNumber(actuals.bookings)} confirmed bookings, and ${formatCurrency(actuals.actualRevenue)} in actual revenue against ${formatCurrency(actuals.marketingSpend)} in marketing spend. ${validated.length} of ${researchEntries.length} research findings are validated with review complete.`
      : `Validation phase update for ${quarter}. No weekly operating actuals have been logged yet; current progress reflects ${validated.length} validated research entries out of ${researchEntries.length} total and ${competitors.length} tracked market benchmarks.`;

  const problemResearch = researchEntries
    .filter((r) => r.category.includes('Pain') || r.category.includes('Trust') || r.category.includes('Cost'))
    .slice(0, 3);
  const problemStatement =
    problemResearch.length > 0
      ? problemResearch
          .map((r) => `${r.title} (${r.country}, ${r.reviewStatus}): ${(r.findings || r.description || 'Details pending').slice(0, 180)}`)
          .join('\n')
      : 'Primary patient pain-point and cost-advantage evidence is still being collected. Populate Step 1 research entries before publishing.';

  const marketResearch = researchEntries
    .filter((r) => r.category.includes('Demand') || r.category.includes('Trends'))
    .slice(0, 3);
  const marketOpportunity =
    marketResearch.length > 0
      ? marketResearch
          .map((r) => `${r.title} (${r.country}): ${(r.findings || r.description || 'Pending citation').slice(0, 180)}`)
          .join('\n')
      : 'Target market demand citations have not yet been logged in Step 1. Do not insert unverified TAM/SAM figures.';

  const competitiveLandscape =
    competitors.length > 0
      ? `Tracked ${competitors.length} platform(s): ${competitors.map((c) => c.companyName).join(', ')}. Publicly disclosed funding/revenue remains "Not publicly disclosed" where unavailable.`
      : 'No competitor benchmarks logged yet. Add target platforms in Step 2 before sharing externally.';

  const businessModel =
    base && calc
      ? `Base Case Assumptions (Modeled — not actuals): Coordination fee ${formatCurrency(base.coordinationFeeUsd)} per completed patient, direct variable cost ${formatCurrency(base.directVariableCostUsd)}, CPL ${formatCurrency(base.marketingCostPerLeadUsd)}, fixed overhead ${formatCurrency(base.fixedOverheadPerMonthUsd)}/mo. Modeled monthly revenue ${formatCurrency(calc.grossRevenue)}, operating result ${formatCurrency(calc.operatingResult)}, break-even ${calc.breakEvenStatus === 'achievable' ? `${formatNumber(calc.breakEvenLeads)} leads/mo` : 'not achievable with current assumptions'}.`
      : 'Base scenario assumptions have not yet been saved in Financial Model.';

  const capitalRequirements =
    base && calc
      ? `Current modeled monthly fixed overhead is ${formatCurrency(base.fixedOverheadPerMonthUsd)} plus ${formatCurrency(calc.marketingSpend)} in monthly acquisition spend. Confirm exact pilot capital ask and runway duration prior to publication.`
      : 'Pending Base financial model to estimate pilot burn and capital requirements.';

  const outstandingQuestions = [
    unverifiedHighRisks.length > 0
      ? `${unverifiedHighRisks.length} high-impact risk item(s) still require source verification (${verifiedRisks.length} total risks verified).`
      : verifiedRisks.length > 0
        ? `All high-impact items currently logged have source verification (${verifiedRisks.length} verified risks).`
        : 'Legal/regulatory risk review items are still being populated.',
    actuals.weekCount === 0
      ? 'Need first 4 weeks of logged actual conversion data to validate modeled funnel assumptions.'
      : `Continue tracking actual conversion vs modeled ${base ? `${base.bookingConversionPct}%` : 'target'} booking rate.`,
  ].join('\n');

  return {
    title: `${quarter} Investor Validation Update`,
    summary,
    problemStatement,
    marketOpportunity,
    competitiveLandscape,
    businessModel,
    capitalRequirements,
    outstandingQuestions,
  };
}

export interface InvestorSectionVisibility {
  summary: boolean;
  problemStatement: boolean;
  marketOpportunity: boolean;
  competitiveLandscape: boolean;
  businessModel: boolean;
  capitalRequirements: boolean;
  outstandingQuestions: boolean;
  actualMetrics: boolean;
  baseProjection: boolean;
  riskSummary: boolean;
}

export const DEFAULT_REPORT_SECTION_VISIBILITY: InvestorSectionVisibility = {
  summary: true,
  problemStatement: true,
  marketOpportunity: true,
  competitiveLandscape: true,
  businessModel: true,
  capitalRequirements: true,
  outstandingQuestions: true,
  actualMetrics: true,
  baseProjection: true,
  riskSummary: true,
};

export interface MemberWorkloadRow {
  uid: string;
  displayName: string;
  role: TeamMember['role'];
  status: TeamMember['status'];
  activeTasks: number;
  completedTasks: number;
  assignedSteps: number;
  overdueSteps: number;
  assignedHospitals: number;
  totalOpenItems: number;
}

export function computeMemberWorkloads(params: {
  teamMembers: TeamMember[];
  tasks: TaskItem[];
  stepWorkflows: Record<string, StepWorkflowDoc>;
  providers: ProviderProfile[];
  todayIso?: string;
}): MemberWorkloadRow[] {
  const today = params.todayIso || new Date().toISOString().slice(0, 10);

  return params.teamMembers.map((tm) => {
    const memberTasks = params.tasks.filter((t) => t.assigneeUid === tm.uid);
    const activeTasks = memberTasks.filter((t) => t.status !== 'Done').length;
    const completedTasks = memberTasks.filter((t) => t.status === 'Done').length;
    const memberSteps = Object.values(params.stepWorkflows).filter((s) => s.ownerUid === tm.uid);
    const assignedSteps = memberSteps.length;
    const overdueSteps = memberSteps.filter(
      (s) => s.dueDate && s.dueDate < today && s.approvalStatus !== 'approved'
    ).length;
    const assignedHospitals = params.providers.filter((p) => p.assignedMemberUid === tm.uid).length;

    return {
      uid: tm.uid,
      displayName: tm.displayName,
      role: tm.role,
      status: tm.status,
      activeTasks,
      completedTasks,
      assignedSteps,
      overdueSteps,
      assignedHospitals,
      totalOpenItems: activeTasks + memberSteps.filter((s) => s.approvalStatus !== 'approved').length,
    };
  });
}

export interface RolePermissionRow {
  capability: string;
  founder_1: string;
  founder_2: string;
  co_founder: string;
  researcher: string;
  investor: string;
}

export function buildRolePermissionMatrix(): RolePermissionRow[] {
  return [
    {
      capability: 'Manage team roles & invites',
      founder_1: 'Full',
      founder_2: 'View',
      co_founder: '—',
      researcher: '—',
      investor: '—',
    },
    {
      capability: 'Investor visibility toggles',
      founder_1: 'Full',
      founder_2: '—',
      co_founder: '—',
      researcher: '—',
      investor: '—',
    },
    {
      capability: 'Approve steps & Value Chain lock',
      founder_1: 'Full',
      founder_2: 'Full',
      co_founder: 'Submit',
      researcher: 'Submit',
      investor: 'Hidden',
    },
    {
      capability: 'Edit financial model & weekly actuals',
      founder_1: 'Full',
      founder_2: 'Full',
      co_founder: 'Edit',
      researcher: 'View',
      investor: 'Scoped',
    },
    {
      capability: 'Research, competitors & risk register',
      founder_1: 'Full',
      founder_2: 'Full',
      co_founder: 'Edit',
      researcher: 'Edit',
      investor: 'Scoped',
    },
    {
      capability: 'Hospital CRM & outreach pipeline',
      founder_1: 'Full',
      founder_2: 'Full',
      co_founder: 'Edit',
      researcher: 'Edit',
      investor: 'Hidden',
    },
    {
      capability: 'Tasks & Activity Audit Log',
      founder_1: 'Full',
      founder_2: 'Full',
      co_founder: 'Edit / View',
      researcher: 'Edit / View',
      investor: 'Hidden',
    },
    {
      capability: 'Publish Investor Reports',
      founder_1: 'Full',
      founder_2: 'Full',
      co_founder: 'View',
      researcher: 'View',
      investor: 'Published only',
    },
  ];
}

export interface ActivityLogFilterOptions {
  search: string;
  actorUid: string;
  recordType: string;
  dateRange: 'all' | 'today' | '7d' | '30d' | 'custom';
  fromDate?: string;
  toDate?: string;
  nowMs?: number;
}

function getLogTimeMs(log: ActivityLog): number | null {
  if (log.createdAt?.toMillis) return log.createdAt.toMillis();
  if (log.createdAt?.toDate) return log.createdAt.toDate().getTime();
  return null;
}

export function filterActivityLogs(logs: ActivityLog[], opts: ActivityLogFilterOptions): ActivityLog[] {
  const q = opts.search.trim().toLowerCase();
  const now = opts.nowMs ?? Date.now();
  const dayMs = 86_400_000;

  let minMs: number | null = null;
  let maxMs: number | null = null;

  if (opts.dateRange === 'today') {
    const startOfDay = new Date(now);
    startOfDay.setUTCHours(0, 0, 0, 0);
    minMs = startOfDay.getTime();
  } else if (opts.dateRange === '7d') {
    minMs = now - 7 * dayMs;
  } else if (opts.dateRange === '30d') {
    minMs = now - 30 * dayMs;
  } else if (opts.dateRange === 'custom') {
    if (opts.fromDate) minMs = Date.parse(`${opts.fromDate}T00:00:00Z`);
    if (opts.toDate) maxMs = Date.parse(`${opts.toDate}T23:59:59Z`);
  }

  return logs.filter((l) => {
    if (opts.actorUid && opts.actorUid !== 'all' && l.actorUid !== opts.actorUid) return false;
    if (opts.recordType && opts.recordType !== 'all' && l.recordType !== opts.recordType) return false;

    if (minMs !== null || maxMs !== null) {
      const t = getLogTimeMs(l);
      if (t === null) return false;
      if (minMs !== null && t < minMs) return false;
      if (maxMs !== null && t > maxMs) return false;
    }

    if (!q) return true;
    return (
      l.actorName.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.recordName.toLowerCase().includes(q) ||
      l.recordType.toLowerCase().includes(q) ||
      (l.newValue || '').toLowerCase().includes(q)
    );
  });
}

export function filterRoleChangeLogs(logs: ActivityLog[]): ActivityLog[] {
  return logs.filter(
    (l) =>
      l.recordType === 'teamMembers' ||
      l.recordType === 'invites' ||
      l.action.toLowerCase().includes('role') ||
      l.action.toLowerCase().includes('invit')
  );
}

export interface DashboardGoalsConfig {
  validatedResearchTarget: number;
  partneredHospitalsTarget: number;
  loggedWeeksTarget: number;
  qualifiedLeadsTarget: number;
}

export const DEFAULT_DASHBOARD_GOALS: DashboardGoalsConfig = {
  validatedResearchTarget: 5,
  partneredHospitalsTarget: 3,
  loggedWeeksTarget: 4,
  qualifiedLeadsTarget: 50,
};

export interface DashboardGoalProgressItem {
  id: keyof DashboardGoalsConfig;
  label: string;
  actual: number;
  target: number;
  pct: number;
  met: boolean;
}

export function computeDashboardGoals(params: {
  goals: DashboardGoalsConfig;
  validatedResearchCount: number;
  partneredHospitalsCount: number;
  loggedWeeksCount: number;
  qualifiedLeadsCount: number;
  includeHospitals: boolean;
}): DashboardGoalProgressItem[] {
  const safePct = (actual: number, target: number) =>
    target <= 0 ? 100 : Math.min(100, Math.round((actual / target) * 100));

  const items: DashboardGoalProgressItem[] = [
    {
      id: 'validatedResearchTarget',
      label: 'Validated Research Entries',
      actual: params.validatedResearchCount,
      target: params.goals.validatedResearchTarget,
      pct: safePct(params.validatedResearchCount, params.goals.validatedResearchTarget),
      met: params.validatedResearchCount >= params.goals.validatedResearchTarget,
    },
    {
      id: 'loggedWeeksTarget',
      label: 'Weekly Actuals Logged',
      actual: params.loggedWeeksCount,
      target: params.goals.loggedWeeksTarget,
      pct: safePct(params.loggedWeeksCount, params.goals.loggedWeeksTarget),
      met: params.loggedWeeksCount >= params.goals.loggedWeeksTarget,
    },
    {
      id: 'qualifiedLeadsTarget',
      label: 'Qualified Leads (Logged Period)',
      actual: params.qualifiedLeadsCount,
      target: params.goals.qualifiedLeadsTarget,
      pct: safePct(params.qualifiedLeadsCount, params.goals.qualifiedLeadsTarget),
      met: params.qualifiedLeadsCount >= params.goals.qualifiedLeadsTarget,
    },
  ];

  if (params.includeHospitals) {
    items.splice(1, 0, {
      id: 'partneredHospitalsTarget',
      label: 'Partnered Hospitals',
      actual: params.partneredHospitalsCount,
      target: params.goals.partneredHospitalsTarget,
      pct: safePct(params.partneredHospitalsCount, params.goals.partneredHospitalsTarget),
      met: params.partneredHospitalsCount >= params.goals.partneredHospitalsTarget,
    });
  }

  return items;
}
