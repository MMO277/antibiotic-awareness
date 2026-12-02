/**
 * Cloudflare Worker Entrypoint — Antibiotic Awareness Independent Research Backend
 *
 * Works 100% FREE on Cloudflare Workers + Firebase Spark (NO Blaze plan, NO credit card).
 * Implements all 7 trusted endpoints matching the frontend `VITE_RESEARCH_FUNCTIONS_URL`:
 *   - GET  /health
 *   - POST /registerResearchParticipant
 *   - POST /saveResearchBackground
 *   - POST /confirmResearchContentReview
 *   - POST /submitResearchAssessment
 *   - POST /withdrawResearchParticipant
 *   - POST /resumeResearchParticipant
 *   - POST /exportResearchStudyData
 */

import {
  generateXlsxUint8Array,
  prepareResearchExportDataset,
  serializeSheetToCsv,
  uint8ToBase64,
} from './exportXlsxCsv.js';
import {
  FirestoreRestClient,
  parseServiceAccount,
  verifyFirebaseIdToken,
} from './firestoreRest.js';
import {
  CODE_REGEX,
  enforceFailClosedRateLimit,
  evaluateStudyGovernanceRecord,
  generateAnonymousCode,
  REQUIRED_EDUCATIONAL_SECTION_IDS,
  scoreResearchAnswers,
  VALID_AGE_GROUPS,
  VALID_EDUCATION,
  VALID_GENDERS,
  VALID_GOVERNORATES,
  VALID_PREV_ABX,
  validateAnswersPayload,
  validateRequiredContentSections,
} from './researchLogic.js';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const RATE_POLICIES = {
  register: { endpoint: 'register', maxRequests: 15, windowMs: FIFTEEN_MINUTES_MS },
  background: { endpoint: 'background', maxRequests: 20, windowMs: FIFTEEN_MINUTES_MS },
  contentReview: { endpoint: 'content_review', maxRequests: 20, windowMs: FIFTEEN_MINUTES_MS },
  assessment: { endpoint: 'assessment', maxRequests: 20, windowMs: FIFTEEN_MINUTES_MS },
  withdraw: { endpoint: 'withdraw', maxRequests: 15, windowMs: FIFTEEN_MINUTES_MS },
  resume: { endpoint: 'resume', maxRequests: 10, windowMs: FIFTEEN_MINUTES_MS },
};

const ALLOWED_RESEARCH_ROLES = new Set(['researcher', 'admin', 'owner']);
const ALLOWED_ADMIN_ROLES = new Set(['admin', 'owner']);
const ALLOWED_EXPORT_SCOPES = new Set(['active_all_eligible', 'active_paired_only', 'test_data_only']);
const ALLOWED_EXPORT_FORMATS = new Set(['xlsx', 'csv_participants', 'csv_pre_test', 'csv_post_test', 'csv_paired_results']);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

async function getStudyState(firestore, studyId) {
  const doc = await firestore.getDocument('research_studies', studyId);
  return evaluateStudyGovernanceRecord(doc);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const route = url.pathname.replace(/^\/+|\/+$/g, '');

    if (route === '' || route === 'health') {
      const hasSa = Boolean(env?.FIREBASE_SERVICE_ACCOUNT_JSON);
      const hasSalt =
        typeof env?.RESEARCH_RATE_LIMIT_SALT === 'string' &&
        env.RESEARCH_RATE_LIMIT_SALT.trim().length >= 16;
      return jsonResponse({
        status: 'ok',
        backend: 'cloudflare-worker',
        serviceAccountConfigured: hasSa,
        rateLimitSecretConfigured: hasSalt,
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ code: 'method_not_allowed', error: 'Method not allowed' }, 405);
    }

    let firestore;
    let serviceAccount;
    try {
      serviceAccount = parseServiceAccount(env);
      firestore = new FirestoreRestClient(serviceAccount);
    } catch {
      return jsonResponse(
        { code: 'backend_misconfigured', error: 'Research backend credentials are not configured.' },
        503
      );
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ code: 'invalid_json', error: 'Invalid JSON request body.' }, 400);
    }

    // ── AUTHORIZED RESEARCHER EXPORT ENDPOINT ──
    if (route === 'exportResearchStudyData') {
      const authHeader = request.headers.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        return jsonResponse({ code: 'unauthenticated', error: 'Authorization Bearer token required.' }, 401);
      }
      let caller;
      try {
        caller = await verifyFirebaseIdToken(
          authHeader.slice('Bearer '.length).trim(),
          serviceAccount.project_id
        );
      } catch {
        return jsonResponse({ code: 'invalid_token', error: 'Invalid or expired authentication token.' }, 401);
      }

      let role = caller.role;
      if (!ALLOWED_RESEARCH_ROLES.has(role)) {
        const roleDoc = await firestore.getDocument('roles', caller.uid);
        if (roleDoc && typeof roleDoc.role === 'string') role = roleDoc.role;
      }
      if (!ALLOWED_RESEARCH_ROLES.has(role)) {
        return jsonResponse({ code: 'forbidden', error: 'Authorized researcher or admin role required.' }, 403);
      }

      const { studyId, format, scope } = body || {};
      if (typeof studyId !== 'string' || !studyId.trim()) {
        return jsonResponse({ code: 'invalid_study_id', error: 'Valid studyId is required.' }, 400);
      }
      if (!ALLOWED_EXPORT_FORMATS.has(format)) {
        return jsonResponse({ code: 'invalid_format', error: 'Unsupported export format.' }, 400);
      }
      if (!ALLOWED_EXPORT_SCOPES.has(scope)) {
        return jsonResponse({ code: 'invalid_scope', error: 'Unsupported export scope.' }, 400);
      }
      if (scope === 'test_data_only' && !ALLOWED_ADMIN_ROLES.has(role)) {
        return jsonResponse(
          { code: 'admin_required_for_test_export', error: 'Test-mode export is restricted to administrators.' },
          403
        );
      }

      try {
        const [rawParticipants, rawResponses] = await Promise.all([
          firestore.queryByStudyId('research_participants', studyId),
          firestore.queryByStudyId('research_responses', studyId),
        ]);
        const participants = rawParticipants.map((p) => ({
          ...p,
          participantCode: p.participantCode || p._docId,
        }));
        const responses = rawResponses.map((r) => ({ ...r, id: r.id || r._docId }));

        const generatedAt = new Date().toISOString();
        const dataset = prepareResearchExportDataset(studyId, participants, responses, scope, generatedAt);
        const dateTag = generatedAt.slice(0, 10);

        let fileName = '';
        let mimeType = '';
        let contentBase64 = '';

        if (format === 'xlsx') {
          const xlsxBytes = generateXlsxUint8Array(dataset);
          fileName = `${studyId}_${scope}_${dateTag}.xlsx`;
          mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
          contentBase64 = uint8ToBase64(xlsxBytes);
        } else {
          const map = {
            csv_participants: { sheet: dataset.participantsSheet, suffix: 'participants' },
            csv_pre_test: { sheet: dataset.preTestSheet, suffix: 'pre_test' },
            csv_post_test: { sheet: dataset.postTestSheet, suffix: 'post_test' },
            csv_paired_results: { sheet: dataset.pairedResultsSheet, suffix: 'paired_results' },
          };
          const target = map[format];
          const csvText = serializeSheetToCsv(target.sheet.headers, target.sheet.rows);
          fileName = `${studyId}_${scope}_${target.suffix}_${dateTag}.csv`;
          mimeType = 'text/csv;charset=utf-8';
          contentBase64 = uint8ToBase64(new TextEncoder().encode(csvText));
        }

        // Secure non-PII export audit log
        const randBytes = new Uint8Array(4);
        crypto.getRandomValues(randBytes);
        const randHex = Array.from(randBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
        await firestore.createDocument('research_private', `export_audit_${Date.now()}_${randHex}`, {
          type: 'export_audit_log',
          studyId,
          exportedByUid: caller.uid,
          exportedByRole: role,
          format,
          scope,
          exportedParticipantCount: dataset.summary.exportedParticipantCount,
          validPairedRecords: dataset.summary.validPairedRecords,
          excludedTestModeRecords: dataset.summary.excludedTestModeRecords,
          generatedAt,
        });

        return jsonResponse({
          success: true,
          fileName,
          mimeType,
          contentBase64,
          summary: dataset.summary,
        });
      } catch {
        return jsonResponse({ code: 'export_failed', error: 'Failed to generate research export.' }, 500);
      }
    }

    // ── PUBLIC PARTICIPANT ENDPOINTS (Fail-Closed Rate Limiter + Ethics Gate) ──
    const policyMap = {
      registerResearchParticipant: RATE_POLICIES.register,
      saveResearchBackground: RATE_POLICIES.background,
      confirmResearchContentReview: RATE_POLICIES.contentReview,
      submitResearchAssessment: RATE_POLICIES.assessment,
      withdrawResearchParticipant: RATE_POLICIES.withdraw,
      resumeResearchParticipant: RATE_POLICIES.resume,
    };
    const policy = policyMap[route];
    if (!policy) {
      return jsonResponse({ code: 'not_found', error: 'Unknown endpoint.' }, 404);
    }

    const rl = await enforceFailClosedRateLimit({
      firestore,
      request,
      policy,
      secret: env?.RESEARCH_RATE_LIMIT_SALT,
    });
    if (!rl.allowed) {
      return jsonResponse(
        {
          code: rl.errorCode,
          error: rl.errorMessage,
          retryAfterSeconds: rl.retryAfterSeconds,
        },
        rl.httpStatus,
        { 'Retry-After': String(rl.retryAfterSeconds) }
      );
    }

    const studyId = body?.studyId;
    if (typeof studyId !== 'string' || !studyId.trim()) {
      return jsonResponse({ code: 'invalid_study_id', error: 'Invalid studyId' }, 400);
    }

    const studyState = await getStudyState(firestore, studyId);
    if (!studyState.open) {
      return jsonResponse(
        {
          code: studyState.errorCode || 'study_closed',
          error: studyState.errorMessage || `Study is currently ${studyState.status}`,
        },
        403
      );
    }

    const nowIso = new Date().toISOString();

    // 1. POST /registerResearchParticipant
    if (route === 'registerResearchParticipant') {
      const { languageUsed, consentAccepted, ageConfirmed18Plus, egyptianCommunityConfirmed } = body;
      if (consentAccepted !== true || ageConfirmed18Plus !== true || egyptianCommunityConfirmed !== true) {
        return jsonResponse(
          { code: 'eligibility_required', error: 'Age 18+, Egyptian community eligibility, and electronic consent are required.' },
          403
        );
      }
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const participantCode = generateAnonymousCode();
        const record = {
          participantCode,
          studyId,
          stage: 'background',
          languageUsed: languageUsed === 'en' ? 'en' : 'ar',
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
        const created = await firestore.createDocument('research_participants', participantCode, record);
        if (created) {
          return jsonResponse({ success: true, participant: record }, 201);
        }
      }
      return jsonResponse({ code: 'code_generation_failed', error: 'Could not allocate unique code.' }, 500);
    }

    const participantCode = body?.participantCode;
    if (typeof participantCode !== 'string' || !CODE_REGEX.test(participantCode)) {
      return jsonResponse({ code: 'invalid_code', error: 'Invalid participantCode' }, 400);
    }

    const existing = await firestore.getDocument('research_participants', participantCode);
    if (!existing || existing.studyId !== studyId) {
      return jsonResponse({ code: 'not_found', error: 'Participant code not found' }, 404);
    }

    // 2. POST /resumeResearchParticipant
    if (route === 'resumeResearchParticipant') {
      if (existing.withdrawn === true) {
        return jsonResponse({ code: 'not_found', error: 'Participant code not available.' }, 404);
      }
      return jsonResponse({
        participant: {
          participantCode: existing.participantCode,
          studyId: existing.studyId,
          stage: existing.stage,
          languageUsed: existing.languageUsed || 'ar',
          consentAccepted: Boolean(existing.consentAccepted),
          ageConfirmed18Plus: Boolean(existing.ageConfirmed18Plus),
          egyptianCommunityConfirmed: Boolean(existing.egyptianCommunityConfirmed),
          consentTimestamp: existing.consentTimestamp || '',
          preTestSubmitted: Boolean(existing.preTestSubmitted),
          preTestSubmittedAt: existing.preTestSubmittedAt,
          contentReview: existing.contentReview,
          postTestSubmitted: Boolean(existing.postTestSubmitted),
          postTestSubmittedAt: existing.postTestSubmittedAt,
          testModeRecord: Boolean(existing.testModeRecord),
          createdAt: existing.createdAt || '',
          updatedAt: existing.updatedAt || '',
        },
      });
    }

    // 3. POST /withdrawResearchParticipant
    if (route === 'withdrawResearchParticipant') {
      if (existing.postTestSubmitted === true) {
        return jsonResponse(
          { code: 'already_completed', error: 'Cannot withdraw after final Post-test submission.' },
          409
        );
      }
      await firestore.patchDocument('research_participants', participantCode, {
        withdrawn: true,
        withdrawnAt: nowIso,
        stage: 'withdrawn',
        updatedAt: nowIso,
      });
      return jsonResponse({ success: true, withdrawnAt: nowIso });
    }

    if (existing.withdrawn === true) {
      return jsonResponse({ code: 'invalid_state', error: 'Participant record is withdrawn.' }, 403);
    }

    // 4. POST /saveResearchBackground
    if (route === 'saveResearchBackground') {
      const bg = body.background;
      if (
        !bg ||
        !VALID_AGE_GROUPS.has(bg.ageGroup) ||
        !VALID_GENDERS.has(bg.gender) ||
        !VALID_EDUCATION.has(bg.educationLevel) ||
        !VALID_GOVERNORATES.has(bg.governorate) ||
        !VALID_PREV_ABX.has(bg.previousAntibioticUse)
      ) {
        return jsonResponse({ code: 'invalid_background', error: 'All 5 Tool I fields must be valid.' }, 400);
      }
      if (existing.stage !== 'background' || existing.preTestSubmitted === true || existing.postTestSubmitted === true) {
        return jsonResponse({ code: 'stage_violation', error: 'Background info can only be saved once during background stage.' }, 409);
      }
      await firestore.patchDocument('research_participants', participantCode, {
        background: {
          ageGroup: bg.ageGroup,
          gender: bg.gender,
          educationLevel: bg.educationLevel,
          governorate: bg.governorate,
          previousAntibioticUse: bg.previousAntibioticUse,
        },
        backgroundSubmittedAt: nowIso,
        stage: 'pre_test',
        updatedAt: nowIso,
      });
      return jsonResponse({ success: true, stage: 'pre_test', backgroundSubmittedAt: nowIso });
    }

    // 5. POST /confirmResearchContentReview
    if (route === 'confirmResearchContentReview') {
      if (body.participantConfirmedReview !== true) {
        return jsonResponse({ code: 'confirmation_required', error: 'Explicit confirmation required.' }, 400);
      }
      const secVal = validateRequiredContentSections(body.sectionsCompleted);
      if (!secVal.valid) {
        return jsonResponse({ code: 'incomplete_content_sections', error: secVal.error }, 400);
      }
      if (existing.stage !== 'content_review' || existing.preTestSubmitted !== true || existing.postTestSubmitted === true) {
        return jsonResponse({ code: 'stage_violation', error: 'Pre-test must be completed before content review.' }, 409);
      }
      const reviewRecord = {
        participantCode,
        sectionsCompleted: secVal.normalized,
        totalCoreSections: REQUIRED_EDUCATIONAL_SECTION_IDS.length,
        allRequiredSectionsConfirmed: true,
        reviewConfirmationType: 'participant_self_confirmation',
        confirmed: true,
        confirmedAt: nowIso,
      };
      await firestore.patchDocument('research_participants', participantCode, {
        contentReview: reviewRecord,
        stage: 'post_test',
        updatedAt: nowIso,
      });
      return jsonResponse({ success: true, stage: 'post_test', contentReview: reviewRecord });
    }

    // 6. POST /submitResearchAssessment
    if (route === 'submitResearchAssessment') {
      const { phase, answers, languageUsed } = body;
      if (phase !== 'pre' && phase !== 'post') {
        return jsonResponse({ code: 'invalid_phase', error: 'Invalid phase.' }, 400);
      }
      const val = validateAnswersPayload(answers);
      if (!val.valid) {
        return jsonResponse({ code: 'incomplete_answers', error: val.error }, 400);
      }
      if (phase === 'pre') {
        if (existing.preTestSubmitted === true) {
          return jsonResponse({ code: 'duplicate_submission', error: 'Pre-test already submitted.' }, 409);
        }
        if (existing.stage !== 'pre_test' || !existing.background) {
          return jsonResponse({ code: 'stage_violation', error: 'Complete Tool I before Pre-test.' }, 403);
        }
      }
      if (phase === 'post') {
        if (existing.postTestSubmitted === true) {
          return jsonResponse({ code: 'duplicate_submission', error: 'Post-test already submitted.' }, 409);
        }
        if (
          existing.stage !== 'post_test' ||
          existing.preTestSubmitted !== true ||
          existing.contentReview?.confirmed !== true ||
          existing.contentReview?.allRequiredSectionsConfirmed !== true
        ) {
          return jsonResponse({ code: 'stage_violation', error: 'Complete Pre-test and Content Review before Post-test.' }, 403);
        }
      }

      const responseId = `${studyId}_${participantCode}_${phase}`;
      const { score, maxScore, percentage } = scoreResearchAnswers(val.normalized);

      // Atomic create-only document write prevents duplicate Pre/Post submissions
      const created = await firestore.createDocument('research_responses', responseId, {
        id: responseId,
        studyId,
        participantCode,
        phase,
        answers: val.normalized,
        languageUsed: languageUsed === 'en' ? 'en' : 'ar',
        submittedAt: nowIso,
        testModeRecord: Boolean(existing.testModeRecord || studyState.testMode),
        score,
        maxScore,
        percentage,
        scoredByServer: true,
      });
      if (!created) {
        return jsonResponse({ code: 'duplicate_submission', error: 'Already submitted.' }, 409);
      }

      const nextStage = phase === 'pre' ? 'content_review' : 'completed';
      const patch = {
        stage: nextStage,
        languageUsed: languageUsed === 'en' ? 'en' : 'ar',
        updatedAt: nowIso,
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
      await firestore.patchDocument('research_participants', participantCode, patch);

      // Deliberately omit score, percentage, and answer key from participant response
      return jsonResponse({ success: true, responseId, stage: nextStage, submittedAt: nowIso }, 201);
    }

    return jsonResponse({ code: 'not_found', error: 'Unknown endpoint.' }, 404);
  },
};
