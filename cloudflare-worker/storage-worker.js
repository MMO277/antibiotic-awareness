/**
 * antibiotic-storage — file storage on Cloudflare Workers KV (free plan).
 *
 * Replaces Firebase Storage, which is not provisioned on the Firebase Spark
 * plan (it requires a Blaze/billing upgrade). Like Dawaya, files live on
 * Cloudflare instead: a Worker in front of a KV namespace, no billing.
 *
 * Security model (mirrors the old storage.rules):
 * - Upload requires a valid Firebase ID token (signature verified against
 *   Google's securetoken JWKS, audience = this Firebase project).
 * - kind=prescription / patient_document: any signed-in user, private.
 *   The returned URL carries an unguessable per-file token (like a Firebase
 *   download URL); without it, only the owner or editor-level staff
 *   (roles/{uid} in Firestore, checked with the caller's own token) can read.
 * - kind=logo / cover: editor-level staff only, publicly readable.
 * - Delete: owner or editor-level staff.
 * - CORS is locked to the GitHub Pages origin.
 *
 * KV free-plan limits apply: 1 GB stored, 25 MiB max value,
 * 1,000 writes/day, 100,000 reads/day. Per-file caps below stay well inside.
 */

const ALLOWED_ORIGIN = 'https://mmo277.github.io';
const FIREBASE_PROJECT_ID = 'antibiotic-awareness-a400f';
const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const KINDS = {
  prescription: {
    maxBytes: 8 * 1024 * 1024,
    types: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    editorOnly: false,
    isPublic: false,
  },
  patient_document: {
    maxBytes: 8 * 1024 * 1024,
    types: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    editorOnly: false,
    isPublic: false,
  },
  passport_photo: {
    maxBytes: 3 * 1024 * 1024,
    types: ['image/jpeg', 'image/png', 'image/webp'],
    editorOnly: false,
    isPublic: false,
  },
  logo: {
    maxBytes: 5 * 1024 * 1024,
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'],
    editorOnly: true,
    isPublic: true,
  },
  cover: {
    maxBytes: 5 * 1024 * 1024,
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'],
    editorOnly: true,
    isPublic: true,
  },
};

const EDITOR_ROLES = ['owner', 'admin', 'reviewer', 'editor'];

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders() },
  });
}

function base64UrlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

let jwksCache = null;
let jwksCacheAt = 0;

async function getJwks() {
  if (jwksCache && Date.now() - jwksCacheAt < 3600_000) return jwksCache;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error('jwks_unavailable');
  jwksCache = await res.json();
  jwksCacheAt = Date.now();
  return jwksCache;
}

/** Verifies a Firebase ID token; returns its claims or null. */
async function verifyFirebaseToken(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1])));
    if (header.alg !== 'RS256' || !header.kid) return null;
    const now = Math.floor(Date.now() / 1000);
    if (claims.aud !== FIREBASE_PROJECT_ID) return null;
    if (claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!claims.sub || typeof claims.exp !== 'number' || claims.exp <= now) return null;
    if (typeof claims.iat === 'number' && claims.iat > now + 300) return null;

    const jwks = await getJwks();
    const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      base64UrlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    return ok ? claims : null;
  } catch {
    return null;
  }
}

async function authenticate(request) {
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const claims = await verifyFirebaseToken(token);
  if (!claims) return null;
  return { uid: claims.sub, role: typeof claims.role === 'string' ? claims.role : null, token };
}

/** Editor check: custom claim first, else the caller's own roles/{uid} doc. */
async function isEditor(user) {
  if (!user) return false;
  if (user.role && EDITOR_ROLES.includes(user.role)) return true;
  try {
    const url =
      `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}` +
      `/databases/(default)/documents/roles/${encodeURIComponent(user.uid)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${user.token}` } });
    if (!res.ok) return false;
    const doc = await res.json();
    const role = doc?.fields?.role?.stringValue;
    return typeof role === 'string' && EDITOR_ROLES.includes(role);
  } catch {
    return false;
  }
}

function randomToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleUpload(request, env) {
  const user = await authenticate(request);
  if (!user) return json({ error: 'unauthenticated' }, 401);

  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') || '';
  const spec = KINDS[kind];
  if (!spec) return json({ error: 'bad_kind' }, 400);

  const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const normalizedType = contentType === 'image/jpg' ? 'image/jpeg' : contentType;
  if (!spec.types.includes(normalizedType)) return json({ error: 'bad_type' }, 415);

  if (spec.editorOnly && !(await isEditor(user))) return json({ error: 'editor_only' }, 403);

  const body = await request.arrayBuffer();
  if (!body.byteLength) return json({ error: 'empty' }, 400);
  if (body.byteLength > spec.maxBytes) return json({ error: 'too_large' }, 413);

  const id = crypto.randomUUID();
  const accessToken = spec.isPublic ? null : randomToken();
  const metadata = {
    ownerUid: user.uid,
    kind,
    partnerId: (url.searchParams.get('partnerId') || '').slice(0, 100),
    contentType: normalizedType,
    size: body.byteLength,
    isPublic: spec.isPublic,
    accessToken,
    createdAt: new Date().toISOString(),
  };
  await env.FILES.put(`file:${id}`, body, { metadata });

  const fileUrl = `${url.origin}/file/${id}${accessToken ? `?t=${accessToken}` : ''}`;
  return json({ id, url: fileUrl, kind, size: body.byteLength }, 201);
}

async function handleGet(request, env, id) {
  const { value, metadata } = await env.FILES.getWithMetadata(`file:${id}`, {
    type: 'arrayBuffer',
  });
  if (!value || !metadata) return json({ error: 'not_found' }, 404);

  if (!metadata.isPublic) {
    const url = new URL(request.url);
    const presented = url.searchParams.get('t') || '';
    const tokenOk = metadata.accessToken && presented === metadata.accessToken;
    if (!tokenOk) {
      const user = await authenticate(request);
      const allowed = user && (user.uid === metadata.ownerUid || (await isEditor(user)));
      if (!allowed) return json({ error: 'forbidden' }, 403);
    }
  }

  return new Response(value, {
    status: 200,
    headers: {
      'Content-Type': metadata.contentType || 'application/octet-stream',
      'Content-Length': String(value.byteLength),
      'Cache-Control': metadata.isPublic ? 'public, max-age=86400' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(),
    },
  });
}

async function handleDelete(request, env, id) {
  const user = await authenticate(request);
  if (!user) return json({ error: 'unauthenticated' }, 401);
  const { metadata } = await env.FILES.getWithMetadata(`file:${id}`, { type: 'arrayBuffer' });
  if (!metadata) return json({ error: 'not_found' }, 404);
  if (user.uid !== metadata.ownerUid && !(await isEditor(user))) {
    return json({ error: 'forbidden' }, 403);
  }
  await env.FILES.delete(`file:${id}`);
  return json({ ok: true }, 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return json({ ok: true, service: 'antibiotic-storage', kvConfigured: Boolean(env.FILES) }, 200);
    }

    const origin = request.headers.get('Origin') || '';
    // Direct file links (img tags, new tabs) send no Origin or a foreign one;
    // they are authorized by the per-file token / public flag, not by CORS.
    const isFileGet = request.method === 'GET' && url.pathname.startsWith('/file/');
    if (!isFileGet && origin !== ALLOWED_ORIGIN) {
      return json({ error: 'origin_not_allowed' }, 403);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (!env.FILES) return json({ error: 'kv_not_configured' }, 500);

    if (request.method === 'POST' && url.pathname === '/upload') {
      return handleUpload(request, env);
    }
    const fileMatch = url.pathname.match(/^\/file\/([0-9a-f-]{36})$/i);
    if (fileMatch && request.method === 'GET') return handleGet(request, env, fileMatch[1]);
    if (fileMatch && request.method === 'DELETE') return handleDelete(request, env, fileMatch[1]);

    return json({ error: 'not_found' }, 404);
  },
};
