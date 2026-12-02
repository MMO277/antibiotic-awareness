"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.REQUIRED_QUESTION_IDS = exports.SERVER_ANSWER_KEY = exports.REQUIRED_EDUCATIONAL_SECTION_IDS = exports.RESEARCH_MAX_SCORE = void 0;
exports.validateAnswersPayload = validateAnswersPayload;
exports.validateRequiredContentSections = validateRequiredContentSections;
exports.scoreResearchAnswers = scoreResearchAnswers;
exports.RESEARCH_MAX_SCORE = 25;
/**
 * Exact 6 core educational content section IDs from contentData.ts (Learn.tsx).
 * Used on the server to validate that all required sections were explicitly confirmed.
 */
exports.REQUIRED_EDUCATIONAL_SECTION_IDS = [
    'what',
    'bacteria-virus',
    'resistance',
    'misuse',
    'safe-use',
    'roles',
];
exports.SERVER_ANSWER_KEY = {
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
exports.REQUIRED_QUESTION_IDS = Object.keys(exports.SERVER_ANSWER_KEY);
function validateAnswersPayload(answers) {
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
        return { valid: false, error: 'Answers payload must be an object map.' };
    }
    const map = answers;
    const providedKeys = Object.keys(map);
    if (providedKeys.length !== exports.REQUIRED_QUESTION_IDS.length) {
        return {
            valid: false,
            error: `Expected exactly ${exports.REQUIRED_QUESTION_IDS.length} answers, received ${providedKeys.length}.`,
        };
    }
    const normalized = {};
    for (const qId of exports.REQUIRED_QUESTION_IDS) {
        const val = map[qId];
        if (val !== 'A' && val !== 'B' && val !== 'C' && val !== 'D') {
            return { valid: false, error: `Missing or invalid answer for ${qId}.` };
        }
        normalized[qId] = val;
    }
    return { valid: true, normalized };
}
function validateRequiredContentSections(sectionsCompleted) {
    if (!Array.isArray(sectionsCompleted)) {
        return { valid: false, error: 'sectionsCompleted must be an array of section IDs.' };
    }
    const uniqueSet = new Set();
    const requiredSet = new Set(exports.REQUIRED_EDUCATIONAL_SECTION_IDS);
    for (const item of sectionsCompleted) {
        if (typeof item !== 'string' || !requiredSet.has(item)) {
            return { valid: false, error: `Invalid or unrecognized educational section ID: ${String(item)}` };
        }
        uniqueSet.add(item);
    }
    const missing = exports.REQUIRED_EDUCATIONAL_SECTION_IDS.filter((id) => !uniqueSet.has(id));
    if (missing.length > 0) {
        return {
            valid: false,
            error: `All ${exports.REQUIRED_EDUCATIONAL_SECTION_IDS.length} required educational sections must be confirmed. Missing: ${missing.join(', ')}.`,
        };
    }
    return { valid: true, normalized: [...exports.REQUIRED_EDUCATIONAL_SECTION_IDS] };
}
function scoreResearchAnswers(answers) {
    let score = 0;
    for (const qId of exports.REQUIRED_QUESTION_IDS) {
        const given = answers[qId];
        if (given !== 'D' && given === exports.SERVER_ANSWER_KEY[qId]) {
            score += 1;
        }
    }
    const percentage = Math.round((score / exports.RESEARCH_MAX_SCORE) * 10000) / 100;
    return {
        score,
        maxScore: exports.RESEARCH_MAX_SCORE,
        percentage,
    };
}
//# sourceMappingURL=researchAnswerKey.js.map