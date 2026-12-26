import type { WeeklyMetric } from '../types/models';

export interface ActualKpiSummary {
  weekCount: number;
  totalEnquiries: number;
  qualifiedLeads: number;
  providerQuotes: number;
  bookings: number;
  completedTreatments: number;
  actualRevenue: number;
  marketingSpend: number;
  costPerQualifiedLead: number | null;
  costPerCompletedPatient: number | null;
  netAfterMarketing: number;
}

export interface PeriodComparison {
  current: ActualKpiSummary;
  previous: ActualKpiSummary;
  revenueDeltaPct: number | null;
  leadsDeltaPct: number | null;
  completedDeltaPct: number | null;
  spendDeltaPct: number | null;
}

export const ISO_WEEK_REGEX = /^[0-9]{4}-W[0-9]{2}$/;

export function isValidIsoWeek(week: string): boolean {
  if (!ISO_WEEK_REGEX.test(week)) return false;
  const weekNum = Number(week.split('-W')[1]);
  return weekNum >= 1 && weekNum <= 53;
}

export function getCurrentIsoWeek(date = new Date()): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function aggregateWeeklyMetrics(records: WeeklyMetric[]): ActualKpiSummary {
  const totals = records.reduce(
    (acc, r) => ({
      totalEnquiries: acc.totalEnquiries + (Number(r.newEnquiries) || 0),
      qualifiedLeads: acc.qualifiedLeads + (Number(r.qualifiedLeads) || 0),
      providerQuotes: acc.providerQuotes + (Number(r.providerQuotesRequested) || 0),
      bookings: acc.bookings + (Number(r.bookingsConfirmed) || 0),
      completedTreatments: acc.completedTreatments + (Number(r.treatmentsCompleted) || 0),
      actualRevenue: acc.actualRevenue + (Number(r.actualRevenueUsd) || 0),
      marketingSpend: acc.marketingSpend + (Number(r.marketingSpendUsd) || 0),
    }),
    {
      totalEnquiries: 0,
      qualifiedLeads: 0,
      providerQuotes: 0,
      bookings: 0,
      completedTreatments: 0,
      actualRevenue: 0,
      marketingSpend: 0,
    }
  );

  return {
    weekCount: records.length,
    ...totals,
    costPerQualifiedLead: totals.qualifiedLeads > 0 ? totals.marketingSpend / totals.qualifiedLeads : null,
    costPerCompletedPatient:
      totals.completedTreatments > 0 ? totals.marketingSpend / totals.completedTreatments : null,
    netAfterMarketing: totals.actualRevenue - totals.marketingSpend,
  };
}

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function filterAndCompareMetrics(
  allRecords: WeeklyMetric[],
  options: {
    country: string;
    category: string;
    windowWeeks: number | 'all';
    granularity: 'weekly' | 'monthly';
  }
): {
  filtered: WeeklyMetric[];
  comparison: PeriodComparison;
  chartSeries: Array<{
    period: string;
    enquiries: number;
    qualifiedLeads: number;
    bookings: number;
    completed: number;
    actualRevenue: number;
    marketingSpend: number;
  }>;
} {
  const sorted = [...allRecords]
    .filter((r) => {
      if (options.country !== 'All Markets' && r.country && r.country !== options.country) return false;
      if (options.category !== 'All Specialties' && r.treatmentCategory && r.treatmentCategory !== options.category) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.reportingWeek.localeCompare(b.reportingWeek));

  let currentSlice = sorted;
  let previousSlice: WeeklyMetric[] = [];

  if (options.windowWeeks !== 'all') {
    const n = options.windowWeeks;
    currentSlice = sorted.slice(-n);
    const prevEnd = Math.max(0, sorted.length - n);
    const prevStart = Math.max(0, prevEnd - n);
    previousSlice = sorted.slice(prevStart, prevEnd);
  }

  const current = aggregateWeeklyMetrics(currentSlice);
  const previous = aggregateWeeklyMetrics(previousSlice);

  const grouped = new Map<
    string,
    {
      period: string;
      enquiries: number;
      qualifiedLeads: number;
      bookings: number;
      completed: number;
      actualRevenue: number;
      marketingSpend: number;
    }
  >();

  for (const r of currentSlice) {
    let key = r.reportingWeek;
    if (options.granularity === 'monthly') {
      const [yearStr, weekPart] = r.reportingWeek.split('-W');
      const weekNum = Math.max(1, Math.min(53, Number(weekPart) || 1));
      const approxMonth = Math.min(12, Math.max(1, Math.ceil((weekNum * 7) / 30.4375)));
      key = `${yearStr}-${String(approxMonth).padStart(2, '0')}`;
    }
    const existing = grouped.get(key) || {
      period: key,
      enquiries: 0,
      qualifiedLeads: 0,
      bookings: 0,
      completed: 0,
      actualRevenue: 0,
      marketingSpend: 0,
    };
    existing.enquiries += Number(r.newEnquiries) || 0;
    existing.qualifiedLeads += Number(r.qualifiedLeads) || 0;
    existing.bookings += Number(r.bookingsConfirmed) || 0;
    existing.completed += Number(r.treatmentsCompleted) || 0;
    existing.actualRevenue += Number(r.actualRevenueUsd) || 0;
    existing.marketingSpend += Number(r.marketingSpendUsd) || 0;
    grouped.set(key, existing);
  }

  return {
    filtered: currentSlice,
    comparison: {
      current,
      previous,
      revenueDeltaPct: pctChange(current.actualRevenue, previous.actualRevenue),
      leadsDeltaPct: pctChange(current.qualifiedLeads, previous.qualifiedLeads),
      completedDeltaPct: pctChange(current.completedTreatments, previous.completedTreatments),
      spendDeltaPct: pctChange(current.marketingSpend, previous.marketingSpend),
    },
    chartSeries: Array.from(grouped.values()).sort((a, b) => a.period.localeCompare(b.period)),
  };
}

export function sanitizeExternalUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
