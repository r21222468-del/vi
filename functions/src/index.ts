/**
 * Optional Firebase Cloud Functions v2 template for standalone Vercel + Firebase Blaze deployments.
 * Deploy with: firebase deploy --only functions
 * Configure secrets first:
 *   firebase functions:secrets:set GEMINI_API_KEY
 *   firebase functions:secrets:set FIRECRAWL_API_KEY
 */
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

initializeApp();
const db = getFirestore();

export const auditFinancialAssumptionChange = onDocumentWritten(
  'projects/{projectId}/financialAssumptions/{scenarioId}',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after) return;

    const projectId = event.params.projectId;
    const scenarioId = event.params.scenarioId;

    await db.collection('projects').doc(projectId).collection('activityLogs').add({
      projectId,
      actorUid: after.updatedBy || 'system',
      actorName: after.updatedByName || 'Authenticated Member',
      actorRole: 'server_audit',
      action: before ? 'Updated financial assumption (server audit)' : 'Created financial assumption (server audit)',
      recordType: 'financialAssumptions',
      recordName: scenarioId,
      previousValue: before ? `Conversion: ${before.bookingConversionPct}%, Leads: ${before.qualifiedLeadsPerMonth}` : '',
      newValue: `Conversion: ${after.bookingConversionPct}%, Leads: ${after.qualifiedLeadsPerMonth}`,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
);
