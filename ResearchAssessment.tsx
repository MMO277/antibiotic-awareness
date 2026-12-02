import { FormEvent, useMemo, useState } from 'react';
import { RESEARCH_QUESTIONS, RESEARCH_SECTIONS } from './researchStudyData';
import {
  AnswerOptionKey,
  AssessmentPhase,
  BilingualText,
  ResearchAnswersMap,
  ResearchLang,
} from './researchStudyTypes';

interface ResearchAssessmentProps {
  lang: ResearchLang;
  phase: AssessmentPhase;
  busy: boolean;
  errorMsg: string;
  onSubmit: (answers: ResearchAnswersMap) => Promise<void>;
}

/**
 * Localized display labels for option badges.
 * Underlying option values submitted to the server remain strictly 'A' | 'B' | 'C' | 'D'
 * so stored responses and scoring are 100% language-independent.
 */
const OPTION_DISPLAY_LABEL: Record<ResearchLang, Record<AnswerOptionKey, string>> = {
  ar: { A: 'أ', B: 'ب', C: 'ج', D: 'د' },
  en: { A: 'A', B: 'B', C: 'C', D: 'D' },
};

/**
 * Tool II: Identical 25-Question Knowledge Questionnaire (Pre-test & Post-test).
 *
 * STRICT METHODOLOGICAL GUARANTEES:
 * - Uses the exact same 25 questions and IDs ('q1'..'q25') in both languages and phases.
 * - NEVER displays correct answers, answer indicators, scores, or explanations.
 * - Switching website language updates all visible text immediately while preserving
 *   all selected answers in state.
 */
export default function ResearchAssessment({
  lang,
  phase,
  busy,
  errorMsg,
  onSubmit,
}: ResearchAssessmentProps) {
  const isAr = lang === 'ar';
  const [answers, setAnswers] = useState<ResearchAnswersMap>({});
  const [missingIds, setMissingIds] = useState<string[]>([]);
  const [validationMsg, setValidationMsg] = useState<BilingualText | null>(null);

  const totalQuestions = RESEARCH_QUESTIONS.length;
  const answeredCount = useMemo(
    () => RESEARCH_QUESTIONS.filter((q) => Boolean(answers[q.id])).length,
    [answers]
  );
  const remainingCount = totalQuestions - answeredCount;
  const progressPct = Math.round((answeredCount / totalQuestions) * 100);

  const handleSelect = (qId: string, optionKey: AnswerOptionKey) => {
    setAnswers((prev) => ({ ...prev, [qId]: optionKey }));
    if (missingIds.includes(qId)) {
      setMissingIds((prev) => prev.filter((id) => id !== qId));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationMsg(null);

    const unanswered = RESEARCH_QUESTIONS.filter((q) => !answers[q.id]).map((q) => q.id);
    if (unanswered.length > 0) {
      setMissingIds(unanswered);
      setValidationMsg({
        ar: `يرجى الإجابة عن جميع الأسئلة الـ ${totalQuestions} قبل الإرسال. لا يزال هناك ${unanswered.length} سؤال بدون إجابة.`,
        en: `Please answer all ${totalQuestions} questions before submitting. ${unanswered.length} question(s) still require an answer.`,
      });
      const firstEl = document.getElementById(`rs-question-${unanswered[0]}`);
      if (firstEl) {
        firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    setMissingIds([]);
    await onSubmit(answers);
  };

  const stepBadge =
    phase === 'pre'
      ? isAr
        ? 'الخطوة 3 من 5 — الأداة الثانية: الاختبار القبلي'
        : 'Step 3 of 5 — Tool II: Pre-test Knowledge Questionnaire'
      : isAr
      ? 'الخطوة 5 من 5 — الأداة الثانية: الاختبار البعدي'
      : 'Step 5 of 5 — Tool II: Post-test Knowledge Questionnaire';

  const activeValidation = validationMsg ? validationMsg[lang] : '';

  return (
    <form className="rs-stack" onSubmit={handleSubmit} noValidate>
      <div className="rs-card rs-stack" style={{ gap: '8px' }}>
        <span className="badge approved" style={{ width: 'fit-content' }}>
          {stepBadge}
        </span>
        <h2 style={{ margin: 0 }}>
          {phase === 'pre'
            ? isAr
              ? 'الاختبار القبلي لقياس المعرفة (25 سؤالًا)'
              : 'Pre-test Knowledge Assessment (25 Questions)'
            : isAr
            ? 'الاختبار البعدي لقياس المعرفة (25 سؤالًا)'
            : 'Post-test Knowledge Assessment (25 Questions)'}
        </h2>
        <p className="small muted" style={{ margin: 0 }}>
          {phase === 'pre'
            ? isAr
              ? 'اختر إجابة واحدة فقط لكل سؤال. إذا لم تكن متأكدًا، اختر «لا أعرف». لن تظهر الإجابات الصحيحة بعد الإرسال حفاظًا على دقة البحث العلمي.'
              : 'Select one answer for each question. If you are unsure, select "I don\'t know". Correct answers and explanations are not displayed after submission to preserve study validity.'
            : isAr
            ? 'أجب عن الأسئلة الـ 25 التالية بعد مراجعتك للمحتوى التوعوي بالمنصة. اختر إجابة واحدة فقط لكل سؤال.'
            : 'Please answer the following 25 questions after reviewing the platform educational content. Select one answer per question.'}
        </p>
      </div>

      {/* Sticky Progress Indicator */}
      <div className="rs-sticky-progress" aria-live="polite">
        <div className="rs-actions-row" style={{ gap: '8px' }}>
          <strong style={{ fontSize: '0.9rem' }}>
            {isAr
              ? `تمت الإجابة: ${answeredCount} من ${totalQuestions}`
              : `Answered: ${answeredCount} of ${totalQuestions}`}
          </strong>
          <span className="small muted">
            {remainingCount === 0
              ? isAr
                ? '✓ جميع الأسئلة مكتملة وجاهزة للإرسال'
                : '✓ All questions answered — ready to submit'
              : isAr
              ? `المتبقي: ${remainingCount} سؤال`
              : `Remaining: ${remainingCount}`}
          </span>
        </div>
        <div
          className="rs-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPct}
          aria-label={isAr ? 'تقدم الاختبار' : 'Assessment progress'}
        >
          <div className="rs-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Grouped Sections A–D */}
      {RESEARCH_SECTIONS.map((section) => {
        const sectionQuestions = RESEARCH_QUESTIONS.filter((q) => q.section === section.id);
        return (
          <div key={section.id} className="rs-stack" style={{ gap: '12px' }}>
            <div className="rs-section-header">{section.title[lang]}</div>
            {sectionQuestions.map((q) => {
              const selectedKey = answers[q.id];
              const isMissing = missingIds.includes(q.id);
              return (
                <fieldset
                  key={q.id}
                  id={`rs-question-${q.id}`}
                  className={`rs-question-card ${selectedKey ? 'answered' : ''} ${
                    isMissing ? 'missing' : ''
                  }`}
                >
                  <legend className="rs-question-legend">
                    {q.number}. {q.prompt[lang]}
                  </legend>
                  <div className="rs-options-list" role="radiogroup">
                    {q.options.map((opt) => {
                      const checked = selectedKey === opt.key;
                      return (
                        <label
                          key={opt.key}
                          className={`rs-option-label ${checked ? 'selected' : ''}`}
                        >
                          <input
                            type="radio"
                            name={`rs-${phase}-${q.id}`}
                            value={opt.key}
                            checked={checked}
                            onChange={() => handleSelect(q.id, opt.key)}
                            disabled={busy}
                          />
                          <span className="rs-option-key" aria-hidden="true">
                            {OPTION_DISPLAY_LABEL[lang][opt.key]}
                          </span>
                          <span>{opt.text[lang]}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>
        );
      })}

      {(activeValidation || errorMsg) && (
        <div className="alert" role="alert">
          {activeValidation || errorMsg}
        </div>
      )}

      <div className="rs-card rs-stack" style={{ gap: '10px' }}>
        <p className="small muted" style={{ margin: 0 }}>
          {phase === 'pre'
            ? isAr
              ? 'بعد إرسال الاختبار القبلي سيتم حفظ إجاباتك ولن يمكن تعديلها، وستنتقل مباشرة إلى مراجعة المحتوى التعليمي الأساسي للمنصة.'
              : 'Once submitted, your Pre-test responses are saved and locked, and you will proceed to the structured educational content review.'
            : isAr
            ? 'بعد إرسال الاختبار البعدي تكتمل مشاركتك البحثية ويتم ربط إجاباتك تلقائيًا برمزك المجهول.'
            : 'Once submitted, your research participation is complete and linked automatically via your anonymous participant code.'}
        </p>
        <button
          type="submit"
          className="btn"
          disabled={busy}
          style={{ width: '100%', padding: '14px', fontSize: '1.02rem' }}
        >
          {busy
            ? isAr
              ? 'جارٍ حفظ الإجابات بأمان...'
              : 'Saving Responses Securely...'
            : phase === 'pre'
            ? isAr
              ? `إرسال الاختبار القبلي (${answeredCount}/${totalQuestions})`
              : `Submit Pre-test (${answeredCount}/${totalQuestions})`
            : isAr
            ? `إرسال الاختبار البعدي وإنهاء الدراسة (${answeredCount}/${totalQuestions})`
            : `Submit Post-test & Finish Study (${answeredCount}/${totalQuestions})`}
        </button>
      </div>
    </form>
  );
}
