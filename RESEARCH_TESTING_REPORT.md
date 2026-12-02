# Research Study System — Final Testing & Verification Report (V4)

**Date:** 2026-12-02  
**Project:** Antibiotic Awareness — Independent Nursing Research Study System  
**Environment:** Offline Sandbox VM (`node v18.20.4`, `npm 9.2.0`, `python3`; outbound internet disabled; `node_modules` not bundled; `firebase` CLI not installed).

---

## 1. V4 Rate Limiter Security & Secret Management Tests (Executed in Sandbox)

Command executed: `cd functions && npm test` (`node test/rateLimiter.test.mjs`)

| Test Case | Scenario | Actual Execution Result |
|---|---|---|
| Static source contract check | Verifies `functions/src/rateLimiter.ts` contains no hardcoded salt and enforces HTTP `503` on Firestore transaction failure or missing secret | **PASS** |
| `[a]` Normal allowed requests | 5 sequential requests within 15-min window (`maxRequests: 5`); verifies `allowed: true`, `httpStatus: 200`, and zero raw IP stored in Firestore keys/values | **PASS** |
| `[b]` Exceeding configured limit | 6th request within window; verifies `allowed: false`, `httpStatus: 429`, `errorCode: 'rate_limited'`, `retryAfterSeconds >= 1` | **PASS** |
| `[c]` Distributed Firestore transaction failure | Mock `db.runTransaction` throws outage error; verifies fail-closed `allowed: false`, `httpStatus: 503`, `errorCode: 'security_check_unavailable'` (never returns `allowed: true`) | **PASS** |
| `[d]` Missing / weak secret | Tests `undefined`, `""`, `"   "`, `"too-short-123"`; verifies fail-closed `allowed: false`, `httpStatus: 503`, `errorCode: 'rate_limit_secret_missing'` | **PASS** |
| `[e]` Multiple function instances sharing distributed limit | Instance A (separate in-memory map) handles 3 requests + Instance B handles 2 requests; Instance B's 6th request is caught and blocked (`httpStatus: 429`) by the shared distributed Firestore counter | **PASS** |

*Note on test execution mode:* In the offline sandbox where `functions/lib/rateLimiter.js` has not yet been compiled by `tsc`, `test/rateLimiter.test.mjs` runs static assertions against `src/rateLimiter.ts` and executes the behavioral harness (`mode: mirrored_harness_pre_tsc`). Once you run `cd functions && npm install && npm run build && npm test`, the test runner automatically imports and executes the compiled `functions/lib/rateLimiter.js` directly (`mode: compiled_lib`).

---

## 2. Tests Not Executed in Offline Sandbox (Required Before Any Production Claim)

| Command | Actual Sandbox Result | Reason | Command to Run Locally / in CI |
|---|---|---|---|
| `npm install` (root & `functions/`) | Not completed (outbound internet disabled) | No internet access / no bundled `node_modules` | `npm install && cd functions && npm install && cd ..` |
| `npm run typecheck` | `sh: 1: tsc: not found` | Dependencies not installed | `npm run typecheck` |
| `npm run build` | `sh: 1: vite: not found` | Dependencies not installed | `npm run build` |
| `cd functions && npm run build` | `sh: 1: tsc: not found` | Cloud Functions dependencies not installed | `cd functions && npm install && npm run build && npm test` |
| Firebase Emulator Suite | `firebase CLI not installed in sandbox` | Firebase CLI & Java runtime absent | `firebase emulators:start --only firestore,functions,auth` |
| Live Mobile (390px) & Desktop Browser QA | Not executed | Requires running Vite dev server & browser | `npm run dev` → verify `/#/research-study` (AR RTL & EN LTR) |

**Production Readiness Statement:** Do **not** treat this project as production-ready or activate real participant recruitment until `npm run typecheck`, `npm run build`, `cd functions && npm run build && npm test` (`compiled_lib`), Firebase Emulator verification, supervisor/expert validation, pilot testing in `test_mode`, and formal ethics approval are all completed.
