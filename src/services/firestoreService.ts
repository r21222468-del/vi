import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_INVESTOR_VISIBILITY,
  DEFAULT_PROJECT_ID,
} from '../lib/constants';
import { auth, db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import type {
  AccessScope,
  AccountStatus,
  AgentAnalysis,
  CommentRecord,
  CommentTargetType,
  CompetitorProfile,
  DocumentRecord,
  DocumentReviewStatus,
  FinancialAssumption,
  FinancialAssumptionInput,
  InvestorReport,
  InvestorVisibility,
  ProviderProfile,
  ResearchEntry,
  ResearchSource,
  RiskEntry,
  ScenarioKey,
  TaskItem,
  TeamMember,
  UserProfile,
  UserRole,
  WeeklyMetric,
} from '../types/models';

export const PROJECT_ID = DEFAULT_PROJECT_ID;

function projCol(name: string) {
  return collection(db, 'projects', PROJECT_ID, name);
}

function projDoc(name: string, id: string) {
  return doc(db, 'projects', PROJECT_ID, name, id);
}

export function makeSafeId(prefix = 'rec'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export async function logActivity(params: {
  actor: TeamMember;
  action: string;
  recordType: string;
  recordName: string;
  previousValue?: string;
  newValue?: string;
}): Promise<void> {
  if (!auth.currentUser) return;
  const id = makeSafeId('log');
  const path = `projects/${PROJECT_ID}/activityLogs/${id}`;
  try {
    await setDoc(projDoc('activityLogs', id), {
      projectId: PROJECT_ID,
      actorUid: auth.currentUser.uid,
      actorName: params.actor.displayName.slice(0, 120),
      actorRole: params.actor.role,
      action: params.action.slice(0, 120),
      recordType: params.recordType.slice(0, 60),
      recordName: params.recordName.slice(0, 200),
      ...(params.previousValue !== undefined ? { previousValue: params.previousValue.slice(0, 1000) } : {}),
      ...(params.newValue !== undefined ? { newValue: params.newValue.slice(0, 1000) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function ensureUserAndWorkspace(): Promise<{
  profile: UserProfile;
  member: TeamMember;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Not authenticated.');

  const isBootstrap = fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && fbUser.emailVerified;
  const userRef = doc(db, 'users', fbUser.uid);
  const memberRef = doc(db, 'teamMembers', fbUser.uid);
  const displayName = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Team Member').slice(0, 120);
  const email = (fbUser.email || '').slice(0, 254);
  const photoURL = (fbUser.photoURL || '').slice(0, 500);

  let profile: UserProfile | null = null;
  let member: TeamMember | null = null;

  try {
    const [uSnap, mSnap] = await Promise.all([getDoc(userRef), getDoc(memberRef)]);
    if (uSnap.exists()) {
      profile = uSnap.data() as UserProfile;
      await updateDoc(userRef, { lastLoginAt: serverTimestamp() });
    } else {
      const role: UserRole = isBootstrap ? 'founder_1' : 'pending';
      const payload = {
        uid: fbUser.uid,
        email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        role,
        status: 'active' as AccountStatus,
        responsibilities: isBootstrap ? 'Workspace administrator and lead validation founder' : 'Awaiting founder role assignment',
        joinedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      profile = {
        uid: fbUser.uid,
        email,
        displayName,
        photoURL,
        role,
        status: 'active',
        responsibilities: payload.responsibilities,
      };
    }

    if (mSnap.exists()) {
      member = mSnap.data() as TeamMember;
      await updateDoc(memberRef, { lastLoginAt: serverTimestamp() });
    } else {
      const role: UserRole = isBootstrap ? 'founder_1' : 'pending';
      const mPayload = {
        uid: fbUser.uid,
        displayName,
        role,
        status: 'active' as AccountStatus,
        responsibilities: isBootstrap ? 'Workspace administrator and lead validation founder' : 'Awaiting founder role assignment',
        ...(photoURL ? { photoURL } : {}),
        joinedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      };
      await setDoc(memberRef, mPayload);
      member = {
        uid: fbUser.uid,
        displayName,
        role,
        status: 'active',
        responsibilities: mPayload.responsibilities,
        photoURL,
      };
    }

    // Bootstrap workspace root project document if Founder 1
    if (isBootstrap || member.role === 'founder_1') {
      const projectRef = doc(db, 'projects', PROJECT_ID);
      const pSnap = await getDoc(projectRef);
      if (!pSnap.exists()) {
        await setDoc(projectRef, {
          name: 'MedTravel Intelligence',
          description: 'Validation workspace for cross-border medical tourism connecting international patients with Indian healthcare providers.',
          ownerId: fbUser.uid,
          targetMarkets: 'United States, United Kingdom, Europe, Middle East',
          investorVisibility: DEFAULT_INVESTOR_VISIBILITY,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    return { profile, member };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${fbUser.uid}`);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: { displayName: string; responsibilities: string }
): Promise<void> {
  const cleanName = updates.displayName.trim().slice(0, 120);
  const cleanResp = updates.responsibilities.trim().slice(0, 400);
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      responsibilities: cleanResp,
      lastLoginAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'teamMembers', uid), {
      displayName: cleanName,
      responsibilities: cleanResp,
      lastLoginAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateMemberRoleAdmin(params: {
  actor: TeamMember;
  targetUid: string;
  targetName: string;
  role: UserRole;
  status: AccountStatus;
  responsibilities: string;
}): Promise<void> {
  const cleanResp = params.responsibilities.trim().slice(0, 400);
  try {
    await updateDoc(doc(db, 'teamMembers', params.targetUid), {
      role: params.role,
      status: params.status,
      responsibilities: cleanResp,
      lastLoginAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', params.targetUid), {
      role: params.role,
      status: params.status,
      responsibilities: cleanResp,
      lastLoginAt: serverTimestamp(),
    });
    await logActivity({
      actor: params.actor,
      action: `Updated member role to ${params.role} (${params.status})`,
      recordType: 'teamMembers',
      recordName: params.targetName,
      newValue: `${params.role} / ${params.status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `teamMembers/${params.targetUid}`);
  }
}

export async function createTeamInvite(params: {
  actor: TeamMember;
  email: string;
  role: Exclude<UserRole, 'pending'>;
  responsibilities: string;
}): Promise<void> {
  const id = makeSafeId('inv');
  const path = `invites/${id}`;
  try {
    await setDoc(doc(db, 'invites', id), {
      email: params.email.trim().toLowerCase().slice(0, 254),
      role: params.role,
      responsibilities: params.responsibilities.trim().slice(0, 400),
      status: 'invited',
      invitedBy: params.actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: params.actor,
      action: 'Invited team member',
      recordType: 'invites',
      recordName: params.email.trim().toLowerCase(),
      newValue: params.role,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeInvite(actor: TeamMember, inviteId: string, email: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor,
      action: 'Revoked invitation',
      recordType: 'invites',
      recordName: email,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invites/${inviteId}`);
  }
}

export async function saveInvestorVisibility(
  actor: TeamMember,
  investorVisibility: InvestorVisibility,
  targetMarkets?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'projects', PROJECT_ID), {
      investorVisibility,
      ...(targetMarkets !== undefined ? { targetMarkets: targetMarkets.slice(0, 300) } : {}),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor,
      action: 'Updated investor visibility settings',
      recordType: 'projects',
      recordName: PROJECT_ID,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${PROJECT_ID}`);
  }
}

export async function saveFinancialScenario(params: {
  actor: TeamMember;
  scenario: ScenarioKey;
  values: FinancialAssumptionInput;
  notes: string;
  previous?: FinancialAssumption | null;
}): Promise<void> {
  const refDoc = projDoc('financialAssumptions', params.scenario);
  const path = `projects/${PROJECT_ID}/financialAssumptions/${params.scenario}`;
  const payload = {
    projectId: PROJECT_ID,
    scenario: params.scenario,
    qualifiedLeadsPerMonth: Math.max(0, Number(params.values.qualifiedLeadsPerMonth) || 0),
    bookingConversionPct: Math.min(100, Math.max(0, Number(params.values.bookingConversionPct) || 0)),
    treatmentCompletionPct: Math.min(100, Math.max(0, Number(params.values.treatmentCompletionPct) || 0)),
    coordinationFeeUsd: Math.max(0, Number(params.values.coordinationFeeUsd) || 0),
    directVariableCostUsd: Math.max(0, Number(params.values.directVariableCostUsd) || 0),
    marketingCostPerLeadUsd: Math.max(0, Number(params.values.marketingCostPerLeadUsd) || 0),
    fixedOverheadPerMonthUsd: Math.max(0, Number(params.values.fixedOverheadPerMonthUsd) || 0),
    notes: params.notes.slice(0, 1000),
    updatedBy: params.actor.uid,
    updatedByName: params.actor.displayName.slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  try {
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      await updateDoc(refDoc, {
        qualifiedLeadsPerMonth: payload.qualifiedLeadsPerMonth,
        bookingConversionPct: payload.bookingConversionPct,
        treatmentCompletionPct: payload.treatmentCompletionPct,
        coordinationFeeUsd: payload.coordinationFeeUsd,
        directVariableCostUsd: payload.directVariableCostUsd,
        marketingCostPerLeadUsd: payload.marketingCostPerLeadUsd,
        fixedOverheadPerMonthUsd: payload.fixedOverheadPerMonthUsd,
        notes: payload.notes,
        updatedBy: payload.updatedBy,
        updatedByName: payload.updatedByName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, payload);
    }

    const prevStr = params.previous
      ? `Leads ${params.previous.qualifiedLeadsPerMonth}, Conv ${params.previous.bookingConversionPct}%, Fee $${params.previous.coordinationFeeUsd}`
      : 'None';
    const nextStr = `Leads ${payload.qualifiedLeadsPerMonth}, Conv ${payload.bookingConversionPct}%, Fee $${payload.coordinationFeeUsd}`;

    await logActivity({
      actor: params.actor,
      action: params.previous ? `Updated ${params.scenario} financial assumptions` : `Created ${params.scenario} financial assumptions`,
      recordType: 'financialAssumptions',
      recordName: params.scenario,
      previousValue: prevStr,
      newValue: nextStr,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveWeeklyMetricRecord(params: {
  actor: TeamMember;
  data: {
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
  };
  isUpdateConfirmed: boolean;
  existing?: WeeklyMetric | null;
}): Promise<void> {
  const weekId = params.data.reportingWeek;
  const refDoc = projDoc('weeklyMetrics', weekId);
  const path = `projects/${PROJECT_ID}/weeklyMetrics/${weekId}`;
  try {
    const snap = await getDoc(refDoc);
    if (snap.exists() && !params.isUpdateConfirmed) {
      throw new Error(`DUPLICATE_WEEK:${weekId}`);
    }
    const common = {
      country: params.data.country.slice(0, 80),
      treatmentCategory: params.data.treatmentCategory.slice(0, 80),
      newEnquiries: Math.max(0, Number(params.data.newEnquiries) || 0),
      qualifiedLeads: Math.max(0, Number(params.data.qualifiedLeads) || 0),
      providerQuotesRequested: Math.max(0, Number(params.data.providerQuotesRequested) || 0),
      bookingsConfirmed: Math.max(0, Number(params.data.bookingsConfirmed) || 0),
      treatmentsCompleted: Math.max(0, Number(params.data.treatmentsCompleted) || 0),
      actualRevenueUsd: Math.max(0, Number(params.data.actualRevenueUsd) || 0),
      marketingSpendUsd: Math.max(0, Number(params.data.marketingSpendUsd) || 0),
      notes: params.data.notes.slice(0, 2000),
      updatedBy: params.actor.uid,
      updatedByName: params.actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(refDoc, common);
    } else {
      await setDoc(refDoc, {
        projectId: PROJECT_ID,
        reportingWeek: weekId,
        ...common,
        createdBy: params.actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor: params.actor,
      action: snap.exists() ? `Edited weekly metrics (${weekId})` : `Logged weekly metrics (${weekId})`,
      recordType: 'weeklyMetrics',
      recordName: weekId,
      previousValue: params.existing ? `Rev $${params.existing.actualRevenueUsd}, Leads ${params.existing.qualifiedLeads}` : '',
      newValue: `Rev $${common.actualRevenueUsd}, Leads ${common.qualifiedLeads}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DUPLICATE_WEEK:')) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveResearchEntry(
  actor: TeamMember,
  entry: Omit<ResearchEntry, 'id' | 'projectId' | 'researcherUid' | 'researcherName' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('res');
  const refDoc = projDoc('researchEntries', id);
  try {
    if (existingId) {
      await updateDoc(refDoc, {
        title: entry.title.trim().slice(0, 200),
        category: entry.category.slice(0, 80),
        country: entry.country.slice(0, 80),
        description: (entry.description || '').slice(0, 2000),
        findings: (entry.findings || '').slice(0, 6000),
        sourceUrl: (entry.sourceUrl || '').slice(0, 500),
        sourcePublicationDate: (entry.sourcePublicationDate || '').slice(0, 40),
        retrievalDate: (entry.retrievalDate || '').slice(0, 40),
        evidenceType: (entry.evidenceType || '').slice(0, 60),
        confidenceRating: entry.confidenceRating,
        reviewStatus: entry.reviewStatus,
        supportingDocIds: (entry.supportingDocIds || []).slice(0, 10),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        projectId: PROJECT_ID,
        title: entry.title.trim().slice(0, 200),
        category: entry.category.slice(0, 80),
        country: entry.country.slice(0, 80),
        description: (entry.description || '').slice(0, 2000),
        findings: (entry.findings || '').slice(0, 6000),
        sourceUrl: (entry.sourceUrl || '').slice(0, 500),
        sourcePublicationDate: (entry.sourcePublicationDate || '').slice(0, 40),
        retrievalDate: (entry.retrievalDate || new Date().toISOString().slice(0, 10)).slice(0, 40),
        evidenceType: (entry.evidenceType || '').slice(0, 60),
        confidenceRating: entry.confidenceRating,
        researcherUid: actor.uid,
        researcherName: actor.displayName.slice(0, 120),
        reviewStatus: entry.reviewStatus,
        supportingDocIds: (entry.supportingDocIds || []).slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor,
      action: existingId ? 'Updated research entry' : 'Added research entry',
      recordType: 'researchEntries',
      recordName: entry.title,
      newValue: entry.reviewStatus,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/researchEntries/${id}`);
  }
}

export async function deleteProjectDoc(actor: TeamMember, collectionName: string, id: string, name: string): Promise<void> {
  try {
    await deleteDoc(projDoc(collectionName, id));
    await logActivity({ actor, action: `Deleted ${collectionName} record`, recordType: collectionName, recordName: name });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${PROJECT_ID}/${collectionName}/${id}`);
  }
}

export async function saveResearchSource(
  actor: TeamMember,
  item: {
    title: string;
    sourceUrl: string;
    publisher?: string;
    extractedContent?: string;
    category: string;
    citation?: string;
    confidenceRating: 'Low' | 'Medium' | 'High';
  }
): Promise<string> {
  const id = makeSafeId('src');
  try {
    await setDoc(projDoc('researchSources', id), {
      projectId: PROJECT_ID,
      title: item.title.slice(0, 240),
      sourceUrl: item.sourceUrl.slice(0, 500),
      publisher: (item.publisher || '').slice(0, 160),
      retrievalDate: new Date().toISOString().slice(0, 10),
      extractedContent: (item.extractedContent || '').slice(0, 8000),
      category: item.category.slice(0, 80),
      citation: (item.citation || `${item.publisher || 'Web source'} (${new Date().toISOString().slice(0, 10)})`).slice(0, 600),
      confidenceRating: item.confidenceRating,
      verificationStatus: 'Pending',
      createdBy: actor.uid,
      createdByName: actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({ actor, action: 'Queued extracted source', recordType: 'researchSources', recordName: item.title });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${PROJECT_ID}/researchSources/${id}`);
  }
}

export async function reviewResearchSource(
  actor: TeamMember,
  source: ResearchSource,
  decision: 'Approved' | 'Rejected'
): Promise<void> {
  try {
    await updateDoc(projDoc('researchSources', source.id), {
      verificationStatus: decision,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'Approved') {
      await saveResearchEntry(actor, {
        title: source.title,
        category: source.category,
        country: 'All Markets',
        description: `Promoted from extraction queue. Publisher: ${source.publisher || 'Not specified'}`,
        findings: source.extractedContent || '',
        sourceUrl: source.sourceUrl,
        sourcePublicationDate: '',
        retrievalDate: source.retrievalDate || new Date().toISOString().slice(0, 10),
        evidenceType: 'Web Extraction (Unverified)',
        confidenceRating: source.confidenceRating,
        reviewStatus: 'Under review',
        supportingDocIds: [],
      });
    }
    await logActivity({
      actor,
      action: `${decision} queued research source`,
      recordType: 'researchSources',
      recordName: source.title,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${PROJECT_ID}/researchSources/${source.id}`);
  }
}

export async function saveCompetitorProfile(
  actor: TeamMember,
  comp: Omit<CompetitorProfile, 'id' | 'projectId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('cmp');
  const fields = {
    companyName: comp.companyName.trim().slice(0, 160),
    website: (comp.website || '').slice(0, 300),
    headquarters: (comp.headquarters || 'Not publicly disclosed').slice(0, 160),
    targetMarkets: (comp.targetMarkets || 'Not publicly disclosed').slice(0, 400),
    services: (comp.services || '').slice(0, 1000),
    businessModel: (comp.businessModel || 'Not publicly disclosed').slice(0, 500),
    hospitalNetwork: (comp.hospitalNetwork || 'Not publicly disclosed').slice(0, 400),
    estimatedPricing: (comp.estimatedPricing || 'Not publicly disclosed').slice(0, 400),
    publicFunding: (comp.publicFunding || 'Not publicly disclosed').slice(0, 400),
    publicRevenue: (comp.publicRevenue || 'Not publicly disclosed').slice(0, 400),
    marketingChannels: (comp.marketingChannels || '').slice(0, 400),
    strengths: (comp.strengths || '').slice(0, 1500),
    weaknesses: (comp.weaknesses || '').slice(0, 1500),
    sourceCitations: (comp.sourceCitations || '').slice(0, 2000),
    lastResearchDate: (comp.lastResearchDate || new Date().toISOString().slice(0, 10)).slice(0, 40),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(projDoc('competitorProfiles', id), fields);
    } else {
      await setDoc(projDoc('competitorProfiles', id), {
        projectId: PROJECT_ID,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor,
      action: existingId ? 'Updated competitor profile' : 'Added competitor profile',
      recordType: 'competitorProfiles',
      recordName: fields.companyName,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/competitorProfiles/${id}`);
  }
}

export async function saveProviderProfile(
  actor: TeamMember,
  provider: Omit<ProviderProfile, 'id' | 'projectId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('prv');
  const fields = {
    name: provider.name.trim().slice(0, 200),
    city: provider.city.trim().slice(0, 100),
    specialties: (provider.specialties || '').slice(0, 500),
    website: (provider.website || '').slice(0, 300),
    publishedContact: (provider.publishedContact || '').slice(0, 300),
    partnershipContact: (provider.partnershipContact || '').slice(0, 200),
    partnershipStatus: provider.partnershipStatus,
    pricingInfo: (provider.pricingInfo || '').slice(0, 600),
    leadAcceptanceProcess: (provider.leadAcceptanceProcess || '').slice(0, 600),
    partnershipModel: (provider.partnershipModel || '').slice(0, 300),
    assignedMemberUid: (provider.assignedMemberUid || actor.uid).slice(0, 128),
    assignedMemberName: (provider.assignedMemberName || actor.displayName).slice(0, 120),
    source: (provider.source || '').slice(0, 300),
    followUpDate: (provider.followUpDate || '').slice(0, 40),
    internalNotes: (provider.internalNotes || '').slice(0, 2500),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(projDoc('providerProfiles', id), fields);
    } else {
      await setDoc(projDoc('providerProfiles', id), {
        projectId: PROJECT_ID,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor,
      action: existingId ? 'Updated hospital/provider record' : 'Added a new hospital prospect',
      recordType: 'providerProfiles',
      recordName: fields.name,
      newValue: fields.partnershipStatus,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/providerProfiles/${id}`);
  }
}

export async function uploadDocumentFile(params: {
  actor: TeamMember;
  file: File;
  category: string;
  description: string;
  accessScope: AccessScope;
  relatedResearchId?: string;
}): Promise<string> {
  const maxBytes = 25 * 1024 * 1024;
  if (params.file.size > maxBytes) {
    throw new Error('File exceeds the 25 MB upload limit.');
  }
  const id = makeSafeId('doc');
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
  const storagePath = `projects/${PROJECT_ID}/documents/${id}/${safeName}`;
  const fileRef = ref(storage, storagePath);

  await uploadBytes(fileRef, params.file, { contentType: params.file.type || 'application/octet-stream' });
  const downloadUrl = await getDownloadURL(fileRef);

  try {
    await setDoc(projDoc('documents', id), {
      projectId: PROJECT_ID,
      fileName: params.file.name.slice(0, 260),
      storagePath,
      downloadUrl,
      contentType: (params.file.type || 'application/octet-stream').slice(0, 150),
      sizeBytes: params.file.size,
      category: params.category.slice(0, 80),
      description: params.description.slice(0, 1000),
      uploadedBy: params.actor.uid,
      uploadedByName: params.actor.displayName.slice(0, 120),
      version: 1,
      relatedResearchId: (params.relatedResearchId || '').slice(0, 128),
      accessScope: params.accessScope,
      reviewStatus: 'Draft' as DocumentReviewStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: params.actor,
      action: `Uploaded ${params.file.name}`,
      recordType: 'documents',
      recordName: params.file.name,
      newValue: `${params.category} (${params.accessScope})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${PROJECT_ID}/documents/${id}`);
  }
}

export async function updateDocumentMeta(
  actor: TeamMember,
  docRecord: DocumentRecord,
  updates: {
    category: string;
    description: string;
    version: number;
    accessScope: AccessScope;
    reviewStatus: DocumentReviewStatus;
  }
): Promise<void> {
  try {
    await updateDoc(projDoc('documents', docRecord.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor,
      action: 'Updated document metadata',
      recordType: 'documents',
      recordName: docRecord.fileName,
      newValue: `${updates.reviewStatus} · v${updates.version}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${PROJECT_ID}/documents/${docRecord.id}`);
  }
}

export async function deleteDocumentAndFile(actor: TeamMember, docRecord: DocumentRecord): Promise<void> {
  try {
    await deleteDoc(projDoc('documents', docRecord.id));
    try {
      await deleteObject(ref(storage, docRecord.storagePath));
    } catch {
      // Storage object may already have been removed
    }
    await logActivity({
      actor,
      action: 'Deleted document',
      recordType: 'documents',
      recordName: docRecord.fileName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${PROJECT_ID}/documents/${docRecord.id}`);
  }
}

export async function saveTaskItem(
  actor: TeamMember,
  task: Omit<TaskItem, 'id' | 'projectId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('tsk');
  const fields = {
    title: task.title.trim().slice(0, 200),
    description: (task.description || '').slice(0, 1500),
    assigneeUid: (task.assigneeUid || actor.uid).slice(0, 128),
    assigneeName: (task.assigneeName || actor.displayName).slice(0, 120),
    priority: task.priority,
    status: task.status,
    dueDate: (task.dueDate || '').slice(0, 40),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(projDoc('tasks', id), fields);
    } else {
      await setDoc(projDoc('tasks', id), {
        projectId: PROJECT_ID,
        ...fields,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor,
      action: existingId ? 'Updated task' : 'Created task',
      recordType: 'tasks',
      recordName: fields.title,
      newValue: fields.status,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/tasks/${id}`);
  }
}

export async function addComment(params: {
  actor: TeamMember;
  targetType: CommentTargetType;
  targetId: string;
  body: string;
}): Promise<void> {
  const id = makeSafeId('cmt');
  try {
    await setDoc(projDoc('comments', id), {
      projectId: PROJECT_ID,
      targetType: params.targetType,
      targetId: params.targetId,
      body: params.body.trim().slice(0, 2000),
      authorUid: params.actor.uid,
      authorName: params.actor.displayName.slice(0, 120),
      authorRole: params.actor.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${PROJECT_ID}/comments/${id}`);
  }
}

export async function fetchCommentsForTarget(targetType: CommentTargetType, targetId: string): Promise<CommentRecord[]> {
  try {
    const q = query(
      projCol('comments'),
      where('projectId', '==', PROJECT_ID),
      where('targetType', '==', targetType),
      where('targetId', '==', targetId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommentRecord, 'id'>) }))
      .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `projects/${PROJECT_ID}/comments`);
  }
}

export async function saveAgentAnalysis(
  actor: TeamMember,
  analysis: Omit<AgentAnalysis, 'id' | 'projectId' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('agt');
  try {
    await setDoc(projDoc('agentAnalyses', id), {
      projectId: PROJECT_ID,
      agentKey: analysis.agentKey,
      agentTitle: analysis.agentTitle.slice(0, 120),
      promptContext: (analysis.promptContext || '').slice(0, 3000),
      findings: analysis.findings.slice(0, 6000),
      evidenceAndCitations: analysis.evidenceAndCitations.slice(0, 4000),
      assumptions: analysis.assumptions.slice(0, 3000),
      risks: analysis.risks.slice(0, 3000),
      recommendation: analysis.recommendation.slice(0, 2500),
      founderQuestions: analysis.founderQuestions.slice(0, 3000),
      founderChallengeNotes: (analysis.founderChallengeNotes || '').slice(0, 2500),
      reviewStatus: analysis.reviewStatus,
      createdBy: actor.uid,
      createdByName: actor.displayName.slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor,
      action: `Ran ${analysis.agentTitle} analysis`,
      recordType: 'agentAnalyses',
      recordName: analysis.agentTitle,
      newValue: analysis.reviewStatus,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${PROJECT_ID}/agentAnalyses/${id}`);
  }
}

export async function reviewAgentAnalysis(
  actor: TeamMember,
  analysis: AgentAnalysis,
  reviewStatus: 'Draft' | 'Challenged' | 'Approved' | 'Rejected',
  founderChallengeNotes: string
): Promise<void> {
  try {
    await updateDoc(projDoc('agentAnalyses', analysis.id), {
      reviewStatus,
      founderChallengeNotes: founderChallengeNotes.slice(0, 2500),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor,
      action: `Marked ${analysis.agentTitle} as ${reviewStatus}`,
      recordType: 'agentAnalyses',
      recordName: analysis.agentTitle,
      newValue: reviewStatus,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${PROJECT_ID}/agentAnalyses/${analysis.id}`);
  }
}

export async function saveInvestorReport(
  actor: TeamMember,
  report: Omit<InvestorReport, 'id' | 'projectId' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('rep');
  const fields = {
    title: report.title.trim().slice(0, 200),
    summary: (report.summary || '').slice(0, 3000),
    problemStatement: (report.problemStatement || '').slice(0, 2500),
    marketOpportunity: (report.marketOpportunity || '').slice(0, 2500),
    competitiveLandscape: (report.competitiveLandscape || '').slice(0, 2500),
    businessModel: (report.businessModel || '').slice(0, 2500),
    capitalRequirements: (report.capitalRequirements || '').slice(0, 2000),
    outstandingQuestions: (report.outstandingQuestions || '').slice(0, 2000),
    published: Boolean(report.published),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(projDoc('investorReports', id), fields);
    } else {
      await setDoc(projDoc('investorReports', id), {
        projectId: PROJECT_ID,
        ...fields,
        createdBy: actor.uid,
        createdByName: actor.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor,
      action: report.published ? 'Published investor report' : 'Saved draft investor report',
      recordType: 'investorReports',
      recordName: fields.title,
      newValue: report.published ? 'Published' : 'Draft',
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/investorReports/${id}`);
  }
}

export async function saveRiskEntry(
  actor: TeamMember,
  risk: Omit<RiskEntry, 'id' | 'projectId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('rsk');
  const fields = {
    domain: risk.domain.slice(0, 120),
    country: risk.country.slice(0, 80),
    title: risk.title.trim().slice(0, 200),
    description: (risk.description || '').slice(0, 2500),
    likelihood: risk.likelihood,
    impact: risk.impact,
    mitigationPlan: (risk.mitigationPlan || '').slice(0, 2500),
    sourceCitation: (risk.sourceCitation || '').slice(0, 1000),
    verificationStatus: risk.verificationStatus,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(projDoc('riskRegister', id), fields);
    } else {
      await setDoc(projDoc('riskRegister', id), {
        projectId: PROJECT_ID,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    await logActivity({
      actor,
      action: existingId ? 'Updated risk register item' : 'Added risk register item',
      recordType: 'riskRegister',
      recordName: fields.title,
      newValue: `${fields.impact} impact · ${fields.verificationStatus}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/riskRegister/${id}`);
  }
}

export async function seedInitialCompetitorTargets(actor: TeamMember): Promise<void> {
  const targets = [
    { companyName: 'Vaidam Health', website: 'https://www.vaidam.com' },
    { companyName: 'Medical Tourism Corporation', website: 'https://www.medicaltourismco.com' },
    { companyName: 'Bookimed', website: 'https://us-uk.bookimed.com' },
    { companyName: 'PlacidWay', website: 'https://www.placidway.com' },
    { companyName: 'MediGence', website: 'https://medigence.com' },
  ];
  for (const t of targets) {
    await saveCompetitorProfile(actor, {
      companyName: t.companyName,
      website: t.website,
      headquarters: 'Not publicly disclosed',
      targetMarkets: 'Requires research verification',
      services: 'Initial research target — pending primary extraction and verification.',
      businessModel: 'Not publicly disclosed',
      hospitalNetwork: 'Not publicly disclosed',
      estimatedPricing: 'Not publicly disclosed',
      publicFunding: 'Not publicly disclosed',
      publicRevenue: 'Not publicly disclosed',
      marketingChannels: '',
      strengths: '',
      weaknesses: '',
      sourceCitations: t.website,
      lastResearchDate: '',
    });
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(projDoc('notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${PROJECT_ID}/notifications/${notifId}`);
  }
}

export async function saveValueChainState(params: {
  actor: TeamMember;
  corridorId: string;
  overrides: Record<string, number>;
  locked: boolean;
  lockedBy?: string;
  lockedByName?: string;
}): Promise<void> {
  const { actor, corridorId, overrides, locked, lockedBy, lockedByName } = params;
  const cleanOverrides: Record<string, number> = {};
  Object.entries(overrides).slice(0, 80).forEach(([k, v]) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      cleanOverrides[k] = Math.min(100, Math.max(0, Math.round(v)));
    }
  });
  const payload: Record<string, unknown> = {
    projectId: PROJECT_ID,
    corridorId,
    overrides: cleanOverrides,
    locked: Boolean(locked),
    updatedBy: actor.uid,
    updatedByName: actor.displayName.slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  if (locked) {
    payload.lockedBy = (lockedBy || actor.uid).slice(0, 128);
    payload.lockedByName = (lockedByName || actor.displayName).slice(0, 120);
  }
  try {
    await setDoc(projDoc('valueChainState', corridorId), payload);
    await logActivity({
      actor,
      action: locked ? 'Locked Value Chain baseline' : 'Updated shared Value Chain baseline',
      recordType: 'valueChainState',
      recordName: corridorId,
      newValue: `${Object.keys(cleanOverrides).length} custom slider(s) · ${locked ? 'Locked' : 'Unlocked'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${PROJECT_ID}/valueChainState/${corridorId}`);
  }
}

export async function assignStepOwner(params: {
  actor: TeamMember;
  stepId: string;
  ownerUid: string;
  ownerName: string;
  existingStatus?: string;
}): Promise<void> {
  const { actor, stepId, ownerUid, ownerName, existingStatus } = params;
  const nextStatus =
    ownerUid && (!existingStatus || existingStatus === 'unassigned')
      ? 'in_progress'
      : ownerUid
        ? existingStatus
        : 'unassigned';
  try {
    await setDoc(
      projDoc('stepWorkflow', stepId),
      {
        projectId: PROJECT_ID,
        stepId,
        ownerUid: ownerUid.slice(0, 128),
        ownerName: ownerName.slice(0, 120),
        approvalStatus: nextStatus,
        updatedBy: actor.uid,
        updatedByName: actor.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await logActivity({
      actor,
      action: 'Assigned step owner',
      recordType: 'stepWorkflow',
      recordName: stepId,
      newValue: ownerName || 'Unassigned',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${PROJECT_ID}/stepWorkflow/${stepId}`);
  }
}

export async function createNotification(params: {
  recipientUid: string;
  actorName: string;
  message: string;
}): Promise<void> {
  const id = makeSafeId('ntf');
  try {
    await setDoc(projDoc('notifications', id), {
      projectId: PROJECT_ID,
      recipientUid: params.recipientUid.slice(0, 128),
      message: params.message.trim().slice(0, 300),
      actorName: params.actorName.slice(0, 120),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking notification failure should not revert primary workflow update
  }
}

export async function setStepDueDate(params: {
  actor: TeamMember;
  stepId: string;
  dueDate: string;
  existingStatus?: string;
}): Promise<void> {
  const { actor, stepId, dueDate, existingStatus } = params;
  try {
    await setDoc(
      projDoc('stepWorkflow', stepId),
      {
        projectId: PROJECT_ID,
        stepId,
        dueDate: dueDate.trim().slice(0, 20),
        approvalStatus: existingStatus || 'unassigned',
        updatedBy: actor.uid,
        updatedByName: actor.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await logActivity({
      actor,
      action: 'Updated step due date',
      recordType: 'stepWorkflow',
      recordName: stepId,
      newValue: dueDate || 'Cleared',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${PROJECT_ID}/stepWorkflow/${stepId}`);
  }
}

export async function submitStepForApproval(params: {
  actor: TeamMember;
  stepId: string;
  submissionNote: string;
  hasExistingDoc: boolean;
  founderUids?: string[];
}): Promise<void> {
  const { actor, stepId, submissionNote, hasExistingDoc, founderUids } = params;
  const fields = {
    approvalStatus: 'submitted',
    submissionNote: submissionNote.trim().slice(0, 1000),
    submittedBy: actor.uid,
    submittedByName: actor.displayName.slice(0, 120),
    updatedBy: actor.uid,
    updatedByName: actor.displayName.slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  try {
    if (hasExistingDoc) {
      await updateDoc(projDoc('stepWorkflow', stepId), fields);
    } else {
      await setDoc(projDoc('stepWorkflow', stepId), {
        projectId: PROJECT_ID,
        stepId,
        ...fields,
      });
    }
    await logActivity({
      actor,
      action: 'Submitted step for founder approval',
      recordType: 'stepWorkflow',
      recordName: stepId,
      newValue: 'Submitted',
    });
    if (founderUids && founderUids.length > 0) {
      await Promise.all(
        founderUids
          .filter((uid) => uid !== actor.uid)
          .map((uid) =>
            createNotification({
              recipientUid: uid,
              actorName: actor.displayName,
              message: `${actor.displayName} submitted ${stepId.replace('-', ' ')} for founder review.`,
            })
          )
      );
    }
  } catch (error) {
    handleFirestoreError(error, hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE, `projects/${PROJECT_ID}/stepWorkflow/${stepId}`);
  }
}

export async function reviewStepApproval(params: {
  actor: TeamMember;
  stepId: string;
  decision: 'approved' | 'revisions_requested';
  founderFeedback: string;
  notifyUid?: string;
}): Promise<void> {
  const { actor, stepId, decision, founderFeedback, notifyUid } = params;
  try {
    await setDoc(
      projDoc('stepWorkflow', stepId),
      {
        projectId: PROJECT_ID,
        stepId,
        approvalStatus: decision,
        founderFeedback: founderFeedback.trim().slice(0, 1000),
        approvedBy: actor.uid,
        approvedByName: actor.displayName.slice(0, 120),
        updatedBy: actor.uid,
        updatedByName: actor.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await logActivity({
      actor,
      action: decision === 'approved' ? 'Approved step' : 'Requested step revisions',
      recordType: 'stepWorkflow',
      recordName: stepId,
      newValue: decision,
    });
    if (notifyUid && notifyUid !== actor.uid) {
      await createNotification({
        recipientUid: notifyUid,
        actorName: actor.displayName,
        message:
          decision === 'approved'
            ? `${actor.displayName} approved ${stepId.replace('-', ' ')}.`
            : `${actor.displayName} requested revisions on ${stepId.replace('-', ' ')}.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${PROJECT_ID}/stepWorkflow/${stepId}`);
  }
}

export async function saveWorkspaceConfig(params: {
  actor: TeamMember;
  configType: 'hospital_scorecards' | 'market_matrix' | 'hospital_slas' | 'pilot_gates' | 'compliance_checks' | 'doc_expiries' | 'custom_forms';
  payload: unknown;
}): Promise<void> {
  const { actor, configType, payload } = params;
  const payloadJson = JSON.stringify(payload);
  if (payloadJson.length > 59000) {
    throw new Error('Configuration payload is too large to save.');
  }
  const actionMap = {
    hospital_scorecards: 'Updated hospital scorecards',
    market_matrix: 'Updated market priority matrix',
    hospital_slas: 'Updated hospital quote SLAs',
    pilot_gates: 'Updated pilot launch gates',
    compliance_checks: 'Updated jurisdiction compliance checklist',
    doc_expiries: 'Updated document renewal & expiry dates',
    custom_forms: 'Updated custom intake forms',
  };
  try {
    await setDoc(projDoc('workspaceConfigs', configType), {
      projectId: PROJECT_ID,
      configType,
      payloadJson,
      updatedBy: actor.uid,
      updatedByName: actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor,
      action: actionMap[configType],
      recordType: 'workspaceConfigs',
      recordName: configType,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${PROJECT_ID}/workspaceConfigs/${configType}`);
  }
}

