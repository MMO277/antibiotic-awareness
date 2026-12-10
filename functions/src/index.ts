/**
 * Firebase Cloud Functions — Independent Nursing Research Study Trusted Backend
 *
 * Security, Ethics & Abuse Protection Guarantees:
 * - Ethics Approval Enforcement: Every participant-facing endpoint verifies that if
 *   `status === 'active'`, `ethicsApprovalStatus === 'approved'` AND `ethicsApprovalRef`
 *   is a non-empty official reference. Unapproved active studies fail closed (HTTP 403).
 *   `test_mode` remains available for technical testing with `testModeRecord: true`.
 * - Fail-Closed Privacy-Preserving Rate Limiting: All 6 public endpoints require
 *   `RESEARCH_RATE_LIMIT_SALT` from Firebase Secret Manager and enforce two-layer
 *   rate limiting (in-memory + distributed `research_private/` transaction). If the
 *   secret is missing or the distributed transaction fails, endpoints fail closed
 *   with HTTP 503 and a clear retry message.
 * - Authoritative Server-Side Workflow & Scoring: Server generates random `AMR-XXXX-XXXX`
 *   codes, enforces strict monotonic stage transitions, validates exact 6 required
 *   educational content sections, validates exact 25 questions, blocks duplicates via
 *   Firestore transactions, and computes authoritative scores strictly server-side.
 */

import * as crypto from 'crypto';
import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { mintCustomTokenFromGoogle } from './googleSignIn';
import { defineSecret } from 'firebase-functions/params';
import {
  enforcePrivacyPreservingRateLimit,
  RateLimitPolicy,
} from './rateLimiter';
import {
  ExportFormat,
  ExportScope,
  generateResearchXlsxBuffer,
  prepareResearchExportDataset,
  RawParticipantDoc,
  RawResponseDoc,
  serializeSheetToCsv,
} from './researchExportEngine';
import {
  REQUIRED_EDUCATIONAL_SECTION_IDS,
  scoreResearchAnswers,
  validateAnswersPayload,
  validateRequiredContentSections,
} from './researchAnswerKey';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();

/** Required Firebase Secret Manager secret (no hardcoded default). */
const RESEARCH_RATE_LIMIT_SALT = defineSecret('RESEARCH_RATE_LIMIT_SALT');

const FUNCTION_OPTIONS = {
  cors: true,
  maxInstances: 10,
  secrets: [RESEARCH_RATE_LIMIT_SALT],
};

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

const RATE_POLICIES: Record<string, RateLimitPolicy> = {
  register: { endpoint: 'register', maxRequests: 15, windowMs: FIFTEEN_MINUTES_MS },
  background: { endpoint: 'background', maxRequests: 20, windowMs: FIFTEEN_MINUTES_MS },
  contentReview: { endpoint: 'content_review', maxRequests: 20, windowMs: FIFTEEN_MINUTES_MS },
  assessment: { endpoint: 'assessment', maxRequests: 20, windowMs: FIFTEEN_MINUTES_MS },
  withdraw: { endpoint: 'withdraw', maxRequests: 15, windowMs: FIFTEEN_MINUTES_MS },
  resume: { endpoint: 'resume', maxRequests: 10, windowMs: FIFTEEN_MINUTES_MS },
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_REGEX = /^AMR-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const VALID_AGE_GROUPS = new Set(['18-24', '25-34', '35-44', '45-54', '55+']);
const VALID_GENDERS = new Set(['male', 'female', 'prefer_not_to_say']);
const VALID_EDUCATION = new Set([
  'no_formal',
  'primary',
  'preparatory',
  'secondary',
  'university',
  'postgraduate',
]);
const VALID_PREV_ABX = new Set(['yes', 'no', 'not_sure']);
const VALID_GOVERNORATES = new Set([
  'cairo',
  'giza',
  'alexandria',
  'dakahlia',
  'red_sea',
  'beheira',
  'faiyum',
  'gharbia',
  'ismailia',
  'monufia',
  'minya',
  'qalyubia',
  'new_valley',
  'suez',
  'aswan',
  'asyut',
  'beni_suef',
  'port_said',
  'damietta',
  'sharqia',
  'south_sinai',
  'kafr_el_sheikh',
  'matrouh',
  'luxor',
  'qena',
  'north_sinai',
  'sohag',
]);

function generateServerAnonymousCode(): string {
  const bytes = crypto.randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i += 1) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `AMR-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

function readConfiguredRateLimitSecret(): string | undefined {
  try {
    return RESEARCH_RATE_LIMIT_SALT.value();
  } catch {
    return process.env.RESEARCH_RATE_LIMIT_SALT;
  }
}

async function applyRateLimitOrRespond(
  req: { headers: Record<string, string | string[] | undefined>; ip?: string },
  res: {
    set: (field: string, value: string) => unknown;
    status: (code: number) => { json: (body: Record<string, unknown>) => unknown };
  },
  policy: RateLimitPolicy
): Promise<boolean> {
  const secret = readConfiguredRateLimitSecret();
  const rl = await enforcePrivacyPreservingRateLimit(
    db,
    req.headers,
    req.ip,
    policy,
    secret
  );
  if (!rl.allowed) {
    res.set('Retry-After', String(rl.retryAfterSeconds));
    res.status(rl.httpStatus).json({
      code: rl.errorCode || (rl.httpStatus === 503 ? 'security_check_unavailable' : 'rate_limited'),
      error:
        rl.errorMessage ||
        (rl.httpStatus === 503
          ? 'Service temporarily unavailable. Please retry in a moment.'
          : 'Too many requests. Please wait a few minutes before trying again.'),
      retryAfterSeconds: rl.retryAfterSeconds,
    });
    return false;
  }
  return true;
}

export interface EvaluatedStudyStatus {
  open: boolean;
  status: string;
  testMode: boolean;
  errorCode?: 'ethics_approval_required' | 'study_closed';
  errorMessage?: string;
}

export function evaluateStudyGovernanceRecord(
  data: Record<string, unknown> | null | undefined
): EvaluatedStudyStatus {
  if (!data) {
    return { open: true, status: 'test_mode', testMode: true };
  }
  const status = typeof data.status === 'string' ? data.status : 'test_mode';

  if (status === 'test_mode') {
    return { open: true, status: 'test_mode', testMode: true };
  }

  if (status === 'active') {
    const ethicsStatus = data.ethicsApprovalStatus;
    const ethicsRef =
      typeof data.ethicsApprovalRef === 'string' ? data.ethicsApprovalRef.trim() : '';

    if (ethicsStatus !== 'approved' || ethicsRef.length === 0) {
      return {
        open: false,
        status: 'active_unapproved',
        testMode: false,
        errorCode: 'ethics_approval_required',
        errorMessage:
          'Active study participation is blocked until ethicsApprovalStatus is "approved" and an official ethicsApprovalRef is configured.',
      };
    }

    return { open: true, status: 'active', testMode: false };
  }

  return {
    open: false,
    status,
    testMode: false,
    errorCode: 'study_closed',
    errorMessage: `Study is currently ${status}.`,
  };
}

async function getStudyStatus(studyId: string): Promise<EvaluatedStudyStatus> {
  const snap = await db.collection('research_studies').doc(studyId).get();
  return evaluateStudyGovernanceRecord(snap.exists ? snap.data() : null);
}

/**
 * POST /registerResearchParticipant
 */
export const registerResearchParticipant = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const allowed = await applyRateLimitOrRespond(
    req as { headers: Record<string, string | string[] | undefined>; ip?: string },
    res,
    RATE_POLICIES.register
  );
  if (!allowed) return;

  const {
    studyId,
    languageUsed,
    consentAccepted,
    ageConfirmed18Plus,
    egyptianCommunityConfirmed,
  } = req.body || {};

  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Invalid studyId' });
    return;
  }
  if (
    consentAccepted !== true ||
    ageConfirmed18Plus !== true ||
    egyptianCommunityConfirmed !== true
  ) {
    res.status(403).json({
      code: 'eligibility_required',
      error: 'Age 18+, Egyptian community eligibility, and electronic consent are required',
    });
    return;
  }

  const studyState = await getStudyStatus(studyId);
  if (!studyState.open) {
    res.status(403).json({
      code: studyState.errorCode || 'study_closed',
      error: studyState.errorMessage || `Study is currently ${studyState.status}`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const normalizedLang = languageUsed === 'en' ? 'en' : 'ar';

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const participantCode = generateServerAnonymousCode();
    const docRef = db.collection('research_participants').doc(participantCode);

    try {
      const record = {
        participantCode,
        studyId,
        stage: 'background',
        languageUsed: normalizedLang,
        consentAccepted: true,
        ageConfirmed18Plus: true,
        egyptianCommunityConfirmed: true,
        consentTimestamp: nowIso,
        preTestSubmitted: false,
        postTestSubmitted: false,
        testModeRecord: studyState.testMode,
        withdrawn: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.runTransaction(async (tx) => {
        const existing = await tx.get(docRef);
        if (existing.exists) {
          throw new Error('CODE_COLLISION');
        }
        tx.set(docRef, {
          ...record,
          serverCreatedAt: admin.firestore.FieldValue.serverTimestamp(),
          serverUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });

      res.status(201).json({ success: true, participant: record });
      return;
    } catch (err) {
      if (err instanceof Error && err.message === 'CODE_COLLISION') {
        continue;
      }
      res.status(500).json({ code: 'server_error', error: 'Failed to register participant' });
      return;
    }
  }

  res.status(500).json({ code: 'code_generation_failed', error: 'Could not allocate unique code' });
});

/**
 * POST /saveResearchBackground
 */
export const saveResearchBackground = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const allowed = await applyRateLimitOrRespond(
    req as { headers: Record<string, string | string[] | undefined>; ip?: string },
    res,
    RATE_POLICIES.background
  );
  if (!allowed) return;

  const { studyId, participantCode, background } = req.body || {};
  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Invalid studyId' });
    return;
  }
  if (typeof participantCode !== 'string' || !CODE_REGEX.test(participantCode)) {
    res.status(400).json({ code: 'invalid_code', error: 'Invalid participantCode' });
    return;
  }
  if (
    !background ||
    !VALID_AGE_GROUPS.has(background.ageGroup) ||
    !VALID_GENDERS.has(background.gender) ||
    !VALID_EDUCATION.has(background.educationLevel) ||
    !VALID_GOVERNORATES.has(background.governorate) ||
    !VALID_PREV_ABX.has(background.previousAntibioticUse)
  ) {
    res.status(400).json({
      code: 'invalid_background',
      error: 'All 5 Tool I background fields must contain valid values',
    });
    return;
  }

  const studyState = await getStudyStatus(studyId);
  if (!studyState.open) {
    res.status(403).json({
      code: studyState.errorCode || 'study_closed',
      error: studyState.errorMessage || `Study is ${studyState.status}`,
    });
    return;
  }

  const docRef = db.collection('research_participants').doc(participantCode);
  const nowIso = new Date().toISOString();

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) throw new Error('NOT_FOUND');
      const data = snap.data()!;
      if (data.studyId !== studyId || data.withdrawn === true) {
        throw new Error('INVALID_STATE');
      }
      if (
        data.stage !== 'background' ||
        data.preTestSubmitted === true ||
        data.postTestSubmitted === true
      ) {
        throw new Error('STAGE_VIOLATION');
      }

      tx.update(docRef, {
        background: {
          ageGroup: background.ageGroup,
          gender: background.gender,
          educationLevel: background.educationLevel,
          governorate: background.governorate,
          previousAntibioticUse: background.previousAntibioticUse,
        },
        backgroundSubmittedAt: nowIso,
        stage: 'pre_test',
        updatedAt: nowIso,
        serverUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    res.status(200).json({ success: true, stage: 'pre_test', backgroundSubmittedAt: nowIso });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SERVER_ERROR';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ code: 'not_found', error: 'Participant not found' });
      return;
    }
    if (code === 'STAGE_VIOLATION' || code === 'INVALID_STATE') {
      res.status(409).json({
        code: 'stage_violation',
        error: 'Background information can only be saved once during the background stage',
      });
      return;
    }
    res.status(500).json({ code: 'server_error', error: 'Failed to save background information' });
  }
});

/**
 * POST /confirmResearchContentReview
 */
export const confirmResearchContentReview = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const allowed = await applyRateLimitOrRespond(
    req as { headers: Record<string, string | string[] | undefined>; ip?: string },
    res,
    RATE_POLICIES.contentReview
  );
  if (!allowed) return;

  const { studyId, participantCode, sectionsCompleted, participantConfirmedReview } = req.body || {};
  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Invalid studyId' });
    return;
  }
  if (typeof participantCode !== 'string' || !CODE_REGEX.test(participantCode)) {
    res.status(400).json({ code: 'invalid_code', error: 'Invalid participantCode' });
    return;
  }
  if (participantConfirmedReview !== true) {
    res.status(400).json({
      code: 'confirmation_required',
      error: 'Explicit participant review confirmation is required',
    });
    return;
  }

  const sectionValidation = validateRequiredContentSections(sectionsCompleted);
  if (!sectionValidation.valid) {
    res.status(400).json({
      code: 'incomplete_content_sections',
      error: sectionValidation.error,
    });
    return;
  }

  const studyState = await getStudyStatus(studyId);
  if (!studyState.open) {
    res.status(403).json({
      code: studyState.errorCode || 'study_closed',
      error: studyState.errorMessage || `Study is ${studyState.status}`,
    });
    return;
  }

  const docRef = db.collection('research_participants').doc(participantCode);
  const nowIso = new Date().toISOString();

  const reviewRecord = {
    participantCode,
    sectionsCompleted: sectionValidation.normalized,
    totalCoreSections: REQUIRED_EDUCATIONAL_SECTION_IDS.length,
    allRequiredSectionsConfirmed: true,
    reviewConfirmationType: 'participant_self_confirmation',
    confirmed: true,
    confirmedAt: nowIso,
  };

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) throw new Error('NOT_FOUND');
      const data = snap.data()!;
      if (data.studyId !== studyId || data.withdrawn === true) {
        throw new Error('INVALID_STATE');
      }
      if (
        data.stage !== 'content_review' ||
        data.preTestSubmitted !== true ||
        data.postTestSubmitted === true
      ) {
        throw new Error('STAGE_VIOLATION');
      }

      tx.update(docRef, {
        contentReview: reviewRecord,
        stage: 'post_test',
        updatedAt: nowIso,
        serverUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    res.status(200).json({ success: true, stage: 'post_test', contentReview: reviewRecord });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SERVER_ERROR';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ code: 'not_found', error: 'Participant not found' });
      return;
    }
    if (code === 'STAGE_VIOLATION' || code === 'INVALID_STATE') {
      res.status(409).json({
        code: 'stage_violation',
        error: 'Pre-test must be completed before confirming educational content review',
      });
      return;
    }
    res.status(500).json({ code: 'server_error', error: 'Failed to record content review confirmation' });
  }
});

/**
 * POST /submitResearchAssessment
 */
export const submitResearchAssessment = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const allowed = await applyRateLimitOrRespond(
    req as { headers: Record<string, string | string[] | undefined>; ip?: string },
    res,
    RATE_POLICIES.assessment
  );
  if (!allowed) return;

  const { studyId, participantCode, phase, answers, languageUsed } = req.body || {};

  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Invalid studyId' });
    return;
  }
  if (typeof participantCode !== 'string' || !CODE_REGEX.test(participantCode)) {
    res.status(400).json({ code: 'invalid_code', error: 'Invalid participantCode' });
    return;
  }
  if (phase !== 'pre' && phase !== 'post') {
    res.status(400).json({ code: 'invalid_phase', error: 'Invalid assessment phase' });
    return;
  }

  const studyState = await getStudyStatus(studyId);
  if (!studyState.open) {
    res.status(403).json({
      code: studyState.errorCode || 'study_closed',
      error: studyState.errorMessage || `Study is ${studyState.status}`,
    });
    return;
  }

  const validated = validateAnswersPayload(answers);
  if (!validated.valid) {
    res.status(400).json({ code: 'incomplete_answers', error: validated.error });
    return;
  }

  const responseId = `${studyId}_${participantCode}_${phase}`;
  const participantRef = db.collection('research_participants').doc(participantCode);
  const responseRef = db.collection('research_responses').doc(responseId);
  const nowIso = new Date().toISOString();

  const { score, maxScore, percentage } = scoreResearchAnswers(validated.normalized);

  try {
    await db.runTransaction(async (tx) => {
      const [pSnap, rSnap] = await Promise.all([tx.get(participantRef), tx.get(responseRef)]);
      if (!pSnap.exists) {
        throw new Error('PARTICIPANT_NOT_FOUND');
      }
      if (rSnap.exists) {
        throw new Error('DUPLICATE_SUBMISSION');
      }
      const pData = pSnap.data()!;
      if (pData.studyId !== studyId || pData.consentAccepted !== true || pData.withdrawn === true) {
        throw new Error('INVALID_PARTICIPANT_STATE');
      }
      if (phase === 'pre') {
        if (pData.preTestSubmitted === true) throw new Error('DUPLICATE_SUBMISSION');
        if (pData.stage !== 'pre_test' || !pData.background) throw new Error('STAGE_VIOLATION');
      }
      if (phase === 'post') {
        if (pData.postTestSubmitted === true) throw new Error('DUPLICATE_SUBMISSION');
        if (
          pData.stage !== 'post_test' ||
          pData.preTestSubmitted !== true ||
          pData.contentReview?.confirmed !== true ||
          pData.contentReview?.allRequiredSectionsConfirmed !== true
        ) {
          throw new Error('STAGE_VIOLATION');
        }
      }

      tx.set(responseRef, {
        id: responseId,
        studyId,
        participantCode,
        phase,
        answers: validated.normalized,
        languageUsed: languageUsed === 'en' ? 'en' : 'ar',
        submittedAt: nowIso,
        testModeRecord: Boolean(pData.testModeRecord || studyState.testMode),
        score,
        maxScore,
        percentage,
        scoredByServer: true,
        serverSubmittedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      const nextStage = phase === 'pre' ? 'content_review' : 'completed';
      const patch: admin.firestore.UpdateData<admin.firestore.DocumentData> = {
        stage: nextStage,
        languageUsed: languageUsed === 'en' ? 'en' : 'ar',
        updatedAt: nowIso,
        serverUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      if (phase === 'pre') {
        patch.preTestSubmitted = true;
        patch.preTestResponseId = responseId;
        patch.preTestSubmittedAt = nowIso;
      } else {
        patch.postTestSubmitted = true;
        patch.postTestResponseId = responseId;
        patch.postTestSubmittedAt = nowIso;
      }
      tx.update(participantRef, patch);
    });

    res.status(201).json({
      success: true,
      responseId,
      stage: phase === 'pre' ? 'content_review' : 'completed',
      submittedAt: nowIso,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SERVER_ERROR';
    if (code === 'DUPLICATE_SUBMISSION') {
      res.status(409).json({ code: 'duplicate_submission', error: 'Already submitted' });
      return;
    }
    if (code === 'STAGE_VIOLATION') {
      res.status(403).json({
        code: 'stage_violation',
        error: 'Previous required study stages must be completed first',
      });
      return;
    }
    if (code === 'PARTICIPANT_NOT_FOUND') {
      res.status(404).json({ code: 'not_found', error: 'Participant code not found' });
      return;
    }
    if (code === 'INVALID_PARTICIPANT_STATE') {
      res.status(403).json({ code: 'invalid_state', error: 'Participant record is not active' });
      return;
    }
    res.status(500).json({ code: 'server_error', error: 'Failed to submit assessment' });
  }
});

/**
 * POST /withdrawResearchParticipant
 */
export const withdrawResearchParticipant = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const allowed = await applyRateLimitOrRespond(
    req as { headers: Record<string, string | string[] | undefined>; ip?: string },
    res,
    RATE_POLICIES.withdraw
  );
  if (!allowed) return;

  const { studyId, participantCode } = req.body || {};
  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Invalid studyId' });
    return;
  }
  if (typeof participantCode !== 'string' || !CODE_REGEX.test(participantCode)) {
    res.status(400).json({ code: 'invalid_code', error: 'Invalid participantCode' });
    return;
  }

  const studyState = await getStudyStatus(studyId);
  if (!studyState.open) {
    res.status(403).json({
      code: studyState.errorCode || 'study_closed',
      error: studyState.errorMessage || `Study is ${studyState.status}`,
    });
    return;
  }

  const docRef = db.collection('research_participants').doc(participantCode);
  const nowIso = new Date().toISOString();

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) throw new Error('NOT_FOUND');
      const d = snap.data()!;
      if (d.studyId !== studyId) throw new Error('NOT_FOUND');
      if (d.postTestSubmitted === true) throw new Error('ALREADY_COMPLETED');

      tx.update(docRef, {
        withdrawn: true,
        withdrawnAt: nowIso,
        stage: 'withdrawn',
        updatedAt: nowIso,
        serverUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    res.status(200).json({ success: true, withdrawnAt: nowIso });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'SERVER_ERROR';
    if (code === 'ALREADY_COMPLETED') {
      res.status(409).json({
        code: 'already_completed',
        error: 'Cannot withdraw via this endpoint after final Post-test submission',
      });
      return;
    }
    if (code === 'NOT_FOUND') {
      res.status(404).json({ code: 'not_found', error: 'Participant code not found' });
      return;
    }
    res.status(500).json({ code: 'server_error', error: 'Failed to record withdrawal' });
  }
});

/**
 * POST /resumeResearchParticipant
 */
export const resumeResearchParticipant = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const allowed = await applyRateLimitOrRespond(
    req as { headers: Record<string, string | string[] | undefined>; ip?: string },
    res,
    RATE_POLICIES.resume
  );
  if (!allowed) return;

  const { studyId, participantCode } = req.body || {};
  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Invalid studyId' });
    return;
  }
  if (typeof participantCode !== 'string' || !CODE_REGEX.test(participantCode)) {
    res.status(400).json({ code: 'invalid_code', error: 'Invalid participant code format' });
    return;
  }

  const studyState = await getStudyStatus(studyId);
  if (!studyState.open) {
    res.status(403).json({
      code: studyState.errorCode || 'study_closed',
      error: studyState.errorMessage || `Study is ${studyState.status}`,
    });
    return;
  }

  const snap = await db.collection('research_participants').doc(participantCode).get();
  if (!snap.exists) {
    res.status(404).json({ code: 'not_found', error: 'Participant code not found' });
    return;
  }
  const d = snap.data()!;
  if (d.studyId !== studyId || d.withdrawn === true) {
    res.status(404).json({ code: 'not_found', error: 'Participant code not available for this study' });
    return;
  }

  res.status(200).json({
    participant: {
      participantCode: d.participantCode,
      studyId: d.studyId,
      stage: d.stage,
      languageUsed: d.languageUsed || 'ar',
      consentAccepted: Boolean(d.consentAccepted),
      ageConfirmed18Plus: Boolean(d.ageConfirmed18Plus),
      egyptianCommunityConfirmed: Boolean(d.egyptianCommunityConfirmed),
      consentTimestamp: d.consentTimestamp || '',
      preTestSubmitted: Boolean(d.preTestSubmitted),
      preTestSubmittedAt: d.preTestSubmittedAt,
      contentReview: d.contentReview,
      postTestSubmitted: Boolean(d.postTestSubmitted),
      postTestSubmittedAt: d.postTestSubmittedAt,
      testModeRecord: Boolean(d.testModeRecord),
      createdAt: d.createdAt || '',
      updatedAt: d.updatedAt || '',
    },
  });
});

const ALLOWED_RESEARCH_ROLES = new Set(['researcher', 'admin', 'owner']);
const ALLOWED_ADMIN_ONLY_ROLES = new Set(['admin', 'owner']);
const ALLOWED_EXPORT_SCOPES = new Set<ExportScope>([
  'active_all_eligible',
  'active_paired_only',
  'test_data_only',
]);
const ALLOWED_EXPORT_FORMATS = new Set<ExportFormat>([
  'xlsx',
  'csv_participants',
  'csv_pre_test',
  'csv_post_test',
  'csv_paired_results',
]);

async function verifyResearcherRequest(
  authHeader: string | undefined
): Promise<{ ok: true; uid: string; role: string } | { ok: false; status: number; code: string; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, code: 'unauthenticated', error: 'Authorization Bearer token is required.' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return { ok: false, status: 401, code: 'unauthenticated', error: 'Empty authorization token.' };
  }
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    let role = typeof decoded.role === 'string' ? decoded.role : '';
    if (!ALLOWED_RESEARCH_ROLES.has(role)) {
      const roleSnap = await db.collection('roles').doc(decoded.uid).get();
      if (roleSnap.exists && typeof roleSnap.data()?.role === 'string') {
        role = roleSnap.data()!.role;
      }
    }
    if (!ALLOWED_RESEARCH_ROLES.has(role)) {
      return { ok: false, status: 403, code: 'forbidden', error: 'Authorized researcher or admin role is required.' };
    }
    return { ok: true, uid: decoded.uid, role };
  } catch {
    return { ok: false, status: 401, code: 'invalid_token', error: 'Invalid or expired authentication token.' };
  }
}

/**
 * POST /exportResearchStudyData
 * Strictly authorized researcher/admin endpoint generating:
 *   - 5-sheet standard Excel (.xlsx) workbook (Participants, Pre-test, Post-test, Paired Results, Data Dictionary)
 *   - Separate UTF-8 CSV files (participants, pre_test, post_test, paired_results)
 *   - Explicit Data Quality & Exclusion Summary + immutable audit log in `research_private/`
 *
 * Security:
 * - Verifies Firebase Auth ID token & researcher/admin role server-side.
 * - `test_data_only` scope is restricted strictly to `admin` / `owner`.
 * - Never exposes participant-level data in logs or public endpoints.
 * - Never overwrites original Firestore participant/response records.
 */
export const exportResearchStudyData = onRequest(FUNCTION_OPTIONS, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
    return;
  }

  const authCheck = await verifyResearcherRequest(req.headers.authorization);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ code: authCheck.code, error: authCheck.error });
    return;
  }

  const { studyId, format, scope } = req.body || {};
  if (typeof studyId !== 'string' || !studyId.trim()) {
    res.status(400).json({ code: 'invalid_study_id', error: 'Valid studyId is required.' });
    return;
  }
  if (!ALLOWED_EXPORT_FORMATS.has(format)) {
    res.status(400).json({ code: 'invalid_format', error: 'Unsupported export format.' });
    return;
  }
  if (!ALLOWED_EXPORT_SCOPES.has(scope)) {
    res.status(400).json({ code: 'invalid_scope', error: 'Unsupported export scope.' });
    return;
  }

  // Separate test-data export is restricted strictly to authorized administrators
  if (scope === 'test_data_only' && !ALLOWED_ADMIN_ONLY_ROLES.has(authCheck.role)) {
    res.status(403).json({
      code: 'admin_required_for_test_export',
      error: 'Test-mode data export is restricted to authorized administrators.',
    });
    return;
  }

  try {
    const [pSnap, rSnap] = await Promise.all([
      db.collection('research_participants').where('studyId', '==', studyId).get(),
      db.collection('research_responses').where('studyId', '==', studyId).get(),
    ]);

    const participants: RawParticipantDoc[] = pSnap.docs.map((d) => {
      const data = d.data() as RawParticipantDoc;
      return { ...data, participantCode: data.participantCode || d.id };
    });

    const responses: RawResponseDoc[] = rSnap.docs.map((d) => {
      const data = d.data() as RawResponseDoc;
      return { ...data, id: data.id || d.id };
    });

    const generatedAt = new Date().toISOString();
    const dataset = prepareResearchExportDataset(
      studyId,
      participants,
      responses,
      scope,
      generatedAt
    );

    const dateTag = generatedAt.slice(0, 10);
    let fileName = '';
    let mimeType = '';
    let contentBase64 = '';

    if (format === 'xlsx') {
      const xlsxBuf = generateResearchXlsxBuffer(dataset);
      fileName = `${studyId}_${scope}_${dateTag}.xlsx`;
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      contentBase64 = xlsxBuf.toString('base64');
    } else {
      const sheetMap = {
        csv_participants: { sheet: dataset.participantsSheet, suffix: 'participants' },
        csv_pre_test: { sheet: dataset.preTestSheet, suffix: 'pre_test' },
        csv_post_test: { sheet: dataset.postTestSheet, suffix: 'post_test' },
        csv_paired_results: { sheet: dataset.pairedResultsSheet, suffix: 'paired_results' },
      } as const;
      const target = sheetMap[format as keyof typeof sheetMap];
      const csvText = serializeSheetToCsv(target.sheet.headers, target.sheet.rows);
      fileName = `${studyId}_${scope}_${target.suffix}_${dateTag}.csv`;
      mimeType = 'text/csv;charset=utf-8';
      contentBase64 = Buffer.from(csvText, 'utf8').toString('base64');
    }

    // Record secure export audit metadata (NO participant-level data or PII logged)
    const auditId = `export_audit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await db.collection('research_private').doc(auditId).set({
      type: 'export_audit_log',
      studyId,
      exportedByUid: authCheck.uid,
      exportedByRole: authCheck.role,
      format,
      scope,
      exportedParticipantCount: dataset.summary.exportedParticipantCount,
      validPairedRecords: dataset.summary.validPairedRecords,
      excludedTestModeRecords: dataset.summary.excludedTestModeRecords,
      generatedAt,
      serverTimestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    res.status(200).json({
      success: true,
      fileName,
      mimeType,
      contentBase64,
      summary: dataset.summary,
    });
  } catch {
    res.status(500).json({
      code: 'export_failed',
      error: 'Failed to generate research data export.',
    });
  }
});

// Google sign-in for the Android app: verifies a device Google credential and returns a
// Firebase custom token. Replaces the removed email-derived password bridge.
export { mintCustomTokenFromGoogle };
