<div align="right">

**الوعي بالمضادات الحيوية** منصة تعليمية مصرية للتوعية بالاستخدام الآمن للمضادات الحيوية ومقاومة الميكروبات، مبنية كتطبيق ويب يعمل على الموبايل والأندرويد. تجمع قاعدة بيانات للأدوية المصرية، وأدوات سلامة سريرية، ومحتوى توعوي، وألعاب تعليمية، ووحدة دراسة بحثية لتقييم أثر المنصة على المعرفة.

</div>

# Antibiotic Awareness · الوعي بالمضادات الحيوية

An Arabic-first (RTL) platform for antibiotic awareness and antimicrobial resistance (AMR) among Egyptian adults and nursing students. It combines a curated Egyptian antibiotic database, clinical safety tools, structured learning content, interactive games, and a pre-test/post-test research study module that measures the platform's effect on public knowledge.

Graduation project, Faculty of Nursing, Delta University for Science and Technology.

[Live app](https://mmo277.github.io/antibiotic-awareness/) · [Research study](https://mmo277.github.io/antibiotic-awareness/#/research-study) · [Methodology and sources](https://mmo277.github.io/antibiotic-awareness/#/methodology)

| | |
|---|---|
| **Live** | https://mmo277.github.io/antibiotic-awareness/ |
| **Stack** | React 18 · TypeScript 5.5 · Vite 5 · Firebase 10 · Capacitor (Android) |
| **Database** | 32 active ingredients · 206 commercial products · 69 companies · 77 EDA/GS1-verified barcodes |
| **Languages** | Arabic (default, RTL) · English · German · French · Spanish |
| **License** | MIT |

## Screenshots

| Home | Egyptian antibiotic database |
|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Database](docs/screenshots/02-medicines-database.png) |

| Product page with WHO AWaRe class | Games and clinical simulations |
|---|---|
| ![Product](docs/screenshots/03-medicine-detail.png) | ![Games](docs/screenshots/04-games-center.png) |

| Research study participation flow |
|---|
| ![Research](docs/screenshots/05-research-study.png) |

## What it does

**Egyptian antibiotic database.** 32 active ingredients and 206 commercial products registered with the Egyptian Drug Authority, with 69 manufacturers. Every record carries its registration status, availability status, price, the date the price was updated, the stated price source, and a barcode with an explicit verification status. 77 products have a 622-prefix barcode verified against EDA / GS1 Egypt; 129 are flagged as pending field verification rather than presented as verified. Products are grouped by active ingredient, strength and form, which is what powers the cheaper-equivalent search.

**Clinical safety tools.** Prescription scanner (camera barcode and QR reading plus OCR for Arabic and English prescriptions), drug interaction and allergy checker, paediatric weight-based dose calculator, 24-hour dose schedule generator, cheaper-alternative calculator, side-effect guide, safe-disposal guide, and the "3-in-1 cold shot" warning tool.

**Learning and awareness.** Structured content sections, articles, a question bank, pre/post assessment, myth-versus-fact cards, and a methodology page that cites every external source used.

**Games and simulation.** Seven interactive modules built on three.js: an open-world nursing hospital, a 3D medical simulator, a nurse academy, a medical mystery lab, a bacteria lab, an emergency shift, and an escape-the-lab quiz.

**AI assistant.** A bilingual health assistant and prescription/package image reader. It runs behind the app's own deterministic fallbacks: when the AI is unreachable or offline, the assistant falls back to a local rule engine and local OCR rather than failing.

**Offline-first PWA and Android app.** A service worker with a generated precache manifest serves the app shell and the drug database instantly offline, with an in-app update prompt when a new build is deployed. The same build ships as an Android app through Capacitor.

**Research study module.** A separate, server-authoritative study flow with a Cloud Functions backend (see below).

## Tech stack

| Layer | Choice |
|---|---|
| UI | React 18, TypeScript 5.5, react-router 6, three.js 0.169 |
| Build | Vite 5, custom plugin emitting `app-version.json` and `precache-manifest.json` |
| Backend | Firebase 10: Authentication, Firestore, Cloud Functions (Node 20, `firebase-functions` v5) |
| Optional backend | Cloudflare Worker implementation of the research API (`cloudflare-worker/`) |
| Mobile | Capacitor 6 (Android), local notifications for dose alarms |
| Hosting | GitHub Pages (web) · Firebase (rules, functions) |
| CI | GitHub Actions: Pages deploy, ZIP auto-extract and verify, Android APK build |

## Getting started

Requirements: Node.js 20 and npm 10.

```bash
git clone https://github.com/MMO277/antibiotic-awareness.git
cd antibiotic-awareness
npm install
npm run dev          # Vite dev server
```

Other scripts:

```bash
npm run typecheck    # tsc --noEmit
npm run build        # production build into dist/
npm run preview      # serve the production build locally
npm run deploy       # build, then firebase deploy
```

### Environment variables

The app reads its Firebase configuration from Vite environment variables. None are committed; set them in `.env.local` for local development and as repository secrets for CI.

| Variable | Purpose |
|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project id |
| `VITE_FIREBASE_STORAGE_BUCKET` | Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Sender id |
| `VITE_FIREBASE_APP_ID` | Web app id |
| `VITE_RESEARCH_FUNCTIONS_URL` | Base URL of the research Cloud Functions. When unset, research submissions fail closed rather than falling back to the client |
| `VITE_AUTH_FUNCTIONS_URL` | Base URL of the auth Cloud Functions used for Android Google sign-in. Falls back to `VITE_RESEARCH_FUNCTIONS_URL` when unset |
| `VITE_GEMINI_API_KEY` | Optional. See the security note below before using it |

> **Security note.** `VITE_*` variables are compiled into the public JavaScript bundle. Do not put a long-lived AI provider key in `VITE_GEMINI_API_KEY` for a public deployment; move AI calls behind a Cloud Function. Users can still supply their own key at runtime, which is stored in that browser only.

### Cloud Functions

```bash
npm --prefix functions install
npm --prefix functions run build
npm --prefix functions test     # 13 tests: rate limiter + research export
npm --prefix functions run serve # emulator
```

Functions secrets (set with `firebase functions:secrets:set <NAME>`):

| Secret | Purpose |
|---|---|
| `RESEARCH_RATE_LIMIT_SALT` | Required by every public endpoint for fail-closed rate limiting |
| `GOOGLE_OAUTH_CLIENT_IDS` | Comma-separated OAuth client ids (web and Android) allowed to use the Google sign-in exchange |

## Project structure

```
.
├── App.tsx                  # router: about 40 routes (drugs, tools, games, research, admin)
├── index.html               # RTL shell, PWA manifest, SEO and Open Graph tags
├── main.tsx                 # React entry point
├── *.tsx / *.ts             # feature components and data modules (flat, root level)
├── egyptianDrugDatabase.ts  # Egyptian product records with provenance fields
├── geminiApi.ts             # AI assistant, vision and OCR pipeline
├── medicationSafetyEngine.ts# interaction and allergy rules
├── firestore.rules          # Firestore security rules
├── public/                  # manifest, service worker, icons, SEO landing pages
├── functions/               # Cloud Functions: research scoring, rate limiting, export
├── cloudflare-worker/       # optional Cloudflare Worker implementation of the research API
├── .github/workflows/       # Pages deploy, ZIP extract and verify, Android APK
└── docs/                    # screenshots
```

## Data sources and citations

The clinical content is built on the following primary sources, listed in the app on the Methodology page.

| Source | Used for |
|---|---|
| [Egyptian Drug Authority (EDA)](https://edaegypt.gov.eg/) | Product registration, prices, and 622-prefix barcodes |
| [WHO AWaRe classification](https://www.who.int/publications/i/item/9789240062382) | Antibiotic classification shown on each product |
| [WHO Global Action Plan on AMR](https://www.who.int/publications/i/item/9789241509817) | Framing of resistance and stewardship content |
| [Egypt National Action Plan for AMR](https://www.who.int/publications/m/item/egypt-national-action-plan-for-antimicrobial-resistance) | National context and stewardship messaging |
| [CDC: antibiotic use and resistance](https://www.cdc.gov/antibiotic-use/data-research/facts-stats/index.html) | Public education content |
| [FDA: safe disposal of medicines](https://www.fda.gov/drugs/safe-disposal-medicines) | Safe disposal guidance |
| [MedlinePlus drug information](https://medlineplus.gov/druginformation.html) | Patient-facing drug explanations |

Prices change often. Each record carries the date its price was updated and the source it was taken from, and the app shows that date next to the price. Treat prices as indicative, not as a quotation.

## Research study

**Title.** Effect of Using the Antibiotic Awareness Web Platform on Public Knowledge of Appropriate Antibiotic Use and Antimicrobial Resistance Among Egyptian Adults: A One-Group Pre-test–Post-test Study.

**Design.** Quantitative, one-group quasi-experimental: consent, background, pre-test, structured platform content review, post-test.

**Setting.** Faculty of Nursing, Delta University for Science and Technology. Supervisor: Dr. Manar Magdy. Target sample: 200 Egyptian adults aged 18 and over (provisional until confirmed by power analysis and supervisor approval).

**Integrity.** The 25-item answer key exists only on the server, in `functions/src/researchAnswerKey.ts`; no answer key is shipped to the browser. Direct client writes to the participant and response collections are denied in `firestore.rules`, and every write goes through a Cloud Function that enforces eligibility, stage order and two-layer rate limiting. Browser storage is used only as a read-only cache of server-confirmed progress, never as proof of identity or submission.

**Ethics status.** The study runs in `test_mode` until a real ethics approval reference is entered. In `active` mode the backend rejects every participant request unless the study record carries an approved status and a non-empty approval reference. No approval number is claimed in this repository.

## Testing

```bash
npm test                       # frontend suites: 19 test groups
npm --prefix functions test    # rate limiter (5) and research export (8) suites
```

`npm test` bundles `aiActionEngine.test.ts` and `medicationSafetyEngine.test.ts` with esbuild and runs them in Node, so there is no test framework to configure. Both the Pages deploy and the Android APK build run it and fail if a suite fails.

## Deployment

- **Web**: `.github/workflows/deploy.yml` builds on every push to `main`, runs `typecheck`, then publishes `dist/` to GitHub Pages.
- **Rules and functions**: published from the Firebase console or with `firebase deploy`. `firebase.json` defines the hosting rewrites, cache headers and the functions predeploy build.
- **Android**: `.github/workflows/build-apk.yml` builds the Capacitor project and produces a signed APK.

## Medical disclaimer

<div align="right">

هذه المنصة أداة تعليمية وتوعوية فقط، وليست بديلاً عن استشارة الطبيب أو الصيدلي. الجرعات والأسعار والبدائل قد تتغير، ولا يجوز استخدام أي دواء أو تغيير جرعته دون مراجعة مختص.

</div>

This platform is educational. It is not a substitute for a doctor or pharmacist. Doses, prices and alternatives change, and no medicine should be started, stopped or changed without professional advice.

## Author

Mostafa Mahmoud ([@MMO277](https://github.com/MMO277)), Faculty of Nursing, Delta University for Science and Technology. Supervisor: Dr. Manar Magdy.

## License

MIT. See [LICENSE](LICENSE).
