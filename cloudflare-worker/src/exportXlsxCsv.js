/**
 * Cloudflare Worker — Zero-Dependency 5-Sheet Excel (.xlsx) & UTF-8 CSV Export Engine
 *
 * Uses pure Web Standard Uint8Array + CRC-32 ZIP Store (Method 0) so it runs natively
 * in Cloudflare Workers (and Node.js) with ZERO Node/npm dependencies while producing
 * 100% standard OOXML .xlsx workbooks compatible with Excel, LibreOffice, and openpyxl.
 */

import {
  CODE_REGEX,
  REQUIRED_QUESTION_IDS,
  RESEARCH_MAX_SCORE,
  SERVER_ANSWER_KEY,
} from './researchLogic.js';

const Q_NUMBERS = Array.from({ length: 25 }, (_, i) => String(i + 1).padStart(2, '0'));
const round2 = (v) => Math.round(v * 100) / 100;
const clampPct = (p) => round2(Math.max(0, Math.min(100, p)));
const isValidOpt = (v) => v === 'A' || v === 'B' || v === 'C' || v === 'D';

function evaluateResponseRow(resp) {
  const answers = resp.answers && typeof resp.answers === 'object' ? resp.answers : {};
  const itemResponses = [];
  const itemStatuses = [];
  let answeredCount = 0;
  let totalCorrect = 0;

  for (const qId of REQUIRED_QUESTION_IDS) {
    const raw = answers[qId];
    if (!isValidOpt(raw)) {
      itemResponses.push('MISSING');
      itemStatuses.push('MISSING');
      continue;
    }
    answeredCount += 1;
    itemResponses.push(raw);
    if (raw === 'D') itemStatuses.push('DONT_KNOW');
    else if (raw === SERVER_ANSWER_KEY[qId]) {
      totalCorrect += 1;
      itemStatuses.push('CORRECT');
    } else itemStatuses.push('INCORRECT');
  }

  const validComplete25 = answeredCount === RESEARCH_MAX_SCORE;
  const totalScore25 =
    resp.scoredByServer === true && typeof resp.score === 'number' && resp.score >= 0 && resp.score <= 25
      ? resp.score
      : totalCorrect;
  return {
    validComplete25,
    itemResponses,
    itemStatuses,
    totalCorrect: totalScore25,
    totalScore25,
    knowledgePercentage: clampPct((totalScore25 / RESEARCH_MAX_SCORE) * 100),
  };
}

export function buildDataDictionarySheet() {
  return {
    headers: ['sheet_name', 'variable_name', 'meaning', 'data_type', 'possible_values', 'missing_value_coding'],
    rows: [
      ['Participants', 'participant_code', 'Server-generated random anonymous participant identifier (zero PII)', 'string', 'AMR-XXXX-XXXX', 'Never missing'],
      ['Participants', 'age_group', 'Tool I Q1: Age category', 'categorical', '18-24 | 25-34 | 35-44 | 45-54 | 55+', 'MISSING'],
      ['Participants', 'gender', 'Tool I Q2: Gender', 'categorical', 'male | female | prefer_not_to_say', 'MISSING'],
      ['Participants', 'education_level', 'Tool I Q3: Highest educational level', 'categorical', 'no_formal | primary | preparatory | secondary | university | postgraduate', 'MISSING'],
      ['Participants', 'governorate', 'Tool I Q4: Current Egyptian governorate (27 official values)', 'categorical', 'cairo | giza | dakahlia | ... (27 values)', 'MISSING'],
      ['Participants', 'previous_antibiotic_use', 'Tool I Q5: Previous antibiotic use', 'categorical', 'yes | no | not_sure', 'MISSING'],
      ['Participants', 'enrollment_date', 'UTC ISO-8601 consent timestamp', 'datetime', 'YYYY-MM-DDTHH:mm:ss.sssZ', 'MISSING'],
      ['Participants', 'completion_status', 'Participant workflow completion state', 'categorical', 'COMPLETE_PAIR | CONTENT_CONFIRMED | PRE_ONLY | BACKGROUND_ONLY | WITHDRAWN', 'Never missing'],
      ['Participants', 'study_mode', 'Indicates test_mode vs active approved study', 'categorical', 'active | test', 'Never missing'],
      ['Pre-test / Post-test', 'Q01 .. Q25', 'Raw selected option ID for Tool II questions 1–25 (language-independent)', 'categorical', 'A | B | C | D (D = I don\'t know)', 'MISSING'],
      ['Pre-test / Post-test', 'Q01_status .. Q25_status', 'Server-evaluated item status distinguishing missing from incorrect and I-don\'t-know', 'categorical', 'CORRECT | INCORRECT | DONT_KNOW | MISSING', 'MISSING'],
      ['Pre-test / Post-test', 'total_correct / total_score_25', 'Total raw score out of 25 (Correct=1, Incorrect=0, I don\'t know=0)', 'integer', '0 .. 25', 'Blank if incomplete'],
      ['Pre-test / Post-test', 'knowledge_percentage', 'Percentage score: (total_score_25 / 25) * 100', 'numeric', '0.00 .. 100.00', 'Blank if incomplete'],
      ['Paired Results', 'pre_test_score / post_test_score', 'Raw Pre-test and Post-test scores (valid linked pairs only)', 'integer', '0 .. 25', 'Excluded if incomplete'],
      ['Paired Results', 'score_difference', 'Post-test score minus Pre-test score', 'integer', '-25 .. +25', 'Excluded if incomplete'],
      ['Paired Results', 'percentage_point_change', 'Post-test percentage minus Pre-test percentage', 'numeric', '-100.00 .. +100.00', 'Excluded if incomplete'],
      ['Paired Results', 'pair_completion_status', 'Confirms valid linked Pre+Post pair', 'categorical', 'COMPLETE_PAIR', 'Never missing'],
    ],
  };
}

export function prepareResearchExportDataset(
  studyId,
  allParticipants,
  allResponses,
  scope,
  generatedAt = new Date().toISOString()
) {
  let duplicateOrInvalidRecords = 0;
  let excludedTestModeRecords = 0;
  let excludedActiveRecordsInTestExport = 0;
  let excludedIncompleteInPairedExport = 0;

  const pMap = new Map();
  for (const p of allParticipants) {
    if (!p || typeof p.participantCode !== 'string' || !CODE_REGEX.test(p.participantCode) || pMap.has(p.participantCode)) {
      duplicateOrInvalidRecords += 1;
      continue;
    }
    pMap.set(p.participantCode, p);
  }

  const preMap = new Map();
  const postMap = new Map();
  for (const r of allResponses) {
    if (
      !r ||
      typeof r.participantCode !== 'string' ||
      !CODE_REGEX.test(r.participantCode) ||
      (r.phase !== 'pre' && r.phase !== 'post') ||
      !pMap.has(r.participantCode)
    ) {
      duplicateOrInvalidRecords += 1;
      continue;
    }
    const target = r.phase === 'pre' ? preMap : postMap;
    if (target.has(r.participantCode)) {
      duplicateOrInvalidRecords += 1;
      continue;
    }
    target.set(r.participantCode, r);
  }

  const scoped = [];
  for (const p of pMap.values()) {
    const isTest = Boolean(p.testModeRecord);
    if (scope === 'test_data_only') {
      if (!isTest) { excludedActiveRecordsInTestExport += 1; continue; }
      scoped.push(p);
    } else {
      if (isTest) { excludedTestModeRecords += 1; continue; }
      scoped.push(p);
    }
  }

  scoped.sort((a, b) =>
    String(a.consentTimestamp || a.createdAt || '').localeCompare(String(b.consentTimestamp || b.createdAt || '')) ||
    a.participantCode.localeCompare(b.participantCode)
  );

  const participantsHeaders = [
    'participant_code', 'age_group', 'gender', 'education_level', 'governorate',
    'previous_antibiotic_use', 'enrollment_date', 'completion_status', 'study_mode', 'language_used',
  ];
  const assessmentHeaders = [
    'participant_code',
    ...Q_NUMBERS.map((n) => `Q${n}`),
    ...Q_NUMBERS.map((n) => `Q${n}_status`),
    'total_correct', 'total_score_25', 'knowledge_percentage',
  ];
  const pairedHeaders = [
    'participant_code', 'pre_test_score', 'post_test_score', 'score_difference',
    'pre_test_percentage', 'post_test_percentage', 'percentage_point_change', 'pair_completion_status',
  ];

  const participantsRows = [];
  const preTestRows = [];
  const postTestRows = [];
  const pairedRows = [];
  let completedPreTests = 0, completedPostTests = 0, validPairedRecords = 0, incompleteRecords = 0;

  for (const p of scoped) {
    const preR = preMap.get(p.participantCode);
    const postR = postMap.get(p.participantCode);
    const preE = preR ? evaluateResponseRow(preR) : null;
    const postE = postR ? evaluateResponseRow(postR) : null;

    const hasPre = Boolean(preE && preE.validComplete25);
    const hasPost = Boolean(postE && postE.validComplete25);
    const isPair = hasPre && hasPost && !p.withdrawn;

    if (hasPre) completedPreTests += 1;
    if (hasPost) completedPostTests += 1;
    if (isPair) validPairedRecords += 1;
    else incompleteRecords += 1;

    if (scope === 'active_paired_only' && !isPair) {
      excludedIncompleteInPairedExport += 1;
      continue;
    }

    const completionStatus = p.withdrawn
      ? 'WITHDRAWN'
      : isPair
      ? 'COMPLETE_PAIR'
      : hasPre && p.contentReview?.confirmed
      ? 'CONTENT_CONFIRMED'
      : hasPre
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

    if (preR && preE) {
      preTestRows.push([
        p.participantCode,
        ...preE.itemResponses,
        ...preE.itemStatuses,
        preE.validComplete25 ? preE.totalCorrect : null,
        preE.validComplete25 ? preE.totalScore25 : null,
        preE.validComplete25 ? preE.knowledgePercentage : null,
      ]);
    }
    if (postR && postE) {
      postTestRows.push([
        p.participantCode,
        ...postE.itemResponses,
        ...postE.itemStatuses,
        postE.validComplete25 ? postE.totalCorrect : null,
        postE.validComplete25 ? postE.totalScore25 : null,
        postE.validComplete25 ? postE.knowledgePercentage : null,
      ]);
    }
    if (isPair && preE && postE) {
      pairedRows.push([
        p.participantCode,
        preE.totalScore25,
        postE.totalScore25,
        postE.totalScore25 - preE.totalScore25,
        preE.knowledgePercentage,
        postE.knowledgePercentage,
        round2(postE.knowledgePercentage - preE.knowledgePercentage),
        'COMPLETE_PAIR',
      ]);
    }
  }

  const exclusionReasons = [];
  if (excludedTestModeRecords > 0) {
    exclusionReasons.push({ reasonCode: 'EXCLUDED_TEST_MODE', count: excludedTestModeRecords, description: 'Test-mode records excluded by default from active-study export.' });
  }
  if (excludedActiveRecordsInTestExport > 0) {
    exclusionReasons.push({ reasonCode: 'EXCLUDED_ACTIVE_IN_TEST_EXPORT', count: excludedActiveRecordsInTestExport, description: 'Active-study records excluded because scope is test_data_only.' });
  }
  if (excludedIncompleteInPairedExport > 0) {
    exclusionReasons.push({ reasonCode: 'EXCLUDED_INCOMPLETE_PAIR', count: excludedIncompleteInPairedExport, description: 'Incomplete records excluded from paired-only export.' });
  }
  if (duplicateOrInvalidRecords > 0) {
    exclusionReasons.push({ reasonCode: 'DUPLICATE_OR_INVALID_RECORD', count: duplicateOrInvalidRecords, description: 'Malformed, orphan, or duplicate records excluded.' });
  }

  return {
    summary: {
      studyId,
      exportScope: scope,
      generatedAt,
      totalEnrolledParticipants: scoped.length,
      completedPreTests,
      completedPostTests,
      validPairedRecords,
      incompleteRecords,
      duplicateOrInvalidRecords,
      excludedTestModeRecords,
      exportedParticipantCount: participantsRows.length,
      exclusionReasons,
    },
    participantsSheet: { headers: participantsHeaders, rows: participantsRows },
    preTestSheet: { headers: assessmentHeaders, rows: preTestRows },
    postTestSheet: { headers: assessmentHeaders, rows: postTestRows },
    pairedResultsSheet: { headers: pairedHeaders, rows: pairedRows },
    dataDictionarySheet: buildDataDictionarySheet(),
  };
}

function sanitizeStr(v) {
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function serializeSheetToCsv(headers, rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return '""';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '""';
    return `"${sanitizeStr(v).replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
}

// ── Pure Web-Standard OOXML .xlsx Builder (Zero Node Dependencies) ──

function escXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function colLet(i) {
  let c = i + 1;
  let out = '';
  while (c > 0) {
    const rem = (c - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    c = Math.floor((c - 1) / 26);
  }
  return out;
}

function buildWorksheetXml(headers, rows) {
  const xmlRows = [
    `<row r="1">${headers
      .map((h, i) => `<c r="${colLet(i)}1" t="inlineStr" s="1"><is><t>${escXml(h)}</t></is></c>`)
      .join('')}</row>`,
  ];
  for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
    const rn = rIdx + 2;
    const cells = rows[rIdx]
      .map((val, cIdx) => {
        const ref = `${colLet(cIdx)}${rn}`;
        if (val === null || val === undefined || val === '') return `<c r="${ref}" t="inlineStr"><is><t></t></is></c>`;
        if (typeof val === 'number' && Number.isFinite(val)) return `<c r="${ref}"><v>${val}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t>${escXml(sanitizeStr(val))}</t></is></c>`;
      })
      .join('');
    xmlRows.push(`<row r="${rn}">${cells}</row>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows.join('')}</sheetData></worksheet>`;
}

const CRC32_TBL = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC32_TBL[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function concatUint8(arrays) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function buildZipStoreUint8(entries) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const dataBytes = enc.encode(entry.text);
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // Store method 0 (universal OOXML compatibility, zero zlib dependency)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    locals.push(lh, nameBytes, dataBytes);

    const ch = new Uint8Array(46);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centrals.push(ch, nameBytes);

    offset += lh.length + nameBytes.length + dataBytes.length;
  }

  const centralBuf = concatUint8(centrals);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralBuf.length, true);
  ev.setUint32(16, offset, true);

  return concatUint8([...locals, centralBuf, eocd]);
}

export function generateXlsxUint8Array(ds) {
  const sheets = [
    { name: 'Participants', data: ds.participantsSheet },
    { name: 'Pre-test', data: ds.preTestSheet },
    { name: 'Post-test', data: ds.postTestSheet },
    { name: 'Paired Results', data: ds.pairedResultsSheet },
    { name: 'Data Dictionary', data: ds.dataDictionarySheet },
  ];

  const entries = [
    {
      name: '[Content_Types].xml',
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    },
    {
      name: '_rels/.rels',
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B3C5D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`,
    },
    ...sheets.map((s, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      text: buildWorksheetXml(s.data.headers, s.data.rows),
    })),
  ];

  return buildZipStoreUint8(entries);
}

export function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
