/**
 * Server-Side Authoritative Answer Key, Validation & Scoring Utility
 *
 * Deployed ONLY inside Firebase Cloud Functions (never bundled into client code).
 * Scoring rules:
 * - Correct answer = 1 point
 * - Incorrect answer = 0 points
 * - "I don't know" (D) = 0 points
 * - Maximum score = 25
 * - Knowledge percentage = (total correct answers / 25) * 100
 */

export type AnswerOptionKey = 'A' | 'B' | 'C' | 'D';

export const RESEARCH_MAX_SCORE = 25;

/**
 * Exact 6 core educational content section IDs from contentData.ts (Learn.tsx).
 * Used on the server to validate that all required sections were explicitly confirmed.
 */
export const REQUIRED_EDUCATIONAL_SECTION_IDS: readonly string[] = [
  'what',
  'bacteria-virus',
  'resistance',
  'misuse',
  'safe-use',
  'roles',
];

export const SERVER_ANSWER_KEY: Readonly<Record<string, AnswerOptionKey>> = {
  // Section A: Appropriate Antibiotic Use
  q1: 'B',
  q2: 'C',
  q3: 'A',
  q4: 'B',
  q5: 'C',
  q6: 'A',
  // Section B: Common Forms of Antibiotic Misuse
  q7: 'B',
  q8: 'B',
  q9: 'C',
  q10: 'B',
  q11: 'C',
  q12: 'B',
  // Section C: Mechanisms and Consequences of Antimicrobial Resistance
  q13: 'B',
  q14: 'A',
  q15: 'A',
  q16: 'A',
  q17: 'A',
  q18: 'A',
  q19: 'A',
  // Section D: Relevant Decision-Making Situations
  q20: 'C',
  q21: 'B',
  q22: 'C',
  q23: 'C',
  q24: 'B',
  q25: 'C',
};

export const REQUIRED_QUESTION_IDS: readonly string[] = Object.keys(SERVER_ANSWER_KEY);

export function validateAnswersPayload(
  answers: unknown
): { valid: true; normalized: Record<string, AnswerOptionKey> } | { valid: false; error: string } {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    return { valid: false, error: 'Answers payload must be an object map.' };
  }
  const map = answers as Record<string, unknown>;
  const providedKeys = Object.keys(map);
  if (providedKeys.length !== REQUIRED_QUESTION_IDS.length) {
    return {
      valid: false,
      error: `Expected exactly ${REQUIRED_QUESTION_IDS.length} answers, received ${providedKeys.length}.`,
    };
  }

  const normalized: Record<string, AnswerOptionKey> = {};
  for (const qId of REQUIRED_QUESTION_IDS) {
    const val = map[qId];
    if (val !== 'A' && val !== 'B' && val !== 'C' && val !== 'D') {
      return { valid: false, error: `Missing or invalid answer for ${qId}.` };
    }
    normalized[qId] = val;
  }

  return { valid: true, normalized };
}

export function validateRequiredContentSections(
  sectionsCompleted: unknown
): { valid: true; normalized: string[] } | { valid: false; error: string } {
  if (!Array.isArray(sectionsCompleted)) {
    return { valid: false, error: 'sectionsCompleted must be an array of section IDs.' };
  }

  const uniqueSet = new Set<string>();
  const requiredSet = new Set<string>(REQUIRED_EDUCATIONAL_SECTION_IDS);

  for (const item of sectionsCompleted) {
    if (typeof item !== 'string' || !requiredSet.has(item)) {
      return { valid: false, error: `Invalid or unrecognized educational section ID: ${String(item)}` };
    }
    uniqueSet.add(item);
  }

  const missing = REQUIRED_EDUCATIONAL_SECTION_IDS.filter((id) => !uniqueSet.has(id));
  if (missing.length > 0) {
    return {
      valid: false,
      error: `All ${REQUIRED_EDUCATIONAL_SECTION_IDS.length} required educational sections must be confirmed. Missing: ${missing.join(', ')}.`,
    };
  }

  return { valid: true, normalized: [...REQUIRED_EDUCATIONAL_SECTION_IDS] };
}

export function scoreResearchAnswers(answers: Record<string, AnswerOptionKey>): {
  score: number;
  maxScore: number;
  percentage: number;
} {
  let score = 0;
  for (const qId of REQUIRED_QUESTION_IDS) {
    const given = answers[qId];
    if (given !== 'D' && given === SERVER_ANSWER_KEY[qId]) {
      score += 1;
    }
  }
  const percentage = Math.round((score / RESEARCH_MAX_SCORE) * 10000) / 100;
  return {
    score,
    maxScore: RESEARCH_MAX_SCORE,
    percentage,
  };
}
