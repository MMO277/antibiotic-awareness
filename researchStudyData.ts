/**
 * Independent Research Study Module — Bilingual Data (Arabic & English)
 *
 * Contains:
 * - Approved study metadata & default test-mode configuration
 * - Tool I: Background Information (5 questions, including all 27 Egyptian governorates)
 * - Tool II: 25-Question Knowledge Questionnaire (Sections A–D, NO answer keys exposed here)
 * - Structured Core Educational Content Review mapped directly from existing Learn.tsx STEPS
 */

import { STEPS, Step } from './contentData';
import {
  AgeGroupValue,
  BackgroundOption,
  EducationLevelValue,
  GenderValue,
  PreviousAntibioticUseValue,
  ResearchQuestion,
  ResearchSectionMeta,
  ResearchStudyConfig,
} from './researchStudyTypes';

export const ACTIVE_STUDY_ID = 'delta-nursing-amr-2026';

export const RESEARCH_STUDY_META = {
  studyId: ACTIVE_STUDY_ID,
  provisionalTargetSample: 200,
  totalQuestions: 25,
  estimatedMinutes: '15–20',
  title: {
    ar: 'أثر استخدام منصة «الوعي بالمضادات الحيوية» الإلكترونية على المعرفة العامة بالاستخدام الرشيد للمضادات الحيوية ومقاومة مضادات الميكروبات لدى البالغين المصريين: دراسة قبلية–بعدية لمجموعة واحدة',
    en: 'Effect of Using the Antibiotic Awareness Web Platform on Public Knowledge of Appropriate Antibiotic Use and Antimicrobial Resistance Among Egyptian Adults: A One-Group Pre-test–Post-test Study',
  },
  institution: {
    ar: 'جامعة الدلتا للعلوم والتكنولوجيا — كلية التمريض',
    en: 'Delta University for Science and Technology — Faculty of Nursing',
  },
  supervisor: {
    ar: 'تحت إشراف: د. منار مجدي',
    en: 'Supervised by: Dr. Manar Magdy',
  },
  design: {
    ar: 'دراسة كمية شبه تجريبية لمجموعة واحدة (اختبار قبلي – محتوى تعليمي – اختبار بعدي)',
    en: 'Quantitative, one-group quasi-experimental design (Pre-test – Educational Platform Review – Post-test)',
  },
} as const;

/**
 * Default configuration remains strictly in TEST MODE until institutional
 * ethics approval is formally obtained and recorded by an authorized administrator.
 */
export const DEFAULT_STUDY_CONFIG: ResearchStudyConfig = {
  studyId: ACTIVE_STUDY_ID,
  status: 'test_mode',
  ethicsApprovalStatus: 'pending_approval',
  ethicsApprovalRef: '',
  provisionalTargetSample: 200,
  officialContactInfo: '',
};

// ─────────────────────────────────────────────────────────────────────────────
// TOOL I: BACKGROUND INFORMATION (5 Questions — Analyzed Separately from Score)
// ─────────────────────────────────────────────────────────────────────────────

export const AGE_GROUP_OPTIONS: BackgroundOption<AgeGroupValue>[] = [
  { value: '18-24', label: { ar: '18–24 سنة', en: '18–24 years' } },
  { value: '25-34', label: { ar: '25–34 سنة', en: '25–34 years' } },
  { value: '35-44', label: { ar: '35–44 سنة', en: '35–44 years' } },
  { value: '45-54', label: { ar: '45–54 سنة', en: '45–54 years' } },
  { value: '55+', label: { ar: '55 سنة فأكثر', en: '55 years or older' } },
];

export const GENDER_OPTIONS: BackgroundOption<GenderValue>[] = [
  { value: 'male', label: { ar: 'ذكر', en: 'Male' } },
  { value: 'female', label: { ar: 'أنثى', en: 'Female' } },
  { value: 'prefer_not_to_say', label: { ar: 'أفضّل عدم الإفصاح', en: 'Prefer not to say' } },
];

export const EDUCATION_LEVEL_OPTIONS: BackgroundOption<EducationLevelValue>[] = [
  { value: 'no_formal', label: { ar: 'بدون تعليم رسمي', en: 'No formal education' } },
  { value: 'primary', label: { ar: 'تعليم ابتدائي', en: 'Primary education' } },
  { value: 'preparatory', label: { ar: 'تعليم إعدادي', en: 'Preparatory education' } },
  { value: 'secondary', label: { ar: 'تعليم ثانوي', en: 'Secondary education' } },
  { value: 'university', label: { ar: 'تعليم جامعي', en: 'University education' } },
  { value: 'postgraduate', label: { ar: 'دراسات عليا', en: 'Postgraduate education' } },
];

/** All 27 Egyptian Governorates */
export const EGYPTIAN_GOVERNORATES: BackgroundOption[] = [
  { value: 'cairo', label: { ar: 'القاهرة', en: 'Cairo' } },
  { value: 'giza', label: { ar: 'الجيزة', en: 'Giza' } },
  { value: 'alexandria', label: { ar: 'الإسكندرية', en: 'Alexandria' } },
  { value: 'dakahlia', label: { ar: 'الدقهلية', en: 'Dakahlia' } },
  { value: 'red_sea', label: { ar: 'البحر الأحمر', en: 'Red Sea' } },
  { value: 'beheira', label: { ar: 'البحيرة', en: 'Beheira' } },
  { value: 'faiyum', label: { ar: 'الفيوم', en: 'Faiyum' } },
  { value: 'gharbia', label: { ar: 'الغربية', en: 'Gharbia' } },
  { value: 'ismailia', label: { ar: 'الإسماعيلية', en: 'Ismailia' } },
  { value: 'monufia', label: { ar: 'المنوفية', en: 'Monufia' } },
  { value: 'minya', label: { ar: 'المنيا', en: 'Minya' } },
  { value: 'qalyubia', label: { ar: 'القليوبية', en: 'Qalyubia' } },
  { value: 'new_valley', label: { ar: 'الوادي الجديد', en: 'New Valley' } },
  { value: 'suez', label: { ar: 'السويس', en: 'Suez' } },
  { value: 'aswan', label: { ar: 'أسوان', en: 'Aswan' } },
  { value: 'asyut', label: { ar: 'أسيوط', en: 'Asyut' } },
  { value: 'beni_suef', label: { ar: 'بني سويف', en: 'Beni Suef' } },
  { value: 'port_said', label: { ar: 'بورسعيد', en: 'Port Said' } },
  { value: 'damietta', label: { ar: 'دمياط', en: 'Damietta' } },
  { value: 'sharqia', label: { ar: 'الشرقية', en: 'Sharqia' } },
  { value: 'south_sinai', label: { ar: 'جنوب سيناء', en: 'South Sinai' } },
  { value: 'kafr_el_sheikh', label: { ar: 'كفر الشيخ', en: 'Kafr El Sheikh' } },
  { value: 'matrouh', label: { ar: 'مطروح', en: 'Matrouh' } },
  { value: 'luxor', label: { ar: 'الأقصر', en: 'Luxor' } },
  { value: 'qena', label: { ar: 'قنا', en: 'Qena' } },
  { value: 'north_sinai', label: { ar: 'شمال سيناء', en: 'North Sinai' } },
  { value: 'sohag', label: { ar: 'سوهاج', en: 'Sohag' } },
];

export const PREVIOUS_ANTIBIOTIC_USE_OPTIONS: BackgroundOption<PreviousAntibioticUseValue>[] = [
  { value: 'yes', label: { ar: 'نعم', en: 'Yes' } },
  { value: 'no', label: { ar: 'لا', en: 'No' } },
  { value: 'not_sure', label: { ar: 'غير متأكد', en: 'Not sure' } },
];

// ─────────────────────────────────────────────────────────────────────────────
// TOOL II: 25-QUESTION KNOWLEDGE QUESTIONNAIRE (IDENTICAL FOR PRE & POST-TEST)
// Answer keys are intentionally excluded from this client-facing data module.
// ─────────────────────────────────────────────────────────────────────────────

export const RESEARCH_SECTIONS: ResearchSectionMeta[] = [
  {
    id: 'A',
    title: {
      ar: 'القسم أ: الاستخدام المناسب للمضادات الحيوية',
      en: 'Section A: Appropriate Antibiotic Use',
    },
    questionNumbers: [1, 2, 3, 4, 5, 6],
  },
  {
    id: 'B',
    title: {
      ar: 'القسم ب: الأشكال الشائعة لسوء استخدام المضادات الحيوية',
      en: 'Section B: Common Forms of Antibiotic Misuse',
    },
    questionNumbers: [7, 8, 9, 10, 11, 12],
  },
  {
    id: 'C',
    title: {
      ar: 'القسم ج: آليات وعواقب مقاومة مضادات الميكروبات',
      en: 'Section C: Mechanisms and Consequences of Antimicrobial Resistance',
    },
    questionNumbers: [13, 14, 15, 16, 17, 18, 19],
  },
  {
    id: 'D',
    title: {
      ar: 'القسم د: مواقف عملية لاتخاذ القرار',
      en: 'Section D: Relevant Decision-Making Situations',
    },
    questionNumbers: [20, 21, 22, 23, 24, 25],
  },
];

const DONT_KNOW_OPTION = {
  key: 'D' as const,
  text: { ar: 'لا أعرف', en: "I don't know" },
};

export const RESEARCH_QUESTIONS: ResearchQuestion[] = [
  // ── SECTION A: APPROPRIATE ANTIBIOTIC USE ──
  {
    id: 'q1',
    number: 1,
    section: 'A',
    prompt: {
      ar: 'ما الاستخدام الأساسي للمضادات الحيوية؟',
      en: 'What are antibiotics mainly used to treat?',
    },
    options: [
      { key: 'A', text: { ar: 'العدوى الفيروسية', en: 'Viral infections' } },
      { key: 'B', text: { ar: 'العدوى البكتيرية', en: 'Bacterial infections' } },
      { key: 'C', text: { ar: 'جميع أنواع العدوى', en: 'All types of infections' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q2',
    number: 2,
    section: 'A',
    prompt: {
      ar: 'هل يمكن للمضادات الحيوية علاج نزلات البرد العادية؟',
      en: 'Can antibiotics treat the common cold?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم، دائمًا', en: 'Yes, always' } },
      { key: 'B', text: { ar: 'نعم، إذا كانت الأعراض شديدة', en: 'Yes, if symptoms are severe' } },
      {
        key: 'C',
        text: {
          ar: 'لا، لأن نزلات البرد عادةً تسببها الفيروسات',
          en: 'No, because the common cold is usually caused by viruses',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q3',
    number: 3,
    section: 'A',
    prompt: {
      ar: 'أي من الحالات التالية يسببها عادةً فيروس ولا تحتاج إلى مضاد حيوي؟',
      en: 'Which of the following is usually caused by a virus and does not require antibiotics?',
    },
    options: [
      { key: 'A', text: { ar: 'الإنفلونزا', en: 'Influenza (flu)' } },
      { key: 'B', text: { ar: 'التهاب المسالك البولية البكتيري', en: 'Bacterial urinary tract infection' } },
      { key: 'C', text: { ar: 'العدوى الجلدية البكتيرية', en: 'Bacterial skin infection' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q4',
    number: 4,
    section: 'A',
    prompt: {
      ar: 'هل يمكن استخدام المضادات الحيوية لعلاج الألم أو خفض الحرارة بشكل مباشر؟',
      en: 'Can antibiotics be used to treat pain or reduce fever directly?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      {
        key: 'B',
        text: {
          ar: 'لا، المضادات الحيوية ليست مسكنات للألم أو خافضات للحرارة',
          en: 'No, antibiotics are not painkillers or fever reducers',
        },
      },
      { key: 'C', text: { ar: 'للبالغين فقط', en: 'Only in adults' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q5',
    number: 5,
    section: 'A',
    prompt: {
      ar: 'متى ينبغي للشخص استخدام المضاد الحيوي؟',
      en: 'When should a person use an antibiotic?',
    },
    options: [
      { key: 'A', text: { ar: 'عند الإصابة بأي ارتفاع في درجة الحرارة', en: 'Whenever they have a fever' } },
      { key: 'B', text: { ar: 'عند الإصابة بالتهاب الحلق', en: 'Whenever they have a sore throat' } },
      {
        key: 'C',
        text: {
          ar: 'عندما يصفه أو يوصي به مختص رعاية صحية مناسب',
          en: 'When it is prescribed or recommended by an appropriate healthcare professional',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q6',
    number: 6,
    section: 'A',
    prompt: {
      ar: 'كيف ينبغي للشخص تناول المضاد الحيوي الموصوف له؟',
      en: 'How should a person take a prescribed antibiotic?',
    },
    options: [
      {
        key: 'A',
        text: {
          ar: 'وفقًا للجرعة والمواعيد المحددة',
          en: 'According to the prescribed dose and schedule',
        },
      },
      { key: 'B', text: { ar: 'فقط عندما تصبح الأعراض شديدة', en: 'Only when symptoms become severe' } },
      {
        key: 'C',
        text: {
          ar: 'كلما تذكره دون الالتزام بالمواعيد',
          en: 'Whenever they remember, regardless of the schedule',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },

  // ── SECTION B: COMMON FORMS OF ANTIBIOTIC MISUSE ──
  {
    id: 'q7',
    number: 7,
    section: 'B',
    prompt: {
      ar: 'هل من المناسب تناول مضاد حيوي موصوف لشخص آخر إذا كانت لديك أعراض مشابهة؟',
      en: 'Is it appropriate to take antibiotics prescribed for another person if you have similar symptoms?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      { key: 'C', text: { ar: 'فقط إذا كانت الأعراض شديدة', en: 'Only if the symptoms are severe' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q8',
    number: 8,
    section: 'B',
    prompt: {
      ar: 'هل من المناسب استخدام مضاد حيوي متبقٍ من مرض سابق دون استشارة مختص رعاية صحية؟',
      en: 'Is it appropriate to use leftover antibiotics from a previous illness without consulting a healthcare professional?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      { key: 'C', text: { ar: 'فقط إذا كان فعالًا في المرة السابقة', en: 'Only if it worked before' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q9',
    number: 9,
    section: 'B',
    prompt: {
      ar: 'ماذا ينبغي أن يفعل الشخص إذا بدأ يشعر بالتحسن أثناء تناول المضاد الحيوي الموصوف؟',
      en: 'What should a person do if they start feeling better while taking a prescribed antibiotic?',
    },
    options: [
      { key: 'A', text: { ar: 'يتوقف عن تناوله فورًا', en: 'Stop taking it immediately' } },
      { key: 'B', text: { ar: 'يضاعف الجرعة التالية', en: 'Double the next dose' } },
      {
        key: 'C',
        text: {
          ar: 'يلتزم بالتعليمات الموصوفة ويستشير مختصًا قبل تغيير العلاج',
          en: 'Follow the prescribed instructions and consult a healthcare professional before changing the treatment',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q10',
    number: 10,
    section: 'B',
    prompt: {
      ar: 'هل يمكن أن يؤدي تناول جرعة أكبر من الجرعة الموصوفة إلى تحسين العلاج؟',
      en: 'Can taking an antibiotic in a larger dose than prescribed improve treatment?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      {
        key: 'B',
        text: {
          ar: 'لا، فقد يزيد الآثار الجانبية والأضرار',
          en: 'No, it may increase side effects and harm',
        },
      },
      { key: 'C', text: { ar: 'نعم، إذا كانت العدوى شديدة', en: 'Yes, if the infection is severe' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q11',
    number: 11,
    section: 'B',
    prompt: {
      ar: 'ماذا ينبغي أن يفعل الشخص إذا ظهرت عليه آثار جانبية مقلقة أثناء تناول المضاد الحيوي؟',
      en: 'What should a person do if they develop a concerning side effect while taking an antibiotic?',
    },
    options: [
      { key: 'A', text: { ar: 'يتجاهل الأثر الجانبي', en: 'Ignore the side effect' } },
      { key: 'B', text: { ar: 'يزيد الجرعة', en: 'Increase the dose' } },
      {
        key: 'C',
        text: {
          ar: 'يتواصل مع مختص رعاية صحية للحصول على المشورة',
          en: 'Contact a healthcare professional for advice',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q12',
    number: 12,
    section: 'B',
    prompt: {
      ar: 'هل من الآمن شراء واستخدام المضادات الحيوية دون وصفة مناسبة أو تقييم من مختص؟',
      en: 'Is it safe to buy and use antibiotics without an appropriate prescription or professional assessment?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      { key: 'C', text: { ar: 'فقط في حالات العدوى الشائعة', en: 'Only for common infections' } },
      DONT_KNOW_OPTION,
    ],
  },

  // ── SECTION C: MECHANISMS AND CONSEQUENCES OF ANTIMICROBIAL RESISTANCE ──
  {
    id: 'q13',
    number: 13,
    section: 'C',
    prompt: {
      ar: 'ماذا تعني مقاومة المضادات الحيوية؟',
      en: 'What does antibiotic resistance mean?',
    },
    options: [
      {
        key: 'A',
        text: {
          ar: 'يصبح جسم الإنسان مقاومًا للمضادات الحيوية',
          en: 'The human body becomes resistant to antibiotics',
        },
      },
      {
        key: 'B',
        text: {
          ar: 'تطور البكتيريا قدرة على البقاء أو النمو رغم المضادات التي كانت تقتلها أو توقف نموها',
          en: 'Bacteria develop the ability to survive or grow despite antibiotics that previously killed them or stopped their growth',
        },
      },
      {
        key: 'C',
        text: {
          ar: 'تصبح المضادات الحيوية أقوى بمرور الوقت',
          en: 'Antibiotics become stronger over time',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q14',
    number: 14,
    section: 'C',
    prompt: {
      ar: 'هل يمكن أن يساهم الاستخدام غير الضروري للمضادات الحيوية في ظهور مقاومة المضادات؟',
      en: 'Can the unnecessary use of antibiotics contribute to antibiotic resistance?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      { key: 'C', text: { ar: 'فقط لدى كبار السن', en: 'Only in older adults' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q15',
    number: 15,
    section: 'C',
    prompt: {
      ar: 'هل يمكن أن تنتقل البكتيريا المقاومة للمضادات الحيوية من شخص إلى آخر؟',
      en: 'Can antibiotic-resistant bacteria spread from one person to another?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      {
        key: 'C',
        text: {
          ar: 'فقط عن طريق ملامسة الدم مباشرة',
          en: 'Only through direct blood contact',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q16',
    number: 16,
    section: 'C',
    prompt: {
      ar: 'هل يمكن أن تجعل مقاومة المضادات الحيوية علاج العدوى البكتيرية أكثر صعوبة؟',
      en: 'Can antibiotic resistance make bacterial infections more difficult to treat?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      {
        key: 'C',
        text: {
          ar: 'تجعل جميع أنواع العدوى أسهل في العلاج',
          en: 'It makes all infections easier to treat',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q17',
    number: 17,
    section: 'C',
    prompt: {
      ar: 'هل يمكن أن تؤثر مقاومة المضادات الحيوية على أشخاص لم يتناولوا المضادات الحيوية من قبل؟',
      en: 'Can antibiotic resistance affect people who have never taken antibiotics themselves?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      {
        key: 'C',
        text: {
          ar: 'فقط الأشخاص المصابون بأمراض مزمنة',
          en: 'Only people with chronic diseases',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q18',
    number: 18,
    section: 'C',
    prompt: {
      ar: 'هل يمكن أن تجعل مقاومة مضادات الميكروبات الإجراءات الطبية مثل العمليات الجراحية وعلاج السرطان أكثر خطورة؟',
      en: 'Can antibiotic resistance make medical procedures such as surgery and cancer treatment more dangerous?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      {
        key: 'C',
        text: {
          ar: 'فقط الإجراءات الطبية البسيطة',
          en: 'Only minor medical procedures',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q19',
    number: 19,
    section: 'C',
    prompt: {
      ar: 'هل يمكن أن يساهم استخدام المضادات الحيوية في الحيوانات والزراعة في مقاومة مضادات الميكروبات التي تؤثر على البشر؟',
      en: 'Can the use of antibiotics in animals and agriculture contribute to antimicrobial resistance that affects humans?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم', en: 'Yes' } },
      { key: 'B', text: { ar: 'لا', en: 'No' } },
      {
        key: 'C',
        text: {
          ar: 'فقط عند استخدام المضادات لدى البشر',
          en: 'Only when antibiotics are used in humans',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },

  // ── SECTION D: RELEVANT DECISION-MAKING SITUATIONS ──
  {
    id: 'q20',
    number: 20,
    section: 'D',
    prompt: {
      ar: 'شخص يعاني من نزلة برد مصحوبة برشح وسعال. ما التصرف الأنسب فيما يتعلق بالمضادات الحيوية؟',
      en: 'A person has a common cold with a runny nose and cough. What is the most appropriate action regarding antibiotics?',
    },
    options: [
      { key: 'A', text: { ar: 'يبدأ المضاد الحيوي فورًا', en: 'Start antibiotics immediately' } },
      { key: 'B', text: { ar: 'يتناول مضادًا حيويًا متبقيًا من مرض سابق', en: 'Take leftover antibiotics' } },
      {
        key: 'C',
        text: {
          ar: 'يطلب المشورة الطبية المناسبة ويتجنب المضادات ما لم تكن ضرورية',
          en: 'Seek appropriate medical advice and avoid antibiotics unless they are indicated',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q21',
    number: 21,
    section: 'D',
    prompt: {
      ar: 'نسي شخص تناول جرعة من المضاد الحيوي الموصوف له. ماذا ينبغي أن يفعل؟',
      en: 'A person forgets to take a dose of their prescribed antibiotic. What should they do?',
    },
    options: [
      { key: 'A', text: { ar: 'يتناول ضعف الجرعة التالية', en: 'Take double the next dose' } },
      {
        key: 'B',
        text: {
          ar: 'يتبع تعليمات الدواء أو يستشير الصيدلي أو الطبيب',
          en: 'Follow the medicine instructions or ask a pharmacist or doctor for advice',
        },
      },
      { key: 'C', text: { ar: 'يوقف العلاج بالكامل', en: 'Stop the entire treatment' } },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q22',
    number: 22,
    section: 'D',
    prompt: {
      ar: 'ظهرت على شخص أعراض طفح جلدي وصعوبة في التنفس بعد تناول مضاد حيوي. ماذا ينبغي أن يفعل؟',
      en: 'A person develops a skin rash and difficulty breathing after taking an antibiotic. What should they do?',
    },
    options: [
      { key: 'A', text: { ar: 'يستمر في تناول المضاد الحيوي', en: 'Continue taking the antibiotic' } },
      {
        key: 'B',
        text: {
          ar: 'يتناول جرعة أخرى لاختبار رد الفعل',
          en: 'Take another dose to check the reaction',
        },
      },
      {
        key: 'C',
        text: {
          ar: 'يطلب الرعاية الطبية الطارئة فورًا',
          en: 'Seek emergency medical care immediately',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q23',
    number: 23,
    section: 'D',
    prompt: {
      ar: 'لدى شخص مضادات حيوية متبقية بعد انتهاء العلاج الموصوف. ما التصرف الأنسب؟',
      en: 'A person has leftover antibiotics after completing the prescribed treatment. What is the most appropriate action?',
    },
    options: [
      { key: 'A', text: { ar: 'يحتفظ بها للمرض القادم', en: 'Keep them for the next illness' } },
      { key: 'B', text: { ar: 'يعطيها لأحد أفراد الأسرة', en: 'Give them to a family member' } },
      {
        key: 'C',
        text: {
          ar: 'يستشير الصيدلي بشأن التخلص الآمن منها',
          en: 'Ask a pharmacist about safe disposal',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q24',
    number: 24,
    section: 'D',
    prompt: {
      ar: 'شخص يعاني من ارتفاع درجة الحرارة ويعتقد أن المضادات الحيوية ضرورية دائمًا. هل هذا الاعتقاد صحيح؟',
      en: 'A person has a fever and believes antibiotics are always necessary. Is this belief correct?',
    },
    options: [
      {
        key: 'A',
        text: {
          ar: 'نعم، كل ارتفاع في الحرارة يحتاج إلى مضاد حيوي',
          en: 'Yes, every fever requires antibiotics',
        },
      },
      {
        key: 'B',
        text: {
          ar: 'لا، فالحمى لها أسباب مختلفة والمضادات الحيوية ليست ضرورية دائمًا',
          en: 'No, fever can have different causes, and antibiotics are not always needed',
        },
      },
      {
        key: 'C',
        text: {
          ar: 'نعم، إذا استمرت الحرارة يومًا واحدًا',
          en: 'Yes, if the fever lasts one day',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
  {
    id: 'q25',
    number: 25,
    section: 'D',
    prompt: {
      ar: 'يعاني شخص من أعراض تشبه عدوى بكتيرية أصيب بها سابقًا. هل ينبغي له تلقائيًا استخدام نفس المضاد الحيوي الذي وُصف له من قبل؟',
      en: 'A person has symptoms similar to a previous bacterial infection. Should they automatically use the same antibiotic that was prescribed before?',
    },
    options: [
      { key: 'A', text: { ar: 'نعم، لأنه كان فعالًا سابقًا', en: 'Yes, because it worked previously' } },
      { key: 'B', text: { ar: 'نعم، ولكن بجرعة أعلى', en: 'Yes, but at a higher dose' } },
      {
        key: 'C',
        text: {
          ar: 'لا، يجب أن يخضع لتقييم طبي مناسب قبل استخدام أي مضاد حيوي',
          en: 'No, they should seek an appropriate medical assessment before using an antibiotic',
        },
      },
      DONT_KNOW_OPTION,
    ],
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// STRUCTURED CORE EDUCATIONAL CONTENT (Mapped directly from Learn.tsx STEPS)
// ─────────────────────────────────────────────────────────────────────────────

export interface CoreEducationalSection {
  id: string;
  order: number;
  title: { ar: string; en: string };
  paragraphs: { ar: string[]; en: string[] };
  sources: Step['sources'];
}

/**
 * Reuses the authentic 6 core educational sections from contentData.ts (Learn.tsx)
 * in a clean, distraction-free reading sequence without mixing in Learn's quiz modals.
 */
export const CORE_EDUCATIONAL_SECTIONS: CoreEducationalSection[] = STEPS.map((step, index) => ({
  id: step.id,
  order: index + 1,
  title: {
    ar: step.title.ar,
    en: step.title.en,
  },
  paragraphs: {
    ar: step.body.ar.split('\n\n').filter(Boolean),
    en: step.body.en.split('\n\n').filter(Boolean),
  },
  sources: step.sources,
}));

export function getGovernorateLabel(value: string, lang: 'ar' | 'en'): string {
  const found = EGYPTIAN_GOVERNORATES.find((g) => g.value === value);
  return found ? found.label[lang] : value;
}

export function getOptionLabel<T extends string>(
  options: BackgroundOption<T>[],
  value: string,
  lang: 'ar' | 'en'
): string {
  const found = options.find((o) => o.value === value);
  return found ? found.label[lang] : value;
}
