# Phase 3 notes: getting the AI key out of the browser

Status: prepared, not applied. Nothing in this document has been pushed or deployed.

## 1. What is exposed today

The Gemini provider key can reach the browser through three paths, all in the client:

| Path | Where | Reaches the public bundle |
|---|---|---|
| Build-time env var | `geminiApi.ts:15-18`, `ENV_GEMINI_KEY` from `VITE_GEMINI_API_KEY`, with `VITE_FIREBASE_API_KEY` as a fallback | Yes. `VITE_*` values are inlined by Vite at build time |
| Firestore document | `geminiApi.ts:22-45`, `loadSharedCloudAiKey()` reads `settings/ai_config` and copies the key into `localStorage` | Yes, while `settings/{docId}` is readable by anyone |
| User-supplied key | `geminiApi.ts:66-84`, `setApiKey()` writes `localStorage.gemini_api_key` | By design. This is the bring-your-own-key path and should stay |

Direct provider calls from the client, all of which send the key in the query string:

| Call site | Function | Model |
|---|---|---|
| `geminiApi.ts:906` | `askGemini()` (text assistant) | from a `geminiModel` variable |
| `geminiApi.ts:1930` | `analyzeMedicineImageWithVision()` | `gemini-2.0-flash` |
| `geminiApi.ts:2346` | `analyzePrescriptionImageWithVision()` | `gemini-2.0-flash` |
| `aiDocumentProcessor.ts:612` | document image text extraction | `gemini-1.5-flash` |

Two non-Gemini services are also called directly from the browser and should be considered in the same change: OCR.space with its public demo key `helloworld` (`geminiApi.ts:1823`, `:1848`) and a free LLM endpoint at `text.pollinations.ai` (`geminiApi.ts:1775`). Both are unauthenticated shared endpoints, so they are the first things to rate-limit or break under load.

## 2. Target design

One HTTPS function, `aiProxy`, that the browser calls instead of the provider. The client keeps its existing function signatures; only the transport inside them changes.

```
Browser  ->  POST https://<region>-<project>.cloudfunctions.net/aiProxy
             { kind: "chat" | "vision" | "document", payload: {...}, idToken?: "..." }
          ->  Cloud Function validates, rate-limits, adds the key from a secret,
              calls generativelanguage.googleapis.com, returns the same JSON the
              client already parses.
```

The function returns the provider's response body unchanged, so `askGemini`, `analyzeMedicineImageWithVision`, `analyzePrescriptionImageWithVision` and the document processor need no parsing changes.

## 3. Files to change

| File | Change |
|---|---|
| `functions/src/aiProxy.ts` | New. `onRequest` handler: CORS, auth check, rate limit, provider call, error mapping |
| `functions/src/index.ts` | Export `aiProxy` with the same `FUNCTION_OPTIONS` region and `maxInstances` used by the research functions |
| `functions/src/rateLimiter.ts` | Reuse as is. It already provides a per-instance window plus a shared Firestore counter |
| `geminiApi.ts` | Replace the four `fetch` bodies with one helper `callAiProxy(kind, payload)`. Keep `getApiKey`, `setApiKey`, `isCustomApiKey` so the bring-your-own-key path still works when a user has pasted a key |
| `aiDocumentProcessor.ts` | Same helper, and keep the local OCR path as the fallback when the proxy is unreachable |
| `firestore.rules` | `settings/{docId}` read closed to admins (see the rules file in this change). Nothing client-side needs `ai_config` after this |
| `.github/workflows/deploy.yml` | Drop `VITE_GEMINI_API_KEY` from the build env; the key moves to a Functions secret |
| `README.md` | Environment table already warns against a `VITE_` AI key; update it to describe the proxy variable instead |

## 4. What the function needs

- **Secret.** `defineSecret('GEMINI_API_KEY')` on the function, set with `firebase functions:secrets:set GEMINI_API_KEY`. Never in `VITE_*`, never in Firestore, never in the repo.
- **Region and options.** Same region as the research functions so the client only needs one base URL, `maxInstances: 10`, memory 512 MB, timeout 60 s. Vision payloads are base64 images, so the request body can be several megabytes; keep the client-side resize in `prepareImageForOcrAndVision` and reject bodies above a fixed size server-side.
- **Auth.** The app supports guest mode, so the endpoint cannot require a signed-in user. Verify the Firebase ID token when one is sent, and treat anonymous callers as a lower quota tier. Without that, the proxy becomes an open relay for anyone who finds the URL.
- **Rate limiting.** The same two-layer limiter as the research functions, keyed by uid when signed in and by IP otherwise.
- **CORS.** Allow the GitHub Pages origin, plus `capacitor://localhost` and `https://localhost` for the Android build.
- **No streaming needed.** All four call sites are non-streaming today, so a plain request/response is enough.
- **Cost guard.** A per-day cap per uid and per IP, and a server-side model allow-list so a client cannot request an expensive model.

## 5. Offline-first: what changes and what does not

Nothing in the offline path changes, because the AI features already require the network:

- The service worker precaches the app shell, the drug database and the static assets. AI responses are not cached, so there is nothing to revalidate.
- When the AI is unreachable, the app already falls back to the local rule engine (`assistantLogic.ts`, `assistantReplies.ts`), the deterministic prescription parser (`parsePrescriptionTextDeterministically`) and browser OCR (`performBrowserTesseractOcr`). Those fallbacks run on the failure path, and the proxy fails the same way a direct provider call fails, so they keep working.
- The one behaviour to preserve deliberately: a user who pasted their own key keeps calling the provider directly, so a power user is not blocked by the project's quota. `isCustomApiKey()` already distinguishes that case.

The only new failure mode is the proxy itself being down, which looks like any other AI failure to the app and falls back locally.

## 6. Order of work

1. Add `aiProxy` and its secret, deploy it, and confirm it answers from a browser session.
2. Switch the client to the proxy, keeping the bring-your-own-key path.
3. Remove `VITE_GEMINI_API_KEY` from the build and from `getApiKey`'s env fallback.
4. Publish the closed `settings/*` rules.
5. Verify in the deployed bundle that no provider key string remains, and that the assistant, the scanner and the document reader still work.
6. Rotate the Gemini key that was in the build, since the old one has been public.

Rough effort: half a day to a day, most of it in the vision payload limits and the CORS/auth details.

## 7. Separate and more urgent: the deterministic password bridge

Not fixed by any of the above. In `authContext.tsx`, `computeFirebaseAppBridgeSecret(email)` (lines 77-91) derives a Firebase password from the user's email with a hardcoded salt, and `syncGoogleBridgeToFirestore` (line 338) links that password to the account on every Google sign-in. The algorithm and salt ship in the public bundle, so anyone who knows an email can compute that account's password and sign in.

Removing it means either a real Android credential flow (Capacitor Google Auth or Credential Manager, exchanging a Google ID token for a Firebase credential) or a Cloud Function that verifies a Google ID token and mints a custom token. Until that lands, the console-level mitigation is to disable the Email/Password provider, which stops the takeover and keeps web Google sign-in working.
