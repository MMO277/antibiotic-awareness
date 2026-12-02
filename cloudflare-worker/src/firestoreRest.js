/**
 * Cloudflare Worker — Zero-Dependency Firestore REST & Firebase Auth Verifier
 *
 * Uses Web Crypto API (RS256) to authenticate with Google Firestore REST API
 * using a Firebase Service Account JSON (works on Firebase Spark FREE plan — NO Blaze required!).
 * Also verifies Firebase Auth ID tokens via Google's public JWKS for researcher-only exports.
 */

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let cachedAccessToken = null;
let cachedAccessTokenExp = 0;
let cachedJwks = null;
let cachedJwksExp = 0;

function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecodeToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function pemToArrayBuffer(pem) {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(clean);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

export function parseServiceAccount(env) {
  const raw = env?.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || typeof raw !== 'string') {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_MISSING');
  }
  const parsed = JSON.parse(raw);
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_INVALID');
  }
  return parsed;
}

export async function getGoogleAccessToken(serviceAccount) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessTokenExp > nowSec + 120) {
    return cachedAccessToken;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${claim}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${base64UrlEncode(signature)}`;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });

  if (!res.ok) {
    throw new Error(`GOOGLE_TOKEN_ERROR_${res.status}`);
  }
  const data = await res.json();
  cachedAccessToken = data.access_token;
  cachedAccessTokenExp = nowSec + Number(data.expires_in || 3600);
  return cachedAccessToken;
}

// ── Firestore REST Value Converters ──

export function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((v) => toFirestoreValue(v)) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return fields;
}

export function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values)
      ? v.arrayValue.values.map((item) => fromFirestoreValue(item))
      : [];
  }
  if ('mapValue' in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, val] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(val);
    }
    return out;
  }
  return null;
}

export function fromFirestoreDoc(doc) {
  if (!doc || !doc.fields) return null;
  const out = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export class FirestoreRestClient {
  constructor(serviceAccount) {
    this.sa = serviceAccount;
    this.projectId = serviceAccount.project_id;
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${this.projectId}/databases/(default)/documents`;
    this.dbPath = `projects/${this.projectId}/databases/(default)/documents`;
  }

  async _headers() {
    const token = await getGoogleAccessToken(this.sa);
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }

  async getDocument(collection, docId) {
    const res = await fetch(`${this.baseUrl}/${collection}/${encodeURIComponent(docId)}`, {
      method: 'GET',
      headers: await this._headers(),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`FIRESTORE_GET_ERROR_${res.status}`);
    const json = await res.json();
    return fromFirestoreDoc(json);
  }

  /** Creates a document ONLY if it does not exist (returns false on 409 ALREADY_EXISTS). */
  async createDocument(collection, docId, data) {
    const res = await fetch(
      `${this.baseUrl}/${collection}?documentId=${encodeURIComponent(docId)}`,
      {
        method: 'POST',
        headers: await this._headers(),
        body: JSON.stringify({ fields: toFirestoreFields(data) }),
      }
    );
    if (res.status === 409) return false;
    if (!res.ok) throw new Error(`FIRESTORE_CREATE_ERROR_${res.status}`);
    return true;
  }

  async patchDocument(collection, docId, data) {
    const keys = Object.keys(data).filter((k) => data[k] !== undefined);
    const maskParams = keys
      .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
      .join('&');
    const res = await fetch(
      `${this.baseUrl}/${collection}/${encodeURIComponent(docId)}?${maskParams}`,
      {
        method: 'PATCH',
        headers: await this._headers(),
        body: JSON.stringify({ fields: toFirestoreFields(data) }),
      }
    );
    if (!res.ok) throw new Error(`FIRESTORE_PATCH_ERROR_${res.status}`);
    return true;
  }

  async queryByStudyId(collection, studyId) {
    const res = await fetch(`${this.baseUrl}:runQuery`, {
      method: 'POST',
      headers: await this._headers(),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collection }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'studyId' },
              op: 'EQUAL',
              value: { stringValue: studyId },
            },
          },
        },
      }),
    });
    if (!res.ok) throw new Error(`FIRESTORE_QUERY_ERROR_${res.status}`);
    const rows = await res.json();
    const out = [];
    for (const row of rows) {
      if (row.document) {
        const parsed = fromFirestoreDoc(row.document);
        const id = String(row.document.name || '').split('/').pop() || '';
        if (parsed) out.push({ _docId: id, ...parsed });
      }
    }
    return out;
  }

  /**
   * Atomic Firestore REST transaction for distributed fail-closed rate limiting.
   * Throws on any network or transaction error so caller fails closed with HTTP 503.
   */
  async incrementRateLimitWindow(docId, endpoint, maxRequests, expiresAtIso) {
    const headers = await this._headers();

    // 1. Begin readWrite transaction
    const beginRes = await fetch(`${this.baseUrl}:beginTransaction`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ options: { readWrite: {} } }),
    });
    if (!beginRes.ok) throw new Error(`TX_BEGIN_ERROR_${beginRes.status}`);
    const { transaction } = await beginRes.json();

    // 2. Read current window counter inside transaction
    const docName = `${this.dbPath}/research_private/${docId}`;
    const getRes = await fetch(
      `${this.baseUrl}/research_private/${encodeURIComponent(docId)}?transaction=${encodeURIComponent(transaction)}`,
      { method: 'GET', headers }
    );

    let currentCount = 0;
    if (getRes.status === 200) {
      const existing = fromFirestoreDoc(await getRes.json());
      currentCount = Number(existing?.count || 0);
    } else if (getRes.status !== 404) {
      throw new Error(`TX_GET_ERROR_${getRes.status}`);
    }

    if (currentCount >= maxRequests) {
      // Rollback cleanly and deny
      await fetch(`${this.baseUrl}:rollback`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ transaction }),
      }).catch(() => {});
      return false;
    }

    // 3. Commit incremented counter atomically
    const commitRes = await fetch(`${this.baseUrl}:commit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        transaction,
        writes: [
          {
            update: {
              name: docName,
              fields: toFirestoreFields({
                type: 'rate_limit_window',
                endpoint,
                count: currentCount + 1,
                expiresAt: new Date(expiresAtIso),
                updatedAt: new Date(),
              }),
            },
          },
        ],
      }),
    });
    if (!commitRes.ok) throw new Error(`TX_COMMIT_ERROR_${commitRes.status}`);
    return true;
  }
}

/**
 * Verifies a Firebase Auth ID Token (RS256) using Google's public JWKS via Web Crypto API.
 */
export async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('INVALID_JWT_FORMAT');

  const header = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(parts[1])));
  const nowSec = Math.floor(Date.now() / 1000);

  if (header.alg !== 'RS256' || !header.kid) throw new Error('INVALID_JWT_ALG');
  if (payload.aud !== projectId) throw new Error('INVALID_JWT_AUD');
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('INVALID_JWT_ISS');
  if (!payload.sub || typeof payload.sub !== 'string') throw new Error('INVALID_JWT_SUB');
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) throw new Error('JWT_EXPIRED');

  if (!cachedJwks || cachedJwksExp <= nowSec) {
    const res = await fetch(FIREBASE_JWKS_URL);
    if (!res.ok) throw new Error('JWKS_FETCH_ERROR');
    cachedJwks = await res.json();
    cachedJwksExp = nowSec + 3600;
  }

  const jwk = (cachedJwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('JWKS_KEY_NOT_FOUND');

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    base64UrlDecodeToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );

  if (!valid) throw new Error('INVALID_JWT_SIGNATURE');
  return { uid: payload.sub, role: typeof payload.role === 'string' ? payload.role : '' };
}
