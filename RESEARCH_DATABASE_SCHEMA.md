# Research Study — Firestore Database Schema & Safe Migration Plan (Hardened Revision)

## 1. Collection Architecture (Strictly Isolated & Server-Controlled)

The research study uses four dedicated top-level Firestore collections, leaving all 11 existing application collections completely untouched.

- **`research_studies/{studyId}`**: Public non-sensitive study governance config (`status`, `ethicsApprovalStatus`, `ethicsApprovalRef`, `provisionalTargetSample`, `officialContactInfo`). Writable ONLY by `isResearchAdmin()` (`researcher`, `admin`, `owner`). Firestore rules block setting `status == 'active'` unless `ethicsApprovalStatus == 'approved'` and `ethicsApprovalRef` is non-empty.
- **`research_private/{docId}`**: Researcher-only private documents. Public read and write are completely denied.
- **`research_participants/{participantCode}`**: Anonymous participant state keyed by server-generated code (`AMR-XXXX-XXXX`). **Zero PII fields.** Direct client `create` and `update` are **denied (`if false`)**; all writes execute exclusively through trusted Firebase Cloud Functions (Admin SDK). Read restricted to `isResearchAdmin()`.
- **`research_responses/{responseId}`**: Immutable Pre-test and Post-test responses keyed by deterministic ID `${studyId}_${participantCode}_${phase}`. Direct client `create`, `update`, and `delete` are **denied (`if false`)**; written exclusively by `submitResearchAssessment` Cloud Function with authoritative server-computed `score`, `maxScore: 25`, `percentage`, and `scoredByServer: true`. Read restricted to `isResearchAdmin()`.

## 2. Security Rules Access Matrix

| Collection | Public / Anonymous Participant | Trusted Cloud Functions (Admin SDK) | Authorized Researcher (`researcher` / `admin` / `owner`) |
|---|---|---|---|
| `research_studies` | Read only | Full | Read, Create, Update (ethics-gated for `active`) |
| `research_private` | **Denied** | Full | Read, Write |
| `research_participants` | **Read, Create, Update, Delete Denied** | Full (strict stage machine + transactions) | Read (Delete: `admin`/`owner`) |
| `research_responses` | **Read, Create, Update, Delete Denied** | Create once per deterministic ID with server score | Read only (immutable) |

## 3. Safe Non-Destructive Deployment & Migration Plan

1. Preserve all existing collections (`users`, `medicines`, `partners`, `surveyResponses`, `assessmentPairs`, `quizResults`, `passportShares`, etc.) — zero existing rules were modified or removed.
2. Deploy rules and indexes: `firebase deploy --only firestore:rules,firestore:indexes`
3. Install & deploy Cloud Functions (Firebase Blaze plan required for Cloud Functions v2):
   ```bash
   cd functions && npm install && npm run build && cd ..
   firebase deploy --only functions
   ```
4. Set `VITE_RESEARCH_FUNCTIONS_URL=https://<region>-<project-id>.cloudfunctions.net` in `.env.local` and GitHub Actions repository secrets (`.github/workflows/deploy.yml`).
5. Keep the study in `test_mode` during pilot testing; activate only after formal ethics approval.
