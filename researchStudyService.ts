/**
 * Independent Research Study Module — Trusted Backend Service & Export Layer
 *
 * SECURITY REVISION:
 * - Removed ALL insecure client-side Firestore and local-only submission fallbacks.
 * - Every participant mutation (enrollment, Tool I background, Pre-test, Content Review
 *   confirmation, Post-test, withdrawal) MUST be confirmed by the trusted Firebase Cloud
 *   Functions backend (`VITE_RESEARCH_FUNCTIONS_URL`).
 * - If the trusted backend is unconfigured or returns an error, the service returns an
 *   explicit failure and NEVER advances the participant's stage or silently saves locally.
 * - Local storage is used strictly as a read-only convenience cache of the last server-confirmed
 *   stage, never as proof of identity, eligibility, or submission.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, configured } from './firebase';
import {
  ACTIVE_STUDY_ID,
  CORE_EDUCATIONAL_SECTIONS,
  DEFAULT_STUDY_CONFIG,
  RESEARCH_QUESTIONS,
} from './researchStudyData';
import {
  AssessmentPhase,
  BackgroundInfo,
  ContentReviewRecord,
  PairedParticipantRow,
  ParticipantStage,
  ResearchAnalyticsSummary,
  ResearchAnswersMap,
  ResearchLang,
  ResearchParticipantRecord,
  ResearchResponseRecord,
  ResearchExportFormat,
  ResearchExportResponse,
  ResearchExportScope,
  ResearchExportSummary,
  ResearchStudyConfig,
  SubmissionResult,
} from './researchStudyTypes';

const LOCAL_SESSION_KEY = `amr_research_session_${ACTIVE_STUDY_ID}`;

/** Required Cloud Functions HTTPS base URL (e.g., https://us-central1-<project>.cloudfunctions.net) */
export function getResearchFunctionsBaseUrl(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta.env as Record<string, string | undefined>)?.VITE_RESEARCH_FUNCTIONS_URL) ||
    '';
  return raw.trim().replace(/\/+$/, '');
}

export function isTrustedResearchBackendConfigured(): boolean {
  return getResearchFunctionsBaseUrl().length > 0;
}

export function isValidParticipantCodeFormat(code: string): boolean {
  return /^AMR-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(code.trim().toUpperCase());
}

export function normalizeParticipantCode(code: string): string {
  return code.trim().toUpperCase();
}

export function loadLocalResearchSession(): ResearchParticipantRecord | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ResearchParticipantRecord;
    if (!parsed || !isValidParticipantCodeFormat(parsed.participantCode)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalResearchSession(record: ResearchParticipantRecord): void {
  try {
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(record));
  } catch {
    /* ignore storage quota or private browsing errors */
  }
}

export function clearLocalResearchSession(): void {
  try {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Downloads a plain-text anonymous recovery slip without collecting any PII.
 */
export function downloadParticipantCodeSlip(code: string, lang: ResearchLang): void {
  const isAr = lang === 'ar';
  const content = isAr
    ? [
        'بطاقة رمز المشاركة المجهول — دراسة الوعي بالمضادات الحيوية',
        'جامعة الدلتا للعلوم والتكنولوجيا — كلية التمريض',
        '====================================================',
        `رمز المشاركة الخاص بك: ${code}`,
        `تاريخ الإنشاء: ${new Date().toISOString()}`,
        '',
        'ملاحظة مهمة:',
        '- احتفظ بهذا الرمز لربط الاختبار القبلي بالاختبار البعدي أو لاستكمال الدراسة لاحقًا.',
        '- هذا الرمز عشوائي ومجهول ولا يحتوي على أي بيانات شخصية تعريفية.',
        '- في حالة فقدان هذا الرمز لا يمكن استعادته بالاسم أو الهاتف حفاظًا على سرية المشاركة.',
      ].join('\n')
    : [
        'Anonymous Participant Code Slip — Antibiotic Awareness Research Study',
        'Delta University for Science and Technology — Faculty of Nursing',
        '====================================================',
        `Your Anonymous Participant Code: ${code}`,
        `Generated At (UTC): ${new Date().toISOString()}`,
        '',
        'Important Notice:',
        '- Keep this code to link your Pre-test and Post-test or resume later.',
        '- This code is randomly generated and contains no personally identifiable information.',
        '- If this code is lost, it cannot be recovered by name, phone, or email due to strict anonymity.',
      ].join('\n');

  const blob = new Blob(['\uFEFF' + content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `research-code-${code}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────────────────────
// STUDY CONFIGURATION (research_studies/{studyId})
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchStudyConfig(
  studyId: string = ACTIVE_STUDY_ID
): Promise<ResearchStudyConfig> {
  if (!configured || !db) {
    return { ...DEFAULT_STUDY_CONFIG, studyId };
  }
  try {
    const snap = await getDoc(doc(db, 'research_studies', studyId));
    if (!snap.exists()) {
      return { ...DEFAULT_STUDY_CONFIG, studyId };
    }
    const d = snap.data();
    return {
      studyId,
      status:
        d.status === 'active' || d.status === 'paused' || d.status === 'closed'
          ? d.status
          : 'test_mode',
      ethicsApprovalStatus:
        d.ethicsApprovalStatus === 'approved' ? 'approved' : 'pending_approval',
      ethicsApprovalRef: typeof d.ethicsApprovalRef === 'string' ? d.ethicsApprovalRef : '',
      provisionalTargetSample:
        typeof d.provisionalTargetSample === 'number' && d.provisionalTargetSample > 0
          ? d.provisionalTargetSample
          : 200,
      officialContactInfo:
        typeof d.officialContactInfo === 'string' ? d.officialContactInfo : '',
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
      updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
    };
  } catch {
    return { ...DEFAULT_STUDY_CONFIG, studyId };
  }
}

export async function saveStudyConfig(
  config: ResearchStudyConfig,
  adminUid: string
): Promise<void> {
  if (!configured || !db) {
    throw new Error('Firebase is not configured.');
  }
  const nowIso = new Date().toISOString();
  await setDoc(
    doc(db, 'research_studies', config.studyId),
    {
      studyId: config.studyId,
      status: config.status,
      ethicsApprovalStatus: config.ethicsApprovalStatus,
      ethicsApprovalRef: config.ethicsApprovalRef.trim(),
      provisionalTargetSample: config.provisionalTargetSample,
      officialContactInfo: config.officialContactInfo.trim(),
      updatedAt: nowIso,
      updatedBy: adminUid,
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TRUSTED BACKEND PARTICIPANT OPERATIONS (NO INSECURE CLIENT FALLBACK)
// ─────────────────────────────────────────────────────────────────────────────

async function postToTrustedBackend<TResponse>(
  endpoint: string,
  body: Record<string, unknown>
): Promise<{ ok: true; data: TResponse } | { ok: false; status: number; code: string; error: string }> {
  const fnBase = getResearchFunctionsBaseUrl();
  if (!fnBase) {
    return {
      ok: false,
      status: 0,
      code: 'backend_not_configured',
      error:
        'Trusted research backend (VITE_RESEARCH_FUNCTIONS_URL) is not configured. Submissions are disabled to protect research integrity.',
    };
  }

  try {
    const res = await fetch(`${fnBase}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: typeof payload.code === 'string' ? payload.code : 'server_rejected',
        error:
          typeof payload.error === 'string'
            ? payload.error
            : `Trusted server returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, data: payload as TResponse };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 'network_error',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to reach the trusted research server. Please check your internet connection.',
    };
  }
}

export async function createResearchParticipant(params: {
  studyConfig: ResearchStudyConfig;
  languageUsed: ResearchLang;
}): Promise<{ participant: ResearchParticipantRecord | null; result: SubmissionResult }> {
  const res = await postToTrustedBackend<{
    success: boolean;
    participant: ResearchParticipantRecord;
  }>('registerResearchParticipant', {
    studyId: params.studyConfig.studyId,
    languageUsed: params.languageUsed,
    consentAccepted: true,
    ageConfirmed18Plus: true,
    egyptianCommunityConfirmed: true,
  });

  if (!res.ok || !res.data.participant) {
    return {
      participant: null,
      result: {
        success: false,
        mode: 'cloud_function',
        errorCode: res.ok ? 'invalid_response' : res.code,
        message: res.ok ? 'Invalid server response.' : res.error,
      },
    };
  }

  saveLocalResearchSession(res.data.participant);
  return {
    participant: res.data.participant,
    result: { success: true, mode: 'cloud_function' },
  };
}

export async function saveBackgroundInfo(
  participant: ResearchParticipantRecord,
  background: BackgroundInfo
): Promise<{ participant: ResearchParticipantRecord; result: SubmissionResult }> {
  const res = await postToTrustedBackend<{
    success: boolean;
    stage: ParticipantStage;
    backgroundSubmittedAt: string;
  }>('saveResearchBackground', {
    studyId: participant.studyId,
    participantCode: participant.participantCode,
    background,
  });

  if (!res.ok) {
    // Do NOT advance stage or save locally on failure
    return {
      participant,
      result: {
        success: false,
        mode: 'cloud_function',
        errorCode: res.code,
        message: res.error,
      },
    };
  }

  const updated: ResearchParticipantRecord = {
    ...participant,
    background,
    backgroundSubmittedAt: res.data.backgroundSubmittedAt,
    stage: res.data.stage,
    updatedAt: res.data.backgroundSubmittedAt,
  };
  saveLocalResearchSession(updated);
  return { participant: updated, result: { success: true, mode: 'cloud_function' } };
}

export function validateCompleteAnswers(answers: ResearchAnswersMap): string[] {
  const missing: string[] = [];
  for (const q of RESEARCH_QUESTIONS) {
    const v = answers[q.id];
    if (v !== 'A' && v !== 'B' && v !== 'C' && v !== 'D') {
      missing.push(q.id);
    }
  }
  return missing;
}

export async function submitResearchAssessment(params: {
  participant: ResearchParticipantRecord;
  phase: AssessmentPhase;
  answers: ResearchAnswersMap;
  languageUsed: ResearchLang;
}): Promise<{ participant: ResearchParticipantRecord; result: SubmissionResult }> {
  const { participant, phase, answers, languageUsed } = params;

  const missing = validateCompleteAnswers(answers);
  if (missing.length > 0) {
    return {
      participant,
      result: {
        success: false,
        mode: 'cloud_function',
        errorCode: 'incomplete_answers',
        message: `Missing ${missing.length} required answers.`,
      },
    };
  }

  const res = await postToTrustedBackend<{
    success: boolean;
    responseId: string;
    stage: ParticipantStage;
    submittedAt: string;
  }>('submitResearchAssessment', {
    studyId: participant.studyId,
    participantCode: participant.participantCode,
    phase,
    answers,
    languageUsed,
  });

  if (!res.ok) {
    // Do NOT mark stage complete when trusted backend rejects or fails
    return {
      participant,
      result: {
        success: false,
        mode: 'cloud_function',
        errorCode: res.code,
        message: res.error,
      },
    };
  }

  const updated: ResearchParticipantRecord = {
    ...participant,
    stage: res.data.stage,
    languageUsed,
    preTestSubmitted: phase === 'pre' ? true : participant.preTestSubmitted,
    preTestResponseId: phase === 'pre' ? res.data.responseId : participant.preTestResponseId,
    preTestSubmittedAt: phase === 'pre' ? res.data.submittedAt : participant.preTestSubmittedAt,
    postTestSubmitted: phase === 'post' ? true : participant.postTestSubmitted,
    postTestResponseId: phase === 'post' ? res.data.responseId : participant.postTestResponseId,
    postTestSubmittedAt: phase === 'post' ? res.data.submittedAt : participant.postTestSubmittedAt,
    updatedAt: res.data.submittedAt,
  };
  saveLocalResearchSession(updated);

  return {
    participant: updated,
    result: {
      success: true,
      mode: 'cloud_function',
      responseId: res.data.responseId,
    },
  };
}

export async function recordContentReviewCompletion(
  participant: ResearchParticipantRecord,
  sectionsCompleted: string[]
): Promise<{ participant: ResearchParticipantRecord; result: SubmissionResult }> {
  const requiredIds = CORE_EDUCATIONAL_SECTIONS.map((s) => s.id);
  const allPresent = requiredIds.every((id) => sectionsCompleted.includes(id));
  if (!allPresent) {
    return {
      participant,
      result: {
        success: false,
        mode: 'cloud_function',
        errorCode: 'incomplete_content_sections',
        message: 'All 6 required educational sections must be confirmed before proceeding.',
      },
    };
  }

  const res = await postToTrustedBackend<{
    success: boolean;
    stage: ParticipantStage;
    contentReview: ContentReviewRecord;
  }>('confirmResearchContentReview', {
    studyId: participant.studyId,
    participantCode: participant.participantCode,
    sectionsCompleted: requiredIds,
    participantConfirmedReview: true,
  });

  if (!res.ok) {
    // Do NOT advance to Post-test unless trusted backend confirms
    return {
      participant,
      result: {
        success: false,
        mode: 'cloud_function',
        errorCode: res.code,
        message: res.error,
      },
    };
  }

  const updated: ResearchParticipantRecord = {
    ...participant,
    contentReview: res.data.contentReview,
    stage: res.data.stage,
    updatedAt: res.data.contentReview.confirmedAt,
  };
  saveLocalResearchSession(updated);

  return { participant: updated, result: { success: true, mode: 'cloud_function' } };
}

export async function withdrawResearchParticipant(
  participant: ResearchParticipantRecord
): Promise<SubmissionResult> {
  const res = await postToTrustedBackend<{ success: boolean; withdrawnAt: string }>(
    'withdrawResearchParticipant',
    {
      studyId: participant.studyId,
      participantCode: participant.participantCode,
    }
  );

  if (!res.ok) {
    return {
      success: false,
      mode: 'cloud_function',
      errorCode: res.code,
      message: res.error,
    };
  }

  clearLocalResearchSession();
  return { success: true, mode: 'cloud_function' };
}

export async function resumeParticipantByCode(
  rawCode: string,
  studyId: string = ACTIVE_STUDY_ID
): Promise<{
  found: boolean;
  participant?: ResearchParticipantRecord;
  reason?: 'invalid_format' | 'not_found' | 'backend_not_configured' | 'network_error' | 'rate_limited' | 'service_unavailable';
}> {
  const code = normalizeParticipantCode(rawCode);
  if (!isValidParticipantCodeFormat(code)) {
    return { found: false, reason: 'invalid_format' };
  }

  const res = await postToTrustedBackend<{ participant?: ResearchParticipantRecord }>(
    'resumeResearchParticipant',
    { studyId, participantCode: code }
  );

  if (res.ok && res.data.participant) {
    saveLocalResearchSession(res.data.participant);
    return { found: true, participant: res.data.participant };
  }

  if (!res.ok && res.code === 'rate_limited') {
    return { found: false, reason: 'rate_limited' };
  }
  if (!res.ok && (res.status === 503 || res.code === 'security_check_unavailable' || res.code === 'rate_limit_secret_missing')) {
    return { found: false, reason: 'service_unavailable' };
  }
  if (!res.ok && res.code === 'backend_not_configured') {
    return { found: false, reason: 'backend_not_configured' };
  }
  if (!res.ok && res.code === 'network_error') {
    return { found: false, reason: 'network_error' };
  }
  return { found: false, reason: 'not_found' };
}

// ─────────────────────────────────────────────────────────────────────────────
// AUTHORIZED RESEARCHER DATA LOADER & EXPORTS (NO PII)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchResearchStudyDataset(studyId: string = ACTIVE_STUDY_ID): Promise<{
  participants: ResearchParticipantRecord[];
  responses: ResearchResponseRecord[];
}> {
  if (!configured || !db) {
    return { participants: [], responses: [] };
  }

  const [pSnap, rSnap] = await Promise.all([
    getDocs(query(collection(db, 'research_participants'), where('studyId', '==', studyId))),
    getDocs(query(collection(db, 'research_responses'), where('studyId', '==', studyId))),
  ]);

  const participants: ResearchParticipantRecord[] = pSnap.docs.map((d) => {
    const data = d.data() as ResearchParticipantRecord;
    return { ...data, participantCode: data.participantCode || d.id };
  });

  const responses: ResearchResponseRecord[] = rSnap.docs.map((d) => {
    const data = d.data() as ResearchResponseRecord;
    return { ...data, id: data.id || d.id };
  });

  return { participants, responses };
}

function sanitizeSpreadsheetCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function escapeCsvField(raw: unknown): string {
  const s = raw === null || raw === undefined ? '' : String(raw);
  const safe = sanitizeSpreadsheetCell(s);
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildResearchCsvString(rows: PairedParticipantRow[]): string {
  const qIds = RESEARCH_QUESTIONS.map((q) => q.id);
  const headers = [
    'Participant_Code',
    'Study_ID',
    'Record_Mode',
    'Completion_Status',
    'Complete_Pair',
    'Language',
    'Age_Group',
    'Gender',
    'Education_Level',
    'Governorate',
    'Previous_Antibiotic_Use',
    'Pre_Score_25',
    'Pre_Percentage',
    'Post_Score_25',
    'Post_Percentage',
    'Knowledge_Change_Score',
    'Knowledge_Change_Percentage',
    'Scored_By_Server',
    'Sections_Confirmed',
    'Pre_Submitted_At',
    'Content_Confirmed_At',
    'Post_Submitted_At',
    ...qIds.map((id) => `Pre_${id.toUpperCase()}`),
    ...qIds.map((id) => `Post_${id.toUpperCase()}`),
  ];

  const lines = [headers.map(escapeCsvField).join(',')];

  for (const r of rows) {
    const line = [
      r.participantCode,
      r.studyId,
      r.testModeRecord ? 'TEST_MODE' : 'ACTIVE_STUDY',
      r.stage,
      r.isCompletePair ? 'YES' : 'NO',
      r.languageUsed,
      r.background?.ageGroup ?? '',
      r.background?.gender ?? '',
      r.background?.educationLevel ?? '',
      r.background?.governorate ?? '',
      r.background?.previousAntibioticUse ?? '',
      r.preScore ?? '',
      r.prePercentage ?? '',
      r.postScore ?? '',
      r.postPercentage ?? '',
      r.knowledgeChangeScore ?? '',
      r.knowledgeChangePercentage ?? '',
      r.scoredByServer ? 'YES' : 'NO',
      r.sectionsReviewedCount,
      r.preSubmittedAt ?? '',
      r.contentReviewedAt ?? '',
      r.postSubmittedAt ?? '',
      ...qIds.map((id) => r.preAnswers?.[id] ?? ''),
      ...qIds.map((id) => r.postAnswers?.[id] ?? ''),
    ];
    lines.push(line.map(escapeCsvField).join(','));
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function exportResearchCsvFile(rows: PairedParticipantRow[], studyId: string): void {
  const csv = buildResearchCsvString(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${studyId}_anonymous_dataset_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeXml(value: unknown): string {
  const s = value === null || value === undefined ? '' : sanitizeSpreadsheetCell(String(value));
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlCell(value: unknown, type: 'String' | 'Number' = 'String'): string {
  if (value === null || value === undefined || value === '') {
    return '<Cell><Data ss:Type="String"></Data></Cell>';
  }
  if (type === 'Number' && typeof value === 'number' && Number.isFinite(value)) {
    return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  return `<Cell><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`;
}

export function buildResearchExcelXml(
  rows: PairedParticipantRow[],
  summary: ResearchAnalyticsSummary
): string {
  const qIds = RESEARCH_QUESTIONS.map((q) => q.id);

  const summaryRowsXml = [
    ['Metric', 'Value'],
    ['Total Participants', summary.totalParticipants],
    ['Started Participants', summary.startedParticipants],
    ['Completed Pre-tests', summary.completedPreTests],
    ['Completed Post-tests', summary.completedPostTests],
    ['Complete Paired Records', summary.completePairedRecords],
    ['Incomplete Records', summary.incompleteRecords],
    ['Mean Pre-test Score (Paired, /25)', summary.meanPreScore ?? 'N/A'],
    ['Mean Post-test Score (Paired, /25)', summary.meanPostScore ?? 'N/A'],
    ['Mean Pre-test % (Paired)', summary.meanPrePercentage ?? 'N/A'],
    ['Mean Post-test % (Paired)', summary.meanPostPercentage ?? 'N/A'],
    ['Mean Paired Change % (Post - Pre)', summary.meanPairedDifferencePercentage ?? 'N/A'],
    ['SD Pre-test % (Paired)', summary.sdPrePercentage ?? 'N/A'],
    ['SD Post-test % (Paired)', summary.sdPostPercentage ?? 'N/A'],
    ['SD Paired Difference %', summary.sdPairedDifferencePercentage ?? 'N/A'],
    [
      'Statistical Significance Note',
      'Perform paired t-test or Wilcoxon signed-rank test in SPSS/R before reporting p-values.',
    ],
  ]
    .map(
      ([label, val]) =>
        `<Row>${xmlCell(label, 'String')}${xmlCell(val, typeof val === 'number' ? 'Number' : 'String')}</Row>`
    )
    .join('');

  const dataHeaders = [
    'Participant_Code',
    'Record_Mode',
    'Stage',
    'Complete_Pair',
    'Age_Group',
    'Gender',
    'Education_Level',
    'Governorate',
    'Previous_Antibiotic_Use',
    'Pre_Score',
    'Pre_Pct',
    'Post_Score',
    'Post_Pct',
    'Change_Score',
    'Change_Pct',
    'Pre_Submitted_At',
    'Content_Confirmed_At',
    'Post_Submitted_At',
    ...qIds.map((id) => `Pre_${id.toUpperCase()}`),
    ...qIds.map((id) => `Post_${id.toUpperCase()}`),
  ];

  const dataRowsXml = [
    `<Row>${dataHeaders.map((h) => xmlCell(h, 'String')).join('')}</Row>`,
    ...rows.map((r) => {
      const cells = [
        xmlCell(r.participantCode),
        xmlCell(r.testModeRecord ? 'TEST_MODE' : 'ACTIVE'),
        xmlCell(r.stage),
        xmlCell(r.isCompletePair ? 'YES' : 'NO'),
        xmlCell(r.background?.ageGroup ?? ''),
        xmlCell(r.background?.gender ?? ''),
        xmlCell(r.background?.educationLevel ?? ''),
        xmlCell(r.background?.governorate ?? ''),
        xmlCell(r.background?.previousAntibioticUse ?? ''),
        xmlCell(r.preScore, 'Number'),
        xmlCell(r.prePercentage, 'Number'),
        xmlCell(r.postScore, 'Number'),
        xmlCell(r.postPercentage, 'Number'),
        xmlCell(r.knowledgeChangeScore, 'Number'),
        xmlCell(r.knowledgeChangePercentage, 'Number'),
        xmlCell(r.preSubmittedAt ?? ''),
        xmlCell(r.contentReviewedAt ?? ''),
        xmlCell(r.postSubmittedAt ?? ''),
        ...qIds.map((id) => xmlCell(r.preAnswers?.[id] ?? '')),
        ...qIds.map((id) => xmlCell(r.postAnswers?.[id] ?? '')),
      ];
      return `<Row>${cells.join('')}</Row>`;
    }),
  ].join('');

  const demoEntries: Array<{
    category: string;
    item: ResearchAnalyticsSummary['byAgeGroup'][number];
  }> = [
    ...summary.byAgeGroup.map((item) => ({ category: 'Age Group', item })),
    ...summary.byGender.map((item) => ({ category: 'Gender', item })),
    ...summary.byEducationLevel.map((item) => ({ category: 'Education Level', item })),
    ...summary.byGovernorate.map((item) => ({ category: 'Governorate', item })),
    ...summary.byPreviousAntibioticUse.map((item) => ({
      category: 'Previous Antibiotic Use',
      item,
    })),
  ];

  const demoRowsXml = [
    `<Row>${['Category', 'Group_EN', 'Group_AR', 'Total_N', 'Complete_Pairs', 'Mean_Pre_Pct', 'Mean_Post_Pct', 'Mean_Change_Pct']
      .map((h) => xmlCell(h))
      .join('')}</Row>`,
    ...demoEntries.map(
      ({ category, item }) =>
        `<Row>${xmlCell(category)}${xmlCell(item.label.en)}${xmlCell(item.label.ar)}${xmlCell(
          item.totalParticipants,
          'Number'
        )}${xmlCell(item.completePairs, 'Number')}${xmlCell(
          item.meanPrePercentage,
          'Number'
        )}${xmlCell(item.meanPostPercentage, 'Number')}${xmlCell(
          item.meanChangePercentage,
          'Number'
        )}</Row>`
    ),
  ].join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Summary_Statistics"><Table>${summaryRowsXml}</Table></Worksheet>
  <Worksheet ss:Name="Paired_Participant_Data"><Table>${dataRowsXml}</Table></Worksheet>
  <Worksheet ss:Name="Demographic_Breakdown"><Table>${demoRowsXml}</Table></Worksheet>
</Workbook>`;
}

export function exportResearchExcelFile(
  rows: PairedParticipantRow[],
  summary: ResearchAnalyticsSummary,
  studyId: string
): void {
  const xml = buildResearchExcelXml(rows, summary);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${studyId}_anonymous_workbook_${new Date().toISOString().slice(0, 10)}.xls`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Requests an authorized server-generated Excel (.xlsx) or CSV (.csv) export
 * from the trusted `exportResearchStudyData` Cloud Function using the signed-in
 * researcher/admin's Firebase Auth ID token.
 *
 * - Never exposes answer keys on the client.
 * - Never overwrites original Firestore records.
 * - Logs non-sensitive export audit metadata on the server.
 */
export async function requestAuthorizedResearchExport(params: {
  studyId?: string;
  format: ResearchExportFormat;
  scope: ResearchExportScope;
}): Promise<ResearchExportResponse> {
  const fnBase = getResearchFunctionsBaseUrl();
  if (!fnBase) {
    return {
      success: false,
      errorCode: 'backend_not_configured',
      message: 'Trusted research backend (VITE_RESEARCH_FUNCTIONS_URL) is not configured.',
    };
  }

  const currentUser = auth?.currentUser;
  if (!currentUser) {
    return {
      success: false,
      errorCode: 'unauthenticated',
      message: 'You must be signed in as an authorized researcher or administrator.',
    };
  }

  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch(`${fnBase}/exportResearchStudyData`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        studyId: params.studyId || ACTIVE_STUDY_ID,
        format: params.format,
        scope: params.scope,
      }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      fileName?: string;
      mimeType?: string;
      contentBase64?: string;
      summary?: ResearchExportSummary;
      code?: string;
      error?: string;
    };

    if (!res.ok || !payload.success || !payload.contentBase64 || !payload.fileName) {
      return {
        success: false,
        errorCode: payload.code || `http_${res.status}`,
        message: payload.error || `Export request failed (HTTP ${res.status}).`,
      };
    }

    // Decode Base64 safely to binary Blob and trigger download
    const binaryStr = atob(payload.contentBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    const blob = new Blob([bytes], {
      type: payload.mimeType || 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = payload.fileName;
    a.click();
    URL.revokeObjectURL(url);

    return {
      success: true,
      fileName: payload.fileName,
      summary: payload.summary,
    };
  } catch (err) {
    return {
      success: false,
      errorCode: 'network_error',
      message: err instanceof Error ? err.message : 'Unable to reach export server.',
    };
  }
}
