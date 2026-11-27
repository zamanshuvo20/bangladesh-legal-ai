import type {
  BanglaEncodingReport,
  DetectedLegalSection,
  ExtractedPdfPage,
  LegalVerificationStatus,
  OcrProcessingMode,
  OcrSuspiciousFlag,
  PageExtractionSummary,
} from '../types/legal';
import {
  calibrateOcrPageQuality,
  detectSuspiciousOcrIssues,
} from './ocrCalibration.ts';

export const MAX_LEGAL_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
export const UNCERTAIN_OCR_CONFIDENCE_THRESHOLD = 75;

export function sanitizeStorageFileName(fileName: string): string {
  const base = fileName.trim().split(/[/\\]/).pop() || 'document.pdf';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  const ensured = cleaned.toLowerCase().endsWith('.pdf')
    ? cleaned
    : `${cleaned}.pdf`;
  return ensured.slice(0, 200);
}

export function validatePdfUploadMeta(params: {
  fileName: string;
  mimeType?: string;
  sizeBytes: number;
  headerAscii?: string;
}): { valid: true } | { valid: false; error: string } {
  const name = params.fileName.trim().toLowerCase();
  if (!name.endsWith('.pdf') && params.mimeType !== 'application/pdf') {
    return { valid: false, error: 'Only PDF (.pdf) documents are allowed.' };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { valid: false, error: 'Uploaded PDF file is empty.' };
  }
  if (params.sizeBytes > MAX_LEGAL_PDF_BYTES) {
    return {
      valid: false,
      error: 'PDF file exceeds the 15 MB maximum upload limit.',
    };
  }
  if (
    typeof params.headerAscii === 'string' &&
    !params.headerAscii.startsWith('%PDF-')
  ) {
    return {
      valid: false,
      error: 'Invalid PDF signature. Please upload an authentic PDF file.',
    };
  }
  return { valid: true };
}

export function detectTextLanguage(text: string): 'en' | 'bn' | 'bilingual' {
  const hasBangla = /[\u0980-\u09FF]/.test(text);
  const hasEnglish = /[A-Za-z]{2,}/.test(text);
  if (hasBangla && hasEnglish) return 'bilingual';
  if (hasBangla) return 'bn';
  return 'en';
}

// Legacy Bijoy / SutonnyMJ / ANSI-mapped glyph markers embedded inside ASCII words
const BIJOY_MIXED_TOKEN_REGEX =
  /(?:[A-Za-z0-9`~^|][†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›¤¡¢£¥¦¯±²³´µ¶·¸¹º»¼½¾¿`~^|]+[A-Za-z0-9`~^|†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›]*|[†‡¨©ªÖ×ØÞßÀ-ÿšœŸŽžŠŒƒ‰‹›]+[A-Za-z0-9`~^|]+)/g;

const BIJOY_KNOWN_LEXEMES_REGEX =
  /\b(?:evsjv|aviv|cÖ_g|Aa¨vq|gš¿Yvjq|miKvi|AvBb|kªg|†M‡RU|‡M‡RU|evsjv‡`k)\b/g;

// Bangla dependent vowel signs (kars) or hasanta appearing at word start instead of after a consonant
const ORPHANED_BANGLA_MATRA_REGEX =
  /(?:^|[\s(\["'“‘])[\u09BE-\u09CD\u09D7\u0981-\u0983]/g;

export function analyzeBanglaEncodingQuality(
  pagesOrText: ExtractedPdfPage[] | string
): BanglaEncodingReport {
  const pages: ExtractedPdfPage[] = Array.isArray(pagesOrText)
    ? pagesOrText.map((p, idx) => ({
        pageNumber:
          typeof p?.pageNumber === 'number' && p.pageNumber > 0
            ? p.pageNumber
            : idx + 1,
        text: typeof p?.text === 'string' ? p.text : '',
      }))
    : [
        {
          pageNumber: 1,
          text: typeof pagesOrText === 'string' ? pagesOrText : '',
        },
      ];

  const combinedText = pages.map((p) => p.text).join('\n').trim();
  if (!combinedText) {
    return {
      status: 'no_text_layer',
      hasCorruptedBangla: false,
      suspectedBijoyEncoding: false,
      affectedPages: [],
      banglaUnicodeCharCount: 0,
      corruptedTokenCount: 0,
      replacementCharCount: 0,
      orphanedMatraCount: 0,
      sampleCorruptedTokens: [],
    };
  }

  let banglaUnicodeCharCount = 0;
  let corruptedTokenCount = 0;
  let replacementCharCount = 0;
  let orphanedMatraCount = 0;
  const affectedPages: number[] = [];
  const sampleSet = new Set<string>();

  for (const page of pages) {
    const txt = page.text;
    const bnChars = txt.match(/[\u0980-\u09FF]/g);
    if (bnChars) {
      banglaUnicodeCharCount += bnChars.length;
    }

    const replacementMatches = txt.match(/[\uFFFD\uE000-\uF8FF]/g);
    const pageReplacementCount = replacementMatches ? replacementMatches.length : 0;
    replacementCharCount += pageReplacementCount;

    const bijoyMatches = txt.match(BIJOY_MIXED_TOKEN_REGEX) ?? [];
    const lexemeMatches = txt.match(BIJOY_KNOWN_LEXEMES_REGEX) ?? [];
    const pageBijoyTokens = [...bijoyMatches, ...lexemeMatches];
    corruptedTokenCount += pageBijoyTokens.length;

    for (const tok of pageBijoyTokens) {
      if (sampleSet.size < 8) {
        sampleSet.add(tok.slice(0, 40));
      }
    }

    const orphanMatches = txt.match(ORPHANED_BANGLA_MATRA_REGEX);
    const pageOrphanCount = orphanMatches ? orphanMatches.length : 0;
    orphanedMatraCount += pageOrphanCount;

    if (
      pageReplacementCount >= 1 ||
      pageBijoyTokens.length >= 2 ||
      pageOrphanCount >= 3
    ) {
      affectedPages.push(page.pageNumber);
    }
  }

  const suspectedBijoyEncoding = corruptedTokenCount >= 2;
  const hasCorruptedBangla =
    replacementCharCount >= 1 ||
    suspectedBijoyEncoding ||
    orphanedMatraCount >= 3;

  if (!hasCorruptedBangla) {
    return {
      status: 'ok',
      hasCorruptedBangla: false,
      suspectedBijoyEncoding: false,
      affectedPages: [],
      banglaUnicodeCharCount,
      corruptedTokenCount,
      replacementCharCount,
      orphanedMatraCount,
      sampleCorruptedTokens: [],
    };
  }

  const pagePreview =
    affectedPages.length > 0
      ? ` (detected on ${
          affectedPages.length === 1 ? 'page' : 'pages'
        } ${affectedPages.slice(0, 10).join(', ')}${
          affectedPages.length > 10
            ? ` and ${affectedPages.length - 10} more`
            : ''
        })`
      : '';

  const reasons: string[] = [];
  if (suspectedBijoyEncoding) {
    reasons.push(
      'legacy Bijoy / SutonnyMJ / non-Unicode Bangla font encoding patterns'
    );
  }
  if (replacementCharCount > 0) {
    reasons.push(
      `${replacementCharCount} unreadable glyph replacement/PUA characters`
    );
  }
  if (orphanedMatraCount >= 3) {
    reasons.push(
      `${orphanedMatraCount} broken Bangla vowel-sign sequences`
    );
  }

  return {
    status: 'suspected_corrupted_bangla',
    hasCorruptedBangla: true,
    suspectedBijoyEncoding,
    affectedPages,
    banglaUnicodeCharCount,
    corruptedTokenCount,
    replacementCharCount,
    orphanedMatraCount,
    sampleCorruptedTokens: Array.from(sampleSet),
    warningMessage: `Potential Bangla font encoding issue detected${pagePreview}: found ${reasons.join(
      ' and '
    )}. No automatic Bijoy conversion was applied. Review and replace affected passages with verified Bangla Unicode before verifying or publishing any sections.`,
  };
}

export function hasCorruptedBanglaEncoding(text: string): boolean {
  return analyzeBanglaEncodingQuality(text).hasCorruptedBangla;
}

export interface PageEncodingAnalysis {
  pageNumber: number;
  hasCorruptedBangla: boolean;
  hasNoTextLayer: boolean;
  needsOcrFallback: boolean;
  banglaUnicodeCharCount: number;
  corruptedTokenCount: number;
  replacementCharCount: number;
  orphanedMatraCount: number;
  sampleTokens: string[];
  reason?: string;
}

export function analyzePageEncodingQuality(page: {
  pageNumber: number;
  text: string;
}): PageEncodingAnalysis {
  const pageNumber =
    typeof page?.pageNumber === 'number' && page.pageNumber > 0
      ? Math.round(page.pageNumber)
      : 1;
  const txt = typeof page?.text === 'string' ? page.text : '';
  const trimmed = txt.trim();

  if (!trimmed) {
    return {
      pageNumber,
      hasCorruptedBangla: false,
      hasNoTextLayer: true,
      needsOcrFallback: true,
      banglaUnicodeCharCount: 0,
      corruptedTokenCount: 0,
      replacementCharCount: 0,
      orphanedMatraCount: 0,
      sampleTokens: [],
      reason: 'No selectable text layer detected (scanned or image page).',
    };
  }

  const bnChars = txt.match(/[\u0980-\u09FF]/g);
  const banglaUnicodeCharCount = bnChars ? bnChars.length : 0;

  const replacementMatches = txt.match(/[\uFFFD\uE000-\uF8FF]/g);
  const replacementCharCount = replacementMatches ? replacementMatches.length : 0;

  const bijoyMatches = txt.match(BIJOY_MIXED_TOKEN_REGEX) ?? [];
  const lexemeMatches = txt.match(BIJOY_KNOWN_LEXEMES_REGEX) ?? [];
  const bijoyTokens = [...bijoyMatches, ...lexemeMatches];
  const corruptedTokenCount = bijoyTokens.length;

  const orphanMatches = txt.match(ORPHANED_BANGLA_MATRA_REGEX);
  const orphanedMatraCount = orphanMatches ? orphanMatches.length : 0;

  const hasCorruptedBangla =
    replacementCharCount >= 1 ||
    corruptedTokenCount >= 2 ||
    orphanedMatraCount >= 3;

  const reasons: string[] = [];
  if (corruptedTokenCount >= 2) {
    reasons.push('legacy Bijoy / SutonnyMJ glyph encoding detected');
  }
  if (replacementCharCount >= 1) {
    reasons.push(`${replacementCharCount} unreadable glyph replacement characters`);
  }
  if (orphanedMatraCount >= 3) {
    reasons.push(`${orphanedMatraCount} broken Bangla vowel-sign sequences`);
  }

  return {
    pageNumber,
    hasCorruptedBangla,
    hasNoTextLayer: false,
    needsOcrFallback: hasCorruptedBangla,
    banglaUnicodeCharCount,
    corruptedTokenCount,
    replacementCharCount,
    orphanedMatraCount,
    sampleTokens: Array.from(new Set(bijoyTokens.map((t) => t.slice(0, 40)))).slice(
      0,
      5
    ),
    reason: hasCorruptedBangla ? reasons.join('; ') : undefined,
  };
}

export function isUncertainOcrPage(page: ExtractedPdfPage): boolean {
  const trimmed = (page.text ?? '').trim();
  if (hasCorruptedBanglaEncoding(trimmed)) {
    return true;
  }
  if (page.extractionMethod === 'Manual Correction') {
    return trimmed.length === 0;
  }
  if (page.extractionMethod === 'OCR') {
    if (trimmed.length < 5) {
      return true;
    }
    if (page.uncertain === true) {
      return true;
    }
    if (
      typeof page.ocrConfidence !== 'number' ||
      page.ocrConfidence < UNCERTAIN_OCR_CONFIDENCE_THRESHOLD
    ) {
      return true;
    }
    const flags =
      Array.isArray(page.suspiciousFlags) && page.suspiciousFlags.length > 0
        ? page.suspiciousFlags
        : detectSuspiciousOcrIssues({
            text: trimmed,
            ocrMode: page.ocrMode,
            tableDetected: page.tableDetected,
          });
    if (flags.some((f) => f.severity === 'high')) {
      return true;
    }
    return false;
  }
  return trimmed.length === 0;
}

export function hasUncertainOcrResults(pages: ExtractedPdfPage[]): boolean {
  if (!Array.isArray(pages) || pages.length === 0) return true;
  return pages.some((p) => isUncertainOcrPage(p));
}

export function buildFullTextFromPages(pages: ExtractedPdfPage[]): string {
  const safePages = Array.isArray(pages) ? pages : [];
  return safePages
    .map((p, idx) => {
      const pageNum =
        typeof p?.pageNumber === 'number' && p.pageNumber > 0
          ? Math.round(p.pageNumber)
          : idx + 1;
      const body = (typeof p?.text === 'string' ? p.text : '')
        .normalize('NFC')
        .trim();
      return `--- Page ${pageNum} ---\n${body}`;
    })
    .join('\n\n')
    .trim();
}

export function splitTextIntoPages(
  fullText: string,
  existingSummaries?: PageExtractionSummary[]
): ExtractedPdfPage[] {
  const summaryMap = new Map<number, PageExtractionSummary>();
  if (Array.isArray(existingSummaries)) {
    for (const item of existingSummaries) {
      if (item && typeof item.pageNumber === 'number' && item.pageNumber > 0) {
        summaryMap.set(item.pageNumber, item);
      }
    }
  }

  const text = typeof fullText === 'string' ? fullText : '';
  const markerRegex = /^---\s*Page\s+(\d+)\s*---\s*$/gm;
  const matches = Array.from(text.matchAll(markerRegex));

  const rawPages: Array<{ pageNumber: number; text: string }> = [];
  if (matches.length === 0) {
    rawPages.push({ pageNumber: 1, text: text.trim() });
  } else {
    for (let i = 0; i < matches.length; i += 1) {
      const match = matches[i];
      const pageNumber = Number(match[1]) || i + 1;
      const start = (match.index ?? 0) + match[0].length;
      const end =
        i + 1 < matches.length
          ? (matches[i + 1].index ?? text.length)
          : text.length;
      rawPages.push({
        pageNumber,
        text: text.slice(start, end).trim(),
      });
    }
  }

  return rawPages.map((p) => {
    const meta = summaryMap.get(p.pageNumber);
    const analysis = analyzePageEncodingQuality(p);
    const method = meta?.extractionMethod ?? 'Native PDF Text';
    const suspiciousFlags =
      method === 'OCR' || method === 'Manual Correction'
        ? detectSuspiciousOcrIssues({
            text: p.text,
            ocrMode: meta?.ocrMode,
            tableDetected: meta?.ocrMode === 'table_aware',
          })
        : [];
    const page: ExtractedPdfPage = {
      pageNumber: p.pageNumber,
      text: p.text,
      extractionMethod: method,
      ocrConfidence: meta?.ocrConfidence,
      rawOcrConfidence: meta?.rawOcrConfidence,
      ocrMode: meta?.ocrMode,
      dpi: meta?.dpi,
      hadCorruptedNativeText:
        meta?.hadCorruptedNativeText ?? analysis.hasCorruptedBangla,
      hasCorruptedBangla: analysis.hasCorruptedBangla,
      needsOcrFallback: analysis.needsOcrFallback,
      uncertainReason: meta?.uncertainReason,
      suspiciousFlags,
      tableDetected: meta?.ocrMode === 'table_aware',
      corruptedReason: analysis.reason,
    };
    page.uncertain = meta?.uncertain ?? isUncertainOcrPage(page);
    if (method === 'OCR') {
      page.uncertain = isUncertainOcrPage(page);
    }
    return page;
  });
}

export function buildPageExtractionSummaries(
  pages: ExtractedPdfPage[]
): PageExtractionSummary[] {
  const safePages = Array.isArray(pages) ? pages.slice(0, 500) : [];
  return safePages.map((p, idx) => {
    const pageNumber =
      typeof p.pageNumber === 'number' && p.pageNumber > 0
        ? Math.round(p.pageNumber)
        : idx + 1;
    const summary: PageExtractionSummary = {
      pageNumber,
      extractionMethod: p.extractionMethod ?? 'Native PDF Text',
    };
    if (typeof p.ocrConfidence === 'number' && Number.isFinite(p.ocrConfidence)) {
      summary.ocrConfidence = Math.max(
        0,
        Math.min(100, Math.round(p.ocrConfidence))
      );
    }
    if (
      typeof p.rawOcrConfidence === 'number' &&
      Number.isFinite(p.rawOcrConfidence)
    ) {
      summary.rawOcrConfidence = Math.max(
        0,
        Math.min(100, Math.round(p.rawOcrConfidence))
      );
    }
    if (
      p.ocrMode === 'ben_first' ||
      p.ocrMode === 'ben_eng' ||
      p.ocrMode === 'table_aware'
    ) {
      summary.ocrMode = p.ocrMode;
    }
    if (typeof p.dpi === 'number' && Number.isFinite(p.dpi) && p.dpi >= 72) {
      summary.dpi = Math.round(p.dpi);
    }
    if (typeof p.hadCorruptedNativeText === 'boolean') {
      summary.hadCorruptedNativeText = p.hadCorruptedNativeText;
    }
    const flagCount = Array.isArray(p.suspiciousFlags)
      ? p.suspiciousFlags.length
      : 0;
    if (flagCount > 0) {
      summary.suspiciousFlagCount = flagCount;
    }
    const uncertain = isUncertainOcrPage(p);
    if (uncertain) {
      summary.uncertain = true;
      const reason = p.uncertainReason || p.suspiciousFlags?.[0]?.message;
      if (reason) {
        summary.uncertainReason = reason.slice(0, 300);
      }
    }
    if (p.completenessWarning) {
      summary.completenessWarning = p.completenessWarning;
    }
    if (typeof p.textCoverageRatio === 'number' && Number.isFinite(p.textCoverageRatio)) {
      summary.textCoverageRatio = p.textCoverageRatio;
    }
    return summary;
  });
}

export interface MergeOcrPageInput {
  pageNumber: number;
  text: string;
  confidence: number;
  rawConfidence?: number;
  ocrMode?: OcrProcessingMode;
  dpi?: number;
  tableDetected?: boolean;
  suspiciousFlags?: OcrSuspiciousFlag[];
  uncertain?: boolean;
  uncertainReason?: string;
  completenessWarning?: string;
  textCoverageRatio?: number;
}

export function mergeOcrResultsIntoPages(
  nativePages: ExtractedPdfPage[],
  ocrResults: MergeOcrPageInput[]
): ExtractedPdfPage[] {
  const ocrMap = new Map<number, MergeOcrPageInput>();
  for (const res of ocrResults) {
    if (res && typeof res.pageNumber === 'number' && res.pageNumber > 0) {
      ocrMap.set(res.pageNumber, res);
    }
  }

  return nativePages.map((nativePage, idx) => {
    const pageNumber =
      typeof nativePage.pageNumber === 'number' && nativePage.pageNumber > 0
        ? nativePage.pageNumber
        : idx + 1;
    const nativeAnalysis = analyzePageEncodingQuality({
      pageNumber,
      text: nativePage.text,
    });
    const ocr = ocrMap.get(pageNumber);

    if (!ocr) {
      const preserved: ExtractedPdfPage = {
        ...nativePage,
        pageNumber,
        extractionMethod: nativePage.extractionMethod ?? 'Native PDF Text',
        hasCorruptedBangla: nativeAnalysis.hasCorruptedBangla,
        hadCorruptedNativeText:
          nativePage.hadCorruptedNativeText ?? nativeAnalysis.hasCorruptedBangla,
        needsOcrFallback: nativeAnalysis.needsOcrFallback,
        corruptedReason: nativeAnalysis.reason,
      };
      preserved.uncertain = isUncertainOcrPage(preserved);
      return preserved;
    }

    const ocrMode: OcrProcessingMode = ocr.ocrMode ?? 'ben_first';
    const rawConf =
      typeof ocr.rawConfidence === 'number' && Number.isFinite(ocr.rawConfidence)
        ? Math.max(0, Math.min(100, Math.round(ocr.rawConfidence)))
        : Math.max(0, Math.min(100, Math.round(ocr.confidence || 0)));

    const calibrated = calibrateOcrPageQuality({
      text: typeof ocr.text === 'string' ? ocr.text : '',
      rawConfidence: rawConf,
      ocrMode,
      tableDetected: ocr.tableDetected,
      confidenceThreshold: UNCERTAIN_OCR_CONFIDENCE_THRESHOLD,
      textCoverageRatio: ocr.textCoverageRatio,
    });

    // If caller supplied pre-calibrated confidence/flags with word-level data, preserve the stricter score
    const finalConfidence =
      typeof ocr.confidence === 'number' && Number.isFinite(ocr.confidence)
        ? Math.min(
            Math.max(0, Math.min(100, Math.round(ocr.confidence))),
            calibrated.calibratedConfidence
          )
        : calibrated.calibratedConfidence;

    const combinedFlags =
      Array.isArray(ocr.suspiciousFlags) && ocr.suspiciousFlags.length > 0
        ? ocr.suspiciousFlags
        : calibrated.suspiciousFlags;

    const ocrAnalysis = analyzePageEncodingQuality({
      pageNumber,
      text: calibrated.normalizedText,
    });

    const merged: ExtractedPdfPage = {
      pageNumber,
      text: calibrated.normalizedText,
      extractionMethod: 'OCR',
      ocrConfidence: finalConfidence,
      rawOcrConfidence: rawConf,
      ocrMode,
      dpi: ocr.dpi,
      hadCorruptedNativeText:
        nativePage.hadCorruptedNativeText ?? nativeAnalysis.hasCorruptedBangla,
      hasCorruptedBangla: ocrAnalysis.hasCorruptedBangla,
      needsOcrFallback: false,
      tableDetected: Boolean(ocr.tableDetected || ocrMode === 'table_aware'),
      suspiciousFlags: combinedFlags,
      uncertainReason: ocr.uncertainReason ?? calibrated.uncertainReason,
      completenessWarning: ocr.completenessWarning ?? calibrated.completenessWarning,
      textCoverageRatio: ocr.textCoverageRatio ?? calibrated.textCoverageRatio,
      corruptedReason: ocrAnalysis.reason,
    };
    merged.uncertain =
      Boolean(ocr.uncertain || calibrated.uncertain) ||
      isUncertainOcrPage(merged);
    return merged;
  });
}

export function detectActNameFromPages(
  pages: ExtractedPdfPage[],
  fallbackActName?: string
): string {
  const sample = pages
    .slice(0, 2)
    .map((p) => p.text.normalize('NFC'))
    .join('\n');

  const bnMatch = sample.match(/বাংলাদেশ\s+শ্রম\s+আইন[,।\s]*[০-৯0-9]{4}/);
  if (bnMatch) {
    return bnMatch[0].trim();
  }

  const enMatch = sample.match(
    /(?:The\s+)?Bangladesh\s+Labour\s+Act,?\s*2006/i
  );
  if (enMatch) {
    return enMatch[0].replace(/\s+/g, ' ').trim();
  }

  const genericActMatch = sample.match(
    /^[A-Z][A-Za-z0-9,\s]{4,100}Act,?\s*\d{4}/m
  );
  if (genericActMatch) {
    return genericActMatch[0].trim();
  }

  return fallbackActName?.trim() || 'Bangladesh Labour Act, 2006';
}

function splitLineLanguages(lines: string[]): {
  contentBangla: string;
  contentEnglish: string;
} {
  const bnLines: string[] = [];
  const enLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const hasBangla = /[\u0980-\u09FF]/.test(line);
    const hasLatin = /[A-Za-z]/.test(line);

    if (hasBangla && !hasLatin) {
      bnLines.push(line);
    } else if (hasBangla && hasLatin) {
      bnLines.push(line);
    } else {
      enLines.push(line);
    }
  }

  return {
    contentBangla: bnLines.join('\n').trim(),
    contentEnglish: enLines.join('\n').trim(),
  };
}

const EN_CHAPTER_REGEX =
  /^(CHAPTER\s+(?:[IVXLCDM]+|\d+))\s*[:.—–-]?\s*(.*)$/i;
const BN_CHAPTER_REGEX =
  /^((?:প্রথম|দ্বিতীয়|দ্বিতীয়|তৃতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|একাদশ|দ্বাদশ|[০-৯\d]+)\s*অধ্যায়|অধ্যায়\s*[-:—–]?\s*[০-৯\d]+)\s*[:।.—–-]?\s*(.*)$/;
const EN_SECTION_WITH_PREFIX_REGEX =
  /^(?:Section|Sec\.?)\s+(\d+[A-Za-z]?)\s*[.:—–-]?\s*(.*)$/i;
const EN_SECTION_NUMBERED_REGEX =
  /^(\d+[A-Za-z]?)\.\s+([A-Z][^\n]{2,160})$/;
const BN_SECTION_WITH_PREFIX_REGEX =
  /^ধারা\s+([০-৯\d]+[ক-হ]?)\s*[.:।—–-]?\s*(.*)$/;
const BN_SECTION_NUMBERED_REGEX =
  /^([০-৯]+[ক-হ]?)।\s*([^\n]{2,160})$/;

export function parseExtractedLegalPages(
  pages: ExtractedPdfPage[],
  actNameOverride?: string
): {
  actName: string;
  sourceLanguage: 'en' | 'bn' | 'bilingual';
  fullText: string;
  sections: DetectedLegalSection[];
  encodingReport: BanglaEncodingReport;
} {
  const safePages = Array.isArray(pages) ? pages : [];
  const normalizedPages = safePages.map((p, idx) => ({
    pageNumber:
      typeof p?.pageNumber === 'number' && p.pageNumber > 0
        ? p.pageNumber
        : idx + 1,
    text: (typeof p?.text === 'string' ? p.text : '').normalize('NFC'),
  }));

  const fullText = normalizedPages
    .map((p) => `--- Page ${p.pageNumber} ---\n${p.text.trim()}`)
    .join('\n\n')
    .trim();

  const actName = detectActNameFromPages(normalizedPages, actNameOverride);
  const sourceLanguage = detectTextLanguage(fullText);
  const encodingReport = analyzeBanglaEncodingQuality(normalizedPages);

  let currentChapterNumber = 'Chapter I';
  let currentChapterTitle = actName;
  let expectingChapterTitle = false;

  interface WorkingSection {
    actName: string;
    chapterNumber: string;
    chapterTitle: string;
    sectionNumber: string;
    sectionTitle: string;
    sourcePage: number;
    lines: string[];
  }

  const workingSections: WorkingSection[] = [];
  let activeSection: WorkingSection | null = null;

  const flushActive = () => {
    if (activeSection) {
      workingSections.push(activeSection);
      activeSection = null;
    }
  };

  for (const page of normalizedPages) {
    const lines = page.text.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (expectingChapterTitle) {
        if (
          !EN_SECTION_WITH_PREFIX_REGEX.test(line) &&
          !BN_SECTION_WITH_PREFIX_REGEX.test(line) &&
          !EN_SECTION_NUMBERED_REGEX.test(line) &&
          !BN_SECTION_NUMBERED_REGEX.test(line)
        ) {
          currentChapterTitle = line.slice(0, 200);
          expectingChapterTitle = false;
          continue;
        }
        expectingChapterTitle = false;
      }

      const enChapter = line.match(EN_CHAPTER_REGEX);
      if (enChapter) {
        flushActive();
        currentChapterNumber = enChapter[1].replace(/\s+/g, ' ').trim();
        if (enChapter[2]?.trim()) {
          currentChapterTitle = enChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = currentChapterNumber;
          expectingChapterTitle = true;
        }
        continue;
      }

      const bnChapter = line.match(BN_CHAPTER_REGEX);
      if (bnChapter) {
        flushActive();
        currentChapterNumber = bnChapter[1].replace(/\s+/g, ' ').trim();
        if (bnChapter[2]?.trim()) {
          currentChapterTitle = bnChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = currentChapterNumber;
          expectingChapterTitle = true;
        }
        continue;
      }

      const enSecPrefixed = line.match(EN_SECTION_WITH_PREFIX_REGEX);
      if (enSecPrefixed) {
        flushActive();
        const secNum = `Section ${enSecPrefixed[1]}`;
        const secTitle = enSecPrefixed[2]?.trim() || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: secTitle !== secNum ? [] : [],
        };
        continue;
      }

      const bnSecPrefixed = line.match(BN_SECTION_WITH_PREFIX_REGEX);
      if (bnSecPrefixed) {
        flushActive();
        const secNum = `ধারা ${bnSecPrefixed[1]}`;
        const secTitle = bnSecPrefixed[2]?.trim() || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: [],
        };
        continue;
      }

      const enSecNum = line.match(EN_SECTION_NUMBERED_REGEX);
      if (enSecNum) {
        flushActive();
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `Section ${enSecNum[1]}`,
          sectionTitle: enSecNum[2].trim().slice(0, 300),
          sourcePage: page.pageNumber,
          lines: [],
        };
        continue;
      }

      const bnSecNum = line.match(BN_SECTION_NUMBERED_REGEX);
      if (bnSecNum) {
        flushActive();
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `ধারা ${bnSecNum[1]}`,
          sectionTitle: bnSecNum[2].trim().slice(0, 300),
          sourcePage: page.pageNumber,
          lines: [],
        };
        continue;
      }

      if (activeSection) {
        activeSection.lines.push(line);
      }
    }
  }

  flushActive();

  const sections: DetectedLegalSection[] = workingSections
    .map((sec, idx) => {
      const { contentBangla, contentEnglish } = splitLineLanguages(sec.lines);
      return {
        id: `detected-${idx + 1}`,
        actName: sec.actName,
        chapterNumber: sec.chapterNumber,
        chapterTitle: sec.chapterTitle,
        sectionNumber: sec.sectionNumber,
        sectionTitle: sec.sectionTitle,
        contentBangla,
        contentEnglish,
        sourcePage: sec.sourcePage,
      };
    })
    .filter(
      (sec) =>
        sec.contentBangla.length >= 5 || sec.contentEnglish.length >= 5
    );

  return {
    actName,
    sourceLanguage,
    fullText,
    sections,
    encodingReport,
  };
}

export interface LegalSectionSaveInput {
  actName: string;
  chapterNumber: string;
  chapterTitle: string;
  sectionNumber: string;
  sectionTitle: string;
  contentBangla: string;
  contentEnglish: string;
  sourceDocumentId?: string;
  sourcePage: number;
  verificationStatus: LegalVerificationStatus;
}

export function validateLegalSectionSaveInput(
  input: LegalSectionSaveInput
): { valid: true; data: LegalSectionSaveInput } | { valid: false; error: string } {
  const actName = input.actName.trim();
  const chapterNumber = input.chapterNumber.trim();
  const chapterTitle = input.chapterTitle.trim();
  const sectionNumber = input.sectionNumber.trim();
  const sectionTitle = input.sectionTitle.trim();
  const contentBangla = input.contentBangla.trim();
  const contentEnglish = input.contentEnglish.trim();

  if (actName.length < 2 || actName.length > 200) {
    return { valid: false, error: 'Act name must be 2–200 characters.' };
  }
  if (chapterNumber.length < 1 || chapterNumber.length > 64) {
    return { valid: false, error: 'Chapter number is required.' };
  }
  if (chapterTitle.length < 1 || chapterTitle.length > 200) {
    return { valid: false, error: 'Chapter title is required.' };
  }
  if (sectionNumber.length < 1 || sectionNumber.length > 64) {
    return { valid: false, error: 'Section number is required.' };
  }
  if (sectionTitle.length < 1 || sectionTitle.length > 300) {
    return { valid: false, error: 'Section title is required.' };
  }
  if (contentBangla.length < 5 && contentEnglish.length < 5) {
    return {
      valid: false,
      error:
        'Provide legal text in Bangla Unicode and/or English (minimum 5 characters).',
    };
  }
  if (
    !Number.isInteger(input.sourcePage) ||
    input.sourcePage < 1 ||
    input.sourcePage > 2000
  ) {
    return {
      valid: false,
      error: 'Source page must be an integer between 1 and 2000.',
    };
  }

  return {
    valid: true,
    data: {
      actName,
      chapterNumber,
      chapterTitle,
      sectionNumber,
      sectionTitle,
      contentBangla,
      contentEnglish,
      sourceDocumentId: input.sourceDocumentId?.trim() || undefined,
      sourcePage: input.sourcePage,
      verificationStatus: input.verificationStatus,
    },
  };
}
