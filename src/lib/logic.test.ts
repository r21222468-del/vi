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

