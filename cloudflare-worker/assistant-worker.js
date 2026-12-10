/**
 * antibiotic-awareness assistant proxy
 *
 * The browser never holds the Gemini key. The client posts the same
 * generateContent body it used to send to Google, to this worker, which
 * forwards it with the key taken from the GEMINI_API_KEY secret and returns
 * Google's response unchanged.
 *
 * Only https://mmo277.github.io is allowed; any other origin is refused
 * outright (no origin reflection).
 */

const ALLOWED_ORIGIN = 'https://mmo277.github.io';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
]);
const MAX_BODY_BYTES = 100000;

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...(extra || {}) },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return json({ ok: true, service: 'antibiotic-assistant', keyConfigured: Boolean(env.GEMINI_API_KEY) }, 200, {});
    }

    const origin = request.headers.get('Origin') || '';
    if (origin !== ALLOWED_ORIGIN) {
      return json({ error: 'origin_not_allowed' }, 403, {});
    }

    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, cors);
    if (!env.GEMINI_API_KEY) return json({ error: 'missing_key' }, 500, cors);

    const model = url.searchParams.get('model') || DEFAULT_MODEL;
    if (!ALLOWED_MODELS.has(model)) return json({ error: 'model_not_allowed' }, 400, cors);

    let body;
    try {
      body = await request.text();
    } catch (err) {
      return json({ error: 'unreadable_body' }, 400, cors);
    }
    if (!body || body.length > MAX_BODY_BYTES) return json({ error: 'bad_body' }, 413, cors);

    const upstream = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    let response;
    try {
      response = await fetch(upstream, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body,
      });
    } catch (err) {
      return json({ error: 'upstream_unreachable' }, 502, cors);
    }

    const text = await response.text();
    return new Response(text, {
      status: response.status,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
    });
  },
};
