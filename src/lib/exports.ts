import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ActivityLog, InvestorReport, ProviderProfile, RiskEntry, WeeklyMetric } from '../types/models';
import { formatCurrency, formatNumber, type FinancialOutputs } from './financialModel';
import type { ActualKpiSummary } from './metrics';

/**
 * Neutralizes spreadsheet formula injection characters before exporting CSV cells.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function providersToCsv(providers: ProviderProfile[]): string {
  const headers = [
    'Name',
    'City',
    'Specialties',
    'Status',
    'Website',
    'Published Contact',
    'Partnership Contact',
    'Partnership Model',
    'Pricing Info',
    'Lead Acceptance Process',
    'Assigned Member',
    'Follow-up Date',
    'Source',
    'Internal Notes',
  ];
  const rows = providers.map((p) =>
    [
      p.name,
      p.city,
      p.specialties || '',
      p.partnershipStatus,
      p.website || '',
      p.publishedContact || '',
      p.partnershipContact || '',
      p.partnershipModel || '',
      p.pricingInfo || '',
      p.leadAcceptanceProcess || '',
      p.assignedMemberName || '',
      p.followUpDate || '',
      p.source || '',
      p.internalNotes || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportProvidersToExcel(providers: ProviderProfile[], filename = 'medtravel-providers.xlsx'): void {
  const data = providers.map((p) => ({
    Name: p.name,
    City: p.city,
    Specialties: p.specialties || '',
    Status: p.partnershipStatus,
    Website: p.website || '',
    'Published Contact': p.publishedContact || '',
    'Partnership Contact': p.partnershipContact || '',
    'Partnership Model': p.partnershipModel || '',
    'Pricing Info': p.pricingInfo || '',
    'Lead Acceptance': p.leadAcceptanceProcess || '',
    'Assigned To': p.assignedMemberName || '',
    'Follow-up Date': p.followUpDate || '',
    Source: p.source || '',
    Notes: p.internalNotes || '',
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Providers');
  XLSX.writeFile(wb, filename);
}

export function exportInvestorReportPdf(params: {
  report: InvestorReport;
  actualKpis: ActualKpiSummary;
  baseProjection: FinancialOutputs | null;
  risks: RiskEntry[];
  weeklyMetrics: WeeklyMetric[];
  visibleSections?: Partial<{
    summary: boolean;
    problemStatement: boolean;
    marketOpportunity: boolean;
    competitiveLandscape: boolean;
    businessModel: boolean;
    capitalRequirements: boolean;
    outstandingQuestions: boolean;
    actualMetrics: boolean;
    baseProjection: boolean;
    riskSummary: boolean;
  }>;
}): void {
  const { report, actualKpis, baseProjection, risks, visibleSections } = params;
  const show = (key: keyof NonNullable<typeof visibleSections>) => visibleSections?.[key] !== false;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 48;
  let y = 52;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(15, 27, 46);
  doc.text('MedTravel Intelligence', margin, y);
  y += 20;

  doc.setFontSize(13);
  doc.setTextColor(29, 78, 216);
  doc.text(report.title, margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated ${new Date().toLocaleDateString()} · Prepared by ${report.createdByName} · Actuals strictly separated from projections`, margin, y);
  y += 24;

  const sections = (
    [
      ['summary', 'Executive Summary', report.summary],
      ['problemStatement', 'Problem Statement', report.problemStatement],
      ['marketOpportunity', 'Market Opportunity', report.marketOpportunity],
      ['competitiveLandscape', 'Competitive Landscape', report.competitiveLandscape],
      ['businessModel', 'Business Model', report.businessModel],
      ['capitalRequirements', 'Capital Requirements', report.capitalRequirements],
      ['outstandingQuestions', 'Outstanding Questions', report.outstandingQuestions],
    ] as Array<[keyof NonNullable<typeof visibleSections>, string, string | undefined]>
  ).filter(([key, , body]) => show(key) && body && body.trim().length > 0) as Array<[string, string, string]>;

  for (const [, heading, body] of sections) {
    if (y > 720) {
      doc.addPage();
      y = 52;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 27, 46);
    doc.text(heading, margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(body, 500);
    doc.text(lines, margin, y);
    y += lines.length * 13 + 14;
  }

  let nextY = y;
  if (show('actualMetrics')) {
    autoTable(doc, {
      startY: Math.min(y, 680),
      head: [['Actual Operating Metrics (Logged Weeks)', 'Value']],
      body: [
        ['Reporting weeks logged', formatNumber(actualKpis.weekCount)],
        ['International enquiries', formatNumber(actualKpis.totalEnquiries)],
        ['Qualified leads', formatNumber(actualKpis.qualifiedLeads)],
        ['Bookings confirmed', formatNumber(actualKpis.bookings)],
        ['Treatments completed', formatNumber(actualKpis.completedTreatments)],
        ['Actual revenue collected', formatCurrency(actualKpis.actualRevenue)],
        ['Marketing expenditure', formatCurrency(actualKpis.marketingSpend)],
        ['Cost per qualified lead', formatCurrency(actualKpis.costPerQualifiedLead)],
      ],
      theme: 'striped',
      headStyles: { fillColor: [15, 27, 46] },
      styles: { fontSize: 9 },
    });
    nextY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 180;
  }

  if (show('baseProjection') && baseProjection) {
    autoTable(doc, {
      startY: nextY + 20,
      head: [['Base Case Monthly Projection (Assumptions)', 'Value']],
      body: [
        ['Projected bookings / month', formatNumber(baseProjection.bookings, 1)],
        ['Projected completed patients / month', formatNumber(baseProjection.completedPatients, 1)],
        ['Projected gross revenue / month', formatCurrency(baseProjection.grossRevenue)],
        ['Projected operating result / month', formatCurrency(baseProjection.operatingResult)],
        ['Contribution per patient', formatCurrency(baseProjection.contributionPerPatient)],
        [
          'Break-even leads / month',
          baseProjection.breakEvenStatus === 'non_positive_unit_economics'
            ? 'Not achievable (unit economics <= 0)'
            : formatNumber(baseProjection.breakEvenLeads),
        ],
      ],
      theme: 'striped',
      headStyles: { fillColor: [29, 78, 216] },
      styles: { fontSize: 9 },
    });
  }

  if (show('riskSummary') && risks.length > 0) {
    doc.addPage();
    autoTable(doc, {
      startY: 52,
      head: [['Risk Domain', 'Country', 'Title', 'Impact', 'Verification']],
      body: risks.slice(0, 25).map((r) => [r.domain, r.country, r.title, r.impact, r.verificationStatus]),
      theme: 'grid',
      headStyles: { fillColor: [15, 27, 46] },
      styles: { fontSize: 8 },
    });
  }

  const safeTitle = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'investor-report';
  doc.save(`medtravel-${safeTitle}.pdf`);
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function exportExecutiveWorkbook(params: {
  corridorLabel: string;
  viabilityVerdict: string;
  survivalPct: number;
  monthlyBaseRevenueUsd: number | null;
  monthlyRevenueAtRiskUsd: number | null;
  valueChainRows: Array<{
    Stage: string;
    Perspective: string;
    Risk: string;
    ProbabilityPct: number;
    Impact: number;
    EthicalFlag: string;
    RevenueExposedUsd: number | null;
    Mitigation: string;
  }>;
  hospitalRows: Array<{
    Hospital: string;
    City: string;
    Status: string;
    ScorecardScore: number;
    Tier: string;
    TargetSlaHrs: number | string;
    AvgTurnaroundHrs: number | string;
    FollowUpDate: string;
  }>;
  competitorRows: Array<{
    Company: string;
    HQ: string;
    BusinessModel: string;
    EstimatedPricing: string;
    PublicFunding: string;
    PublicRevenue: string;
  }>;
  marketRows: Array<{
    Country: string;
    Quadrant: string;
    PriorityIndex: number;
    DemandScore: number;
    FrictionScore: number;
    ValidatedResearch: number;
    WeeklyLeads: number;
  }>;
  weeklyMetrics: WeeklyMetric[];
}): void {
  const wb = XLSX.utils.book_new();
  const summarySheet = XLSX.utils.json_to_sheet([
    { Metric: 'Corridor', Value: params.corridorLabel },
    { Metric: 'Generated Date', Value: new Date().toISOString().slice(0, 10) },
    { Metric: 'Internal Verdict', Value: params.viabilityVerdict },
    { Metric: 'Journey Survival Hypothesis (%)', Value: params.survivalPct },
    { Metric: 'Base Monthly Revenue Model ($)', Value: params.monthlyBaseRevenueUsd ?? 'Not configured' },
    { Metric: 'Monthly Revenue Exposed ($)', Value: params.monthlyRevenueAtRiskUsd ?? 'Not configured' },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Executive Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(params.valueChainRows), 'Value Chain & Risks');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(params.hospitalRows), 'Hospital Scorecards');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(params.competitorRows), 'Competitors');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(params.marketRows), 'Market Matrix');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      params.weeklyMetrics.map((w) => ({
        Week: w.reportingWeek,
        Country: w.country || '',
        Category: w.treatmentCategory || '',
        Enquiries: w.newEnquiries,
        Qualified: w.qualifiedLeads,
        Bookings: w.bookingsConfirmed,
        Completed: w.treatmentsCompleted,
        RevenueUsd: w.actualRevenueUsd,
        SpendUsd: w.marketingSpendUsd,
      }))
    ),
    'Weekly Actuals'
  );
  XLSX.writeFile(wb, `medtravel-executive-workbook-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportExecutiveBriefHtml(params: {
  title: string;
  corridorLabel: string;
  verdict: string;
  verdictSummary: string;
  survivalPct: number;
  operatingResultUsd: number | null;
  revenueAtRiskUsd: number | null;
  breakEvenLeads: number | null;
  strengths: string[];
  gaps: string[];
  actionPlan: string[];
  topRisks: Array<{
    title: string;
    stageTitle: string;
    effectiveProbabilityPct: number;
    impactScore: number;
    isEthicalDanger: boolean;
    mitigation: string;
  }>;
}): void {
  const safeList = (items: string[]) =>
    items.length > 0
      ? `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`
      : '<p style="color:#64748b">None logged yet.</p>';

  const riskRows = params.topRisks
    .map(
      (r) => `<tr>
        <td><strong>${escapeHtml(r.title)}</strong>${r.isEthicalDanger ? ' <span style="color:#b91c1c;font-weight:700">[ETHICAL]</span>' : ''}</td>
        <td>${escapeHtml(r.stageTitle)}</td>
        <td style="font-family:monospace">${escapeHtml(r.effectiveProbabilityPct)}%</td>
        <td style="font-family:monospace">${escapeHtml(r.impactScore)}/5</td>
        <td>${escapeHtml(r.mitigation)}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(params.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color:#0f172a; max-width:920px; margin:32px auto; padding:0 24px; line-height:1.5; }
  .header { border-bottom:3px solid #0b1528; padding-bottom:16px; margin-bottom:24px; }
  .kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin:20px 0; }
  .card { border:1px solid #cbd5e1; border-radius:8px; padding:12px; background:#f8fafc; }
  .label { font-size:11px; text-transform:uppercase; color:#64748b; }
  .val { font-size:20px; font-weight:700; font-family:monospace; margin-top:4px; }
  .verdict { border:1px solid #cbd5e1; border-left:5px solid #1d4ed8; padding:14px 16px; border-radius:6px; background:#eff6ff; }
  table { width:100%; border-collapse:collapse; margin-top:12px; font-size:13px; }
  th, td { border:1px solid #e2e8f0; padding:8px; text-align:left; vertical-align:top; }
  th { background:#f1f5f9; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-top:16px; }
  @media print { body { margin:12px auto; } }
</style></head>
<body>
  <div class="header">
    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b">Internal Founder Brief · Confidential</div>
    <h1 style="margin:4px 0 6px;font-size:24px">${escapeHtml(params.title)}</h1>
    <div style="font-size:13px;color:#475569">Corridor: ${escapeHtml(params.corridorLabel)} · Generated ${escapeHtml(new Date().toISOString().slice(0, 10))}</div>
  </div>
  <div class="verdict">
    <div class="label">Overall Feasibility Verdict</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px">${escapeHtml(params.verdict)}</div>
    <p style="margin:6px 0 0;font-size:13px">${escapeHtml(params.verdictSummary)}</p>
  </div>
  <div class="kpis">
    <div class="card"><div class="label">Journey Survival</div><div class="val">${escapeHtml(params.survivalPct)}%</div></div>
    <div class="card"><div class="label">Base Monthly Result</div><div class="val">${escapeHtml(params.operatingResultUsd === null ? '—' : formatCurrency(params.operatingResultUsd))}</div></div>
    <div class="card"><div class="label">Revenue Exposed</div><div class="val">${escapeHtml(params.revenueAtRiskUsd === null ? '—' : formatCurrency(params.revenueAtRiskUsd))}</div></div>
    <div class="card"><div class="label">Break-even Leads</div><div class="val">${escapeHtml(params.breakEvenLeads ?? 'N/A')}</div></div>
  </div>
  <div class="grid2">
    <div class="card"><h3 style="margin-top:0">Strengths</h3>${safeList(params.strengths)}</div>
    <div class="card"><h3 style="margin-top:0">Open Gaps &amp; Blockers</h3>${safeList(params.gaps)}</div>
  </div>
  <h2 style="margin-top:24px;font-size:16px">Top 5 Risks &amp; Ethical Safety Flags</h2>
  <table><thead><tr><th>Risk</th><th>Stage</th><th>Prob.</th><th>Impact</th><th>Mitigation</th></tr></thead><tbody>${riskRows}</tbody></table>
  <h2 style="margin-top:24px;font-size:16px">Recommended Founder Action Plan</h2>
  ${safeList(params.actionPlan)}
  <p style="margin-top:28px;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:10px">
    Notice: Actual operating metrics are strictly separated from planning hypotheses. Probabilities and financial models are decision-support estimates unless backed by primary cited evidence.
  </p>
</body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `medtravel-viability-brief-${new Date().toISOString().slice(0, 10)}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export function weeklyMetricsToCsv(metrics: WeeklyMetric[]): string {
  const headers = [
    'Reporting Week',
    'Country',
    'Treatment Category',
    'New Enquiries',
    'Qualified Leads',
    'Provider Quotes Requested',
    'Bookings Confirmed',
    'Treatments Completed',
    'Actual Revenue USD',
    'Marketing Spend USD',
    'Updated By',
    'Notes',
  ];
  const rows = [...metrics]
    .sort((a, b) => b.reportingWeek.localeCompare(a.reportingWeek))
    .map((w) =>
      [
        w.reportingWeek,
        w.country || '',
        w.treatmentCategory || '',
        w.newEnquiries,
        w.qualifiedLeads,
        w.providerQuotesRequested,
        w.bookingsConfirmed,
        w.treatmentsCompleted,
        w.actualRevenueUsd,
        w.marketingSpendUsd,
        w.updatedByName,
        w.notes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function exportWeeklyMetricsToExcel(metrics: WeeklyMetric[], filename = 'medtravel-weekly-metrics.xlsx'): void {
  const data = [...metrics]
    .sort((a, b) => b.reportingWeek.localeCompare(a.reportingWeek))
    .map((w) => ({
      Week: w.reportingWeek,
      Country: w.country || '',
      Category: w.treatmentCategory || '',
      Enquiries: w.newEnquiries,
      'Qualified Leads': w.qualifiedLeads,
      'Quotes Requested': w.providerQuotesRequested,
      'Bookings Confirmed': w.bookingsConfirmed,
      'Treatments Completed': w.treatmentsCompleted,
      'Actual Revenue ($)': w.actualRevenueUsd,
      'Marketing Spend ($)': w.marketingSpendUsd,
      'Updated By': w.updatedByName,
      Notes: w.notes || '',
    }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Weekly Metrics');
  XLSX.writeFile(wb, filename);
}

export function risksToCsv(risks: RiskEntry[]): string {
  const headers = ['Title', 'Domain', 'Country', 'Likelihood', 'Impact', 'Verification Status', 'Mitigation Plan', 'Citation', 'Description'];
  const rows = risks.map((r) =>
    [
      r.title,
      r.domain,
      r.country,
      r.likelihood,
      r.impact,
      r.verificationStatus,
      r.mitigationPlan || '',
      r.sourceCitation || '',
      r.description || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function exportRisksPdf(risks: RiskEntry[], filename = 'medtravel-risk-register.pdf'): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 27, 46);
  doc.text('MedTravel Intelligence — Risk & Compliance Register', 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated ${new Date().toISOString().slice(0, 10)} · Research notes only, not verified legal advice`, 40, 60);

  autoTable(doc, {
    startY: 76,
    head: [['Title', 'Domain', 'Country', 'Likelihood', 'Impact', 'Verification', 'Mitigation Plan']],
    body: risks.map((r) => [
      r.title,
      r.domain,
      r.country,
      r.likelihood,
      r.impact,
      r.verificationStatus,
      r.mitigationPlan || '—',
    ]),
    theme: 'grid',
    headStyles: { fillColor: [11, 21, 40] },
    styles: { fontSize: 8, cellPadding: 5 },
  });
  doc.save(filename);
}

export function exportLegalPackHtml(title: string, body: string, filename: string): void {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  body { font-family: Georgia, 'Times New Roman', serif; color:#0f172a; max-width:780px; margin:40px auto; padding:0 28px; line-height:1.65; }
  .banner { font-family: system-ui, sans-serif; font-size:11px; background:#fef3c7; border:1px solid #f59e0b; color:#78350f; padding:8px 12px; border-radius:4px; margin-bottom:24px; }
  h1 { font-family: system-ui, sans-serif; font-size:20px; border-bottom:2px solid #0b1528; padding-bottom:10px; margin-bottom:20px; }
  pre { font-family: inherit; white-space: pre-wrap; font-size:13px; margin:0; }
  @media print { .banner { display:none; } body { margin:16px auto; } }
</style></head>
<body>
  <div class="banner">DRAFT TEMPLATE ONLY — Have qualified healthcare and legal counsel review and localize before signing or sharing with patients.</div>
  <h1>${escapeHtml(title)}</h1>
  <pre>${escapeHtml(body)}</pre>
</body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function activityLogsToCsv(logs: ActivityLog[]): string {
  const headers = ['Timestamp', 'Actor', 'Role', 'Action', 'Record Type', 'Record Name', 'Previous Value', 'New Value'];
  const rows = logs.map((l) => {
    const ts = l.createdAt?.toDate ? l.createdAt.toDate().toISOString() : '';
    return [
      ts,
      l.actorName,
      l.actorRole,
      l.action,
      l.recordType,
      l.recordName,
      l.previousValue || '',
      l.newValue || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function exportInvestorOnePagerHtml(params: {
  report: InvestorReport;
  actualKpis: ActualKpiSummary;
  baseProjection: FinancialOutputs | null;
  readinessLabel: string;
  milestones: Array<{ label: string; status: string; detail: string }>;
  risks: RiskEntry[];
  visibleSections?: Partial<{
    summary: boolean;
    problemStatement: boolean;
    marketOpportunity: boolean;
    competitiveLandscape: boolean;
    businessModel: boolean;
    capitalRequirements: boolean;
    outstandingQuestions: boolean;
    actualMetrics: boolean;
    baseProjection: boolean;
    riskSummary: boolean;
  }>;
}): void {
  const { report, actualKpis, baseProjection, readinessLabel, milestones, risks, visibleSections } = params;
  const show = (key: keyof NonNullable<typeof visibleSections>) => visibleSections?.[key] !== false;

  const textBlocks = (
    [
      ['summary', 'Executive Summary', report.summary],
      ['problemStatement', 'Problem Statement', report.problemStatement],
      ['marketOpportunity', 'Market Opportunity', report.marketOpportunity],
      ['competitiveLandscape', 'Competitive Landscape', report.competitiveLandscape],
      ['businessModel', 'Business Model', report.businessModel],
      ['capitalRequirements', 'Capital Requirements', report.capitalRequirements],
      ['outstandingQuestions', 'Open Questions & Risks', report.outstandingQuestions],
    ] as Array<[keyof NonNullable<typeof visibleSections>, string, string | undefined]>
  )
    .filter(([key, , body]) => show(key) && body && body.trim().length > 0)
    .map(
      ([, heading, body]) =>
        `<div class="block"><h3>${escapeHtml(heading)}</h3><p>${escapeHtml(body)}</p></div>`
    )
    .join('');

  const msRows = milestones
    .map(
      (m) =>
        `<tr><td><strong>${escapeHtml(m.label)}</strong></td><td>${escapeHtml(m.status)}</td><td>${escapeHtml(m.detail)}</td></tr>`
    )
    .join('');

  const riskHtml =
    show('riskSummary') && risks.length > 0
      ? `<h2 style="font-size:13px;margin:16px 0 6px;text-transform:uppercase;letter-spacing:0.04em;color:#475569">Key Risk Summary (${Math.min(risks.length, 6)} shown)</h2>
         <table><thead><tr><th>Title</th><th>Domain</th><th>Country</th><th>Impact</th><th>Status</th></tr></thead><tbody>
         ${risks
           .slice(0, 6)
           .map(
             (r) =>
               `<tr><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.domain)}</td><td>${escapeHtml(r.country)}</td><td>${escapeHtml(r.impact)}</td><td>${escapeHtml(r.verificationStatus)}</td></tr>`
           )
           .join('')}
         </tbody></table>`
      : '';

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(report.title)} — Executive One-Pager</title>
<style>
  @page { size: letter; margin: 0.45in; }
  body { font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif; color:#0f172a; max-width:860px; margin:24px auto; padding:0 20px; line-height:1.45; font-size:12px; }
  header { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #0b1528; padding-bottom:10px; margin-bottom:14px; }
  h1 { margin:2px 0 0; font-size:20px; color:#0b1528; }
  .meta { font-size:11px; color:#475569; text-align:right; }
  .kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:14px; }
  .kpi { border:1px solid #cbd5e1; border-radius:6px; padding:10px; background:#f8fafc; }
  .kpi .lbl { font-size:10px; color:#64748b; font-weight:600; }
  .kpi .val { font-size:16px; font-weight:700; font-family:ui-monospace, monospace; margin-top:3px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px; }
  .block { border:1px solid #e2e8f0; border-radius:6px; padding:10px; break-inside:avoid; }
  .block h3 { margin:0 0 4px; font-size:11px; color:#0b1528; text-transform:uppercase; letter-spacing:0.04em; }
  .block p { margin:0; white-space:pre-wrap; font-size:11.5px; color:#334155; }
  table { width:100%; border-collapse:collapse; font-size:11px; margin-bottom:10px; }
  th, td { border:1px solid #e2e8f0; padding:6px 8px; text-align:left; }
  th { background:#f1f5f9; color:#334155; }
  footer { border-top:1px solid #e2e8f0; padding-top:8px; margin-top:14px; font-size:10px; color:#64748b; }
  @media print { body { margin:0; max-width:none; padding:0; } }
</style></head>
<body>
  <header>
    <div>
      <div style="font-size:10px;color:#1d4ed8;font-weight:700;letter-spacing:0.08em;text-transform:uppercase">MedTravel Intelligence · Investor One-Pager</div>
      <h1>${escapeHtml(report.title)}</h1>
    </div>
    <div class="meta">
      <div><strong>Readiness:</strong> ${escapeHtml(readinessLabel)}</div>
      <div>Prepared by ${escapeHtml(report.createdByName)} · ${escapeHtml(new Date().toISOString().slice(0, 10))}</div>
    </div>
  </header>
  <div class="kpis">
    ${show('actualMetrics') ? `<div class="kpi"><div class="lbl">Actual Revenue Logged</div><div class="val" style="color:#047857">${escapeHtml(formatCurrency(actualKpis.actualRevenue))}</div></div><div class="kpi"><div class="lbl">Weeks / Leads Logged</div><div class="val">${escapeHtml(formatNumber(actualKpis.weekCount))}w / ${escapeHtml(formatNumber(actualKpis.qualifiedLeads))}</div></div>` : ''}
    ${show('baseProjection') && baseProjection ? `<div class="kpi"><div class="lbl">Modeled Monthly Rev (Base)</div><div class="val" style="color:#1d4ed8">${escapeHtml(formatCurrency(baseProjection.grossRevenue))}</div></div><div class="kpi"><div class="lbl">Modeled Break-even</div><div class="val">${escapeHtml(baseProjection.breakEvenStatus === 'non_positive_unit_economics' ? 'Not viable' : `${formatNumber(baseProjection.breakEvenLeads)} leads`)}</div></div>` : ''}
  </div>
  <div class="grid">${textBlocks}</div>
  <h2 style="font-size:13px;margin:10px 0 6px;text-transform:uppercase;letter-spacing:0.04em;color:#475569">Investor-Safe Validation Milestones</h2>
  <table><thead><tr><th>Milestone</th><th>Status</th><th>Detail</th></tr></thead><tbody>${msRows}</tbody></table>
  ${riskHtml}
  <footer>Actual logged operating metrics are strictly separated from modeled Base projections. Internal hospital contacts, operational tasks, and unverified estimates are excluded from this investor document.</footer>
</body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safe = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'one-pager';
  a.download = `medtravel-investor-one-pager-${safe}.html`;
  a.click();
  URL.revokeObjectURL(url);
}



