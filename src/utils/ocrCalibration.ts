import type {
  ExtractedPdfPage,
  OcrProcessingMode,
  OcrSuspiciousFlag,
} from '../types/legal';

export interface OcrWordSample {
  text: string;
  confidence: number;
  lineIndex?: number;
}

export interface CalibrateOcrInput {
  text: string;
  rawConfidence: number;
  ocrMode: OcrProcessingMode;
  words?: OcrWordSample[];
  tableDetected?: boolean;
  tableRowCount?: number;
  confidenceThreshold?: number;
  textCoverageRatio?: number;
  hasCoverageGap?: boolean;
}

export interface CalibratedOcrResult {
  normalizedText: string;
  rawConfidence: number;
  calibratedConfidence: number;
  suspiciousFlags: OcrSuspiciousFlag[];
  uncertain: boolean;
  uncertainReason?: string;
  completenessWarning?: string;
  textCoverageRatio?: number;
}

const KNOWN_ENGLISH_STATUTE_TOKENS = new Set([
  'ACT',
  'NO',
  'NOS',
  'SEC',
  'SECTION',
  'CHAPTER',
  'SCHEDULE',
  'PART',
  'SUB',
  'CLAUSE',
  'RULE',
  'RULES',
  'CODE',
  'ORDINANCE',
  'GAZETTE',
  'EXTRA',
  'EXTRAORDINARY',
  'REGISTERED',
  'BANGLADESH',
  'LABOUR',
  'LABOR',
  'GOVT',
  'MINISTRY',
  'LAW',
  'ILO',
  'WHO',
  'OF',
  'THE',
  'AND',
  'FOR',
  'IN',
  'ON',
  'BY',
  'TO',
  'OR',
  'AT',
  'AS',
  'IS',
  'BE',
  'AN',
  'AMENDED',
  'SUBSTITUTED',
  'INSERTED',
  'OMITTED',
  'REPEALED',
  'VIDE',
  'SUPRA',
  'PRICE',
  'TAKA',
  'TK',
  'VOL',
  'PAGE',
  'APRIL',
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
  'II',
  'III',
  'IV',
  'VI',
  'VII',
  'VIII',
  'IX',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
  'XVII',
  'XVIII',
  'XIX',
  'XX',
  'XXI',
  'XXII',
  'XXIII',
  'XXIV',
  'XXV',
  'XXVI',
  'XXVII',
  'XXVIII',
  'XXIX',
  'XXX',
  'XL',
  'XLII',
  'SRO',
  'S.R.O',
  'PDF',
]);

const BIJOY_ARTIFACT_REGEX =
  /[†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›¤¡¢£¥¦¯±²³´µ¶·¸¹º»¼½¾¿]|\b(?:evsjv|aviv|cÖ_g|Aa¨vq|gš¿Yvjq|miKvi|AvBb|kªg|†M‡RU|evsjv‡`k)\b/;

// Bangla dependent vowel signs / hasanta / modifiers at word start
const ORPHAN_MATRA_REGEX =
  /(?:^|[\s(\["'“‘|।])[\u09BE-\u09CD\u09D7\u0981-\u0983]/g;

// Impossible adjacent Bangla dependent vowel signs after NFC normalization
const DOUBLE_VOWEL_SIGN_REGEX =
  /[\u09BE-\u09CC\u09D7][\u09BE-\u09CC\u09D7]/;

// Repeated consecutive hasanta marks (always corrupted conjunct/glyph sequence)
const CONSECUTIVE_HASANTA_REGEX = /\u09CD{2,}/;

// Trailing hasanta on consonants OTHER than 'ত' (since 'ত্' is valid legacy Gazette orthography for 'ৎ')
const NON_KHANDA_TRAILING_HASANTA_REGEX =
  /[^\u09A4]\u09CD(?:\s|[.,;:|।!?)\]]|$)/g;

const BENGALI_DIGITS: Record<string, number> = {
  '০': 0,
  '১': 1,
  '২': 2,
  '৩': 3,
  '৪': 4,
  '৫': 5,
  '৬': 6,
  '৭': 7,
  '৮': 8,
  '৯': 9,
};

export function parseBengaliOrAsciiInt(token: string): number | null {
  const cleaned = token.trim();
  if (!cleaned) return null;
  if (/^[0-9]+$/.test(cleaned)) {
    return Number(cleaned);
  }
  if (/^[০-৯]+$/.test(cleaned)) {
    let val = 0;
    for (const ch of cleaned) {
      const digit = BENGALI_DIGITS[ch];
      if (digit === undefined) return null;
      val = val * 10 + digit;
    }
    return val;
  }
  return null;
}

/**
 * Normalizes spacing and paragraph boundaries without ever inventing text
 * or silently altering statutory wording/characters.
 */
export function normalizeOcrParagraphText(rawText: string): string {
  if (typeof rawText !== 'string') return '';
  const nfc = rawText.normalize('NFC').replace(/\r\n?/g, '\n');
  const lines = nfc.split('\n').map((line) => line.replace(/[ \t]+$/g, ''));

  const collapsed: string[] = [];
  let blankRun = 0;
  for (const line of lines) {
    if (line.trim() === '') {
      blankRun += 1;
      if (blankRun <= 1 && collapsed.length > 0) {
        collapsed.push('');
      }
    } else {
      blankRun = 0;
      collapsed.push(line);
    }
  }

  return collapsed.join('\n').trim();
}

/**
 * Detects suspicious legal numbers, section references, malformed Bengali glyphs,
 * Latin-in-Bengali intrusions, and table serial sequence gaps.
 * Distinguishes genuine OCR corruption from harmless single-character formatting quirks.
 */
export function detectSuspiciousOcrIssues(params: {
  text: string;
  ocrMode?: OcrProcessingMode;
  words?: OcrWordSample[];
  tableDetected?: boolean;
}): OcrSuspiciousFlag[] {
  const normalized = normalizeOcrParagraphText(params.text);
  const flags: OcrSuspiciousFlag[] = [];
  const seenKeys = new Set<string>();

  const pushFlag = (flag: OcrSuspiciousFlag) => {
    const key = `${flag.code}:${flag.lineNumber ?? 0}:${flag.excerpt ?? ''}`;
    if (!seenKeys.has(key) && flags.length < 25) {
      seenKeys.add(key);
      flags.push(flag);
    }
  };

  if (normalized.length < 15) {
    pushFlag({
      code: 'empty_or_short_ocr',
      severity: 'high',
      message:
        'Extracted OCR text is empty or too short (< 15 characters). Inspect the original page visually.',
    });
    return flags;
  }

  const lines = normalized.split('\n');
  const tableSerialNumbers: Array<{ lineNumber: number; value: number; raw: string }> =
    [];
  let nonEmptyPipeRows = 0;

  const zeroOrBadSerialRows: Array<{ lineNumber: number; excerpt: string }> = [];
  const orphanMatraHits: Array<{ lineNumber: number; excerpt: string }> = [];
  const trailingHasantaHits: Array<{ lineNumber: number; excerpt: string }> = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNumber = idx + 1;
    const line = lines[idx].trim();
    if (!line) continue;

    // 1. Replacement chars / Bijoy / PUA artifacts (always high severity)
    if (/[\uFFFD\uE000-\uF8FF]/.test(line) || BIJOY_ARTIFACT_REGEX.test(line)) {
      pushFlag({
        code: 'bijoy_or_pua_artifact',
        severity: 'high',
        lineNumber,
        excerpt: line.slice(0, 60),
        message: `Line ${lineNumber} contains unreadable glyph/PUA or legacy Bijoy residue.`,
      });
    }

    // 2. Malformed Bengali vowel signs / consecutive hasanta (always high) vs isolated spacing/trailing hasanta
    if (DOUBLE_VOWEL_SIGN_REGEX.test(line) || CONSECUTIVE_HASANTA_REGEX.test(line)) {
      pushFlag({
        code: 'malformed_bangla_glyph',
        severity: 'high',
        lineNumber,
        excerpt: line.slice(0, 60),
        message: `Line ${lineNumber} has corrupted Bengali vowel-sign or double-hasanta glyph sequence.`,
      });
    }

    const orphanMatches = line.match(ORPHAN_MATRA_REGEX);
    if (orphanMatches && orphanMatches.length > 0) {
      orphanMatraHits.push({ lineNumber, excerpt: line.slice(0, 60) });
    }

    const nonKhandaTrailing = line.match(NON_KHANDA_TRAILING_HASANTA_REGEX);
    if (nonKhandaTrailing && nonKhandaTrailing.length > 0) {
      trailingHasantaHits.push({ lineNumber, excerpt: line.slice(0, 60) });
    }

    // 3. Mixed Bengali + ASCII numeral scripts inside a token (e.g. ১7, ২026)
    const mixedNumeralMatch = line.match(
      /(?:[০-৯]+[0-9]+|[0-9]+[০-৯]+)/
    );
    if (mixedNumeralMatch) {
      pushFlag({
        code: 'mixed_numeral_script',
        severity: 'high',
        lineNumber,
        excerpt: mixedNumeralMatch[0],
        message: `Line ${lineNumber} mixes Bengali and English digits in "${mixedNumeralMatch[0]}".`,
      });
    }

    // 4. Latin letters or stray '|' inside predominantly Bengali lines
    const bnCharCount = (line.match(/[\u0980-\u09FF]/g) ?? []).length;
    const enCharCount = (line.match(/[A-Za-z]/g) ?? []).length;
    const isTableLine = line.includes(' | ');
    if (isTableLine) nonEmptyPipeRows += 1;

    if (bnCharCount >= 4 && bnCharCount >= enCharCount * 0.75) {
      const latinTokens = line.match(/\b[A-Za-z]{2,}\b/g) ?? [];
      const suspiciousLatin = latinTokens.filter(
        (tok) => !KNOWN_ENGLISH_STATUTE_TOKENS.has(tok.toUpperCase())
      );
      if (suspiciousLatin.length > 0) {
        pushFlag({
          code: 'latin_in_bangla',
          severity: 'high',
          lineNumber,
          excerpt: suspiciousLatin.slice(0, 3).join(', '),
          message: `Line ${lineNumber} has Latin intrusion "${suspiciousLatin[0]}" inside Bengali text (common OCR misread of Bengali numerals/words).`,
        });
      }

      // Stray ASCII pipe used instead of Bengali dari '।' outside formatted table separators (advisory formatting note)
      if (!isTableLine && /(?:[\u0980-\u09FF০-৯])\s*\|(?:\s|$)/.test(line)) {
        pushFlag({
          code: 'latin_in_bangla',
          severity: 'medium',
          lineNumber,
          excerpt: line.slice(0, 60),
          message: `Line ${lineNumber} has ASCII "|" after Bengali text instead of Bengali dari ("।").`,
        });
      }
    }

    // 5. Suspicious legal section references
    const bnSecMatches = line.matchAll(
      /(?:ধারা|উপ-ধারা|দফা|তফসিল|অধ্যায়)\s+([^\s,।;:)(\]]+)/g
    );
    for (const m of bnSecMatches) {
      const refTok = m[1] ?? '';
      if (
        /[A-Za-z]/.test(refTok) ||
        /[?*_~]/.test(refTok) ||
        (/^[০-৯]+$/.test(refTok) &&
          (parseBengaliOrAsciiInt(refTok) ?? 0) > 600)
      ) {
        pushFlag({
          code: 'suspicious_section_ref',
          severity: 'high',
          lineNumber,
          excerpt: m[0],
          message: `Suspicious legal reference "${m[0]}" on line ${lineNumber}. Verify exact section number against original Gazette.`,
        });
      }
    }

    const enSecMatches = line.matchAll(
      /\b(?:Section|Sec\.?)\s+([^\s,.;:)(]+)/gi
    );
    for (const m of enSecMatches) {
      const refTok = m[1] ?? '';
      if (
        /[\u0980-\u09FF]/.test(refTok) ||
        !/^\d+[A-Za-z]?$/.test(refTok)
      ) {
        pushFlag({
          code: 'suspicious_section_ref',
          severity: 'high',
          lineNumber,
          excerpt: m[0],
          message: `Suspicious English section reference "${m[0]}" on line ${lineNumber}.`,
        });
      }
    }

    // 6. Track table leading serial numbers when tabular rows exist
    if (isTableLine) {
      const firstCell = line.split('|')[0]?.trim() ?? '';
      const serialCandidate = firstCell.replace(/[।.)\]]+$/g, '').trim();
      const parsedSerial = parseBengaliOrAsciiInt(serialCandidate);
      if (parsedSerial !== null && parsedSerial > 0 && parsedSerial <= 500) {
        tableSerialNumbers.push({
          lineNumber,
          value: parsedSerial,
          raw: firstCell,
        });
      } else if (
        firstCell.length > 0 &&
        firstCell.length <= 8 &&
        !/^(?:ক্রমিক|নং|sl|serial)/i.test(firstCell)
      ) {
        zeroOrBadSerialRows.push({ lineNumber, excerpt: firstCell });
        if (tableSerialNumbers.length >= 2) {
          pushFlag({
            code: 'table_serial_anomaly',
            severity: 'high',
            lineNumber,
            excerpt: firstCell,
            message: `Table row ${lineNumber} leading serial column "${firstCell}" could not be parsed as a valid serial number.`,
          });
        }
      }
    }
  }

  // Aggregate orphan matra & trailing hasanta so isolated formatting spacing warns gently, while repeated breaks fail page
  if (orphanMatraHits.length >= 3) {
    pushFlag({
      code: 'malformed_bangla_glyph',
      severity: 'high',
      lineNumber: orphanMatraHits[0].lineNumber,
      excerpt: orphanMatraHits[0].excerpt,
      message: `${orphanMatraHits.length} lines have orphaned Bengali vowel signs/matras (starts at line ${orphanMatraHits[0].lineNumber}).`,
    });
  } else if (orphanMatraHits.length > 0) {
    pushFlag({
      code: 'malformed_bangla_glyph',
      severity: 'medium',
      lineNumber: orphanMatraHits[0].lineNumber,
      excerpt: orphanMatraHits[0].excerpt,
      message: `Minor matra spacing quirk on ${orphanMatraHits.length} line(s) (e.g. line ${orphanMatraHits[0].lineNumber}) — verify conjunct spacing visually.`,
    });
  }

  if (trailingHasantaHits.length >= 3) {
    pushFlag({
      code: 'malformed_bangla_glyph',
      severity: 'high',
      lineNumber: trailingHasantaHits[0].lineNumber,
      excerpt: trailingHasantaHits[0].excerpt,
      message: `${trailingHasantaHits.length} lines end tokens with broken non-khanda hasanta (starts at line ${trailingHasantaHits[0].lineNumber}).`,
    });
  } else if (trailingHasantaHits.length > 0) {
    pushFlag({
      code: 'malformed_bangla_glyph',
      severity: 'medium',
      lineNumber: trailingHasantaHits[0].lineNumber,
      excerpt: trailingHasantaHits[0].excerpt,
      message: `Isolated trailing hasanta on ${trailingHasantaHits.length} line(s) (e.g. line ${trailingHasantaHits[0].lineNumber}) — check conjunct/punctuation.`,
    });
  }

  // Verify table serial continuity (e.g. 22..47) or invalid serial columns (e.g. repeated '০')
  if (
    zeroOrBadSerialRows.length >= 2 &&
    (tableSerialNumbers.length >= 1 || params.tableDetected)
  ) {
    const firstBad = zeroOrBadSerialRows[0];
    pushFlag({
      code: 'table_serial_anomaly',
      severity: 'high',
      lineNumber: firstBad.lineNumber,
      excerpt: zeroOrBadSerialRows
        .slice(0, 4)
        .map((r) => r.excerpt)
        .join(', '),
      message: `Table serial column contains ${zeroOrBadSerialRows.length} invalid/unreadable serial entries (${zeroOrBadSerialRows
        .slice(0, 3)
        .map((r) => `"${r.excerpt}"`)
        .join(', ')}). Verify serial numbers against the original page.`,
    });
  } else if (tableSerialNumbers.length >= 3) {
    for (let i = 1; i < tableSerialNumbers.length; i += 1) {
      const prev = tableSerialNumbers[i - 1];
      const curr = tableSerialNumbers[i];
      if (curr.value <= prev.value || curr.value - prev.value > 1) {
        pushFlag({
          code: 'table_serial_anomaly',
          severity: 'high',
          lineNumber: curr.lineNumber,
          excerpt: `${prev.raw} -> ${curr.raw}`,
          message: `Table serial jump or out-of-order sequence detected (${prev.raw} -> ${curr.raw} on line ${curr.lineNumber}). Check for missed or misread rows.`,
        });
      }
    }
  } else if (params.tableDetected && nonEmptyPipeRows < 3) {
    pushFlag({
      code: 'table_serial_anomaly',
      severity: 'high',
      message:
        'Tabular layout was detected on this page, but structured row/column separation appears incomplete. Re-run with Table-Aware OCR or inspect manually.',
    });
  }

  // 7. Word-level low-confidence check tuned for Bengali LSTM conjunct scores
  if (Array.isArray(params.words) && params.words.length >= 5) {
    const meaningfulWords = params.words.filter(
      (w) =>
        w.text.trim().length > 1 ||
        /[\u0980-\u09FFA-Za-z0-9০-৯]/.test(w.text)
    );
    const sampleSet = meaningfulWords.length >= 5 ? meaningfulWords : params.words;
    const severeLowWords = sampleSet.filter(
      (w) => typeof w.confidence === 'number' && w.confidence < 55
    );
    const modLowWords = sampleSet.filter(
      (w) => typeof w.confidence === 'number' && w.confidence < 65
    );
    const severeRatio = severeLowWords.length / sampleSet.length;
    const modRatio = modLowWords.length / sampleSet.length;
    const meanConf =
      sampleSet.reduce(
        (sum, w) => sum + (typeof w.confidence === 'number' ? w.confidence : 0),
        0
      ) / sampleSet.length;

    if (severeRatio >= 0.25 || modRatio >= 0.35 || (meanConf < 65 && modRatio >= 0.2)) {
      pushFlag({
        code: 'low_word_confidence',
        severity: 'high',
        excerpt: (severeLowWords.length > 0 ? severeLowWords : modLowWords)
          .slice(0, 4)
          .map((w) => w.text)
          .join(' '),
        message: `${Math.round(
          modRatio * 100
        )}% of words scored below 65% (${severeLowWords.length} severely weak < 55%; mean word confidence ${Math.round(meanConf)}%).`,
      });
    } else if (modRatio >= 0.2) {
      pushFlag({
        code: 'low_word_confidence',
        severity: 'medium',
        excerpt: modLowWords
          .slice(0, 4)
          .map((w) => w.text)
          .join(' '),
        message: `${Math.round(
          modRatio * 100
        )}% of words (${modLowWords.length}/${sampleSet.length}) scored between 55–64% (common for Bengali conjuncts — verify underlined terms visually).`,
      });
    }
  }

  return flags;
}

/**
 * Calibrates raw Tesseract confidence against Bengali script coherence,
 * word-confidence distribution, legal reference checks, and table row integrity
 * without double-penalizing the same signal.
 */
export function calibrateOcrPageQuality(
  input: CalibrateOcrInput
): CalibratedOcrResult {
  const normalizedText = normalizeOcrParagraphText(input.text);
  const rawConfidence = Number.isFinite(input.rawConfidence)
    ? Math.max(0, Math.min(100, Math.round(input.rawConfidence)))
    : 0;
  const threshold = input.confidenceThreshold ?? 75;

  const suspiciousFlags = detectSuspiciousOcrIssues({
    text: normalizedText,
    ocrMode: input.ocrMode,
    words: input.words,
    tableDetected: input.tableDetected,
  });

  if (normalizedText.length < 15) {
    const capped =
      normalizedText.length < 5
        ? Math.min(rawConfidence, 25)
        : Math.min(rawConfidence, threshold - 1);
    return {
      normalizedText,
      rawConfidence,
      calibratedConfidence: capped,
      suspiciousFlags,
      uncertain: true,
      uncertainReason:
        suspiciousFlags[0]?.message ||
        'OCR returned minimal or empty text.',
    };
  }

  // Compute Bengali script & meaningful character ratio
  const meaningfulChars = (
    normalizedText.match(/[\u0980-\u09FFA-Za-z0-9০-৯]/g) ?? []
  ).length;
  const nonSpaceChars = normalizedText.replace(/\s+/g, '').length;
  const symbolNoiseRatio =
    nonSpaceChars > 0 ? 1 - meaningfulChars / nonSpaceChars : 1;

  let penalty = 0;

  if (symbolNoiseRatio > 0.28) {
    penalty += Math.min(20, Math.round((symbolNoiseRatio - 0.2) * 45));
  }

  const highFlags = suspiciousFlags.filter((f) => f.severity === 'high');
  const medFlags = suspiciousFlags.filter((f) => f.severity === 'medium');
  const hasHighWordConfFlag = highFlags.some(
    (f) => f.code === 'low_word_confidence'
  );

  // Apply gentle word-mean discrepancy penalty ONLY if not already penalized via a high low_word_confidence flag
  if (
    !hasHighWordConfFlag &&
    Array.isArray(input.words) &&
    input.words.length >= 5
  ) {
    const meanWordConf =
      input.words.reduce((sum, w) => sum + (w.confidence || 0), 0) /
      input.words.length;
    if (rawConfidence - meanWordConf > 10) {
      penalty += Math.min(10, Math.round((rawConfidence - meanWordConf - 10) * 0.4));
    }
  }

  penalty += Math.min(32, highFlags.length * 14);
  penalty += Math.min(10, medFlags.length * 4);

  if (
    input.tableDetected &&
    typeof input.tableRowCount === 'number' &&
    input.tableRowCount >= 4 &&
    !normalizedText.includes(' | ')
  ) {
    penalty += 12;
  }

  const hasCoverageGap = Boolean(
    input.hasCoverageGap ||
      (typeof input.textCoverageRatio === 'number' && input.textCoverageRatio < 0.65)
  );

  let completenessWarning: string | undefined;
  if (hasCoverageGap) {
    const coveragePct = Math.round((input.textCoverageRatio ?? 0.5) * 100);
    completenessWarning = `Warning: Significant original page regions contain no recognized text (text coverage ratio: ${coveragePct}%). Verify paragraphs against original page in side-by-side view.`;
    suspiciousFlags.push({
      code: 'missing_text_coverage_gap',
      severity: 'high',
      message: completenessWarning,
    });
    penalty += 22;
  }

  let calibratedConfidence = Math.max(0, Math.min(100, rawConfidence - penalty));

  // Enforce: high raw confidence cannot mask genuine high-severity legal/Bengali errors
  const finalHighFlags = suspiciousFlags.filter((f) => f.severity === 'high');
  if (finalHighFlags.length > 0) {
    calibratedConfidence = Math.min(calibratedConfidence, threshold - 1);
  }

  const uncertain =
    calibratedConfidence < threshold || finalHighFlags.length > 0 || hasCoverageGap;

  const uncertainReason = uncertain
    ? finalHighFlags[0]?.message ||
      completenessWarning ||
      `Calibrated OCR quality (${calibratedConfidence}%) is below ${threshold}%.`
    : undefined;

  return {
    normalizedText,
    rawConfidence,
    calibratedConfidence,
    suspiciousFlags,
    uncertain,
    uncertainReason,
    completenessWarning,
    textCoverageRatio: input.textCoverageRatio,
  };
}

export interface NonDestructiveRecalibrationResult {
  pages: ExtractedPdfPage[];
  totalOcrPages: number;
  beforeUncertainCount: number;
  afterUncertainCount: number;
  avgBeforeConfidence: number;
  avgAfterConfidence: number;
  changedPagesCount: number;
}

/**
 * Non-destructively re-evaluates persisted page OCR quality and flags without
 * altering original extracted text, extractionMethod, or verificationStatus.
 */
export function recalibratePagesNonDestructive(
  pages: ExtractedPdfPage[],
  options?: { confidenceThreshold?: number }
): NonDestructiveRecalibrationResult {
  const safePages = Array.isArray(pages) ? pages : [];
  const threshold = options?.confidenceThreshold ?? 75;

  let totalOcrPages = 0;
  let beforeUncertainCount = 0;
  let afterUncertainCount = 0;
  let beforeSum = 0;
  let afterSum = 0;
  let changedPagesCount = 0;

  const updatedPages: ExtractedPdfPage[] = safePages.map((page) => {
    if (page.extractionMethod !== 'OCR') {
      return page;
    }

    totalOcrPages += 1;
    const prevConf =
      typeof page.ocrConfidence === 'number' ? page.ocrConfidence : 0;
    const rawConf =
      typeof page.rawOcrConfidence === 'number'
        ? page.rawOcrConfidence
        : prevConf;
    if (page.uncertain) {
      beforeUncertainCount += 1;
    }
    beforeSum += prevConf;

    // Preserve any true low coverage ratio (< 0.65), but drop stale DPI-blind gap warnings when coverageRatio was >= 0.65 and page text is substantial
    const persistedRatio =
      typeof page.textCoverageRatio === 'number'
        ? page.textCoverageRatio
        : undefined;
    const inferredCoverageGap =
      (typeof persistedRatio === 'number' && persistedRatio < 0.65) ||
      page.text.trim().length < 40;

    const recalibrated = calibrateOcrPageQuality({
      text: page.text,
      rawConfidence: rawConf,
      ocrMode: page.ocrMode ?? 'ben_first',
      tableDetected: page.tableDetected,
      confidenceThreshold: threshold,
      textCoverageRatio: persistedRatio,
      hasCoverageGap: inferredCoverageGap,
    });

    if (recalibrated.uncertain) {
      afterUncertainCount += 1;
    }
    afterSum += recalibrated.calibratedConfidence;

    if (
      recalibrated.calibratedConfidence !== prevConf ||
      Boolean(recalibrated.uncertain) !== Boolean(page.uncertain)
    ) {
      changedPagesCount += 1;
    }

    return {
      ...page,
      // Never modify text, originalOcrText, extractionMethod, or verificationStatus
      rawOcrConfidence: rawConf,
      ocrConfidence: recalibrated.calibratedConfidence,
      suspiciousFlags: recalibrated.suspiciousFlags,
      uncertain: recalibrated.uncertain,
      uncertainReason: recalibrated.uncertainReason,
      completenessWarning: recalibrated.completenessWarning,
      verificationStatus: page.verificationStatus ?? 'Pending Verification',
    };
  });

  return {
    pages: updatedPages,
    totalOcrPages,
    beforeUncertainCount,
    afterUncertainCount,
    avgBeforeConfidence:
      totalOcrPages > 0 ? Math.round(beforeSum / totalOcrPages) : 0,
    avgAfterConfidence:
      totalOcrPages > 0 ? Math.round(afterSum / totalOcrPages) : 0,
    changedPagesCount,
  };
}
