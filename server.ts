import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { rankBySimilarity } from './src/lib/similarity.ts';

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

// Dedicated v1beta client required by Gemini Decisions API (3.x defaults to v1)
const decisionsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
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
app.use(express.json({ limit: '6mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Non-sensitive integration health status (never returns any secrets)
app.get('/api/health', (_req, res) => {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  res.json({
    ok: true,
    firebaseConfigured: Boolean(firebaseProjectId),
    geminiConfigured: hasGemini,
    embeddingsReady: hasGemini,
    decisionsReady: hasGemini,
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

const CATEGORY_CRITERIA: Record<string, string> = {
  cat_a_demand: 'International patient demand from US, UK, Europe, Middle East, or Canada seeking medical care.',
  cat_b_trends: 'Global medical tourism market growth, volumes, travel patterns, and specialty trends.',
  cat_c_cost: 'Procedure pricing in India compared to Western or home-country healthcare costs.',
  cat_d_pain: 'Patient friction, waiting lists, visa hurdles, post-op recovery, or coordination pain points.',
  cat_e_acquisition: 'Marketing channels, referrals, search demand, employer or insurer acquisition opportunities.',
  cat_f_trust: 'Credibility concerns, accreditation (JCI/NABH), surgeon outcomes, reviews, and trust barriers.',
  cat_g_regulatory: 'Laws, cross-border liability, licensing, medical visa rules, privacy, or referral compliance.',
  cat_h_hospitals: 'Indian hospital, clinic, or doctor partnership models, SLAs, and international desks.',
  cat_i_competitors: 'Competitor platforms such as Vaidam, Bookimed, PlacidWay, MediGence, or Medical Tourism Corp.',
  cat_j_model: 'Unit economics, coordination fees, conversion funnels, margins, or business model validation.',
  other: 'Outside the 10 medical tourism startup research categories.',
};

const CATEGORY_LABELS: Record<string, string> = {
  cat_a_demand: 'A. US & International Market Demand',
  cat_b_trends: 'B. Medical Tourism Trends',
  cat_c_cost: "C. India's Cost Advantage",
  cat_d_pain: 'D. Customer Pain Points',
  cat_e_acquisition: 'E. Customer Acquisition Opportunities',
  cat_f_trust: 'F. Trust & Credibility Barriers',
  cat_g_regulatory: 'G. Regulatory Requirements',
  cat_h_hospitals: 'H. Hospital & Clinic Partnerships',
  cat_i_competitors: 'I. Competitor Research',
  cat_j_model: 'J. Business Model Validation',
  other: 'Other / Needs Review',
};

const QUALITY_RUBRIC = [
  'Unsupported note: vague opinion or placeholder with no facts, dates, or source.',
  'Early lead: mentions a claim or market idea but lacks a verifiable citation or specifics.',
  'Partial evidence: cites a general source or rough figure but needs primary confirmation.',
  'Strong evidence: specific, structured finding with clear publisher, date, or verifiable URL.',
  'Investor-grade evidence: official, peer-reviewed, or primary data ready for investor memos.',
];

// Smart Search & Match endpoint powered by gemini-embedding-2
app.post('/api/search/semantic', async (req, res) => {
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

  const { query: rawQuery, media, candidates } = req.body ?? {};
  const queryText = String(rawQuery || '').trim().slice(0, 600);
  const hasMedia = Boolean(
    media &&
      typeof media.data === 'string' &&
      typeof media.mimeType === 'string' &&
      media.data.length > 0 &&
      media.data.length <= 5_500_000 &&
      /^(image|audio)\//.test(media.mimeType)
  );

  if (!queryText && !hasMedia) {
    res.status(400).json({ error: 'Enter a search phrase or attach an image/audio file to match.' });
    return;
  }

  const validKinds = new Set(['research', 'competitor', 'provider', 'risk', 'document']);
  const candidateList = Array.isArray(candidates)
    ? candidates
        .slice(0, 40)
        .filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string' && validKinds.has(c.kind))
        .map((c) => ({
          id: String(c.id).slice(0, 128),
          kind: c.kind as 'research' | 'competitor' | 'provider' | 'risk' | 'document',
          title: String(c.title).slice(0, 200),
          subtitle: String(c.subtitle || '').slice(0, 160),
          snippet: String(c.snippet || '').slice(0, 600),
          pageId: String(c.pageId || 'hub').slice(0, 40),
          meta: String(c.meta || '').slice(0, 100),
          text: `${c.kind}: ${String(c.title).slice(0, 200)}. ${String(c.subtitle || '').slice(0, 160)}. ${String(c.snippet || '').slice(0, 600)}`,
        }))
    : [];

  if (candidateList.length === 0) {
    res.json({ results: [], model: 'gemini-embedding-2' });
    return;
  }

  try {
    const queryContents: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
    if (queryText) queryContents.push(queryText);
    if (hasMedia) {
      queryContents.push({
        inlineData: { data: String(media.data), mimeType: String(media.mimeType) },
      });
    }

    const queryEmbedResp = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: queryContents,
    });
    const queryVec = queryEmbedResp.embeddings?.[0]?.values;
    if (!queryVec || queryVec.length === 0) {
      res.status(502).json({ error: 'Embedding service returned no vector for the query.' });
      return;
    }

    const docsEmbedResp = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: candidateList.map((c) => c.text),
    });
    const docVecs = docsEmbedResp.embeddings || [];

    const scoredCandidates = candidateList
      .map((item, idx) => ({
        item: {
          id: item.id,
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle,
          snippet: item.snippet,
          pageId: item.pageId,
          meta: item.meta,
        },
        embedding: docVecs[idx]?.values || [],
      }))
      .filter((entry) => entry.embedding.length === queryVec.length);

    const ranked = rankBySimilarity(queryVec, scoredCandidates, { limit: 12 }).map((entry) => ({
      ...entry.item,
      score: entry.score,
    }));

    res.json({
      results: ranked,
      model: 'gemini-embedding-2',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Semantic search failed.';
    console.error('Semantic search error:', msg);
    res.status(500).json({ error: `Semantic search failed: ${msg}` });
  }
});

// Sort, Score & Decide endpoint powered by gemini-decision-2 (v1beta Decisions API)
app.post('/api/decisions/evaluate', async (req, res) => {
  const user = await verifyFirebaseIdToken(req);
  if (!user || !user.email_verified) {
    res.status(401).json({ error: 'Authentication required with a verified Firebase account.' });
    return;
  }

  if (!decisionsAi) {
    res.status(503).json({
      code: 'GEMINI_NOT_CONFIGURED',
      error: 'Gemini API is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const { title, content, sourceUrl, evidenceType, country } = req.body ?? {};
  const cleanTitle = String(title || '').trim().slice(0, 220);
  const cleanContent = String(content || '').trim().slice(0, 5000);
  const cleanUrl = String(sourceUrl || '').trim().slice(0, 500);
  const cleanEvidenceType = String(evidenceType || '').trim().slice(0, 80);
  const cleanCountry = String(country || '').trim().slice(0, 80);

  if (!cleanTitle && !cleanContent) {
    res.status(400).json({ error: 'Provide a title or research text to evaluate.' });
    return;
  }

  const recordPayload = {
    title: cleanTitle,
    country: cleanCountry || 'Unspecified',
    evidence_type: cleanEvidenceType || 'Unspecified',
    source_url: cleanUrl || 'None provided',
    notes_and_findings: cleanContent || 'No notes provided',
  };

  try {
    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: [{ type: 'text', text: JSON.stringify(recordPayload) }],
      questions: {
        has_citation: {
          type: 'noul',
          instructions: 'Does this research record include a verifiable source URL, named publisher, official publication, or concrete primary interview reference?',
          criteria: {
            true_description: 'Contains a specific URL, official organization/journal citation, or named primary source.',
            false_description: 'Missing citation, vague claim ("studies show"), or blank source URL.',
          },
        },
        is_phi_free: {
          type: 'noul',
          instructions: 'Is this research record free of patient-identifiable health information (names, DOBs, medical record numbers, personal diagnoses, or private contact details)?',
          criteria: {
            true_description: 'Contains only aggregate market, business, regulatory, hospital, or public research data.',
            false_description: 'Includes identifiable individual patient details or sensitive medical records.',
          },
        },
        is_investor_ready: {
          type: 'noul',
          instructions: 'Is this record objective, verifiable, and clear enough to include inside a startup investor validation memo?',
          criteria: {
            true_description: 'Clear business facts with verifiable backing and no hype or ungrounded assumptions.',
            false_description: 'Incomplete draft, missing source, speculative claim, or contains private patient data.',
          },
        },
        suggested_category: {
          type: 'choice',
          instructions: 'Which single medical tourism research category best fits this record?',
          criteria: CATEGORY_CRITERIA,
        },
        evidence_quality: {
          type: 'score',
          instructions: 'How strong and verifiable is the evidence quality in this research record?',
          criteria: QUALITY_RUBRIC,
        },
      },
    });

    const answers = result.answers;
    if (!answers) {
      res.status(502).json({
        error: 'Decisions API returned no answers for this record.',
        feedback: result.prompt_feedback ?? null,
      });
      return;
    }

    const citationAns = answers.has_citation;
    const phiAns = answers.is_phi_free;
    const readyAns = answers.is_investor_ready;
    const catAns = answers.suggested_category;
    const qualAns = answers.evidence_quality;

    if (
      citationAns?.type !== 'noul' ||
      phiAns?.type !== 'noul' ||
      readyAns?.type !== 'noul' ||
      catAns?.type !== 'choice' ||
      qualAns?.type !== 'score'
    ) {
      res.status(502).json({ error: 'Unexpected response format from Decisions API.' });
      return;
    }

    const topLevelEntry = Object.entries(qualAns.probabilities || {}).sort(([, a], [, b]) => b - a)[0]?.[0];

    res.json({
      hasCitation: { probability: citationAns.noul, confidence: citationAns.confidence },
      isPhiFree: { probability: phiAns.noul, confidence: phiAns.confidence },
      isInvestorReady: { probability: readyAns.noul, confidence: readyAns.confidence },
      suggestedCategory: {
        key: catAns.choice,
        label: CATEGORY_LABELS[catAns.choice] || catAns.choice,
        confidence: catAns.confidence,
        probabilities: catAns.probabilities,
      },
      evidenceQuality: {
        score: qualAns.score,
        maxScore: QUALITY_RUBRIC.length - 1,
        normalized: qualAns.score / (QUALITY_RUBRIC.length - 1),
        confidence: qualAns.confidence,
        topLabel: topLevelEntry ? qualAns.legend?.[topLevelEntry] || '' : '',
        legend: qualAns.legend || {},
        probabilities: qualAns.probabilities || {},
      },
      model: 'gemini-decision-2',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Decisions evaluation failed.';
    console.error('Decisions API error:', msg);
    res.status(500).json({ error: `Quality check failed: ${msg}` });
  }
});

// Grounded Web Source Finder powered by gemini-helium + Google Search tool (standard API, no paid agent)
app.post('/api/research/grounded', async (req, res) => {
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

  const queryText = String(req.body?.query || '').trim().slice(0, 350);
  if (queryText.length < 4) {
    res.status(400).json({ error: 'Enter a research question (at least 4 characters).' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a factual medical tourism research assistant. Summarize only publicly verifiable findings relevant to connecting international patients with Indian healthcare providers. Never fabricate statistics, revenue, or pricing; explicitly state when data is unavailable or unverified. Keep the summary concise (3–6 bullet points) in plain English for new startup employees.',
      input: queryText,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const summary = interaction.output_text?.trim() || '';
    const seen = new Set<string>();
    const sources: Array<{ url: string; title?: string }> = [];

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && isSafeExternalUrl(ann.url) && !seen.has(ann.url)) {
                seen.add(ann.url);
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    res.json({ summary, sources });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Grounded web search failed.';
    console.error('Grounded web search error:', msg);
    res.status(500).json({ error: `Web source search failed: ${msg}` });
  }
});

const RISK_IMPACT_RUBRIC = [
  'Minor friction: brief inconvenience, easily resolved with no financial or safety loss.',
  'Low impact: minor delay or extra support call, recoverable within normal operations.',
  'Moderate impact: lost lead, delayed schedule, or modest refund/rebooking expense.',
  'High impact: major revenue loss, legal exposure, chargeback, or reputational harm.',
  'Critical / ethical danger: direct risk to patient health, safety, rights, or existential legal liability.',
];

// Probabilistic Value Chain Risk Evaluator powered by gemini-decision-2 (v1beta Decisions API)
app.post('/api/decisions/evaluate-risk', async (req, res) => {
  const user = await verifyFirebaseIdToken(req);
  if (!user || !user.email_verified) {
    res.status(401).json({ error: 'Authentication required with a verified Firebase account.' });
    return;
  }

  if (!decisionsAi) {
    res.status(503).json({
      code: 'GEMINI_NOT_CONFIGURED',
      error: 'Gemini API is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const { corridor, stageTitle, perspective, title, problemSummary, founderImpact } = req.body ?? {};
  const cleanTitle = String(title || '').trim().slice(0, 200);
  const cleanProblem = String(problemSummary || '').trim().slice(0, 1200);
  if (!cleanTitle && !cleanProblem) {
    res.status(400).json({ error: 'Provide a risk scenario title or description to evaluate.' });
    return;
  }

  const payload = {
    corridor: String(corridor || 'United States to India').slice(0, 100),
    journey_stage: String(stageTitle || '').slice(0, 120),
    perspective: String(perspective || '').slice(0, 60),
    scenario_title: cleanTitle,
    problem_summary: cleanProblem,
    founder_impact: String(founderImpact || '').slice(0, 600),
  };

  try {
    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: [{ type: 'text', text: JSON.stringify(payload) }],
      questions: {
        likely_to_occur: {
          type: 'noul',
          instructions:
            'In an early-stage medical tourism startup coordinating cross-border elective procedures on this route, is this problem likely to happen at least once in every 10–20 patient journeys if no strong safeguard is in place?',
          criteria: {
            true_description: 'Common operational, psychological, competitive, legal, or travel friction on this route.',
            false_description: 'Rare edge case unlikely to occur routinely across typical elective cases.',
          },
        },
        ethical_safety_danger: {
          type: 'noul',
          instructions:
            'Does this scenario represent a serious ethical hazard where a human patient could face physical danger, delayed urgent care, unsafe travel, privacy exposure, or coercive billing?',
          criteria: {
            true_description: 'Threatens patient physical safety, medical ethics, informed consent, emergency care, or private health data.',
            false_description: 'Purely commercial, marketing, scheduling, or competitive issue with no direct harm to the patient.',
          },
        },
        impact_severity: {
          type: 'score',
          instructions: 'Rate the overall severity of this risk if it occurs without mitigation.',
          criteria: RISK_IMPACT_RUBRIC,
        },
      },
    });

    const answers = result.answers;
    if (!answers) {
      res.status(502).json({
        error: 'Decisions API returned no risk evaluation.',
        feedback: result.prompt_feedback ?? null,
      });
      return;
    }

    const likely = answers.likely_to_occur;
    const ethical = answers.ethical_safety_danger;
    const severity = answers.impact_severity;

    if (likely?.type !== 'noul' || ethical?.type !== 'noul' || severity?.type !== 'score') {
      res.status(502).json({ error: 'Unexpected Decisions API response format.' });
      return;
    }

    const topLevelEntry = Object.entries(severity.probabilities || {}).sort(([, a], [, b]) => b - a)[0]?.[0];

    res.json({
      likelihoodProbability: likely.noul,
      likelihoodConfidence: likely.confidence,
      ethicalDangerProbability: ethical.noul,
      ethicalDangerConfidence: ethical.confidence,
      impactRubricScore: severity.score,
      impactMaxScore: RISK_IMPACT_RUBRIC.length - 1,
      impactTopLabel: topLevelEntry ? severity.legend?.[topLevelEntry] || '' : '',
      model: 'gemini-decision-2',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Risk probability check failed.';
    console.error('Decisions risk evaluation error:', msg);
    res.status(500).json({ error: `Risk probability check failed: ${msg}` });
  }
});

// Form-Create Agent endpoint powered by Gemini Interactions API
app.post('/api/forms/generate', async (req, res) => {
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

  const { prompt, audience, corridor } = req.body ?? {};
  const cleanPrompt = String(prompt || '').trim().slice(0, 2000);
  const cleanAudience = String(audience || 'International Patient (Non-PHI)').trim().slice(0, 100);
  const cleanCorridor = String(corridor || 'United States → India').trim().slice(0, 100);

  if (cleanPrompt.length < 8) {
    res.status(400).json({ error: 'Describe the form goal (at least 8 characters) so the Form-Create Agent can build it.' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: [
        'You are the Form-Create Agent for MedTravel Intelligence, a cross-border medical tourism validation platform connecting international patients with Indian healthcare providers.',
        'Generate clean, practical operational intake or survey forms strictly compliant with Zero-PHI rules: NEVER include fields requesting medical records, clinical diagnoses, lab results, prescriptions, SSN/national IDs, passport numbers, or exact dates of birth.',
        'Allowed field types are strictly: text, textarea, number, email, date, select, radio, checkbox, url.',
        'For select or radio fields, always provide 2 to 6 clear choices in options. Return 4 to 10 concise, well-ordered fields.',
      ].join(' '),
      input: [
        `Target audience: ${cleanAudience}`,
        `Corridor focus: ${cleanCorridor}`,
        `User request: ${cleanPrompt}`,
      ].join('\n'),
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            zeroPhiNotice: { type: 'string' },
            fields: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  type: { type: 'string', enum: ['text', 'textarea', 'number', 'email', 'date', 'select', 'radio', 'checkbox', 'url'] },
                  required: { type: 'boolean' },
                  placeholder: { type: 'string' },
                  helperText: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                },
                required: ['label', 'type', 'required'],
              },
            },
          },
          required: ['title', 'description', 'zeroPhiNotice', 'fields'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '';
    if (!rawText) {
      res.status(502).json({ error: 'Form-Create Agent returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      form: {
        title: String(parsed.title || '').slice(0, 140),
        description: String(parsed.description || '').slice(0, 600),
        audience: cleanAudience,
        corridor: cleanCorridor,
        zeroPhiNotice: String(parsed.zeroPhiNotice || '').slice(0, 350),
        fields: Array.isArray(parsed.fields) ? parsed.fields.slice(0, 16) : [],
        createdByAgent: true,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Form generation failed.';
    console.error('Form-Create Agent error:', msg);
    res.status(500).json({ error: `Form generation failed: ${msg}` });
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
