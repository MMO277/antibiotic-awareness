import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CORE_EDUCATIONAL_SECTIONS } from './researchStudyData';
import { BilingualText, ResearchLang } from './researchStudyTypes';

interface ResearchContentReviewProps {
  lang: ResearchLang;
  initialCompletedIds?: string[];
  busy: boolean;
  errorMsg: string;
  onConfirmComplete: (completedSectionIds: string[]) => Promise<void>;
}

/**
 * Structured Core Educational Content Review Sequence.
 *
 * - Presents the exact 6 core educational sections from `contentData.ts` (`Learn.tsx`).
 * - Requires all 6 exact section IDs to be confirmed before submission; the trusted
 *   server validates the exact 6 required section IDs (rejecting arbitrary or partial lists).
 * - Clearly distinguishes participant self-confirmation of reviewing content from
 *   independently verified learning (scrolling or elapsed time are never treated as proof).
 */
export default function ResearchContentReview({
  lang,
  initialCompletedIds = [],
  busy,
  errorMsg,
  onConfirmComplete,
}: ResearchContentReviewProps) {
  const isAr = lang === 'ar';
  const totalSections = CORE_EDUCATIONAL_SECTIONS.length;

  const [currentIdx, setCurrentIdx] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>(initialCompletedIds);
  const [finalConfirmed, setFinalConfirmed] = useState(false);
  const [validationMsg, setValidationMsg] = useState<BilingualText | null>(null);

  const currentSection = CORE_EDUCATIONAL_SECTIONS[currentIdx];
  const isCurrentMarked = completedIds.includes(currentSection.id);
  const allSectionsMarked = CORE_EDUCATIONAL_SECTIONS.every((s) => completedIds.includes(s.id));
  const progressPct = Math.round((completedIds.length / totalSections) * 100);

  const toggleMarkSection = (sectionId: string) => {
    setCompletedIds((prev) =>
      prev.includes(sectionId) ? prev.filter((id) => id !== sectionId) : [...prev, sectionId]
    );
  };

  const markCurrentAndAdvance = () => {
    if (!completedIds.includes(currentSection.id)) {
      setCompletedIds((prev) => [...prev, currentSection.id]);
    }
    if (currentIdx < totalSections - 1) {
      setCurrentIdx((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleProceedToPostTest = async () => {
    setValidationMsg(null);
    if (!allSectionsMarked) {
      setValidationMsg({
        ar: `يرجى مراجعة وتأكيد جميع الأقسام التعليمية الأساسية الستة (${totalSections}) قبل الانتقال إلى الاختبار البعدي.`,
        en: `Please review and mark all ${totalSections} required core educational sections before proceeding to the Post-test.`,
      });
      return;
    }
    if (!finalConfirmed) {
      setValidationMsg({
        ar: 'يرجى تحديد مربع تأكيد إتمام مراجعة المحتوى التوعوي للانتقال إلى الاختبار البعدي.',
        en: 'Please check the self-confirmation box to proceed to the Post-test.',
      });
      return;
    }
    await onConfirmComplete(CORE_EDUCATIONAL_SECTIONS.map((s) => s.id));
  };

  return (
    <div className="rs-stack">
      <section className="rs-card rs-stack" style={{ gap: '10px' }}>
        <span className="badge approved" style={{ width: 'fit-content' }}>
          {isAr
            ? `الخطوة 4 من 5 — مراجعة المحتوى التعليمي الأساسي (${completedIds.length}/${totalSections})`
            : `Step 4 of 5 — Core Educational Content Review (${completedIds.length}/${totalSections})`}
        </span>
        <h2 style={{ margin: 0 }}>
          {isAr
            ? 'المحتوى التوعوي الأساسي لمنصة الوعي بالمضادات الحيوية'
            : 'Core Educational Content — Antibiotic Awareness Platform'}
        </h2>
        <p className="small muted" style={{ margin: 0 }}>
          {isAr
            ? 'تم حفظ إجابات الاختبار القبلي بنجاح عبر الخادم الموثوق. يُرجى قراءة الأقسام الستة التالية بالترتيب وتأكيد قراءة كل قسم قبل الانتقال إلى الاختبار البعدي.'
            : 'Your Pre-test has been confirmed and saved by the server. Please read through all 6 required core educational sections in sequence and confirm each section before proceeding to the Post-test.'}
        </p>

        <div
          className="rs-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPct}
          aria-label={isAr ? 'تقدم مراجعة المحتوى التعليمي' : 'Content review progress'}
        >
          <div className="rs-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        {/* Section Tabs */}
        <div className="rs-module-tabs" role="tablist">
          {CORE_EDUCATIONAL_SECTIONS.map((sec, idx) => {
            const done = completedIds.includes(sec.id);
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={idx === currentIdx}
                className={`rs-module-tab ${idx === currentIdx ? 'active' : ''} ${
                  done ? 'read' : ''
                }`}
                onClick={() => setCurrentIdx(idx)}
              >
                {done ? '✓ ' : ''}
                {sec.order}. {sec.title[lang]}
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Educational Section */}
      <article className="rs-card rs-stack">
        <div className="rs-actions-row">
          <h3 style={{ margin: 0, fontSize: '1.18rem' }}>
            {currentSection.order}. {currentSection.title[lang]}
          </h3>
          <span className={`badge ${isCurrentMarked ? 'approved' : ''}`}>
            {isCurrentMarked
              ? isAr
                ? 'تم تأكيد المراجعة ✓'
                : 'Confirmed Reviewed ✓'
              : isAr
              ? 'قيد القراءة'
              : 'Reading'}
          </span>
        </div>

        <div className="rs-stack" style={{ gap: '10px', fontSize: '1rem', lineHeight: 1.8 }}>
          {currentSection.paragraphs[lang].map((para, pIdx) => (
            <p key={pIdx} style={{ margin: 0 }}>
              {para}
            </p>
          ))}
        </div>

        {/* Official Sources from contentData.ts */}
        <div className="notice compact" style={{ margin: 0 }}>
          <b style={{ display: 'block', marginBottom: '4px' }}>
            {isAr ? 'المصادر العلمية الرسمية:' : 'Official Scientific Sources:'}
          </b>
          <ul style={{ margin: 0, paddingInlineStart: '18px' }}>
            {currentSection.sources.map((src) => (
              <li key={src.url}>
                <a href={src.url} target="_blank" rel="noopener noreferrer">
                  {src.title}
                </a>
                {src.publisher ? ` — ${src.publisher}` : ''}
              </li>
            ))}
          </ul>
        </div>

        <label className={`rs-check-card ${isCurrentMarked ? 'checked' : ''}`}>
          <input
            type="checkbox"
            checked={isCurrentMarked}
            onChange={() => toggleMarkSection(currentSection.id)}
          />
          <span>
            {isAr
              ? `أؤكد أنني قرأتُ القسم ${currentSection.order}: «${currentSection.title.ar}»`
              : `I confirm that I have read Section ${currentSection.order}: "${currentSection.title.en}"`}
          </span>
        </label>

        <div className="rs-actions-row">
          <button
            type="button"
            className="btn ghost"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((prev) => Math.max(0, prev - 1))}
          >
            {isAr ? 'القسم السابق' : 'Previous Section'}
          </button>

          {currentIdx < totalSections - 1 && (
            <button type="button" className="btn" onClick={markCurrentAndAdvance}>
              {isAr ? 'تأكيد القراءة والانتقال للقسم التالي ←' : 'Mark Read & Next Section →'}
            </button>
          )}
        </div>
      </article>

      {/* Optional Platform Resources Notice (Non-Mandatory) */}
      <section className="rs-card rs-stack" style={{ gap: '8px' }}>
        <h3 style={{ margin: 0 }}>
          {isAr ? 'أدوات المنصة الإضافية (اختيارية)' : 'Additional Platform Utilities (Optional)'}
        </h3>
        <p className="small muted" style={{ margin: 0 }}>
          {isAr
            ? 'تُقيّم هذه الدراسة المنصة التعليمية ككل. يمكنك تصفح دليل الأدوية أو خرافة أم حقيقة أو المساعد الذكي اختياريًا في تبويب جديد، ولا يُشترط استخدام المساعد الذكي ولا تدّعي الدراسة عزل أثره بشكل منفرد.'
            : 'This study evaluates the overall platform. You may optionally explore the Medicines Directory, Myth or Fact, or the Smart Assistant in a new tab; using the AI assistant is not required and the study does not claim to isolate its individual effect.'}
        </p>
        <div className="row wrapRow" style={{ gap: '8px' }}>
          <Link to="/myth" target="_blank" rel="noopener noreferrer" className="btn ghost small">
            💡 {isAr ? 'خرافة أم حقيقة (اختياري)' : 'Myth or Fact (Optional)'}
          </Link>
          <Link
            to="/medicines"
            target="_blank"
            rel="noopener noreferrer"
            className="btn ghost small"
          >
            💊 {isAr ? 'دليل الأدوية (اختياري)' : 'Medicines Directory (Optional)'}
          </Link>
          <Link
            to="/assistant"
            target="_blank"
            rel="noopener noreferrer"
            className="btn ghost small"
          >
            🤖 {isAr ? 'المساعد الذكي (اختياري)' : 'AI Assistant (Optional)'}
          </Link>
        </div>
      </section>

      {/* Mandatory Content Review Self-Confirmation */}
      <section className="rs-card rs-stack">
        <h3 style={{ margin: 0 }}>
          {isAr ? 'تأكيد المشارك لمراجعة المحتوى التعليمي' : 'Participant Confirmation of Content Review'}
        </h3>
        <p className="small muted" style={{ margin: 0 }}>
          {isAr
            ? 'ملاحظة منهجية: يسجّل هذا الإقرار تأكيدك الشخصي بمراجعة الأقسام الستة الأساسية؛ ولا يُعدّ التمرير أو الوقت المستغرق دليلاً مستقلاً على التعلّم، وإنما يُقاس التغيّر المعرفي عبر الاختبار البعدي.'
            : 'Methodological note: This records your self-confirmation of reviewing all 6 required core sections. Scrolling or time spent is never treated as independent proof of learning; knowledge change is measured via the Post-test.'}
        </p>

        <label className={`rs-check-card ${finalConfirmed ? 'checked' : ''}`}>
          <input
            type="checkbox"
            checked={finalConfirmed}
            disabled={!allSectionsMarked || busy}
            onChange={(e) => setFinalConfirmed(e.target.checked)}
          />
          <span>
            {isAr
              ? 'أؤكد أنني راجعتُ الأقسام التعليمية الأساسية الستة لمنصة الوعي بالمضادات الحيوية، وأنا مستعد الآن للانتقال إلى الاختبار البعدي.'
              : 'I confirm that I have reviewed all 6 required core educational sections of the Antibiotic Awareness platform and am ready to proceed to the Post-test.'}
          </span>
        </label>

        {(validationMsg || errorMsg) && (
          <div className="alert" role="alert">
            {(validationMsg ? validationMsg[lang] : '') || errorMsg}
          </div>
        )}

        <button
          type="button"
          className="btn"
          disabled={!allSectionsMarked || !finalConfirmed || busy}
          onClick={handleProceedToPostTest}
          style={{ width: '100%', padding: '14px', fontSize: '1.02rem' }}
        >
          {busy
            ? isAr
              ? 'جارٍ التحقق وتسجيل التأكيد عبر الخادم...'
              : 'Verifying & Recording Confirmation on Server...'
            : isAr
            ? 'تأكيد والانتقال إلى الاختبار البعدي (25 سؤالًا) ←'
            : 'Confirm & Proceed to Post-test (25 Questions) →'}
        </button>
      </section>
    </div>
  );
}
