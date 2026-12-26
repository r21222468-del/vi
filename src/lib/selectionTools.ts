import type {
  FinancialAssumption,
  ProviderProfile,
  ResearchEntry,
  CompetitorProfile,
  WeeklyMetric,
} from '../types/models';
import { calculateFinancialModel } from './financialModel';
import { evaluateValueChain, type RouteCorridorId } from './valueChain';

/* ========================================================================
 * 1. Weighted Hospital Scorecard & Scope Matrix
 * ====================================================================== */

export type HospitalCriterionKey =
  | 'accreditation'
  | 'quoteSla'
  | 'priceTransparency'
  | 'intlDesk'
  | 'specialtyFit';

export interface HospitalScorecardCriterion {
  key: HospitalCriterionKey;
  label: string;
  weight: number; // sums to 1.0
  guidance: string;
}

export const HOSPITAL_SCORECARD_CRITERIA: HospitalScorecardCriterion[] = [
  {
    key: 'accreditation',
    label: 'JCI / NABH Accreditation',
    weight: 0.25,
    guidance: '5 = Active JCI + NABH, 3 = NABH only, 1 = Unverified',
  },
  {
    key: 'quoteSla',
    label: 'Quote Turnaround SLA',
    weight: 0.2,
    guidance: '5 = <24h itemized quote, 3 = 2–4 days, 1 = Slow/no SLA',
  },
  {
    key: 'priceTransparency',
    label: 'Price Transparency',
    weight: 0.2,
    guidance: '5 = Fixed package + inclusions/exclusions, 3 = Range, 1 = Opaque',
  },
  {
    key: 'intlDesk',
    label: 'International Patient Desk',
    weight: 0.2,
    guidance: '5 = Dedicated multilingual + visa letter + airport, 1 = Ad-hoc',
  },
  {
    key: 'specialtyFit',
    label: 'Target Specialty Fit',
    weight: 0.15,
    guidance: '5 = High-volume center of excellence for launch niche, 1 = Weak fit',
  },
];

export type HospitalScorecardRatings = Partial<Record<HospitalCriterionKey, number>>;

export interface HospitalScorecardResult {
  weightedScore: number; // 0..100
  ratedCount: number;
  totalCriteria: number;
  tier: 'Top Pick' | 'Consider' | 'Needs Review' | 'Unrated';
}

export function computeHospitalScorecard(
  ratings: HospitalScorecardRatings | undefined | null
): HospitalScorecardResult {
  if (!ratings) {
    return {
      weightedScore: 0,
      ratedCount: 0,
      totalCriteria: HOSPITAL_SCORECARD_CRITERIA.length,
      tier: 'Unrated',
    };
  }

  let totalWeightRated = 0;
  let weightedSum = 0;
  let ratedCount = 0;

  for (const c of HOSPITAL_SCORECARD_CRITERIA) {
    const raw = ratings[c.key];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1 && raw <= 5) {
      const clamped = Math.min(5, Math.max(1, raw));
      weightedSum += (clamped / 5) * 100 * c.weight;
      totalWeightRated += c.weight;
      ratedCount += 1;
    }
  }

  if (ratedCount === 0) {
    return {
      weightedScore: 0,
      ratedCount: 0,
      totalCriteria: HOSPITAL_SCORECARD_CRITERIA.length,
      tier: 'Unrated',
    };
  }

  const normalized = Math.round(weightedSum / totalWeightRated);
  let tier: HospitalScorecardResult['tier'] = 'Needs Review';
  if (normalized >= 78 && ratedCount >= 4) tier = 'Top Pick';
  else if (normalized >= 58) tier = 'Consider';

  return {
    weightedScore: normalized,
    ratedCount,
    totalCriteria: HOSPITAL_SCORECARD_CRITERIA.length,
    tier,
  };
}

/* ========================================================================
 * 2. Market Proximity & Priority Matrix
 * ====================================================================== */

export type MarketQuadrant =
  | 'Launch First'
  | 'High Reward / High Friction'
  | 'Opportunistic'
  | 'Deprioritize';

export interface MarketMatrixEntryInput {
  country: string;
  demandSavingsScore: number; // 0–100 planning hypothesis (higher = better)
  frictionScore: number; // 0–100 planning hypothesis (higher = harder: flight, visa, regulatory, trust)
  rationale: string;
}

export interface MarketMatrixEvaluated extends MarketMatrixEntryInput {
  quadrant: MarketQuadrant;
  priorityIndex: number; // 0–100 combined score = demand * 0.6 + (100 - friction) * 0.4
  researchCount: number;
  validatedResearchCount: number;
  weeklyLeads: number;
  weeklyBookings: number;
}

export const DEFAULT_MARKET_MATRIX: MarketMatrixEntryInput[] = [
  {
    country: 'United States',
    demandSavingsScore: 88,
    frictionScore: 68,
    rationale: 'Largest uninsured/high-deductible cost gap, but 15–20 hr flight and steep trust/legal friction.',
  },
  {
    country: 'United Kingdom',
    demandSavingsScore: 76,
    frictionScore: 44,
    rationale: 'Strong NHS waitlist demand, English-speaking, moderate 8.5–11 hr flight and visa process.',
  },
  {
    country: 'Germany / Europe',
    demandSavingsScore: 62,
    frictionScore: 54,
    rationale: 'Elective dental/orthopedic demand; GDPR cross-border rules and language localization add friction.',
  },
  {
    country: 'UAE / Middle East',
    demandSavingsScore: 70,
    frictionScore: 24,
    rationale: 'Short 3–4.5 hr flight, strong India hospital familiarity, minimal time-zone gap.',
  },
  {
    country: 'Canada',
    demandSavingsScore: 68,
    frictionScore: 58,
    rationale: 'Wait-time driver for orthopedics, long flight, must clarify provincial follow-up coverage.',
  },
];

export function classifyMarketQuadrant(
  demandSavingsScore: number,
  frictionScore: number
): MarketQuadrant {
  const highDemand = demandSavingsScore >= 60;
  const highFriction = frictionScore >= 50;
  if (highDemand && !highFriction) return 'Launch First';
  if (highDemand && highFriction) return 'High Reward / High Friction';
  if (!highDemand && !highFriction) return 'Opportunistic';
  return 'Deprioritize';
}

export function evaluateMarketMatrix(params: {
  entries?: MarketMatrixEntryInput[];
  researchEntries: ResearchEntry[];
  weeklyMetrics: WeeklyMetric[];
}): MarketMatrixEvaluated[] {
  const base = params.entries && params.entries.length > 0 ? params.entries : DEFAULT_MARKET_MATRIX;
  return base
    .map((entry) => {
      const demand = Math.min(100, Math.max(0, Math.round(entry.demandSavingsScore)));
      const friction = Math.min(100, Math.max(0, Math.round(entry.frictionScore)));
      const matchedResearch = params.researchEntries.filter(
        (r) => (r.country || '').toLowerCase() === entry.country.toLowerCase()
      );
      const matchedWeekly = params.weeklyMetrics.filter(
        (w) => (w.country || '').toLowerCase() === entry.country.toLowerCase()
      );
      return {
        ...entry,
        demandSavingsScore: demand,
        frictionScore: friction,
        quadrant: classifyMarketQuadrant(demand, friction),
        priorityIndex: Math.round(demand * 0.6 + (100 - friction) * 0.4),
        researchCount: matchedResearch.length,
        validatedResearchCount: matchedResearch.filter((r) => r.reviewStatus === 'Validated').length,
        weeklyLeads: matchedWeekly.reduce((sum, w) => sum + (w.qualifiedLeads || 0), 0),
        weeklyBookings: matchedWeekly.reduce((sum, w) => sum + (w.bookingsConfirmed || 0), 0),
      };
    })
    .sort((a, b) => b.priorityIndex - a.priorityIndex);
}

/* ========================================================================
 * 3. Total Trip Budget Estimator & Corridor Threshold Checklists
 * ====================================================================== */

export interface TripBudgetInput {
  procedureUsd: number;
  coordinationFeeUsd: number;
  roundTripFlightUsd: number;
  companionFlightUsd: number;
  lodgingUsd: number;
  contingencyPct: number;
  homeCountryCostUsd: number;
  availableBudgetUsd: number;
}

export interface TripBudgetResult {
  subtotalUsd: number;
  contingencyUsd: number;
  totalTripUsd: number;
  savingsUsd: number;
  savingsPct: number | null;
  budgetGapUsd: number; // positive = shortfall, 0 or negative = surplus
  affordabilityStatus: 'Ready' | 'Gap — Financing Needed' | 'Not Affordable';
}

export function computeTripBudget(input: TripBudgetInput): TripBudgetResult {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const subtotalUsd =
    safe(input.procedureUsd) +
    safe(input.coordinationFeeUsd) +
    safe(input.roundTripFlightUsd) +
    safe(input.companionFlightUsd) +
    safe(input.lodgingUsd);
  const contingencyPct = Math.min(50, Math.max(0, safe(input.contingencyPct)));
  const contingencyUsd = Math.round(subtotalUsd * (contingencyPct / 100));
  const totalTripUsd = Math.round(subtotalUsd + contingencyUsd);
  const homeCost = safe(input.homeCountryCostUsd);
  const savingsUsd = Math.round(homeCost - totalTripUsd);
  const savingsPct = homeCost > 0 ? Math.round((savingsUsd / homeCost) * 100) : null;
  const available = safe(input.availableBudgetUsd);
  const budgetGapUsd = Math.round(totalTripUsd - available);

  let affordabilityStatus: TripBudgetResult['affordabilityStatus'] = 'Ready';
  if (budgetGapUsd <= 0 && totalTripUsd > 0) {
    affordabilityStatus = 'Ready';
  } else if (totalTripUsd > 0 && available >= totalTripUsd * 0.65) {
    affordabilityStatus = 'Gap — Financing Needed';
  } else if (totalTripUsd > 0) {
    affordabilityStatus = 'Not Affordable';
  }

  return {
    subtotalUsd: Math.round(subtotalUsd),
    contingencyUsd,
    totalTripUsd,
    savingsUsd,
    savingsPct,
    budgetGapUsd,
    affordabilityStatus,
  };
}

export interface BudgetThresholdPreset {
  corridor: string;
  minOutOfPocketUsd: number;
  typicalFlightAndStayUsd: number;
  checklist: string[];
}

export const BUDGET_THRESHOLD_PRESETS: BudgetThresholdPreset[] = [
  {
    corridor: 'United States',
    minOutOfPocketUsd: 11000,
    typicalFlightAndStayUsd: 4200,
    checklist: [
      'Has liquid cash or pre-approved financing covering procedure + 15% buffer',
      'Confirmed companion travel budget (flights + 14-night hotel stay)',
      'Understands US follow-up care & complication insurance are out-of-pocket',
    ],
  },
  {
    corridor: 'United Kingdom',
    minOutOfPocketUsd: 8500,
    typicalFlightAndStayUsd: 2600,
    checklist: [
      'Has savings or financing beyond NHS waitlist timeline',
      'Budget covers Indian e-Medical Visa, flights, and recovery stay',
      'Confirmed post-op GP / private UK physiotherapy contingency funds',
    ],
  },
  {
    corridor: 'Germany / Europe',
    minOutOfPocketUsd: 8500,
    typicalFlightAndStayUsd: 2500,
    checklist: [
      'Out-of-pocket budget confirmed (public insurer reimbursement not assumed)',
      'Travel medical complication buffer reserved (15% of package)',
      'Verified translation/records transfer cost is included in quote',
    ],
  },
  {
    corridor: 'UAE / Middle East',
    minOutOfPocketUsd: 6500,
    typicalFlightAndStayUsd: 1400,
    checklist: [
      'Liquid self-pay or employer/insurer pre-authorization documented',
      'Short-haul return flights + attendant stay budgeted',
      'Follow-up teleconsult plan agreed prior to departure',
    ],
  },
  {
    corridor: 'Canada',
    minOutOfPocketUsd: 10500,
    typicalFlightAndStayUsd: 3800,
    checklist: [
      'Liquid funds or credit line available (provincial plan rarely covers elective abroad)',
      'Long-haul flights + recovery lodging for patient & companion budgeted',
      '15% contingency reserve confirmed for extended stay if discharge shifts',
    ],
  },
];

/* ========================================================================
 * 4. Weekly Metrics Budget-Band Serialization (Zero Rules Churn)
 * ====================================================================== */

export interface BudgetBandCounts {
  readyCash: number;
  financingNeeded: number;
  underBudget: number;
  unknown: number;
}

const BAND_MARKER = '[BUDGET_BANDS:';

export function formatBudgetBandBlock(bands: BudgetBandCounts): string {
  const clean = (n: number) => Math.max(0, Math.round(Number.isFinite(n) ? n : 0));
  return `${BAND_MARKER} ready=${clean(bands.readyCash)}, financing=${clean(bands.financingNeeded)}, under=${clean(bands.underBudget)}, unknown=${clean(bands.unknown)}]`;
}

export function stripBudgetBandBlock(notes: string | undefined): string {
  if (!notes) return '';
  return notes.replace(/\s*\[BUDGET_BANDS:[^\]]*\]/g, '').trim();
}

export function parseBudgetBands(notes: string | undefined): BudgetBandCounts | null {
  if (!notes || !notes.includes(BAND_MARKER)) return null;
  const match = notes.match(/\[BUDGET_BANDS:\s*ready=(\d+),\s*financing=(\d+),\s*under=(\d+),\s*unknown=(\d+)\]/);
  if (!match) return null;
  return {
    readyCash: Number(match[1]) || 0,
    financingNeeded: Number(match[2]) || 0,
    underBudget: Number(match[3]) || 0,
    unknown: Number(match[4]) || 0,
  };
}

/* ========================================================================
 * 5. Internal Founder Viability Report Generator
 * ====================================================================== */

export type ViabilityVerdict =
  | 'Go — Strong Signals'
  | 'Caution — Key Gaps Open'
  | 'No-Go / Fix Economics First';

export interface FounderViabilityReport {
  generatedAtIso: string;
  corridorId: RouteCorridorId;
  corridorLabel: string;
  verdict: ViabilityVerdict;
  verdictSummary: string;
  cumulativeSurvivalPct: number;
  monthlyBaseRevenueUsd: number | null;
  monthlyRevenueAtRiskUsd: number | null;
  breakEvenLeads: number | null;
  operatingResultUsd: number | null;
  validatedResearchCount: number;
  totalResearchCount: number;
  partneredOrResearchedHospitals: number;
  competitorCount: number;
  ethicalDangerCount: number;
  topRisks: Array<{
    title: string;
    stageTitle: string;
    effectiveProbabilityPct: number;
    impactScore: number;
    isEthicalDanger: boolean;
    mitigation: string;
  }>;
  strengths: string[];
  gaps: string[];
  actionPlan: string[];
}

export function generateViabilityReport(params: {
  corridorId: RouteCorridorId;
  probabilityOverrides?: Record<string, number>;
  assumptions: Partial<Record<'conservative' | 'base' | 'optimistic', FinancialAssumption>>;
  researchEntries: ResearchEntry[];
  providers: ProviderProfile[];
  competitors: CompetitorProfile[];
  weeklyMetrics: WeeklyMetric[];
}): FounderViabilityReport {
  const baseAssump = params.assumptions.base;
  const fin = baseAssump ? calculateFinancialModel(baseAssump) : null;
  const monthlyBaseRevenueUsd = fin ? fin.grossRevenue : null;

  const vc = evaluateValueChain({
    corridorId: params.corridorId,
    probabilityOverrides: params.probabilityOverrides,
    monthlyBaseRevenueUsd,
  });

  const validatedResearchCount = params.researchEntries.filter(
    (r) => r.reviewStatus === 'Validated'
  ).length;
  const totalResearchCount = params.researchEntries.length;
  const partneredOrResearchedHospitals = params.providers.filter(
    (p) => p.partnershipStatus !== 'Rejected'
  ).length;
  const competitorCount = params.competitors.length;

  const gaps: string[] = [];
  const strengths: string[] = [];
  const actionPlan: string[] = [];

  if (fin) {
    if (fin.breakEvenStatus === 'non_positive_unit_economics') {
      gaps.push('Base model has non-positive unit economics — every extra lead loses money.');
      actionPlan.push('Raise coordination fee, lower marketing cost per lead, or improve conversion before launching ads.');
    } else if (fin.operatingResult >= 0) {
      strengths.push(`Base model projects positive monthly operating result ($${Math.round(fin.operatingResult).toLocaleString()}) with break-even at ${fin.breakEvenLeads} leads.`);
    } else {
      gaps.push(`Base model currently runs at a monthly loss ($${Math.round(fin.operatingResult).toLocaleString()}); requires ${fin.breakEvenLeads} qualified leads to break even.`);
      actionPlan.push(`Build acquisition plan targeting at least ${fin.breakEvenLeads} qualified leads/month while validating willingness to pay.`);
    }
  } else {
    gaps.push('No Base financial model saved yet in Step 4.');
    actionPlan.push('Complete Step 4 Base scenario assumptions to calculate real break-even and revenue-at-risk.');
  }

  if (validatedResearchCount >= 3) {
    strengths.push(`${validatedResearchCount} research entries have been formally validated with sources.`);
  } else {
    gaps.push(`Only ${validatedResearchCount} validated research entries logged (target at least 3 cited entries before committing capital).`);
    actionPlan.push('Validate at least 3 market, cost, or legal findings with primary source URLs in Step 1.');
  }

  if (partneredOrResearchedHospitals >= 2) {
    strengths.push(`${partneredOrResearchedHospitals} active hospital prospects are tracked in Step 3.`);
  } else {
    gaps.push('Fewer than 2 active hospital prospects tracked — single-hospital dependency risk.');
    actionPlan.push('Score and shortlist at least 3 JCI/NABH hospitals using the Hospital Scorecard.');
  }

  if (competitorCount >= 3) {
    strengths.push(`${competitorCount} competitors mapped for side-by-side comparison.`);
  } else {
    gaps.push(`Only ${competitorCount} competitor(s) profiled in Step 2.`);
    actionPlan.push('Profile at least 3 competitors and compare pricing/transparency gaps.');
  }

  if (vc.cumulativeCompletionPct < 20) {
    gaps.push(`Value Chain completion hypothesis is low (${vc.cumulativeCompletionPct}%), indicating steep funnel drop-off.`);
    actionPlan.push('Fix the top bottleneck stage first (usually budget qualification or quote turnaround speed).');
  } else {
    strengths.push(`Estimated end-to-end journey survival is ${vc.cumulativeCompletionPct}% on ${vc.corridor.label}.`);
  }

  const criticalEthicalCount = vc.scenarios.filter((s) => s.isEthicalDanger && s.effectiveProbabilityPct >= 20).length;
  if (criticalEthicalCount > 0) {
    actionPlan.push(`Document legal/clinical stop-rules for ${criticalEthicalCount} high-probability ethical hazard(s) before onboarding patients.`);
  }

  let verdict: ViabilityVerdict = 'Caution — Key Gaps Open';
  let verdictSummary =
    'Some foundations are promising, but key evidence, partner depth, or funnel bottlenecks remain unverified. Resolve the action items below before spending heavily.';

  if (fin && fin.breakEvenStatus === 'non_positive_unit_economics') {
    verdict = 'No-Go / Fix Economics First';
    verdictSummary =
      'Current Base unit economics are negative per lead. Do not launch paid acquisition until pricing, conversion, or variable costs are corrected.';
  } else if (
    fin &&
    fin.breakEvenStatus === 'achievable' &&
    fin.operatingResult >= 0 &&
    validatedResearchCount >= 3 &&
    partneredOrResearchedHospitals >= 2 &&
    competitorCount >= 3 &&
    vc.cumulativeCompletionPct >= 20
  ) {
    verdict = 'Go — Strong Signals';
    verdictSummary =
      'Unit economics, partner coverage, cited research, and corridor survival hypotheses meet minimum launch readiness thresholds. Proceed to a tightly scoped pilot.';
  }

  const topRisks = [...vc.scenarios]
    .sort((a, b) => {
      const scoreA = a.effectiveProbabilityPct * a.impactScore * (a.isEthicalDanger ? 1.25 : 1);
      const scoreB = b.effectiveProbabilityPct * b.impactScore * (b.isEthicalDanger ? 1.25 : 1);
      return scoreB - scoreA;
    })
    .slice(0, 5)
    .map((s) => ({
      title: s.title,
      stageTitle: vc.stages.find((st) => st.id === s.stageId)?.title ?? s.stageId,
      effectiveProbabilityPct: s.effectiveProbabilityPct,
      impactScore: s.impactScore,
      isEthicalDanger: s.isEthicalDanger,
      mitigation: s.mitigation,
    }));

  return {
    generatedAtIso: new Date().toISOString(),
    corridorId: vc.corridor.id,
    corridorLabel: vc.corridor.label,
    verdict,
    verdictSummary,
    cumulativeSurvivalPct: vc.cumulativeCompletionPct,
    monthlyBaseRevenueUsd,
    monthlyRevenueAtRiskUsd: vc.totalMonthlyRevenueAtRiskUsd,
    breakEvenLeads: fin?.breakEvenLeads ?? null,
    operatingResultUsd: fin ? Math.round(fin.operatingResult) : null,
    validatedResearchCount,
    totalResearchCount,
    partneredOrResearchedHospitals,
    competitorCount,
    ethicalDangerCount: vc.ethicalDangerCount,
    topRisks,
    strengths,
    gaps,
    actionPlan,
  };
}
