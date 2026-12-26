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
