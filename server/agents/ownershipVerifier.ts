import { VerificationQuestion, VerificationState } from '../../src/types/domain.ts';
import {
  evaluateVerificationWithGemini,
  generateVerificationQuestionsWithGemini,
} from '../services/geminiService.ts';
import { computeLexicalSimilarity, tokenizeText } from './matchIntelligence.ts';

export async function generatePrivateVerificationQuestions(params: {
  itemName: string;
  category: string;
  brand: string;
  privateDistinguishingDetails: string;
}): Promise<{ questions: VerificationQuestion[]; source: 'gemini' | 'deterministic_fallback' }> {
  return generateVerificationQuestionsWithGemini(params);
}

export interface VerificationEvaluationResult {
  consistencyScore: number;
  inconsistencies: string[];
  recommendedState:
    | VerificationState.RECOMMENDED_FOR_REVIEW
    | VerificationState.ADDITIONAL_EVIDENCE_REQUIRED;
  recommendation: string;
  source: 'gemini' | 'deterministic_fallback';
}

export async function evaluateClaimantVerification(params: {
  questions: VerificationQuestion[];
  referenceDetails: string;
  lostPrivateDetails: string;
  claimantAnswers: Record<string, string>;
}): Promise<VerificationEvaluationResult> {
  const combinedReference = `${params.referenceDetails} ${params.lostPrivateDetails}`.trim();
  const combinedClaimant = Object.values(params.claimantAnswers).join(' ').trim();

  // Deterministic keyword & semantic token overlap baseline
  const refTokens = tokenizeText(combinedReference);
  const ansTokens = tokenizeText(combinedClaimant);
  const matchedTokens = Array.from(ansTokens).filter((t) => refTokens.has(t));
  const lexicalScore = computeLexicalSimilarity(combinedReference, combinedClaimant);
  const coverageRatio = refTokens.size > 0 ? Math.min(1, matchedTokens.length / Math.min(6, refTokens.size)) : 0;
  let score = Math.round(lexicalScore * 0.4 + coverageRatio * 100 * 0.6);

  const inconsistencies: string[] = [];
  for (const q of params.questions) {
    const ans = (params.claimantAnswers[q.id] || '').trim();
    if (ans.length < 3) {
      inconsistencies.push(`Insufficient detail provided for: "${q.prompt}"`);
    }
  }

  if (matchedTokens.length === 0) {
    inconsistencies.push('Claimant answers did not reference key private distinguishing markers on file.');
  }

  let recommendation =
    score >= 55
      ? `Claimant responses align with ${matchedTokens.length} private marker(s) on file. Recommended for organization administrator approval.`
      : 'Low alignment with protected item characteristics. Request additional proof of ownership before handover.';
  let source: 'gemini' | 'deterministic_fallback' = 'deterministic_fallback';

  // Augment with Gemini evaluation if configured
  const geminiEval = await evaluateVerificationWithGemini({
    questions: params.questions,
    referenceDetails: combinedReference,
    claimantAnswers: params.claimantAnswers,
  });

  if (geminiEval.source === 'gemini' && geminiEval.consistencyScore >= 0) {
    score = Math.round(score * 0.35 + geminiEval.consistencyScore * 0.65);
    if (geminiEval.inconsistencies.length > 0) {
      inconsistencies.push(...geminiEval.inconsistencies);
    }
    recommendation = geminiEval.recommendation;
    source = 'gemini';
  }

  const recommendedState =
    score >= 55 && inconsistencies.length <= 1
      ? VerificationState.RECOMMENDED_FOR_REVIEW
      : VerificationState.ADDITIONAL_EVIDENCE_REQUIRED;

  return {
    consistencyScore: Math.max(0, Math.min(100, score)),
    inconsistencies: Array.from(new Set(inconsistencies)).slice(0, 5),
    recommendedState,
    recommendation,
    source,
  };
}
