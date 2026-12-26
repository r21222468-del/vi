import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Read public Firebase project ID for ID token audience/issuer verification
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (cfg.projectId) firebaseProjectId = cfg.projectId;
  }
} catch {
  // Ignore config read error; token verification will report unconfigured if absent
}

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Cache Google public x509 certs for Firebase ID token signature verification (no IAM required)
let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) throw new Error('Unable to fetch Firebase verification certificates.');
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpireAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

interface VerifiedTokenPayload {
  sub: string;
  email?: string;
  email_verified?: boolean;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
}

async function verifyFirebaseIdToken(req: express.Request): Promise<VerifiedTokenPayload | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !firebaseProjectId) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf8')) as { kid?: string; alg?: string };
    const payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf8')) as VerifiedTokenPayload;
    if (header.alg !== 'RS256' || !header.kid) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || payload.exp <= nowSec || payload.iat > nowSec + 300) return null;

    const certs = await getGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const valid = verifier.verify(cert, base64UrlToBuffer(parts[2]));
    return valid ? payload : null;
  } catch {
    return null;
  }
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const AGENT_PROMPTS: Record<string, { title: string; instruction: string }> = {
  investor: {
    title: 'Investor Perspective',
    instruction:
      'Analyze this medical tourism startup strictly from a skeptical venture/seed investor perspective. Evaluate market size, revenue potential, unit economics, scalability, competitive moat, investment risks, capital requirements, and exit potential. Never fabricate market numbers, revenue, or funding figures—explicitly mark unavailable facts as "Not publicly disclosed" or "Requires primary validation". Remind readers this is an analytical perspective, not an independent human researcher.',
  },
  customer: {
    title: 'Customer & Problem Analyst Perspective',
    instruction:
      'Analyze why international patients (US, UK, Europe, Middle East) would or would not travel to India for treatment. Evaluate trust concerns, willingness to pay, existing domestic/international alternatives, logistics friction, post-op care anxieties, and customer acquisition barriers. Do not invent survey stats or patient testimonials; clearly separate hypotheses from cited evidence.',
  },
  hospital_partner: {
    title: 'Hospital & Provider Partner Perspective',
    instruction:
      'Analyze from the perspective of an Indian tertiary hospital international patient desk or specialist clinic. Evaluate willingness to partner, doctor participation, lead quality expectations, commission/referral compliance, operational feasibility, quotation turnaround SLAs, and provider acquisition costs. Never fabricate hospital contract terms.',
  },
  competitor: {
    title: 'Competitor Intelligence Analyst Perspective',
    instruction:
      'Analyze the competitive landscape of India-focused and global medical tourism platforms (e.g., Vaidam Health, Medical Tourism Corporation, Bookimed, PlacidWay, MediGence). Discuss publicly visible service models, positioning, strengths, weaknesses, and defensibility. Strictly write "Not publicly disclosed" for any unverified revenue, funding, or customer counts.',
  },
  financial_risk: {
    title: 'Financial & Risk Analyst Perspective',
    instruction:
      'Analyze the provided unit economics, conversion funnel, acquisition cost assumptions, contribution margin, break-even sensitivity, cash runway requirements, cross-border legal/regulatory uncertainty, liability, privacy, and operational failure modes. Ground every calculation strictly in the assumptions supplied by the founders.',
  },
};

const app = express();
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Non-sensitive integration health status (never returns any secrets)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    firebaseConfigured: Boolean(firebaseProjectId),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    firecrawlConfigured: Boolean(process.env.FIRECRAWL_API_KEY),
  });
});

// Five-Agent Investment Validation endpoint powered by Gemini Interactions API
app.post('/api/agents/analyze', async (req, res) => {
  const user = await verifyFirebaseIdToken(req);
  if (!user || !user.email_verified) {
    res.status(401).json({ error: 'Authentication required with a verified Firebase account.' });
    return;
  }

  if (!ai) {
    res.status(503).json({
      code: 'GEMINI_NOT_CONFIGURED',
      error: 'Gemini API is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const { agentKey, promptContext, financialSnapshot, researchSummary, competitorSummary } = req.body ?? {};
  if (typeof agentKey !== 'string' || !AGENT_PROMPTS[agentKey]) {
    res.status(400).json({ error: 'Invalid agent perspective selected.' });
    return;
  }

  const safeContext = String(promptContext || '').slice(0, 3000);
  const safeFinancial = String(financialSnapshot || '').slice(0, 3000);
  const safeResearch = String(researchSummary || '').slice(0, 4000);
  const safeCompetitors = String(competitorSummary || '').slice(0, 3000);
  const spec = AGENT_PROMPTS[agentKey];

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `${spec.instruction} Output clear, evidence-oriented startup validation analysis in valid JSON with the exact requested fields. Do not fabricate statistics, citations, revenues, or funding amounts.`,
      input: [
        `Perspective: ${spec.title}`,
        `Founder focus / question: ${safeContext || 'Provide an objective baseline evaluation of the startup opportunity.'}`,
        `Current financial assumptions entered by founders:\n${safeFinancial || 'None entered yet.'}`,
        `Verified / drafted research entries:\n${safeResearch || 'None entered yet.'}`,
        `Competitor records:\n${safeCompetitors || 'None entered yet.'}`,
      ].join('\n\n'),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            findings: { type: 'string' },
            evidenceAndCitations: { type: 'string' },
            assumptions: { type: 'string' },
            risks: { type: 'string' },
            recommendation: { type: 'string' },
            founderQuestions: { type: 'string' },
          },
          required: ['findings', 'evidenceAndCitations', 'assumptions', 'risks', 'recommendation', 'founderQuestions'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '';
    if (!rawText) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      agentKey,
      agentTitle: spec.title,
      analysis: {
        findings: String(parsed.findings || '').slice(0, 5900),
        evidenceAndCitations: String(parsed.evidenceAndCitations || '').slice(0, 3900),
        assumptions: String(parsed.assumptions || '').slice(0, 2900),
        risks: String(parsed.risks || '').slice(0, 2900),
        recommendation: String(parsed.recommendation || '').slice(0, 2400),
        founderQuestions: String(parsed.founderQuestions || '').slice(0, 2900),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unexpected analysis error.';
    console.error('Gemini agent analysis failed:', msg);
    res.status(500).json({ error: `Analysis failed: ${msg}` });
  }
});

// Firecrawl / Alexandria Research Queue proxy endpoint (server-side only)
app.post('/api/research/firecrawl', async (req, res) => {
  const user = await verifyFirebaseIdToken(req);
  if (!user || !user.email_verified) {
    res.status(401).json({ error: 'Authentication required with a verified Firebase account.' });
    return;
  }

  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (!firecrawlKey) {
    res.status(503).json({
      code: 'FIRECRAWL_NOT_CONFIGURED',
      error: 'Firecrawl API key is not configured on the server. Add FIRECRAWL_API_KEY to your server environment variables (or Firebase Functions secrets) to enable live web extraction.',
    });
    return;
  }

  const { mode, query, url } = req.body ?? {};
  if (mode !== 'search' && mode !== 'scrape') {
    res.status(400).json({ error: 'Mode must be "search" or "scrape".' });
    return;
  }

  try {
    if (mode === 'scrape') {
      if (typeof url !== 'string' || !isSafeExternalUrl(url)) {
        res.status(400).json({ error: 'Provide a valid public http(s) URL.' });
        return;
      }
      const fcResp = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${firecrawlKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url, formats: ['markdown'] }),
      });
      const data = (await fcResp.json()) as {
        success?: boolean;
        error?: string;
        data?: { markdown?: string; metadata?: { title?: string; sourceURL?: string; ogSiteName?: string } };
      };
      if (!fcResp.ok || data.success === false) {
        res.status(502).json({ error: data.error || 'Firecrawl scrape request failed.' });
        return;
      }
      res.json({
        items: [
          {
            title: String(data.data?.metadata?.title || url).slice(0, 220),
            sourceUrl: String(data.data?.metadata?.sourceURL || url).slice(0, 480),
            publisher: String(data.data?.metadata?.ogSiteName || new URL(url).hostname).slice(0, 150),
            extractedContent: String(data.data?.markdown || '').slice(0, 7500),
          },
        ],
      });
      return;
    }

    const q = String(query || '').trim().slice(0, 250);
    if (q.length < 3) {
      res.status(400).json({ error: 'Search query must be at least 3 characters.' });
      return;
    }
    const fcResp = await fetch('https://api.firecrawl.dev/v1/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firecrawlKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: q, limit: 5 }),
    });
    const data = (await fcResp.json()) as {
      success?: boolean;
      error?: string;
      data?: Array<{ url?: string; title?: string; description?: string; markdown?: string }>;
    };
    if (!fcResp.ok || data.success === false) {
      res.status(502).json({ error: data.error || 'Firecrawl search request failed.' });
      return;
    }
    const items = (data.data || [])
      .filter((item) => item.url && isSafeExternalUrl(item.url))
      .map((item) => ({
        title: String(item.title || item.url || 'Untitled source').slice(0, 220),
        sourceUrl: String(item.url || '').slice(0, 480),
        publisher: item.url ? new URL(item.url).hostname : 'Unknown',
        extractedContent: String(item.markdown || item.description || '').slice(0, 7500),
      }));
    res.json({ items });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Firecrawl integration error.';
    res.status(500).json({ error: msg });
  }
});

async function start() {
  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedTravel Intelligence server listening on http://localhost:${PORT}`);
  });
}

start();
