import type {
  CompetitorProfile,
  DocumentRecord,
  FinancialAssumption,
  NavPageId,
  ProviderProfile,
  ResearchEntry,
  RiskEntry,
  TaskItem,
  ValueChainStateDoc,
  WeeklyMetric,
} from '../types/models';
import { calculateFinancialModel } from './financialModel';
import { parseBudgetBands } from './selectionTools';
import { evaluateValueChain, ROUTE_CORRIDORS, type RouteCorridorId } from './valueChain';

/* ========================================================================
 * 1. Weekly Operating Analytics, Alerts & Executive Summary Generator
 * ====================================================================== */

export interface WeeklyTrendPoint {
  week: string;
  enquiries: number;
  qualified: number;
  bookings: number;
  completed: number;
  revenueUsd: number;
  spendUsd: number;
  qualRatePct: number;
  bookingConvPct: number;
  cacUsd: number;
  readyCash: number;
  financingNeeded: number;
  underBudget: number;
  unknown: number;
}

export interface WeeklyCacAlert {
  severity: 'ok' | 'warning' | 'critical' | 'no_data';
  headline: string;
  detail: string;
  actualCacPerBooking: number | null;
  targetContributionPerPatient: number | null;
}

export function buildWeeklyTrendSeries(weeklyMetrics: WeeklyMetric[]): WeeklyTrendPoint[] {
  return [...weeklyMetrics]
    .sort((a, b) => a.reportingWeek.localeCompare(b.reportingWeek))
    .map((w) => {
      const bands = parseBudgetBands(w.notes);
      const qualRatePct = w.newEnquiries > 0 ? Math.round((w.qualifiedLeads / w.newEnquiries) * 100) : 0;
      const bookingConvPct = w.qualifiedLeads > 0 ? Math.round((w.bookingsConfirmed / w.qualifiedLeads) * 100) : 0;
      const cacUsd = w.bookingsConfirmed > 0 ? Math.round(w.marketingSpendUsd / w.bookingsConfirmed) : 0;
      return {
        week: w.reportingWeek,
        enquiries: w.newEnquiries,
        qualified: w.qualifiedLeads,
        bookings: w.bookingsConfirmed,
        completed: w.treatmentsCompleted,
        revenueUsd: w.actualRevenueUsd,
        spendUsd: w.marketingSpendUsd,
        qualRatePct,
        bookingConvPct,
        cacUsd,
        readyCash: bands?.readyCash ?? 0,
        financingNeeded: bands?.financingNeeded ?? 0,
        underBudget: bands?.underBudget ?? 0,
        unknown: bands?.unknown ?? 0,
      };
    });
}

export function evaluateWeeklyCacAlert(
  weeklyMetrics: WeeklyMetric[],
  baseAssumption?: FinancialAssumption
): WeeklyCacAlert {
  if (weeklyMetrics.length === 0) {
    return {
      severity: 'no_data',
      headline: 'No actual weeks logged yet',
      detail: 'Log at least one ISO week to monitor real acquisition cost against fee contribution.',
      actualCacPerBooking: null,
      targetContributionPerPatient: null,
    };
  }

  const totalSpend = weeklyMetrics.reduce((s, w) => s + (w.marketingSpendUsd || 0), 0);
  const totalBookings = weeklyMetrics.reduce((s, w) => s + (w.bookingsConfirmed || 0), 0);
  const targetContribution = baseAssumption
    ? Math.max(0, baseAssumption.coordinationFeeUsd - baseAssumption.directVariableCostUsd)
    : null;

  if (totalBookings === 0) {
    return totalSpend > 0
      ? {
          severity: 'warning',
          headline: `$${totalSpend.toLocaleString()} spent with 0 confirmed bookings`,
          detail: 'Pause broad ad spend and verify Step 1 budget readiness & hospital quote turnaround before scaling.',
          actualCacPerBooking: null,
          targetContributionPerPatient: targetContribution,
        }
      : {
          severity: 'no_data',
          headline: 'Bookings and marketing spend are both $0',
          detail: 'Record paid/organic spend and confirmed bookings to compute acquisition payback.',
          actualCacPerBooking: null,
          targetContributionPerPatient: targetContribution,
        };
  }

  const actualCac = Math.round(totalSpend / totalBookings);

  if (targetContribution === null || targetContribution <= 0) {
    return {
      severity: 'warning',
      headline: `Actual CAC per booking: $${actualCac.toLocaleString()}`,
      detail: 'Save a positive Step 4 Base coordination fee minus direct variable cost to enable payback alerts.',
      actualCacPerBooking: actualCac,
      targetContributionPerPatient: targetContribution,
    };
  }

  if (actualCac > targetContribution) {
    return {
      severity: 'critical',
      headline: `CAC alert: $${actualCac.toLocaleString()} / booking exceeds $${targetContribution.toLocaleString()} contribution`,
      detail: 'You are losing money on acquisition before fixed overhead. Tighten targeting or improve quote-to-booking conversion.',
      actualCacPerBooking: actualCac,
      targetContributionPerPatient: targetContribution,
    };
  }

  if (actualCac >= targetContribution * 0.75) {
    return {
      severity: 'warning',
      headline: `CAC approaching ceiling: $${actualCac.toLocaleString()} vs $${targetContribution.toLocaleString()} contribution`,
      detail: 'Acquisition consumes 75%+ of patient contribution margin, leaving limited room for overhead.',
      actualCacPerBooking: actualCac,
      targetContributionPerPatient: targetContribution,
    };
  }

  return {
    severity: 'ok',
    headline: `Healthy CAC payback: $${actualCac.toLocaleString()} vs $${targetContribution.toLocaleString()} contribution`,
    detail: `Leaves $${(targetContribution - actualCac).toLocaleString()} per booked patient toward fixed overhead & margin.`,
    actualCacPerBooking: actualCac,
    targetContributionPerPatient: targetContribution,
  };
}

export function generateWeeklyExecutiveSummary(
  weeklyMetrics: WeeklyMetric[],
  baseAssumption?: FinancialAssumption
): string {
  if (weeklyMetrics.length === 0) {
    return 'No weekly operating metrics have been logged yet.';
  }
  const sorted = [...weeklyMetrics].sort((a, b) => a.reportingWeek.localeCompare(b.reportingWeek));
  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const qualRate = latest.newEnquiries > 0 ? Math.round((latest.qualifiedLeads / latest.newEnquiries) * 100) : 0;
  const bookRate = latest.qualifiedLeads > 0 ? Math.round((latest.bookingsConfirmed / latest.qualifiedLeads) * 100) : 0;
  const alert = evaluateWeeklyCacAlert([latest], baseAssumption);
  const deltaText = prev
    ? ` (vs ${prev.reportingWeek}: ${latest.qualifiedLeads - prev.qualifiedLeads >= 0 ? '+' : ''}${latest.qualifiedLeads - prev.qualifiedLeads} qualified leads, ${latest.bookingsConfirmed - prev.bookingsConfirmed >= 0 ? '+' : ''}${latest.bookingsConfirmed - prev.bookingsConfirmed} bookings)`
    : '';

  return [
    `Weekly Executive Brief — ${latest.reportingWeek}${latest.country ? ` (${latest.country})` : ''}`,
    `Funnel: ${latest.newEnquiries} enquiries -> ${latest.qualifiedLeads} qualified (${qualRate}%) -> ${latest.providerQuotesRequested} quotes -> ${latest.bookingsConfirmed} bookings (${bookRate}%) -> ${latest.treatmentsCompleted} completed${deltaText}.`,
    `Cash: $${latest.actualRevenueUsd.toLocaleString()} collected vs $${latest.marketingSpendUsd.toLocaleString()} marketing spend.`,
    `Unit economics check: ${alert.headline}.`,
  ].join('\n');
}

/* ========================================================================
 * 2. Risk Heatmap Matrix & Jurisdiction Compliance Checklists
 * ====================================================================== */

export type RiskLevel = 'Low' | 'Medium' | 'High';

export function buildRiskHeatmap(risks: RiskEntry[]): Record<string, RiskEntry[]> {
  const map: Record<string, RiskEntry[]> = {};
  const levels: RiskLevel[] = ['Low', 'Medium', 'High'];
  for (const l of levels) {
    for (const i of levels) {
      map[`${l}_${i}`] = [];
    }
  }
  for (const r of risks) {
    const key = `${r.likelihood}_${r.impact}`;
    if (!map[key]) map[key] = [];
    map[key].push(r);
  }
  return map;
}

export function isRiskReviewOverdue(risk: RiskEntry, staleDays = 90, nowMs = Date.now()): boolean {
  const updatedMs = risk.updatedAt?.toMillis?.();
  if (!updatedMs) return false;
  return (nowMs - updatedMs) / (1000 * 60 * 60 * 24) > staleDays;
}

export interface ComplianceCheckItem {
  id: string;
  jurisdiction: string;
  label: string;
  note: string;
}

export const JURISDICTION_COMPLIANCE_CHECKLIST: ComplianceCheckItem[] = [
  { id: 'us_hipaa', jurisdiction: 'United States', label: 'Confirm non-covered-entity / zero-PHI intake design', note: 'Do not store US patient medical records or diagnoses in this workspace; verify HIPAA business associate boundaries with counsel.' },
  { id: 'us_ftc', jurisdiction: 'United States', label: 'Verify FTC truth-in-advertising disclosures', note: 'Price savings claims and hospital outcome statements must be substantiated and free of misleading guarantees.' },
  { id: 'us_stark', jurisdiction: 'United States', label: 'Check state fee-splitting & referral laws', note: 'Confirm cross-border hospital coordination fee structure with qualified healthcare counsel.' },
  { id: 'uk_asa', jurisdiction: 'United Kingdom', label: 'Review ASA / CAP medical marketing rules', note: 'Avoid implying guaranteed NHS follow-up or unverified clinical success rates.' },
  { id: 'uk_gdpr', jurisdiction: 'United Kingdom', label: 'Confirm UK GDPR international data transfer rules', note: 'Document data minimization and explicit patient consent before sharing any non-anonymous contact info.' },
  { id: 'ca_pipeda', jurisdiction: 'Canada', label: 'Review PIPEDA / provincial privacy disclosures', note: 'Clarify to Canadian patients which services remain outside provincial healthcare coverage.' },
  { id: 'me_licensing', jurisdiction: 'UAE / Middle East', label: 'Confirm DHA / local marketing & representative limits', note: 'Verify whether promoting overseas hospital packages locally requires a licensed partner or permit.' },
  { id: 'in_nabh', jurisdiction: 'India', label: 'Verify partner hospital JCI / NABH accreditation currency', note: 'Record accreditation ID and renewal date before referring patients.' },
  { id: 'in_evisa', jurisdiction: 'India', label: 'Document Indian e-Medical Visa invitation SOP', note: 'Confirm partner international desk issues timely visa invitation letters for patient & medical attendant.' },
  { id: 'in_dpdp', jurisdiction: 'India', label: 'Check India DPDP Act privacy & consent readiness', note: 'Align intake notice and cross-border handling with India Digital Personal Data Protection requirements.' },
];

/* ========================================================================
 * 3. Cross-Corridor Scorecard, Cash Runway & Marketing ROI Estimator
 * ====================================================================== */

export interface CorridorScorecardRow {
  corridorId: RouteCorridorId;
  label: string;
  origin: string;
  flightHours: string;
  survivalPct: number;
  ethicalDangerCount: number;
  criticalCount: number;
  validatedResearch: number;
  weeklyLeads: number;
  weeklyBookings: number;
  weeklyRevenueUsd: number;
  monthlyRevenueAtRiskUsd: number | null;
  locked: boolean;
}

export function buildFiveCorridorScorecard(params: {
  valueChainStates: Record<string, ValueChainStateDoc>;
  researchEntries: ResearchEntry[];
  weeklyMetrics: WeeklyMetric[];
  monthlyBaseRevenueUsd: number | null;
}): CorridorScorecardRow[] {
  return ROUTE_CORRIDORS.map((c) => {
    const state = params.valueChainStates[c.id];
    const vc = evaluateValueChain({
      corridorId: c.id,
      probabilityOverrides: state?.overrides,
      monthlyBaseRevenueUsd: params.monthlyBaseRevenueUsd ?? undefined,
    });
    const originLower = c.origin.toLowerCase().split(' / ')[0];
    const validatedResearch = params.researchEntries.filter(
      (r) =>
        r.reviewStatus === 'Validated' &&
        ((r.country || '').toLowerCase().includes(originLower) || r.country === 'All Markets')
    ).length;
    const corridorWeeks = params.weeklyMetrics.filter((w) =>
      (w.country || '').toLowerCase().includes(originLower)
    );
    const weeklyLeads = corridorWeeks.reduce((s, w) => s + (w.qualifiedLeads || 0), 0);
    const weeklyBookings = corridorWeeks.reduce((s, w) => s + (w.bookingsConfirmed || 0), 0);
    const weeklyRevenueUsd = corridorWeeks.reduce((s, w) => s + (w.actualRevenueUsd || 0), 0);
    const criticalCount = vc.scenarios.filter((s) => s.severityBand === 'Critical').length;

    return {
      corridorId: c.id,
      label: c.label,
      origin: c.origin,
      flightHours: c.flightHours,
      survivalPct: Math.round(vc.cumulativeCompletionPct),
      ethicalDangerCount: vc.ethicalDangerCount,
      criticalCount,
      validatedResearch,
      weeklyLeads,
      weeklyBookings,
      weeklyRevenueUsd,
      monthlyRevenueAtRiskUsd: vc.totalMonthlyRevenueAtRiskUsd,
      locked: Boolean(state?.locked),
    };
  });
}

export interface RunwayMonthPoint {
  month: string;
  cashBalanceUsd: number;
  netMonthlyUsd: number;
  zeroLine: number;
}

export function buildCashRunwaySeries(params: {
  startingCashUsd: number;
  monthlyNetOperatingUsd: number;
  months?: number;
}): { series: RunwayMonthPoint[]; runwayMonths: number | null; cashFlowPositive: boolean } {
  const totalMonths = params.months ?? 12;
  const starting = Math.max(0, Number(params.startingCashUsd) || 0);
  const net = Number(params.monthlyNetOperatingUsd) || 0;
  const series: RunwayMonthPoint[] = [];
  let balance = starting;
  let depletedAt: number | null = null;

  for (let m = 1; m <= totalMonths; m++) {
    balance = Math.round(balance + net);
    if (depletedAt === null && balance <= 0) {
      depletedAt = m;
    }
    series.push({
      month: `M${m}`,
      cashBalanceUsd: balance,
      netMonthlyUsd: Math.round(net),
      zeroLine: 0,
    });
  }

  const cashFlowPositive = net >= 0;
  const runwayMonths = cashFlowPositive ? null : net < 0 ? Math.max(0, Math.floor(starting / Math.abs(net))) : null;
  return { series, runwayMonths, cashFlowPositive };
}

export interface ChannelRoiInput {
  channelName: string;
  monthlyBudgetUsd: number;
  estimatedCplUsd: number;
  bookingConvPct: number;
  completionPct: number;
  coordinationFeeUsd: number;
  directVariableCostUsd: number;
}

export function evaluateChannelRoi(input: ChannelRoiInput) {
  const leads = input.estimatedCplUsd > 0 ? input.monthlyBudgetUsd / input.estimatedCplUsd : 0;
  const model = calculateFinancialModel({
    qualifiedLeadsPerMonth: leads,
    bookingConversionPct: input.bookingConvPct,
    treatmentCompletionPct: input.completionPct,
    coordinationFeeUsd: input.coordinationFeeUsd,
    directVariableCostUsd: input.directVariableCostUsd,
    marketingCostPerLeadUsd: input.estimatedCplUsd,
    fixedOverheadPerMonthUsd: 0,
  });
  const roiPct =
    input.monthlyBudgetUsd > 0
      ? Math.round((model.operatingResult / input.monthlyBudgetUsd) * 100)
      : 0;
  return {
    leads: Math.round(leads * 10) / 10,
    bookings: Math.round(model.bookings * 10) / 10,
    completed: Math.round(model.completedPatients * 10) / 10,
    grossRevenueUsd: Math.round(model.grossRevenue),
    netContributionUsd: Math.round(model.operatingResult),
    roiPct,
  };
}

/* ========================================================================
 * 4. Global Workspace Search Index
 * ====================================================================== */

export interface GlobalSearchHit {
  id: string;
  kind: 'Page' | 'Research' | 'Competitor' | 'Hospital' | 'Risk' | 'Task' | 'Document';
  title: string;
  subtitle: string;
  pageId: NavPageId;
}

const SEARCHABLE_PAGES: Array<{ id: NavPageId; title: string; subtitle: string; investorSafe?: boolean }> = [
  { id: 'hub', title: 'Visual Hub', subtitle: 'Founder Review Queue & 5-Step Journey' },
  { id: 'value_chain', title: 'Value Chain & Risks', subtitle: 'Probabilistic risk map, gates & travel checklist' },
  { id: 'research', title: 'Market Research (Step 1)', subtitle: 'Research entries & source extraction queue', investorSafe: true },
  { id: 'competitors', title: 'Competitors (Step 2)', subtitle: 'Transparency chart & side-by-side compare', investorSafe: true },
  { id: 'providers', title: 'Hospital CRM (Step 3)', subtitle: 'Weighted scorecards, Quote SLA & outreach templates' },
  { id: 'financials', title: 'Financial Model (Step 4)', subtitle: 'Unit economics, corridor scorecard & cash runway', investorSafe: true },
  { id: 'weekly', title: 'Weekly Actuals (Step 5)', subtitle: 'WoW funnel trends, CAC alerts & budget bands' },
  { id: 'dashboard', title: 'Analytics Dashboard', subtitle: 'Executive overview & KPI tracking', investorSafe: true },
  { id: 'market', title: 'Market Analysis', subtitle: 'Proximity & priority quadrant matrix', investorSafe: true },
  { id: 'risk', title: 'Risk & Compliance', subtitle: '3x3 heatmap & jurisdiction compliance checklists', investorSafe: true },
  { id: 'documents', title: 'Documents & Legal Pack', subtitle: 'File library, MOU & patient disclaimer templates', investorSafe: true },
  { id: 'tasks', title: 'Tasks & Collaboration', subtitle: 'Kanban board & validation action items' },
  { id: 'investor', title: 'Investor Reports', subtitle: 'Published updates & investor PDF exports', investorSafe: true },
  { id: 'agents', title: 'Five-Agent Analysis', subtitle: 'Multi-perspective decision review', investorSafe: true },
  { id: 'team', title: 'Team Management', subtitle: 'Roles, invites & member permissions' },
  { id: 'activity', title: 'Activity Log', subtitle: 'Immutable audit trail' },
  { id: 'settings', title: 'Settings', subtitle: 'Workspace & integration configuration', investorSafe: true },
];

export function buildGlobalSearchResults(params: {
  query: string;
  isInvestor: boolean;
  researchEntries: ResearchEntry[];
  competitors: CompetitorProfile[];
  providers: ProviderProfile[];
  risks: RiskEntry[];
  tasks: TaskItem[];
  documents: DocumentRecord[];
  limit?: number;
}): GlobalSearchHit[] {
  const q = params.query.trim().toLowerCase();
  const max = params.limit ?? 20;
  const hits: GlobalSearchHit[] = [];

  for (const p of SEARCHABLE_PAGES) {
    if (params.isInvestor && !p.investorSafe) continue;
    if (!q || p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q)) {
      hits.push({ id: `page-${p.id}`, kind: 'Page', title: p.title, subtitle: p.subtitle, pageId: p.id });
    }
  }

  if (q) {
    for (const r of params.researchEntries) {
      if (`${r.title} ${r.country} ${r.category} ${r.findings || ''}`.toLowerCase().includes(q)) {
        hits.push({ id: `res-${r.id}`, kind: 'Research', title: r.title, subtitle: `${r.country} · ${r.reviewStatus}`, pageId: 'research' });
      }
    }
    for (const c of params.competitors) {
      if (`${c.companyName} ${c.headquarters || ''} ${c.businessModel || ''}`.toLowerCase().includes(q)) {
        hits.push({ id: `cmp-${c.id}`, kind: 'Competitor', title: c.companyName, subtitle: c.headquarters || 'Competitor profile', pageId: 'competitors' });
      }
    }
    if (!params.isInvestor) {
      for (const p of params.providers) {
        if (`${p.name} ${p.city} ${p.specialties || ''}`.toLowerCase().includes(q)) {
          hits.push({ id: `prv-${p.id}`, kind: 'Hospital', title: p.name, subtitle: `${p.city} · ${p.partnershipStatus}`, pageId: 'providers' });
        }
      }
      for (const t of params.tasks) {
        if (`${t.title} ${t.assigneeName || ''} ${t.status}`.toLowerCase().includes(q)) {
          hits.push({ id: `tsk-${t.id}`, kind: 'Task', title: t.title, subtitle: `${t.status} · ${t.assigneeName || 'Unassigned'}`, pageId: 'tasks' });
        }
      }
    }
    for (const rk of params.risks) {
      if (`${rk.title} ${rk.domain} ${rk.country}`.toLowerCase().includes(q)) {
        hits.push({ id: `rsk-${rk.id}`, kind: 'Risk', title: rk.title, subtitle: `${rk.country} · ${rk.impact} impact`, pageId: 'risk' });
      }
    }
    for (const d of params.documents) {
      if (`${d.fileName} ${d.category} ${d.description || ''}`.toLowerCase().includes(q)) {
        hits.push({ id: `doc-${d.id}`, kind: 'Document', title: d.fileName, subtitle: `${d.category} · ${d.reviewStatus}`, pageId: 'documents' });
      }
    }
  }

  return hits.slice(0, max);
}

/* ========================================================================
 * 5. Printable Pilot Legal & Document Pack Templates (Drafts for Counsel)
 * ====================================================================== */

export interface LegalTemplateDoc {
  id: 'facilitator_disclaimer' | 'hospital_mou' | 'patient_consent_notice';
  title: string;
  subtitle: string;
  body: string;
}

export function buildPilotLegalTemplates(orgName = 'MedTravel Intelligence'): LegalTemplateDoc[] {
  const dateStr = new Date().toISOString().slice(0, 10);
  return [
    {
      id: 'facilitator_disclaimer',
      title: 'Non-Medical Facilitator Disclaimer (Draft)',
      subtitle: 'Patient acknowledgement clarifying logistics-only coordination role',
      body: `DRAFT FOR QUALIFIED LEGAL COUNSEL REVIEW — ${dateStr}

1. NON-MEDICAL ROLE
${orgName} ("Facilitator") acts solely as an administrative and travel coordination facilitator. Facilitator is NOT a licensed hospital, physician, insurer, or healthcare provider and does not diagnose conditions, prescribe treatment, or provide medical advice.

2. INDEPENDENT CLINICAL DECISIONS
All clinical evaluations, surgical suitability decisions, informed consent discussions, complication management, and fit-to-fly clearances occur strictly between the patient and the independent treating hospital/physician in India.

3. COST TRANSPARENCY & CONTINGENCY
Package estimates are issued by partner hospitals and exclude unexpected clinical extensions, additional diagnostics, or personal travel changes unless expressly itemized in writing. Patients are advised to maintain a minimum 15% financial contingency reserve.

4. EMERGENCY & URGENT CARE
Patients experiencing urgent or unstable medical symptoms must seek immediate local emergency medical services and must NOT travel internationally for elective care.

5. PRIVACY & DATA MINIMIZATION
Do not email or upload unprotected medical records or sensitive personal identifiers to general business research forms.

Patient Acknowledgement: ______________________   Date: ______________`,
    },
    {
      id: 'hospital_mou',
      title: 'Partner Hospital International Desk MOU (Starter Outline)',
      subtitle: 'Key SLA, transparency, and patient-safety clauses for hospital counsel',
      body: `DRAFT OUTLINE FOR COUNSEL REVIEW — ${dateStr}

PARTIES: ${orgName} ("Coordinator") and [Partner Hospital Legal Name], [City, India] ("Hospital").

1. ACCREDITATION REPRESENTATION
Hospital confirms active [JCI / NABH] accreditation (ID: ____________, Valid through: __________) and agrees to notify Coordinator immediately of any suspension or lapse.

2. QUOTE TURNAROUND SLA & ITEMIZATION
Hospital International Desk targets written, itemized package estimates within [24 / 48] business hours, clearly specifying: (a) inclusions & room class, (b) exclusions, (c) expected inpatient stay, and (d) complication/extra-day billing rates.

3. VISA & LOGISTICS SUPPORT
Hospital provides timely e-Medical Visa invitation letters for approved patients and designated medical attendants, airport pickup coordination, and dedicated English-speaking desk point of contact.

4. CLINICAL CONTINUITY & DISCHARGE
Hospital delivers a complete digital discharge summary, implant/medication list, imaging files, signed fit-to-fly clearance, and agreed 14-day/30-day remote follow-up scheduling before departure.

5. FEE COMPLIANCE
Any coordination or administrative fee arrangements comply with applicable Indian and origin-country anti-kickback, fee-splitting, and disclosure regulations.

Coordinator Signatory: ______________________   Hospital Signatory: ______________________`,
    },
    {
      id: 'patient_consent_notice',
      title: 'Patient Informed Coordination & Privacy Notice (Draft)',
      subtitle: 'Pre-quote checklist & cross-border coordination confirmation',
      body: `DRAFT FOR COUNSEL REVIEW — ${dateStr}

Before ${orgName} requests an itemized hospital estimate on your behalf, please confirm the following:

[ ] My planned procedure is non-urgent and elective; I have no active emergency symptoms.
[ ] I understand ${orgName} coordinates logistics and hospital introductions only — not medical advice.
[ ] I have reviewed total estimated costs including flights, companion travel, recovery stay, and a 15% buffer.
[ ] I understand home-country follow-up care and insurance coverage may not apply to elective overseas treatment.
[ ] I consent to sharing only the minimum required contact details directly with the selected accredited hospital desk.

Signature: ______________________   Date: ______________`,
    },
  ];
}
