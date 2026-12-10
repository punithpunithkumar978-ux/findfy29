import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calculateHaversineKm,
  computeTimestampRelevanceScore,
  runLocationDetective,
} from '../../server/agents/locationDetective.ts';
import {
  canCompareAcrossOrgs,
  computeBrandAndColorScore,
  computeCategoryScore,
  computeLexicalSimilarity,
  computeWeightedScore,
  matchFoundAgainstCandidates,
  matchLostAgainstCandidates,
} from '../../server/agents/matchIntelligence.ts';
import { evaluateClaimantVerification } from '../../server/agents/ownershipVerifier.ts';
import * as geminiService from '../../server/services/geminiService.ts';
import {
  FoundItemPrivate,
  ItemCategory,
  LostItemPrivate,
  Organization,
  OrganizationType,
  VerificationState,
} from '../../src/types/domain.ts';

describe('Location Detective & Timestamp Analysis', () => {
  it('computes accurate Haversine distance between campus buildings', () => {
    const library = { lat: 12.9716, lng: 77.5946 };
    const canteen = { lat: 12.9729, lng: 77.5961 };
    const dist = calculateHaversineKm(library, canteen);
    expect(dist).toBeGreaterThan(0.15);
    expect(dist).toBeLessThan(0.35);
  });

  it('scores nearby timestamps highly and penalizes impossible chronology', () => {
    const close = computeTimestampRelevanceScore('2026-12-09', '14:15', '2026-12-09', '15:05');
    expect(close.chronologicalValid).toBe(true);
    expect(close.score).toBeGreaterThanOrEqual(90);

    const inverted = computeTimestampRelevanceScore('2026-12-09', '18:00', '2026-12-09', '10:00');
    expect(inverted.chronologicalValid).toBe(false);
    expect(inverted.score).toBe(10);
  });

  it('produces deterministic location reasoning without inventing missing coordinates', () => {
    const res = runLocationDetective({
      lostLocation: 'North Gate Reception',
      lostCoordinates: null,
      lostDate: '2026-12-09',
      lostTime: '12:00',
      foundLocation: 'North Gate Desk',
      foundCoordinates: null,
      foundDate: '2026-12-09',
      foundTime: '13:00',
      lostOrg: null,
      foundOrg: null,
    });
    expect(res.distanceKm).toBeNull();
    expect(res.locationScore).toBeGreaterThanOrEqual(80);
  });
});

describe('Match Intelligence Scoring & Org Isolation', () => {
  it('scores identical and related categories deterministically', () => {
    expect(computeCategoryScore(ItemCategory.ELECTRONICS, ItemCategory.ELECTRONICS)).toBe(100);
    expect(computeCategoryScore(ItemCategory.ELECTRONICS, ItemCategory.ACCESSORIES)).toBe(55);
    expect(computeCategoryScore(ItemCategory.ELECTRONICS, ItemCategory.CLOTHING)).toBe(0);
  });

  it('computes normalized weighted match scores (0-100)', () => {
    const score = computeWeightedScore({
      imageSimilarity: 90,
      descriptionSimilarity: 80,
      categoryMatch: 100,
      locationRelevance: 92,
      timestampRelevance: 96,
      brandAndColor: 100,
    });
    expect(score).toBe(90);
  });

  it('computes brand, color, and lexical text similarity', () => {
    expect(computeBrandAndColorScore('HP', 'HP', 'Black', 'Matte Black')).toBe(100);
    expect(computeBrandAndColorScore('HP', 'Dell', 'Black', 'Silver')).toBe(0);
    expect(
      computeLexicalSimilarity('Black HP Pavilion laptop in library', 'Matte black HP laptop')
    ).toBeGreaterThan(40);
  });

  it('enforces organization isolation unless both partners authorize cross-org search', () => {
    const orgA: Organization = {
      id: 'org-a',
      name: 'Org A',
      type: OrganizationType.UNIVERSITY,
      city: 'City',
      crossOrgSearchAuthorized: true,
      authorizedPartnerOrgIds: ['org-b'],
      locations: [],
      createdAt: new Date().toISOString(),
    };
    const orgB: Organization = {
      ...orgA,
      id: 'org-b',
      authorizedPartnerOrgIds: ['org-a'],
    };
    const orgC: Organization = {
      ...orgA,
      id: 'org-c',
      crossOrgSearchAuthorized: false,
      authorizedPartnerOrgIds: [],
    };

    expect(canCompareAcrossOrgs(orgA, orgA)).toBe(true);
    expect(canCompareAcrossOrgs(orgA, orgB)).toBe(true);
    expect(canCompareAcrossOrgs(orgA, orgC)).toBe(false);
    expect(canCompareAcrossOrgs(null, null)).toBe(true);
    expect(canCompareAcrossOrgs(orgA, null)).toBe(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns an empty match list without calling Gemini when zero candidates exist', async () => {
    const geminiSpy = vi.spyOn(geminiService, 'compareDescriptionsWithGemini');

    const lostFixture: LostItemPrivate = {
      id: 'LOST-ZERO-1',
      reporterId: 'USR-1',
      reporterName: 'Alex',
      organizationId: '',
      organizationName: 'Independent Community',
      itemName: 'Silver Watch',
      category: ItemCategory.ACCESSORIES,
      brand: 'Seiko',
      color: 'Silver',
      description: 'Silver wristwatch left near lobby.',
      dateLost: '2026-12-09',
      approximateTime: '10:00',
      location: 'Main Lobby',
      coordinates: null,
      imageUrls: [],
      visionAnalysis: null,
      status: 'Active',
      privateIdentifyingCharacteristics: 'Engraved date on backplate',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const foundFixture: FoundItemPrivate = {
      id: 'FOUND-ZERO-1',
      finderId: 'USR-2',
      finderName: 'Sam',
      organizationId: '',
      organizationName: 'Independent Community',
      itemName: 'Silver Watch',
      category: ItemCategory.ACCESSORIES,
      brand: 'Seiko',
      color: 'Silver',
      publicDescription: 'Silver wristwatch found near lobby.',
      foundLocation: 'Main Lobby',
      dateFound: '2026-12-09',
      approximateTime: '11:00',
      coordinates: null,
      imageUrls: [],
      custodyLocation: 'Reception',
      visionAnalysis: null,
      status: 'Available',
      privateDistinguishingCharacteristics: 'Engraved date on backplate',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const lostMatches = await matchLostAgainstCandidates({
      lost: lostFixture,
      candidates: [],
      organizations: [],
    });
    expect(lostMatches).toEqual([]);

    const foundMatches = await matchFoundAgainstCandidates({
      found: foundFixture,
      candidates: [],
      organizations: [],
    });
    expect(foundMatches).toEqual([]);
    expect(geminiSpy).not.toHaveBeenCalled();
  });
});

describe('Ownership Verifier Deterministic Evaluation', () => {
  it('recommends review when claimant answers match private details and flags weak answers', async () => {
    const good = await evaluateClaimantVerification({
      questions: [
        { id: 'q1', prompt: 'Sticker details?', hint: 'Corner' },
        { id: 'q2', prompt: 'Model?', hint: 'Series' },
      ],
      referenceDetails: 'Silver circular robotics sticker on bottom-left corner, HP Pavilion 15, scuff near USB-C port',
      lostPrivateDetails: 'HP Pavilion 15-eg2009TU with silver robotics sticker',
      claimantAnswers: {
        q1: 'Silver circular robotics sticker on the bottom-left corner',
        q2: 'HP Pavilion 15 with a scuff near the USB-C port',
      },
    });
    expect(good.consistencyScore).toBeGreaterThanOrEqual(55);
    expect(good.recommendedState).toBe(VerificationState.RECOMMENDED_FOR_REVIEW);

    const bad = await evaluateClaimantVerification({
      questions: [
        { id: 'q1', prompt: 'Sticker details?', hint: 'Corner' },
        { id: 'q2', prompt: 'Model?', hint: 'Series' },
      ],
      referenceDetails: 'Silver circular robotics sticker on bottom-left corner, HP Pavilion 15',
      lostPrivateDetails: 'HP Pavilion 15',
      claimantAnswers: {
        q1: 'Blue apple logo',
        q2: 'MacBook Air',
      },
    });
    expect(bad.recommendedState).toBe(VerificationState.ADDITIONAL_EVIDENCE_REQUIRED);
  });
});

describe('Gemini Client Resilience & Fail-Fast Classification', () => {
  it('fails fast on client/auth errors (400/401/403/404) and retries transient errors (429/500/503)', () => {
    expect(geminiService.isRetryableGeminiError(new Error('400 INVALID_ARGUMENT: bad schema'))).toBe(false);
    expect(geminiService.isRetryableGeminiError(new Error('401 UNAUTHENTICATED: API_KEY_INVALID'))).toBe(false);
    expect(geminiService.isRetryableGeminiError(new Error('403 PERMISSION_DENIED'))).toBe(false);
    expect(geminiService.isRetryableGeminiError(Object.assign(new Error('Not Found'), { status: 404 }))).toBe(false);

    expect(geminiService.isRetryableGeminiError(new Error('429 RESOURCE_EXHAUSTED'))).toBe(true);
    expect(geminiService.isRetryableGeminiError(Object.assign(new Error('Service Unavailable'), { status: 503 }))).toBe(true);
    expect(geminiService.isRetryableGeminiError(new Error('Gemini request timed out'))).toBe(true);
  });
});
