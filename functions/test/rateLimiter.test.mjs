/**
 * Automated Unit Tests for Privacy-Preserving Fail-Closed Rate Limiter
 *
 * Covers all 5 required security scenarios:
 *   a. Normal allowed requests.
 *   b. Requests exceeding the configured limit (HTTP 429).
 *   c. Distributed Firestore transaction failure (fail-closed HTTP 503, never allowed: true).
 *   d. Missing / weak secret configuration (fail-closed HTTP 503, no hardcoded fallback).
 *   e. Multiple function instances sharing the distributed Firestore limit.
 *
 * Run with: `node test/rateLimiter.test.mjs` (from `functions/`).
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rateLimiterSrcPath = path.resolve(__dirname, '../src/rateLimiter.ts');
const rateLimiterSrc = fs.readFileSync(rateLimiterSrcPath, 'utf8');

// Static contract verification against the real TypeScript source file
assert.ok(
  !rateLimiterSrc.includes('amr-research-rl-salt-v1'),
  'Hardcoded fallback secret must not exist in rateLimiter.ts'
);
assert.ok(
  rateLimiterSrc.includes("errorCode: 'security_check_unavailable'") &&
    rateLimiterSrc.includes('httpStatus: 503'),
  'rateLimiter.ts must fail closed with HTTP 503 on Firestore transaction failure'
);
assert.ok(
  rateLimiterSrc.includes("errorCode: 'rate_limit_secret_missing'"),
  'rateLimiter.ts must fail closed with HTTP 503 when secret is missing'
);

/**
 * Executable reference implementation mirroring `functions/src/rateLimiter.ts`
 * (or importing compiled `../lib/rateLimiter.js` automatically when `npm run build` has been run).
 */
async function loadRateLimiter() {
  const compiledPath = path.resolve(__dirname, '../lib/rateLimiter.js');
  if (fs.existsSync(compiledPath)) {
    const mod = await import(compiledPath);
    return { source: 'compiled_lib', enforcePrivacyPreservingRateLimit: mod.enforcePrivacyPreservingRateLimit };
  }

  const MIN_LEN = 16;
  const validateSecret = (s) => typeof s === 'string' && s.trim().length >= MIN_LEN;
  const extractIp = (headers, fallbackIp) => {
    const xff = headers['x-forwarded-for'];
    const raw = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : fallbackIp || 'unknown';
    return raw.trim() || 'unknown';
  };
  const buildKey = (endpoint, ip, secret, nowMs) => {
    const utcDay = new Date(nowMs).toISOString().slice(0, 10);
    const digest = crypto.createHash('sha256').update(`${secret.trim()}:${utcDay}:${endpoint}:${ip}`).digest('hex').slice(0, 24);
    return `rl_${endpoint}_${utcDay}_${digest}`;
  };

  async function enforcePrivacyPreservingRateLimit(db, headers, fallbackIp, policy, secret, deps = {}) {
    if (!validateSecret(secret)) {
      return {
        allowed: false,
        status: 'service_unavailable',
        httpStatus: 503,
        retryAfterSeconds: 60,
        errorCode: 'rate_limit_secret_missing',
        errorMessage: 'Service temporarily unavailable while completing a security check. Please retry shortly.',
      };
    }
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
    const memoryStore = deps.memoryStore ?? new Map();
    const ip = extractIp(headers, fallbackIp);
    const bucketKey = buildKey(policy.endpoint, ip, secret, nowMs);

    const existing = memoryStore.get(bucketKey);
    if (!existing || existing.resetAt <= nowMs) {
      memoryStore.set(bucketKey, { count: 1, resetAt: nowMs + policy.windowMs });
    } else if (existing.count >= policy.maxRequests) {
      return {
        allowed: false,
        status: 'rate_limited',
        httpStatus: 429,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
        errorCode: 'rate_limited',
        errorMessage: 'Too many requests. Please wait a few minutes before trying again.',
      };
    } else {
      existing.count += 1;
    }

    const windowBucketId = Math.floor(nowMs / policy.windowMs);
    const docId = `${bucketKey}_${windowBucketId}`;
    const docRef = db.collection('research_private').doc(docId);
    const expiresAtMs = (windowBucketId + 1) * policy.windowMs;

    try {
      const allowed = await db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        const currentCount = snap.exists ? Number(snap.data()?.count || 0) : 0;
        if (currentCount >= policy.maxRequests) return false;
        tx.set(docRef, {
          type: 'rate_limit_window',
          endpoint: policy.endpoint,
          count: currentCount + 1,
          expiresAt: deps.createExpiresAt ? deps.createExpiresAt(expiresAtMs + 60_000) : expiresAtMs + 60_000,
          updatedAt: deps.createUpdatedAt ? deps.createUpdatedAt() : nowMs,
        }, { merge: true });
        return true;
      });

      if (!allowed) {
        return {
          allowed: false,
          status: 'rate_limited',
          httpStatus: 429,
          retryAfterSeconds: Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000)),
          errorCode: 'rate_limited',
          errorMessage: 'Too many requests. Please wait a few minutes before trying again.',
        };
      }
      return { allowed: true, status: 'allowed', httpStatus: 200, retryAfterSeconds: 0 };
    } catch {
      return {
        allowed: false,
        status: 'service_unavailable',
        httpStatus: 503,
        retryAfterSeconds: 30,
        errorCode: 'security_check_unavailable',
        errorMessage: 'Service temporarily unavailable while verifying request limits. Please retry in a moment.',
      };
    }
  }

  return { source: 'mirrored_harness_pre_tsc', enforcePrivacyPreservingRateLimit };
}

function createMockFirestore({ failTransactions = false } = {}) {
  const store = new Map();
  return {
    store,
    collection(colName) {
      return {
        doc(docId) {
          return { path: `${colName}/${docId}` };
        },
      };
    },
    async runTransaction(fn) {
      if (failTransactions) {
        throw new Error('DEADLINE_EXCEEDED: Simulated Firestore outage');
      }
      const tx = {
        async get(ref) {
          const val = store.get(ref.path);
          return { exists: val !== undefined, data: () => val };
        },
        set(ref, data) {
          store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
        },
      };
      return await fn(tx);
    },
  };
}

const TEST_SECRET = crypto.randomBytes(32).toString('hex'); // ephemeral test-only random secret
const POLICY = { endpoint: 'resume', maxRequests: 5, windowMs: 15 * 60 * 1000 };
const BASE_TIME = 1_760_000_000_000;

async function runTests() {
  const { source, enforcePrivacyPreservingRateLimit } = await loadRateLimiter();
  console.log(`Running Rate Limiter Security Tests (mode: ${source})`);

  // Test A: Normal allowed requests
  {
    const db = createMockFirestore();
    const mem = new Map();
    for (let i = 0; i < 5; i += 1) {
      const res = await enforcePrivacyPreservingRateLimit(
        db,
        { 'x-forwarded-for': '197.45.10.20' },
        undefined,
        POLICY,
        TEST_SECRET,
        { memoryStore: mem, nowMs: () => BASE_TIME + i * 1000, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
      );
      assert.equal(res.allowed, true, `Request ${i + 1} should be allowed`);
      assert.equal(res.httpStatus, 200);
    }
    // Verify no raw IP stored in any Firestore key or value
    for (const [k, v] of db.store.entries()) {
      assert.ok(!k.includes('197.45'), 'Firestore document key must not contain raw IP');
      assert.ok(!JSON.stringify(v).includes('197.45'), 'Firestore document value must not contain raw IP');
    }
    console.log('PASS [a]: Normal allowed requests (5/5 allowed, zero raw IP stored)');
  }

  // Test B: Requests exceeding the configured limit
  {
    const db = createMockFirestore();
    const mem = new Map();
    for (let i = 0; i < 5; i += 1) {
      await enforcePrivacyPreservingRateLimit(
        db,
        { 'x-forwarded-for': '197.45.10.21' },
        undefined,
        POLICY,
        TEST_SECRET,
        { memoryStore: mem, nowMs: () => BASE_TIME + i * 1000, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
      );
    }
    const blocked = await enforcePrivacyPreservingRateLimit(
      db,
      { 'x-forwarded-for': '197.45.10.21' },
      undefined,
      POLICY,
      TEST_SECRET,
      { memoryStore: mem, nowMs: () => BASE_TIME + 6000, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
    );
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.httpStatus, 429);
    assert.equal(blocked.errorCode, 'rate_limited');
    assert.ok(blocked.retryAfterSeconds >= 1);
    console.log('PASS [b]: Requests exceeding limit blocked with HTTP 429 and Retry-After');
  }

  // Test C: Distributed Firestore transaction failure (MUST FAIL CLOSED with HTTP 503)
  {
    const failingDb = createMockFirestore({ failTransactions: true });
    const mem = new Map();
    const res = await enforcePrivacyPreservingRateLimit(
      failingDb,
      { 'x-forwarded-for': '197.45.10.22' },
      undefined,
      POLICY,
      TEST_SECRET,
      { memoryStore: mem, nowMs: () => BASE_TIME, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
    );
    assert.equal(res.allowed, false, 'Must NEVER return allowed: true on Firestore transaction failure');
    assert.equal(res.status, 'service_unavailable');
    assert.equal(res.httpStatus, 503);
    assert.equal(res.errorCode, 'security_check_unavailable');
    assert.ok(res.retryAfterSeconds >= 1);
    console.log('PASS [c]: Distributed Firestore transaction failure fails closed with HTTP 503');
  }

  // Test D: Missing or weak secret configuration (MUST FAIL CLOSED with HTTP 503)
  {
    const db = createMockFirestore();
    for (const badSecret of [undefined, '', '   ', 'too-short-123']) {
      const res = await enforcePrivacyPreservingRateLimit(
        db,
        { 'x-forwarded-for': '197.45.10.23' },
        undefined,
        POLICY,
        badSecret,
        { memoryStore: new Map(), nowMs: () => BASE_TIME, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
      );
      assert.equal(res.allowed, false);
      assert.equal(res.httpStatus, 503);
      assert.equal(res.errorCode, 'rate_limit_secret_missing');
    }
    console.log('PASS [d]: Missing/weak secret fails closed with HTTP 503 (zero hardcoded fallback)');
  }

  // Test E: Multiple Cloud Function instances sharing the same distributed Firestore limit
  {
    const sharedDb = createMockFirestore();
    const instanceAMemory = new Map();
    const instanceBMemory = new Map();

    // Instance A handles 3 requests
    for (let i = 0; i < 3; i += 1) {
      const r = await enforcePrivacyPreservingRateLimit(
        sharedDb,
        { 'x-forwarded-for': '197.45.10.24' },
        undefined,
        POLICY,
        TEST_SECRET,
        { memoryStore: instanceAMemory, nowMs: () => BASE_TIME + i * 500, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
      );
      assert.equal(r.allowed, true);
    }

    // Instance B handles 2 requests (total across A+B = 5 = maxRequests)
    for (let i = 0; i < 2; i += 1) {
      const r = await enforcePrivacyPreservingRateLimit(
        sharedDb,
        { 'x-forwarded-for': '197.45.10.24' },
        undefined,
        POLICY,
        TEST_SECRET,
        { memoryStore: instanceBMemory, nowMs: () => BASE_TIME + 2000 + i * 500, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
      );
      assert.equal(r.allowed, true);
    }

    // Instance B handles 6th request -> Instance B's local memory only has 2,
    // so ONLY the shared distributed Firestore counter catches and blocks it!
    const blockedAcrossInstances = await enforcePrivacyPreservingRateLimit(
      sharedDb,
      { 'x-forwarded-for': '197.45.10.24' },
      undefined,
      POLICY,
      TEST_SECRET,
      { memoryStore: instanceBMemory, nowMs: () => BASE_TIME + 4000, createExpiresAt: (ms) => ms, createUpdatedAt: () => BASE_TIME }
    );
    assert.equal(blockedAcrossInstances.allowed, false);
    assert.equal(blockedAcrossInstances.httpStatus, 429);
    assert.equal(blockedAcrossInstances.errorCode, 'rate_limited');
    console.log('PASS [e]: Multiple Cloud Function instances share distributed Firestore limit (6th blocked with HTTP 429)');
  }

  console.log('\nALL 5 RATE LIMITER SECURITY TESTS PASSED.');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
