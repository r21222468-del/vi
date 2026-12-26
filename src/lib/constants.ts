import type { AgentKey, ProviderStatus, ResearchReviewStatus, UserRole } from '../types/models';

export const DEFAULT_PROJECT_ID = 'medtravel-main';
export const BOOTSTRAP_ADMIN_EMAIL = 'r21222468@gmail.com';

export const ROLE_LABELS: Record<UserRole, string> = {
  founder_1: 'Founder 1 (Admin)',
  founder_2: 'Founder 2',
  co_founder: 'Co-founder',
  researcher: 'Researcher',
  investor: 'Investor (Read-only)',
  pending: 'Pending Approval',
};

export const RESEARCH_CATEGORIES = [
  'A. US & International Market Demand',
  'B. Medical Tourism Trends',
  "C. India's Cost Advantage",
  'D. Customer Pain Points',
  'E. Customer Acquisition Opportunities',
  'F. Trust & Credibility Barriers',
  'G. Regulatory Requirements',
  'H. Hospital & Clinic Partnerships',
  'I. Competitor Research',
  'J. Business Model Validation',
] as const;

export const RESEARCH_STATUSES: ResearchReviewStatus[] = [
  'Not started',
  'In progress',
  'Awaiting evidence',
  'Under review',
  'Validated',
  'Rejected',
];

export const TARGET_COUNTRIES = [
  'All Markets',
  'United States',
  'United Kingdom',
  'Germany / Europe',
  'UAE / Middle East',
  'Canada',
  'Australia',
  'Africa / Global',
] as const;

export const TREATMENT_CATEGORIES = [
  'All Specialties',
  'Orthopedics & Joint Replacement',
  'Cardiology & Cardiac Surgery',
  'Dental & Cosmetic',
  'Oncology',
  'Fertility & IVF',
  'Ophthalmology',
  'Bariatric Surgery',
  'Neurology & Spine',
] as const;

export const EVIDENCE_TYPES = [
  'Government / Official Publication',
  'Peer-reviewed Journal',
  'Industry Report',
  'Primary Interview',
  'Provider Published Pricing',
  'Company Filing / Disclosure',
  'Web Extraction (Unverified)',
] as const;

export const PROVIDER_STATUSES: ProviderStatus[] = [
  'Discovered',
  'Researched',
  'Contacted',
  'Meeting scheduled',
  'Negotiating',
  'Partnered',
  'Rejected',
];

export const DOCUMENT_CATEGORIES = [
  'PDF Report',
  'Financial Model (Excel)',
  'Word Document',
  'Market Research',
  'Competitor Report',
  'Hospital Proposal',
  'Pricing Document',
  'Meeting Notes',
  'Pitch Deck',
  'Legal & Regulatory',
] as const;

export const RISK_DOMAINS = [
  'Regulatory uncertainty',
  'Cross-border healthcare requirements',
  'Advertising restrictions',
  'Medical liability',
  'Patient privacy',
  'Data protection',
  'Hospital credential verification',
  'Patient trust',
  'Refund and cancellation policies',
  'Travel and treatment coordination risks',
] as const;

export const INITIAL_COMPETITOR_TARGETS = [
  { companyName: 'Vaidam Health', website: 'https://www.vaidam.com', headquarters: 'Not verified yet' },
  { companyName: 'Medical Tourism Corporation', website: 'https://www.medicaltourismco.com', headquarters: 'Not verified yet' },
  { companyName: 'Bookimed', website: 'https://us-uk.bookimed.com', headquarters: 'Not verified yet' },
  { companyName: 'PlacidWay', website: 'https://www.placidway.com', headquarters: 'Not verified yet' },
  { companyName: 'MediGence', website: 'https://medigence.com', headquarters: 'Not verified yet' },
] as const;

export const FIVE_AGENTS: Array<{ key: AgentKey; title: string; subtitle: string; focusAreas: string[] }> = [
  {
    key: 'investor',
    title: 'Investor Perspective',
    subtitle: 'Analytical lens evaluating venture viability, unit economics, and capital risk.',
    focusAreas: ['Market size', 'Revenue potential', 'Unit economics', 'Scalability', 'Moat', 'Capital & exit'],
  },
  {
    key: 'customer',
    title: 'Customer & Problem Analyst',
    subtitle: 'Analytical lens examining international patient decision barriers and willingness to pay.',
    focusAreas: ['Travel motivation', 'Objections', 'Trust concerns', 'Willingness to pay', 'Alternatives', 'Acquisition friction'],
  },
  {
    key: 'hospital_partner',
    title: 'Hospital & Provider Partner',
    subtitle: 'Analytical lens assessing Indian hospital adoption, lead quality, and referral economics.',
    focusAreas: ['Hospital willingness', 'Doctor buy-in', 'Lead quality', 'Partnership model', 'Operations', 'Provider CAC'],
  },
  {
    key: 'competitor',
    title: 'Competitor Intelligence Analyst',
    subtitle: 'Analytical lens comparing existing India-focused and global medical tourism platforms.',
    focusAreas: ['Existing platforms', 'Services', 'Business models', 'Geography', 'Public disclosures', 'Weaknesses'],
  },
  {
    key: 'financial_risk',
    title: 'Financial & Risk Analyst',
    subtitle: 'Analytical lens stress-testing margins, break-even thresholds, cash needs, and legal risk.',
    focusAreas: ['Revenue scenarios', 'Acquisition cost', 'Gross & contribution margin', 'Break-even', 'Cash needs', 'Compliance risks'],
  },
];

export const DEFAULT_INVESTOR_VISIBILITY = {
  showDashboard: true,
  showFinancials: true,
  showResearch: true,
  showCompetitors: true,
  showRiskRegister: true,
  showAgentAnalyses: true,
};
