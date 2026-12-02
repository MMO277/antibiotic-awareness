import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { RESEARCH_STUDY_META } from './researchStudyData';
import { isValidParticipantCodeFormat } from './researchStudyService';
import { BilingualText, ResearchLang, ResearchStudyConfig } from './researchStudyTypes';

interface ResearchConsentProps {
  lang: ResearchLang;
  studyConfig: ResearchStudyConfig;
  backendConfigured: boolean;
  busy: boolean;
  errorMsg: string;
  onAcceptConsent: () => Promise<void>;
  onResumeCode: (code: string) => Promise<void>;
}

export default function ResearchConsent({
  lang,
  studyConfig,
  backendConfigured,
  busy,
  errorMsg,
  onAcceptConsent,
  onResumeCode,
}: ResearchConsentProps) {
  const isAr = lang === 'ar';

  const [is18Plus, setIs18Plus] = useState(false);
  const [isEgyptianCommunity, setIsEgyptianCommunity] = useState(false);
  const [consentAgreed, setConsentAgreed] = useState(false);
  const [declinedOrIneligible, setDeclinedOrIneligible] = useState(false);
  const [validationMsg, setValidationMsg] = useState<BilingualText | null>(null);

  // Anonymous code recovery state
  const [showResume, setShowResume] = useState(false);
  const [resumeInput, setResumeInput] = useState('');
  const [resumeErr, setResumeErr] = useState<BilingualText | null>(null);

  const allConfirmed = is18Plus && isEgyptianCommunity && consentAgreed && backendConfigured;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationMsg(null);
    if (!backendConfigured) {
      setValidationMsg({
        ar: 'خادم الدراسة البحثية الموثوق غير مفعّل حاليًا، لذلك تم إيقاف التسجيل حفاظًا على سلامة البيانات.',
        en: 'The trusted research backend is not configured yet; enrollment is disabled to protect research integrity.',
      });
      return;
    }
    if (!is18Plus) {
      setValidationMsg({
        ar: 'يشترط للمشاركة أن يكون عمرك 18 عامًا فأكثر.',
        en: 'You must confirm that you are 18 years of age or older to participate.',
      });
      return;
    }
    if (!isEgyptianCommunity) {
      setValidationMsg({
        ar: 'هذه الدراسة مخصصة للبالغين من المجتمع المصري.',
        en: 'This study is intended for adults from the Egyptian community.',
      });
      return;
    }
    if (!consentAgreed) {
      setValidationMsg({
        ar: 'يرجى تأكيد موافقتك المستنيرة الطوعية قبل البدء.',
        en: 'Please confirm your voluntary electronic informed consent before proceeding.',
      });
      return;
    }
    await onAcceptConsent();
  };

  const handleResumeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setResumeErr(null);
    if (!isValidParticipantCodeFormat(resumeInput)) {
      setResumeErr({
        ar: 'تنسيق الرمز غير صحيح. يجب أن يكون بالشكل: AMR-XXXX-XXXX',
        en: 'Invalid code format. Expected format: AMR-XXXX-XXXX',
      });
      return;
    }
    await onResumeCode(resumeInput);
  };

  if (declinedOrIneligible) {
    return (
      <section className="rs-card rs-stack" aria-live="polite">
        <h2 style={{ margin: 0 }}>
          {isAr ? 'شكرًا لاهتمامك بالدراسة البحثية' : 'Thank You for Your Interest'}
        </h2>
        <p style={{ margin: 0 }}>
          {isAr
            ? 'لم يتم تسجيل أي بيانات. المشاركة في هذه الدراسة طوعية تمامًا ومخصصة فقط للبالغين (18 عامًا فأكثر) من المجتمع المصري الذين يقدمون موافقة إلكترونية مستنيرة.'
            : 'No data has been recorded. Participation in this study is completely voluntary and limited to adults aged 18 years or older from the Egyptian community who provide electronic informed consent.'}
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          {isAr
            ? 'يمكنك الاستمرار في الاستفادة من جميع الأدوات والمحتوى التوعوي المجاني في منصة الوعي بالمضادات الحيوية.'
            : 'You are welcome to continue using all free educational resources and tools on the Antibiotic Awareness platform.'}
        </p>
        <div className="rs-actions-row">
          <Link to="/" className="btn">
            {isAr ? 'العودة إلى الصفحة الرئيسية' : 'Return to Home'}
          </Link>
          <button
            type="button"
            className="btn ghost"
            onClick={() => setDeclinedOrIneligible(false)}
          >
            {isAr ? 'مراجعة بيان الموافقة مرة أخرى' : 'Review Consent Statement Again'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="rs-stack">
      <section className="rs-card rs-stack">
        <div>
          <span className="badge approved">
            {isAr ? 'الخطوة 1 من 5 — الموافقة المستنيرة والخصوصية' : 'Step 1 of 5 — Informed Consent & Privacy'}
          </span>
          <h2 style={{ marginTop: '8px', marginBottom: '4px' }}>
            {isAr ? 'بيان الموافقة الإلكترونية المستنيرة' : 'Electronic Informed Consent Statement'}
          </h2>
          <p className="small muted" style={{ margin: 0 }}>
            {RESEARCH_STUDY_META.institution[lang]} • {RESEARCH_STUDY_META.supervisor[lang]}
          </p>
        </div>

        <div className="rs-info-grid">
          <div className="rs-info-box">
            <strong>{isAr ? '1. هدف الدراسة' : '1. Research Purpose'}</strong>
            <span>
              {isAr
                ? 'تقييم أثر استخدام منصة «الوعي بالمضادات الحيوية» الإلكترونية على معرفة البالغين في المجتمع المصري بالاستخدام المناسب للمضادات الحيوية ومقاومة مضادات الميكروبات.'
                : 'To evaluate the effect of using the Antibiotic Awareness web platform on knowledge regarding appropriate antibiotic use and antimicrobial resistance among adults in the Egyptian community.'}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '2. متطلبات المشاركة والمدة المتوقعة' : '2. Requirements & Estimated Duration'}</strong>
            <span>
              {isAr
                ? `المشاركة متاحة للبالغين المصريين (18 عامًا فأكثر) وتستغرق قرابة ${RESEARCH_STUDY_META.estimatedMinutes} دقيقة عبر 5 خطوات: الموافقة، البيانات الأساسية (5 أسئلة)، الاختبار القبلي (25 سؤالًا)، مراجعة المحتوى التوعوي الأساسي (6 أقسام)، ثم الاختبار البعدي المطابق (25 سؤالًا).`
                : `Open to Egyptian adults aged 18+. Participation takes approximately ${RESEARCH_STUDY_META.estimatedMinutes} minutes across 5 steps: consent, background information (5 items), Pre-test (25 questions), structured review of 6 core educational sections, and an identical Post-test (25 questions).`}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '3. المخاطر والفوائد المحتملة' : '3. Potential Risks & Benefits'}</strong>
            <span>
              {isAr
                ? 'المخاطر المتوقعة ضئيلة جدًا وتقتصر على الوقت المستغرق في القراءة والإجابة (15–20 دقيقة) دون أي تدخل طبي أو علاجي. تشمل الفوائد المحتملة الاطلاع على معلومات صحية موثقة والإسهام في بحث تمريضي أكاديمي يخدم الوعي المجتمعي.'
                : 'Anticipated risks are minimal and limited to the time spent reading and answering questions (15–20 minutes), with no medical or clinical intervention. Potential benefits include reviewing evidence-based educational information and contributing to academic nursing research.'}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '4. البيانات التي يتم جمعها' : '4. What Information Is Collected'}</strong>
            <span>
              {isAr
                ? 'نجمع فقط: رمز مشاركة عشوائي مجهول، 5 متغيرات خلفية عامة (الفئة العمرية، النوع، المستوى التعليمي، المحافظة، الاستخدام السابق للمضادات)، إجابات الاختبار القبلي والبعدي (25 سؤالًا)، وتأكيد مراجعة المحتوى مع التوقيت الزمني. لا نجمع الأسماء أو الأرقام القومية أو أرقام الهواتف أو البريد الإلكتروني أو العناوين.'
                : 'We collect only: a randomly generated anonymous participant code, 5 general background variables (age group, gender, education level, governorate, previous antibiotic use), Pre-test and Post-test responses (25 items each), and content-review confirmation timestamps. We do NOT collect names, national IDs, phone numbers, emails, or addresses.'}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '5. تخزين البيانات وحمايتها' : '5. Data Storage & Protection'}</strong>
            <span>
              {isAr
                ? 'تُرسل جميع المشاركات عبر خادم خلفي موثوق وتُحفظ في مجموعات بحثية معزولة داخل Google Firebase Firestore مع قواعد وصول صارمة تمنع المشاركين من قراءة أو تعديل أي سجلات بحثية. لا تُعرض الإجابات الصحيحة بين الاختبارين.'
                : 'All submissions are processed through a trusted server backend and stored in isolated Google Firebase Firestore research collections with strict access rules preventing participants from reading or altering research records. Correct answers are not shown between assessments.'}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '6. من يحق له الوصول إلى البيانات' : '6. Who Can Access Research Data'}</strong>
            <span>
              {isAr
                ? 'يقتصر الوصول إلى البيانات المجهولة المجمّعة على فريق البحث المخوّل والمشرف الأكاديمي في كلية التمريض بجامعة الدلتا للعلوم والتكنولوجيا عبر حسابات بحثية مصرح لها فقط.'
                : 'Access to aggregated and anonymous study records is restricted exclusively to authorized nursing research team members and the academic supervisor at Delta University for Science and Technology, Faculty of Nursing.'}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '7. سياسة الاحتفاظ بالبيانات وحذفها' : '7. Data Retention & Deletion Policy'}</strong>
            <span>
              {isAr
                ? 'يُحتفظ بالبيانات المجهولة فقط للمدة اللازمة للتحليل الإحصائي وإعداد التقرير البحثي والأرشفة الأكاديمية وفق لوائح كلية التمريض وجامعة الدلتا، ثم تُؤرشف أو تُحذف بأمان. تُوسم سجلات وضع الاختبار التجريبي بشكل منفصل وتُستبعد من التحليل النهائي.'
                : 'Anonymous study data is retained only for the period required for statistical analysis, thesis reporting, and academic archiving under Faculty of Nursing / Delta University policies, after which it is securely archived or deleted. Test-mode pilot records are tagged separately and excluded from final analysis.'}
            </span>
          </div>

          <div className="rs-info-box">
            <strong>{isAr ? '8. الطوعية وحدود الانسحاب واستعادة الرمز' : '8. Voluntary Participation, Withdrawal & Code Limits'}</strong>
            <span>
              {isAr
                ? 'المشاركة اختيارية تمامًا، ويمكنك الانسحاب في أي وقت قبل إرسال الاختبار البعدي النهائي. ونظرًا لعدم جمع أي بيانات تعريفية شخصية، لا يمكن استعادة رمزك إذا فُقد أو حذف سجل بعينه بعد إرسال الاختبار البعدي النهائي دون معرفة الرمز.'
                : 'Participation is completely voluntary, and you may withdraw at any time before submitting the final Post-test. Because no personal identifiers are collected, a lost anonymous code cannot be recovered by name or phone, and individual record deletion after final Post-test submission is limited.'}
            </span>
          </div>
        </div>

        {/* Ethics & Verified Researcher Attribution Notice (Never Fabricated) */}
        <div className="notice compact" style={{ margin: 0 }}>
          <div>
            <b>{isAr ? 'الجهة الأكاديمية والإشراف:' : 'Academic Institution & Supervision:'}</b>{' '}
            <span>
              {RESEARCH_STUDY_META.institution[lang]} — {RESEARCH_STUDY_META.supervisor[lang]}
            </span>
          </div>
          {studyConfig.officialContactInfo ? (
            <div style={{ marginTop: '4px' }}>
              <b>{isAr ? 'التواصل الرسمي لفريق البحث:' : 'Verified Research Contact:'}</b>{' '}
              <span>{studyConfig.officialContactInfo}</span>
            </div>
          ) : (
            <div className="small muted" style={{ marginTop: '4px' }}>
              {isAr
                ? 'بيانات التواصل الرسمية الإضافية تُدرج فقط عند تزويدها واعتمادها رسميًا من المشرف الأكاديمي.'
                : 'Additional official research contact details are displayed only when formally supplied and verified by the academic supervisor.'}
            </div>
          )}
          <div style={{ marginTop: '6px' }}>
            {studyConfig.ethicsApprovalStatus === 'approved' && studyConfig.ethicsApprovalRef ? (
              <span>
                <b>{isAr ? 'مرجع الموافقة الأخلاقية الرسمي:' : 'Official Ethics Approval Reference:'}</b>{' '}
                <span dir="ltr">{studyConfig.ethicsApprovalRef}</span>
              </span>
            ) : (
              <span>
                <b>{isAr ? 'الحالة الأخلاقية:' : 'Ethics Status:'}</b>{' '}
                {isAr
                  ? 'الدراسة حاليًا في وضع الاختبار التجريبي لحين استكمال مراجعة المحكّمين والاختبار الاستطلاعي والحصول الرسمي على موافقة لجنة أخلاقيات البحث العلمي.'
                  : 'Currently in Test Mode pending expert validation, pilot testing, and formal institutional ethics committee approval.'}
              </span>
            )}
          </div>
        </div>

        <form className="rs-stack" onSubmit={handleSubmit} noValidate>
          <h3 style={{ margin: '4px 0 0' }}>
            {isAr ? 'تأكيد الأهلية والموافقة الإلكترونية' : 'Eligibility & Electronic Consent Confirmation'}
          </h3>

          <label className={`rs-check-card ${is18Plus ? 'checked' : ''}`}>
            <input
              type="checkbox"
              checked={is18Plus}
              onChange={(e) => setIs18Plus(e.target.checked)}
              aria-required="true"
            />
            <span>
              {isAr
                ? 'أؤكد أن عمري 18 عامًا فأكثر.'
                : 'I confirm that I am 18 years of age or older.'}
            </span>
          </label>

          <label className={`rs-check-card ${isEgyptianCommunity ? 'checked' : ''}`}>
            <input
              type="checkbox"
              checked={isEgyptianCommunity}
              onChange={(e) => setIsEgyptianCommunity(e.target.checked)}
              aria-required="true"
            />
            <span>
              {isAr
                ? 'أؤكد أنني من أفراد المجتمع المصري (مقيم حاليًا في جمهورية مصر العربية).'
                : 'I confirm that I am a member of the Egyptian community (currently residing in Egypt).'}
            </span>
          </label>

          <label className={`rs-check-card ${consentAgreed ? 'checked' : ''}`}>
            <input
              type="checkbox"
              checked={consentAgreed}
              onChange={(e) => setConsentAgreed(e.target.checked)}
              aria-required="true"
            />
            <span>
              {isAr
                ? 'قرأتُ بيان الموافقة المستنيرة وسياسة الخصوصية أعلاه، وأفهم أن المشاركة طوعية ومجهولة الهوية، وأمنح موافقتي الإلكترونية للمشاركة.'
                : 'I have read the informed consent and privacy statement above, understand that participation is voluntary and anonymous, and give my electronic informed consent to participate.'}
            </span>
          </label>

          {(validationMsg || errorMsg) && (
            <div className="alert" role="alert">
              {(validationMsg ? validationMsg[lang] : '') || errorMsg}
            </div>
          )}

          <div className="rs-actions-row">
            <button
              type="submit"
              className="btn"
              disabled={!allConfirmed || busy}
              style={{ flex: '1 1 240px', padding: '12px 18px' }}
            >
              {busy
                ? isAr
                  ? 'جارٍ التسجيل عبر الخادم الموثوق...'
                  : 'Registering via Trusted Server...'
                : isAr
                ? 'أوافق وأبدأ المشاركة في الدراسة ←'
                : 'I Consent & Start the Study →'}
            </button>

            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => setDeclinedOrIneligible(true)}
            >
              {isAr ? 'عمري أقل من 18 عامًا / أرفض المشاركة' : 'Under 18 / Decline to Participate'}
            </button>
          </div>
        </form>
      </section>

      {/* Anonymous Code Recovery / Resume Box */}
      <section className="rs-card rs-stack">
        <div className="rs-actions-row">
          <div>
            <h3 style={{ margin: 0 }}>
              {isAr ? 'هل لديك رمز مشاركة سابق؟' : 'Already have an anonymous participant code?'}
            </h3>
            <p className="small muted" style={{ margin: '4px 0 0' }}>
              {isAr
                ? 'يمكنك استكمال مرحلة مراجعة المحتوى أو الاختبار البعدي عبر الخادم الموثوق باستخدام رمزك العشوائي فقط.'
                : 'Resume your Content Review or Post-test via the trusted server using only your anonymous random code.'}
            </p>
          </div>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setShowResume((prev) => !prev)}
          >
            {showResume
              ? isAr
                ? 'إخفاء'
                : 'Hide'
              : isAr
              ? 'استكمال بالرمز'
              : 'Resume with Code'}
          </button>
        </div>

        {showResume && (
          <form className="rs-stack" onSubmit={handleResumeSubmit}>
            <div className="row wrapRow">
              <input
                type="text"
                dir="ltr"
                value={resumeInput}
                onChange={(e) => setResumeInput(e.target.value.toUpperCase())}
                placeholder="AMR-XXXX-XXXX"
                aria-label={isAr ? 'رمز المشاركة المجهول' : 'Anonymous Participant Code'}
                style={{ fontFamily: 'monospace', letterSpacing: '0.06em' }}
              />
              <button type="submit" className="btn" disabled={busy || !backendConfigured}>
                {isAr ? 'استكمال' : 'Resume'}
              </button>
            </div>
            {resumeErr && (
              <div className="alert" role="alert">
                {resumeErr[lang]}
              </div>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
