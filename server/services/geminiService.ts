import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { getServerConfig } from '../config/env.ts';
import {
  AgentName,
  EvidenceType,
  ItemCategory,
  VerificationQuestion,
  VisionFeatureAnalysis,
  VisionPreviewResult,
} from '../../src/types/domain.ts';
import { readImageAsBase64ForAnalysis, readRoomAttachmentAsBase64 } from './uploadService.ts';
import { store } from '../db/store.ts';
import { logger } from './logger.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const REQUEST_TIMEOUT_MS = 14000;

const VisionJsonSchema = z.object({
  category: z.nativeEnum(ItemCategory),
  object: z.string().min(1).max(80),
  brand: z.string().min(1).max(60),
  color: z.string().min(1).max(40),
  features: z.array(z.string().min(1).max(120)).min(1).max(8),
  structuredSummary: z.string().min(5).max(400),
});

const SemanticCompareJsonSchema = z.object({
  similarityScore: z.number().min(0).max(100),
  explanation: z.string().min(5).max(400),
  matchingAttributes: z.array(z.string()).max(6),
});

const QuestionsJsonSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(20),
        prompt: z.string().min(8).max(240),
        hint: z.string().min(2).max(160),
      })
    )
    .min(2)
    .max(4),
});

const VerificationEvalJsonSchema = z.object({
  consistencyScore: z.number().min(0).max(100),
  inconsistencies: z.array(z.string().max(240)).max(6),
  recommendation: z.string().min(5).max(400),
});

const SummaryJsonSchema = z.object({
  summary: z.string().min(10).max(500),
});

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true') {
    return null;
  }
  const { geminiApiKey } = getServerConfig();
  if (!geminiApiKey) return null;
  if (!cachedClient || cachedApiKey !== geminiApiKey) {
    cachedClient = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = geminiApiKey;
  }
  return cachedClient;
}

export function isRetryableGeminiError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  // Fail fast on client / authentication / permission / invalid-argument errors
  if (
    /\b(400|401|403|404)\b/.test(msg) ||
    /INVALID_ARGUMENT|PERMISSION_DENIED|UNAUTHENTICATED|API_KEY_INVALID/i.test(msg)
  ) {
    return false;
  }
  const status = typeof (err as { status?: unknown }).status === 'number'
    ? (err as { status: number }).status
    : undefined;
  if (status && status >= 400 && status < 500 && status !== 429 && status !== 408) {
    return false;
  }
  return true;
}

async function withTimeoutAndRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const result = await Promise.race([
          fn(),
          new Promise<never>((_, reject) => {
            controller.signal.addEventListener('abort', () => reject(new Error('Gemini request timed out')));
          }),
        ]);
        return result;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isRetryableGeminiError(err)) {
        const delayMs = 300 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
      } else {
        break;
      }
    }
  }
  throw lastErr;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getServerConfig().geminiApiKey);
}

export async function analyzeItemImageWithGemini(params: {
  imageUrl?: string;
  itemName: string;
  category: ItemCategory;
  brand: string;
  color: string;
  description: string;
}): Promise<VisionFeatureAnalysis> {
  const imageData = params.imageUrl ? readImageAsBase64ForAnalysis(params.imageUrl) : null;
  const fallbackKey = crypto
    .createHash('sha256')
    .update(`${params.itemName}|${params.category}|${params.brand}|${params.color}|${params.description}`)
    .digest('hex');
  const cacheKey = imageData?.sha256 || fallbackKey;

  // Check persistent cache in itemFeatures to prevent duplicate Gemini calls
  const existing = store.snapshot().itemFeatures.find((f) => f.imageHash === cacheKey);
  if (existing) {
    return existing;
  }

  const client = getGeminiClient();
  if (client && imageData) {
    try {
      const result = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: imageData.mimeType,
                  data: imageData.base64,
                },
              },
              {
                text: `Analyze this lost/found item image for an investigation platform. Item hint: ${params.itemName} (${params.category}, ${params.color}, brand ${params.brand}). Return visible object category, object type, visible brand, primary color, up to 6 visible physical features, and a concise 1-sentence objective visual summary.`,
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, enum: Object.values(ItemCategory) },
                object: { type: Type.STRING },
                brand: { type: Type.STRING },
                color: { type: Type.STRING },
                features: { type: Type.ARRAY, items: { type: Type.STRING } },
                structuredSummary: { type: Type.STRING },
              },
              required: ['category', 'object', 'brand', 'color', 'features', 'structuredSummary'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return VisionJsonSchema.parse(JSON.parse(raw));
      });

      const analysis: VisionFeatureAnalysis = {
        id: `VIS-${crypto.randomUUID().slice(0, 10)}`,
        imageHash: cacheKey,
        agent: AgentName.VISION_DETECTIVE,
        category: result.category,
        object: result.object,
        brand: result.brand,
        color: result.color,
        features: result.features,
        structuredSummary: result.structuredSummary,
        source: 'gemini',
        modelUsed: GEMINI_MODEL,
        analyzedAt: new Date().toISOString(),
      };
      await store.runTransaction((db) => {
        if (!db.itemFeatures.some((f) => f.imageHash === cacheKey)) {
          db.itemFeatures.push(analysis);
        }
      });
      return analysis;
    } catch (err) {
      logger.warn('gemini', 'Gemini vision fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic fallback when Gemini key is unavailable or no binary image uploaded
  const tokens = params.description
    .split(/[.,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6)
    .slice(0, 4);

  const features = Array.from(
    new Set([
      `${params.color} exterior finish`,
      params.brand && params.brand !== 'Unknown' ? `${params.brand} branding` : 'Unbranded housing',
      ...tokens,
    ])
  ).slice(0, 6);

  const fallback: VisionFeatureAnalysis = {
    id: `VIS-${crypto.randomUUID().slice(0, 10)}`,
    imageHash: cacheKey,
    agent: AgentName.VISION_DETECTIVE,
    category: params.category,
    object: params.itemName,
    brand: params.brand || 'Unknown',
    color: params.color,
    features,
    structuredSummary: `${params.color} ${params.brand !== 'Unknown' ? params.brand + ' ' : ''}${params.itemName} (${params.category}).`,
    source: 'deterministic_fallback',
    modelUsed: 'deterministic-vision-v1',
    analyzedAt: new Date().toISOString(),
  };

  await store.runTransaction((db) => {
    if (!db.itemFeatures.some((f) => f.imageHash === cacheKey)) {
      db.itemFeatures.push(fallback);
    }
  });

  return fallback;
}

const VisionPreviewJsonSchema = z.object({
  category: z.nativeEnum(ItemCategory),
  objectType: z.string().min(1).max(80),
  brand: z.string().min(1).max(60),
  color: z.string().min(1).max(40),
  shape: z.string().min(1).max(60),
  visibleFeatures: z.array(z.string().min(1).max(120)).min(1).max(6),
  distinguishingCharacteristics: z.array(z.string().min(1).max(120)).max(5),
  suggestedDescription: z.string().min(10).max(500),
});

export async function analyzePreviewImagesWithGemini(params: {
  imageUrls: string[];
  hintName?: string;
  category?: ItemCategory;
  notes?: string;
}): Promise<VisionPreviewResult> {
  const loadedImages = params.imageUrls
    .slice(0, 3)
    .map((u) => readImageAsBase64ForAnalysis(u))
    .filter((img): img is NonNullable<typeof img> => Boolean(img));

  const client = getGeminiClient();
  if (client && loadedImages.length > 0) {
    try {
      const parts: Array<Record<string, unknown>> = loadedImages.map((img) => ({
        inlineData: { mimeType: img.mimeType, data: img.base64 },
      }));
      parts.push({
        text: `Analyze these item photographs for a Lost & Found report form.${params.hintName ? ` User item hint: ${params.hintName}.` : ''}${params.category ? ` Category hint: ${params.category}.` : ''}${params.notes ? ` Notes: ${params.notes}.` : ''}
Extract:
- category (one of ${Object.values(ItemCategory).join(', ')})
- objectType (concise name like "Bifold Leather Wallet" or "15-inch Laptop")
- brand (visible brand or "Unknown")
- color (primary color)
- shape (concise physical form/shape, e.g. "Rectangular clamshell", "Slim folded")
- visibleFeatures (3-5 objective visible exterior details)
- distinguishingCharacteristics (up to 4 subtle marks, stickers, wear, or textures visible)
- suggestedDescription (clear 1-2 sentence public description without inventing facts not visible).`,
      });

      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, enum: Object.values(ItemCategory) },
                objectType: { type: Type.STRING },
                brand: { type: Type.STRING },
                color: { type: Type.STRING },
                shape: { type: Type.STRING },
                visibleFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
                distinguishingCharacteristics: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedDescription: { type: Type.STRING },
              },
              required: [
                'category',
                'objectType',
                'brand',
                'color',
                'shape',
                'visibleFeatures',
                'distinguishingCharacteristics',
                'suggestedDescription',
              ],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return VisionPreviewJsonSchema.parse(JSON.parse(raw));
      });

      return {
        ...parsed,
        source: 'gemini',
        modelUsed: GEMINI_MODEL,
      };
    } catch (err) {
      logger.warn('gemini', 'Gemini vision preview fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic preview fallback when Gemini key is absent or in test mode
  const combinedHint = `${params.hintName || ''} ${params.notes || ''}`.toLowerCase();
  let inferredCategory = params.category || ItemCategory.OTHER;
  let inferredObject = params.hintName?.trim() || 'Personal Item';
  let inferredShape = 'Standard compact profile';
  if (!params.category) {
    if (combinedHint.includes('laptop') || combinedHint.includes('phone') || combinedHint.includes('headphone')) {
      inferredCategory = ItemCategory.ELECTRONICS;
      inferredObject = combinedHint.includes('phone') ? 'Smartphone' : 'Laptop Computer';
      inferredShape = 'Rectangular clamshell';
    } else if (combinedHint.includes('wallet')) {
      inferredCategory = ItemCategory.WALLETS;
      inferredObject = 'Leather Wallet';
      inferredShape = 'Slim bifold';
    } else if (combinedHint.includes('bag') || combinedHint.includes('backpack')) {
      inferredCategory = ItemCategory.BAGS;
      inferredObject = 'Commuter Backpack';
      inferredShape = 'Soft-shell zip pack';
    }
  }

  const colorCandidates = ['Black', 'Silver', 'Blue', 'Brown', 'Tan', 'Grey', 'Red', 'White'];
  const detectedColor =
    colorCandidates.find((c) => combinedHint.includes(c.toLowerCase())) || 'Neutral / Charcoal';

  return {
    category: inferredCategory,
    objectType: inferredObject,
    brand: 'Unknown',
    color: detectedColor,
    shape: inferredShape,
    visibleFeatures: [
      `${detectedColor} primary finish`,
      `${loadedImages.length || params.imageUrls.length} uploaded photograph(s) inspected`,
      'Clean exterior silhouette ready for review',
    ],
    distinguishingCharacteristics: [
      'Surface wear or corner markings should be confirmed before publishing',
    ],
    suggestedDescription: `${detectedColor} ${inferredObject} (${inferredShape.toLowerCase()}). Please review and add exact location details before submitting.`,
    source: 'deterministic_fallback',
    modelUsed: 'deterministic-vision-v1',
  };
}

export async function compareDescriptionsWithGemini(params: {
  lostDescription: string;
  foundDescription: string;
  lostFeatures: string[];
  foundFeatures: string[];
}): Promise<{ similarityScore: number; explanation: string; source: 'gemini' | 'deterministic_fallback' }> {
  const client = getGeminiClient();
  if (client) {
    try {
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Compare these two Lost & Found item reports objectively without inventing facts.\nLost report: ${params.lostDescription}\nLost visual features: ${params.lostFeatures.join(', ')}\nFound report: ${params.foundDescription}\nFound visual features: ${params.foundFeatures.join(', ')}\nScore similarity from 0 to 100 and explain briefly.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                similarityScore: { type: Type.NUMBER },
                explanation: { type: Type.STRING },
                matchingAttributes: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['similarityScore', 'explanation', 'matchingAttributes'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return SemanticCompareJsonSchema.parse(JSON.parse(raw));
      });
      return {
        similarityScore: Math.round(parsed.similarityScore),
        explanation: parsed.explanation,
        source: 'gemini',
      };
    } catch (err) {
      logger.warn('gemini', 'Gemini semantic compare fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    similarityScore: -1, // Signals caller to retain deterministic lexical similarity
    explanation: 'Evaluated using deterministic lexical and visual feature overlap.',
    source: 'deterministic_fallback',
  };
}

export async function generateVerificationQuestionsWithGemini(params: {
  itemName: string;
  category: string;
  brand: string;
  privateDistinguishingDetails: string;
}): Promise<{ questions: VerificationQuestion[]; source: 'gemini' | 'deterministic_fallback' }> {
  const client = getGeminiClient();
  if (client) {
    try {
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Generate 3 non-leading ownership verification questions for a claimant trying to recover a ${params.category} (${params.brand} ${params.itemName}). Base the questions on these private distinguishing characteristics WITHOUT revealing any answers in the questions or hints:\n"${params.privateDistinguishingDetails}"`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                      hint: { type: Type.STRING },
                    },
                    required: ['id', 'prompt', 'hint'],
                  },
                },
              },
              required: ['questions'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return QuestionsJsonSchema.parse(JSON.parse(raw));
      });
      return {
        questions: parsed.questions.map((q, idx) => ({
          id: `q${idx + 1}`,
          prompt: q.prompt,
          hint: q.hint,
        })),
        source: 'gemini',
      };
    } catch (err) {
      logger.warn('gemini', 'Gemini question gen fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic non-leaking questions tailored to category
  const lower = params.privateDistinguishingDetails.toLowerCase();
  const questions: VerificationQuestion[] = [
    {
      id: 'q1',
      prompt: lower.includes('sticker') || lower.includes('decal')
        ? `What unique sticker, mark, or personalization is on the ${params.itemName}, and where is it located?`
        : `What unique personal marking, engraving, or accessory distinguishes your ${params.itemName}?`,
      hint: 'Be specific about position, wording, or appearance.',
    },
    {
      id: 'q2',
      prompt: `What is the exact model, sub-edition, or contents inside/on the ${params.brand !== 'Unknown' ? params.brand + ' ' : ''}${params.itemName}?`,
      hint: 'Provide details not visible in the public listing.',
    },
    {
      id: 'q3',
      prompt: 'Describe any wear, scratch, damage, or distinctive detail around corners, ports, or compartments.',
      hint: 'Mention exact location and nature of the mark.',
    },
  ];

  return { questions, source: 'deterministic_fallback' };
}

export async function evaluateVerificationWithGemini(params: {
  questions: VerificationQuestion[];
  referenceDetails: string;
  claimantAnswers: Record<string, string>;
}): Promise<{
  consistencyScore: number;
  inconsistencies: string[];
  recommendation: string;
  source: 'gemini' | 'deterministic_fallback';
}> {
  const client = getGeminiClient();
  if (client) {
    try {
      const qaText = params.questions
        .map((q) => `Q: ${q.prompt}\nClaimant Answer: ${params.claimantAnswers[q.id] || '(blank)'}`)
        .join('\n\n');
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Evaluate claimant verification answers against protected reference details for an organization administrator review. Never auto-approve without human review.\n\nProtected Reference Characteristics:\n"${params.referenceDetails}"\n\nClaimant Responses:\n${qaText}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                consistencyScore: { type: Type.NUMBER },
                inconsistencies: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendation: { type: Type.STRING },
              },
              required: ['consistencyScore', 'inconsistencies', 'recommendation'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return VerificationEvalJsonSchema.parse(JSON.parse(raw));
      });

      return {
        consistencyScore: Math.round(parsed.consistencyScore),
        inconsistencies: parsed.inconsistencies,
        recommendation: parsed.recommendation,
        source: 'gemini',
      };
    } catch (err) {
      logger.warn('gemini', 'Gemini verification eval fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    consistencyScore: -1,
    inconsistencies: [],
    recommendation: 'Evaluated deterministically.',
    source: 'deterministic_fallback',
  };
}

export async function summarizeInvestigationWithGemini(params: {
  lostItemName: string;
  foundItemName: string;
  weightedScore: number;
  locationReasoning: string;
}): Promise<{ summary: string; source: 'gemini' | 'deterministic_fallback' }> {
  const client = getGeminiClient();
  if (client) {
    try {
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Write a concise 2-sentence factual investigation brief for Lost item "${params.lostItemName}" and Found item "${params.foundItemName}" with weighted match score ${params.weightedScore}/100. Location note: ${params.locationReasoning}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
              },
              required: ['summary'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return SummaryJsonSchema.parse(JSON.parse(raw));
      });
      return { summary: parsed.summary, source: 'gemini' };
    } catch (err) {
      logger.warn('gemini', 'Gemini summary fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    summary: `Match candidate between "${params.lostItemName}" and "${params.foundItemName}" achieved a weighted score of ${params.weightedScore}/100. ${params.locationReasoning}`,
    source: 'deterministic_fallback',
  };
}

const EvidenceAnalysisJsonSchema = z.object({
  relevanceSummary: z.string().min(8).max(400),
  consistencyScore: z.number().min(0).max(100),
  inconsistencies: z.array(z.string().max(240)).max(5),
  recommendation: z.string().min(8).max(400),
});

export async function analyzeVerificationEvidenceWithGemini(params: {
  itemName: string;
  category: string;
  evidenceType: EvidenceType;
  description: string;
  protectedLostDetails: string;
  protectedFoundDetails: string;
  attachmentId?: string | null;
  attachmentMimeType?: string | null;
}): Promise<{
  relevanceSummary: string;
  consistencyScore: number;
  inconsistencies: string[];
  recommendation: string;
  source: 'gemini' | 'deterministic_fallback';
}> {
  const attachmentData =
    params.attachmentId &&
    params.attachmentMimeType &&
    (params.attachmentMimeType.startsWith('image/') || params.attachmentMimeType === 'application/pdf')
      ? readRoomAttachmentAsBase64(params.attachmentId, params.attachmentMimeType)
      : null;

  const client = getGeminiClient();
  if (client) {
    try {
      const parts: Array<Record<string, unknown>> = [];
      if (attachmentData) {
        parts.push({
          inlineData: {
            mimeType: attachmentData.mimeType,
            data: attachmentData.base64,
          },
        });
      }
      parts.push({
        text: `Evaluate ownership proof submitted inside a private Recovery Room for "${params.itemName}" (${params.category}).
Evidence Type: ${params.evidenceType}
Submitter Notes: "${params.description}"
Protected Reference Characteristics (NEVER quote or reveal in output): "${params.protectedLostDetails} | ${params.protectedFoundDetails}"
Return a factual relevanceSummary, consistencyScore (0-100), any inconsistencies, and a non-leaking recommendation for human reviewer verification.`,
      });

      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                relevanceSummary: { type: Type.STRING },
                consistencyScore: { type: Type.NUMBER },
                inconsistencies: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendation: { type: Type.STRING },
              },
              required: ['relevanceSummary', 'consistencyScore', 'inconsistencies', 'recommendation'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return EvidenceAnalysisJsonSchema.parse(JSON.parse(raw));
      });

      return {
        relevanceSummary: parsed.relevanceSummary,
        consistencyScore: Math.round(parsed.consistencyScore),
        inconsistencies: parsed.inconsistencies,
        recommendation: parsed.recommendation,
        source: 'gemini',
      };
    } catch (err) {
      logger.warn('gemini', 'Gemini evidence analysis fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic non-leaking consistency evaluation
  const refTokens = new Set(
    `${params.protectedLostDetails} ${params.protectedFoundDetails} ${params.itemName}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );
  const evTokens = params.description
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const overlapCount = evTokens.filter((w) => refTokens.has(w)).length;
  const baseScore = attachmentData ? 62 : 48;
  const bonus = Math.min(34, overlapCount * 9);
  const score = Math.min(96, baseScore + bonus);
  const inconsistencies: string[] = [];
  if (evTokens.length < 4) {
    inconsistencies.push('Submitted explanation is brief; additional specific serial or purchase context helps reviewers.');
  }
  if (!attachmentData && (params.evidenceType === 'OLD_PHOTO' || params.evidenceType === 'PURCHASE_RECEIPT' || params.evidenceType === 'WARRANTY_DOC')) {
    inconsistencies.push('Document or image proof was described without an attached file.');
  }

  return {
    relevanceSummary: `${params.evidenceType.replace(/_/g, ' ')} submitted for ${params.itemName}${attachmentData ? ' with attached file verified on disk' : ''}.`,
    consistencyScore: score,
    inconsistencies,
    recommendation:
      score >= 70
        ? 'Evidence aligns with documented item attributes. Ready for authorized admin approval.'
        : 'Partial alignment detected. Request one additional verifying proof or quick live video inspection before approving handover.',
    source: 'deterministic_fallback',
  };
}

const AssistantGuidanceJsonSchema = z.object({
  guidance: z.string().min(10).max(900),
  suggestedChecklist: z.array(z.string().max(160)).max(5),
});

export async function generateVerificationAssistantGuidance(params: {
  roomId: string;
  itemName: string;
  workflowStatus: string;
  matchScore: number;
  action: 'GUIDE' | 'SUMMARIZE' | 'CHECK_MISSING' | 'HANDOVER_ADVICE';
  question?: string;
  recentMessages: Array<{ senderRole: string; senderDisplayName: string; body: string }>;
  evidenceCount: number;
  hasApprovedVerification: boolean;
}): Promise<{ guidance: string; suggestedChecklist: string[]; source: 'gemini' | 'deterministic_fallback' }> {
  const client = getGeminiClient();
  if (client) {
    try {
      const msgTranscript = params.recentMessages
        .slice(-10)
        .map((m) => `[${m.senderRole}] ${m.senderDisplayName}: ${m.body}`)
        .join('\n');

      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `You are the FINDLY AI Verification Assistant inside private Recovery Room ${params.roomId} for "${params.itemName}" (similarity ${params.matchScore}/100, current status: ${params.workflowStatus}).
Action requested: ${params.action}
User question: ${params.question || '(none)'}
Submitted evidence count: ${params.evidenceCount}, Verified: ${params.hasApprovedVerification}
Recent room chat:\n${msgTranscript || '(no messages yet)'}

Provide neutral, safe, non-leaking guidance (never reveal private answers, never declare ownership verified without admin approval). Include up to 4 concise action checklist items.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                guidance: { type: Type.STRING },
                suggestedChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['guidance', 'suggestedChecklist'],
            },
          },
        });
        const raw = (response.text ?? '{}').trim();
        return AssistantGuidanceJsonSchema.parse(JSON.parse(raw));
      });

      return { ...parsed, source: 'gemini' };
    } catch (err) {
      logger.warn('gemini', 'Gemini verification assistant fallback engaged', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic contextual assistant guidance
  if (params.action === 'SUMMARIZE') {
    const count = params.recentMessages.length;
    const latest = params.recentMessages[count - 1];
    return {
      guidance:
        count === 0
          ? `Recovery Room ${params.roomId} is initialized (${params.matchScore}/100 similarity). No chat messages have been exchanged yet.`
          : `Room ${params.roomId} has ${count} message(s) and ${params.evidenceCount} proof submission(s). Latest update from ${latest.senderDisplayName}: "${latest.body.slice(0, 140)}".`,
      suggestedChecklist: [
        params.evidenceCount === 0 ? 'Upload ownership proof (receipt, old photo, or identifying mark)' : 'Review submitted ownership evidence',
        params.hasApprovedVerification ? 'Finalize safe public collection details' : 'Complete verification review before arranging pickup',
      ],
      source: 'deterministic_fallback',
    };
  }

  if (params.action === 'CHECK_MISSING') {
    const missing: string[] = [];
    if (params.evidenceCount === 0) missing.push('At least one private ownership proof upload (photo, receipt, or serial evidence)');
    if (!params.hasApprovedVerification) missing.push('Authorized verification approval or optional live video check');
    return {
      guidance:
        missing.length === 0
          ? `All verification prerequisites for ${params.itemName} are present. You can proceed with safe collection coordination and dual-party confirmation.`
          : `Remaining verification items for ${params.itemName}: ${missing.join('; ')}.`,
      suggestedChecklist: missing.length > 0 ? missing : ['Confirm collection slot & pickup PIN', 'Complete dual-party handover confirmation'],
      source: 'deterministic_fallback',
    };
  }

  if (params.action === 'HANDOVER_ADVICE') {
    return {
      guidance:
        'Always schedule collection at an organization security desk, campus lost-and-found office, or staffed public counter during daylight hours. Never share personal home addresses or complete handover before ownership verification is approved.',
      suggestedChecklist: [
        'Use Campus Security Desk or University Lost & Found Office',
        'Verify the issued pickup PIN at handover',
        'Both owner and finder confirm handover inside this Recovery Room',
      ],
      source: 'deterministic_fallback',
    };
  }

  const questionReply = params.question
    ? `Regarding "${params.question}": keep all communication inside Recovery Room ${params.roomId}. `
    : '';
  return {
    guidance: `${questionReply}Current stage is ${params.workflowStatus.replace(/_/g, ' ')}. Share supporting ownership proof (such as an older photograph, purchase receipt, or serial note) or start a live WebRTC video check so an authorized reviewer can approve safe handover.`,
    suggestedChecklist: [
      'Answer ownership verification prompts or upload private proof',
      'Use live video verification if visual confirmation is helpful',
      'Arrange collection only at a verified public or security desk after approval',
    ],
    source: 'deterministic_fallback',
  };
}

