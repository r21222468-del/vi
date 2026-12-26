import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InvestorReport, ProviderProfile, RiskEntry, WeeklyMetric } from '../types/models';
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
}): void {
  const { report, actualKpis, baseProjection, risks } = params;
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

  const sections = [
    ['Executive Summary', report.summary],
    ['Problem Statement', report.problemStatement],
    ['Market Opportunity', report.marketOpportunity],
    ['Competitive Landscape', report.competitiveLandscape],
    ['Business Model', report.businessModel],
    ['Capital Requirements', report.capitalRequirements],
    ['Outstanding Questions', report.outstandingQuestions],
  ].filter(([, body]) => body && body.trim().length > 0) as Array<[string, string]>;

  for (const [heading, body] of sections) {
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

  const nextY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 180;

  if (baseProjection) {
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

  if (risks.length > 0) {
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
