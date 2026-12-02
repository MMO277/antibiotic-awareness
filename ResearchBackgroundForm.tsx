import { FormEvent, useState } from 'react';
import {
  AGE_GROUP_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  EGYPTIAN_GOVERNORATES,
  GENDER_OPTIONS,
  PREVIOUS_ANTIBIOTIC_USE_OPTIONS,
} from './researchStudyData';
import {
  AgeGroupValue,
  BackgroundInfo,
  BilingualText,
  EducationLevelValue,
  GenderValue,
  PreviousAntibioticUseValue,
  ResearchLang,
} from './researchStudyTypes';

interface ResearchBackgroundFormProps {
  lang: ResearchLang;
  initialValues?: BackgroundInfo;
  busy: boolean;
  errorMsg: string;
  onSubmit: (values: BackgroundInfo) => Promise<void>;
}

export default function ResearchBackgroundForm({
  lang,
  initialValues,
  busy,
  errorMsg,
  onSubmit,
}: ResearchBackgroundFormProps) {
  const isAr = lang === 'ar';

  const [ageGroup, setAgeGroup] = useState<AgeGroupValue | ''>(initialValues?.ageGroup ?? '');
  const [gender, setGender] = useState<GenderValue | ''>(initialValues?.gender ?? '');
  const [educationLevel, setEducationLevel] = useState<EducationLevelValue | ''>(
    initialValues?.educationLevel ?? ''
  );
  const [governorate, setGovernorate] = useState<string>(initialValues?.governorate ?? '');
  const [previousAntibioticUse, setPreviousAntibioticUse] = useState<
    PreviousAntibioticUseValue | ''
  >(initialValues?.previousAntibioticUse ?? '');
  const [validationMsg, setValidationMsg] = useState<BilingualText | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationMsg(null);

    if (!ageGroup || !gender || !educationLevel || !governorate || !previousAntibioticUse) {
      setValidationMsg({
        ar: 'يرجى الإجابة عن جميع الأسئلة الخمسة في الأداة الأولى قبل الانتقال إلى الاختبار القبلي.',
        en: 'Please answer all 5 questions in Tool I before proceeding to the Pre-test.',
      });
      return;
    }

    await onSubmit({
      ageGroup,
      gender,
      educationLevel,
      governorate,
      previousAntibioticUse,
    });
  };

  const completedCount = [
    ageGroup,
    gender,
    educationLevel,
    governorate,
    previousAntibioticUse,
  ].filter(Boolean).length;

  return (
    <form className="rs-card rs-stack" onSubmit={handleSubmit} noValidate>
      <div>
        <span className="badge approved">
          {isAr
            ? `الخطوة 2 من 5 — الأداة الأولى: البيانات الأساسية (${completedCount}/5)`
            : `Step 2 of 5 — Tool I: Background Information (${completedCount}/5)`}
        </span>
        <h2 style={{ marginTop: '8px', marginBottom: '4px' }}>
          {isAr ? 'الأداة الأولى: البيانات الديموغرافية الأساسية' : 'Tool I: Background Information'}
        </h2>
        <p className="small muted" style={{ margin: 0 }}>
          {isAr
            ? 'تُحلَّل هذه المتغيرات بشكل منفصل لأغراض وصف العينة البحثية ولا تدخل ضمن درجة المعرفة. لا يتم جمع أي بيانات تعريفية شخصية.'
            : 'These variables are analyzed separately for demographic description and are not included in your knowledge score. No personally identifiable information is collected.'}
        </p>
      </div>

      {/* Q1: Age Group */}
      <div className="rs-stack" style={{ gap: '6px' }}>
        <label htmlFor="rs-age-group" style={{ fontWeight: 700 }}>
          {isAr ? '1. الفئة العمرية *' : '1. Age *'}
        </label>
        <select
          id="rs-age-group"
          value={ageGroup}
          onChange={(e) => setAgeGroup(e.target.value as AgeGroupValue | '')}
          required
        >
          <option value="">{isAr ? '— اختر الفئة العمرية —' : '— Select age group —'}</option>
          {AGE_GROUP_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label[lang]}
            </option>
          ))}
        </select>
      </div>

      {/* Q2: Gender */}
      <fieldset className="rs-question-card" style={{ padding: '12px 14px' }}>
        <legend className="rs-question-legend" style={{ marginBottom: '8px' }}>
          {isAr ? '2. النوع *' : '2. Gender *'}
        </legend>
        <div className="rs-options-list">
          {GENDER_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`rs-option-label ${gender === opt.value ? 'selected' : ''}`}
            >
              <input
                type="radio"
                name="rs-gender"
                value={opt.value}
                checked={gender === opt.value}
                onChange={() => setGender(opt.value)}
              />
              <span>{opt.label[lang]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Q3: Highest Educational Level */}
      <div className="rs-stack" style={{ gap: '6px' }}>
        <label htmlFor="rs-education" style={{ fontWeight: 700 }}>
          {isAr ? '3. أعلى مستوى تعليمي *' : '3. Highest Educational Level *'}
        </label>
        <select
          id="rs-education"
          value={educationLevel}
          onChange={(e) => setEducationLevel(e.target.value as EducationLevelValue | '')}
          required
        >
          <option value="">
            {isAr ? '— اختر المستوى التعليمي —' : '— Select highest educational level —'}
          </option>
          {EDUCATION_LEVEL_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label[lang]}
            </option>
          ))}
        </select>
      </div>

      {/* Q4: Current Egyptian Governorate (All 27) */}
      <div className="rs-stack" style={{ gap: '6px' }}>
        <label htmlFor="rs-governorate" style={{ fontWeight: 700 }}>
          {isAr ? '4. المحافظة المصرية الحالية *' : '4. Current Egyptian Governorate *'}
        </label>
        <select
          id="rs-governorate"
          value={governorate}
          onChange={(e) => setGovernorate(e.target.value)}
          required
        >
          <option value="">
            {isAr ? '— اختر المحافظة (27 محافظة) —' : '— Select governorate (all 27) —'}
          </option>
          {EGYPTIAN_GOVERNORATES.map((gov) => (
            <option key={gov.value} value={gov.value}>
              {gov.label[lang]}
            </option>
          ))}
        </select>
      </div>

      {/* Q5: Previous Antibiotic Use */}
      <fieldset className="rs-question-card" style={{ padding: '12px 14px' }}>
        <legend className="rs-question-legend" style={{ marginBottom: '8px' }}>
          {isAr ? '5. هل سبق لك استخدام مضاد حيوي من قبل؟ *' : '5. Previous Antibiotic Use *'}
        </legend>
        <div className="rs-options-list">
          {PREVIOUS_ANTIBIOTIC_USE_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`rs-option-label ${previousAntibioticUse === opt.value ? 'selected' : ''}`}
            >
              <input
                type="radio"
                name="rs-prev-abx"
                value={opt.value}
                checked={previousAntibioticUse === opt.value}
                onChange={() => setPreviousAntibioticUse(opt.value)}
              />
              <span>{opt.label[lang]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {(validationMsg || errorMsg) && (
        <div className="alert" role="alert">
          {(validationMsg ? validationMsg[lang] : '') || errorMsg}
        </div>
      )}

      <button
        type="submit"
        className="btn"
        disabled={busy}
        style={{ width: '100%', padding: '13px', fontSize: '1rem' }}
      >
        {busy
          ? isAr
            ? 'جارٍ حفظ البيانات الأساسية...'
            : 'Saving Background Information...'
          : isAr
          ? 'حفظ والانتقال إلى الاختبار القبلي (25 سؤالًا) ←'
          : 'Save & Proceed to Pre-test (25 Questions) →'}
      </button>
    </form>
  );
}
