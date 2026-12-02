"use strict";
/**
 * Server-Side Research Data Export & Quality Management Engine
 *
 * Generates:
 *   1) Authentic OOXML Excel Workbook (.xlsx) with 5 structured sheets:
 *        - Sheet 1: Participants
 *        - Sheet 2: Pre-test
 *        - Sheet 3: Post-test
 *        - Sheet 4: Paired Results (valid linked Pre+Post pairs only)
 *        - Sheet 5: Data Dictionary
 *   2) Separate RFC-4180 UTF-8 (BOM) CSV files:
 *        - participants, pre_test, post_test, paired_results
 *   3) Structured Data Quality & Exclusion Summary (never silently discards records).
 *
 * Integrity Guarantees:
 *   - Uses stable IDs (q1..q25 -> Q01..Q25, answer IDs A/B/C/D) independent of UI language.
 *   - Never fabricates or infers missing responses (explicit MISSING coding).
 *   - Never treats incomplete pairs as completed pairs.
 *   - Excludes test_mode records from active-study exports by default.
 *   - Zero PII (no names, phones, emails, national IDs, or addresses).
 *   - Zero unapproved qualitative bands or uncomputed p-value claims.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildDataDictionaryRows = buildDataDictionaryRows;
exports.prepareResearchExportDataset = prepareResearchExportDataset;
exports.serializeSheetToCsv = serializeSheetToCsv;
exports.generateResearchXlsxBuffer = generateResearchXlsxBuffer;
const zlib = __importStar(require("zlib"));
const researchAnswerKey_1 = require("./researchAnswerKey");
const Q_NUMBERS = Array.from({ length: 25 }, (_, i) => String(i + 1).padStart(2, '0'));
function clampPercentage(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    return Math.round(clamped * 100) / 100;
}
function round2(val) {
    return Math.round(val * 100) / 100;
}
function isValidAnswerOption(v) {
    return v === 'A' || v === 'B' || v === 'C' || v === 'D';
}
function evaluateResponseRow(resp) {
    const answers = resp.answers && typeof resp.answers === 'object' ? resp.answers : {};
    const itemResponses = [];
    const itemStatuses = [];
    let answeredCount = 0;
    let totalCorrect = 0;
    for (const qId of researchAnswerKey_1.REQUIRED_QUESTION_IDS) {
        const raw = answers[qId];
        if (!isValidAnswerOption(raw)) {
            itemResponses.push('MISSING');
            itemStatuses.push('MISSING');
            continue;
        }
        answeredCount += 1;
        itemResponses.push(raw);
        if (raw === 'D') {
            itemStatuses.push('DONT_KNOW');
        }
        else if (raw === researchAnswerKey_1.SERVER_ANSWER_KEY[qId]) {
            totalCorrect += 1;
            itemStatuses.push('CORRECT');
        }
        else {
            itemStatuses.push('INCORRECT');
        }
    }
    const validComplete25 = answeredCount === researchAnswerKey_1.RESEARCH_MAX_SCORE;
    // Preserve authoritative server score if present & consistent, otherwise exact item count
    const totalScore25 = resp.scoredByServer === true && typeof resp.score === 'number' && resp.score >= 0 && resp.score <= researchAnswerKey_1.RESEARCH_MAX_SCORE
        ? resp.score
        : totalCorrect;
    const knowledgePercentage = clampPercentage((totalScore25 / researchAnswerKey_1.RESEARCH_MAX_SCORE) * 100);
    return {
        validComplete25,
        itemResponses,
        itemStatuses,
        totalCorrect: totalScore25,
        totalScore25,
        knowledgePercentage,
    };
}
function buildDataDictionaryRows() {
    const headers = [
        'sheet_name',
        'variable_name',
        'meaning',
        'data_type',
        'possible_values',
        'missing_value_coding',
    ];
    const rows = [
        ['Participants', 'participant_code', 'Server-generated random anonymous participant identifier linking Pre-test and Post-test records (zero PII)', 'string', 'AMR-XXXX-XXXX', 'Never missing'],
        ['Participants', 'age_group', 'Tool I Q1: Participant age category (analyzed separately from knowledge score)', 'categorical', '18-24 | 25-34 | 35-44 | 45-54 | 55+', 'MISSING'],
        ['Participants', 'gender', 'Tool I Q2: Participant gender', 'categorical', 'male | female | prefer_not_to_say', 'MISSING'],
        ['Participants', 'education_level', 'Tool I Q3: Highest educational level completed', 'categorical', 'no_formal | primary | preparatory | secondary | university | postgraduate', 'MISSING'],
        ['Participants', 'governorate', 'Tool I Q4: Current Egyptian governorate (27 official governorates)', 'categorical', 'cairo | giza | alexandria | dakahlia | ... (27 values)', 'MISSING'],
        ['Participants', 'previous_antibiotic_use', 'Tool I Q5: History of previous antibiotic use', 'categorical', 'yes | no | not_sure', 'MISSING'],
        ['Participants', 'enrollment_date', 'UTC ISO-8601 timestamp when electronic informed consent was confirmed', 'datetime (ISO-8601)', 'YYYY-MM-DDTHH:mm:ss.sssZ', 'MISSING'],
        ['Participants', 'completion_status', 'Current participant workflow completion state', 'categorical', 'COMPLETE_PAIR | PRE_ONLY | CONTENT_CONFIRMED | BACKGROUND_ONLY | WITHDRAWN', 'Never missing'],
        ['Participants', 'study_mode', 'Indicates whether the record was collected during technical test_mode or approved active study', 'categorical', 'active | test', 'Never missing'],
        ['Participants', 'language_used', 'Website display language active at submission (underlying question IDs and scoring are language-independent)', 'categorical', 'ar | en', 'MISSING'],
        ['Pre-test / Post-test', 'participant_code', 'Anonymous participant identifier matching Participants sheet', 'string', 'AMR-XXXX-XXXX', 'Never missing'],
        ['Pre-test / Post-test', 'Q01 .. Q25', 'Raw selected option ID for Tool II knowledge questions 1 through 25 (identical across Arabic and English)', 'categorical', 'A | B | C | D (D = I don\'t know)', 'MISSING'],
        ['Pre-test / Post-test', 'Q01_status .. Q25_status', 'Server-evaluated item outcome distinguishing missing responses from incorrect and I-don\'t-know answers', 'categorical', 'CORRECT (1 pt) | INCORRECT (0 pt) | DONT_KNOW (0 pt) | MISSING (not answered)', 'MISSING'],
        ['Pre-test / Post-test', 'total_correct', 'Count of correctly answered questions out of 25', 'integer', '0 .. 25', 'Blank if incomplete'],
        ['Pre-test / Post-test', 'total_score_25', 'Total raw knowledge score out of 25 (Correct=1, Incorrect=0, I don\'t know=0)', 'integer', '0 .. 25', 'Blank if incomplete'],
        ['Pre-test / Post-test', 'knowledge_percentage', 'Percentage knowledge score: (total_score_25 / 25) * 100', 'numeric (0-100)', '0.00 .. 100.00', 'Blank if incomplete'],
        ['Paired Results', 'participant_code', 'Anonymous participant identifier (includes ONLY participants with valid linked Pre-test AND Post-test)', 'string', 'AMR-XXXX-XXXX', 'Never missing'],
        ['Paired Results', 'pre_test_score', 'Raw Pre-test score out of 25', 'integer', '0 .. 25', 'Excluded if missing'],
        ['Paired Results', 'post_test_score', 'Raw Post-test score out of 25', 'integer', '0 .. 25', 'Excluded if missing'],
        ['Paired Results', 'score_difference', 'Paired raw score change calculated strictly as (post_test_score - pre_test_score)', 'integer', '-25 .. +25', 'Excluded if missing'],
        ['Paired Results', 'pre_test_percentage', 'Pre-test knowledge percentage (0-100)', 'numeric', '0.00 .. 100.00', 'Excluded if missing'],
        ['Paired Results', 'post_test_percentage', 'Post-test knowledge percentage (0-100)', 'numeric', '0.00 .. 100.00', 'Excluded if missing'],
        ['Paired Results', 'percentage_point_change', 'Paired percentage-point change calculated strictly as (post_test_percentage - pre_test_percentage)', 'numeric', '-100.00 .. +100.00', 'Excluded if missing'],
        ['Paired Results', 'pair_completion_status', 'Verification status confirming both Pre-test and Post-test are complete and validly linked', 'categorical', 'COMPLETE_PAIR', 'Never missing'],
        ['Statistical Note', 'significance_testing', 'No qualitative bands (Poor/Fair/Good/Excellent) or p-values are fabricated; run paired t-test or Wilcoxon signed-rank test in SPSS/R/Jamovi.', 'note', 'Informational only', 'N/A'],
    ];
    return { headers, rows };
}
/**
 * Prepares the full 5-sheet dataset and explicit data-quality exclusion summary
 * without ever modifying or overwriting original Firestore records.
 */
function prepareResearchExportDataset(studyId, allParticipants, allResponses, scope, generatedAt = new Date().toISOString()) {
    const codeRegex = /^AMR-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
    let duplicateOrInvalidRecords = 0;
    let excludedTestModeRecords = 0;
    let excludedActiveRecordsInTestExport = 0;
    let excludedIncompleteInPairedExport = 0;
    // 1. Index & validate participants (detect duplicate or malformed participant codes)
    const validParticipantsByCode = new Map();
    for (const p of allParticipants) {
        if (!p || typeof p.participantCode !== 'string' || !codeRegex.test(p.participantCode)) {
            duplicateOrInvalidRecords += 1;
            continue;
        }
        if (validParticipantsByCode.has(p.participantCode)) {
            duplicateOrInvalidRecords += 1;
            continue;
        }
        validParticipantsByCode.set(p.participantCode, p);
    }
    // 2. Index & validate responses (detect duplicates, invalid phases, or orphan responses)
    const preByCode = new Map();
    const postByCode = new Map();
    for (const r of allResponses) {
        if (!r ||
            typeof r.participantCode !== 'string' ||
            !codeRegex.test(r.participantCode) ||
            (r.phase !== 'pre' && r.phase !== 'post') ||
            !validParticipantsByCode.has(r.participantCode)) {
            duplicateOrInvalidRecords += 1;
            continue;
        }
        const targetMap = r.phase === 'pre' ? preByCode : postByCode;
        if (targetMap.has(r.participantCode)) {
            duplicateOrInvalidRecords += 1;
            continue;
        }
        targetMap.set(r.participantCode, r);
    }
    // 3. Filter participants by export scope (excluding test_mode from active exports by default)
    const scopeParticipants = [];
    for (const p of validParticipantsByCode.values()) {
        const isTest = Boolean(p.testModeRecord);
        if (scope === 'test_data_only') {
            if (!isTest) {
                excludedActiveRecordsInTestExport += 1;
                continue;
            }
            scopeParticipants.push(p);
        }
        else {
            if (isTest) {
                excludedTestModeRecords += 1;
                continue;
            }
            scopeParticipants.push(p);
        }
    }
    // Sort deterministically by enrollment date then participant code
    scopeParticipants.sort((a, b) => {
        const ta = a.consentTimestamp || a.createdAt || '';
        const tb = b.consentTimestamp || b.createdAt || '';
        return ta.localeCompare(tb) || a.participantCode.localeCompare(b.participantCode);
    });
    // 4. Evaluate each scoped participant & build sheet rows
    const participantsHeaders = [
        'participant_code',
        'age_group',
        'gender',
        'education_level',
        'governorate',
        'previous_antibiotic_use',
        'enrollment_date',
        'completion_status',
        'study_mode',
        'language_used',
    ];
    const assessmentHeaders = [
        'participant_code',
        ...Q_NUMBERS.map((n) => `Q${n}`),
        ...Q_NUMBERS.map((n) => `Q${n}_status`),
        'total_correct',
        'total_score_25',
        'knowledge_percentage',
    ];
    const pairedHeaders = [
        'participant_code',
        'pre_test_score',
        'post_test_score',
        'score_difference',
        'pre_test_percentage',
        'post_test_percentage',
        'percentage_point_change',
        'pair_completion_status',
    ];
    const participantsRows = [];
    const preTestRows = [];
    const postTestRows = [];
    const pairedRows = [];
    let completedPreTests = 0;
    let completedPostTests = 0;
    let validPairedRecords = 0;
    let incompleteRecords = 0;
    for (const p of scopeParticipants) {
        const preResp = preByCode.get(p.participantCode);
        const postResp = postByCode.get(p.participantCode);
        const preEval = preResp ? evaluateResponseRow(preResp) : null;
        const postEval = postResp ? evaluateResponseRow(postResp) : null;
        const hasValidPre = Boolean(preEval && preEval.validComplete25);
        const hasValidPost = Boolean(postEval && postEval.validComplete25);
        const isValidPair = hasValidPre && hasValidPost && !p.withdrawn;
        if (hasValidPre)
            completedPreTests += 1;
        if (hasValidPost)
            completedPostTests += 1;
        if (isValidPair)
            validPairedRecords += 1;
        else
            incompleteRecords += 1;
        if (scope === 'active_paired_only' && !isValidPair) {
            excludedIncompleteInPairedExport += 1;
            continue;
        }
        const completionStatus = p.withdrawn
            ? 'WITHDRAWN'
            : isValidPair
                ? 'COMPLETE_PAIR'
                : hasValidPre && p.contentReview?.confirmed
                    ? 'CONTENT_CONFIRMED'
                    : hasValidPre
                        ? 'PRE_ONLY'
                        : 'BACKGROUND_ONLY';
        participantsRows.push([
            p.participantCode,
            p.background?.ageGroup || 'MISSING',
            p.background?.gender || 'MISSING',
            p.background?.educationLevel || 'MISSING',
            p.background?.governorate || 'MISSING',
            p.background?.previousAntibioticUse || 'MISSING',
            p.consentTimestamp || p.createdAt || 'MISSING',
            completionStatus,
            p.testModeRecord ? 'test' : 'active',
            p.languageUsed || 'MISSING',
        ]);
        if (preResp && preEval) {
            preTestRows.push([
                p.participantCode,
                ...preEval.itemResponses,
                ...preEval.itemStatuses,
                preEval.validComplete25 ? preEval.totalCorrect : null,
                preEval.validComplete25 ? preEval.totalScore25 : null,
                preEval.validComplete25 ? preEval.knowledgePercentage : null,
            ]);
        }
        if (postResp && postEval) {
            postTestRows.push([
                p.participantCode,
                ...postEval.itemResponses,
                ...postEval.itemStatuses,
                postEval.validComplete25 ? postEval.totalCorrect : null,
                postEval.validComplete25 ? postEval.totalScore25 : null,
                postEval.validComplete25 ? postEval.knowledgePercentage : null,
            ]);
        }
        if (isValidPair && preEval && postEval) {
            const scoreDiff = postEval.totalScore25 - preEval.totalScore25;
            const pctDiff = round2(postEval.knowledgePercentage - preEval.knowledgePercentage);
            pairedRows.push([
                p.participantCode,
                preEval.totalScore25,
                postEval.totalScore25,
                scoreDiff,
                preEval.knowledgePercentage,
                postEval.knowledgePercentage,
                pctDiff,
                'COMPLETE_PAIR',
            ]);
        }
    }
    const exclusionReasons = [];
    if (excludedTestModeRecords > 0) {
        exclusionReasons.push({
            reasonCode: 'EXCLUDED_TEST_MODE',
            count: excludedTestModeRecords,
            description: 'Test-mode records excluded by default from active-study export.',
        });
    }
    if (excludedActiveRecordsInTestExport > 0) {
        exclusionReasons.push({
            reasonCode: 'EXCLUDED_ACTIVE_IN_TEST_EXPORT',
            count: excludedActiveRecordsInTestExport,
            description: 'Active-study records excluded because export scope is test_data_only.',
        });
    }
    if (excludedIncompleteInPairedExport > 0) {
        exclusionReasons.push({
            reasonCode: 'EXCLUDED_INCOMPLETE_PAIR',
            count: excludedIncompleteInPairedExport,
            description: 'Participants without valid linked Pre-test and Post-test excluded from paired-only export.',
        });
    }
    if (duplicateOrInvalidRecords > 0) {
        exclusionReasons.push({
            reasonCode: 'DUPLICATE_OR_INVALID_RECORD',
            count: duplicateOrInvalidRecords,
            description: 'Malformed, orphan, or duplicate participant/response records excluded from dataset.',
        });
    }
    const summary = {
        studyId,
        exportScope: scope,
        generatedAt,
        totalEnrolledParticipants: scopeParticipants.length,
        completedPreTests,
        completedPostTests,
        validPairedRecords,
        incompleteRecords,
        duplicateOrInvalidRecords,
        excludedTestModeRecords,
        exportedParticipantCount: participantsRows.length,
        exclusionReasons,
    };
    return {
        summary,
        participantsSheet: { headers: participantsHeaders, rows: participantsRows },
        preTestSheet: { headers: assessmentHeaders, rows: preTestRows },
        postTestSheet: { headers: assessmentHeaders, rows: postTestRows },
        pairedResultsSheet: { headers: pairedHeaders, rows: pairedRows },
        dataDictionarySheet: buildDataDictionaryRows(),
    };
}
// ─────────────────────────────────────────────────────────────────────────────
// RFC-4180 UTF-8 (BOM) CSV SERIALIZER WITH FORMULA-INJECTION PROTECTION
// ─────────────────────────────────────────────────────────────────────────────
function sanitizeStringCell(val) {
    return /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
}
function serializeSheetToCsv(headers, rows) {
    const esc = (v) => {
        if (v === null || v === undefined)
            return '""';
        if (typeof v === 'number')
            return Number.isFinite(v) ? String(v) : '""';
        const safe = sanitizeStringCell(String(v));
        return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [headers.map((h) => esc(h)).join(',')];
    for (const row of rows) {
        lines.push(row.map((c) => esc(c)).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
}
// ─────────────────────────────────────────────────────────────────────────────
// DEPENDENCY-FREE STANDARD OOXML (.xlsx) WORKBOOK GENERATOR (5 SHEETS)
// ─────────────────────────────────────────────────────────────────────────────
function escapeXml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}
function colIndexToLetter(colIdx) {
    let col = colIdx + 1;
    let letters = '';
    while (col > 0) {
        const rem = (col - 1) % 26;
        letters = String.fromCharCode(65 + rem) + letters;
        col = Math.floor((col - 1) / 26);
    }
    return letters;
}
function buildWorksheetXml(headers, rows) {
    const xmlRows = [];
    // Header row (style index 1 = bold header)
    const headerCells = headers
        .map((h, cIdx) => {
        const ref = `${colIndexToLetter(cIdx)}1`;
        return `<c r="${ref}" t="inlineStr" s="1"><is><t>${escapeXml(h)}</t></is></c>`;
    })
        .join('');
    xmlRows.push(`<row r="1">${headerCells}</row>`);
    // Data rows
    for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
        const excelRowNum = rIdx + 2;
        const row = rows[rIdx];
        const cellsXml = row
            .map((val, cIdx) => {
            const ref = `${colIndexToLetter(cIdx)}${excelRowNum}`;
            if (val === null || val === undefined || val === '') {
                return `<c r="${ref}" t="inlineStr"><is><t></t></is></c>`;
            }
            if (typeof val === 'number' && Number.isFinite(val)) {
                return `<c r="${ref}"><v>${val}</v></c>`;
            }
            const safeStr = sanitizeStringCell(String(val));
            return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(safeStr)}</t></is></c>`;
        })
            .join('');
        xmlRows.push(`<row r="${excelRowNum}">${cellsXml}</row>`);
    }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${xmlRows.join('')}</sheetData>
</worksheet>`;
}
// CRC-32 table for standard ZIP archive headers
const CRC32_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) {
            c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        tbl[i] = c >>> 0;
    }
    return tbl;
})();
function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
        c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}
function buildZipBuffer(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf8');
        const uncompressed = entry.content;
        const compressed = zlib.deflateRawSync(uncompressed);
        const crc = crc32(uncompressed);
        // Local file header (30 bytes + name)
        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4); // version needed
        localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
        localHeader.writeUInt16LE(8, 8); // deflate
        localHeader.writeUInt16LE(0, 10); // mod time
        localHeader.writeUInt16LE(0, 12); // mod date
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(uncompressed.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);
        localParts.push(localHeader, nameBuf, compressed);
        // Central directory header (46 bytes + name)
        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(0x0800, 8);
        centralHeader.writeUInt16LE(8, 10);
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compressed.length, 20);
        centralHeader.writeUInt32LE(uncompressed.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);
        centralParts.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + compressed.length;
    }
    const centralDirBuf = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDirBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);
    return Buffer.concat([...localParts, centralDirBuf, eocd]);
}
function generateResearchXlsxBuffer(dataset) {
    const sheets = [
        { name: 'Participants', data: dataset.participantsSheet },
        { name: 'Pre-test', data: dataset.preTestSheet },
        { name: 'Post-test', data: dataset.postTestSheet },
        { name: 'Paired Results', data: dataset.pairedResultsSheet },
        { name: 'Data Dictionary', data: dataset.dataDictionarySheet },
    ];
    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join('\n  ')}
</Types>`;
    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
        .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('\n    ')}
  </sheets>
</workbook>`;
    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B3C5D"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;
    const entries = [
        { name: '[Content_Types].xml', content: Buffer.from(contentTypesXml, 'utf8') },
        { name: '_rels/.rels', content: Buffer.from(rootRelsXml, 'utf8') },
        { name: 'xl/workbook.xml', content: Buffer.from(workbookXml, 'utf8') },
        { name: 'xl/_rels/workbook.xml.rels', content: Buffer.from(workbookRelsXml, 'utf8') },
        { name: 'xl/styles.xml', content: Buffer.from(stylesXml, 'utf8') },
    ];
    sheets.forEach((s, idx) => {
        const xml = buildWorksheetXml(s.data.headers, s.data.rows);
        entries.push({
            name: `xl/worksheets/sheet${idx + 1}.xml`,
            content: Buffer.from(xml, 'utf8'),
        });
    });
    return buildZipBuffer(entries);
}
//# sourceMappingURL=researchExportEngine.js.map