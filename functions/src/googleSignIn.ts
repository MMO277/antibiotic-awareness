/**
 * Google sign-in exchange for the Android app.
 *
 * The app obtains a Google credential from the device (Android AccountManager today, and a
 * Credential Manager ID token if the APK is upgraded later) and posts it here. This function
 * verifies that credential with Google, then mints a Firebase custom token for the matching
 * account.
 *
 * This replaces the previous bridge, which derived a password from the user's email address
 * with a hardcoded salt that shipped in the public bundle, so anyone who knew an email
 * address could sign in as that user. No password exists in this flow.
 *
 * Security properties:
 * - The Google token is verified server-side by Google's tokeninfo endpoint. A forged token
 *   never reaches the Firebase Admin SDK.
 * - The token audience must match one of the project's OAuth client ids, so a token minted
 *   for a different app cannot be replayed here.
 * - The email must be verified by Google before an account is created or signed in.
 * - Requests are rate limited with the same fail-closed, privacy-preserving limiter the
 *   research endpoints use.
 */
import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { enforcePrivacyPreservingRateLimit, RateLimitPolicy } from './rateLimiter';

const RATE_LIMIT_SALT = defineSecret('RESEARCH_RATE_LIMIT_SALT');
const GOOGLE_OAUTH_CLIENT_IDS = defineSecret('GOOGLE_OAUTH_CLIENT_IDS');

const TOKENINFO_ENDPOINT = 'https://oauth2.googleapis.com/tokeninfo';

interface FetchResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}
type FetchFn = (url: string) => Promise<FetchResponse>;

const httpFetch = (globalThis as unknown as { fetch?: FetchFn }).fetch;

const SIGN_IN_POLICY: RateLimitPolicy = {
  endpoint: 'google_sign_in',
  maxRequests: 20,
  windowMs: 15 * 60 * 1000,
};

interface GoogleTokenFacts {
  email: string;
  audience: string;
  emailVerified: boolean;
}

function readAllowedAudiences(): string[] {
  let raw = '';
  try {
    raw = GOOGLE_OAUTH_CLIENT_IDS.value();
  } catch {
    raw = String(process.env.GOOGLE_OAUTH_CLIENT_IDS || '');
  }
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function readRateLimitSalt(): string | undefined {
  try {
    return RATE_LIMIT_SALT.value();
  } catch {
    return process.env.RESEARCH_RATE_LIMIT_SALT;
  }
}

async function verifyGoogleToken(
  idToken?: string,
  accessToken?: string
): Promise<GoogleTokenFacts | null> {
  if (!httpFetch) return null;
  let query = '';
  if (idToken) {
    query = `id_token=${encodeURIComponent(idToken)}`;
  } else if (accessToken) {
    query = `access_token=${encodeURIComponent(accessToken)}`;
  } else {
    return null;
  }

  try {
    const response = await httpFetch(`${TOKENINFO_ENDPOINT}?${query}`);
    if (!response.ok) return null;
    const data = (await response.json()) as Record<string, unknown>;

    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) return null;

    const emailVerified =
      data.email_verified === true ||
      data.email_verified === 'true' ||
      data.verified_email === true;

    const audience =
      typeof data.aud === 'string'
        ? data.aud
        : typeof data.azp === 'string'
          ? data.azp
          : '';

    return { email, audience, emailVerified };
  } catch {
    return null;
  }
}

export const mintCustomTokenFromGoogle = onRequest(
  { cors: true, maxInstances: 10, secrets: [RATE_LIMIT_SALT, GOOGLE_OAUTH_CLIENT_IDS] },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ code: 'method_not_allowed', error: 'Method not allowed' });
      return;
    }

    const db = admin.firestore();
    const limit = await enforcePrivacyPreservingRateLimit(
      db,
      req.headers as Record<string, string | string[] | undefined>,
      req.ip,
      SIGN_IN_POLICY,
      readRateLimitSalt()
    );
    if (!limit.allowed) {
      res.set('Retry-After', String(limit.retryAfterSeconds));
      res.status(limit.httpStatus).json({
        code: limit.errorCode || (limit.httpStatus === 503 ? 'security_check_unavailable' : 'rate_limited'),
        error:
          limit.errorMessage ||
          (limit.httpStatus === 503
            ? 'Service temporarily unavailable. Please retry in a moment.'
            : 'Too many sign-in attempts. Please wait a few minutes and try again.'),
        retryAfterSeconds: limit.retryAfterSeconds,
      });
      return;
    }

    const allowedAudiences = readAllowedAudiences();
    if (allowedAudiences.length === 0) {
      res.status(503).json({
        code: 'google_sign_in_not_configured',
        error: 'Sign-in is temporarily unavailable while completing a security check.',
      });
      return;
    }

    const body = (req.body || {}) as {
      idToken?: unknown;
      accessToken?: unknown;
      email?: unknown;
    };
    const idToken = typeof body.idToken === 'string' ? body.idToken : undefined;
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken : undefined;
    const claimedEmail =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;

    const facts = await verifyGoogleToken(idToken, accessToken);
    if (!facts) {
      res.status(401).json({
        code: 'google_token_invalid',
        error: 'The Google credential could not be verified.',
      });
      return;
    }
    if (!facts.emailVerified) {
      res.status(403).json({
        code: 'google_email_unverified',
        error: 'This Google account has no verified email address.',
      });
      return;
    }
    if (!allowedAudiences.includes(facts.audience)) {
      res.status(403).json({
        code: 'google_token_wrong_audience',
        error: 'This Google credential was issued for a different application.',
        // Returned so the project owner can see which client id to add to
        // GOOGLE_OAUTH_CLIENT_IDS when a device token carries an unexpected audience.
        audience: facts.audience,
      });
      return;
    }
    if (claimedEmail && claimedEmail !== facts.email) {
      res.status(403).json({
        code: 'google_email_mismatch',
        error: 'The Google credential does not belong to the requested account.',
      });
      return;
    }

    try {
      let userRecord: admin.auth.UserRecord;
      try {
        userRecord = await admin.auth().getUserByEmail(facts.email);
      } catch (lookupError) {
        const code = (lookupError as { code?: string }).code;
        if (code !== 'auth/user-not-found') throw lookupError;
        userRecord = await admin.auth().createUser({
          email: facts.email,
          emailVerified: true,
        });
      }

      const customToken = await admin.auth().createCustomToken(userRecord.uid);
      res.status(200).json({ customToken, uid: userRecord.uid });
    } catch {
      res.status(500).json({
        code: 'custom_token_failed',
        error: 'Could not complete sign-in. Please try again.',
      });
    }
  }
);
