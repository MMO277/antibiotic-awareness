# Antibiotic Awareness — Independent Research Study System

**Study Title:** *Effect of Using the Antibiotic Awareness Web Platform on Public Knowledge of Appropriate Antibiotic Use and Antimicrobial Resistance Among Egyptian Adults: A One-Group Pre-test–Post-test Study*  
**Institution:** Delta University for Science and Technology, Faculty of Nursing  
**Supervisor:** Dr. Manar Magdy  
**Design:** Quantitative, one-group quasi-experimental (Pre-test → Structured Platform Content Review → Post-test)  
**Provisional Target Sample:** 200 Egyptian adults aged 18+ *(provisional until confirmed by power analysis and supervisor approval)*

---

## 1. Architecture Summary & Strict Separation of Concerns

The Research Study System is an **independent module** integrated into the existing Antibiotic Awareness React + TypeScript + Vite + Firebase application:

- **Original platform preserved 100%:** All existing features (Medicines Directory, 2D/3D Games, AI Assistant, Clinical Safety Tools, Green Prescription, Pediatric Helper, `Learn.tsx`, `Quiz.tsx`, and legacy `/research`) remain untouched.
- **Strict isolation from educational quizzes:** The study does **not** use `PrePostAssessmentModal.tsx`, `assessmentData.ts`, `assessmentWorkflow.ts`, `quizData.ts`, `surveyResponses`, or `assessmentPairs`.
- **Safe read-only reuse:** Only the 6 core educational text sections (`STEPS` from `contentData.ts`) are reused read-only in `ResearchContentReview.tsx` without educational quiz popups.
- **Dedicated routes:**
  - Participant Entry Point: `/#/research-study` (default Arabic RTL with English LTR switcher, accessible via **"Participate in the Research Study"** / **"المشاركة في الدراسة البحثية"** on `Home.tsx` and `Layout.tsx`).
  - Authorized Researcher Dashboard: `/#/research-study/dashboard` and embedded as a tab in `/#/admin` (`Dashboard.tsx`).

---

## 2. Trusted Backend Architecture, Ethics Gate & Abuse Protection

### Server-Only Writes & Zero Client Answer Keys
- **Zero answer keys in browser code:** The 25-item answer key exists **exclusively** on the server in `functions/src/researchAnswerKey.ts`. No participant-facing or dashboard frontend file contains the answer key.
- **No insecure client fallbacks:** Direct client-side Firestore writes to `research_participants` and `research_responses` are denied in `firestore.rules` (`allow create, update: if false;`), and all insecure local-only submission fallbacks have been removed. If `VITE_RESEARCH_FUNCTIONS_URL` is unconfigured or a Cloud Function call fails, the UI fails closed with a clear error and never advances a stage locally.
- **Local storage role:** Browser `localStorage` is used strictly as a read-only convenience cache of the last server-confirmed progression state, never as proof of identity, eligibility, or submission.

### Mandatory Server-Side Ethics Approval Enforcement
- By default, the study operates in **`test_mode`** (`ethicsApprovalStatus: 'pending_approval'`, `ethicsApprovalRef: ''`). No fabricated approval numbers or contacts are included.
- Every participant-facing Cloud Function (`registerResearchParticipant`, `saveResearchBackground`, `confirmResearchContentReview`, `submitResearchAssessment`, `withdrawResearchParticipant`, `resumeResearchParticipant`) evaluates `research_studies/{studyId}`:
  - In `test_mode`, technical testing is permitted and all records are tagged `testModeRecord: true`.
  - In `active` mode, requests are accepted **only** when `ethicsApprovalStatus === 'approved'` **and** `ethicsApprovalRef` is a non-empty official reference string. Otherwise the server rejects the request with HTTP `403` (`ethics_approval_required`).
- `firestore.rules` enforces the same ethics gate on `research_studies/{studyId}` updates.

### Privacy-Preserving Rate Limiting & Abuse Protection
- All 6 public Cloud Functions enforce two-layer rate limiting (`functions/src/rateLimiter.ts`) plus `maxInstances: 10`:
  - **Layer 1:** Fast per-instance in-memory sliding window.
  - **Layer 2:** Distributed Firestore window counters in `research_private/` keyed by a **daily-rotating salted SHA-256 hash** of the transient network address. **No raw IP addresses or PII are ever stored or logged.**
- **Limits (per 15-minute window per daily anonymous hash):**
  - `registerResearchParticipant`: 15 requests
  - `resumeResearchParticipant`: 10 requests (strict code-enumeration protection)
  - `submitResearchAssessment`, `saveResearchBackground`, `confirmResearchContentReview`: 20 requests
  - `withdrawResearchParticipant`: 15 requests
- Exceeding a limit returns HTTP `429` (`rate_limited`) with a `Retry-After` header.

---

## 3. Setup & Deployment Instructions

### Prerequisites
- Node.js 18 or 20, npm 9+
- Firebase CLI (`npm install -g firebase-tools`) and Firebase Blaze plan (required for Cloud Functions v2)

### Frontend & Backend Local Build
```bash
# 1. Frontend dependencies, typecheck & build
npm install
npm run typecheck
npm run build

# 2. Cloud Functions dependencies & build
cd functions
npm install
npm run build
cd ..
```

### Environment Variables (`.env.local` and GitHub Actions Secrets)
```env
VITE_FIREBASE_API_KEY=your_public_web_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id

# Required for participant submissions (HTTPS base URL of deployed Cloud Functions)
VITE_RESEARCH_FUNCTIONS_URL=https://us-central1-your_project_id.cloudfunctions.net
```
### Required Firebase Secret Manager Configuration (`RESEARCH_RATE_LIMIT_SALT`)
The fail-closed rate limiter requires a strong secret (minimum 16 characters; 32 random bytes recommended) stored in **Firebase Secret Manager** — never commit or hardcode this value in code, `.env` files, or logs.

Configure the secret using the Firebase CLI before deploying Cloud Functions:
```bash
# Generate a strong random secret locally (do not commit the output) and set it in Secret Manager:
firebase functions:secrets:set RESEARCH_RATE_LIMIT_SALT
```
If `RESEARCH_RATE_LIMIT_SALT` is missing or if the distributed Firestore rate-limit transaction fails, all public research endpoints **fail closed with HTTP 503** and a clear retry message rather than bypassing rate limiting.

### Deploy Backend & Frontend
```bash
# 1. Deploy Firestore rules, indexes, and Cloud Functions
firebase deploy --only firestore:rules,firestore:indexes,functions

# 2. Deploy Frontend (push to main for GitHub Pages workflow, OR Firebase Hosting)
npm run build
firebase deploy --only hosting
```

---

## 4. Remaining Limitations & Honest Disclosures

1. **Anonymous Participation Is Not Tamper-Proof:** Because no login, national ID, phone number, or email is collected, server-side transactions prevent duplicate submissions per code and stage skipping, but cannot completely stop an individual from clearing storage or using another device to request a new anonymous code.
2. **Code Recovery & Post-Submission Withdrawal Limits:** If a participant loses their `AMR-XXXX-XXXX` code, it cannot be recovered by name or phone; after final Post-test submission, individual record deletion is limited by anonymity.
3. **Shared NAT / Campus Wi-Fi Rate-Limit Trade-off:** Because rate limiting uses an anonymous daily network hash without collecting PII, multiple participants on the same campus Wi-Fi share the 15-minute window allowance. For stronger bot mitigation without PII, enable Firebase App Check (reCAPTCHA Enterprise) in Firebase Console.
4. **Rate-Limit Document Cleanup:** Enable a Firestore TTL policy on `research_private.expiresAt` in Firebase Console so expired rate-limit window counters are automatically deleted.
5. **Statistical Significance Testing:** The Researcher Dashboard reports descriptive statistics only (counts, paired means, sample standard deviations, distributions, demographic breakdowns) and intentionally makes **no p-value / significance claims**. Export the anonymous CSV or Excel workbook to SPSS, R, or Jamovi for paired *t*-tests or Wilcoxon signed-rank tests.
6. **Self-Confirmation vs. Verified Learning:** Confirming the 6 required core educational sections records `participant_self_confirmation` and does not claim independently verified learning; scrolling or elapsed time are never treated as proof of learning.

---

## 5. Complete List of Newly Created and Modified Files

### Newly Created Files
- `researchStudyTypes.ts`, `researchStudyData.ts`, `researchStudyAdminScoring.ts`, `researchStudyService.ts`, `researchStudy.css`
- `ResearchConsent.tsx`, `ResearchBackgroundForm.tsx`, `ResearchAssessment.tsx`, `ResearchContentReview.tsx`, `ResearchStudy.tsx`, `ResearchStudyDashboard.tsx`
- `functions/package.json`, `functions/tsconfig.json`, `functions/src/researchAnswerKey.ts`, `functions/src/rateLimiter.ts`, `functions/src/index.ts`
- `RESEARCH_STUDY_README.md`, `RESEARCH_DATABASE_SCHEMA.md`, `RESEARCH_TESTING_REPORT.md`

### Modified Existing Files (Non-Destructive)
- `App.tsx`, `Layout.tsx`, `Home.tsx`, `Dashboard.tsx`, `firestore.rules`, `firestore.indexes.json`, `firebase.json`
