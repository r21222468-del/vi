# Security Specification — MedTravel Intelligence

## 1. Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Role Integrity**: Non-admin users cannot self-assign `founder_1`, `founder_2`, `co_founder`, `researcher`, or `investor` during profile creation; they start as `pending` until assigned by Founder 1 (`r21222468@gmail.com` or an existing `founder_1`).
3. **PII Isolation**: User email addresses reside solely in `/users/{userId}` and `/invites/{inviteId}`. Non-owners and non-founders cannot read another user's `/users/{userId}` document.
4. **Investor Read-Only**: Users with role `investor` cannot create, update, or delete financial assumptions, weekly metrics, research entries, competitors, providers, documents, risks, or team records.
5. **Immutable Audit Logs**: `/projects/{projectId}/activityLogs/{logId}` strictly denies `update` and `delete` for all users and enforces `actorUid == request.auth.uid` and `createdAt == request.time`.
6. **Duplicate Week Prevention**: `/projects/{projectId}/weeklyMetrics/{weekId}` keys documents by ISO week (`^[0-9]{4}-W[0-9]{2}$`) matching `data.reportingWeek`.
7. **Zero Patient Health Data**: The schema accepts only startup research, market benchmarks, hospital contacts, and aggregate weekly metrics—no PHI fields exist.

## 2. Dirty Dozen Adversarial Payloads
1. **Self-Assigned Admin**: Non-admin creates `/users/bob` with `{ role: "founder_1" }` -> `PERMISSION_DENIED`.
2. **Email Spoof**: Auth token `{ email: "r21222468@gmail.com", email_verified: false }` reads `/invites` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Create `researchEntries` doc with extra key `{ isVerifiedByAdmin: true }` -> `PERMISSION_DENIED`.
4. **Identity Spoofing**: Researcher creates `activityLogs` doc with `{ actorUid: "other-uid" }` -> `PERMISSION_DENIED`.
5. **Audit Tampering**: Founder 1 attempts `update` or `delete` on `/projects/medtravel-main/activityLogs/log1` -> `PERMISSION_DENIED`.
6. **Investor Mutation**: Investor attempts `update` on `/projects/medtravel-main/financialAssumptions/base` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Create `weeklyMetrics` with client-supplied past `createdAt` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Create `providerProfiles` with 500-char ID containing spaces/symbols -> `PERMISSION_DENIED`.
9. **Value Poisoning**: Update `financialAssumptions/base` with `{ bookingConversionPct: 999 }` or string type -> `PERMISSION_DENIED`.
10. **PII Blanket Read**: Researcher attempts `get` on `/users/founder-uid` -> `PERMISSION_DENIED`.
11. **Deactivated Account Write**: User with `status: "deactivated"` in `/teamMembers/{uid}` creates `researchEntries` -> `PERMISSION_DENIED`.
12. **Blanket Unscoped List**: Unauthenticated client lists `/projects/medtravel-main/documents` -> `PERMISSION_DENIED`.
