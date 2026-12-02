import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './authContext';
import { useLang } from './i18n';
import ResearchAssessment from './ResearchAssessment';
import ResearchBackgroundForm from './ResearchBackgroundForm';
import ResearchConsent from './ResearchConsent';
import ResearchContentReview from './ResearchContentReview';
import {
  DEFAULT_STUDY_CONFIG,
  RESEARCH_STUDY_META,
} from './researchStudyData';
import {
  clearLocalResearchSession,
  createResearchParticipant,
  downloadParticipantCodeSlip,
  fetchStudyConfig,
  isTrustedResearchBackendConfigured,
  loadLocalResearchSession,
  recordContentReviewCompletion,
  resumeParticipantByCode,
  saveBackgroundInfo,
  submitResearchAssessment,
  withdrawResearchParticipant,
} from './researchStudyService';
import {
  BackgroundInfo,
  BilingualText,
  ParticipantStage,
  ResearchAnswersMap,
  ResearchLang,
  ResearchParticipantRecord,
  ResearchStudyConfig,
} from './researchStudyTypes';
import './researchStudy.css';

const STAGE_ORDER: ParticipantStage[] = [
  'consent',
  'background',
  'pre_test',
  'content_review',
  'post_test',
  'completed',
];

const SUBMISSION_LANG_LOCK_REASON: BilingualText = {
  ar: 'يرجى الانتظار حتى يكتمل حفظ إجاباتك عبر الخادم قبل تغيير لغة الموقع.',
  en: 'Please wait until your submission finishes saving on the server before changing the website language.',
};

export default function ResearchStudy() {
  // Automatically follow the website's selected language (no separate research language switcher)
  const { lang: siteLang, langSwitchBlockedNotice, setLangSwitchLock } = useLang();
  const lang: ResearchLang = siteLang === 'ar' ? 'ar' : 'en';
  const isAr = lang === 'ar';

  const { role } = useAuth();
  const isAuthorizedResearcher = ['admin', 'owner', 'researcher'].includes(String(role || ''));
  const backendConfigured = isTrustedResearchBackendConfigured();

  const [studyConfig, setStudyConfig] = useState<ResearchStudyConfig>(DEFAULT_STUDY_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [participant, setParticipant] = useState<ResearchParticipantRecord | null>(() =>
    loadLocalResearchSession()
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<BilingualText | null>(null);
  const [statusNotice, setStatusNotice] = useState<BilingualText | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Temporarily block website language switching during active server submissions to prevent state disruption
  useEffect(() => {
    setLangSwitchLock(busy ? SUBMISSION_LANG_LOCK_REASON : null);
    return () => {
      setLangSwitchLock(null);
    };
  }, [busy, setLangSwitchLock]);

  useEffect(() => {
    let active = true;
    fetchStudyConfig()
      .then((cfg) => {
        if (active) setStudyConfig(cfg);
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentStage: ParticipantStage = participant ? participant.stage : 'consent';
  const currentStageIdx = STAGE_ORDER.indexOf(currentStage);

  const stepsMeta = [
    { id: 'consent', num: 1, ar: 'الموافقة', en: 'Consent' },
    { id: 'background', num: 2, ar: 'الأداة 1', en: 'Tool I' },
    { id: 'pre_test', num: 3, ar: 'القبلي', en: 'Pre-test' },
    { id: 'content_review', num: 4, ar: 'المحتوى', en: 'Content' },
    { id: 'post_test', num: 5, ar: 'البعدي', en: 'Post-test' },
  ];

  const handleCopyCode = async () => {
    if (!participant) return;
    try {
      await navigator.clipboard.writeText(participant.participantCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      /* clipboard API unavailable */
    }
  };

  const handleAcceptConsent = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const { participant: created, result } = await createResearchParticipant({
        studyConfig,
        languageUsed: lang,
      });
      if (!result.success || !created) {
        if (result.errorCode === 'rate_limited') {
          setErrorMsg({
            ar: 'تم تجاوز الحد المسموح من الطلبات مؤقتًا. يرجى الانتظار بضع دقائق ثم المحاولة مجددًا.',
            en: 'Too many requests right now. Please wait a few minutes before trying again.',
          });
        } else if (
          result.errorCode === 'security_check_unavailable' ||
          result.errorCode === 'rate_limit_secret_missing'
        ) {
          setErrorMsg({
            ar: 'الخدمة غير متاحة مؤقتًا أثناء إتمام التحقق الأمني. يُرجى المحاولة مجددًا بعد لحظات.',
            en: 'The service is temporarily unavailable while completing a security check. Please retry in a moment.',
          });
        } else {
          setErrorMsg({
            ar: 'تعذر تأكيد الموافقة عبر الخادم الموثوق حاليًا. لم يتم الانتقال للمرحلة التالية؛ يرجى المحاولة مرة أخرى.',
            en: 'Unable to confirm consent on the trusted server right now. Your stage has not been advanced; please try again.',
          });
        }
        return;
      }
      setParticipant(created);
      setStatusNotice({
        ar: 'تم تسجيل موافقتك عبر الخادم الموثوق وإنشاء رمز مشاركة عشوائي مجهول بنجاح. يُرجى الاحتفاظ به.',
        en: 'Your consent was confirmed by the trusted server and a random anonymous participant code was generated. Please keep it safe.',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  const handleResumeCode = async (rawCode: string) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await resumeParticipantByCode(rawCode, studyConfig.studyId);
      if (res.found && res.participant) {
        setParticipant(res.participant);
        setStatusNotice({
          ar: `تم استعادة جلستك للرمز ${res.participant.participantCode} من الخادم الموثوق بنجاح.`,
          en: `Session restored for code ${res.participant.participantCode} from the trusted server.`,
        });
        return;
      }
      if (res.reason === 'service_unavailable') {
        setErrorMsg({
          ar: 'الخدمة غير متاحة مؤقتًا أثناء إتمام التحقق الأمني. يُرجى المحاولة مجددًا بعد لحظات.',
          en: 'The service is temporarily unavailable while completing a security check. Please retry in a moment.',
        });
      } else if (res.reason === 'rate_limited') {
        setErrorMsg({
          ar: 'تم تجاوز الحد المسموح من محاولات الاستعادة مؤقتًا. يرجى الانتظار بضع دقائق ثم المحاولة مجددًا.',
          en: 'Too many code recovery attempts. Please wait a few minutes before trying again.',
        });
      } else if (res.reason === 'backend_not_configured') {
        setErrorMsg({
          ar: 'خادم الدراسة الموثوق غير مفعّل حاليًا.',
          en: 'The trusted research backend is not configured right now.',
        });
      } else if (res.reason === 'network_error') {
        setErrorMsg({
          ar: 'تعذر الاتصال بالخادم الموثوق. يرجى التحقق من الاتصال بالإنترنت والمحاولة لاحقًا.',
          en: 'Unable to reach the trusted server. Please check your internet connection and try again.',
        });
      } else {
        setErrorMsg({
          ar: 'لم يُعثر على سجل نشط مطابق لهذا الرمز. تأكد من كتابته بشكل صحيح.',
          en: 'No active record was found for this code. Please verify the code and try again.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBackgroundSubmit = async (values: BackgroundInfo) => {
    if (!participant) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const { participant: updated, result } = await saveBackgroundInfo(participant, values);
      if (!result.success) {
        setErrorMsg({
          ar: 'تعذر حفظ البيانات الأساسية عبر الخادم الموثوق. لم يتم الانتقال للمرحلة التالية؛ يرجى المحاولة مرة أخرى.',
          en: 'Failed to save background information on the trusted server. Your stage has not changed; please try again.',
        });
        return;
      }
      setParticipant(updated);
      setStatusNotice({
        ar: 'تم حفظ البيانات الأساسية بنجاح عبر الخادم. يمكنك الآن البدء في الاختبار القبلي.',
        en: 'Background information confirmed by the server. You may now begin the Pre-test.',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  const handleAssessmentSubmit = async (phase: 'pre' | 'post', answers: ResearchAnswersMap) => {
    if (!participant) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const { participant: updated, result } = await submitResearchAssessment({
        participant,
        phase,
        answers,
        languageUsed: lang,
      });
      if (!result.success) {
        if (result.errorCode === 'duplicate_submission') {
          setErrorMsg({
            ar: 'تم إرسال هذه المرحلة مسبقًا لهذا الرمز المجهول، ولا يمكن تكرار الإرسال أو تعديل الإجابات.',
            en: 'This assessment stage has already been submitted for this anonymous code. Duplicate or modified submissions are blocked.',
          });
        } else if (result.errorCode === 'stage_violation') {
          setErrorMsg({
            ar: 'لا يمكن إرسال هذه المرحلة قبل استكمال المراحل السابقة وتأكيدها عبر الخادم.',
            en: 'Cannot submit this assessment until all prior stages are confirmed by the server.',
          });
        } else if (result.errorCode === 'rate_limited') {
          setErrorMsg({
            ar: 'تم تجاوز الحد المسموح من المحاولات مؤقتًا. يرجى الانتظار بضع دقائق ثم إعادة الإرسال.',
            en: 'Too many requests right now. Please wait a few minutes before submitting again.',
          });
        } else if (
          result.errorCode === 'security_check_unavailable' ||
          result.errorCode === 'rate_limit_secret_missing'
        ) {
          setErrorMsg({
            ar: 'الخدمة غير متاحة مؤقتًا أثناء التحقق الأمني. لم تُفقد إجاباتك؛ يرجى إعادة المحاولة بعد لحظات.',
            en: 'The service is temporarily unavailable during a security check. Your answers are preserved; please retry in a moment.',
          });
        } else {
          setErrorMsg({
            ar: 'تعذر حفظ الإجابات عبر الخادم الموثوق. لم يتم تسجيل المرحلة كمكتملة؛ يرجى المحاولة مرة أخرى.',
            en: 'Unable to save responses on the trusted server. This stage was not marked complete; please try again.',
          });
        }
        return;
      }
      setParticipant(updated);
      if (phase === 'pre') {
        setStatusNotice({
          ar: 'تم حفظ الاختبار القبلي بنجاح عبر الخادم. الخطوة التالية: مراجعة المحتوى التعليمي الأساسي بالمنصة.',
          en: 'Your Pre-test has been confirmed and saved by the server. Next step: review the 6 core educational sections.',
        });
      } else {
        setStatusNotice({
          ar: 'تم حفظ الاختبار البعدي بنجاح عبر الخادم واكتملت مشاركتك في الدراسة البحثية.',
          en: 'Your Post-test has been confirmed and saved by the server, completing your research participation.',
        });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  const handleContentReviewComplete = async (sectionsCompleted: string[]) => {
    if (!participant) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const { participant: updated, result } = await recordContentReviewCompletion(
        participant,
        sectionsCompleted
      );
      if (!result.success) {
        setErrorMsg({
          ar: 'تعذر تسجيل تأكيد مراجعة المحتوى عبر الخادم. لم يتم فتح الاختبار البعدي؛ يرجى المحاولة مرة أخرى.',
          en: 'Unable to confirm content review on the trusted server. The Post-test remains locked until confirmed; please try again.',
        });
        return;
      }
      setParticipant(updated);
      setStatusNotice({
        ar: 'تم تسجيل تأكيدك لمراجعة الأقسام التعليمية الستة عبر الخادم. يمكنك الآن إكمال الاختبار البعدي.',
        en: 'Your confirmation of reviewing all 6 required educational sections has been recorded by the server. You may now complete the Post-test.',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    if (!participant || participant.postTestSubmitted) return;
    const confirmed = window.confirm(
      isAr
        ? 'هل ترغب في الانسحاب من الدراسة البحثية الآن؟ سيتم تسجيل الانسحاب عبر الخادم ولن يمكنك استكمال هذا الرمز لاحقًا.'
        : 'Do you wish to withdraw from the research study now? Withdrawal will be recorded on the server and this code cannot be resumed.'
    );
    if (!confirmed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await withdrawResearchParticipant(participant);
      if (!res.success) {
        setErrorMsg({
          ar: 'تعذر تسجيل الانسحاب عبر الخادم حاليًا. يرجى المحاولة مرة أخرى.',
          en: 'Unable to record withdrawal on the server right now. Please try again.',
        });
        return;
      }
      setParticipant(null);
      setStatusNotice({
        ar: 'تم تسجيل انسحابك من الدراسة عبر الخادم بنجاح. شكرًا لوقتك.',
        en: 'Your withdrawal from the study has been recorded on the server. Thank you for your time.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStartNewSessionAfterCompletion = () => {
    clearLocalResearchSession();
    setParticipant(null);
    setStatusNotice(null);
    setErrorMsg(null);
  };

  const isUnapprovedActiveStudy =
    studyConfig.status === 'active' &&
    (studyConfig.ethicsApprovalStatus !== 'approved' || !studyConfig.ethicsApprovalRef.trim());

  const isStudyClosedForPublic =
    (studyConfig.status === 'closed' || studyConfig.status === 'paused' || isUnapprovedActiveStudy) &&
    !isAuthorizedResearcher;

  const activeErrorText = errorMsg ? errorMsg[lang] : '';
  const activeNoticeText = statusNotice ? statusNotice[lang] : '';

  return (
    <main className="rs-page" dir={isAr ? 'rtl' : 'ltr'} lang={lang}>
      {/* Study Header Banner (Strictly follows website language — no duplicate internal language switcher) */}
      <header className="rs-hero-banner">
        <div className="rs-hero-top">
          <span className="rs-institution-pill">
            🎓 {RESEARCH_STUDY_META.institution[lang]}
          </span>
        </div>

        <h1 className="rs-hero-title">
          {isAr ? 'المشاركة في الدراسة البحثية' : 'Participate in the Research Study'}
        </h1>
        <p className="rs-hero-sub">{RESEARCH_STUDY_META.title[lang]}</p>
        <p className="rs-hero-sub" style={{ marginTop: '6px', opacity: 0.9, fontSize: '0.84rem' }}>
          {RESEARCH_STUDY_META.supervisor[lang]}
          {isAuthorizedResearcher && (
            <>
              {' '}
              •{' '}
              <Link
                to="/research-study/dashboard"
                style={{ color: '#5eead4', fontWeight: 700, textDecoration: 'underline' }}
              >
                {isAr ? 'لوحة الباحث' : 'Researcher Dashboard'}
              </Link>
            </>
          )}
        </p>
      </header>

      {/* Notice if participant attempts to switch website language mid-submission */}
      {langSwitchBlockedNotice && (
        <div className="alert" role="alert" style={{ marginBottom: '16px' }}>
          {langSwitchBlockedNotice}
        </div>
      )}

      {/* Test Mode Banner (Pure single-language display) */}
      {studyConfig.status === 'test_mode' && (
        <div className="rs-test-banner" role="status">
          <strong>
            {isAr
              ? '⚠️ وضع الاختبار التجريبي — بانتظار الموافقة الأخلاقية الرسمية'
              : '⚠️ Test Mode Active — Pending Institutional Ethics Approval'}
          </strong>
          {isAr
            ? 'تعمل منظومة الدراسة حاليًا في وضع الاختبار والتحقق الفني فقط لحين استكمال مراجعة المحكّمين والاختبار الاستطلاعي والحصول الرسمي على موافقة لجنة أخلاقيات البحث العلمي. جميع السجلات المحفوظة في هذا الوضع تُوسم تلقائيًا كسجلات تجريبية.'
            : 'This research study module is currently in technical test mode until expert validation, pilot testing, and formal institutional ethics approval are completed. Records submitted in this mode are tagged as test records.'}
        </div>
      )}

      {/* Trusted Backend Missing Banner (Fail Closed) */}
      {!backendConfigured && (
        <div className="alert" role="alert" style={{ marginBottom: '16px' }}>
          <strong>
            {isAr
              ? '🔒 الخادم البحثي الموثوق غير مفعّل حاليًا'
              : '🔒 Trusted Research Backend Not Configured'}
          </strong>
          <div className="small" style={{ marginTop: '4px' }}>
            {isAr
              ? 'حفاظًا على سلامة البيانات البحثية، لا يُسمح بحفظ المشاركات عبر المتصفح أو الكتابة المباشرة غير الموثقة. يرجى تفعيل الخادم البحثي الموثوق قبل اختبار الإرسال.'
              : 'To protect research integrity, insecure client-side and local fallbacks are disabled. Configure the trusted research backend before accepting submissions.'}
          </div>
        </div>
      )}

      {loadingConfig ? (
        <section className="rs-card center" style={{ padding: '32px' }}>
          <p style={{ margin: 0 }}>
            {isAr ? 'جارٍ تحميل إعدادات الدراسة البحثية...' : 'Loading research study configuration...'}
          </p>
        </section>
      ) : isStudyClosedForPublic ? (
        <section className="rs-card rs-stack">
          <h2 style={{ margin: 0 }}>
            {studyConfig.status === 'paused'
              ? isAr
                ? 'تم إيقاف جمع البيانات مؤقتًا'
                : 'Data Collection Temporarily Paused'
              : isAr
              ? 'استقبال المشاركات غير متاح حاليًا'
              : 'Data Collection Is Currently Closed'}
          </h2>
          <p style={{ margin: 0 }}>
            {isAr
              ? 'شكرًا لاهتمامك. استقبال المشاركات في هذه الدراسة البحثية غير متاح حاليًا.'
              : 'Thank you for your interest. Submissions for this research study are currently closed.'}
          </p>
          <div>
            <Link to="/" className="btn">
              {isAr ? 'العودة إلى الرئيسية' : 'Return to Home'}
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* 5-Stage Progress Stepper */}
          <nav className="rs-stepper" aria-label={isAr ? 'مراحل الدراسة' : 'Study stages'}>
            {stepsMeta.map((step, idx) => {
              const isDone = currentStageIdx > idx;
              const isActive = currentStageIdx === idx;
              return (
                <div
                  key={step.id}
                  className={`rs-step-item ${isDone ? 'done' : isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'step' : undefined}
                >
                  <span className="rs-step-num">{isDone ? '✓' : step.num}</span>
                  <span>{isAr ? step.ar : step.en}</span>
                </div>
              );
            })}
          </nav>

          {/* Persistent Anonymous Participant Code Bar */}
          {participant && (
            <div className="rs-code-bar" aria-live="polite">
              <div>
                <div className="small muted" style={{ fontWeight: 700 }}>
                  {isAr ? 'رمز المشاركة المجهول الخاص بك:' : 'Your Anonymous Participant Code:'}
                </div>
                <div className="row wrapRow" style={{ marginTop: '4px', gap: '8px' }}>
                  <span className="rs-code-value">{participant.participantCode}</span>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={handleCopyCode}
                  >
                    {copiedCode
                      ? isAr
                        ? 'تم النسخ ✓'
                        : 'Copied ✓'
                      : isAr
                      ? 'نسخ الرمز'
                      : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => downloadParticipantCodeSlip(participant.participantCode, lang)}
                  >
                    {isAr ? 'حفظ بطاقة الرمز كملف نصي' : 'Save Code Slip'}
                  </button>
                </div>
              </div>

              {!participant.postTestSubmitted && (
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={handleWithdraw}
                  disabled={busy || !backendConfigured}
                  style={{ color: 'var(--danger, #b3261e)', borderColor: 'var(--danger, #b3261e)' }}
                >
                  {isAr ? 'الانسحاب من الدراسة' : 'Withdraw'}
                </button>
              )}
            </div>
          )}

          {activeNoticeText && (
            <div className="notice" style={{ marginBottom: '16px' }} role="status">
              {activeNoticeText}
            </div>
          )}

          {/* Stage Views */}
          {currentStage === 'consent' && (
            <ResearchConsent
              lang={lang}
              studyConfig={studyConfig}
              backendConfigured={backendConfigured}
              busy={busy}
              errorMsg={activeErrorText}
              onAcceptConsent={handleAcceptConsent}
              onResumeCode={handleResumeCode}
            />
          )}

          {currentStage === 'background' && participant && (
            <ResearchBackgroundForm
              lang={lang}
              initialValues={participant.background}
              busy={busy}
              errorMsg={activeErrorText}
              onSubmit={handleBackgroundSubmit}
            />
          )}

          {currentStage === 'pre_test' && participant && (
            <ResearchAssessment
              lang={lang}
              phase="pre"
              busy={busy}
              errorMsg={activeErrorText}
              onSubmit={(answers) => handleAssessmentSubmit('pre', answers)}
            />
          )}

          {currentStage === 'content_review' && participant && (
            <ResearchContentReview
              lang={lang}
              initialCompletedIds={participant.contentReview?.sectionsCompleted ?? []}
              busy={busy}
              errorMsg={activeErrorText}
              onConfirmComplete={handleContentReviewComplete}
            />
          )}

          {currentStage === 'post_test' && participant && (
            <ResearchAssessment
              lang={lang}
              phase="post"
              busy={busy}
              errorMsg={activeErrorText}
              onSubmit={(answers) => handleAssessmentSubmit('post', answers)}
            />
          )}

          {currentStage === 'completed' && participant && (
            <section className="rs-card rs-stack center" style={{ padding: '28px 18px' }}>
              <div style={{ fontSize: '2.8rem' }} aria-hidden="true">
                ✅
              </div>
              <h2 style={{ margin: 0, color: 'var(--ok, #0a7c5a)' }}>
                {isAr
                  ? 'شكرًا جزيلاً لمشاركتك في الدراسة البحثية!'
                  : 'Thank You for Completing the Research Study!'}
              </h2>
              <p style={{ margin: '0 auto', maxWidth: '58ch' }}>
                {isAr
                  ? 'تم حفظ إجابات الاختبار القبلي والاختبار البعدي وتأكيد مراجعة المحتوى التعليمي عبر الخادم الموثوق وربطها بشكل مجهول تمامًا عبر رمز المشاركة الخاص بك.'
                  : 'Your Pre-test, educational content review confirmation, and Post-test responses have been confirmed by the trusted server and linked anonymously using your participant code.'}
              </p>
              <div className="notice compact" style={{ textAlign: 'start', maxWidth: '560px', margin: '0 auto' }}>
                <div>
                  <b>{isAr ? 'رمز المشاركة المجهول:' : 'Anonymous Participant Code:'}</b>{' '}
                  <span dir="ltr" style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                    {participant.participantCode}
                  </span>
                </div>
                <div className="small muted" style={{ marginTop: '4px' }}>
                  {isAr
                    ? 'حفاظًا على المعايير المنهجية للدراسة، لا يتم عرض مفتاح الإجابات. يمكنك الاستمرار في استكشاف منصة الوعي بالمضادات الحيوية للتوعية العامة.'
                    : 'To maintain study methodology integrity, the answer key is not displayed. You are welcome to continue exploring the Antibiotic Awareness platform.'}
                </div>
              </div>
              <div className="row wrapRow" style={{ justifyContent: 'center', marginTop: '8px' }}>
                <Link to="/" className="btn">
                  {isAr ? 'العودة إلى المنصة الرئيسية' : 'Return to Platform Home'}
                </Link>
                <Link to="/learn" className="btn ghost">
                  {isAr ? 'استكشاف الدليل التوعوي' : 'Explore Learning Guide'}
                </Link>
                {studyConfig.status === 'test_mode' && (
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={handleStartNewSessionAfterCompletion}
                  >
                    {isAr ? 'بدء جلسة اختبار جديدة' : 'Start New Test Session'}
                  </button>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
