import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'founder_1' | 'founder_2' | 'co_founder' | 'researcher' | 'investor' | 'pending';
export type AccountStatus = 'active' | 'deactivated';
export type ScenarioKey = 'conservative' | 'base' | 'optimistic';
export type ConfidenceRating = 'Low' | 'Medium' | 'High';
export type ResearchReviewStatus =
  | 'Not started'
  | 'In progress'
  | 'Awaiting evidence'
  | 'Under review'
  | 'Validated'
  | 'Rejected';
export type ProviderStatus =
  | 'Discovered'
  | 'Researched'
  | 'Contacted'
  | 'Meeting scheduled'
  | 'Negotiating'
  | 'Partnered'
  | 'Rejected';
export type AgentKey = 'investor' | 'customer' | 'hospital_partner' | 'competitor' | 'financial_risk';
export type AccessScope = 'team' | 'founders' | 'investor';
export type DocumentReviewStatus = 'Draft' | 'Under review' | 'Approved' | 'Archived';
export type TaskPriority = 'Low' | 'Medium' | 'High';
export type TaskStatus = 'Todo' | 'In Progress' | 'In Review' | 'Done';
export type CommentTargetType = 'research' | 'document' | 'competitor' | 'provider' | 'agent' | 'task';
export type RiskVerificationStatus = 'Unverified' | 'Under legal review' | 'Verified with source';

export type NavPageId =
  | 'hub'
  | 'value_chain'
  | 'dashboard'
  | 'research'
  | 'agents'
  | 'competitors'
  | 'market'
  | 'providers'
  | 'financials'
  | 'weekly'
  | 'documents'
  | 'forms'
  | 'tasks'
  | 'investor'
  | 'risk'
  | 'activity'
  | 'team'
  | 'settings';

export interface RiskEvaluationResult {
  likelihoodProbability: number;
  likelihoodConfidence: number;
  ethicalDangerProbability: number;
  ethicalDangerConfidence: number;
  impactRubricScore: number;
  impactMaxScore: number;
  impactTopLabel: string;
  model: string;
}

export interface SemanticSearchResultItem {
  id: string;
  kind: 'research' | 'competitor' | 'provider' | 'risk' | 'document';
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  pageId: NavPageId;
  meta?: string;
}

export interface DecisionEvaluationResult {
  hasCitation: { probability: number; confidence: number };
  isPhiFree: { probability: number; confidence: number };
  isInvestorReady: { probability: number; confidence: number };
  suggestedCategory: {
    key: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  evidenceQuality: {
    score: number;
    maxScore: number;
    normalized: number;
    confidence: number;
    topLabel: string;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
  model: string;
}

export interface GroundedSourceResult {
  summary: string;
  sources: Array<{ url: string; title?: string }>;
}

export interface InvestorVisibility {
  showDashboard: boolean;
  showFinancials: boolean;
  showResearch: boolean;
  showCompetitors: boolean;
  showRiskRegister: boolean;
  showAgentAnalyses: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  targetMarkets?: string;
  investorVisibility: InvestorVisibility;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: AccountStatus;
  responsibilities?: string;
  joinedAt?: Timestamp;
  lastLoginAt?: Timestamp;
}

export interface TeamMember {
  uid: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  responsibilities?: string;
  photoURL?: string;
  joinedAt?: Timestamp;
  lastLoginAt?: Timestamp;
}

export interface TeamInvite {
  id: string;
  email: string;
  role: Exclude<UserRole, 'pending'>;
  responsibilities?: string;
  status: 'invited' | 'accepted' | 'revoked';
  invitedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FinancialAssumptionInput {
  qualifiedLeadsPerMonth: number;
  bookingConversionPct: number;
  treatmentCompletionPct: number;
  coordinationFeeUsd: number;
  directVariableCostUsd: number;
  marketingCostPerLeadUsd: number;
  fixedOverheadPerMonthUsd: number;
}

export interface FinancialAssumption extends FinancialAssumptionInput {
  id: ScenarioKey;
  projectId: string;
  scenario: ScenarioKey;
  notes?: string;
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface WeeklyMetric {
  id: string;
  projectId: string;
  reportingWeek: string;
  country?: string;
  treatmentCategory?: string;
  newEnquiries: number;
  qualifiedLeads: number;
  providerQuotesRequested: number;
  bookingsConfirmed: number;
  treatmentsCompleted: number;
  actualRevenueUsd: number;
  marketingSpendUsd: number;
  notes?: string;
  createdBy: string;
  updatedBy: string;
  updatedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ResearchEntry {
  id: string;
  projectId: string;
  title: string;
  category: string;
  country: string;
  description?: string;
  findings?: string;
  sourceUrl?: string;
  sourcePublicationDate?: string;
  retrievalDate?: string;
  evidenceType?: string;
  confidenceRating: ConfidenceRating;
  researcherUid: string;
  researcherName: string;
  reviewStatus: ResearchReviewStatus;
  supportingDocIds?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ResearchSource {
  id: string;
  projectId: string;
  title: string;
  sourceUrl: string;
  publisher?: string;
  retrievalDate?: string;
  extractedContent?: string;
  category: string;
  citation?: string;
  confidenceRating: ConfidenceRating;
  verificationStatus: 'Pending' | 'Approved' | 'Rejected';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CompetitorProfile {
  id: string;
  projectId: string;
  companyName: string;
  website?: string;
  headquarters?: string;
  targetMarkets?: string;
  services?: string;
  businessModel?: string;
  hospitalNetwork?: string;
  estimatedPricing?: string;
  publicFunding?: string;
  publicRevenue?: string;
  marketingChannels?: string;
  strengths?: string;
  weaknesses?: string;
  sourceCitations?: string;
  lastResearchDate?: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ProviderProfile {
  id: string;
  projectId: string;
  name: string;
  city: string;
  specialties?: string;
  website?: string;
  publishedContact?: string;
  partnershipContact?: string;
  partnershipStatus: ProviderStatus;
  pricingInfo?: string;
  leadAcceptanceProcess?: string;
  partnershipModel?: string;
  assignedMemberUid?: string;
  assignedMemberName?: string;
  source?: string;
  followUpDate?: string;
  internalNotes?: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DocumentRecord {
  id: string;
  projectId: string;
  fileName: string;
  storagePath: string;
  downloadUrl: string;
  contentType: string;
  sizeBytes: number;
  category: string;
  description?: string;
  uploadedBy: string;
  uploadedByName: string;
  version: number;
  relatedResearchId?: string;
  accessScope: AccessScope;
  reviewStatus: DocumentReviewStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TaskItem {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  assigneeUid?: string;
  assigneeName?: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommentRecord {
  id: string;
  projectId: string;
  targetType: CommentTargetType;
  targetId: string;
  body: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  createdAt?: Timestamp;
}

export interface NotificationRecord {
  id: string;
  projectId: string;
  recipientUid: string;
  message: string;
  actorName: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface ActivityLog {
  id: string;
  projectId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  recordType: string;
  recordName: string;
  previousValue?: string;
  newValue?: string;
  createdAt?: Timestamp;
}

export interface AgentAnalysis {
  id: string;
  projectId: string;
  agentKey: AgentKey;
  agentTitle: string;
  promptContext?: string;
  findings: string;
  evidenceAndCitations: string;
  assumptions: string;
  risks: string;
  recommendation: string;
  founderQuestions: string;
  founderChallengeNotes?: string;
  reviewStatus: 'Draft' | 'Challenged' | 'Approved' | 'Rejected';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InvestorReport {
  id: string;
  projectId: string;
  title: string;
  summary?: string;
  problemStatement?: string;
  marketOpportunity?: string;
  competitiveLandscape?: string;
  businessModel?: string;
  capitalRequirements?: string;
  outstandingQuestions?: string;
  published: boolean;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RiskEntry {
  id: string;
  projectId: string;
  domain: string;
  country: string;
  title: string;
  description?: string;
  likelihood: 'Low' | 'Medium' | 'High';
  impact: 'Low' | 'Medium' | 'High';
  mitigationPlan?: string;
  sourceCitation?: string;
  verificationStatus: RiskVerificationStatus;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ValueChainStateDoc {
  id: string; // corridorId
  projectId: string;
  corridorId: string;
  overrides: Record<string, number>;
  locked: boolean;
  lockedBy?: string;
  lockedByName?: string;
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export type StepApprovalStatus =
  | 'unassigned'
  | 'in_progress'
  | 'submitted'
  | 'approved'
  | 'revisions_requested';

export interface StepWorkflowDoc {
  id: string; // step-1 .. step-5
  projectId: string;
  stepId: string;
  ownerUid?: string;
  ownerName?: string;
  dueDate?: string; // YYYY-MM-DD
  approvalStatus: StepApprovalStatus;
  submissionNote?: string;
  founderFeedback?: string;
  submittedBy?: string;
  submittedByName?: string;
  approvedBy?: string;
  approvedByName?: string;
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface HospitalScorecardConfigDoc {
  id: 'hospital_scorecards';
  projectId: string;
  configType: 'hospital_scorecards';
  payloadJson: string; // JSON-serialized Record<providerId, HospitalScorecardRatings>
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface MarketMatrixConfigDoc {
  id: 'market_matrix';
  projectId: string;
  configType: 'market_matrix';
  payloadJson: string; // JSON-serialized MarketMatrixEntryInput[]
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface HospitalSlasConfigDoc {
  id: 'hospital_slas';
  projectId: string;
  configType: 'hospital_slas';
  payloadJson: string; // JSON-serialized Record<providerId, HospitalSlaRecord>
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface PilotGatesConfigDoc {
  id: 'pilot_gates';
  projectId: string;
  configType: 'pilot_gates';
  payloadJson: string; // JSON-serialized Record<gateId, boolean>
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface ComplianceChecksConfigDoc {
  id: 'compliance_checks';
  projectId: string;
  configType: 'compliance_checks';
  payloadJson: string; // JSON-serialized Record<checkId, boolean>
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface DocExpiryRecord {
  expiryDate: string; // YYYY-MM-DD
  noticeDays?: number; // default 30
  renewalNote?: string;
}

export interface DocExpiriesConfigDoc {
  id: 'doc_expiries';
  projectId: string;
  configType: 'doc_expiries';
  payloadJson: string; // JSON-serialized Record<docId, DocExpiryRecord>
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export interface CustomFormsConfigDoc {
  id: 'custom_forms';
  projectId: string;
  configType: 'custom_forms';
  payloadJson: string; // JSON-serialized CustomFormTemplate[]
  updatedBy: string;
  updatedByName: string;
  updatedAt?: Timestamp;
}

export type WorkspaceConfigDoc =
  | HospitalScorecardConfigDoc
  | MarketMatrixConfigDoc
  | HospitalSlasConfigDoc
  | PilotGatesConfigDoc
  | ComplianceChecksConfigDoc
  | DocExpiriesConfigDoc
  | CustomFormsConfigDoc;


