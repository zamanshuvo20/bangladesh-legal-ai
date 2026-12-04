import type {
  BanglaEncodingReport,
  DetectedLegalSection,
  ExtractedPdfPage,
  LegalDocumentType,
  LegalVerificationStatus,
  OcrProcessingMode,
  OcrSuspiciousFlag,
  PageExtractionSummary,
} from '../types/legal';
import {
  calibrateOcrPageQuality,
  detectSuspiciousOcrIssues,
  parseBengaliOrAsciiInt,
} from './ocrCalibration.ts';

export const MAX_LEGAL_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
export const UNCERTAIN_OCR_CONFIDENCE_THRESHOLD = 75;
export const FIRESTORE_EXTRACTED_TEXT_CHAR_LIMIT = 400000;
export const FIRESTORE_PARENT_PREVIEW_CHAR_LIMIT = 350000;
export const FIRESTORE_PARENT_PREVIEW_UTF8_BYTE_LIMIT = 520000;
export const FIRESTORE_PAGE_TEXT_CHAR_LIMIT = 50000;

/**
 * Truncates text safely within both character and UTF-8 byte limits so
 * multi-byte Bangla Unicode documents never exceed Firestore's 1 MiB document cap.
 */
export function truncateTextSafelyForFirestoreParent(
  text: string,
  maxChars = FIRESTORE_PARENT_PREVIEW_CHAR_LIMIT,
  maxUtf8Bytes = FIRESTORE_PARENT_PREVIEW_UTF8_BYTE_LIMIT
): {
  previewText: string;
  wasTruncated: boolean;
  utf8ByteLength: number;
} {
  const input = typeof text === 'string' ? text : '';
  const encoder = new TextEncoder();
  const fullBytes = encoder.encode(input).length;
  if (input.length <= maxChars && fullBytes <= maxUtf8Bytes) {
    return {
      previewText: input,
      wasTruncated: false,
      utf8ByteLength: fullBytes,
    };
  }

  let low = 0;
  let high = Math.min(input.length, maxChars);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const slice = input.slice(0, mid);
    if (encoder.encode(slice).length <= maxUtf8Bytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  // Avoid cutting inside a UTF-16 surrogate pair
  if (low > 0 && low < input.length) {
    const code = input.charCodeAt(low - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      low -= 1;
    }
  }

  let candidate = input.slice(0, low);
  const lastPageMarker = candidate.lastIndexOf('\n\n--- Page ');
  if (lastPageMarker > Math.floor(low * 0.5)) {
    candidate = candidate.slice(0, lastPageMarker).trimEnd();
  }

  return {
    previewText: candidate,
    wasTruncated: true,
    utf8ByteLength: encoder.encode(candidate).length,
  };
}

/**
 * Non-destructively merges paginated subcollection page records over
 * pages parsed from the parent document's extractedText + pageExtractions.
 */
export function mergePersistedSubcollectionPages(
  basePages: ExtractedPdfPage[],
  subcollectionPages: ExtractedPdfPage[]
): ExtractedPdfPage[] {
  if (!Array.isArray(subcollectionPages) || subcollectionPages.length === 0) {
    return basePages;
  }

  const mergedByPageNum = new Map<number, ExtractedPdfPage>();
  for (const base of basePages) {
    if (base && typeof base.pageNumber === 'number' && base.pageNumber > 0) {
      mergedByPageNum.set(base.pageNumber, base);
    }
  }

  for (const sub of subcollectionPages) {
    if (!sub || typeof sub.pageNumber !== 'number' || sub.pageNumber <= 0) {
      continue;
    }
    const existing = mergedByPageNum.get(sub.pageNumber);
    if (!existing) {
      mergedByPageNum.set(sub.pageNumber, sub);
      continue;
    }
    const subHasText = (sub.text ?? '').trim().length > 0;
    mergedByPageNum.set(sub.pageNumber, {
      ...existing,
      ...sub,
      text: subHasText ? sub.text : existing.text,
      originalOcrText: sub.originalOcrText ?? existing.originalOcrText,
      editedText: sub.editedText ?? existing.editedText,
    });
  }

  return Array.from(mergedByPageNum.values()).sort(
    (a, b) => a.pageNumber - b.pageNumber
  );
}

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

export const LEGAL_DOCUMENT_TYPES: readonly LegalDocumentType[] = [
  'Act',
  'Rules',
  'Amendment',
];

export function isValidLegalDocumentType(
  value: unknown
): value is LegalDocumentType {
  return value === 'Act' || value === 'Rules' || value === 'Amendment';
}

export function suggestUnconfirmedTitleFromFileName(fileName: string): string {
  const base = (fileName || '')
    .trim()
    .split(/[/\\]/)
    .pop() || '';
  const withoutExt = base.replace(/\.pdf$/i, '');
  return withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function validateLegalDocumentUploadMeta(input: {
  title: string;
  documentType: unknown;
}):
  | {
      valid: true;
      data: { actName: string; documentType: LegalDocumentType };
    }
  | { valid: false; error: string } {
  if (!isValidLegalDocumentType(input.documentType)) {
    return {
      valid: false,
      error: 'Please select a document type (Act, Rules, or Amendment).',
    };
  }
  const actName = (input.title ?? '').trim();
  if (actName.length < 2 || actName.length > 200) {
    return {
      valid: false,
      error: 'Document title is required (2–200 characters).',
    };
  }
  return {
    valid: true,
    data: {
      actName,
      documentType: input.documentType,
    },
  };
}

export function buildMetadataOnlyDocumentUpdate(input: {
  actName: string;
  documentType?: unknown;
}):
  | {
      valid: true;
      data: { actName: string; documentType?: LegalDocumentType };
    }
  | { valid: false; error: string } {
  const actName = (input.actName ?? '').trim();
  if (actName.length < 2 || actName.length > 200) {
    return {
      valid: false,
      error: 'Document title must be 2–200 characters.',
    };
  }
  const rawType = input.documentType;
  if (rawType !== undefined && rawType !== null && rawType !== '') {
    if (!isValidLegalDocumentType(rawType)) {
      return {
        valid: false,
        error: 'Document type must be Act, Rules, or Amendment.',
      };
    }
    return {
      valid: true,
      data: {
        actName,
        documentType: rawType,
      },
    };
  }
  return {
    valid: true,
    data: {
      actName,
    },
  };
}

export function isFirestorePermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return (
      typeof error === 'string' &&
      /permission[-_ ]denied|missing or insufficient permissions/i.test(error)
    );
  }
  const errObj = error as { code?: unknown; message?: unknown };
  if (
    typeof errObj.code === 'string' &&
    errObj.code.toLowerCase().includes('permission-denied')
  ) {
    return true;
  }
  if (
    typeof errObj.message === 'string' &&
    /permission[-_ ]denied|missing or insufficient permissions/i.test(
      errObj.message
    )
  ) {
    return true;
  }
  return false;
}

export async function executeWithDocumentTypeRulesTolerance<T>(params: {
  payload: Record<string, unknown>;
  writeFn: (effectivePayload: Record<string, unknown>) => Promise<T>;
}): Promise<{ result: T; documentTypeFallbackUsed: boolean }> {
  try {
    const result = await params.writeFn(params.payload);
    return { result, documentTypeFallbackUsed: false };
  } catch (err) {
    if (
      'documentType' in params.payload &&
      params.payload.documentType !== undefined &&
      isFirestorePermissionDeniedError(err)
    ) {
      const fallbackPayload = { ...params.payload };
      delete fallbackPayload.documentType;
      const result = await params.writeFn(fallbackPayload);
      return { result, documentTypeFallbackUsed: true };
    }
    throw err;
  }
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

export interface TextTruncationReport {
  isTruncated: boolean;
  isNearLimit: boolean;
  hasSubcollectionPages: boolean;
  charCount: number;
  charLimit: number;
  expectedPageCount: number;
  parsedPageCount: number;
  missingPageNumbers: number[];
  warningMessage?: string;
}

/**
 * Detects whether extracted document text hit or approached Firestore's
 * parent extractedText cap, while recognizing full page-level subcollection persistence.
 */
export function detectExtractedTextTruncation(params: {
  fullText: string;
  expectedPageCount?: number;
  pageExtractions?: PageExtractionSummary[];
  charLimit?: number;
  pages?: ExtractedPdfPage[];
  pageStorageMode?: 'inline_preview' | 'subcollection_pages';
  persistedPageCount?: number;
}): TextTruncationReport {
  const charLimit = params.charLimit ?? FIRESTORE_EXTRACTED_TEXT_CHAR_LIMIT;
  const text = typeof params.fullText === 'string' ? params.fullText : '';
  const charCount = text.length;
  const markerRegex = /^---\s*Page\s+(\d+)\s*---\s*$/gm;
  const presentPages = new Set<number>();
  for (const m of text.matchAll(markerRegex)) {
    const pNum = Number(m[1]);
    if (Number.isFinite(pNum) && pNum > 0) {
      presentPages.add(pNum);
    }
  }

  if (Array.isArray(params.pages)) {
    for (const page of params.pages) {
      if (
        page &&
        typeof page.pageNumber === 'number' &&
        page.pageNumber > 0 &&
        typeof page.text === 'string' &&
        page.text.trim().length > 0
      ) {
        presentPages.add(Math.round(page.pageNumber));
      }
    }
  }

  const summaryCount = Array.isArray(params.pageExtractions)
    ? params.pageExtractions.length
    : 0;
  const expectedPageCount = Math.max(
    params.expectedPageCount ?? 0,
    summaryCount,
    presentPages.size
  );

  const missingPageNumbers: number[] = [];
  if (presentPages.size > 0 && expectedPageCount > presentPages.size) {
    for (let p = 1; p <= expectedPageCount; p += 1) {
      if (!presentPages.has(p)) {
        missingPageNumbers.push(p);
      }
    }
  }

  const hasSubcollectionPages =
    params.pageStorageMode === 'subcollection_pages' ||
    (typeof params.persistedPageCount === 'number' &&
      params.persistedPageCount > 0);

  const isTruncated =
    missingPageNumbers.length > 0 ||
    (!hasSubcollectionPages && charCount >= charLimit);
  const isNearLimit =
    !isTruncated &&
    !hasSubcollectionPages &&
    charCount >= Math.round(charLimit * 0.92);

  let warningMessage: string | undefined;
  if (missingPageNumbers.length > 0) {
    const missingRange = ` Pages missing from persisted full-text preview: ${missingPageNumbers[0]}${
      missingPageNumbers.length > 1
        ? `–${missingPageNumbers[missingPageNumbers.length - 1]}`
        : ''
    } (${missingPageNumbers.length} page(s)).`;
    warningMessage = `Firestore parent document text preview limit reached (${charCount.toLocaleString()} / ${charLimit.toLocaleString()} chars).${missingRange} Existing page records remain preserved in pageExtractions; attach the matching local PDF to backfill only the missing pages into page-level subcollection storage without overwriting existing pages.`;
  } else if (hasSubcollectionPages && expectedPageCount > 0) {
    warningMessage = `Page-level storage active: all ${presentPages.size} of ${expectedPageCount} pages are preserved individually in /legal_documents/.../pages without hitting the 400,000-character parent limit.`;
  } else if (isTruncated) {
    warningMessage = `Firestore 400,000-character parent preview limit reached (${charCount.toLocaleString()} / ${charLimit.toLocaleString()} chars).`;
  } else if (isNearLimit) {
    warningMessage = `Extracted text is approaching Firestore's 400,000-character limit (${charCount.toLocaleString()} / ${charLimit.toLocaleString()} chars).`;
  }

  return {
    isTruncated,
    isNearLimit,
    hasSubcollectionPages,
    charCount,
    charLimit,
    expectedPageCount,
    parsedPageCount: presentPages.size || (text.trim() ? 1 : 0),
    missingPageNumbers,
    warningMessage,
  };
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
  const seenPageNums = new Set<number>();
  if (matches.length === 0) {
    rawPages.push({ pageNumber: 1, text: text.trim() });
    seenPageNums.add(1);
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
      seenPageNums.add(pageNumber);
    }
  }

  // Rehydrate any trailing pages present in existingSummaries that were cut off at the 400k char limit
  if (summaryMap.size > 0) {
    const missingSummaries = Array.from(summaryMap.values())
      .filter((s) => !seenPageNums.has(s.pageNumber))
      .sort((a, b) => a.pageNumber - b.pageNumber);
    for (const missingMeta of missingSummaries) {
      rawPages.push({
        pageNumber: missingMeta.pageNumber,
        text: (missingMeta.editedText ?? missingMeta.originalOcrText ?? '').trim(),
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
      completenessWarning: meta?.completenessWarning,
      textCoverageRatio: meta?.textCoverageRatio,
      suspiciousFlags,
      tableDetected: meta?.ocrMode === 'table_aware',
      corruptedReason: analysis.reason,
      verificationStatus: meta?.verificationStatus,
      reviewedBy: meta?.reviewedBy,
      reviewedAt: meta?.reviewedAt,
      originalOcrText: meta?.originalOcrText,
      editedText: meta?.editedText,
      visualVerificationState: meta?.visualVerificationState,
      reviewNotes: meta?.reviewNotes,
      isMandatoryReview: meta?.isMandatoryReview,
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
    if (p.verificationStatus) {
      summary.verificationStatus = p.verificationStatus;
    }
    if (p.reviewedBy) {
      summary.reviewedBy = p.reviewedBy;
    }
    if (p.reviewedAt) {
      summary.reviewedAt = p.reviewedAt;
    }
    if (typeof p.originalOcrText === 'string') {
      summary.originalOcrText = p.originalOcrText;
    }
    if (typeof p.editedText === 'string') {
      summary.editedText = p.editedText;
    }
    if (p.visualVerificationState) {
      summary.visualVerificationState = p.visualVerificationState;
    }
    if (p.reviewNotes) {
      summary.reviewNotes = p.reviewNotes;
    }
    if (typeof p.isMandatoryReview === 'boolean') {
      summary.isMandatoryReview = p.isMandatoryReview;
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

export interface DetectActNameOptions {
  fallbackTitle?: string;
  documentType?: LegalDocumentType;
}

const PREAMBLE_CITATION_WINDOW_REGEX =
  /ক্ষমতাবলে|প্রদত্ত\s+ক্ষমতা|এর\s+ধারা|এর\s+উপ-?ধারা|অধীন|সংশোধনকল্পে|সংশোধনের\s+উদ্দেশ্যে|অধিকতর\s+সংশোধন|in\s+exercise\s+of|under\s+section|pursuant\s+to|to\s+amend|\bamending\b|hereinafter\s+referred/i;

function isActMatchInPreambleCitationContext(
  sample: string,
  matchIndex: number,
  matchLength: number
): boolean {
  const start = Math.max(0, matchIndex - 80);
  const end = Math.min(sample.length, matchIndex + matchLength + 140);
  const windowText = sample.slice(start, end);
  if (PREAMBLE_CITATION_WINDOW_REGEX.test(windowText)) {
    return true;
  }
  const lineStart = sample.lastIndexOf('\n', matchIndex);
  const lineEnd = sample.indexOf('\n', matchIndex);
  const currentLine = sample.slice(
    lineStart === -1 ? 0 : lineStart + 1,
    lineEnd === -1 ? sample.length : lineEnd
  );
  if (/^\s*যেহেতু/.test(currentLine)) {
    return true;
  }
  return false;
}

function cleanDetectedTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(/[।.]+$/g, '').trim();
}

export function detectActNameFromPages(
  pages: ExtractedPdfPage[],
  fallbackOrOptions?: string | DetectActNameOptions
): string {
  const fallbackTitle =
    typeof fallbackOrOptions === 'string'
      ? fallbackOrOptions
      : fallbackOrOptions?.fallbackTitle;
  const documentType =
    typeof fallbackOrOptions === 'object' && fallbackOrOptions !== null
      ? fallbackOrOptions.documentType
      : undefined;

  const sample = (Array.isArray(pages) ? pages : [])
    .slice(0, 2)
    .map((p) => (typeof p?.text === 'string' ? p.text : '').normalize('NFC'))
    .join('\n');

  if (documentType !== 'Act') {
    const bnRulesMatch = sample.match(
      /বাংলাদেশ\s+শ্রম\s+বিধিমালা[,।\s]*[০-৯0-9]{4}/
    );
    if (bnRulesMatch) {
      return cleanDetectedTitle(bnRulesMatch[0]);
    }

    const bnGenericRulesMatch = sample.match(
      /^(?!.*(?:এই\s+বিধিমালা|প্রণীত\s+বিধিমালা))([\u0980-\u09FF০-৯\s,()—–-]{4,140}বিধিমালা[,।\s]*[০-৯0-9]{4})/m
    );
    if (bnGenericRulesMatch) {
      return cleanDetectedTitle(bnGenericRulesMatch[1]);
    }

    const enRulesMatch = sample.match(
      /(?:The\s+)?Bangladesh\s+Labour\s+Rules,?\s*\d{4}/i
    );
    if (enRulesMatch) {
      return cleanDetectedTitle(enRulesMatch[0]);
    }

    const enGenericRulesMatch = sample.match(
      /^([A-Z][A-Za-z0-9,()\s-]{3,100}Rules,?\s*\d{4})/m
    );
    if (enGenericRulesMatch) {
      return cleanDetectedTitle(enGenericRulesMatch[1]);
    }

    const bnAmendmentMatch = sample.match(
      /(?:বাংলাদেশ\s+শ্রম[^\n]{0,60}|^[^\n]{4,120})\([^)]*সংশোধন[^)]*\)\s*(?:আইন|অধ্যাদেশ|বিধিমালা)[,।\s]*[০-৯0-9]{4}/m
    );
    if (bnAmendmentMatch) {
      return cleanDetectedTitle(bnAmendmentMatch[0]);
    }

    const enAmendmentMatch = sample.match(
      /(?:The\s+)?[A-Z][A-Za-z0-9,\s-]{2,100}\([^)]*Amendment[^)]*\)\s*(?:Act|Rules|Ordinance),?\s*\d{4}/i
    );
    if (enAmendmentMatch) {
      return cleanDetectedTitle(enAmendmentMatch[0]);
    }
  }

  // Rules and Amendment uploads must never auto-extract a parent Act title
  if (documentType === 'Rules' || documentType === 'Amendment') {
    return fallbackTitle?.trim() || '';
  }

  const bnActMatches = sample.matchAll(
    /বাংলাদেশ\s+শ্রম\s+আইন[,।\s]*[০-৯0-9]{4}/g
  );
  for (const m of bnActMatches) {
    const idx = m.index ?? 0;
    if (!isActMatchInPreambleCitationContext(sample, idx, m[0].length)) {
      return cleanDetectedTitle(m[0]);
    }
  }

  const enActMatches = sample.matchAll(
    /(?:The\s+)?Bangladesh\s+Labour\s+Act,?\s*2006/gi
  );
  for (const m of enActMatches) {
    const idx = m.index ?? 0;
    if (!isActMatchInPreambleCitationContext(sample, idx, m[0].length)) {
      return cleanDetectedTitle(m[0]);
    }
  }

  const genericActMatches = sample.matchAll(
    /^[A-Z][A-Za-z0-9,\s]{4,100}Act,?\s*\d{4}/gm
  );
  for (const m of genericActMatches) {
    const idx = m.index ?? 0;
    if (!isActMatchInPreambleCitationContext(sample, idx, m[0].length)) {
      return cleanDetectedTitle(m[0]);
    }
  }

  return fallbackTitle?.trim() || '';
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

const BN_ORDINAL_CHAPTER_WORDS =
  'প্রথম|দ্বিতীয়|দ্বিতীয়|তৃতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|একাদশ|দ্বাদশ|ত্রয়োদশ|ত্রয়োদশ|চতুর্দশ|পঞ্চদশ|ষোড়শ|ষোড়শ|সপ্তদশ|অষ্টাদশ|উনবিংশ|ঊনবিংশ|বিংশ|একবিংশ|দ্বাবিংশ';

const EN_CHAPTER_REGEX =
  /^(CHAPTER\s+(?:[IVXLCDM]+|\d+))\s*[:.—–-]?\s*(.*)$/i;
const BN_CHAPTER_REGEX = new RegExp(
  `^((?:(?:${BN_ORDINAL_CHAPTER_WORDS})|[০-৯\\d]+(?:ম|য়|য়|র্থ|ষ্ঠ|শ)?)\\s*অধ্যা(?:য়|য়)|অধ্যা(?:য়|য়)\\s*[-:—–]?\\s*(?:${BN_ORDINAL_CHAPTER_WORDS}|[০-৯\\d]+))\\s*[:।\\u09F7.—–-]?\\s*(.*)$`
);
const EN_SECTION_WITH_PREFIX_REGEX =
  /^(?:Section|Sec\.?)\s*[-:—–]?\s*(\d+[A-Za-z]?)(?:\s*[.:—–-]+\s*|\s*(?=\()|\s+|$)(.*)$/i;
const EN_RULE_WITH_PREFIX_REGEX =
  /^(?:Rules?)\s*[-:—–]?\s*(\d+[A-Za-z]?)(?:\s*[.:—–-]+\s*|\s*(?=\()|\s+|$)(.*)$/i;
const EN_SECTION_NUMBERED_REGEX =
  /^(\d+[A-Za-z]?)[.)]\s+([A-Z][^\n]{2,})$/;
// Strict Bangla prefixed heading: requires terminator (।, ৷, :, ঃ) right after section number;
// explicitly rejects cross-references like "ধারা ২(৪৫) এ ..." or "ধারা ১২১ এর অধীন ...".
const BN_SECTION_WITH_PREFIX_REGEX =
  /^(?:[০-৯0-9]{1,4}\s*\[\s*)?ধারা\s*[-—–]?\s*([০-৯0-9]+[ক-হ]?)\s*[।\u09F7:ঃ]\s*(.*)$/;
const BN_RULE_WITH_PREFIX_REGEX =
  /^(?:[০-৯0-9]{1,4}\s*\[\s*)?(?:বিধি|উপ-?বিধি)\s*[-:—–ঃ]?\s*([০-৯\d]+[ক-হ]?)\s*[।\u09F7:ঃ—–-]\s*(.*)$/;
const BN_ORDINAL_HEADING_REGEX =
  /^(?:[০-৯0-9]{1,4}\s*\[\s*)?([০-৯\d]+[ক-হ]?)\s*নং\s*(ধারা|বিধি)\s*[।\u09F7:ঃ]\s*(.*)$/;
// Strict Bangla numbered section start: optional footnote marker like 162[, Bangla digits + optional letter (e.g. ১২৪ক),
// followed ONLY by '।' (\u0964) or '৷' (\u09F7). Rejects '.', '|', subsections (১)/(ক), etc.
const BN_SECTION_NUMBERED_REGEX =
  /^(?:[০-৯0-9]{1,4}\s*\[\s*)?([০-৯]+[ক-হ]?)\s*[।\u09F7]\s*[—–-]?\s*([^\n]{2,})$/;

// Statutory amendment insertion regex: matches margin title + '[' + section number + terminator (।, ৷, :, ঃ)
// e.g. "মৃত বা নিখোঁজ শ্রমিকের অপরিশোধিত মজুরি পরিশোধ [ ১৩১। (১) এই অধ্যায়ের..."
// or "[ ১৩১। (১) এই অধ্যায়ের..."
export const BN_AMENDMENT_SECTION_REGEX =
  /^(?:([^\n[\]]{2,120}?)\s+)?\[\s*([০-৯\d]+[ক-হ]?)\s*[।\u09F7:ঃ]\s*(.*)$/;

export function isFragmentArtifactTitle(title: string): boolean {
  const t = (title || '').normalize('NFC').trim();
  return /^(?:এর|দ্বারা|প্রতি|হতে|থেকে|সহ|এবং|বা|অথবা|অধীন)$/.test(t) || t.length < 2;
}

function cleanLineForHeadingMatch(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/^[•▪●■►➤\-–—*]\s+/, '')
    .trim();
}

function isValidStatutorySectionToken(token: string): boolean {
  const numericPrefix = token.match(/^[০-৯\d]+/)?.[0] ?? '';
  const num = parseBengaliOrAsciiInt(numericPrefix);
  return num !== null && num >= 1 && num <= 500;
}

function matchesAnySectionHeading(matchLine: string): boolean {
  const enSec = matchLine.match(EN_SECTION_WITH_PREFIX_REGEX);
  if (enSec && isValidStatutorySectionToken(enSec[1])) return true;
  const enRule = matchLine.match(EN_RULE_WITH_PREFIX_REGEX);
  if (enRule && isValidStatutorySectionToken(enRule[1])) return true;
  const bnSec = matchLine.match(BN_SECTION_WITH_PREFIX_REGEX);
  if (bnSec && isValidStatutorySectionToken(bnSec[1])) return true;
  const bnRule = matchLine.match(BN_RULE_WITH_PREFIX_REGEX);
  if (bnRule && isValidStatutorySectionToken(bnRule[1])) return true;
  const bnOrd = matchLine.match(BN_ORDINAL_HEADING_REGEX);
  if (bnOrd && isValidStatutorySectionToken(bnOrd[1])) return true;
  const enNum = matchLine.match(EN_SECTION_NUMBERED_REGEX);
  if (enNum && isValidStatutorySectionToken(enNum[1])) return true;
  const bnNum = matchLine.match(BN_SECTION_NUMBERED_REGEX);
  if (
    bnNum &&
    isValidStatutorySectionToken(bnNum[1]) &&
    /[\u0980-\u09FF]{2,}/.test(bnNum[2])
  ) {
    return true;
  }
  const bnAmend = matchLine.match(BN_AMENDMENT_SECTION_REGEX);
  if (bnAmend && isValidStatutorySectionToken(bnAmend[2])) return true;
  return false;
}

const BANGLA_SUFFIX_ORDER: Record<string, number> = {
  ক: 0.01,
  খ: 0.02,
  গ: 0.03,
  ঘ: 0.04,
  ঙ: 0.05,
  চ: 0.06,
  ছ: 0.07,
  জ: 0.08,
  ঝ: 0.09,
  ঞ: 0.1,
};

function computeSectionOrderInfo(sectionNumber: string): {
  kind: 'section' | 'rule';
  script: 'bn' | 'en';
  value: number;
} | null {
  const trimmed = (sectionNumber || '').normalize('NFC').trim();
  const kind: 'section' | 'rule' = /^(?:Rule|বিধি)/i.test(trimmed)
    ? 'rule'
    : 'section';
  const script: 'bn' | 'en' = /[\u0980-\u09FF]/.test(trimmed) ? 'bn' : 'en';
  const match = trimmed.match(/([০-৯\d]+)([ক-হA-Za-z])?$/);
  if (!match) return null;
  const base = parseBengaliOrAsciiInt(match[1]);
  if (base === null) return null;
  const suffix = match[2] ?? '';
  let frac = 0;
  if (suffix) {
    if (suffix in BANGLA_SUFFIX_ORDER) {
      frac = BANGLA_SUFFIX_ORDER[suffix];
    } else {
      const code = suffix.toLowerCase().charCodeAt(0) - 96;
      if (code >= 1 && code <= 26) {
        frac = code * 0.01;
      }
    }
  }
  return { kind, script, value: base + frac };
}

/**
 * Splits Gazette inline headings like "সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।—(১) এই আইন..."
 * into title + body line without inventing or altering any words.
 */
function splitInlineSectionHeadingAndBody(rawRest: string): {
  title: string;
  inlineBody?: string;
} {
  const trimmed = rawRest.trim();
  if (!trimmed) return { title: '' };

  if (/^\((?:[০-৯\d]+)\)\s+/.test(trimmed)) {
    return { title: '', inlineBody: trimmed };
  }

  // Match official Gazette em-dash or sub-clause start right after heading punctuation
  const dashSplit =
    trimmed.match(/^(.{2,160}?[।|\u09F7.ঃ॥:])\s*[—–-]+\s*(.+)$/) ||
    trimmed.match(/^(.{2,120}?)\s+[—–]+\s+(.+)$/);
  if (dashSplit) {
    return {
      title: dashSplit[1].trim(),
      inlineBody: dashSplit[2].trim(),
    };
  }

  // Match inline subsection start "(১)" or "(1)" after heading punctuation or at start
  const subsecSplit = trimmed.match(
    /^(.{2,160}?(?:[।|\u09F7.]|\s))\s*(\((?:[০-৯\d]+)\)\s+.+)$/
  );
  if (subsecSplit) {
    return {
      title: subsecSplit[1].trim(),
      inlineBody: subsecSplit[2].trim(),
    };
  }

  return { title: trimmed };
}

/**
 * Extracts explicit statutory subsections and clauses ((১), (২), (ক), (1), (a))
 * from a section body without modifying wording.
 */
export function extractSubsectionsFromSectionText(
  text: string
): Array<{ marker: string; text: string }> {
  const normalized = (text || '').normalize('NFC').trim();
  if (!normalized) return [];

  const markerRegex =
    /(?:^|\n)\s*(\((?:[০-৯]{1,3}[ক-হ]?|[ক-হ]{1,2}|[0-9]{1,3}[a-zA-Z]?|[a-z]{1,2})\))\s+/g;
  const matches = Array.from(normalized.matchAll(markerRegex));
  if (matches.length === 0) return [];

  const items: Array<{ marker: string; text: string }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const marker = m[1];
    const bodyStart = (m.index ?? 0) + m[0].length;
    const bodyEnd =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? normalized.length)
        : normalized.length;
    const snippet = normalized.slice(bodyStart, bodyEnd).trim();
    if (snippet) {
      items.push({ marker, text: snippet });
    }
  }
  return items;
}

export function parseExtractedLegalPages(
  pages: ExtractedPdfPage[],
  actNameOverride?: string | DetectActNameOptions
): {
  actName: string;
  sourceLanguage: 'en' | 'bn' | 'bilingual';
  fullText: string;
  sections: DetectedLegalSection[];
  encodingReport: BanglaEncodingReport;
  outOfOrderWarnings: string[];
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

  // Never default unknown chapters to 'Chapter I'
  let currentChapterNumber = '';
  let currentChapterTitle = '';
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
      const matchLine = cleanLineForHeadingMatch(rawLine);

      if (expectingChapterTitle) {
        const looksLikeSec = matchesAnySectionHeading(matchLine);
        if (
          !looksLikeSec &&
          !EN_CHAPTER_REGEX.test(matchLine) &&
          !BN_CHAPTER_REGEX.test(matchLine)
        ) {
          currentChapterTitle = line.slice(0, 200);
          expectingChapterTitle = false;
          continue;
        }
        expectingChapterTitle = false;
      }

      const enChapter = matchLine.match(EN_CHAPTER_REGEX);
      if (enChapter) {
        flushActive();
        currentChapterNumber = enChapter[1].replace(/\s+/g, ' ').trim();
        if (enChapter[2]?.trim()) {
          currentChapterTitle = enChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = '';
          expectingChapterTitle = true;
        }
        continue;
      }

      const bnChapter = matchLine.match(BN_CHAPTER_REGEX);
      if (bnChapter) {
        flushActive();
        currentChapterNumber = bnChapter[1].replace(/\s+/g, ' ').trim();
        if (bnChapter[2]?.trim()) {
          currentChapterTitle = bnChapter[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = '';
          expectingChapterTitle = true;
        }
        continue;
      }

      const enSecPrefixed = matchLine.match(EN_SECTION_WITH_PREFIX_REGEX);
      if (enSecPrefixed && isValidStatutorySectionToken(enSecPrefixed[1])) {
        flushActive();
        const secNum = `Section ${enSecPrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(enSecPrefixed[2] ?? '');
        const secTitle = split.title || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const enRulePrefixed = matchLine.match(EN_RULE_WITH_PREFIX_REGEX);
      if (enRulePrefixed && isValidStatutorySectionToken(enRulePrefixed[1])) {
        flushActive();
        const ruleNum = `Rule ${enRulePrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(enRulePrefixed[2] ?? '');
        const ruleTitle = split.title || ruleNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: ruleNum,
          sectionTitle: ruleTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const bnSecPrefixed = matchLine.match(BN_SECTION_WITH_PREFIX_REGEX);
      if (bnSecPrefixed && isValidStatutorySectionToken(bnSecPrefixed[1])) {
        flushActive();
        const secNum = `ধারা ${bnSecPrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(bnSecPrefixed[2] ?? '');
        const secTitle = split.title || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const bnRulePrefixed = matchLine.match(BN_RULE_WITH_PREFIX_REGEX);
      if (bnRulePrefixed && isValidStatutorySectionToken(bnRulePrefixed[1])) {
        flushActive();
        const ruleNum = `বিধি ${bnRulePrefixed[1]}`;
        const split = splitInlineSectionHeadingAndBody(bnRulePrefixed[2] ?? '');
        const ruleTitle = split.title || ruleNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: ruleNum,
          sectionTitle: ruleTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const bnOrdinalHeading = matchLine.match(BN_ORDINAL_HEADING_REGEX);
      if (bnOrdinalHeading && isValidStatutorySectionToken(bnOrdinalHeading[1])) {
        flushActive();
        const secNum = `${bnOrdinalHeading[2]} ${bnOrdinalHeading[1]}`;
        const split = splitInlineSectionHeadingAndBody(bnOrdinalHeading[3] ?? '');
        const secTitle = split.title || secNum;
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const enSecNum = matchLine.match(EN_SECTION_NUMBERED_REGEX);
      if (enSecNum && isValidStatutorySectionToken(enSecNum[1])) {
        flushActive();
        const split = splitInlineSectionHeadingAndBody(enSecNum[2]);
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `Section ${enSecNum[1]}`,
          sectionTitle: split.title.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const bnSecNum = matchLine.match(BN_SECTION_NUMBERED_REGEX);
      if (
        bnSecNum &&
        isValidStatutorySectionToken(bnSecNum[1]) &&
        /[\u0980-\u09FF]{2,}/.test(bnSecNum[2])
      ) {
        const split = splitInlineSectionHeadingAndBody(bnSecNum[2]);
        if (isFragmentArtifactTitle(split.title) && activeSection) {
          activeSection.lines.push(line);
          continue;
        }
        flushActive();
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: `ধারা ${bnSecNum[1]}`,
          sectionTitle: (split.title || `ধারা ${bnSecNum[1]}`).slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      const bnAmendmentSec = matchLine.match(BN_AMENDMENT_SECTION_REGEX);
      if (bnAmendmentSec && isValidStatutorySectionToken(bnAmendmentSec[2])) {
        const rawSecNum = bnAmendmentSec[2];
        const secNum = `ধারা ${rawSecNum}`;
        const marginTitle = (bnAmendmentSec[1] ?? '').trim();
        const split = splitInlineSectionHeadingAndBody(bnAmendmentSec[3] ?? '');
        const secTitle = marginTitle || split.title || secNum;
        if (isFragmentArtifactTitle(secTitle) && activeSection) {
          activeSection.lines.push(line);
          continue;
        }
        flushActive();
        activeSection = {
          actName,
          chapterNumber: currentChapterNumber,
          chapterTitle: currentChapterTitle,
          sectionNumber: secNum,
          sectionTitle: secTitle.slice(0, 300),
          sourcePage: page.pageNumber,
          lines: split.inlineBody ? [split.inlineBody] : [],
        };
        continue;
      }

      if (activeSection) {
        activeSection.lines.push(line);
      }
    }
  }

  flushActive();

  const outOfOrderWarnings: string[] = [];
  const lastSeenByKind: Record<
    'section' | 'rule',
    { value: number; label: string; script: 'bn' | 'en' } | undefined
  > = {
    section: undefined,
    rule: undefined,
  };

  const sections: DetectedLegalSection[] = workingSections
    .map((sec, idx) => {
      const effectiveLines =
        sec.lines.length > 0
          ? sec.lines
          : sec.sectionTitle !== sec.sectionNumber && sec.sectionTitle.length >= 5
          ? [sec.sectionTitle]
          : [];
      const { contentBangla, contentEnglish } = splitLineLanguages(effectiveLines);
      const subsections = extractSubsectionsFromSectionText(
        [contentBangla, contentEnglish].filter(Boolean).join('\n')
      );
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
        subsections: subsections.length > 0 ? subsections : undefined,
      };
    })
    .filter(
      (sec) =>
        sec.contentBangla.length >= 5 || sec.contentEnglish.length >= 5
    )
    .map((sec) => {
      const info = computeSectionOrderInfo(sec.sectionNumber);
      if (!info) return sec;
      const prev = lastSeenByKind[info.kind];
      const outOfOrder =
        prev !== undefined &&
        (info.value < prev.value ||
          (info.value === prev.value && info.script === prev.script));

      if (outOfOrder && prev) {
        const warning = `Page ${sec.sourcePage}: "${sec.sectionNumber}" is out of ascending order after "${prev.label}". Review before saving.`;
        outOfOrderWarnings.push(warning);
        return {
          ...sec,
          isOutOfOrder: true,
          orderWarning: warning,
        };
      }

      lastSeenByKind[info.kind] = {
        value: info.value,
        label: sec.sectionNumber,
        script: info.script,
      };
      return sec;
    });

  return {
    actName,
    sourceLanguage,
    fullText,
    sections,
    encodingReport,
    outOfOrderWarnings,
  };
}

export interface RepresentativePageDiagnostic {
  position: 'beginning' | 'first_ocr' | 'middle' | 'end';
  pageNumber: number;
  extractionMethod: string;
  rawConfidence?: number;
  storedCalibratedConfidence?: number;
  recalibratedConfidence?: number;
  storedUncertain: boolean;
  recalibratedUncertain: boolean;
  charCount: number;
  banglaCharCount: number;
  textCoverageRatio?: number;
  highFlagCount: number;
  mediumFlagCount: number;
  flagSummary: string[];
  detectedChaptersCount: number;
  detectedSectionsCount: number;
  detectedSubsectionsCount: number;
  isTruncatedOrEmpty: boolean;
  textPreview: string;
}

export interface SamplePagesDiagnosticReport {
  totalPages: number;
  samples: RepresentativePageDiagnostic[];
  truncationReport: TextTruncationReport;
}

/**
 * Selects beginning, first OCR (if page 1 is native), middle, and end pages
 * for fast representative quality auditing without modifying records.
 */
export function selectRepresentativeDiagnosticPages(
  pages: ExtractedPdfPage[]
): Array<{ position: RepresentativePageDiagnostic['position']; page: ExtractedPdfPage }> {
  if (!Array.isArray(pages) || pages.length === 0) return [];
  const sorted = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const picked = new Map<number, { position: RepresentativePageDiagnostic['position']; page: ExtractedPdfPage }>();

  const first = sorted[0];
  picked.set(first.pageNumber, { position: 'beginning', page: first });

  const firstOcr = sorted.find((p) => p.extractionMethod === 'OCR');
  if (firstOcr && !picked.has(firstOcr.pageNumber)) {
    picked.set(firstOcr.pageNumber, { position: 'first_ocr', page: firstOcr });
  }

  if (sorted.length >= 3) {
    const midIdx = Math.floor(sorted.length / 2);
    const mid = sorted[midIdx];
    if (!picked.has(mid.pageNumber)) {
      picked.set(mid.pageNumber, { position: 'middle', page: mid });
    }
  }

  const last = sorted[sorted.length - 1];
  if (!picked.has(last.pageNumber)) {
    picked.set(last.pageNumber, { position: 'end', page: last });
  }

  return Array.from(picked.values());
}

/**
 * Runs a non-destructive read-only diagnostic on representative beginning, middle, and end pages
 * comparing stored vs recalibrated confidence, Bengali glyph flags, and detected chapters/sections/subsections.
 */
export function buildSamplePagesDiagnosticReport(
  pages: ExtractedPdfPage[],
  actNameOverride?: string | DetectActNameOptions
): SamplePagesDiagnosticReport {
  const safePages = Array.isArray(pages) ? pages : [];
  const fullText = buildFullTextFromPages(safePages);
  const truncationReport = detectExtractedTextTruncation({
    fullText,
    expectedPageCount: safePages.length,
  });

  const selected = selectRepresentativeDiagnosticPages(safePages);
  const samples: RepresentativePageDiagnostic[] = selected.map(({ position, page }) => {
    const txt = (page.text ?? '').normalize('NFC');
    const banglaCharCount = (txt.match(/[\u0980-\u09FF]/g) ?? []).length;
    const rawConf =
      typeof page.rawOcrConfidence === 'number'
        ? page.rawOcrConfidence
        : page.ocrConfidence;
    const recal =
      page.extractionMethod === 'OCR'
        ? calibrateOcrPageQuality({
            text: txt,
            rawConfidence: rawConf ?? 0,
            ocrMode: page.ocrMode ?? 'ben_first',
            tableDetected: page.tableDetected,
            textCoverageRatio: page.textCoverageRatio,
            hasCoverageGap:
              (typeof page.textCoverageRatio === 'number' &&
                page.textCoverageRatio < 0.65) ||
              txt.trim().length < 40,
          })
        : null;

    const parsedPage = parseExtractedLegalPages([page], actNameOverride);
    const chapterSet = new Set(parsedPage.sections.map((s) => s.chapterNumber));
    const subsectionCount = parsedPage.sections.reduce(
      (sum, s) => sum + (s.subsections?.length ?? 0),
      0
    );

    const flags = recal ? recal.suspiciousFlags : page.suspiciousFlags ?? [];
    const highFlagCount = flags.filter((f) => f.severity === 'high').length;
    const mediumFlagCount = flags.filter((f) => f.severity === 'medium').length;

    return {
      position,
      pageNumber: page.pageNumber,
      extractionMethod: page.extractionMethod ?? 'Native PDF Text',
      rawConfidence: rawConf,
      storedCalibratedConfidence: page.ocrConfidence,
      recalibratedConfidence: recal ? recal.calibratedConfidence : page.ocrConfidence,
      storedUncertain: Boolean(page.uncertain),
      recalibratedUncertain: recal ? recal.uncertain : Boolean(page.uncertain),
      charCount: txt.trim().length,
      banglaCharCount,
      textCoverageRatio: page.textCoverageRatio,
      highFlagCount,
      mediumFlagCount,
      flagSummary: flags.slice(0, 4).map((f) => `[${f.severity}] ${f.code}: ${f.message}`),
      detectedChaptersCount: chapterSet.size,
      detectedSectionsCount: parsedPage.sections.length,
      detectedSubsectionsCount: subsectionCount,
      isTruncatedOrEmpty: txt.trim().length === 0,
      textPreview: txt.trim().slice(0, 240),
    };
  });

  return {
    totalPages: safePages.length,
    samples,
    truncationReport,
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
