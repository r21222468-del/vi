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

export interface MonthlyGrowthPoint {
  monthKey: string;
  monthLabel: string;
  weeksLogged: number;
  enquiries: number;
  qualifiedLeads: number;
  bookings: number;
  completed: number;
  actualRevenue: number;
  marketingSpend: number;
  cumulativeRevenue: number;
  enquiriesMomPct: number | null;
  leadsMomPct: number | null;
  completedMomPct: number | null;
  revenueMomPct: number | null;
}

export interface MonthlyGrowthSummary {
  monthsLogged: number;
  latestMonthLabel: string | null;
  previousMonthLabel: string | null;
  latestEnquiries: number;
  latestLeads: number;
  latestCompleted: number;
  latestRevenue: number;
  latestLeadsMomPct: number | null;
  latestRevenueMomPct: number | null;
  peakRevenueMonthLabel: string | null;
  peakRevenueUsd: number;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isoWeekToMonthKey(reportingWeek: string): string {
  if (!isValidIsoWeek(reportingWeek)) {
    const yearMatch = reportingWeek.match(/^(\d{4})/);
    return yearMatch ? `${yearMatch[1]}-01` : '2026-01';
  }
  const [yearStr, weekStr] = reportingWeek.split('-W');
  const isoYear = Number(yearStr);
  const isoWeek = Number(weekStr);
  // Jan 4 is always in ISO week 1; find Thursday of ISO week 1 to anchor the week's calendar month
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() || 7;
  const week1Thursday = new Date(jan4);
  week1Thursday.setUTCDate(jan4.getUTCDate() + (4 - jan4IsoDay));
  const targetThursday = new Date(week1Thursday);
  targetThursday.setUTCDate(week1Thursday.getUTCDate() + (isoWeek - 1) * 7);
  const calYear = targetThursday.getUTCFullYear();
  const calMonth = targetThursday.getUTCMonth() + 1;
  return `${calYear}-${String(calMonth).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const monthIdx = Number(m) - 1;
  if (!y || monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${MONTH_NAMES[monthIdx]} ${y}`;
}

export function buildMonthlyGrowthSeries(
  allRecords: WeeklyMetric[],
  options: { country?: string; category?: string } = {}
): {
  series: MonthlyGrowthPoint[];
  summary: MonthlyGrowthSummary;
} {
  const country = options.country || 'All Markets';
  const category = options.category || 'All Specialties';

  const filtered = [...allRecords]
    .filter((r) => {
      if (country !== 'All Markets' && r.country && r.country !== country) return false;
      if (category !== 'All Specialties' && r.treatmentCategory && r.treatmentCategory !== category) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.reportingWeek.localeCompare(b.reportingWeek));

  const grouped = new Map<
    string,
    {
      monthKey: string;
      weeksLogged: number;
      enquiries: number;
      qualifiedLeads: number;
      bookings: number;
      completed: number;
      actualRevenue: number;
      marketingSpend: number;
    }
  >();

  for (const r of filtered) {
    const monthKey = isoWeekToMonthKey(r.reportingWeek);
    const existing = grouped.get(monthKey) || {
      monthKey,
      weeksLogged: 0,
      enquiries: 0,
      qualifiedLeads: 0,
      bookings: 0,
      completed: 0,
      actualRevenue: 0,
      marketingSpend: 0,
    };
    existing.weeksLogged += 1;
    existing.enquiries += Number(r.newEnquiries) || 0;
    existing.qualifiedLeads += Number(r.qualifiedLeads) || 0;
    existing.bookings += Number(r.bookingsConfirmed) || 0;
    existing.completed += Number(r.treatmentsCompleted) || 0;
    existing.actualRevenue += Number(r.actualRevenueUsd) || 0;
    existing.marketingSpend += Number(r.marketingSpendUsd) || 0;
    grouped.set(monthKey, existing);
  }

  const ordered = Array.from(grouped.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  let cumulativeRevenue = 0;

  const series: MonthlyGrowthPoint[] = ordered.map((row, idx) => {
    cumulativeRevenue += row.actualRevenue;
    const prev = idx > 0 ? ordered[idx - 1] : null;
    const round1 = (val: number | null) => (val === null ? null : Math.round(val * 10) / 10);

    return {
      monthKey: row.monthKey,
      monthLabel: formatMonthLabel(row.monthKey),
      weeksLogged: row.weeksLogged,
      enquiries: row.enquiries,
      qualifiedLeads: row.qualifiedLeads,
      bookings: row.bookings,
      completed: row.completed,
      actualRevenue: row.actualRevenue,
      marketingSpend: row.marketingSpend,
      cumulativeRevenue,
      enquiriesMomPct: prev ? round1(pctChange(row.enquiries, prev.enquiries)) : null,
      leadsMomPct: prev ? round1(pctChange(row.qualifiedLeads, prev.qualifiedLeads)) : null,
      completedMomPct: prev ? round1(pctChange(row.completed, prev.completed)) : null,
      revenueMomPct: prev ? round1(pctChange(row.actualRevenue, prev.actualRevenue)) : null,
    };
  });

  const latest = series.length > 0 ? series[series.length - 1] : null;
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const peak = series.reduce<MonthlyGrowthPoint | null>(
    (best, cur) => (!best || cur.actualRevenue > best.actualRevenue ? cur : best),
    null
  );

  return {
    series,
    summary: {
      monthsLogged: series.length,
      latestMonthLabel: latest ? latest.monthLabel : null,
      previousMonthLabel: prev ? prev.monthLabel : null,
      latestEnquiries: latest ? latest.enquiries : 0,
      latestLeads: latest ? latest.qualifiedLeads : 0,
      latestCompleted: latest ? latest.completed : 0,
      latestRevenue: latest ? latest.actualRevenue : 0,
      latestLeadsMomPct: latest ? latest.leadsMomPct : null,
      latestRevenueMomPct: latest ? latest.revenueMomPct : null,
      peakRevenueMonthLabel: peak ? peak.monthLabel : null,
      peakRevenueUsd: peak ? peak.actualRevenue : 0,
    },
  };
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
    const key = options.granularity === 'monthly' ? isoWeekToMonthKey(r.reportingWeek) : r.reportingWeek;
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
