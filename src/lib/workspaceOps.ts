import {
  EVIDENCE_TYPES,
  PROVIDER_STATUSES,
  RESEARCH_CATEGORIES,
  RESEARCH_STATUSES,
} from './constants';
import { isValidIsoWeek, sanitizeExternalUrl } from './metrics';
import type {
  ActivityLog,
  AgentAnalysis,
  CompetitorProfile,
  ConfidenceRating,
  DocExpiryRecord,
  DocumentRecord,
  FinancialAssumption,
  InvestorReport,
  ProjectRecord,
  ProviderProfile,
  ProviderStatus,
  ResearchEntry,
  ResearchReviewStatus,
  RiskEntry,
  ScenarioKey,
  StepWorkflowDoc,
  TaskItem,
  ValueChainStateDoc,
  WeeklyMetric,
} from '../types/models';

export type ImportDatasetKind = 'providers' | 'research' | 'weekly';

export interface ParsedRowError {
  rowNumber: number;
  summary: string;
  reason: string;
}

export interface ProviderImportRow {
  rowNumber: number;
  data: Omit<ProviderProfile, 'id' | 'projectId' | 'updatedBy' | 'createdAt' | 'updatedAt'>;
  duplicateOf?: string;
}

export interface ResearchImportRow {
  rowNumber: number;
  data: Omit<
    ResearchEntry,
    'id' | 'projectId' | 'researcherUid' | 'researcherName' | 'createdAt' | 'updatedAt'
  >;
  duplicateOf?: string;
}

export interface WeeklyImportData {
  reportingWeek: string;
  country: string;
  treatmentCategory: string;
  newEnquiries: number;
  qualifiedLeads: number;
  providerQuotesRequested: number;
  bookingsConfirmed: number;
  treatmentsCompleted: number;
  actualRevenueUsd: number;
  marketingSpendUsd: number;
  notes: string;
}

export interface WeeklyImportRow {
  rowNumber: number;
  data: WeeklyImportData;
  duplicateOf?: string;
}

export interface ImportParseResult<T> {
  headers: string[];
  validRows: T[];
  duplicateRows: T[];
  errorRows: ParsedRowError[];
  totalDataRows: number;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isIsoDateString(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function parseUtcDateMs(isoDate: string): number | null {
  if (!isIsoDateString(isoDate)) return null;
  return Date.parse(`${isoDate}T00:00:00Z`);
}

function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, CRLF/LF/CR, quoted fields,
 * escaped quotes (""), and embedded newlines. Drops completely blank rows.
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function buildHeaderIndex(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((h, idx) => {
    const norm = normalizeHeader(h);
    if (norm && !map.has(norm)) map.set(norm, idx);
  });
  return map;
}

function pickCell(row: string[], index: Map<string, number>, aliases: string[]): string {
  for (const alias of aliases) {
    const idx = index.get(normalizeHeader(alias));
    if (idx !== undefined && idx < row.length) {
      return row[idx].trim();
    }
  }
  return '';
}

export function getImportTemplateCsv(kind: ImportDatasetKind): string {
  if (kind === 'providers') {
    return [
      'name,city,specialties,website,publishedContact,partnershipContact,partnershipStatus,pricingInfo,leadAcceptanceProcess,partnershipModel,source,followUpDate,internalNotes',
      '"Example Hospital Chennai","Chennai","Orthopedics; Cardiology","https://example.org","intl@example.org","Head of Intl Desk","Discovered","Request quote packet","Email referral packet","Fixed coordination fee","Public website","2027-01-15","Replace with verified hospital outreach details"',
    ].join('\n');
  }
  if (kind === 'research') {
    return [
      'title,category,country,description,findings,sourceUrl,sourcePublicationDate,retrievalDate,evidenceType,confidenceRating,reviewStatus',
      '"Example Orthopedic Cost Comparison","C. India\'s Cost Advantage","United States","Compare published knee replacement fees.","Replace with verified primary citation summary.","https://www.who.int","2026-10-01","2026-12-20","Industry Report","Medium","In progress"',
    ].join('\n');
  }
  return [
    'reportingWeek,country,treatmentCategory,newEnquiries,qualifiedLeads,providerQuotesRequested,bookingsConfirmed,treatmentsCompleted,actualRevenueUsd,marketingSpendUsd,notes',
    '"2026-W50","United States","Orthopedics & Joint Replacement",25,10,4,1,0,0,400,"Replace with actual verified weekly operating figures"',
  ].join('\n');
}

function resolveProviderStatus(raw: string): ProviderStatus {
  const norm = raw.trim().toLowerCase();
  const match = PROVIDER_STATUSES.find((s) => s.toLowerCase() === norm);
  return match || 'Discovered';
}

function resolveConfidence(raw: string): ConfidenceRating {
  const norm = raw.trim().toLowerCase();
  if (norm === 'high') return 'High';
  if (norm === 'medium') return 'Medium';
  return 'Low';
}

function resolveResearchStatus(raw: string): ResearchReviewStatus {
  const norm = raw.trim().toLowerCase();
  const match = RESEARCH_STATUSES.find((s) => s.toLowerCase() === norm);
  return match || 'In progress';
}

function parseNonNegativeNumber(raw: string): number | null {
  if (!raw.trim()) return 0;
  const cleaned = raw.replace(/[$,\s]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function parseProviderImportRows(
  csvText: string,
  existingProviders: Pick<ProviderProfile, 'name' | 'city'>[]
): ImportParseResult<ProviderImportRow> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { headers: rows[0] || [], validRows: [], duplicateRows: [], errorRows: [], totalDataRows: 0 };
  }
  const headers = rows[0];
  const index = buildHeaderIndex(headers);
  const existingKeys = new Set(
    existingProviders.map((p) => `${normalizeKey(p.name)}|${normalizeKey(p.city)}`)
  );
  const batchKeys = new Set<string>();

  const validRows: ProviderImportRow[] = [];
  const duplicateRows: ProviderImportRow[] = [];
  const errorRows: ParsedRowError[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rowNumber = i + 1;
    const name = pickCell(row, index, ['name', 'hospital', 'hospitalname', 'provider', 'clinic']);
    const city = pickCell(row, index, ['city', 'location']);

    if (!name || !city) {
      errorRows.push({
        rowNumber,
        summary: name || city || '(blank row)',
        reason: !name ? 'Missing required "name" column.' : 'Missing required "city" column.',
      });
      continue;
    }

    const rawUrl = pickCell(row, index, ['website', 'url', 'websiteurl']);
    const safeUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      errorRows.push({
        rowNumber,
        summary: `${name} (${city})`,
        reason: `Invalid website URL "${rawUrl}". Use http:// or https://.`,
      });
      continue;
    }

    const rawFollowUp = pickCell(row, index, ['followupdate', 'followup', 'nextfollowup']);
    if (rawFollowUp && !isIsoDateString(rawFollowUp)) {
      errorRows.push({
        rowNumber,
        summary: `${name} (${city})`,
        reason: `Invalid followUpDate "${rawFollowUp}". Use YYYY-MM-DD.`,
      });
      continue;
    }

    const data: ProviderImportRow['data'] = {
      name: name.slice(0, 200),
      city: city.slice(0, 100),
      specialties: pickCell(row, index, ['specialties', 'specialty', 'treatments']).slice(0, 500),
      website: safeUrl || '',
      publishedContact: pickCell(row, index, ['publishedcontact', 'contact', 'email']).slice(0, 300),
      partnershipContact: pickCell(row, index, ['partnershipcontact', 'partnercontact']).slice(0, 200),
      partnershipStatus: resolveProviderStatus(
        pickCell(row, index, ['partnershipstatus', 'status', 'stage'])
      ),
      pricingInfo: pickCell(row, index, ['pricinginfo', 'pricing']).slice(0, 600),
      leadAcceptanceProcess: pickCell(row, index, ['leadacceptanceprocess', 'acceptanceprocess']).slice(0, 600),
      partnershipModel: pickCell(row, index, ['partnershipmodel', 'model']).slice(0, 300),
      source: pickCell(row, index, ['source', 'sourcecitation', 'citation']).slice(0, 300),
      followUpDate: rawFollowUp,
      internalNotes: pickCell(row, index, ['internalnotes', 'notes']).slice(0, 2500),
    };

    const key = `${normalizeKey(name)}|${normalizeKey(city)}`;
    if (existingKeys.has(key)) {
      duplicateRows.push({ rowNumber, data, duplicateOf: 'Existing hospital' });
    } else if (batchKeys.has(key)) {
      duplicateRows.push({ rowNumber, data, duplicateOf: 'Duplicate in CSV' });
    } else {
      batchKeys.add(key);
      validRows.push({ rowNumber, data });
    }
  }

  return {
    headers,
    validRows,
    duplicateRows,
    errorRows,
    totalDataRows: rows.length - 1,
  };
}

export function parseResearchImportRows(
  csvText: string,
  existingEntries: Pick<ResearchEntry, 'title'>[]
): ImportParseResult<ResearchImportRow> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { headers: rows[0] || [], validRows: [], duplicateRows: [], errorRows: [], totalDataRows: 0 };
  }
  const headers = rows[0];
  const index = buildHeaderIndex(headers);
  const existingKeys = new Set(existingEntries.map((e) => normalizeKey(e.title)));
  const batchKeys = new Set<string>();

  const validRows: ResearchImportRow[] = [];
  const duplicateRows: ResearchImportRow[] = [];
  const errorRows: ParsedRowError[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rowNumber = i + 1;
    const title = pickCell(row, index, ['title', 'name', 'entrytitle']);

    if (!title) {
      errorRows.push({
        rowNumber,
        summary: '(missing title)',
        reason: 'Missing required "title" column.',
      });
      continue;
    }

    const rawUrl = pickCell(row, index, ['sourceurl', 'url', 'citationurl', 'link']);
    const safeUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      errorRows.push({
        rowNumber,
        summary: title,
        reason: `Invalid sourceUrl "${rawUrl}". Use http:// or https://.`,
      });
      continue;
    }

    const rawPubDate = pickCell(row, index, ['sourcepublicationdate', 'publicationdate', 'pubdate']);
    if (rawPubDate && !isIsoDateString(rawPubDate)) {
      errorRows.push({
        rowNumber,
        summary: title,
        reason: `Invalid sourcePublicationDate "${rawPubDate}". Use YYYY-MM-DD.`,
      });
      continue;
    }

    const rawRetDate = pickCell(row, index, ['retrievaldate', 'retrieveddate', 'retrieved']);
    if (rawRetDate && !isIsoDateString(rawRetDate)) {
      errorRows.push({
        rowNumber,
        summary: title,
        reason: `Invalid retrievalDate "${rawRetDate}". Use YYYY-MM-DD.`,
      });
      continue;
    }

    const rawCat = pickCell(row, index, ['category', 'researchcategory']);
    const matchedCat =
      RESEARCH_CATEGORIES.find((c) => c.toLowerCase() === rawCat.toLowerCase()) ||
      rawCat ||
      RESEARCH_CATEGORIES[0];

    const rawEvType = pickCell(row, index, ['evidencetype', 'sourceType']);
    const matchedEvType =
      EVIDENCE_TYPES.find((t) => t.toLowerCase() === rawEvType.toLowerCase()) ||
      rawEvType ||
      EVIDENCE_TYPES[2];

    const data: ResearchImportRow['data'] = {
      title: title.slice(0, 200),
      category: matchedCat.slice(0, 80),
      country: (pickCell(row, index, ['country', 'market', 'corridor']) || 'All Markets').slice(0, 80),
      description: pickCell(row, index, ['description', 'question', 'researchquestion']).slice(0, 2000),
      findings: pickCell(row, index, ['findings', 'summary', 'evidence']).slice(0, 6000),
      sourceUrl: safeUrl || '',
      sourcePublicationDate: rawPubDate,
      retrievalDate: rawRetDate || todayIsoUtc(),
      evidenceType: matchedEvType.slice(0, 60),
      confidenceRating: resolveConfidence(pickCell(row, index, ['confidencerating', 'confidence'])),
      reviewStatus: resolveResearchStatus(pickCell(row, index, ['reviewstatus', 'status'])),
      supportingDocIds: [],
    };

    const key = normalizeKey(title);
    if (existingKeys.has(key)) {
      duplicateRows.push({ rowNumber, data, duplicateOf: 'Existing entry' });
    } else if (batchKeys.has(key)) {
      duplicateRows.push({ rowNumber, data, duplicateOf: 'Duplicate in CSV' });
    } else {
      batchKeys.add(key);
      validRows.push({ rowNumber, data });
    }
  }

  return {
    headers,
    validRows,
    duplicateRows,
    errorRows,
    totalDataRows: rows.length - 1,
  };
}

export function parseWeeklyImportRows(
  csvText: string,
  existingWeeks: string[]
): ImportParseResult<WeeklyImportRow> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { headers: rows[0] || [], validRows: [], duplicateRows: [], errorRows: [], totalDataRows: 0 };
  }
  const headers = rows[0];
  const index = buildHeaderIndex(headers);
  const existingSet = new Set(existingWeeks.map((w) => w.trim().toUpperCase()));
  const batchSet = new Set<string>();

  const validRows: WeeklyImportRow[] = [];
  const duplicateRows: WeeklyImportRow[] = [];
  const errorRows: ParsedRowError[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rowNumber = i + 1;
    const rawWeek = pickCell(row, index, ['reportingweek', 'week', 'isoweek']).toUpperCase();

    if (!isValidIsoWeek(rawWeek)) {
      errorRows.push({
        rowNumber,
        summary: rawWeek || '(missing week)',
        reason: `Invalid ISO week "${rawWeek}". Expected format YYYY-W01 to YYYY-W53.`,
      });
      continue;
    }

    const numericFields: Array<{ key: keyof WeeklyImportData; aliases: string[]; label: string }> = [
      { key: 'newEnquiries', aliases: ['newenquiries', 'enquiries', 'inquiries'], label: 'newEnquiries' },
      { key: 'qualifiedLeads', aliases: ['qualifiedleads', 'leads'], label: 'qualifiedLeads' },
      { key: 'providerQuotesRequested', aliases: ['providerquotesrequested', 'quotesrequested', 'quotes'], label: 'providerQuotesRequested' },
      { key: 'bookingsConfirmed', aliases: ['bookingsconfirmed', 'bookings'], label: 'bookingsConfirmed' },
      { key: 'treatmentsCompleted', aliases: ['treatmentscompleted', 'completed'], label: 'treatmentsCompleted' },
      { key: 'actualRevenueUsd', aliases: ['actualrevenueusd', 'revenueusd', 'revenue'], label: 'actualRevenueUsd' },
      { key: 'marketingSpendUsd', aliases: ['marketingspendusd', 'spendusd', 'marketingspend'], label: 'marketingSpendUsd' },
    ];

    const parsedNums: Partial<Record<keyof WeeklyImportData, number>> = {};
    let numError: string | null = null;
    for (const f of numericFields) {
      const raw = pickCell(row, index, f.aliases);
      const val = parseNonNegativeNumber(raw);
      if (val === null) {
        numError = `Invalid non-negative number for "${f.label}": "${raw}".`;
        break;
      }
      parsedNums[f.key] = val;
    }
    if (numError) {
      errorRows.push({ rowNumber, summary: rawWeek, reason: numError });
      continue;
    }

    const data: WeeklyImportData = {
      reportingWeek: rawWeek,
      country: (pickCell(row, index, ['country', 'market']) || 'All Markets').slice(0, 80),
      treatmentCategory: (pickCell(row, index, ['treatmentcategory', 'specialty', 'category']) || 'All Specialties').slice(0, 80),
      newEnquiries: parsedNums.newEnquiries ?? 0,
      qualifiedLeads: parsedNums.qualifiedLeads ?? 0,
      providerQuotesRequested: parsedNums.providerQuotesRequested ?? 0,
      bookingsConfirmed: parsedNums.bookingsConfirmed ?? 0,
      treatmentsCompleted: parsedNums.treatmentsCompleted ?? 0,
      actualRevenueUsd: parsedNums.actualRevenueUsd ?? 0,
      marketingSpendUsd: parsedNums.marketingSpendUsd ?? 0,
      notes: pickCell(row, index, ['notes', 'comment', 'summary']).slice(0, 2000),
    };

    if (existingSet.has(rawWeek)) {
      duplicateRows.push({ rowNumber, data, duplicateOf: 'Existing week' });
    } else if (batchSet.has(rawWeek)) {
      duplicateRows.push({ rowNumber, data, duplicateOf: 'Duplicate in CSV' });
    } else {
      batchSet.add(rawWeek);
      validRows.push({ rowNumber, data });
    }
  }

  return {
    headers,
    validRows,
    duplicateRows,
    errorRows,
    totalDataRows: rows.length - 1,
  };
}

function serializeTimestampValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return val;
  const maybeTs = val as { toDate?: () => Date; toMillis?: () => number };
  if (typeof maybeTs.toDate === 'function') {
    try {
      return maybeTs.toDate().toISOString();
    } catch {
      return null;
    }
  }
  return val;
}

function sanitizeForJson(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeForJson);
  const maybeTs = obj as { toDate?: () => Date };
  if (typeof maybeTs.toDate === 'function') return serializeTimestampValue(obj);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = sanitizeForJson(v);
  }
  return out;
}

export interface WorkspaceBackupInput {
  isInvestor: boolean;
  exportedBy: string;
  project: ProjectRecord | null;
  assumptions: Partial<Record<ScenarioKey, FinancialAssumption>>;
  weeklyMetrics: WeeklyMetric[];
  researchEntries: ResearchEntry[];
  competitors: CompetitorProfile[];
  risks: RiskEntry[];
  agentAnalyses: AgentAnalysis[];
  investorReports: InvestorReport[];
  providers: ProviderProfile[];
  tasks: TaskItem[];
  documents: DocumentRecord[];
  valueChainStates: Record<string, ValueChainStateDoc>;
  stepWorkflows: Record<string, StepWorkflowDoc>;
  docExpiries: Record<string, DocExpiryRecord>;
  activityLogs: ActivityLog[];
  exportedAtIso?: string;
}

export function buildWorkspaceBackupPayload(input: WorkspaceBackupInput) {
  const exportedAt = input.exportedAtIso || new Date().toISOString();
  const baseData: Record<string, unknown> = {
    project: sanitizeForJson(input.project),
    financialAssumptions: sanitizeForJson(input.assumptions),
    weeklyMetrics: sanitizeForJson(input.weeklyMetrics),
    researchEntries: sanitizeForJson(input.researchEntries),
    competitors: sanitizeForJson(input.competitors),
    riskRegister: sanitizeForJson(input.risks),
    agentAnalyses: sanitizeForJson(input.agentAnalyses),
    investorReports: sanitizeForJson(
      input.isInvestor ? input.investorReports.filter((r) => r.published) : input.investorReports
    ),
  };

  if (!input.isInvestor) {
    baseData.providers = sanitizeForJson(input.providers);
    baseData.tasks = sanitizeForJson(input.tasks);
    baseData.documents = sanitizeForJson(
      input.documents.map(({ storagePath: _sp, ...rest }) => rest)
    );
    baseData.valueChainStates = sanitizeForJson(input.valueChainStates);
    baseData.stepWorkflows = sanitizeForJson(input.stepWorkflows);
    baseData.docExpiries = sanitizeForJson(input.docExpiries);
    baseData.activityLogs = sanitizeForJson(input.activityLogs);
  } else {
    baseData.documents = sanitizeForJson(
      input.documents
        .filter((d) => d.accessScope === 'investor')
        .map(({ storagePath: _sp, ...rest }) => rest)
    );
  }

  return {
    version: 1,
    app: 'MedTravel Intelligence',
    scope: input.isInvestor ? 'investor' : 'internal',
    exportedAt,
    exportedBy: input.exportedBy,
    note: 'Contains structured workspace metadata only. Excludes secrets, auth tokens, and patient PHI.',
    counts: {
      weeklyMetrics: input.weeklyMetrics.length,
      researchEntries: input.researchEntries.length,
      competitors: input.competitors.length,
      riskRegister: input.risks.length,
      providers: input.isInvestor ? 0 : input.providers.length,
      tasks: input.isInvestor ? 0 : input.tasks.length,
      documents: input.isInvestor
        ? input.documents.filter((d) => d.accessScope === 'investor').length
        : input.documents.length,
      activityLogs: input.isInvestor ? 0 : input.activityLogs.length,
    },
    data: baseData,
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface EvidenceFreshness {
  isStale: boolean;
  ageDays: number | null;
  referenceDate: string | null;
  source: 'publication' | 'retrieval' | 'updated' | 'none';
}

export function evaluateEvidenceFreshness(
  entry: Pick<ResearchEntry, 'sourcePublicationDate' | 'retrievalDate' | 'updatedAt'>,
  todayIso: string = todayIsoUtc(),
  staleDays = 90
): EvidenceFreshness {
  const todayMs = parseUtcDateMs(todayIso);
  if (todayMs === null) {
    return { isStale: false, ageDays: null, referenceDate: null, source: 'none' };
  }

  let referenceDate: string | null = null;
  let source: EvidenceFreshness['source'] = 'none';

  if (entry.sourcePublicationDate && isIsoDateString(entry.sourcePublicationDate)) {
    referenceDate = entry.sourcePublicationDate;
    source = 'publication';
  } else if (entry.retrievalDate && isIsoDateString(entry.retrievalDate)) {
    referenceDate = entry.retrievalDate;
    source = 'retrieval';
  } else if (entry.updatedAt && typeof entry.updatedAt === 'object') {
    const maybeTs = entry.updatedAt as { toDate?: () => Date; toMillis?: () => number };
    let iso: string | null = null;
    if (typeof maybeTs.toDate === 'function') {
      iso = maybeTs.toDate().toISOString().slice(0, 10);
    } else if (typeof maybeTs.toMillis === 'function') {
      iso = new Date(maybeTs.toMillis()).toISOString().slice(0, 10);
    }
    if (iso && isIsoDateString(iso)) {
      referenceDate = iso;
      source = 'updated';
    }
  }

  if (!referenceDate) {
    return { isStale: false, ageDays: null, referenceDate: null, source: 'none' };
  }

  const refMs = parseUtcDateMs(referenceDate);
  if (refMs === null) {
    return { isStale: false, ageDays: null, referenceDate: null, source: 'none' };
  }

  const ageDays = Math.max(0, Math.floor((todayMs - refMs) / 86400000));
  return {
    isStale: ageDays > staleDays,
    ageDays,
    referenceDate,
    source,
  };
}

export interface DocumentExpiryStatus {
  status: 'none' | 'expired' | 'expiring_soon' | 'valid';
  daysRemaining: number | null;
  expiryDate: string;
  noticeDays: number;
}

export function evaluateDocumentExpiry(
  record?: Pick<DocExpiryRecord, 'expiryDate' | 'noticeDays'> | null,
  todayIso: string = todayIsoUtc()
): DocumentExpiryStatus {
  const noticeDays = Math.min(365, Math.max(1, Math.round(record?.noticeDays ?? 30)));
  const expiryDate = record?.expiryDate?.trim() || '';
  if (!expiryDate || !isIsoDateString(expiryDate)) {
    return { status: 'none', daysRemaining: null, expiryDate: '', noticeDays };
  }
  const todayMs = parseUtcDateMs(todayIso);
  const expMs = parseUtcDateMs(expiryDate);
  if (todayMs === null || expMs === null) {
    return { status: 'none', daysRemaining: null, expiryDate: '', noticeDays };
  }
  const daysRemaining = Math.floor((expMs - todayMs) / 86400000);
  if (daysRemaining < 0) {
    return { status: 'expired', daysRemaining, expiryDate, noticeDays };
  }
  if (daysRemaining <= noticeDays) {
    return { status: 'expiring_soon', daysRemaining, expiryDate, noticeDays };
  }
  return { status: 'valid', daysRemaining, expiryDate, noticeDays };
}

export const FUNNEL_STAGE_ORDER: Exclude<ProviderStatus, 'Rejected'>[] = [
  'Discovered',
  'Researched',
  'Contacted',
  'Meeting scheduled',
  'Negotiating',
  'Partnered',
];

export interface FunnelStageMetric {
  stage: Exclude<ProviderStatus, 'Rejected'>;
  currentCount: number;
  reachedCount: number;
  stepConversionPct: number | null;
}

export interface HospitalFunnelSummary {
  stages: FunnelStageMetric[];
  totalProviders: number;
  activeProviders: number;
  rejectedCount: number;
  partneredCount: number;
  contactedPlusCount: number;
  overallConversionPct: number | null;
}

export function buildHospitalPartnershipFunnel(
  providers: Pick<ProviderProfile, 'partnershipStatus'>[]
): HospitalFunnelSummary {
  const counts: Record<string, number> = {};
  let rejectedCount = 0;

  for (const p of providers) {
    if (p.partnershipStatus === 'Rejected') {
      rejectedCount += 1;
    } else {
      counts[p.partnershipStatus] = (counts[p.partnershipStatus] || 0) + 1;
    }
  }

  const activeProviders = providers.length - rejectedCount;
  const stages: FunnelStageMetric[] = FUNNEL_STAGE_ORDER.map((stage, idx) => {
    const currentCount = counts[stage] || 0;
    let reachedCount = 0;
    for (let j = idx; j < FUNNEL_STAGE_ORDER.length; j += 1) {
      reachedCount += counts[FUNNEL_STAGE_ORDER[j]] || 0;
    }
    return { stage, currentCount, reachedCount, stepConversionPct: null };
  });

  for (let i = 1; i < stages.length; i += 1) {
    const prev = stages[i - 1].reachedCount;
    stages[i].stepConversionPct = prev > 0 ? Math.round((stages[i].reachedCount / prev) * 1000) / 10 : null;
  }

  const partneredCount = counts.Partnered || 0;
  const contactedPlusCount = stages[2].reachedCount; // Contacted or further
  const overallConversionPct =
    activeProviders > 0 ? Math.round((partneredCount / activeProviders) * 1000) / 10 : null;

  return {
    stages,
    totalProviders: providers.length,
    activeProviders,
    rejectedCount,
    partneredCount,
    contactedPlusCount,
    overallConversionPct,
  };
}

export interface FollowUpItem {
  provider: ProviderProfile;
  daysDelta: number | null;
}

export interface FollowUpGroups {
  overdue: FollowUpItem[];
  thisWeek: FollowUpItem[];
  next30Days: FollowUpItem[];
  later: FollowUpItem[];
  unscheduled: FollowUpItem[];
}

export function groupHospitalFollowUps(
  providers: ProviderProfile[],
  todayIso: string = todayIsoUtc()
): FollowUpGroups {
  const todayMs = parseUtcDateMs(todayIso);
  const groups: FollowUpGroups = {
    overdue: [],
    thisWeek: [],
    next30Days: [],
    later: [],
    unscheduled: [],
  };

  for (const provider of providers) {
    if (provider.partnershipStatus === 'Rejected') continue;
    const rawDate = provider.followUpDate?.trim() || '';
    const dateMs = rawDate ? parseUtcDateMs(rawDate) : null;

    if (todayMs === null || dateMs === null) {
      groups.unscheduled.push({ provider, daysDelta: null });
      continue;
    }
    const daysDelta = Math.floor((dateMs - todayMs) / 86400000);
    if (daysDelta < 0) {
      groups.overdue.push({ provider, daysDelta });
    } else if (daysDelta <= 7) {
      groups.thisWeek.push({ provider, daysDelta });
    } else if (daysDelta <= 30) {
      groups.next30Days.push({ provider, daysDelta });
    } else {
      groups.later.push({ provider, daysDelta });
    }
  }

  const byDateAsc = (a: FollowUpItem, b: FollowUpItem) => {
    if (a.daysDelta !== null && b.daysDelta !== null && a.daysDelta !== b.daysDelta) {
      return a.daysDelta - b.daysDelta;
    }
    return a.provider.name.localeCompare(b.provider.name);
  };

  groups.overdue.sort(byDateAsc);
  groups.thisWeek.sort(byDateAsc);
  groups.next30Days.sort(byDateAsc);
  groups.later.sort(byDateAsc);
  groups.unscheduled.sort((a, b) => a.provider.name.localeCompare(b.provider.name));

  return groups;
}
