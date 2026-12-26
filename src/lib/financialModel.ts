import type { FinancialAssumptionInput } from '../types/models';

export interface FinancialOutputs {
  bookings: number;
  completedPatients: number;
  grossRevenue: number;
  directCosts: number;
  marketingSpend: number;
  grossMargin: number;
  grossMarginPct: number;
  contributionPerPatient: number;
  contributionPerLead: number;
  operatingResult: number;
  operatingMarginPct: number;
  breakEvenLeads: number | null;
  breakEvenStatus: 'achievable' | 'zero_fixed_cost' | 'non_positive_unit_economics';
  costPerCompletedPatient: number | null;
}

export interface MonthlyProjectionRow {
  month: string;
  monthIndex: number;
  leads: number;
  bookings: number;
  completedPatients: number;
  grossRevenue: number;
  directCosts: number;
  marketingSpend: number;
  fixedOverhead: number;
  totalCosts: number;
  operatingResult: number;
  cumulativeResult: number;
}

export interface SensitivityCell {
  conversionPct: number;
  feeUsd: number;
  operatingResult: number;
  breakEvenLeads: number | null;
}

/**
 * Computes monthly unit economics and operating result from founder assumptions.
 * Strictly implements the specified formulas and handles zero/negative contribution safely.
 */
export function calculateFinancialModel(input: FinancialAssumptionInput): FinancialOutputs {
  const leads = Math.max(0, Number(input.qualifiedLeadsPerMonth) || 0);
  const bookingRate = Math.min(100, Math.max(0, Number(input.bookingConversionPct) || 0)) / 100;
  const completionRate = Math.min(100, Math.max(0, Number(input.treatmentCompletionPct) || 0)) / 100;
  const fee = Math.max(0, Number(input.coordinationFeeUsd) || 0);
  const variableCost = Math.max(0, Number(input.directVariableCostUsd) || 0);
  const cpl = Math.max(0, Number(input.marketingCostPerLeadUsd) || 0);
  const fixedOverhead = Math.max(0, Number(input.fixedOverheadPerMonthUsd) || 0);

  const bookings = leads * bookingRate;
  const completedPatients = bookings * completionRate;
  const grossRevenue = completedPatients * fee;
  const directCosts = completedPatients * variableCost;
  const marketingSpend = leads * cpl;
  const grossMargin = grossRevenue - directCosts;
  const grossMarginPct = grossRevenue > 0 ? (grossMargin / grossRevenue) * 100 : 0;
  const contributionPerPatient = fee - variableCost;
  const contributionPerLead = contributionPerPatient * bookingRate * completionRate - cpl;
  const operatingResult = grossRevenue - directCosts - marketingSpend - fixedOverhead;
  const operatingMarginPct = grossRevenue > 0 ? (operatingResult / grossRevenue) * 100 : 0;

  let breakEvenLeads: number | null = null;
  let breakEvenStatus: FinancialOutputs['breakEvenStatus'] = 'achievable';

  if (contributionPerLead <= 0) {
    breakEvenLeads = null;
    breakEvenStatus = 'non_positive_unit_economics';
  } else if (fixedOverhead === 0) {
    breakEvenLeads = 0;
    breakEvenStatus = 'zero_fixed_cost';
  } else {
    breakEvenLeads = Math.ceil(fixedOverhead / contributionPerLead);
    breakEvenStatus = 'achievable';
  }

  const costPerCompletedPatient =
    completedPatients > 0 ? (directCosts + marketingSpend + fixedOverhead) / completedPatients : null;

  return {
    bookings,
    completedPatients,
    grossRevenue,
    directCosts,
    marketingSpend,
    grossMargin,
    grossMarginPct,
    contributionPerPatient,
    contributionPerLead,
    operatingResult,
    operatingMarginPct,
    breakEvenLeads,
    breakEvenStatus,
    costPerCompletedPatient,
  };
}

/**
 * Generates a 12-month steady-state projection schedule from editable assumptions.
 */
export function buildAnnualProjection(input: FinancialAssumptionInput): {
  rows: MonthlyProjectionRow[];
  annualRevenue: number;
  annualDirectCosts: number;
  annualMarketingSpend: number;
  annualFixedOverhead: number;
  annualOperatingResult: number;
  annualCompletedPatients: number;
} {
  const m = calculateFinancialModel(input);
  const fixedOverhead = Math.max(0, Number(input.fixedOverheadPerMonthUsd) || 0);
  const rows: MonthlyProjectionRow[] = [];
  let cumulative = 0;

  for (let i = 1; i <= 12; i++) {
    cumulative += m.operatingResult;
    const totalCosts = m.directCosts + m.marketingSpend + fixedOverhead;
    rows.push({
      month: `M${i}`,
      monthIndex: i,
      leads: Math.max(0, Number(input.qualifiedLeadsPerMonth) || 0),
      bookings: m.bookings,
      completedPatients: m.completedPatients,
      grossRevenue: m.grossRevenue,
      directCosts: m.directCosts,
      marketingSpend: m.marketingSpend,
      fixedOverhead,
      totalCosts,
      operatingResult: m.operatingResult,
      cumulativeResult: cumulative,
    });
  }

  return {
    rows,
    annualRevenue: m.grossRevenue * 12,
    annualDirectCosts: m.directCosts * 12,
    annualMarketingSpend: m.marketingSpend * 12,
    annualFixedOverhead: fixedOverhead * 12,
    annualOperatingResult: m.operatingResult * 12,
    annualCompletedPatients: m.completedPatients * 12,
  };
}

/**
 * Builds a sensitivity matrix varying booking conversion rate and coordination fee.
 */
export function buildSensitivityMatrix(
  base: FinancialAssumptionInput,
  conversionDeltas = [-5, -2, 0, 2, 5],
  feeDeltas = [-400, -200, 0, 200, 400]
): SensitivityCell[][] {
  return conversionDeltas.map((convDelta) => {
    const conversionPct = Math.max(1, Math.min(100, base.bookingConversionPct + convDelta));
    return feeDeltas.map((feeDelta) => {
      const feeUsd = Math.max(0, base.coordinationFeeUsd + feeDelta);
      const out = calculateFinancialModel({
        ...base,
        bookingConversionPct: conversionPct,
        coordinationFeeUsd: feeUsd,
      });
      return {
        conversionPct,
        feeUsd,
        operatingResult: out.operatingResult,
        breakEvenLeads: out.breakEvenLeads,
      };
    });
  });
}

export function createBlankAssumption(): FinancialAssumptionInput {
  return {
    qualifiedLeadsPerMonth: 0,
    bookingConversionPct: 0,
    treatmentCompletionPct: 0,
    coordinationFeeUsd: 0,
    directVariableCostUsd: 0,
    marketingCostPerLeadUsd: 0,
    fixedOverheadPerMonthUsd: 0,
  };
}

export function formatCurrency(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}
