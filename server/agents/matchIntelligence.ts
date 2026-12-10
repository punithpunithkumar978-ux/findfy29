import crypto from 'crypto';
import {
  FoundItemPrivate,
  ItemCategory,
  LostItemPrivate,
  MatchCandidate,
  MatchScoreBreakdown,
  Organization,
} from '../../src/types/domain.ts';
import { compareDescriptionsWithGemini } from '../services/geminiService.ts';
import { runLocationDetective } from './locationDetective.ts';

// Explicit configurable weights summing to 1.0 (100%)
export const MATCH_WEIGHTS = {
  imageSimilarity: 0.30,
  descriptionSimilarity: 0.25,
  categoryMatch: 0.15,
  locationRelevance: 0.15,
  timestampRelevance: 0.10,
  brandAndColor: 0.05,
} as const;

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'of', 'to', 'and', 'or', 'for', 'with', 'near', 'was', 'is', 'left', 'found', 'item',
]);

export function tokenizeText(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
  );
}

export function computeLexicalSimilarity(textA: string, textB: string): number {
  const tokensA = tokenizeText(textA);
  const tokensB = tokenizeText(textB);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  if (union === 0) return 0;
  return Math.round((intersection / union) * 100);
}

export function computeCategoryScore(catA: ItemCategory, catB: ItemCategory): number {
  if (catA === catB) return 100;
  const relatedElectronics = new Set([ItemCategory.ELECTRONICS, ItemCategory.ACCESSORIES]);
  if (relatedElectronics.has(catA) && relatedElectronics.has(catB)) return 55;
  const relatedPersonal = new Set([ItemCategory.WALLETS, ItemCategory.BAGS, ItemCategory.DOCUMENTS]);
  if (relatedPersonal.has(catA) && relatedPersonal.has(catB)) return 40;
  return 0;
}

export function computeBrandAndColorScore(
  brandA: string,
  brandB: string,
  colorA: string,
  colorB: string
): number {
  const bA = brandA.trim().toLowerCase();
  const bB = brandB.trim().toLowerCase();
  const cA = colorA.trim().toLowerCase();
  const cB = colorB.trim().toLowerCase();

  let brandScore = 40;
  if (bA && bB && bA !== 'unknown' && bB !== 'unknown') {
    if (bA === bB || bA.includes(bB) || bB.includes(bA)) brandScore = 100;
    else brandScore = 0;
  }

  let colorScore = 30;
  if (cA && cB) {
    if (cA === cB || cA.includes(cB) || cB.includes(cA)) colorScore = 100;
    else {
      const wordsA = cA.split(/\s+/);
      const wordsB = cB.split(/\s+/);
      colorScore = wordsA.some((w) => wordsB.includes(w)) ? 75 : 0;
    }
  }

  return Math.round(brandScore * 0.5 + colorScore * 0.5);
}

export function computeImageFeatureSimilarity(
  lost: LostItemPrivate,
  found: FoundItemPrivate
): number {
  const featuresA = lost.visionAnalysis?.features || [];
  const featuresB = found.visionAnalysis?.features || [];
  const summaryA = `${lost.visionAnalysis?.structuredSummary || ''} ${lost.visionAnalysis?.object || ''} ${featuresA.join(' ')}`;
  const summaryB = `${found.visionAnalysis?.structuredSummary || ''} ${found.visionAnalysis?.object || ''} ${featuresB.join(' ')}`;

  if (!summaryA.trim() || !summaryB.trim()) {
    return lost.category === found.category ? 55 : 20;
  }

  const lexical = computeLexicalSimilarity(summaryA, summaryB);
  const objectBoost =
    lost.visionAnalysis?.object &&
    found.visionAnalysis?.object &&
    lost.visionAnalysis.object.toLowerCase() === found.visionAnalysis.object.toLowerCase()
      ? 25
      : 0;

  return Math.min(100, Math.round(lexical * 0.75 + objectBoost + (lost.category === found.category ? 20 : 0)));
}

export function computeWeightedScore(breakdown: MatchScoreBreakdown): number {
  const raw =
    breakdown.imageSimilarity * MATCH_WEIGHTS.imageSimilarity +
    breakdown.descriptionSimilarity * MATCH_WEIGHTS.descriptionSimilarity +
    breakdown.categoryMatch * MATCH_WEIGHTS.categoryMatch +
    breakdown.locationRelevance * MATCH_WEIGHTS.locationRelevance +
    breakdown.timestampRelevance * MATCH_WEIGHTS.timestampRelevance +
    breakdown.brandAndColor * MATCH_WEIGHTS.brandAndColor;

  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function canCompareAcrossOrgs(
  lostOrg: Organization | null,
  foundOrg: Organization | null
): boolean {
  // Independent community reports (neither scoped to an organization) can match each other.
  if (!lostOrg && !foundOrg) return true;
  if (!lostOrg || !foundOrg) return false;
  if (lostOrg.id === foundOrg.id) return true;
  return (
    lostOrg.crossOrgSearchAuthorized &&
    foundOrg.crossOrgSearchAuthorized &&
    lostOrg.authorizedPartnerOrgIds.includes(foundOrg.id) &&
    foundOrg.authorizedPartnerOrgIds.includes(lostOrg.id)
  );
}

export async function evaluateCandidatePair(params: {
  lost: LostItemPrivate;
  found: FoundItemPrivate;
  lostOrg: Organization | null;
  foundOrg: Organization | null;
  allowGeminiComparison?: boolean;
}): Promise<MatchCandidate | null> {
  const { lost, found, lostOrg, foundOrg } = params;

  // Deterministic pre-filters (org boundary + category gate + chronological check)
  if (!canCompareAcrossOrgs(lostOrg, foundOrg)) {
    return null;
  }

  const categoryMatch = computeCategoryScore(lost.category, found.category);
  if (categoryMatch === 0) {
    return null;
  }

  const locEval = runLocationDetective({
    lostLocation: lost.location,
    lostCoordinates: lost.coordinates,
    lostDate: lost.dateLost,
    lostTime: lost.approximateTime,
    foundLocation: found.foundLocation,
    foundCoordinates: found.coordinates,
    foundDate: found.dateFound,
    foundTime: found.approximateTime,
    lostOrg,
    foundOrg,
  });

  const brandAndColor = computeBrandAndColorScore(lost.brand, found.brand, lost.color, found.color);
  const imageSimilarity = computeImageFeatureSimilarity(lost, found);

  const lostFullPublic = `${lost.itemName} ${lost.brand} ${lost.color} ${lost.description}`;
  const foundFullPublic = `${found.itemName} ${found.brand} ${found.color} ${found.publicDescription}`;
  let descriptionSimilarity = computeLexicalSimilarity(lostFullPublic, foundFullPublic);
  // Boost if itemName shares core nouns
  const nameSim = computeLexicalSimilarity(lost.itemName, found.itemName);
  descriptionSimilarity = Math.min(100, Math.round(descriptionSimilarity * 0.65 + nameSim * 0.35));

  const preliminaryBreakdown: MatchScoreBreakdown = {
    imageSimilarity,
    descriptionSimilarity,
    categoryMatch,
    locationRelevance: locEval.locationScore,
    timestampRelevance: locEval.timestampScore,
    brandAndColor,
  };

  let preliminaryScore = computeWeightedScore(preliminaryBreakdown);
  let scoringSource: 'gemini_hybrid' | 'deterministic' = 'deterministic';
  let explanation = `Matched on ${lost.category} category (${categoryMatch}/100), ${lost.brand}/${lost.color} attributes (${brandAndColor}/100), and ${locEval.reasoning}`;

  // Gate expensive Gemini semantic comparison only to viable candidates (>= 50)
  if (params.allowGeminiComparison !== false && preliminaryScore >= 50) {
    const semantic = await compareDescriptionsWithGemini({
      lostDescription: lostFullPublic,
      foundDescription: foundFullPublic,
      lostFeatures: lost.visionAnalysis?.features || [],
      foundFeatures: found.visionAnalysis?.features || [],
    });
    if (semantic.source === 'gemini' && semantic.similarityScore >= 0) {
      preliminaryBreakdown.descriptionSimilarity = Math.round(
        descriptionSimilarity * 0.4 + semantic.similarityScore * 0.6
      );
      preliminaryScore = computeWeightedScore(preliminaryBreakdown);
      scoringSource = 'gemini_hybrid';
      explanation = `${semantic.explanation} (${locEval.reasoning})`;
    }
  }

  // Only surface meaningful candidates >= 45
  if (preliminaryScore < 45) {
    return null;
  }

  return {
    id: `MATCH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    lostItemId: lost.id,
    foundItemId: found.id,
    organizationId: lost.organizationId,
    weightedScore: preliminaryScore,
    breakdown: preliminaryBreakdown,
    distanceKm: locEval.distanceKm,
    hoursApart: locEval.hoursApart,
    locationReasoning: locEval.reasoning,
    matchExplanation: explanation,
    scoringSource,
    status: 'Potential Match',
    createdAt: new Date().toISOString(),
  };
}

export async function matchLostAgainstCandidates(params: {
  lost: LostItemPrivate;
  candidates: FoundItemPrivate[];
  organizations: Organization[];
  existingMatchKeys?: Set<string>;
  allowGeminiComparison?: boolean;
}): Promise<MatchCandidate[]> {
  if (!params.candidates || params.candidates.length === 0) {
    return [];
  }

  const lostOrg = params.organizations.find((o) => o.id === params.lost.organizationId) || null;
  const matches: MatchCandidate[] = [];

  for (const found of params.candidates) {
    const pairKey = `${params.lost.id}::${found.id}`;
    if (params.existingMatchKeys?.has(pairKey)) continue;

    const foundOrg = params.organizations.find((o) => o.id === found.organizationId) || null;
    const candidate = await evaluateCandidatePair({
      lost: params.lost,
      found,
      lostOrg,
      foundOrg,
      allowGeminiComparison: params.allowGeminiComparison,
    });
    if (candidate) {
      matches.push(candidate);
    }
  }

  return matches;
}

export async function matchFoundAgainstCandidates(params: {
  found: FoundItemPrivate;
  candidates: LostItemPrivate[];
  organizations: Organization[];
  existingMatchKeys?: Set<string>;
  allowGeminiComparison?: boolean;
}): Promise<MatchCandidate[]> {
  if (!params.candidates || params.candidates.length === 0) {
    return [];
  }

  const foundOrg = params.organizations.find((o) => o.id === params.found.organizationId) || null;
  const matches: MatchCandidate[] = [];

  for (const lost of params.candidates) {
    const pairKey = `${lost.id}::${params.found.id}`;
    if (params.existingMatchKeys?.has(pairKey)) continue;

    const lostOrg = params.organizations.find((o) => o.id === lost.organizationId) || null;
    const candidate = await evaluateCandidatePair({
      lost,
      found: params.found,
      lostOrg,
      foundOrg,
      allowGeminiComparison: params.allowGeminiComparison,
    });
    if (candidate) {
      matches.push(candidate);
    }
  }

  return matches;
}

