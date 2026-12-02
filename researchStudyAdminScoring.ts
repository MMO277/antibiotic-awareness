/**
 * Researcher/Admin-Only Statistical Aggregation Module
 *
 * SECURITY REVISION:
 * - Zero answer keys exist anywhere in client/browser code.
 * - Authoritative scoring (0–25 and percentage) is performed exclusively on the
 *   trusted Firebase Cloud Functions backend (`functions/src/researchAnswerKey.ts`)
 *   and persisted on `research_responses/{responseId}` with `scoredByServer: true`.
 * - Any response lacking server-computed scores is NOT scored on the client and
 *   is explicitly excluded from paired score averages.
 */

import {
  AGE_GROUP_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  EGYPTIAN_GOVERNORATES,
  GENDER_OPTIONS,
  PREVIOUS_ANTIBIOTIC_USE_OPTIONS,
} from './researchStudyData';
import {
  BackgroundOption,
  DemographicGroupSummary,
  PairedParticipantRow,
  ResearchAnalyticsSummary,
  ResearchParticipantRecord,
  ResearchResponseRecord,
  ScoreDistributionBucket,
} from './researchStudyTypes';

export const RESEARCH_MAX_SCORE = 25;

function resolveServerScore(resp: ResearchResponseRecord | undefined): {
  score: number | null;
  percentage: number | null;
  scoredByServer: boolean;
} {
  if (!resp) {
    return { score: null, percentage: null, scoredByServer: false };
  }
  if (
    resp.scoredByServer === true &&
    typeof resp.score === 'number' &&
    Number.isFinite(resp.score) &&
    typeof resp.percentage === 'number' &&
    Number.isFinite(resp.percentage)
  ) {
    return {
      score: resp.score,
      percentage: Number(resp.percentage.toFixed(2)),
      scoredByServer: true,
    };
  }
  // Never compute or trust client-side scores
  return { score: null, percentage: null, scoredByServer: false };
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return round2(sum / values.length);
}

/** Sample standard deviation (n - 1 denominator); returns null if n < 2. */
export function sampleStdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - avg, 2), 0) / (values.length - 1);
  return round2(Math.sqrt(variance));
}

export function buildPairedRows(
  participants: ResearchParticipantRecord[],
  responses: ResearchResponseRecord[]
): PairedParticipantRow[] {
  const preByCode = new Map<string, ResearchResponseRecord>();
  const postByCode = new Map<string, ResearchResponseRecord>();

  for (const r of responses) {
    if (r.phase === 'pre') preByCode.set(r.participantCode, r);
    if (r.phase === 'post') postByCode.set(r.participantCode, r);
  }

  return participants.map((p) => {
    const preResp = preByCode.get(p.participantCode);
    const postResp = postByCode.get(p.participantCode);

    const preEval = resolveServerScore(preResp);
    const postEval = resolveServerScore(postResp);

    const isCompletePair =
      preEval.scoredByServer &&
      postEval.scoredByServer &&
      preEval.score !== null &&
      preEval.percentage !== null &&
      postEval.score !== null &&
      postEval.percentage !== null;

    const knowledgeChangeScore =
      isCompletePair && preEval.score !== null && postEval.score !== null
        ? postEval.score - preEval.score
        : null;

    const knowledgeChangePercentage =
      isCompletePair && preEval.percentage !== null && postEval.percentage !== null
        ? round2(postEval.percentage - preEval.percentage)
        : null;

    return {
      participantCode: p.participantCode,
      studyId: p.studyId,
      testModeRecord: Boolean(p.testModeRecord),
      stage: p.stage,
      isCompletePair,
      languageUsed: p.languageUsed,
      background: p.background,
      preSubmittedAt: preResp?.submittedAt ?? p.preTestSubmittedAt,
      contentReviewedAt: p.contentReview?.confirmedAt,
      sectionsReviewedCount: p.contentReview?.sectionsCompleted?.length ?? 0,
      postSubmittedAt: postResp?.submittedAt ?? p.postTestSubmittedAt,
      preAnswers: preResp?.answers,
      postAnswers: postResp?.answers,
      preScore: preEval.score,
      prePercentage: preEval.percentage,
      postScore: postEval.score,
      postPercentage: postEval.percentage,
      knowledgeChangeScore,
      knowledgeChangePercentage,
      scoredByServer: Boolean(
        (preResp ? preEval.scoredByServer : true) && (postResp ? postEval.scoredByServer : true)
      ),
    };
  });
}

function buildDemographicBreakdown<T extends string>(
  rows: PairedParticipantRow[],
  options: BackgroundOption<T>[],
  selector: (row: PairedParticipantRow) => string | undefined,
  includeEmptyGroups: boolean
): DemographicGroupSummary[] {
  const summaries: DemographicGroupSummary[] = [];

  for (const opt of options) {
    const matched = rows.filter((r) => selector(r) === opt.value);
    if (!includeEmptyGroups && matched.length === 0) continue;

    const paired = matched.filter(
      (r) => r.isCompletePair && r.prePercentage !== null && r.postPercentage !== null
    );
    const prePcts = paired.map((r) => r.prePercentage as number);
    const postPcts = paired.map((r) => r.postPercentage as number);
    const diffPcts = paired.map((r) => r.knowledgeChangePercentage as number);

    summaries.push({
      key: opt.value,
      label: opt.label,
      totalParticipants: matched.length,
      completePairs: paired.length,
      meanPrePercentage: mean(prePcts),
      meanPostPercentage: mean(postPcts),
      meanChangePercentage: mean(diffPcts),
    });
  }

  return summaries;
}

/**
 * Computes strictly descriptive summary statistics from server-scored records.
 * IMPORTANT: Does NOT invent qualitative categories (Poor/Fair/Good/Excellent)
 * and does NOT make statistical significance (p-value) claims without running
 * a formal paired statistical test.
 */
export function computeResearchAnalytics(
  rows: PairedParticipantRow[]
): ResearchAnalyticsSummary {
  const totalParticipants = rows.length;
  const startedParticipants = rows.filter((r) => r.stage !== 'consent').length;
  const completedPreTests = rows.filter((r) => r.preScore !== null).length;
  const completedPostTests = rows.filter((r) => r.postScore !== null).length;
  const pairedRows = rows.filter((r) => r.isCompletePair);
  const completePairedRecords = pairedRows.length;
  const incompleteRecords = totalParticipants - completePairedRecords;

  const pairedPreScores = pairedRows.map((r) => r.preScore as number);
  const pairedPostScores = pairedRows.map((r) => r.postScore as number);
  const pairedPrePcts = pairedRows.map((r) => r.prePercentage as number);
  const pairedPostPcts = pairedRows.map((r) => r.postPercentage as number);
  const pairedDiffScores = pairedRows.map((r) => r.knowledgeChangeScore as number);
  const pairedDiffPcts = pairedRows.map((r) => r.knowledgeChangePercentage as number);

  const allPrePcts = rows
    .filter((r) => r.prePercentage !== null)
    .map((r) => r.prePercentage as number);

  // Neutral numeric 20%-interval distribution buckets (no unapproved qualitative labels)
  const buckets: ScoreDistributionBucket[] = [
    { label: '0–19%', minPct: 0, maxPct: 19.99, preCount: 0, postCount: 0 },
    { label: '20–39%', minPct: 20, maxPct: 39.99, preCount: 0, postCount: 0 },
    { label: '40–59%', minPct: 40, maxPct: 59.99, preCount: 0, postCount: 0 },
    { label: '60–79%', minPct: 60, maxPct: 79.99, preCount: 0, postCount: 0 },
    { label: '80–100%', minPct: 80, maxPct: 100, preCount: 0, postCount: 0 },
  ];

  for (const r of pairedRows) {
    const pre = r.prePercentage as number;
    const post = r.postPercentage as number;
    for (const b of buckets) {
      if (pre >= b.minPct && pre <= b.maxPct) b.preCount += 1;
      if (post >= b.minPct && post <= b.maxPct) b.postCount += 1;
    }
  }

  let serverScoredCount = 0;
  let clientEvaluatedCount = 0;
  for (const r of rows) {
    if (r.preScore !== null || r.postScore !== null) {
      if (r.scoredByServer) serverScoredCount += 1;
      else clientEvaluatedCount += 1;
    }
  }

  return {
    totalParticipants,
    startedParticipants,
    completedPreTests,
    completedPostTests,
    completePairedRecords,
    incompleteRecords,
    meanPreScore: mean(pairedPreScores),
    meanPostScore: mean(pairedPostScores),
    meanPrePercentage: mean(pairedPrePcts),
    meanPostPercentage: mean(pairedPostPcts),
    meanPairedDifferenceScore: mean(pairedDiffScores),
    meanPairedDifferencePercentage: mean(pairedDiffPcts),
    sdPrePercentage: sampleStdDev(pairedPrePcts),
    sdPostPercentage: sampleStdDev(pairedPostPcts),
    sdPairedDifferencePercentage: sampleStdDev(pairedDiffPcts),
    allPreMeanPercentage: mean(allPrePcts),
    scoreDistribution: buckets,
    byAgeGroup: buildDemographicBreakdown(rows, AGE_GROUP_OPTIONS, (r) => r.background?.ageGroup, true),
    byGender: buildDemographicBreakdown(rows, GENDER_OPTIONS, (r) => r.background?.gender, true),
    byEducationLevel: buildDemographicBreakdown(
      rows,
      EDUCATION_LEVEL_OPTIONS,
      (r) => r.background?.educationLevel,
      true
    ),
    byGovernorate: buildDemographicBreakdown(
      rows,
      EGYPTIAN_GOVERNORATES,
      (r) => r.background?.governorate,
      false
    ),
    byPreviousAntibioticUse: buildDemographicBreakdown(
      rows,
      PREVIOUS_ANTIBIOTIC_USE_OPTIONS,
      (r) => r.background?.previousAntibioticUse,
      true
    ),
    serverScoredCount,
    clientEvaluatedCount,
  };
}
