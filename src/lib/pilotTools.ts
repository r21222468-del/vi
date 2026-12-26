import type {
  CompetitorProfile,
  FinancialAssumption,
  NavPageId,
  ProviderProfile,
  ResearchEntry,
  ResearchSource,
  RiskEntry,
  StepWorkflowDoc,
  WeeklyMetric,
} from '../types/models';
import { aggregateWeeklyMetrics } from './metrics';
import {
  BUDGET_THRESHOLD_PRESETS,
  computeHospitalScorecard,
  type HospitalScorecardRatings,
} from './selectionTools';
import { evaluateValueChain, type EvaluatedScenario, type RouteCorridorId } from './valueChain';

/* ========================================================================
 * 1. Hypothesis vs Actual Conversion Calibration & Evidence Linking
 * ====================================================================== */

export interface CalibrationRow {
  metric: string;
  hypothesisPct: number | null;
  actualPct: number | null;
  deltaPct: number | null; // actual - hypothesis
  status: 'on_track' | 'lagging' | 'beating' | 'no_actuals';
  note: string;
}

export interface ValueChainCalibrationSummary {
  weekCount: number;
  hasActuals: boolean;
  rows: CalibrationRow[];
  lagCount: number;
  headline: string;
}

export function computeHypothesisVsActuals(params: {
  corridorId: RouteCorridorId;
  probabilityOverrides?: Record<string, number>;
  baseAssumption?: FinancialAssumption;
  weeklyMetrics: WeeklyMetric[];
}): ValueChainCalibrationSummary {
  const vc = evaluateValueChain({
    corridorId: params.corridorId,
    probabilityOverrides: params.probabilityOverrides,
  });
  const agg = aggregateWeeklyMetrics(params.weeklyMetrics);
  const hasActuals = params.weeklyMetrics.length > 0 && agg.qualifiedLeads > 0;

  const actualEnqToQual =
    agg.totalEnquiries > 0 ? Math.round((agg.qualifiedLeads / agg.totalEnquiries) * 100) : null;
  const actualQualToBook =
    agg.qualifiedLeads > 0 ? Math.round((agg.bookings / agg.qualifiedLeads) * 100) : null;
  const actualBookToComplete =
    agg.bookings > 0 ? Math.round((agg.completedTreatments / agg.bookings) * 100) : null;
  const actualEndToEnd =
    agg.qualifiedLeads > 0 ? Math.round((agg.completedTreatments / agg.qualifiedLeads) * 100) : null;

  const makeRow = (
    metric: string,
    hypothesisPct: number | null,
    actualPct: number | null,
    note: string
  ): CalibrationRow => {
    if (actualPct === null || !hasActuals) {
      return { metric, hypothesisPct, actualPct: null, deltaPct: null, status: 'no_actuals', note };
    }
    if (hypothesisPct === null) {
      return { metric, hypothesisPct: null, actualPct, deltaPct: null, status: 'on_track', note };
    }
    const deltaPct = actualPct - hypothesisPct;
    const status: CalibrationRow['status'] =
      deltaPct <= -10 ? 'lagging' : deltaPct >= 5 ? 'beating' : 'on_track';
    return { metric, hypothesisPct, actualPct, deltaPct, status, note };
  };

  const rows: CalibrationRow[] = [
    makeRow(
      'Enquiry → Qualified Lead',
      null,
      actualEnqToQual,
      'Shows how often inbound leads meet trip budget & specialty fit.'
    ),
    makeRow(
      'Qualified → Booking Confirmed',
      params.baseAssumption ? Math.round(params.baseAssumption.bookingConversionPct) : null,
      actualQualToBook,
      'Compared against your Step 4 Base Booking Conversion %.'
    ),
    makeRow(
      'Booking → Treatment Completed',
      params.baseAssumption ? Math.round(params.baseAssumption.treatmentCompletionPct) : null,
      actualBookToComplete,
      'Compared against your Step 4 Base Treatment Completion %.'
    ),
    makeRow(
      'End-to-End Journey Survival',
      Math.round(vc.cumulativeCompletionPct),
      actualEndToEnd,
      `Actual completed ÷ qualified leads vs Value Chain ${vc.corridor.label} survival hypothesis.`
    ),
  ];

  const lagCount = rows.filter((r) => r.status === 'lagging').length;
  const headline = !hasActuals
    ? 'No Step 5 qualified leads logged yet — probabilities remain uncalibrated hypotheses.'
    : lagCount > 0
      ? `${lagCount} conversion metric(s) lag your hypothesis by 10+ points. Tighten estimates before spending more.`
      : 'Logged weekly actuals are tracking at or above your current hypotheses.';

  return {
    weekCount: params.weeklyMetrics.length,
    hasActuals,
    rows,
    lagCount,
    headline,
  };
}

export function countLinkedResearchForScenario(params: {
  scenario: EvaluatedScenario;
  corridorOrigin: string;
  researchEntries: ResearchEntry[];
  risks: RiskEntry[];
}): { citedCount: number; validatedCount: number; riskTracked: boolean } {
  const originLower = params.corridorOrigin.toLowerCase();
  const keywords = params.scenario.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 5);

  const matchedResearch = params.researchEntries.filter((r) => {
    const countryMatch = (r.country || '').toLowerCase() === originLower || r.country === 'All Markets';
    if (!countryMatch) return false;
    const text = `${r.title} ${r.description || ''} ${r.findings || ''}`.toLowerCase();
    return keywords.some((kw) => text.includes(kw));
  });

  const riskTracked = params.risks.some(
    (rk) => rk.title.toLowerCase() === params.scenario.title.toLowerCase()
  );

  return {
    citedCount: matchedResearch.filter((r) => Boolean((r.sourceUrl || '').trim())).length,
    validatedCount: matchedResearch.filter((r) => r.reviewStatus === 'Validated').length,
    riskTracked,
  };
}

/* ========================================================================
 * 2. No-PHI Lead Qualification Screener
 * ====================================================================== */

export interface LeadScreenerInput {
  corridor: string;
  specialty: string;
  budgetReadiness: 'ready_cash' | 'financing_needed' | 'under_budget' | 'unknown';
  visaStatus: 'valid_passport_ready' | 'needs_e_visa' | 'unclear';
  urgency: 'elective_planned' | 'urgent_red_flag';
  companionAvailable: boolean;
}

export interface LeadScreenerMatch {
  providerId: string;
  name: string;
  city: string;
  score: number;
  tier: string;
}

export interface LeadScreenerResult {
  tier: 'Green — Ready to Quote' | 'Amber — Needs Prep / Financing' | 'Red — Stop / Refer Locally';
  score: number; // 0-100
  minTripBudgetUsd: number;
  reasons: string[];
  nextActions: string[];
  ethicalStop: boolean;
  recommendedHospitals: LeadScreenerMatch[];
}

export function screenPatientLead(
  input: LeadScreenerInput,
  providers: ProviderProfile[],
  scorecards: Record<string, HospitalScorecardRatings>
): LeadScreenerResult {
  const preset =
    BUDGET_THRESHOLD_PRESETS.find((p) => p.corridor === input.corridor) ||
    BUDGET_THRESHOLD_PRESETS[0];

  const reasons: string[] = [];
  const nextActions: string[] = [];

  if (input.urgency === 'urgent_red_flag') {
    return {
      tier: 'Red — Stop / Refer Locally',
      score: 0,
      minTripBudgetUsd: preset.minOutOfPocketUsd,
      reasons: [
        'Urgent / unstable medical situation flagged — international travel creates severe patient safety risk.',
      ],
      nextActions: [
        'STOP medical travel coordination immediately.',
        'Advise the person to seek urgent local emergency or licensed domestic medical care.',
        'Do not request or store any medical records or identifiable health information here.',
      ],
      ethicalStop: true,
      recommendedHospitals: [],
    };
  }

  let score = 40;
  if (input.budgetReadiness === 'ready_cash') {
    score += 35;
    reasons.push(`Reports ready funds meeting ~${preset.minOutOfPocketUsd.toLocaleString()} USD corridor floor.`);
  } else if (input.budgetReadiness === 'financing_needed') {
    score += 15;
    reasons.push('Needs financing before locking travel dates.');
    nextActions.push('Run Total Trip Budget Estimator (Step 4) and confirm realistic monthly payment gap.');
  } else if (input.budgetReadiness === 'under_budget') {
    score -= 25;
    reasons.push(`Below estimated ${preset.minOutOfPocketUsd.toLocaleString()} USD all-in trip floor.`);
    nextActions.push('Be transparent about full flight, stay, and buffer costs; do not push unworkable debt.');
  } else {
    reasons.push('Financial readiness has not been checked yet.');
    nextActions.push('Verify cash/financing ability against the Step 1 budget threshold checklist.');
  }

  if (input.visaStatus === 'valid_passport_ready') {
    score += 15;
    reasons.push('Passport/travel eligibility confirmed.');
  } else if (input.visaStatus === 'needs_e_visa') {
    score += 8;
    nextActions.push('Request hospital invitation letter early for Indian e-Medical Visa.');
  } else {
    nextActions.push('Verify passport validity (6+ months) before requesting binding surgical quotes.');
  }

  if (input.companionAvailable) {
    score += 10;
    reasons.push('Travel companion available for post-discharge support.');
  } else {
    nextActions.push('Discuss recovery attendant/hotel nurse option for post-op discharge.');
  }

  score = Math.max(0, Math.min(100, score));

  const tier: LeadScreenerResult['tier'] =
    input.budgetReadiness === 'under_budget'
      ? 'Red — Stop / Refer Locally'
      : score >= 75 && input.budgetReadiness === 'ready_cash'
        ? 'Green — Ready to Quote'
        : 'Amber — Needs Prep / Financing';

  if (tier === 'Green — Ready to Quote') {
    nextActions.push('Request itemized all-in quote from top 2 JCI/NABH shortlisted hospitals below.');
  }

  const specLower = input.specialty.trim().toLowerCase();
  const recommendedHospitals: LeadScreenerMatch[] = providers
    .filter((p) => p.partnershipStatus !== 'Rejected')
    .filter((p) => !specLower || specLower === 'all' || (p.specialties || '').toLowerCase().includes(specLower.split(' ')[0]))
    .map((p) => {
      const sc = computeHospitalScorecard(scorecards[p.id]);
      return {
        providerId: p.id,
        name: p.name,
        city: p.city,
        score: sc.weightedScore,
        tier: sc.tier,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return {
    tier,
    score,
    minTripBudgetUsd: preset.minOutOfPocketUsd,
    reasons,
    nextActions,
    ethicalStop: false,
    recommendedHospitals,
  };
}

/* ========================================================================
 * 3. Partner Hospital Quote SLA Tracker & Outreach Templates
 * ====================================================================== */

export interface HospitalSlaRecord {
  targetSlaHrs: number;
  quotesSent: number;
  avgTurnaroundHrs: number;
  lastQuoteDate?: string;
}

export interface HospitalSlaStatus {
  status: 'Meeting SLA' | 'At Risk' | 'Breached' | 'No Data';
  cls: string;
}

export function evaluateHospitalSla(sla: HospitalSlaRecord | undefined): HospitalSlaStatus {
  if (!sla || sla.quotesSent <= 0 || sla.avgTurnaroundHrs <= 0) {
    return { status: 'No Data', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  const target = sla.targetSlaHrs > 0 ? sla.targetSlaHrs : 48;
  if (sla.avgTurnaroundHrs <= target) {
    return { status: 'Meeting SLA', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (sla.avgTurnaroundHrs <= target * 1.25) {
    return { status: 'At Risk', cls: 'bg-amber-50 text-amber-900 border-amber-200' };
  }
  return { status: 'Breached', cls: 'bg-red-50 text-red-800 border-red-200' };
}

export interface OutreachTemplate {
  id: string;
  label: string;
  channel: 'Email' | 'WhatsApp';
  subject?: string;
  body: string;
}

export function buildHospitalOutreachTemplates(provider: ProviderProfile): OutreachTemplate[] {
  const spec = provider.specialties || 'elective surgical & specialty care';
  return [
    {
      id: 'intro_email',
      label: 'Initial Partnership Intro',
      channel: 'Email',
      subject: `International Patient Coordination Partnership — ${provider.name} (${provider.city})`,
      body: `Hello International Patient Desk at ${provider.name},\n\nWe coordinate verified, pre-qualified international patients traveling to India for ${spec}. Before referring cases, we confirm budget readiness, passport/e-Medical Visa eligibility, and recovery stay planning.\n\nCould we schedule a brief 15-minute call this week to confirm:\n1. Your current quote turnaround SLA (target <48 hrs for itemized package estimates)\n2. Standard inclusions/exclusions for international patients\n3. Dedicated contact for visa invitation letters & discharge summaries\n\nWarm regards,\nMedTravel Intelligence Team`,
    },
    {
      id: 'quote_sla_wa',
      label: 'Quick Quote SLA Check',
      channel: 'WhatsApp',
      body: `Hi ${provider.name} International Desk — quick check on quote turnaround for ${spec}. When we send a pre-qualified, non-urgent case summary, can your team share an itemized package estimate (with inclusions/exclusions + expected hospital stay) within 24–48 hours? Thanks!`,
    },
    {
      id: 'followup_email',
      label: 'Follow-Up Reminder',
      channel: 'Email',
      subject: `Following up: International referral checklist — ${provider.name}`,
      body: `Hello ${provider.name} team,\n\nFollowing up on our earlier note regarding international patient coordination for ${spec}. We are finalizing our launch shortlist of JCI/NABH partner hospitals this week and would love to include ${provider.name}.\n\nPlease share your international desk point of contact and preferred submission workflow so we can route enquiries cleanly.\n\nBest regards,\nMedTravel Intelligence Team`,
    },
  ];
}

/* ========================================================================
 * 4. Pre-Launch Ethical & Legal Gate Checklist
 * ====================================================================== */

export interface PilotGateItem {
  id: string;
  label: string;
  category: 'Legal & Privacy' | 'Clinical Safety' | 'Financial & Ops';
  autoVerified: boolean;
  manualSignoffKey: string;
  verified: boolean;
  detail: string;
  pageId: NavPageId;
}

export function evaluatePilotGates(params: {
  researchEntries: ResearchEntry[];
  providers: ProviderProfile[];
  scorecards: Record<string, HospitalScorecardRatings>;
  risks: RiskEntry[];
  baseAssumption?: FinancialAssumption;
  manualSignoffs?: Record<string, boolean>;
}): PilotGateItem[] {
  const signoffs = params.manualSignoffs || {};
  const hasTopHospital = params.providers.some(
    (p) => computeHospitalScorecard(params.scorecards[p.id]).weightedScore >= 75
  );
  const verifiedRisks = params.risks.filter((r) => r.verificationStatus === 'Verified with source').length;
  const positiveEconomics = Boolean(
    params.baseAssumption &&
      params.baseAssumption.coordinationFeeUsd > params.baseAssumption.directVariableCostUsd
  );
  const validatedCount = params.researchEntries.filter((r) => r.reviewStatus === 'Validated').length;

  const make = (
    id: string,
    label: string,
    category: PilotGateItem['category'],
    autoVerified: boolean,
    detail: string,
    pageId: NavPageId
  ): PilotGateItem => ({
    id,
    label,
    category,
    autoVerified,
    manualSignoffKey: id,
    verified: autoVerified || Boolean(signoffs[id]),
    detail,
    pageId,
  });

  return [
    make(
      'gate_no_phi',
      'Zero-PHI data rule enforced across team',
      'Legal & Privacy',
      false,
      'Manual founder confirmation: no patient names, passports, or health records stored in workspace.',
      'settings'
    ),
    make(
      'gate_legal_review',
      'Cross-border referral & fee terms counsel-reviewed',
      'Legal & Privacy',
      verifiedRisks >= 2,
      verifiedRisks >= 2
        ? `${verifiedRisks} risk items verified with sources.`
        : 'Verify legal/referral compliance items in Risk Register or confirm sign-off.',
      'risk'
    ),
    make(
      'gate_disclosure',
      'Written non-medical facilitator disclaimer ready',
      'Legal & Privacy',
      false,
      'Confirm patients sign acknowledgement that platform coordinates logistics, not clinical advice.',
      'documents'
    ),
    make(
      'gate_emergency_stop',
      'Urgent/unstable case local-emergency stop rule',
      'Clinical Safety',
      false,
      'Confirm team uses Lead Screener red-flag stop protocol before quoting any patient.',
      'value_chain'
    ),
    make(
      'gate_hospital_accred',
      'At least 1 top-scored accredited hospital (75+)',
      'Clinical Safety',
      hasTopHospital,
      hasTopHospital
        ? 'At least one shortlisted hospital scores 75+/100.'
        : 'Rate partner hospitals using the weighted Scorecard (Step 3).',
      'providers'
    ),
    make(
      'gate_followup_plan',
      'Post-discharge & home-country follow-up SOP defined',
      'Clinical Safety',
      false,
      'Confirm discharge summary handoff and complication escalation contact with partner hospital.',
      'value_chain'
    ),
    make(
      'gate_economics',
      'Positive coordination fee contribution verified',
      'Financial & Ops',
      positiveEconomics,
      positiveEconomics
        ? 'Step 4 Base coordination fee exceeds direct variable cost.'
        : 'Save Step 4 Base scenario with positive contribution per patient.',
      'financials'
    ),
    make(
      'gate_evidence',
      'At least 3 primary-cited research entries validated',
      'Financial & Ops',
      validatedCount >= 3,
      `${validatedCount}/3 research entries validated with citations.`,
      'research'
    ),
  ];
}

/* ========================================================================
 * 5. Patient Companion Travel Checklist Builder
 * ====================================================================== */

export interface TravelChecklistPhase {
  phase: string;
  items: string[];
}

export function buildTravelChecklist(corridorLabel: string): TravelChecklistPhase[] {
  const isLongHaul =
    corridorLabel.includes('United States') || corridorLabel.includes('Canada');
  return [
    {
      phase: 'Before Departure (2–6 Weeks Out)',
      items: [
        'Valid passport (6+ months remaining) for both patient and companion',
        'Hospital invitation letter received for Indian e-Medical Visa application',
        'Itemized surgical quote reviewed (inclusions, exclusions, complication terms)',
        '15% contingency reserve confirmed for extended stay or extra diagnostics',
      ],
    },
    {
      phase: isLongHaul ? 'Long-Haul Transit (14–20 hrs)' : 'Flight & Arrival',
      items: [
        'Doctor clearance obtained for flying pre-procedure',
        isLongHaul
          ? 'DVT compression stockings, hydration plan & aisle seat for mobility'
          : 'Comfortable aisle seating and airport wheelchair assistance if needed',
        'Airport pickup confirmed with partner hospital international desk',
        'Local SIM/roaming + emergency contact sheet saved offline',
      ],
    },
    {
      phase: 'In-Hospital & Recovery Stay',
      items: [
        'Written daily care update contact agreed between companion and hospital desk',
        'Recovery hotel booked near hospital with elevator/accessible bathroom',
        'Complete itemized final invoice collected before leaving India',
        'Fit-to-fly medical clearance letter signed by treating surgeon',
      ],
    },
    {
      phase: 'Return Home & Follow-Up',
      items: [
        'Full digital discharge summary & imaging handed to home-country physician',
        '14-day & 30-day teleconsult follow-ups scheduled with Indian surgeon',
        'Emergency red-flag symptoms sheet shared with patient & family',
      ],
    },
  ];
}

/* ========================================================================
 * 6. Competitor Transparency Chart Data
 * ====================================================================== */

export function buildCompetitorTransparencyData(competitors: CompetitorProfile[]) {
  const isDisclosed = (v: string | undefined) => {
    const clean = String(v || '').trim();
    return Boolean(clean && clean !== 'Not publicly disclosed' && clean !== 'Requires research verification');
  };
  return competitors.map((c) => {
    const checks = [
      isDisclosed(c.businessModel),
      isDisclosed(c.estimatedPricing),
      isDisclosed(c.hospitalNetwork),
      isDisclosed(c.publicFunding),
      isDisclosed(c.publicRevenue),
      isDisclosed(c.sourceCitations),
    ];
    const disclosedCount = checks.filter(Boolean).length;
    return {
      name: c.companyName.length > 18 ? `${c.companyName.slice(0, 16)}…` : c.companyName,
      fullName: c.companyName,
      pricingDisclosed: isDisclosed(c.estimatedPricing) ? 1 : 0,
      modelDisclosed: isDisclosed(c.businessModel) ? 1 : 0,
      networkDisclosed: isDisclosed(c.hospitalNetwork) ? 1 : 0,
      disclosedScore: disclosedCount,
      pricingText: isDisclosed(c.estimatedPricing) ? c.estimatedPricing : 'Not publicly disclosed',
    };
  });
}

/* ========================================================================
 * 7. Founder Daily Review Queue Aggregator
 * ====================================================================== */

export interface FounderReviewItem {
  id: string;
  kind: 'step_approval' | 'step_overdue' | 'source_queue' | 'ethical_risk' | 'hospital_followup';
  severity: 'high' | 'medium';
  title: string;
  detail: string;
  pageId: NavPageId;
}

export function buildFounderReviewQueue(params: {
  stepWorkflows: Record<string, StepWorkflowDoc>;
  researchSources: ResearchSource[];
  risks: RiskEntry[];
  providers: ProviderProfile[];
  hospitalSlas?: Record<string, HospitalSlaRecord>;
  todayIso?: string;
}): FounderReviewItem[] {
  const today = params.todayIso || new Date().toISOString().slice(0, 10);
  const items: FounderReviewItem[] = [];

  const stepPageMap: Record<string, { label: string; pageId: NavPageId }> = {
    'step-1': { label: 'Step 1: Research', pageId: 'research' },
    'step-2': { label: 'Step 2: Competitors', pageId: 'competitors' },
    'step-3': { label: 'Step 3: Hospitals', pageId: 'providers' },
    'step-4': { label: 'Step 4: Financials', pageId: 'financials' },
    'step-5': { label: 'Step 5: Weekly Actuals', pageId: 'weekly' },
  };

  Object.values(params.stepWorkflows).forEach((wf) => {
    const meta = stepPageMap[wf.stepId];
    if (!meta) return;
    if (wf.approvalStatus === 'submitted') {
      items.push({
        id: `appr-${wf.stepId}`,
        kind: 'step_approval',
        severity: 'high',
        title: `Approval needed: ${meta.label}`,
        detail: `Submitted by ${wf.submittedByName || wf.ownerName || 'Team'}${wf.submissionNote ? ` — "${wf.submissionNote}"` : ''}`,
        pageId: meta.pageId,
      });
    }
    if (wf.dueDate && wf.dueDate < today && wf.approvalStatus !== 'approved') {
      items.push({
        id: `due-${wf.stepId}`,
        kind: 'step_overdue',
        severity: 'medium',
        title: `Overdue step: ${meta.label}`,
        detail: `Due ${wf.dueDate} · Owner: ${wf.ownerName || 'Unassigned'}`,
        pageId: meta.pageId,
      });
    }
  });

  const pendingSources = params.researchSources.filter((s) => s.verificationStatus === 'Pending').length;
  if (pendingSources > 0) {
    items.push({
      id: 'src-pending',
      kind: 'source_queue',
      severity: 'medium',
      title: `${pendingSources} extracted source${pendingSources === 1 ? '' : 's'} awaiting review`,
      detail: 'Approve or reject items in the Step 1 Source Queue.',
      pageId: 'research',
    });
  }

  const unverifiedHighRisks = params.risks.filter(
    (r) => r.impact === 'High' && r.verificationStatus !== 'Verified with source'
  );
  if (unverifiedHighRisks.length > 0) {
    items.push({
      id: 'risk-high',
      kind: 'ethical_risk',
      severity: 'high',
      title: `${unverifiedHighRisks.length} high-impact risk${unverifiedHighRisks.length === 1 ? '' : 's'} unverified`,
      detail: unverifiedHighRisks
        .slice(0, 2)
        .map((r) => r.title)
        .join(', '),
      pageId: 'risk',
    });
  }

  params.providers.forEach((p) => {
    if (p.followUpDate && p.followUpDate < today && p.partnershipStatus !== 'Rejected' && p.partnershipStatus !== 'Partnered') {
      items.push({
        id: `hosp-fu-${p.id}`,
        kind: 'hospital_followup',
        severity: 'medium',
        title: `Hospital follow-up overdue: ${p.name}`,
        detail: `Scheduled ${p.followUpDate} · ${p.partnershipStatus}`,
        pageId: 'providers',
      });
    }
    const slaState = evaluateHospitalSla(params.hospitalSlas?.[p.id]);
    if (slaState.status === 'Breached') {
      items.push({
        id: `hosp-sla-${p.id}`,
        kind: 'hospital_followup',
        severity: 'high',
        title: `Quote SLA breached: ${p.name}`,
        detail: `Averaging ${params.hospitalSlas?.[p.id]?.avgTurnaroundHrs}h vs ${params.hospitalSlas?.[p.id]?.targetSlaHrs}h target.`,
        pageId: 'providers',
      });
    }
  });

  return items.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));
}
