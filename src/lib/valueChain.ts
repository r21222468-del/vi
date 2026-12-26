/**
 * Pure Medical Tourism Value Chain & Probabilistic Risk Model.
 *
 * IMPORTANT: Baseline probabilities are editable PLANNING HYPOTHESES for founders,
 * NOT verified empirical market statistics. Founders should adjust them with primary
 * interviews, cited sources, or live calibrated Decisions API checks.
 */

export type ValueChainPerspective =
  | 'patient_psych'
  | 'founder_ops'
  | 'competitor'
  | 'timeline'
  | 'legal_ethical';

export type RouteCorridorId = 'us_india' | 'uk_india' | 'eu_india' | 'me_india' | 'ca_india';

export interface RouteCorridor {
  id: RouteCorridorId;
  label: string;
  origin: string;
  flightHours: string;
  timeZoneDelta: string;
  visaNote: string;
  primaryDriver: string;
  corridorRiskBoost: number; // Additive probability modifier (0 to 0.15) for long-haul/distance stress
}

export const ROUTE_CORRIDORS: RouteCorridor[] = [
  {
    id: 'us_india',
    label: 'United States → India',
    origin: 'United States',
    flightHours: '15–20 hrs',
    timeZoneDelta: '9.5–12.5 hrs',
    visaNote: 'Indian e-Medical Visa typically required prior to departure.',
    primaryDriver: 'High out-of-pocket / uninsured surgery cost gap',
    corridorRiskBoost: 0.08,
  },
  {
    id: 'uk_india',
    label: 'United Kingdom → India',
    origin: 'United Kingdom',
    flightHours: '8.5–11 hrs',
    timeZoneDelta: '4.5–5.5 hrs',
    visaNote: 'Indian e-Medical Visa required; NHS usually does not fund overseas follow-up.',
    primaryDriver: 'Long NHS waiting lists for elective procedures',
    corridorRiskBoost: 0.04,
  },
  {
    id: 'eu_india',
    label: 'Germany / Europe → India',
    origin: 'Germany / Europe',
    flightHours: '8–10.5 hrs',
    timeZoneDelta: '3.5–4.5 hrs',
    visaNote: 'Indian e-Medical Visa + GDPR cross-border data minimization required.',
    primaryDriver: 'Elective wait times and cosmetic/dental out-of-pocket cost',
    corridorRiskBoost: 0.04,
  },
  {
    id: 'me_india',
    label: 'UAE / Middle East → India',
    origin: 'UAE / Middle East',
    flightHours: '3–4.5 hrs',
    timeZoneDelta: '1.5 hrs',
    visaNote: 'Short flight reduces transit DVT risk; specialized tertiary care focus.',
    primaryDriver: 'Specialist access, familiarity, and rapid scheduling',
    corridorRiskBoost: 0,
  },
  {
    id: 'ca_india',
    label: 'Canada → India',
    origin: 'Canada',
    flightHours: '14–18 hrs',
    timeZoneDelta: '9.5–12.5 hrs',
    visaNote: 'Indian e-Medical Visa required; verify provincial coverage limits before travel.',
    primaryDriver: 'Orthopedic/surgical wait times and uninsured dental/vision',
    corridorRiskBoost: 0.07,
  },
];

export interface ValueChainScenario {
  id: string;
  stageId: ValueChainStageId;
  perspective: ValueChainPerspective;
  title: string;
  problemSummary: string;
  founderImpact: string;
  mitigation: string;
  defaultProbabilityPct: number; // Editable hypothesis (0–100)
  impactScore: 1 | 2 | 3 | 4 | 5; // 5 = catastrophic / safety-critical
  revenueSharePct: number; // Share of monthly booking revenue exposed if unmitigated
  isEthicalDanger: boolean;
  ethicalProtocol?: string;
  distanceSensitive?: boolean;
  legalDomain?: string;
}

export type ValueChainStageId =
  | 'discovery_qualification'
  | 'quotes_trust'
  | 'legal_visa_clearance'
  | 'transit_flight'
  | 'hospital_treatment'
  | 'recovery_followup';

export interface ValueChainStage {
  id: ValueChainStageId;
  order: number;
  title: string;
  timelineWindow: string;
  patientGoal: string;
  revenueLink: string;
  idealSituation: string;
  topBottleneck: string;
  baseDropOffPct: number; // Planning hypothesis for % of qualified leads stalling here
}

export const PERSPECTIVE_META: Record<
  ValueChainPerspective,
  { label: string; shortLabel: string; color: string }
> = {
  patient_psych: { label: 'Patient Psychology & Bias', shortLabel: 'Psychology', color: '#7c3aed' },
  founder_ops: { label: 'Founder Troubles & Burnout', shortLabel: 'Founder Ops', color: '#0f172a' },
  competitor: { label: 'Competitor Pressure', shortLabel: 'Competitors', color: '#1d4ed8' },
  timeline: { label: 'Timeline & Logistics Risk', shortLabel: 'Timeline', color: '#d97706' },
  legal_ethical: { label: 'Legal & Ethical Danger', shortLabel: 'Legal / Ethical', color: '#dc2626' },
};

export const VALUE_CHAIN_STAGES: ValueChainStage[] = [
  {
    id: 'discovery_qualification',
    order: 1,
    title: 'Discovery & Financial Check',
    timelineWindow: 'Weeks -8 to -4',
    patientGoal: 'Find affordable treatment and confirm total budget feasibility.',
    revenueLink: 'Controls lead quality & wasted ad spend (CPL).',
    idealSituation: 'Pre-qualified patient with confirmed cash/savings/financing and clear elective need.',
    topBottleneck: 'High volume of curious leads who cannot afford flights + hospital bill + recovery.',
    baseDropOffPct: 35,
  },
  {
    id: 'quotes_trust',
    order: 2,
    title: 'Quotes, Trust & Comparison',
    timelineWindow: 'Weeks -4 to -2',
    patientGoal: 'Compare accredited hospitals and trust surgeon outcomes.',
    revenueLink: 'Drives enquiry-to-booking conversion rate.',
    idealSituation: 'Transparent all-inclusive written quotes from 2 JCI/NABH hospitals within 48 hours.',
    topBottleneck: 'Fear that lower price means lower safety; competitors bid aggressively or hospitals poach.',
    baseDropOffPct: 28,
  },
  {
    id: 'legal_visa_clearance',
    order: 3,
    title: 'Legal, Visa & Fitness Clearance',
    timelineWindow: 'Weeks -2 to -1',
    patientGoal: 'Secure medical visa, waivers, and doctor travel clearance.',
    revenueLink: 'Delays push revenue recognition and trigger cancellations.',
    idealSituation: 'Compliant written coordination agreement, e-Medical Visa issued, and physician fit-to-fly check.',
    topBottleneck: 'Visa delays, missing disclaimers, referral-fee compliance gaps, or unsafe clearance.',
    baseDropOffPct: 14,
  },
  {
    id: 'transit_flight',
    order: 4,
    title: 'International Flight & Arrival',
    timelineWindow: 'Days -2 to 0',
    patientGoal: 'Arrive safely in India with companion and confirmed pickup.',
    revenueLink: 'Last-minute flight disruptions cause costly rebookings.',
    idealSituation: 'Smooth transit with wheelchair/mobility assist, hotel booked, and hospital coordinator pickup.',
    topBottleneck: 'Long-haul fatigue, flight delays missing surgery slots, or caregiver stress.',
    baseDropOffPct: 6,
  },
  {
    id: 'hospital_treatment',
    order: 5,
    title: 'Hospital Admission & Treatment',
    timelineWindow: 'Days 1 to 14',
    patientGoal: 'Receive safe, dignified treatment matching quoted price.',
    revenueLink: 'Protects coordination fee payout and prevents disputes.',
    idealSituation: 'Treatment matches written quote, clear daily updates to family, no surprise add-ons.',
    topBottleneck: 'Hidden extra charges, communication breakdown, or acute surgical complication.',
    baseDropOffPct: 5,
  },
  {
    id: 'recovery_followup',
    order: 6,
    title: 'Return Flight & Follow-Up Care',
    timelineWindow: 'Days 15 to 90',
    patientGoal: 'Fly home safely and continue recovery with local doctors.',
    revenueLink: 'Drives referrals, LTV, and prevents chargebacks/lawsuits.',
    idealSituation: 'Surgeon signs fit-to-fly, complete discharge summary handed to home doctor, scheduled tele-check.',
    topBottleneck: 'Post-op DVT/infection during flight home or local doctor refusing follow-up care.',
    baseDropOffPct: 8,
  },
];

export const DEFAULT_SCENARIOS: ValueChainScenario[] = [
  // Stage 1: Discovery & Financial Check
  {
    id: 'dq_psych_price_illusion',
    stageId: 'discovery_qualification',
    perspective: 'patient_psych',
    title: 'Sticker-Shock Blindspot ("Surgery-Only" Thinking)',
    problemSummary: 'Patient compares only surgery price and forgets flights, companion stay, recovery hotel, and follow-up.',
    founderImpact: 'High drop-off after hours of founder/staff consultation calls.',
    mitigation: 'Show an honest total trip budget estimator before booking a discovery call.',
    defaultProbabilityPct: 55,
    impactScore: 3,
    revenueSharePct: 18,
    isEthicalDanger: false,
  },
  {
    id: 'dq_founder_unqualified_flood',
    stageId: 'discovery_qualification',
    perspective: 'founder_ops',
    title: 'Financial Capability Gap (Unfunded Enquiries)',
    problemSummary: 'Hard to verify upfront if a lead can actually fund $6k–$20k out-of-pocket without insurance.',
    founderImpact: 'Ad budget burns quickly while founder chases leads who stall for financing.',
    mitigation: 'Use simple budget-band pre-qualification checks before requesting hospital quotes.',
    defaultProbabilityPct: 60,
    impactScore: 4,
    revenueSharePct: 25,
    isEthicalDanger: false,
  },
  {
    id: 'dq_comp_cpc_inflation',
    stageId: 'discovery_qualification',
    perspective: 'competitor',
    title: 'Incumbent Ad Bidding (Vaidam / Bookimed)',
    problemSummary: 'Larger platforms bid heavily on high-intent keywords like "India knee replacement cost".',
    founderImpact: 'Customer acquisition cost (CPL) spikes above modeled break-even threshold.',
    mitigation: 'Focus on narrow high-savings niche corridors and transparent cost-comparison content.',
    defaultProbabilityPct: 50,
    impactScore: 4,
    revenueSharePct: 20,
    isEthicalDanger: false,
  },
  {
    id: 'dq_ethical_emergency',
    stageId: 'discovery_qualification',
    perspective: 'legal_ethical',
    title: 'Urgent / Unstable Patient Seeking Cheap Travel Care',
    problemSummary: 'A patient experiencing an acute or emergency condition tries to delay local ER care to save money abroad.',
    founderImpact: 'Severe ethical hazard, potential harm, and legal/reputational liability.',
    mitigation: 'Immediate red-flag disclaimer: never coordinate emergency or unstable cases; advise local emergency care.',
    defaultProbabilityPct: 15,
    impactScore: 5,
    revenueSharePct: 40,
    isEthicalDanger: true,
    ethicalProtocol: 'STOP coordination immediately. Direct the individual to local emergency medical services and log non-PHI refusal.',
    legalDomain: 'Medical liability',
  },

  // Stage 2: Quotes, Trust & Comparison
  {
    id: 'qt_psych_cheap_unsafe',
    stageId: 'quotes_trust',
    perspective: 'patient_psych',
    title: 'Trust Paradox ("If It Is 70% Cheaper, Is It Unsafe?")',
    problemSummary: 'Western patients equate low healthcare prices with poor hygiene, outdated equipment, or weak regulation.',
    founderImpact: 'Long hesitation cycles, repeated reassurance calls, and lost bookings.',
    mitigation: 'Highlight independent JCI/NABH accreditation links, surgeon credentials, and objective complication questions.',
    defaultProbabilityPct: 62,
    impactScore: 4,
    revenueSharePct: 22,
    isEthicalDanger: false,
  },
  {
    id: 'qt_founder_slow_quotes',
    stageId: 'quotes_trust',
    perspective: 'founder_ops',
    title: 'Delayed Hospital Quote Turnaround',
    problemSummary: 'Indian hospital international desks take 4–7 days to respond, causing US leads to go cold or pick another vendor.',
    founderImpact: 'Founder spends evenings chasing hospital coordinators across time zones.',
    mitigation: 'Require 48-hour written quote SLAs and maintain 2+ backup hospitals per specialty.',
    defaultProbabilityPct: 48,
    impactScore: 3,
    revenueSharePct: 16,
    isEthicalDanger: false,
  },
  {
    id: 'qt_comp_direct_poach',
    stageId: 'quotes_trust',
    perspective: 'competitor',
    title: 'Hospital Bypass / Direct Poaching',
    problemSummary: 'Once a patient sees the hospital name on a quote, they contact the hospital desk directly to skip your fee.',
    founderImpact: 'Zero revenue earned despite completing discovery and coordination work.',
    mitigation: 'Bundle real ongoing concierge value (visa, recovery stay, advocacy) and signed partner fee protections.',
    defaultProbabilityPct: 42,
    impactScore: 4,
    revenueSharePct: 24,
    isEthicalDanger: false,
  },
  {
    id: 'qt_ethical_hidden_records',
    stageId: 'quotes_trust',
    perspective: 'legal_ethical',
    title: 'Unsecured Sharing of Patient Medical Records',
    problemSummary: 'Patients email sensitive scans or diagnoses over unencrypted channels or into a non-compliant research app.',
    founderImpact: 'GDPR / HIPAA / Indian DPDP Act privacy breach risk and fines.',
    mitigation: 'Never store PHI in this research app; enforce encrypted provider portals and legal review before clinical intake.',
    defaultProbabilityPct: 28,
    impactScore: 5,
    revenueSharePct: 30,
    isEthicalDanger: true,
    ethicalProtocol: 'HALT file collection. Delete accidental PHI immediately, notify founder/legal counsel, and route solely via hospital portal.',
    legalDomain: 'Patient privacy',
  },

  // Stage 3: Legal, Visa & Fitness Clearance
  {
    id: 'lv_timeline_visa_delay',
    stageId: 'legal_visa_clearance',
    perspective: 'timeline',
    title: 'e-Medical Visa & Invitation Letter Delay',
    problemSummary: 'Hospital invitation letter errors or embassy backlog push departure past the reserved surgical slot.',
    founderImpact: 'Founder scrambles to rebook surgeon, hotel, and flights simultaneously.',
    mitigation: 'Start visa paperwork checklist 3+ weeks out and verify passport validity early.',
    defaultProbabilityPct: 34,
    impactScore: 3,
    revenueSharePct: 14,
    isEthicalDanger: false,
  },
  {
    id: 'lv_legal_referral_compliance',
    stageId: 'legal_visa_clearance',
    perspective: 'legal_ethical',
    title: 'Referral / Fee-Splitting & Marketing Compliance',
    problemSummary: 'Unclear whether hospital referral commissions or US-targeted treatment ads trigger healthcare/legal restrictions.',
    founderImpact: 'Contract voidance, payment processor freeze, or regulatory penalties.',
    mitigation: 'Get formal cross-border legal opinion; document transparent coordination fee model vs lawful referral terms.',
    defaultProbabilityPct: 30,
    impactScore: 5,
    revenueSharePct: 35,
    isEthicalDanger: true,
    ethicalProtocol: 'Pause commission-based claims or ads until licensed healthcare counsel approves jurisdiction-specific structure.',
    legalDomain: 'Cross-border healthcare requirements',
  },
  {
    id: 'lv_ethical_unfit_fly',
    stageId: 'legal_visa_clearance',
    perspective: 'legal_ethical',
    title: 'Unfit-to-Fly Patient Pressured to Keep Booking',
    problemSummary: 'Financial pressure tempts a broker or clinic to proceed even when a patient has uncontrolled risk factors for long flight.',
    founderImpact: 'Direct risk to human life and total destruction of company ethics and liability shield.',
    mitigation: 'Require independent physician clearance; cancel or refund coordination fee without penalty if unsafe.',
    defaultProbabilityPct: 12,
    impactScore: 5,
    revenueSharePct: 50,
    isEthicalDanger: true,
    ethicalProtocol: 'ESCALATE IMMEDIATELY. Defer travel unconditionally until a licensed physician clears fitness to fly in writing.',
    legalDomain: 'Medical liability',
  },

  // Stage 4: International Flight & Arrival
  {
    id: 'tf_psych_transit_panic',
    stageId: 'transit_flight',
    perspective: 'patient_psych',
    title: 'Long-Haul Anxiety, Jet Lag & Caregiver Panic',
    problemSummary: 'Navigating 15+ hour flights, customs, and an unfamiliar city before major surgery spikes fear and buyer remorse.',
    founderImpact: 'High-stress 24/7 WhatsApp/phone calls hitting the founder in the middle of the night.',
    mitigation: 'Send step-by-step arrival photo guide, pre-arranged mobility assist, and local English-speaking ground escort.',
    defaultProbabilityPct: 45,
    impactScore: 3,
    revenueSharePct: 10,
    distanceSensitive: true,
    isEthicalDanger: false,
  },
  {
    id: 'tf_timeline_flight_cancel',
    stageId: 'transit_flight',
    perspective: 'timeline',
    title: 'Missed Connection or Surgery Slot Cancellation',
    problemSummary: 'Weather, airline delay, or visa glitch causes the patient to miss pre-op consultation and surgeon window.',
    founderImpact: 'Cascading extra hotel nights, refund arguments, and unpaid re-coordination hours.',
    mitigation: 'Build a 48-hour arrival buffer before pre-op labs; recommend flexible tickets and travel disruption insurance.',
    defaultProbabilityPct: 26,
    impactScore: 3,
    revenueSharePct: 12,
    distanceSensitive: true,
    isEthicalDanger: false,
  },

  // Stage 5: Hospital Admission & Treatment
  {
    id: 'ht_founder_quote_drift',
    stageId: 'hospital_treatment',
    perspective: 'founder_ops',
    title: 'Final Bill Exceeds Quoted Estimate ("Quote Drift")',
    problemSummary: 'Hospital discovers additional implant, ICU day, or diagnostic cost during stay, surprising patient and family.',
    founderImpact: 'Trust collapses instantly; founder caught mediating hostile billing disputes.',
    mitigation: 'Insist on itemized written package inclusions/exclusions and contingency range (+15–20%) upfront.',
    defaultProbabilityPct: 32,
    impactScore: 4,
    revenueSharePct: 20,
    isEthicalDanger: false,
  },
  {
    id: 'ht_ethical_complication',
    stageId: 'hospital_treatment',
    perspective: 'legal_ethical',
    title: 'Serious Surgical Complication or Billing Hold',
    problemSummary: 'Patient suffers an unexpected medical complication far from family, or faces discharge delay over disputed charges.',
    founderImpact: 'Existential ethical, emotional, legal, and reputational crisis for the founder.',
    mitigation: 'Verify complication-coverage policy and emergency escalation contacts before admission; keep patient advocacy independent.',
    defaultProbabilityPct: 14,
    impactScore: 5,
    revenueSharePct: 50,
    isEthicalDanger: true,
    ethicalProtocol: 'Activate emergency escalation protocol: contact hospital clinical director, family emergency contact, embassy/consulate if needed, and legal counsel.',
    legalDomain: 'Hospital credential verification',
  },

  // Stage 6: Return Flight & Follow-Up Care
  {
    id: 'rf_ethical_dvt_early_fly',
    stageId: 'recovery_followup',
    perspective: 'legal_ethical',
    title: 'Premature Return Flight Causing DVT / Infection',
    problemSummary: 'Patient rushes to fly home too soon after orthopedic/cardiac surgery to save hotel cost or miss less work.',
    founderImpact: 'Life-threatening blood clot or infection mid-flight; catastrophic moral and legal failure.',
    mitigation: 'Mandate written surgeon fit-to-fly clearance and minimum recovery stay window baked into total budget.',
    defaultProbabilityPct: 18,
    impactScore: 5,
    revenueSharePct: 45,
    distanceSensitive: true,
    isEthicalDanger: true,
    ethicalProtocol: 'DO NOT assist with early departure against medical advice. Document surgeon instructions and arrange extended recovery lodging.',
    legalDomain: 'Travel and treatment coordination risks',
  },
  {
    id: 'rf_psych_home_doctor_refusal',
    stageId: 'recovery_followup',
    perspective: 'patient_psych',
    title: 'Home-Country Doctor Refuses Post-Op Follow-Up',
    problemSummary: 'US/UK physician declines routine follow-up for surgery performed abroad due to liability concerns.',
    founderImpact: 'Negative reviews, refund demands, and patient abandonment anxiety.',
    mitigation: 'Help patient identify a willing local follow-up physician or tele-rehab plan before booking travel.',
    defaultProbabilityPct: 38,
    impactScore: 4,
    revenueSharePct: 18,
    isEthicalDanger: false,
  },
  {
    id: 'rf_founder_chargeback',
    stageId: 'recovery_followup',
    perspective: 'founder_ops',
    title: 'Refund Dispute / Chargeback After Return',
    problemSummary: 'Dissatisfied patient disputes coordination fee card payment weeks after treatment completes.',
    founderImpact: 'Sudden cash drain, payment processor reserves, and founder time spent fighting disputes.',
    mitigation: 'Use clear written scope-of-service agreements separating coordination deliverables from clinical outcomes.',
    defaultProbabilityPct: 22,
    impactScore: 3,
    revenueSharePct: 15,
    isEthicalDanger: false,
  },
];

export interface EvaluatedScenario extends ValueChainScenario {
  effectiveProbabilityPct: number;
  riskScore: number; // 0 to 100 (probabilityPct * impactScore / 5)
  severityBand: 'Low' | 'Moderate' | 'High' | 'Critical';
  monthlyRevenueAtRiskUsd: number | null;
}

export interface StageEvaluation extends ValueChainStage {
  effectiveDropOffPct: number;
  survivalRatePct: number; // 100 - effectiveDropOffPct
  cumulativeSurvivalPct: number; // Compound probability remaining after this stage
  scenarioCount: number;
  ethicalDangerCount: number;
  avgRiskScore: number;
  maxRiskScore: number;
}

export interface ValueChainSummary {
  corridor: RouteCorridor;
  stages: StageEvaluation[];
  scenarios: EvaluatedScenario[];
  cumulativeCompletionPct: number;
  ethicalDangerCount: number;
  criticalCount: number;
  topRiskStage: StageEvaluation;
  totalMonthlyRevenueAtRiskUsd: number | null;
}

export function getSeverityBand(riskScore: number, isEthicalDanger: boolean): EvaluatedScenario['severityBand'] {
  if (isEthicalDanger && riskScore >= 12) return 'Critical';
  if (riskScore >= 50) return 'Critical';
  if (riskScore >= 32) return 'High';
  if (riskScore >= 16) return 'Moderate';
  return 'Low';
}

/**
 * Computes corridor-adjusted probabilities, sequential compound journey survival,
 * severity bands, and optional revenue-at-risk from the Base monthly revenue model.
 */
export function evaluateValueChain(params: {
  corridorId: RouteCorridorId;
  probabilityOverrides?: Record<string, number>;
  monthlyBaseRevenueUsd?: number | null;
  scenarios?: ValueChainScenario[];
}): ValueChainSummary {
  const corridor = ROUTE_CORRIDORS.find((c) => c.id === params.corridorId) ?? ROUTE_CORRIDORS[0];
  const overrides = params.probabilityOverrides ?? {};
  const sourceScenarios = params.scenarios ?? DEFAULT_SCENARIOS;
  const baseRev =
    typeof params.monthlyBaseRevenueUsd === 'number' && params.monthlyBaseRevenueUsd > 0
      ? params.monthlyBaseRevenueUsd
      : null;

  const evaluatedScenarios: EvaluatedScenario[] = sourceScenarios.map((sc) => {
    const hasOverride = typeof overrides[sc.id] === 'number';
    const rawPct = hasOverride
      ? overrides[sc.id]
      : sc.defaultProbabilityPct + (sc.distanceSensitive ? Math.round(corridor.corridorRiskBoost * 100) : 0);
    const effectiveProbabilityPct = Math.max(0, Math.min(100, Math.round(rawPct)));
    const riskScore = Math.round(((effectiveProbabilityPct * sc.impactScore) / 5) * 10) / 10;
    const severityBand = getSeverityBand(riskScore, sc.isEthicalDanger);
    const monthlyRevenueAtRiskUsd =
      baseRev !== null
        ? Math.round(baseRev * (effectiveProbabilityPct / 100) * (sc.revenueSharePct / 100))
        : null;

    return {
      ...sc,
      effectiveProbabilityPct,
      riskScore,
      severityBand,
      monthlyRevenueAtRiskUsd,
    };
  });

  // Compute sequential cumulative survival probability across the 6 journey stages
  let cumulativeFactor = 1;
  const stageEvals: StageEvaluation[] = VALUE_CHAIN_STAGES.map((stage) => {
    const stageScenarios = evaluatedScenarios.filter((s) => s.stageId === stage.id);
    const isTransitOrFollowup = stage.id === 'transit_flight' || stage.id === 'recovery_followup';
    const effectiveDropOffPct = Math.max(
      0,
      Math.min(
        95,
        stage.baseDropOffPct + (isTransitOrFollowup ? Math.round(corridor.corridorRiskBoost * 60) : 0)
      )
    );
    const survivalRatePct = 100 - effectiveDropOffPct;
    cumulativeFactor *= survivalRatePct / 100;
    const cumulativeSurvivalPct = Math.round(cumulativeFactor * 1000) / 10;

    const ethicalDangerCount = stageScenarios.filter((s) => s.isEthicalDanger).length;
    const avgRiskScore =
      stageScenarios.length > 0
        ? Math.round((stageScenarios.reduce((sum, s) => sum + s.riskScore, 0) / stageScenarios.length) * 10) / 10
        : 0;
    const maxRiskScore =
      stageScenarios.length > 0 ? Math.max(...stageScenarios.map((s) => s.riskScore)) : 0;

    return {
      ...stage,
      effectiveDropOffPct,
      survivalRatePct,
      cumulativeSurvivalPct,
      scenarioCount: stageScenarios.length,
      ethicalDangerCount,
      avgRiskScore,
      maxRiskScore,
    };
  });

  const topRiskStage = [...stageEvals].sort((a, b) => b.maxRiskScore - a.maxRiskScore)[0] ?? stageEvals[0];
  const ethicalDangerCount = evaluatedScenarios.filter((s) => s.isEthicalDanger).length;
  const criticalCount = evaluatedScenarios.filter((s) => s.severityBand === 'Critical').length;

  const totalMonthlyRevenueAtRiskUsd =
    baseRev !== null
      ? Math.min(
          Math.round(baseRev),
          evaluatedScenarios.reduce((sum, s) => sum + (s.monthlyRevenueAtRiskUsd ?? 0), 0)
        )
      : null;

  return {
    corridor,
    stages: stageEvals,
    scenarios: evaluatedScenarios,
    cumulativeCompletionPct: Math.round(cumulativeFactor * 1000) / 10,
    ethicalDangerCount,
    criticalCount,
    topRiskStage,
    totalMonthlyRevenueAtRiskUsd,
  };
}
