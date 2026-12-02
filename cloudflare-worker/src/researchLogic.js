/**
 * Cloudflare Worker — Authoritative Research Answer Key, Ethics Gate,
 * Validation & Fail-Closed Privacy-Preserving Rate Limiter
 */

export const RESEARCH_MAX_SCORE = 25;
export const MIN_RATE_LIMIT_SECRET_LENGTH = 16;

export const REQUIRED_EDUCATIONAL_SECTION_IDS = [
  'what',
  'bacteria-virus',
  'resistance',
  'misuse',
  'safe-use',
  'roles',
];

export const SERVER_ANSWER_KEY = Object.freeze({
  q1: 'B', q2: 'C', q3: 'A', q4: 'B', q5: 'C', q6: 'A',
  q7: 'B', q8: 'B', q9: 'C', q10: 'B', q11: 'C', q12: 'B',
  q13: 'B', q14: 'A', q15: 'A', q16: 'A', q17: 'A', q18: 'A', q19: 'A',
  q20: 'C', q21: 'B', q22: 'C', q23: 'C', q24: 'B', q25: 'C',
});

export const REQUIRED_QUESTION_IDS = Object.keys(SERVER_ANSWER_KEY);

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_REGEX = /^AMR-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export const VALID_AGE_GROUPS = new Set(['18-24', '25-34', '35-44', '45-54', '55+']);
export const VALID_GENDERS = new Set(['male', 'female', 'prefer_not_to_say']);
export const VALID_EDUCATION = new Set([
  'no_formal', 'primary', 'preparatory', 'secondary', 'university', 'postgraduate',
]);
export const VALID_PREV_ABX = new Set(['yes', 'no', 'not_sure']);
export const VALID_GOVERNORATES = new Set([
  'cairo', 'giza', 'alexandria', 'dakahlia', 'red_sea', 'beheira', 'faiyum',
  'gharbia', 'ismailia', 'monufia', 'minya', 'qalyubia', 'new_valley', 'suez',
  'aswan', 'asyut', 'beni_suef', 'port_said', 'damietta', 'sharqia', 'south_sinai',
  'kafr_el_sheikh', 'matrouh', 'luxor', 'qena', 'north_sinai', 'sohag',
]);

export function generateAnonymousCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < 8; i += 1) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `AMR-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function validateAnswersPayload(answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    return { valid: false, error: 'Answers payload must be an object map.' };
  }
  const keys = Object.keys(answers);
  if (keys.length !== REQUIRED_QUESTION_IDS.length) {
    return {
      valid: false,
      error: `Expected exactly ${REQUIRED_QUESTION_IDS.length} answers, received ${keys.length}.`,
    };
  }
  const normalized = {};
  for (const qId of REQUIRED_QUESTION_IDS) {
    const val = answers[qId];
    if (val !== 'A' && val !== 'B' && val !== 'C' && val !== 'D') {
      return { valid: false, error: `Missing or invalid answer for ${qId}.` };
    }
    normalized[qId] = val;
  }
  return { valid: true, normalized };
}

export function validateRequiredContentSections(sectionsCompleted) {
  if (!Array.isArray(sectionsCompleted)) {
    return { valid: false, error: 'sectionsCompleted must be an array of section IDs.' };
  }
  const requiredSet = new Set(REQUIRED_EDUCATIONAL_SECTION_IDS);
  const uniqueSet = new Set();
  for (const item of sectionsCompleted) {
    if (typeof item !== 'string' || !requiredSet.has(item)) {
      return { valid: false, error: `Invalid educational section ID: ${String(item)}` };
    }
    uniqueSet.add(item);
  }
  const missing = REQUIRED_EDUCATIONAL_SECTION_IDS.filter((id) => !uniqueSet.has(id));
  if (missing.length > 0) {
    return { valid: false, error: `Missing required educational sections: ${missing.join(', ')}.` };
  }
  return { valid: true, normalized: [...REQUIRED_EDUCATIONAL_SECTION_IDS] };
}

export function scoreResearchAnswers(answers) {
  let score = 0;
  for (const qId of REQUIRED_QUESTION_IDS) {
    const given = answers[qId];
    if (given !== 'D' && given === SERVER_ANSWER_KEY[qId]) {
      score += 1;
    }
  }
  const percentage = Math.round((score / RESEARCH_MAX_SCORE) * 10000) / 100;
  return { score, maxScore: RESEARCH_MAX_SCORE, percentage };
}

export function evaluateStudyGovernanceRecord(data) {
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

// ── Fail-Closed Privacy-Preserving Rate Limiter (Web Crypto SHA-256) ──

const workerMemoryBuckets = new Map();

async function sha256Hex24(input) {
  const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const arr = Array.from(new Uint8Array(hashBuf));
  return arr
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

export async function enforceFailClosedRateLimit({
  firestore,
  request,
  policy,
  secret,
  memoryStore = workerMemoryBuckets,
  nowMs = Date.now(),
}) {
  if (typeof secret !== 'string' || secret.trim().length < MIN_RATE_LIMIT_SECRET_LENGTH) {
    return {
      allowed: false,
      httpStatus: 503,
      retryAfterSeconds: 60,
      errorCode: 'rate_limit_secret_missing',
      errorMessage:
        'Service temporarily unavailable while completing a security check. Please retry shortly.',
    };
  }

  const cfIp = request.headers.get('cf-connecting-ip');
  const xff = request.headers.get('x-forwarded-for');
  const transientIp = (cfIp || (xff ? xff.split(',')[0] : '') || 'unknown').trim() || 'unknown';
  const utcDay = new Date(nowMs).toISOString().slice(0, 10);
  const digest = await sha256Hex24(`${secret.trim()}:${utcDay}:${policy.endpoint}:${transientIp}`);
  const bucketKey = `rl_${policy.endpoint}_${utcDay}_${digest}`;

  // Layer 1: In-memory burst guard
  if (memoryStore.size > 2000) {
    for (const [k, v] of memoryStore.entries()) {
      if (v.resetAt <= nowMs) memoryStore.delete(k);
    }
  }
  const existing = memoryStore.get(bucketKey);
  if (!existing || existing.resetAt <= nowMs) {
    memoryStore.set(bucketKey, { count: 1, resetAt: nowMs + policy.windowMs });
  } else if (existing.count >= policy.maxRequests) {
    return {
      allowed: false,
      httpStatus: 429,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
      errorCode: 'rate_limited',
      errorMessage: 'Too many requests. Please wait a few minutes before trying again.',
    };
  } else {
    existing.count += 1;
  }

  // Layer 2: Distributed Firestore REST atomic transaction (FAIL CLOSED -> HTTP 503 on error)
  const windowBucketId = Math.floor(nowMs / policy.windowMs);
  const docId = `${bucketKey}_${windowBucketId}`;
  const expiresAtMs = (windowBucketId + 1) * policy.windowMs;

  try {
    const allowed = await firestore.incrementRateLimitWindow(
      docId,
      policy.endpoint,
      policy.maxRequests,
      new Date(expiresAtMs + 60_000).toISOString()
    );
    if (!allowed) {
      return {
        allowed: false,
        httpStatus: 429,
        retryAfterSeconds: Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000)),
        errorCode: 'rate_limited',
        errorMessage: 'Too many requests. Please wait a few minutes before trying again.',
      };
    }
    return { allowed: true, httpStatus: 200, retryAfterSeconds: 0 };
  } catch {
    return {
      allowed: false,
      httpStatus: 503,
      retryAfterSeconds: 30,
      errorCode: 'security_check_unavailable',
      errorMessage:
        'Service temporarily unavailable while verifying request limits. Please retry in a moment.',
    };
  }
}
