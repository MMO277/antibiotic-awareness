/**
 * Independent Research Study Module — TypeScript Types
 *
 * Study: Effect of Using the Antibiotic Awareness Web Platform on Public Knowledge
 * of Appropriate Antibiotic Use and Antimicrobial Resistance Among Egyptian Adults:
 * A One-Group Pre-test–Post-test Study.
 *
 * Institution: Delta University for Science and Technology, Faculty of Nursing
 * Supervisor: Dr. Manar Magdy
 */

export type ResearchLang = 'ar' | 'en';

export type StudyStatus = 'test_mode' | 'active' | 'paused' | 'closed';

export type EthicsApprovalStatus = 'pending_approval' | 'approved';

export type ParticipantStage =
  | 'consent'
  | 'background'
  | 'pre_test'
  | 'content_review'
  | 'post_test'
  | 'completed';

export type AssessmentPhase = 'pre' | 'post';

export type AnswerOptionKey = 'A' | 'B' | 'C' | 'D';

export type QuestionSectionId = 'A' | 'B' | 'C' | 'D';

export interface BilingualText {
  ar: string;
  en: string;
}

export interface ResearchStudyConfig {
  studyId: string;
  status: StudyStatus;
  ethicsApprovalStatus: EthicsApprovalStatus;
  /** Must remain empty until official institutional ethics approval is obtained. */
  ethicsApprovalRef: string;
  /** Provisional target sample size until confirmed by power analysis & supervisor approval. */
  provisionalTargetSample: number;
  /** Optional official supervisor/team contact info, left blank unless configured by authorized admin. */
  officialContactInfo: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type AgeGroupValue = '18-24' | '25-34' | '35-44' | '45-54' | '55+';
export type GenderValue = 'male' | 'female' | 'prefer_not_to_say';
export type EducationLevelValue =
  | 'no_formal'
  | 'primary'
  | 'preparatory'
  | 'secondary'
  | 'university'
  | 'postgraduate';
export type PreviousAntibioticUseValue = 'yes' | 'no' | 'not_sure';

export interface BackgroundInfo {
  ageGroup: AgeGroupValue;
  gender: GenderValue;
  educationLevel: EducationLevelValue;
  governorate: string;
  previousAntibioticUse: PreviousAntibioticUseValue;
}

export interface BackgroundOption<T extends string = string> {
  value: T;
  label: BilingualText;
}

export interface ResearchQuestionOption {
  key: AnswerOptionKey;
  text: BilingualText;
}

/**
 * Public participant-facing question model.
 * Intentionally omits the answer key so correct answers are never exposed in client code.
 */
export interface ResearchQuestion {
  id: string; // 'q1' .. 'q25'
  number: number; // 1 .. 25
  section: QuestionSectionId;
  prompt: BilingualText;
  options: [
    ResearchQuestionOption,
    ResearchQuestionOption,
    ResearchQuestionOption,
    ResearchQuestionOption
  ];
}

export interface ResearchSectionMeta {
  id: QuestionSectionId;
  title: BilingualText;
  questionNumbers: number[];
}

export interface ContentReviewRecord {
  participantCode: string;
  sectionsCompleted: string[];
  totalCoreSections: number;
  /** Server-verified flag confirming all 6 exact required section IDs were submitted. */
  allRequiredSectionsConfirmed?: boolean;
  /** Explicitly distinguishes participant self-confirmation from independently verified learning. */
  reviewConfirmationType?: 'participant_self_confirmation';
  confirmed: boolean;
  confirmedAt: string; // ISO-8601 timestamp
}

export type ResearchAnswersMap = Record<string, AnswerOptionKey>;

export interface ResearchParticipantRecord {
  participantCode: string;
  studyId: string;
  stage: ParticipantStage;
  languageUsed: ResearchLang;
  consentAccepted: boolean;
  ageConfirmed18Plus: boolean;
  egyptianCommunityConfirmed: boolean;
  consentTimestamp: string;
  background?: BackgroundInfo;
  backgroundSubmittedAt?: string;
  preTestSubmitted: boolean;
  preTestResponseId?: string;
  preTestSubmittedAt?: string;
  contentReview?: ContentReviewRecord;
  postTestSubmitted: boolean;
  postTestResponseId?: string;
  postTestSubmittedAt?: string;
  /** True if collected while study is in test_mode (pre-ethics approval). */
  testModeRecord: boolean;
  withdrawn?: boolean;
  withdrawnAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchResponseRecord {
  id: string; // Deterministic: `${studyId}_${participantCode}_${phase}`
  studyId: string;
  participantCode: string;
  phase: AssessmentPhase;
  answers: ResearchAnswersMap;
  languageUsed: ResearchLang;
  submittedAt: string;
  testModeRecord: boolean;
  /** Authoritative server-side scoring fields (computed exclusively by Cloud Functions). */
  score?: number;
  maxScore?: number;
  percentage?: number;
  scoredByServer?: boolean;
}

export interface PairedParticipantRow {
  participantCode: string;
  studyId: string;
  testModeRecord: boolean;
  stage: ParticipantStage;
  isCompletePair: boolean;
  languageUsed: ResearchLang;
  background?: BackgroundInfo;
  preSubmittedAt?: string;
  contentReviewedAt?: string;
  sectionsReviewedCount: number;
  postSubmittedAt?: string;
  preAnswers?: ResearchAnswersMap;
  postAnswers?: ResearchAnswersMap;
  preScore: number | null;
  prePercentage: number | null;
  postScore: number | null;
  postPercentage: number | null;
  knowledgeChangeScore: number | null; // postScore - preScore
  knowledgeChangePercentage: number | null; // postPercentage - prePercentage
  scoredByServer: boolean;
}

export interface DemographicGroupSummary {
  key: string;
  label: BilingualText;
  totalParticipants: number;
  completePairs: number;
  meanPrePercentage: number | null;
  meanPostPercentage: number | null;
  meanChangePercentage: number | null;
}

export interface ScoreDistributionBucket {
  label: string;
  minPct: number;
  maxPct: number;
  preCount: number;
  postCount: number;
}

export interface ResearchAnalyticsSummary {
  totalParticipants: number;
  startedParticipants: number;
  completedPreTests: number;
  completedPostTests: number;
  completePairedRecords: number;
  incompleteRecords: number;
  /** Paired-only statistics (never mixes incomplete pairs into paired averages). */
  meanPreScore: number | null;
  meanPostScore: number | null;
  meanPrePercentage: number | null;
  meanPostPercentage: number | null;
  meanPairedDifferenceScore: number | null;
  meanPairedDifferencePercentage: number | null;
  sdPrePercentage: number | null;
  sdPostPercentage: number | null;
  sdPairedDifferencePercentage: number | null;
  /** All completed pre-tests baseline (including participants who have not yet finished post-test). */
  allPreMeanPercentage: number | null;
  scoreDistribution: ScoreDistributionBucket[];
  byAgeGroup: DemographicGroupSummary[];
  byGender: DemographicGroupSummary[];
  byEducationLevel: DemographicGroupSummary[];
  byGovernorate: DemographicGroupSummary[];
  byPreviousAntibioticUse: DemographicGroupSummary[];
  serverScoredCount: number;
  clientEvaluatedCount: number;
}

export interface SubmissionResult {
  success: boolean;
  mode: 'cloud_function';
  responseId?: string;
  errorCode?: string;
  message?: string;
}

export type ResearchExportScope =
  | 'active_all_eligible'
  | 'active_paired_only'
  | 'test_data_only';

export type ResearchExportFormat =
  | 'xlsx'
  | 'csv_participants'
  | 'csv_pre_test'
  | 'csv_post_test'
  | 'csv_paired_results';

export interface ExportExclusionReason {
  reasonCode: string;
  count: number;
  description: string;
}

export interface ResearchExportSummary {
  studyId: string;
  exportScope: ResearchExportScope;
  generatedAt: string;
  totalEnrolledParticipants: number;
  completedPreTests: number;
  completedPostTests: number;
  validPairedRecords: number;
  incompleteRecords: number;
  duplicateOrInvalidRecords: number;
  excludedTestModeRecords: number;
  exportedParticipantCount: number;
  exclusionReasons: ExportExclusionReason[];
}

export interface ResearchExportResponse {
  success: boolean;
  fileName?: string;
  summary?: ResearchExportSummary;
  errorCode?: string;
  message?: string;
}
