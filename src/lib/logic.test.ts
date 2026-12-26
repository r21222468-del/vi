import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFinancialModel,
  buildAnnualProjection,
  buildSensitivityMatrix,
} from './financialModel';
import {
  aggregateWeeklyMetrics,
  filterAndCompareMetrics,
  isValidIsoWeek,
  sanitizeExternalUrl,
} from './metrics';
import { escapeCsvCell, providersToCsv } from './exports';
import type { ProviderProfile, WeeklyMetric } from '../types/models';

test('calculateFinancialModel matches exact prompt formulas', () => {
  const out = calculateFinancialModel({
    qualifiedLeadsPerMonth: 200,
    bookingConversionPct: 15,
    treatmentCompletionPct: 80,
    coordinationFeeUsd: 1500,
    directVariableCostUsd: 300,
    marketingCostPerLeadUsd: 40,
    fixedOverheadPerMonthUsd: 12000,
  });

  // Bookings = 200 * 0.15 = 30
  assert.equal(out.bookings, 30);
  // Completed = 30 * 0.80 = 24
  assert.equal(out.completedPatients, 24);
  // Gross Revenue = 24 * 1500 = 36000
  assert.equal(out.grossRevenue, 36000);
  // Direct Costs = 24 * 300 = 7200
  assert.equal(out.directCosts, 7200);
  // Marketing Spend = 200 * 40 = 8000
  assert.equal(out.marketingSpend, 8000);
  // Operating Result = 36000 - 7200 - 8000 - 12000 = 8800
  assert.equal(out.operatingResult, 8800);
  // Contribution Per Patient = 1500 - 300 = 1200
  assert.equal(out.contributionPerPatient, 1200);
  // Contribution Per Lead = 1200 * 0.15 * 0.80 - 40 = 144 - 40 = 104
  assert.equal(Math.round(out.contributionPerLead * 100) / 100, 104);
  // Break-even Leads = ceil(12000 / 104) = 116
  assert.equal(out.breakEvenStatus, 'achievable');
  assert.equal(out.breakEvenLeads, 116);
});

test('calculateFinancialModel handles zero and negative unit economics safely', () => {
  const negative = calculateFinancialModel({
    qualifiedLeadsPerMonth: 100,
    bookingConversionPct: 5,
    treatmentCompletionPct: 50,
    coordinationFeeUsd: 500,
    directVariableCostUsd: 400,
    marketingCostPerLeadUsd: 25,
    fixedOverheadPerMonthUsd: 5000,
  });
  assert.equal(negative.breakEvenLeads, null);
  assert.equal(negative.breakEvenStatus, 'non_positive_unit_economics');

  const zeroed = calculateFinancialModel({
    qualifiedLeadsPerMonth: 0,
    bookingConversionPct: 0,
    treatmentCompletionPct: 0,
    coordinationFeeUsd: 0,
    directVariableCostUsd: 0,
    marketingCostPerLeadUsd: 0,
    fixedOverheadPerMonthUsd: 0,
  });
  assert.equal(zeroed.breakEvenLeads, null);
  assert.equal(zeroed.breakEvenStatus, 'non_positive_unit_economics');
  assert.equal(zeroed.costPerCompletedPatient, null);
});

test('buildAnnualProjection produces 12 cumulative months', () => {
  const annual = buildAnnualProjection({
    qualifiedLeadsPerMonth: 100,
    bookingConversionPct: 10,
    treatmentCompletionPct: 80,
    coordinationFeeUsd: 2000,
    directVariableCostUsd: 500,
    marketingCostPerLeadUsd: 50,
    fixedOverheadPerMonthUsd: 6000,
  });
  assert.equal(annual.rows.length, 12);
  assert.equal(annual.annualCompletedPatients, 96);
  assert.equal(annual.annualRevenue, 192000);
  assert.equal(annual.rows[11].cumulativeResult, annual.annualOperatingResult);
});

test('buildSensitivityMatrix returns 5x5 grid with monotonic operating profit', () => {
  const matrix = buildSensitivityMatrix({
    qualifiedLeadsPerMonth: 150,
    bookingConversionPct: 10,
    treatmentCompletionPct: 80,
    coordinationFeeUsd: 1500,
    directVariableCostUsd: 300,
    marketingCostPerLeadUsd: 30,
    fixedOverheadPerMonthUsd: 5000,
  });
  assert.equal(matrix.length, 5);
  assert.equal(matrix[0].length, 5);
  assert.ok(matrix[4][4].operatingResult > matrix[0][0].operatingResult);
});

test('weekly metrics aggregation and period comparison work accurately', () => {
  const sample: WeeklyMetric[] = [
    {
      id: '2026-W49',
      projectId: 'medtravel-main',
      reportingWeek: '2026-W49',
      country: 'United States',
      treatmentCategory: 'Orthopedics & Joint Replacement',
      newEnquiries: 20,
      qualifiedLeads: 10,
      providerQuotesRequested: 4,
      bookingsConfirmed: 2,
      treatmentsCompleted: 1,
      actualRevenueUsd: 1500,
      marketingSpendUsd: 400,
      createdBy: 'u1',
      updatedBy: 'u1',
      updatedByName: 'Founder 1',
    },
    {
      id: '2026-W50',
      projectId: 'medtravel-main',
      reportingWeek: '2026-W50',
      country: 'United States',
      treatmentCategory: 'Orthopedics & Joint Replacement',
      newEnquiries: 40,
      qualifiedLeads: 20,
      providerQuotesRequested: 8,
      bookingsConfirmed: 4,
      treatmentsCompleted: 2,
      actualRevenueUsd: 3000,
      marketingSpendUsd: 600,
      createdBy: 'u1',
      updatedBy: 'u1',
      updatedByName: 'Founder 1',
    },
  ];
  const agg = aggregateWeeklyMetrics(sample);
  assert.equal(agg.actualRevenue, 4500);
  assert.equal(agg.costPerQualifiedLead, 1000 / 30);

  const compared = filterAndCompareMetrics(sample, {
    country: 'All Markets',
    category: 'All Specialties',
    windowWeeks: 1,
    granularity: 'weekly',
  });
  assert.equal(compared.comparison.current.actualRevenue, 3000);
  assert.equal(compared.comparison.previous.actualRevenue, 1500);
  assert.equal(compared.comparison.revenueDeltaPct, 100);
});

test('ISO week validator and URL sanitizer block invalid inputs', () => {
  assert.equal(isValidIsoWeek('2026-W01'), true);
  assert.equal(isValidIsoWeek('2026-W53'), true);
  assert.equal(isValidIsoWeek('2026-W54'), false);
  assert.equal(isValidIsoWeek('2026-12'), false);
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,hi'), null);
  assert.equal(sanitizeExternalUrl('https://www.vaidam.com'), 'https://www.vaidam.com/');
});

test('CSV export neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(escapeCsvCell('Apollo "Main"'), '"Apollo ""Main"""');
  const csv = providersToCsv([
    {
      id: 'p1',
      projectId: 'medtravel-main',
      name: '=HYPERLINK("http://evil")',
      city: 'Chennai',
      partnershipStatus: 'Discovered',
      updatedBy: 'u1',
    } as ProviderProfile,
  ]);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://evil"")"`));
});

import { cosineSimilarity, formatSimilarityPct, rankBySimilarity } from './similarity';
import {
  computeVerificationMilestones,
  evaluateEmployeeWorkflow,
  getWizardStorageKey,
  shouldAutoOpenWizard,
} from './workflow';
import { evaluateValueChain, getSeverityBand } from './valueChain';

test('cosineSimilarity handles identical, orthogonal, mismatched, and zero vectors', () => {
  assert.equal(Math.round(cosineSimilarity([1, 2, 3], [1, 2, 3]) * 1000) / 1000, 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
  assert.equal(cosineSimilarity([1, 2], [1, 2, 3]), 0);
  assert.equal(formatSimilarityPct(0.846), 85);
  assert.equal(formatSimilarityPct(-0.2), 0);
});

test('rankBySimilarity sorts descending and respects minScore and limit', () => {
  const ranked = rankBySimilarity(
    [1, 0],
    [
      { item: 'low', embedding: [0.1, 0.99] },
      { item: 'exact', embedding: [1, 0] },
      { item: 'mid', embedding: [0.7, 0.7] },
    ],
    { minScore: 0.5, limit: 2 }
  );
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].item, 'exact');
  assert.equal(ranked[1].item, 'mid');
});

test('evaluateEmployeeWorkflow accurately tracks empty vs complete 5-step journey', () => {
  const empty = evaluateEmployeeWorkflow({
    researchEntries: [],
    competitors: [],
    providers: [],
    assumptions: {},
    weeklyMetrics: [],
  });
  assert.equal(empty.completedSteps, 0);
  assert.equal(empty.allReady, false);
  assert.equal(empty.recommendedNextStep?.stepNumber, 1);

  const complete = evaluateEmployeeWorkflow({
    researchEntries: [
      {
        id: 'r1',
        projectId: 'medtravel-main',
        title: 'US Orthopedic Costs',
        category: "C. India's Cost Advantage",
        country: 'United States',
        sourceUrl: 'https://www.who.int/data',
        confidenceRating: 'High',
        researcherUid: 'u1',
        researcherName: 'Emp 1',
        reviewStatus: 'Validated',
      },
    ],
    competitors: [
      {
        id: 'c1',
        projectId: 'medtravel-main',
        companyName: 'Vaidam',
        businessModel: 'Commission & facilitation',
        sourceCitations: 'https://www.vaidam.com',
        updatedBy: 'u1',
      },
      { id: 'c2', projectId: 'medtravel-main', companyName: 'Bookimed', updatedBy: 'u1' },
      { id: 'c3', projectId: 'medtravel-main', companyName: 'PlacidWay', updatedBy: 'u1' },
    ],
    providers: [
      {
        id: 'p1',
        projectId: 'medtravel-main',
        name: 'Apollo Hospitals Chennai',
        city: 'Chennai',
        website: 'https://www.apollohospitals.com',
        partnershipStatus: 'Researched',
        updatedBy: 'u1',
      },
    ],
    assumptions: {
      base: {
        id: 'base',
        projectId: 'medtravel-main',
        scenario: 'base',
        qualifiedLeadsPerMonth: 200,
        bookingConversionPct: 15,
        treatmentCompletionPct: 80,
        coordinationFeeUsd: 1500,
        directVariableCostUsd: 300,
        marketingCostPerLeadUsd: 40,
        fixedOverheadPerMonthUsd: 12000,
        updatedBy: 'u1',
        updatedByName: 'Emp 1',
      },
    },
    weeklyMetrics: [
      {
        id: '2026-W50',
        projectId: 'medtravel-main',
        reportingWeek: '2026-W50',
        newEnquiries: 10,
        qualifiedLeads: 5,
        providerQuotesRequested: 2,
        bookingsConfirmed: 1,
        treatmentsCompleted: 0,
        actualRevenueUsd: 0,
        marketingSpendUsd: 200,
        createdBy: 'u1',
        updatedBy: 'u1',
        updatedByName: 'Emp 1',
      },
    ],
  });
  assert.equal(complete.completedSteps, 5);
  assert.equal(complete.completionPct, 100);
  assert.equal(complete.allReady, true);
  assert.equal(complete.recommendedNextStep, null);
});

test('shouldAutoOpenWizard respects investor role, dismissal flag, and completion status', () => {
  assert.equal(getWizardStorageKey('uid-123'), 'medtravel_wizard_dismissed_uid-123');
  assert.equal(shouldAutoOpenWizard({ isInvestor: false, dismissedFlag: null, allReady: false }), true);
  assert.equal(shouldAutoOpenWizard({ isInvestor: true, dismissedFlag: null, allReady: false }), false);
  assert.equal(shouldAutoOpenWizard({ isInvestor: false, dismissedFlag: '1', allReady: false }), false);
  assert.equal(shouldAutoOpenWizard({ isInvestor: false, dismissedFlag: null, allReady: true }), false);
});

test('computeVerificationMilestones reports research and financial milestone badges', () => {
  const empty = computeVerificationMilestones({
    researchEntries: [],
    competitors: [],
    providers: [],
    assumptions: {},
    weeklyMetrics: [],
  });
  assert.equal(empty.length, 6);
  assert.equal(empty.filter((m) => m.group === 'research').length, 3);
  assert.equal(empty.filter((m) => m.group === 'financial').length, 3);
  assert.equal(empty.filter((m) => m.verified).length, 0);

  const partial = computeVerificationMilestones({
    researchEntries: [
      {
        id: 'r1',
        projectId: 'medtravel-main',
        title: 'India Pricing Study',
        category: "C. India's Cost Advantage",
        country: 'United States',
        sourceUrl: 'https://www.who.int',
        confidenceRating: 'High',
        researcherUid: 'u1',
        researcherName: 'Emp 1',
        reviewStatus: 'Validated',
      },
    ],
    competitors: [],
    providers: [],
    assumptions: {
      base: {
        id: 'base',
        projectId: 'medtravel-main',
        scenario: 'base',
        qualifiedLeadsPerMonth: 200,
        bookingConversionPct: 15,
        treatmentCompletionPct: 80,
        coordinationFeeUsd: 1500,
        directVariableCostUsd: 300,
        marketingCostPerLeadUsd: 40,
        fixedOverheadPerMonthUsd: 12000,
        updatedBy: 'u1',
        updatedByName: 'Emp 1',
      },
    },
    weeklyMetrics: [],
  });
  assert.equal(partial.filter((m) => m.verified).length, 4);
  assert.equal(partial.find((m) => m.id === 'ms_competitors')?.verified, false);
  assert.equal(partial.find((m) => m.id === 'ms_weekly_actuals')?.verified, false);
});

test('evaluateValueChain computes corridor risk boost, ethical flags, overrides, and revenue at risk', () => {
  const us = evaluateValueChain({ corridorId: 'us_india', monthlyBaseRevenueUsd: 36000 });
  const me = evaluateValueChain({ corridorId: 'me_india', monthlyBaseRevenueUsd: 36000 });

  assert.equal(us.stages.length, 6);
  assert.ok(us.ethicalDangerCount >= 5);
  // Long-haul US->India flight should yield strictly lower cumulative completion probability than short UAE->India flight
  assert.ok(us.cumulativeCompletionPct < me.cumulativeCompletionPct);
  assert.ok(us.totalMonthlyRevenueAtRiskUsd !== null && us.totalMonthlyRevenueAtRiskUsd <= 36000);
  // Override updates effective probability cleanly
  const overridden = evaluateValueChain({
    corridorId: 'us_india',
    probabilityOverrides: { dq_founder_unqualified_flood: 10 },
  });
  const target = overridden.scenarios.find((s) => s.id === 'dq_founder_unqualified_flood');
  assert.equal(target?.effectiveProbabilityPct, 10);
  assert.equal(getSeverityBand(15, true), 'Critical');
  assert.equal(getSeverityBand(10, false), 'Low');
});

import {
  classifyMarketQuadrant,
  computeHospitalScorecard,
  computeTripBudget,
  evaluateMarketMatrix,
  formatBudgetBandBlock,
  generateViabilityReport,
  parseBudgetBands,
  stripBudgetBandBlock,
} from './selectionTools';

test('computeHospitalScorecard computes weighted 0-100 score and tier', () => {
  assert.equal(computeHospitalScorecard(undefined).tier, 'Unrated');
  const top = computeHospitalScorecard({
    accreditation: 5,
    quoteSla: 4,
    priceTransparency: 5,
    intlDesk: 4,
    specialtyFit: 5,
  });
  // (5*0.25 + 4*0.2 + 5*0.2 + 4*0.2 + 5*0.15) = 4.6 -> 4.6/5 = 92
  assert.equal(top.weightedScore, 92);
  assert.equal(top.tier, 'Top Pick');

  const partial = computeHospitalScorecard({ accreditation: 2, quoteSla: 2 });
  assert.equal(partial.weightedScore, 40);
  assert.equal(partial.tier, 'Needs Review');
});

test('evaluateMarketMatrix classifies quadrants and merges real research/weekly counts', () => {
  assert.equal(classifyMarketQuadrant(70, 24), 'Launch First');
  assert.equal(classifyMarketQuadrant(88, 68), 'High Reward / High Friction');
  assert.equal(classifyMarketQuadrant(45, 30), 'Opportunistic');
  assert.equal(classifyMarketQuadrant(40, 75), 'Deprioritize');

  const rows = evaluateMarketMatrix({
    researchEntries: [
      {
        id: 'r1',
        projectId: 'medtravel-main',
        title: 'UK waitlists',
        category: 'A. Market',
        country: 'United Kingdom',
        confidenceRating: 'High',
        researcherUid: 'u1',
        researcherName: 'Emp',
        reviewStatus: 'Validated',
      },
    ],
    weeklyMetrics: [
      {
        id: '2026-W50',
        projectId: 'medtravel-main',
        reportingWeek: '2026-W50',
        country: 'United Kingdom',
        newEnquiries: 10,
        qualifiedLeads: 6,
        providerQuotesRequested: 2,
        bookingsConfirmed: 1,
        treatmentsCompleted: 0,
        actualRevenueUsd: 0,
        marketingSpendUsd: 100,
        createdBy: 'u1',
        updatedBy: 'u1',
        updatedByName: 'Emp',
      },
    ],
  });
  const uk = rows.find((r) => r.country === 'United Kingdom');
  assert.equal(uk?.researchCount, 1);
  assert.equal(uk?.validatedResearchCount, 1);
  assert.equal(uk?.weeklyLeads, 6);
  assert.equal(uk?.weeklyBookings, 1);
});

test('computeTripBudget calculates all-in cost, savings, and affordability status', () => {
  const ready = computeTripBudget({
    procedureUsd: 8000,
    coordinationFeeUsd: 1500,
    roundTripFlightUsd: 1600,
    companionFlightUsd: 1600,
    lodgingUsd: 1300,
    contingencyPct: 10,
    homeCountryCostUsd: 45000,
    availableBudgetUsd: 18000,
  });
  assert.equal(ready.subtotalUsd, 14000);
  assert.equal(ready.contingencyUsd, 1400);
  assert.equal(ready.totalTripUsd, 15400);
  assert.equal(ready.savingsUsd, 29600);
  assert.equal(ready.affordabilityStatus, 'Ready');

  const gap = computeTripBudget({
    procedureUsd: 8000,
    coordinationFeeUsd: 1500,
    roundTripFlightUsd: 1600,
    companionFlightUsd: 0,
    lodgingUsd: 900,
    contingencyPct: 0,
    homeCountryCostUsd: 30000,
    availableBudgetUsd: 9000,
  });
  assert.equal(gap.affordabilityStatus, 'Gap — Financing Needed');
  assert.equal(gap.budgetGapUsd, 3000);
});

test('budget band block formats, parses, and strips cleanly', () => {
  const block = formatBudgetBandBlock({ readyCash: 5, financingNeeded: 3, underBudget: 2, unknown: 1 });
  const combined = `Strong week. ${block}`;
  assert.deepEqual(parseBudgetBands(combined), {
    readyCash: 5,
    financingNeeded: 3,
    underBudget: 2,
    unknown: 1,
  });
  assert.equal(stripBudgetBandBlock(combined), 'Strong week.');
});

test('generateViabilityReport flags negative economics as No-Go and missing data as Caution', () => {
  const noGo = generateViabilityReport({
    corridorId: 'us_india',
    assumptions: {
      base: {
        id: 'base',
        projectId: 'medtravel-main',
        scenario: 'base',
        qualifiedLeadsPerMonth: 100,
        bookingConversionPct: 5,
        treatmentCompletionPct: 50,
        coordinationFeeUsd: 500,
        directVariableCostUsd: 400,
        marketingCostPerLeadUsd: 40,
        fixedOverheadPerMonthUsd: 5000,
        updatedBy: 'u1',
        updatedByName: 'Founder',
      },
    },
    researchEntries: [],
    providers: [],
    competitors: [],
    weeklyMetrics: [],
  });
  assert.equal(noGo.verdict, 'No-Go / Fix Economics First');

  const caution = generateViabilityReport({
    corridorId: 'me_india',
    assumptions: {},
    researchEntries: [],
    providers: [],
    competitors: [],
    weeklyMetrics: [],
  });
  assert.equal(caution.verdict, 'Caution — Key Gaps Open');
  assert.ok(caution.topRisks.length === 5);
});

import {
  buildFounderReviewQueue,
  buildTravelChecklist,
  computeHypothesisVsActuals,
  evaluateHospitalSla,
  evaluatePilotGates,
  screenPatientLead,
} from './pilotTools';

test('computeHypothesisVsActuals flags lagging weekly conversion against hypotheses', () => {
  const res = computeHypothesisVsActuals({
    corridorId: 'us_india',
    baseAssumption: {
      id: 'base',
      projectId: 'medtravel-main',
      scenario: 'base',
      qualifiedLeadsPerMonth: 100,
      bookingConversionPct: 25,
      treatmentCompletionPct: 80,
      coordinationFeeUsd: 1500,
      directVariableCostUsd: 300,
      marketingCostPerLeadUsd: 40,
      fixedOverheadPerMonthUsd: 5000,
      updatedBy: 'u1',
      updatedByName: 'Founder',
    },
    weeklyMetrics: [
      {
        id: '2026-W50',
        projectId: 'medtravel-main',
        reportingWeek: '2026-W50',
        newEnquiries: 100,
        qualifiedLeads: 20,
        providerQuotesRequested: 10,
        bookingsConfirmed: 1, // 5% vs 25% hypothesis -> lagging
        treatmentsCompleted: 0,
        actualRevenueUsd: 0,
        marketingSpendUsd: 500,
        createdBy: 'u1',
        updatedBy: 'u1',
        updatedByName: 'Emp',
      },
    ],
  });
  assert.equal(res.hasActuals, true);
  assert.ok(res.lagCount >= 1);
});

test('screenPatientLead enforces ethical stop on urgent red-flag cases and scores ready leads green', () => {
  const stop = screenPatientLead(
    {
      corridor: 'United States',
      specialty: 'Cardiac',
      budgetReadiness: 'ready_cash',
      visaStatus: 'valid_passport_ready',
      urgency: 'urgent_red_flag',
      companionAvailable: true,
    },
    [],
    {}
  );
  assert.equal(stop.ethicalStop, true);
  assert.equal(stop.tier, 'Red — Stop / Refer Locally');

  const green = screenPatientLead(
    {
      corridor: 'United States',
      specialty: 'Orthopedics',
      budgetReadiness: 'ready_cash',
      visaStatus: 'valid_passport_ready',
      urgency: 'elective_planned',
      companionAvailable: true,
    },
    [
      {
        id: 'p1',
        projectId: 'medtravel-main',
        name: 'Apollo',
        city: 'Chennai',
        specialties: 'Orthopedics',
        partnershipStatus: 'Partnered',
        updatedBy: 'u1',
      },
    ],
    { p1: { accreditation: 5, quoteSla: 5, priceTransparency: 5, intlDesk: 5, specialtyFit: 5 } }
  );
  assert.equal(green.ethicalStop, false);
  assert.equal(green.tier, 'Green — Ready to Quote');
  assert.equal(green.recommendedHospitals.length, 1);
});

test('evaluateHospitalSla, evaluatePilotGates, travel checklist, and review queue work accurately', () => {
  assert.equal(evaluateHospitalSla({ targetSlaHrs: 24, quotesSent: 3, avgTurnaroundHrs: 18 }).status, 'Meeting SLA');
  assert.equal(evaluateHospitalSla({ targetSlaHrs: 24, quotesSent: 3, avgTurnaroundHrs: 28 }).status, 'At Risk');
  assert.equal(evaluateHospitalSla({ targetSlaHrs: 24, quotesSent: 3, avgTurnaroundHrs: 48 }).status, 'Breached');

  const gates = evaluatePilotGates({
    researchEntries: [],
    providers: [],
    scorecards: {},
    risks: [],
    manualSignoffs: { gate_no_phi: true },
  });
  assert.equal(gates.length, 8);
  assert.equal(gates.find((g) => g.id === 'gate_no_phi')?.verified, true);
  assert.ok(buildTravelChecklist('United States → India').length === 4);

  const queue = buildFounderReviewQueue({
    stepWorkflows: {
      'step-1': {
        id: 'step-1',
        projectId: 'medtravel-main',
        stepId: 'step-1',
        approvalStatus: 'submitted',
        dueDate: '2020-01-01',
        submittedByName: 'Emp',
        updatedBy: 'u2',
        updatedByName: 'Emp',
      },
    },
    researchSources: [],
    risks: [],
    providers: [],
    todayIso: '2026-12-25',
  });
  assert.ok(queue.some((i) => i.kind === 'step_approval'));
  assert.ok(queue.some((i) => i.kind === 'step_overdue'));
});

import {
  buildCashRunwaySeries,
  buildFiveCorridorScorecard,
  buildGlobalSearchResults,
  buildPilotLegalTemplates,
  buildRiskHeatmap,
  buildWeeklyTrendSeries,
  evaluateChannelRoi,
  evaluateWeeklyCacAlert,
  generateWeeklyExecutiveSummary,
} from './pilotAnalytics';

test('weekly trend series, CAC alert, and summary generator compute accurate metrics', () => {
  const weeks = [
    {
      id: '2026-W49',
      projectId: 'medtravel-main',
      reportingWeek: '2026-W49',
      country: 'United States',
      newEnquiries: 50,
      qualifiedLeads: 10,
      providerQuotesRequested: 4,
      bookingsConfirmed: 1,
      treatmentsCompleted: 0,
      actualRevenueUsd: 0,
      marketingSpendUsd: 2000,
      notes: `Steady ${formatBudgetBandBlock({ readyCash: 3, financingNeeded: 4, underBudget: 2, unknown: 1 })}`,
      createdBy: 'u1',
      updatedBy: 'u1',
      updatedByName: 'Founder',
    },
  ];
  const series = buildWeeklyTrendSeries(weeks);
  assert.equal(series[0].qualRatePct, 20);
  assert.equal(series[0].bookingConvPct, 10);
  assert.equal(series[0].cacUsd, 2000);
  assert.equal(series[0].readyCash, 3);

  const alert = evaluateWeeklyCacAlert(weeks, {
    id: 'base',
    projectId: 'medtravel-main',
    scenario: 'base',
    qualifiedLeadsPerMonth: 50,
    bookingConversionPct: 15,
    treatmentCompletionPct: 80,
    coordinationFeeUsd: 1500,
    directVariableCostUsd: 300, // contribution = 1200 < CAC 2000
    marketingCostPerLeadUsd: 40,
    fixedOverheadPerMonthUsd: 5000,
    updatedBy: 'u1',
    updatedByName: 'Founder',
  });
  assert.equal(alert.severity, 'critical');
  const summary = generateWeeklyExecutiveSummary(weeks);
  assert.ok(summary.includes('2026-W49'));
});

test('risk heatmap, corridor scorecard, cash runway, channel ROI, search, and legal pack work cleanly', () => {
  const heat = buildRiskHeatmap([
    {
      id: 'rk1',
      projectId: 'medtravel-main',
      domain: 'Legal',
      country: 'United States',
      title: 'Referral Fee Rule',
      likelihood: 'High',
      impact: 'High',
      verificationStatus: 'Unverified',
      updatedBy: 'u1',
    },
  ]);
  assert.equal(heat['High_High'].length, 1);

  const corridors = buildFiveCorridorScorecard({
    valueChainStates: {},
    researchEntries: [],
    weeklyMetrics: [],
    monthlyBaseRevenueUsd: 30000,
  });
  assert.equal(corridors.length, 5);

  const runway = buildCashRunwaySeries({ startingCashUsd: 30000, monthlyNetOperatingUsd: -10000, months: 6 });
  assert.equal(runway.cashFlowPositive, false);
  assert.equal(runway.runwayMonths, 3);

  const roi = evaluateChannelRoi({
    channelName: 'Search',
    monthlyBudgetUsd: 4000,
    estimatedCplUsd: 40,
    bookingConvPct: 10,
    completionPct: 80,
    coordinationFeeUsd: 1500,
    directVariableCostUsd: 300,
  });
  assert.equal(roi.leads, 100);
  assert.equal(roi.bookings, 10);
  assert.equal(roi.completed, 8);
  assert.equal(roi.netContributionUsd, 5600);

  const hits = buildGlobalSearchResults({
    query: 'apollo',
    isInvestor: false,
    researchEntries: [],
    competitors: [],
    providers: [{ id: 'p1', projectId: 'medtravel-main', name: 'Apollo Chennai', city: 'Chennai', partnershipStatus: 'Partnered', updatedBy: 'u1' }],
    risks: [],
    tasks: [],
    documents: [],
  });
  assert.equal(hits.some((h) => h.kind === 'Hospital' && h.title === 'Apollo Chennai'), true);

  const investorHits = buildGlobalSearchResults({
    query: 'apollo',
    isInvestor: true,
    researchEntries: [],
    competitors: [],
    providers: [{ id: 'p1', projectId: 'medtravel-main', name: 'Apollo Chennai', city: 'Chennai', partnershipStatus: 'Partnered', updatedBy: 'u1' }],
    risks: [],
    tasks: [],
    documents: [],
  });
  assert.equal(investorHits.some((h) => h.kind === 'Hospital'), false);

  assert.equal(buildPilotLegalTemplates().length, 3);
});

import { activityLogsToCsv } from './exports';
import {
  autoDraftQuarterlyInvestorReport,
  buildCombinedStressTestSummary,
  buildInvestorSafeMilestones,
  buildLiveAgentContext,
  buildRolePermissionMatrix,
  computeDashboardGoals,
  computeMemberWorkloads,
  DEFAULT_DASHBOARD_GOALS,
  extractActionableLines,
  filterActivityLogs,
  filterRoleChangeLogs,
} from './workspaceInsights';

test('buildLiveAgentContext excludes hospital pipeline for investors and includes actuals', () => {
  const baseArgs = {
    assumptions: {},
    weeklyMetrics: [
      {
        id: '2026-W50',
        projectId: 'medtravel-main',
        reportingWeek: '2026-W50',
        newEnquiries: 10,
        qualifiedLeads: 5,
        providerQuotesRequested: 2,
        bookingsConfirmed: 1,
        treatmentsCompleted: 1,
        actualRevenueUsd: 1500,
        marketingSpendUsd: 300,
        createdBy: 'u1',
        updatedBy: 'u1',
        updatedByName: 'Founder',
      },
    ],
    researchEntries: [],
    competitors: [],
    providers: [
      {
        id: 'p1',
        projectId: 'medtravel-main',
        name: 'Apollo',
        city: 'Chennai',
        partnershipStatus: 'Partnered' as const,
        updatedBy: 'u1',
      },
    ],
    risks: [],
  };

  const founderCtx = buildLiveAgentContext({ ...baseArgs, isInvestor: false });
  assert.equal(founderCtx.counts.providerCount, 1);
  assert.ok(founderCtx.researchSummary.includes('Hospital Pipeline'));
  assert.ok(founderCtx.financialSnapshot.includes('$1,500'));

  const invCtx = buildLiveAgentContext({ ...baseArgs, isInvestor: true });
  assert.equal(invCtx.counts.providerCount, 0);
  assert.ok(!invCtx.researchSummary.includes('Hospital Pipeline'));
});

test('buildCombinedStressTestSummary and extractActionableLines roll up saved agent runs cleanly', () => {
  const lines = extractActionableLines('- First major risk item here\n2. Second risk item to track\nShort');
  assert.deepEqual(lines, ['First major risk item here', 'Second risk item to track']);

  const summary = buildCombinedStressTestSummary([
    {
      id: 'a1',
      projectId: 'medtravel-main',
      agentKey: 'investor',
      agentTitle: 'Investor Perspective',
      findings: 'Findings',
      evidenceAndCitations: 'Citations',
      assumptions: 'Assumptions',
      risks: '- Customer acquisition cost may exceed fee\n- Slow hospital response SLA',
      recommendation: 'Run pilot',
      founderQuestions: '- What is real conversion from quote to booking?',
      reviewStatus: 'Approved',
      createdBy: 'u1',
      createdByName: 'Founder',
    },
  ]);
  assert.equal(summary.coveredAgents, 1);
  assert.equal(summary.missingAgents.length, 4);
  assert.equal(summary.statusCounts.Approved, 1);
  assert.equal(summary.topRisks.length, 2);
  assert.equal(summary.openQuestions.length, 1);
});

test('buildInvestorSafeMilestones and autoDraftQuarterlyInvestorReport never fabricate missing numbers', () => {
  const ms = buildInvestorSafeMilestones({
    researchEntries: [],
    competitors: [],
    assumptions: {},
    weeklyMetrics: [],
    investorReports: [],
  });
  assert.equal(ms.completedCount, 0);
  assert.equal(ms.readinessLabel, 'Early Discovery');

  const draft = autoDraftQuarterlyInvestorReport({
    weeklyMetrics: [],
    assumptions: {},
    researchEntries: [],
    competitors: [],
    risks: [],
    quarterLabel: 'Q4 2026',
  });
  assert.equal(draft.title, 'Q4 2026 Investor Validation Update');
  assert.ok(draft.summary.includes('No weekly operating actuals'));
  assert.ok(draft.marketOpportunity.includes('Do not insert unverified'));
});

test('computeMemberWorkloads, permission matrix, activity filters, CSV export, and dashboard goals', () => {
  const workloads = computeMemberWorkloads({
    teamMembers: [
      { uid: 'u1', displayName: 'Founder 1', role: 'founder_1', status: 'active' },
      { uid: 'u2', displayName: 'Researcher', role: 'researcher', status: 'active' },
    ],
    tasks: [
      { id: 't1', projectId: 'medtravel-main', title: 'Call Apollo', assigneeUid: 'u2', priority: 'High', status: 'In Progress', createdBy: 'u1' },
      { id: 't2', projectId: 'medtravel-main', title: 'Verify URL', assigneeUid: 'u2', priority: 'Low', status: 'Done', createdBy: 'u1' },
    ],
    stepWorkflows: {
      'step-1': {
        id: 'step-1',
        projectId: 'medtravel-main',
        stepId: 'step-1',
        ownerUid: 'u2',
        dueDate: '2020-01-01',
        approvalStatus: 'in_progress',
        updatedBy: 'u1',
        updatedByName: 'Founder 1',
      },
    },
    providers: [],
    todayIso: '2026-12-25',
  });
  const emp = workloads.find((w) => w.uid === 'u2');
  assert.equal(emp?.activeTasks, 1);
  assert.equal(emp?.completedTasks, 1);
  assert.equal(emp?.assignedSteps, 1);
  assert.equal(emp?.overdueSteps, 1);

  assert.ok(buildRolePermissionMatrix().length >= 6);

  const logs = [
    {
      id: 'l1',
      projectId: 'medtravel-main',
      actorUid: 'u1',
      actorName: 'Founder 1',
      actorRole: 'founder_1',
      action: 'Updated member role to researcher',
      recordType: 'teamMembers',
      recordName: 'Researcher',
      newValue: 'researcher / active',
      createdAt: { toMillis: () => Date.parse('2026-12-24T12:00:00Z'), toDate: () => new Date('2026-12-24T12:00:00Z') },
    },
    {
      id: 'l2',
      projectId: 'medtravel-main',
      actorUid: 'u2',
      actorName: 'Researcher',
      actorRole: 'researcher',
      action: '=MALICIOUS()',
      recordType: 'researchEntries',
      recordName: 'US Demand',
      createdAt: { toMillis: () => Date.parse('2026-11-01T12:00:00Z'), toDate: () => new Date('2026-11-01T12:00:00Z') },
    },
  ] as unknown as Parameters<typeof filterActivityLogs>[0];

  const recent = filterActivityLogs(logs, {
    search: '',
    actorUid: 'all',
    recordType: 'all',
    dateRange: '7d',
    nowMs: Date.parse('2026-12-25T12:00:00Z'),
  });
  assert.equal(recent.length, 1);
  assert.equal(recent[0].id, 'l1');
  assert.equal(filterRoleChangeLogs(logs).length, 1);

  const csv = activityLogsToCsv(logs);
  assert.ok(csv.includes(`"'=MALICIOUS()"`));

  const goals = computeDashboardGoals({
    goals: DEFAULT_DASHBOARD_GOALS,
    validatedResearchCount: 5,
    partneredHospitalsCount: 1,
    loggedWeeksCount: 2,
    qualifiedLeadsCount: 25,
    includeHospitals: false,
  });
  assert.equal(goals.length, 3);
  assert.equal(goals.find((g) => g.id === 'validatedResearchTarget')?.met, true);
});

import {
  buildHospitalPartnershipFunnel,
  buildWorkspaceBackupPayload,
  evaluateDocumentExpiry,
  evaluateEvidenceFreshness,
  getImportTemplateCsv,
  groupHospitalFollowUps,
  parseCsvRows,
  parseProviderImportRows,
  parseResearchImportRows,
  parseWeeklyImportRows,
} from './workspaceOps';

test('parseCsvRows handles BOM, CRLF, quoted commas, and escaped quotes', () => {
  const raw = '\uFEFFname,city,notes\r\n"Apollo, Main",Chennai,"Quoted ""note"""\r\n\r\nFortis,Delhi,Clean\r\n';
  const rows = parseCsvRows(raw);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], ['name', 'city', 'notes']);
  assert.deepEqual(rows[1], ['Apollo, Main', 'Chennai', 'Quoted "note"']);
  assert.deepEqual(rows[2], ['Fortis', 'Delhi', 'Clean']);
});

test('CSV import parsers validate required columns, URLs, ISO weeks, and duplicates', () => {
  const prv = parseProviderImportRows(
    [
      'name,city,website,partnershipStatus,followUpDate',
      'Apollo Chennai,Chennai,https://www.apollohospitals.com,Partnered,2027-01-10',
      'Apollo Chennai,Chennai,https://www.apollohospitals.com,Discovered,',
      'Bad URL Hospital,Mumbai,javascript:alert(1),Discovered,',
      'Missing City,,https://example.org,Discovered,',
      'New Clinic,Bengaluru,https://example.org,InvalidStage,2027-02-01',
    ].join('\n'),
    [{ name: 'Apollo Chennai', city: 'Chennai' }]
  );
  assert.equal(prv.validRows.length, 1);
  assert.equal(prv.validRows[0].data.partnershipStatus, 'Discovered');
  assert.equal(prv.duplicateRows.length, 2);
  assert.equal(prv.errorRows.length, 2);

  const res = parseResearchImportRows(getImportTemplateCsv('research'), []);
  assert.equal(res.validRows.length, 1);
  assert.equal(res.errorRows.length, 0);

  const wk = parseWeeklyImportRows(
    [
      'reportingWeek,newEnquiries,qualifiedLeads,actualRevenueUsd,marketingSpendUsd',
      '2026-W50,10,5,0,200',
      '2026-W51,20,10,$1500,300',
      '2026-W51,22,12,0,350',
      '2026-W99,10,5,0,100',
      '2026-W52,-5,2,0,100',
    ].join('\n'),
    ['2026-W50']
  );
  assert.equal(wk.validRows.length, 1);
  assert.equal(wk.validRows[0].data.actualRevenueUsd, 1500);
  assert.equal(wk.duplicateRows.length, 2);
  assert.equal(wk.errorRows.length, 2);
});

test('buildWorkspaceBackupPayload strictly excludes internal collections for investors', () => {
  const common = {
    exportedBy: 'Test User',
    project: null,
    assumptions: {},
    weeklyMetrics: [],
    researchEntries: [],
    competitors: [],
    risks: [],
    agentAnalyses: [],
    investorReports: [
      { id: 'r1', projectId: 'p', title: 'Pub', published: true, createdBy: 'u1', createdByName: 'F1' },
      { id: 'r2', projectId: 'p', title: 'Draft', published: false, createdBy: 'u1', createdByName: 'F1' },
    ],
    providers: [{ id: 'p1', projectId: 'p', name: 'Apollo', city: 'Chennai', partnershipStatus: 'Partnered' as const, updatedBy: 'u1' }],
    tasks: [],
    documents: [
      {
        id: 'd1',
        projectId: 'p',
        fileName: 'internal.pdf',
        storagePath: 'secret/path',
        downloadUrl: 'https://example.org/1',
        contentType: 'application/pdf',
        sizeBytes: 100,
        category: 'Legal',
        uploadedBy: 'u1',
        uploadedByName: 'F1',
        version: 1,
        accessScope: 'team' as const,
        reviewStatus: 'Approved' as const,
      },
      {
        id: 'd2',
        projectId: 'p',
        fileName: 'investor.pdf',
        storagePath: 'secret/path2',
        downloadUrl: 'https://example.org/2',
        contentType: 'application/pdf',
        sizeBytes: 100,
        category: 'Pitch Deck',
        uploadedBy: 'u1',
        uploadedByName: 'F1',
        version: 1,
        accessScope: 'investor' as const,
        reviewStatus: 'Approved' as const,
      },
    ],
    valueChainStates: {},
    stepWorkflows: {},
    docExpiries: { d1: { expiryDate: '2027-01-01', noticeDays: 30 } },
    activityLogs: [],
  };

  const investorBackup = buildWorkspaceBackupPayload({ ...common, isInvestor: true });
  assert.equal(investorBackup.scope, 'investor');
  assert.equal('providers' in investorBackup.data, false);
  assert.equal('docExpiries' in investorBackup.data, false);
  assert.equal(investorBackup.counts.documents, 1);
  assert.equal((investorBackup.data.investorReports as unknown[]).length, 1);

  const internalBackup = buildWorkspaceBackupPayload({ ...common, isInvestor: false });
  assert.equal(internalBackup.scope, 'internal');
  assert.equal(internalBackup.counts.providers, 1);
  assert.equal(internalBackup.counts.documents, 2);
});

test('evaluateEvidenceFreshness flags entries older than 90 days', () => {
  const stale = evaluateEvidenceFreshness(
    { sourcePublicationDate: '2026-08-01', retrievalDate: '2026-12-20' },
    '2026-12-26',
    90
  );
  assert.equal(stale.isStale, true);
  assert.equal(stale.source, 'publication');
  assert.ok((stale.ageDays ?? 0) > 140);

  const fresh = evaluateEvidenceFreshness(
    { sourcePublicationDate: '', retrievalDate: '2026-11-26' },
    '2026-12-26',
    90
  );
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.ageDays, 30);
});

test('evaluateDocumentExpiry classifies expired, expiring_soon, valid, and none', () => {
  assert.equal(evaluateDocumentExpiry(undefined, '2026-12-26').status, 'none');
  assert.equal(evaluateDocumentExpiry({ expiryDate: '2026-12-20', noticeDays: 30 }, '2026-12-26').status, 'expired');
  assert.equal(evaluateDocumentExpiry({ expiryDate: '2027-01-10', noticeDays: 30 }, '2026-12-26').status, 'expiring_soon');
  assert.equal(evaluateDocumentExpiry({ expiryDate: '2027-06-01', noticeDays: 30 }, '2026-12-26').status, 'valid');
});

test('buildHospitalPartnershipFunnel and groupHospitalFollowUps compute pipeline accurately', () => {
  const sample: ProviderProfile[] = [
    { id: '1', projectId: 'p', name: 'A', city: 'Chennai', partnershipStatus: 'Discovered', followUpDate: '2026-12-20', updatedBy: 'u1' },
    { id: '2', projectId: 'p', name: 'B', city: 'Delhi', partnershipStatus: 'Contacted', followUpDate: '2026-12-28', updatedBy: 'u1' },
    { id: '3', projectId: 'p', name: 'C', city: 'Bengaluru', partnershipStatus: 'Partnered', followUpDate: '2027-01-15', updatedBy: 'u1' },
    { id: '4', projectId: 'p', name: 'D', city: 'Mumbai', partnershipStatus: 'Negotiating', followUpDate: '2027-03-01', updatedBy: 'u1' },
    { id: '5', projectId: 'p', name: 'E', city: 'Kochi', partnershipStatus: 'Researched', followUpDate: '', updatedBy: 'u1' },
    { id: '6', projectId: 'p', name: 'F', city: 'Pune', partnershipStatus: 'Rejected', followUpDate: '2026-12-01', updatedBy: 'u1' },
  ];

  const funnel = buildHospitalPartnershipFunnel(sample);
  assert.equal(funnel.totalProviders, 6);
  assert.equal(funnel.activeProviders, 5);
  assert.equal(funnel.rejectedCount, 1);
  assert.equal(funnel.contactedPlusCount, 3);
  assert.equal(funnel.partneredCount, 1);
  assert.equal(funnel.overallConversionPct, 20);
  assert.equal(funnel.stages[0].reachedCount, 5);
  assert.equal(funnel.stages[5].reachedCount, 1);

  const groups = groupHospitalFollowUps(sample, '2026-12-26');
  assert.equal(groups.overdue.length, 1); // Rejected F is excluded!
  assert.equal(groups.overdue[0].provider.id, '1');
  assert.equal(groups.thisWeek[0].provider.id, '2');
  assert.equal(groups.next30Days[0].provider.id, '3');
  assert.equal(groups.later[0].provider.id, '4');
  assert.equal(groups.unscheduled[0].provider.id, '5');
});

import { buildMonthlyGrowthSeries, formatMonthLabel, isoWeekToMonthKey } from './metrics';
import {
  createBlankForm,
  detectPotentialPhiFields,
  exportFormAsHtml,
  exportFormAsMarkdown,
  sanitizeAgentGeneratedForm,
} from './formBuilder';

test('isoWeekToMonthKey and buildMonthlyGrowthSeries compute MoM patient volume and revenue growth accurately', () => {
  assert.equal(isoWeekToMonthKey('2026-W01'), '2026-01');
  assert.equal(isoWeekToMonthKey('2026-W49'), '2026-12');
  assert.equal(formatMonthLabel('2026-12'), 'Dec 2026');

  const records: WeeklyMetric[] = [
    {
      id: '2026-W45',
      projectId: 'medtravel-main',
      reportingWeek: '2026-W45', // Nov 2026
      country: 'United States',
      newEnquiries: 30,
      qualifiedLeads: 10,
      providerQuotesRequested: 4,
      bookingsConfirmed: 2,
      treatmentsCompleted: 1,
      actualRevenueUsd: 1500,
      marketingSpendUsd: 400,
      createdBy: 'u1',
      updatedBy: 'u1',
      updatedByName: 'Founder',
    },
    {
      id: '2026-W46',
      projectId: 'medtravel-main',
      reportingWeek: '2026-W46', // Nov 2026
      country: 'United States',
      newEnquiries: 20,
      qualifiedLeads: 10,
      providerQuotesRequested: 4,
      bookingsConfirmed: 2,
      treatmentsCompleted: 1,
      actualRevenueUsd: 1500,
      marketingSpendUsd: 400,
      createdBy: 'u1',
      updatedBy: 'u1',
      updatedByName: 'Founder',
    },
    {
      id: '2026-W50',
      projectId: 'medtravel-main',
      reportingWeek: '2026-W50', // Dec 2026
      country: 'United States',
      newEnquiries: 80,
      qualifiedLeads: 30, // +50% MoM vs Nov (20 -> 30)
      providerQuotesRequested: 12,
      bookingsConfirmed: 6,
      treatmentsCompleted: 4, // +100% MoM vs Nov (2 -> 4)
      actualRevenueUsd: 6000, // +100% MoM vs Nov (3000 -> 6000)
      marketingSpendUsd: 1000,
      createdBy: 'u1',
      updatedBy: 'u1',
      updatedByName: 'Founder',
    },
  ];

  const { series, summary } = buildMonthlyGrowthSeries(records);
  assert.equal(series.length, 2);
  assert.equal(series[0].monthKey, '2026-11');
  assert.equal(series[0].qualifiedLeads, 20);
  assert.equal(series[0].actualRevenue, 3000);
  assert.equal(series[0].leadsMomPct, null);
  assert.equal(series[0].revenueMomPct, null);

  assert.equal(series[1].monthKey, '2026-12');
  assert.equal(series[1].qualifiedLeads, 30);
  assert.equal(series[1].actualRevenue, 6000);
  assert.equal(series[1].cumulativeRevenue, 9000);
  assert.equal(series[1].leadsMomPct, 50);
  assert.equal(series[1].completedMomPct, 100);
  assert.equal(series[1].revenueMomPct, 100);

  assert.equal(summary.monthsLogged, 2);
  assert.equal(summary.latestMonthLabel, 'Dec 2026');
  assert.equal(summary.latestLeadsMomPct, 50);
  assert.equal(summary.latestRevenueMomPct, 100);
  assert.equal(summary.peakRevenueUsd, 6000);
});

test('formBuilder helpers sanitize forms, detect PHI risk fields, and export safe HTML/Markdown', () => {
  const blank = createBlankForm();
  assert.ok(blank.fields.length >= 3);
  assert.equal(detectPotentialPhiFields(blank.fields).length, 0);

  const sanitized = sanitizeAgentGeneratedForm({
    title: 'Hospital Intake <script>',
    audience: 'Hospital Partner Desk',
    corridor: 'United Kingdom → India',
    createdByAgent: true,
    fields: [
      { label: 'Patient Diagnosis', type: 'textarea', required: true },
      { label: 'Quote SLA Hours', type: 'number', required: true },
      { label: 'Specialty', type: 'select', required: false, options: [] },
    ],
  });
  assert.equal(sanitized.fields.length, 3);
  assert.deepEqual(sanitized.fields[2].options, ['Option 1', 'Option 2']);

  const phiFlags = detectPotentialPhiFields(sanitized.fields);
  assert.equal(phiFlags.length, 1);
  assert.equal(phiFlags[0].label, 'Patient Diagnosis');

  const md = exportFormAsMarkdown(sanitized);
  assert.ok(md.includes('# Hospital Intake <script>'));
  const html = exportFormAsHtml(sanitized);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
});
