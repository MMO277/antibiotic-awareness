# دليل تشغيل الخادم البحثي مجانًا 100% على Cloudflare Workers (بدون باقة Firebase Blaze وبدون فيزا)

يسمح لك مجلد `cloudflare-worker/` بتشغيل الخادم البحثي الموثوق كاملًا مجانًا على **Cloudflare Workers** (100,000 طلب يوميًا مجانًا بدون بطاقة بنكية) والاتصال بنفس قاعدة **Firestore** على باقة **Firebase Spark المجانية** مع الحفاظ على نفس الأمان الكامل:
- `firestore.rules` مقفولة 100% ضد الكتابة من المتصفح.
- مفتاح الإجابات والتصحيح والـ Rate Limiter (Fail-Closed HTTP 503) وفحص الموافقة الأخلاقية وتصدير Excel (`.xlsx` من 5 أوراق) و 4 ملفات CSV كلهم يعملون على السيرفر فقط.

---

## الخطوة 1: استخراج مفتاح الخدمة من Firebase (مجانًا على Spark)
1. افتح **Firebase Console** → مشروعك → أيقونة الترس (⚙️) **Project settings**.
2. افتح تبويب **Service accounts**.
3. اضغط **Generate new private key** → **Generate key** (هيتحمل ملف `.json` على جهازك — احتفظ به سريًا ولا ترفعه أبدًا على GitHub).

## الخطوة 2: نشر الـ Worker مجانًا على Cloudflare (من GitHub مباشرة بدون Terminal)
1. ادخل على [dash.cloudflare.com](https://dash.cloudflare.com) (سجّل دخول مجانًا بدون فيزا).
2. من القائمة الجانبية اختار **Workers & Pages** → اضغط **Create** → **Import a repository** (ربط بحساب GitHub).
3. اختار الريبو بتاعك `antibiotic-awareness`.
4. في إعدادات المشروع:
   - **Root directory (أو Path):** اكتب `cloudflare-worker`
   - **Build command:** اتركه فارغًا (الكود جاهز فورًا بدون Build!)
   - **Deploy command:** `npx wrangler deploy`
5. اضغط **Deploy** (هيطلعلك رابط زي: `https://antibiotic-awareness-research-api.YOUR_SUBDOMAIN.workers.dev`).

## الخطوة 3: إضافة السرّين (Secrets) في Cloudflare
1. ادخل على الـ Worker اللي اتنشأ → **Settings** → **Variables and Secrets** → **Add**:
   - **السر الأول (Type: Secret):**
     - Name: `FIREBASE_SERVICE_ACCOUNT_JSON`
     - Value: افتح ملف الـ `.json` اللي حملته في الخطوة 1، انسخ كل محتواه والصقه هنا.
   - **السر الثاني (Type: Secret):**
     - Name: `RESEARCH_RATE_LIMIT_SALT`
     - Value: اكتب أي نص عشوائي قوي من 32 حرف ورقم (مثلاً: عشوائي من مولّد كلمات سر — لا تشاركه أو تكتبه في الكود).
2. اضغط **Deploy** لحفظ الأسرار.
3. للتأكد إنه شغال 100%: افتح في المتصفح:
   `https://antibiotic-awareness-research-api.YOUR_SUBDOMAIN.workers.dev/health`
   المفروض يظهرلك:
   `{"status":"ok","backend":"cloudflare-worker","serviceAccountConfigured":true,"rateLimitSecretConfigured":true}`

## الخطوة 4: ربط الرابط في GitHub Pages
1. ادخل على الريبو في GitHub → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name: `VITE_RESEARCH_FUNCTIONS_URL`
3. Secret: رابط الـ Worker بتاعك (بدون `/` في الآخر، مثال: `https://antibiotic-awareness-research-api.YOUR_SUBDOMAIN.workers.dev`).
4. ادخل على تبويب **Actions** → **Deploy to GitHub Pages** → **Run workflow**.

بمجرد ما يخلص، افتح صفحة الدراسة البحثية وهتلاقيها شغالة 100% في `test_mode` بدون Blaze وبدون فيزا!

---

## الـ Worker الثاني: بروكسي المساعد (بدون مفتاح في المتصفح)

`cloudflare-worker/assistant-worker.js` هو البروكسي اللي بيتكلم مع Gemini بدل المتصفح.
المتصفح مبقاش فيه أي مفتاح: بيبعت طلب `generateContent` عادي للـ Worker، والـ Worker بيحط
المفتاح من السرّ `GEMINI_API_KEY` ويرجّع رد Google زي ما هو.

النشر: نفس خطوات Cloudflare (Workers & Pages → Import a repository → Root directory
`cloudflare-worker` → Deploy)، مع تغيير الـ entry point لـ `assistant-worker.js`، وإضافة
السرّ `GEMINI_API_KEY` من Settings → Variables and Secrets.

الرابط المستخدم في الكود: `https://antibiotic-assistant.mo2.workers.dev` (ثابت في
`geminiApi.ts` كـ `AI_PROXY_URL`، أو من `VITE_AI_PROXY_URL` وقت البناء).
الـ CORS مقفول على `https://mmo277.github.io` فقط، والموديل الافتراضي `gemini-3.5-flash-lite`.
فحص سريع: `GET /health` بيرجّع `{"ok":true,"keyConfigured":true}`.

---

## الـ Worker الثالث: تخزين الملفات (بديل Firebase Storage، من غير billing)

Firebase Storage مش مفعّل على باقة Spark وبيحتاج ترقية Blaze بفيزا، فالملفات
(صور الروشتات، مستندات المريض، صورة الباسبور، لوجو/غلاف الشركاء) بتتخزن على
**Cloudflare Workers KV** المجاني، زي دوايا:

- الـ Worker: `cloudflare-worker/storage-worker.js` — منشور على
  `https://antibiotic-storage.mo2.workers.dev` (`GET /health` للفحص).
- مساحة KV: `antibiotic-storage-files` مربوطة باسم `FILES`
  (شوف `cloudflare-worker/wrangler.storage.toml`).
- الرفع لازم تسجيل دخول: الـ Worker بيتحقق من Firebase ID token بنفسه.
  الروشتات والمستندات وصورة الباسبور خاصة (رابطها فيه توكن غير قابل للتخمين،
  ومن غيره صاحبها أو الإدارة/المحررين بس يقدروا يفتحوها)، واللوجو/الغلاف
  رفعهم للإدارة/المحررين بس وقراءتهم عامة.
- حدود الخطة المجانية: 1GB تخزين، 1000 عملية رفع/يوم، 100 ألف قراءة/يوم.
- الكود في الموقع: `cloudflareStorage.ts` (الرابط ثابت، أو من `VITE_STORAGE_URL`).
