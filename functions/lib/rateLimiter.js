"use strict";
/**
 * Privacy-Preserving Fail-Closed Rate Limiter for Public Research Study Cloud Functions
 *
 * Security & Privacy Principles:
 * - Zero PII persisted: raw client IP addresses are NEVER stored in Firestore or logs.
 * - Uses a daily-rotating salted SHA-256 hash (24 hex chars) keyed by a strong secret
 *   supplied exclusively via Firebase Secret Manager (`RESEARCH_RATE_LIMIT_SALT`).
 * - NO hardcoded fallback secret: if the secret is missing or weak (< 16 chars), the
 *   rate limiter fails closed with HTTP 503 (`rate_limit_secret_missing`).
 * - Two-layer fail-closed protection:
 *     1) Fast per-instance in-memory sliding window (stops burst floods immediately).
 *     2) Distributed Firestore fixed-window transaction under `research_private/`.
 * - FAIL-CLOSED on backend failure: if the distributed Firestore transaction fails,
 *   the limiter NEVER returns `allowed: true`; it returns HTTP 503
 *   (`security_check_unavailable`) with a controlled retry message.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MIN_RATE_LIMIT_SECRET_LENGTH = void 0;
exports.extractTransientNetworkKey = extractTransientNetworkKey;
exports.validateRateLimitSecret = validateRateLimitSecret;
exports.buildDailyAnonymousRateKey = buildDailyAnonymousRateKey;
exports.checkInMemoryRateLimit = checkInMemoryRateLimit;
exports.enforcePrivacyPreservingRateLimit = enforcePrivacyPreservingRateLimit;
const crypto = __importStar(require("crypto"));
const admin = __importStar(require("firebase-admin"));
exports.MIN_RATE_LIMIT_SECRET_LENGTH = 16;
const defaultMemoryBuckets = new Map();
function extractTransientNetworkKey(headers, fallbackIp) {
    const xff = headers['x-forwarded-for'];
    const rawFirst = Array.isArray(xff)
        ? xff[0]
        : typeof xff === 'string'
            ? xff.split(',')[0]
            : fallbackIp || 'unknown';
    return rawFirst.trim() || 'unknown';
}
function validateRateLimitSecret(secret) {
    return typeof secret === 'string' && secret.trim().length >= exports.MIN_RATE_LIMIT_SECRET_LENGTH;
}
/**
 * Produces an irreversible, daily-rotating salted SHA-256 key from the transient network address.
 * Throws if secret is missing or below minimum strength; never uses a hardcoded default.
 */
function buildDailyAnonymousRateKey(endpoint, transientIp, secret, nowMs = Date.now()) {
    if (!validateRateLimitSecret(secret)) {
        throw new Error('RATE_LIMIT_SECRET_MISSING');
    }
    const utcDay = new Date(nowMs).toISOString().slice(0, 10);
    const digest = crypto
        .createHash('sha256')
        .update(`${secret.trim()}:${utcDay}:${endpoint}:${transientIp}`)
        .digest('hex')
        .slice(0, 24);
    return `rl_${endpoint}_${utcDay}_${digest}`;
}
function checkInMemoryRateLimit(bucketKey, maxRequests, windowMs, nowMs = Date.now(), memoryStore = defaultMemoryBuckets) {
    if (memoryStore.size > 2000) {
        for (const [k, v] of memoryStore.entries()) {
            if (v.resetAt <= nowMs)
                memoryStore.delete(k);
        }
    }
    const existing = memoryStore.get(bucketKey);
    if (!existing || existing.resetAt <= nowMs) {
        memoryStore.set(bucketKey, { count: 1, resetAt: nowMs + windowMs });
        return { allowed: true, status: 'allowed', httpStatus: 200, retryAfterSeconds: 0 };
    }
    if (existing.count >= maxRequests) {
        return {
            allowed: false,
            status: 'rate_limited',
            httpStatus: 429,
            retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
            errorCode: 'rate_limited',
            errorMessage: 'Too many requests. Please wait a few minutes before trying again.',
        };
    }
    existing.count += 1;
    return { allowed: true, status: 'allowed', httpStatus: 200, retryAfterSeconds: 0 };
}
/**
 * Enforces fail-closed rate limiting across both per-instance memory and the
 * distributed Firestore transaction store under `research_private/`.
 */
async function enforcePrivacyPreservingRateLimit(db, headers, fallbackIp, policy, secret, deps = {}) {
    if (!validateRateLimitSecret(secret)) {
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
    const memoryStore = deps.memoryStore ?? defaultMemoryBuckets;
    const transientIp = extractTransientNetworkKey(headers, fallbackIp);
    const bucketKey = buildDailyAnonymousRateKey(policy.endpoint, transientIp, secret, nowMs);
    // Layer 1: Fast per-instance in-memory burst guard
    const memResult = checkInMemoryRateLimit(bucketKey, policy.maxRequests, policy.windowMs, nowMs, memoryStore);
    if (!memResult.allowed) {
        return memResult;
    }
    // Layer 2: Authoritative distributed Firestore fixed-window transaction
    const windowBucketId = Math.floor(nowMs / policy.windowMs);
    const docId = `${bucketKey}_${windowBucketId}`;
    const docRef = db.collection('research_private').doc(docId);
    const expiresAtMs = (windowBucketId + 1) * policy.windowMs;
    const expiresAtVal = deps.createExpiresAt
        ? deps.createExpiresAt(expiresAtMs + 60000)
        : admin.firestore.Timestamp.fromMillis(expiresAtMs + 60000);
    const updatedAtVal = deps.createUpdatedAt
        ? deps.createUpdatedAt()
        : admin.firestore.FieldValue.serverTimestamp();
    try {
        const allowed = await db.runTransaction(async (tx) => {
            const snap = await tx.get(docRef);
            const currentCount = snap.exists ? Number(snap.data()?.count || 0) : 0;
            if (currentCount >= policy.maxRequests) {
                return false;
            }
            tx.set(docRef, {
                type: 'rate_limit_window',
                endpoint: policy.endpoint,
                count: currentCount + 1,
                expiresAt: expiresAtVal,
                updatedAt: updatedAtVal,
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
    }
    catch {
        // FAIL CLOSED: never silently bypass distributed protection when Firestore transaction fails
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
//# sourceMappingURL=rateLimiter.js.map