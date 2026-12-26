# MedTravel Intelligence

Collaborative Medical Tourism Startup Research, Validation, Financial Modeling & Investor Dashboard built with React, TypeScript, Tailwind CSS, Recharts, Express, Firebase (Authentication, Firestore, Storage), Google Gemini, and optional Firecrawl extraction.

> **Important Scope Notice:** MedTravel Intelligence is a business research and coordination platform, not a medical diagnosis or treatment recommendation platform. Do not upload or store patient-identifiable medical records or sensitive health information.

## Architecture
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide Icons + SheetJS (`xlsx`) + jsPDF.
- **Backend / Database:** Firebase Authentication, Cloud Firestore (Enterprise database ID in `firebase-applet-config.json`), Firebase Storage, and hardened role-based security rules (`firestore.rules`, `storage.rules`).
- **Server-Side AI & Research Routes (`server.ts`):**
  - `POST /api/agents/analyze` — Five-Agent Investment Validation System powered by `@google/genai` Interactions API (`GEMINI_API_KEY`). Verifies Firebase ID tokens before running.
  - `POST /api/research/firecrawl` — Live web search/scrape extraction queue via Firecrawl (`FIRECRAWL_API_KEY`). Includes SSRF protections.
  - `GET /api/health` — Returns non-sensitive integration availability booleans.
- **Deployment Targets:** Ready for **AI Studio**, **Node.js**, or **Vercel (`vercel.json`) + Firebase**.

## Local & Environment Variables
Copy `.env.example` to `.env` (or configure secrets in AI Studio / Vercel / Firebase Functions Secrets):

```env
GEMINI_API_KEY="your-gemini-api-key"
FIRECRAWL_API_KEY="your-optional-firecrawl-api-key"
APP_URL="https://your-deployment-url"
```

Never prefix private API keys with `VITE_`.

## Firebase Setup
1. **Authentication:** Google Sign-In is configured by default. To enable Email/Password registration, login, and password reset, open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**.
2. **Firestore Database:** Provisioned database ID is referenced explicitly in `src/lib/firebase.ts` from `firebase-applet-config.json`.
3. **Storage:** Ensure Firebase Storage is enabled for the bucket listed in `firebase-applet-config.json`, then deploy `storage.rules`:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
4. **Optional Cloud Functions (`functions/src/index.ts`):** On Firebase Blaze plan, deploy server-side audit log triggers:
   ```bash
   firebase functions:secrets:set GEMINI_API_KEY
   firebase functions:secrets:set FIRECRAWL_API_KEY
   firebase deploy --only functions
   ```
5. **Security Rules Linting:**
   ```bash
   npm run lint:rules
   ```

## Roles & Bootstrapped Admin
- Bootstrapped Founder 1 Admin email: `r21222468@gmail.com` (must have a verified email via Google Sign-In or email verification link).
- Newly registered accounts start in **`pending`** status until Founder 1 assigns one of: `founder_1`, `founder_2`, `co_founder`, `researcher`, or `investor` in **Team Management**.
- **`investor`** accounts are strictly read-only and see only approved documents and published investor reports.

## Vercel Deployment
1. Push the repository to GitHub and import into Vercel.
2. `vercel.json` is pre-configured with `buildCommand: "npm run build"`, `outputDirectory: "dist"`, and SPA rewrites.
3. Add your Vercel deployment domain to **Firebase Console → Authentication → Settings → Authorized domains**.
4. For server-side Gemini/Firecrawl routes when hosted on Vercel, deploy `functions/` on Firebase or point `/api/*` rewrites to your hosted `server.ts` Node service.

## Verification Scripts
```bash
npm run test        # Deterministic financial model, KPI, URL, and CSV unit tests
npm run lint        # TypeScript check
npm run lint:rules  # ESLint check on firestore.rules
npm run build       # Production Vite build
```

## Security Notice
Review and harden `firestore.rules` and `storage.rules` before sharing this application publicly or onboarding external investors.
