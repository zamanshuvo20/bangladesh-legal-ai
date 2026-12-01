import type { ExtractedPdfPage } from '../types/legal';

export type RulesParserDocumentType = 'Rules' | 'Amendment';

export type RulesCandidateType = 'rule' | 'amendment_instruction';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface RulesStructureItem {
  kind: 'sub_rule' | 'clause' | 'sub_clause';
  marker: string;
  text: string;
}

export interface RulesCandidate {
  id: string;
  type: RulesCandidateType;
  ruleLabel: string;
  ruleNumberRaw: string;
  ruleNumberNormalized: string;
  numericValue: number | null;
  heading: string;
  text: string;
  instructionText?: string;
  targetRule?: string;
  chapterNumber: string;
  chapterTitle: string;
  structureItems: RulesStructureItem[];
  pageStart: number;
  pageEnd: number;
  sourcePageNumbers: number[];
  confidence: ConfidenceLevel;
  numberConfidence: ConfidenceLevel;
  warnings: string[];
  needsReview: true;
  sourcePagesApproved: boolean;
}

export interface RuleLikeLineInBlock {
  id: string;
  blockId: string;
  blockType: 'schedule' | 'form' | 'table';
  blockTitle: string;
  pageNumber: number;
  rawLine: string;
  tokenRaw: string;
  tokenNormalized: string;
}

export interface RulesTypedBlock {
  id: string;
  blockType: 'schedule' | 'form' | 'table';
  title: string;
  rawText: string;
  pageStart: number;
  pageEnd: number;
  sourcePageNumbers: number[];
  sourcePagesApproved: boolean;
  warnings: string[];
  ruleLikeLines?: RuleLikeLineInBlock[];
}

export interface UnattachedNumberedLine {
  id: string;
  pageNumber: number;
  tokenRaw: string;
  tokenNormalized: string;
  rawLine: string;
  numberConfidence: ConfidenceLevel;
  reason: string;
}

export interface SequenceGap {
  afterRule: string;
  beforeRule: string;
  missingFrom: number;
  missingTo: number;
}

export interface SequenceDuplicate {
  ruleNumberNormalized: string;
  numericValue: number;
  pageNumbers: number[];
}

export interface OutOfOrderItem {
  ruleNumberNormalized: string;
  numericValue: number;
  previousNumericValue: number;
  pageNumber: number;
}

export interface RulesChapterCount {
  chapterNumber: string;
  chapterTitle: string;
  count: number;
}

export interface RulesParseResult {
  documentTitle: string;
  documentType: RulesParserDocumentType;
  totalCandidates: number;
  candidates: RulesCandidate[];
  blocks: RulesTypedBlock[];
  ruleLikeLinesInsideSchedule: RuleLikeLineInBlock[];
  unattachedNumberedLines: UnattachedNumberedLine[];
  chapterCounts: RulesChapterCount[];
  sequenceSummary: {
    gaps: SequenceGap[];
    duplicates: SequenceDuplicate[];
    outOfOrder: OutOfOrderItem[];
  };
  warnings: string[];
  emptyMessage?: string;
  strippedHeaderFooterLinesCount: number;
}

export interface RulesParserOptions {
  documentType?: RulesParserDocumentType;
  fallbackTitle?: string;
  maxRuleNumber?: number;
  maxScheduleBlockPages?: number;
}

const DEFAULT_MAX_RULE_NUMBER = 1000;
const DEFAULT_MAX_SCHEDULE_BLOCK_PAGES = 15;

const BN_TO_ASCII_DIGITS: Record<string, string> = {
  '\u09E6': '0',
  '\u09E7': '1',
  '\u09E8': '2',
  '\u09E9': '3',
  '\u09EA': '4',
  '\u09EB': '5',
  '\u09EC': '6',
  '\u09ED': '7',
  '\u09EE': '8',
  '\u09EF': '9',
};

const ASCII_TO_BN_DIGITS: Record<string, string> = {
  '0': '\u09E6',
  '1': '\u09E7',
  '2': '\u09E8',
  '3': '\u09E9',
  '4': '\u09EA',
  '5': '\u09EB',
  '6': '\u09EC',
  '7': '\u09ED',
  '8': '\u09EE',
  '9': '\u09EF',
};

export function bnToAsciiDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    out += BN_TO_ASCII_DIGITS[ch] ?? ch;
  }
  return out;
}

export function asciiToBnDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    out += ASCII_TO_BN_DIGITS[ch] ?? ch;
  }
  return out;
}

/**
 * Matching-only normalization: NFC, strips zero-width joiner/non-joiner/BOM
 * for regex comparison, and collapses horizontal whitespace. Never used to
 * rewrite stored OCR output text.
 */
export function normalizeBengaliForMatching(text: string): string {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t\u00A0]+/g, ' ')
    .trim();
}

export function isPageAdminApproved(page: ExtractedPdfPage | undefined): boolean {
  if (!page) return false;
  if (page.uncertain === true) return false;
  if (page.extractionMethod === 'Manual Correction') {
    return (page.text ?? '').trim().length > 0;
  }
  if (
    page.verificationStatus === 'Verified' ||
    page.verificationStatus === 'Published'
  ) {
    return (page.text ?? '').trim().length > 0;
  }
  return false;
}

export function computeSourcePagesApproved(
  sourcePageNumbers: number[],
  pageLookup: Map<number, ExtractedPdfPage>
): boolean {
  if (!Array.isArray(sourcePageNumbers) || sourcePageNumbers.length === 0) {
    return false;
  }
  return sourcePageNumbers.every((pageNum) =>
    isPageAdminApproved(pageLookup.get(pageNum))
  );
}

// Explicit character classes for Bengali (never \d, \w, \b for Bengali)
const BN_ORDINAL_WORDS =
  'প্রথম|দ্বিতীয়|দ্বিতীয়|তৃতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|একাদশ|দ্বাদশ|ত্রয়োদশ|ত্রয়োদশ|চতুর্দশ|পঞ্চদশ|ষোড়শ|ষোড়শ|সপ্তদশ|অষ্টাদশ|উনবিংশ|ঊনবিংশ|বিংশ|একবিংশ|দ্বাবিংশ';

const BN_CHAPTER_HEADER_REGEX = new RegExp(
  `^((?:(?:${BN_ORDINAL_WORDS})|[০-৯0-9]+(?:ম|য়|য়|র্থ|ষ্ঠ|শ)?)\\s*(?:অধ্যা(?:য়|য়)|পরিচ্ছেদ|ভাগ)|(?:অধ্যা(?:য়|য়)|পরিচ্ছেদ|ভাগ)\\s*[-:—–]?\\s*(?:${BN_ORDINAL_WORDS}|[০-৯0-9]+))\\s*[:।॥.—–-]?\\s*(.*)$`
);

const EN_CHAPTER_HEADER_REGEX =
  /^((?:CHAPTER|PART|DIVISION)\s+(?:[IVXLCDM]+|[0-9]+))\s*[:.—–-]?\s*(.*)$/i;

const SCHEDULE_HEADER_REGEX = new RegExp(
  `^(?:(?:${BN_ORDINAL_WORDS}|[০-৯0-9]+(?:ম|য়|য়|র্থ|ষ্ঠ|শ)?)\\s*[-–—]?\\s*তফসিল(?:\\s*[-:—–]?\\s*[০-৯0-9]+[\\u0995-\\u09B9\\u09DC-\\u09DF]?)?|তফসিল\\s*[-:—–]+\\s*[০-৯0-9]+[\\u0995-\\u09B9\\u09DC-\\u09DF]?|তফসিল(?:\\s*[০-৯0-9]+[\\u0995-\\u09B9\\u09DC-\\u09DF]?)?(?=\\s*$|[\\s:।॥.—–(\\[])|(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|[IVXLCDM]+|[0-9]+(?:st|nd|rd|th)?)\\s+SCHEDULE|SCHEDULE(?:\\s*[-:—–]?\\s*[0-9IVXLCDM]+[A-Za-z]?)?(?=\\s*$|[\\s:.—–(\\[])).*$`,
  'i'
);

const FORM_HEADER_REGEX =
  /^(?:ফরম\s*[-–—:]+\s*(?:[০-৯0-9]+(?:[\u0995-\u09B9\u09DC-\u09DF]|[A-Za-z])?|[\u0995-\u09B9\u09DC-\u09DF]{1,2}|[A-Za-z]{1,2})(?:\s|$|[:।॥.—–(\[])|ফরম\s+(?:[০-৯0-9]+(?:[\u0995-\u09B9\u09DC-\u09DF]|[A-Za-z])?|[\u0995-\u09B9\u09DC-\u09DF]{1,2}|[A-Za-z]{1,2})(?:\s|$|[:।॥.—–(\[])|ফরম(?=\s*$|[:।॥.—–(\[])|Form\s*[-–—:]?\s*(?:[0-9IVXLCDM]+[A-Za-z]?|[A-Z])(?:\s|$|[:.—–(\[]))/i;

const TABLE_CHAK_HEADER_REGEX = /^ছক\s*[-:—–]?\s*(.*)$/;

// Rule headings:
// Form A: "বিধি ৫। শিরোনাম।—..." / "বিধি ১২খ। ..." / "Rule 5. Heading.—..."
const PREFIXED_RULE_HEADING_REGEX =
  /^(বিধি|Rule)\s+([^\s।॥.:—–-]+)\s*(?:[।॥.:—–-]+\s*(.*)|$)$/i;

// Form B: "৫। সংক্ষিপ্ত শিরোনাম।— (১)..." or "১২খ। শিরোনাম।-..."
const INLINE_DASH_RULE_HEADING_REGEX =
  /^([^\s।॥.:—–-]{1,14})\s*[।॥.]\s*(.+?)\s*(?:[।॥.]\s*[—–-]+|[—–-]+)\s*(.*)$/;

// Bare numbered line without "।—" / "।-" / "বিধি" prefix (candidate for unattachedNumberedLines)
const BARE_NUMBERED_LINE_REGEX =
  /^([^\s।॥.:—–-]{1,14})\s*[।॥.]\s+(.+)$/;

const CLEAN_RULE_TOKEN_REGEX =
  /^[০-৯0-9]{1,4}(?:[\u0995-\u09B9\u09DC-\u09DF]|[A-Za-z])?$/;

const CORRUPTED_NUMBER_TOKEN_REGEX =
  /^(?=.*[০-৯0-9])[০-৯0-9A-Za-z\u0995-\u09B9\u09DC-\u09DF]{2,12}$/;

const SUB_RULE_MARKER_REGEX =
  /^(?:\(([০-৯]{1,3}|[0-9]{1,3})\))\s*(.*)$/;

const CLAUSE_MARKER_REGEX =
  /^(?:\(([\u0995-\u09B9\u09DC-\u09DF]{1,2})\))\s*(.*)$/;

const SUB_CLAUSE_BN_VOWEL_REGEX =
  /^(?:\(([\u0985-\u0994]{1,2})\))\s*(.*)$/;

const SUB_CLAUSE_ROMAN_REGEX =
  /^(?:\(([ivxlcdm]{1,6})\))\s*(.*)$/;

const EN_CLAUSE_MARKER_REGEX =
  /^(?:\(([a-z]{1,2})\))\s*(.*)$/;

const AMENDMENT_KEYWORD_REGEX =
  /সংশোধন|প্রতিস্থাপিত|প্রতিস্থাপন|সন্নিবেশিত|বিলুপ্ত|বিলোপ|সংযোজিত|প্রবিষ্ট|এর\s+পরিবর্তে|শব্দের\s+পরিবর্তে|শব্দগুলির\s+পরিবর্তে|substituted|inserted|omitted|amended|to\s+amend/i;

const TARGET_RULE_EXTRACT_REGEX =
  /(?:উপ-?বিধি\s*\([০-৯0-9]+\)\s*(?:সহ\s*)?)?(বিধি|Rule)\s*[-–—]?\s*([০-৯0-9]{1,4}(?:[\u0995-\u09B9\u09DC-\u09DF]|[A-Za-z])?)|(ধারা|Section)\s*[-–—]?\s*([০-৯0-9]{1,4}(?:[\u0995-\u09B9\u09DC-\u09DF]|[A-Za-z])?)/i;

const PAGE_NUMBER_MARGIN_REGEX =
  /^(?:(?:পৃষ্ঠা|Page)\s*[০-৯0-9]+(?:\s*(?:of|\/)\s*[০-৯0-9]+)?|[-–—]?\s*[০-৯0-9]{1,5}\s*[-–—]?|---+\s*Page\s+[0-9]+\s*---+)$/i;

const GAZETTE_HEADER_MARGIN_REGEX =
  /^(?:বাংলাদেশ\s+গেজেট(?:,\s*অতিরিক্ত)?.*|Bangladesh\s+Gazette(?:,\s*Extraordinary)?.*)$/i;

function splitHeadingAndInlineBodyFromPrefixed(rawRest: string): {
  heading: string;
  inlineBody: string;
} {
  const trimmed = rawRest.trim();
  if (!trimmed) {
    return { heading: '', inlineBody: '' };
  }
  const dashSplit = trimmed.match(
    /^(.{1,180}?)(?:[।॥.]\s*[—–-]+|[—–-]+)\s*(.*)$/
  );
  if (dashSplit) {
    return {
      heading: dashSplit[1].trim(),
      inlineBody: (dashSplit[2] ?? '').trim(),
    };
  }
  return { heading: trimmed, inlineBody: '' };
}

interface ParsedRuleToken {
  raw: string;
  normalized: string;
  numericValue: number | null;
  suffix: string;
  isCorrupted: boolean;
  isMixedScript: boolean;
  outOfRange: boolean;
  numberConfidence: ConfidenceLevel;
  warnings: string[];
}

function analyzeRuleToken(
  rawToken: string,
  maxRuleNumber: number
): ParsedRuleToken | null {
  const raw = rawToken.trim();
  if (!raw) return null;

  const matchingToken = normalizeBengaliForMatching(raw);
  const asciiConverted = bnToAsciiDigits(matchingToken);

  if (CLEAN_RULE_TOKEN_REGEX.test(matchingToken)) {
    const hasBnDigits = /[০-৯]/.test(matchingToken);
    const hasAsciiDigits = /[0-9]/.test(matchingToken);
    const isMixedScript = hasBnDigits && hasAsciiDigits;

    const numMatch = asciiConverted.match(/^([0-9]+)(.*)$/);
    const numericValue = numMatch ? Number.parseInt(numMatch[1], 10) : null;
    const suffix = numMatch ? numMatch[2] ?? '' : '';
    const outOfRange =
      numericValue === null || numericValue < 1 || numericValue > maxRuleNumber;

    const warnings: string[] = [];
    let numberConfidence: ConfidenceLevel = 'high';
    if (isMixedScript) {
      numberConfidence = 'medium';
      warnings.push(
        `Mixed Bengali/ASCII digits in rule number "${raw}" — verify against original page.`
      );
    }
    if (outOfRange) {
      numberConfidence = 'low';
      warnings.push(
        `Rule number "${raw}" (${numericValue ?? 'unknown'}) is outside expected range 1–${maxRuleNumber}.`
      );
    }

    return {
      raw,
      normalized: asciiConverted,
      numericValue,
      suffix,
      isCorrupted: false,
      isMixedScript,
      outOfRange,
      numberConfidence,
      warnings,
    };
  }

  if (CORRUPTED_NUMBER_TOKEN_REGEX.test(matchingToken)) {
    return {
      raw,
      normalized: asciiConverted,
      numericValue: null,
      suffix: '',
      isCorrupted: true,
      isMixedScript: false,
      outOfRange: false,
      numberConfidence: 'low',
      warnings: [
        `OCR-corrupted rule number token "${raw}" — not auto-corrected; manual verification required.`,
      ],
    };
  }

  return null;
}

function isStructuralLine(mLine: string): boolean {
  return (
    BN_CHAPTER_HEADER_REGEX.test(mLine) ||
    EN_CHAPTER_HEADER_REGEX.test(mLine) ||
    SCHEDULE_HEADER_REGEX.test(mLine) ||
    FORM_HEADER_REGEX.test(mLine) ||
    PREFIXED_RULE_HEADING_REGEX.test(mLine) ||
    INLINE_DASH_RULE_HEADING_REGEX.test(mLine)
  );
}

function normalizeMarginKey(mLine: string): string {
  return bnToAsciiDigits(mLine).replace(/[0-9]+/g, '#').toLowerCase();
}

function detectRepeatingHeaderFooterLines(
  pages: Array<{ pageNumber: number; origLines: string[]; matchLines: string[] }>
): {
  skipLineIndexesByPage: Map<number, Set<number>>;
  strippedCount: number;
} {
  const skipLineIndexesByPage = new Map<number, Set<number>>();
  const marginKeyPageCounts = new Map<string, Set<number>>();

  for (const page of pages) {
    const nonEmptyIndices: number[] = [];
    for (let i = 0; i < page.matchLines.length; i += 1) {
      if (page.matchLines[i].length > 0) {
        nonEmptyIndices.push(i);
      }
    }
    const edgeIndices = new Set<number>([
      ...nonEmptyIndices.slice(0, 2),
      ...nonEmptyIndices.slice(-2),
    ]);
    for (const idx of edgeIndices) {
      const mLine = page.matchLines[idx];
      if (
        !mLine ||
        isStructuralLine(mLine) ||
        isPipeTableLine(mLine) ||
        TABLE_CHAK_HEADER_REGEX.test(mLine)
      ) {
        continue;
      }
      if (nonEmptyIndices.length <= 1) continue;
      if (mLine.length > 140) continue;
      const key = normalizeMarginKey(mLine);
      if (!marginKeyPageCounts.has(key)) {
        marginKeyPageCounts.set(key, new Set<number>());
      }
      marginKeyPageCounts.get(key)!.add(page.pageNumber);
    }
  }

  const repeatedKeys = new Set<string>();
  for (const [key, pageSet] of marginKeyPageCounts.entries()) {
    if (pageSet.size >= 2) {
      repeatedKeys.add(key);
    }
  }

  let strippedCount = 0;
  for (const page of pages) {
    const skipSet = new Set<number>();
    const nonEmptyIndices: number[] = [];
    for (let i = 0; i < page.matchLines.length; i += 1) {
      if (page.matchLines[i].length > 0) {
        nonEmptyIndices.push(i);
      }
    }
    const edgeIndices = new Set<number>([
      ...nonEmptyIndices.slice(0, 2),
      ...nonEmptyIndices.slice(-2),
    ]);

    for (let idx = 0; idx < page.matchLines.length; idx += 1) {
      const mLine = page.matchLines[idx];
      if (
        !mLine ||
        isStructuralLine(mLine) ||
        isPipeTableLine(mLine) ||
        TABLE_CHAK_HEADER_REGEX.test(mLine)
      ) {
        continue;
      }

      const isEdge = edgeIndices.has(idx);
      const isPageMarker =
        PAGE_NUMBER_MARGIN_REGEX.test(mLine) &&
        (isEdge || /^---+\s*Page\s+[0-9]+\s*---+$/i.test(mLine));
      const isGazetteMargin = isEdge && GAZETTE_HEADER_MARGIN_REGEX.test(mLine);
      const isRepeatedMargin =
        nonEmptyIndices.length >= 2 &&
        isEdge &&
        repeatedKeys.has(normalizeMarginKey(mLine));

      if (isPageMarker || isGazetteMargin || isRepeatedMargin) {
        skipSet.add(idx);
        strippedCount += 1;
      }
    }

    skipLineIndexesByPage.set(page.pageNumber, skipSet);
  }

  return { skipLineIndexesByPage, strippedCount };
}

function isPipeTableLine(mLine: string): boolean {
  const pipeCount = (mLine.match(/\|/g) ?? []).length;
  return pipeCount >= 1 && mLine.replace(/\|/g, '').trim().length > 0;
}

export function extractRulesStructureItems(
  lines: string[]
): RulesStructureItem[] {
  const items: RulesStructureItem[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    let candidateRaw = rawLine.trim();
    if (!candidateRaw) continue;

    // On the rule heading line, inspect any inline body following "।—" / "।-" / ".—"
    const dashBodyMatch = candidateRaw.match(
      /^[^\n]{2,180}?(?:[।॥.]\s*[—–-]+|[—–-]+)\s*(\([^)]+\)\s+.+)$/
    );
    if (dashBodyMatch) {
      candidateRaw = dashBodyMatch[1].trim();
    }

    const mLine = normalizeBengaliForMatching(candidateRaw);
    if (!mLine) continue;

    const subRule = mLine.match(SUB_RULE_MARKER_REGEX);
    if (subRule) {
      items.push({
        kind: 'sub_rule',
        marker: `(${subRule[1]})`,
        text: candidateRaw,
      });
      continue;
    }

    const bnClause = mLine.match(CLAUSE_MARKER_REGEX);
    if (bnClause) {
      items.push({
        kind: 'clause',
        marker: `(${bnClause[1]})`,
        text: candidateRaw,
      });
      continue;
    }

    const bnSubClause = mLine.match(SUB_CLAUSE_BN_VOWEL_REGEX);
    if (bnSubClause) {
      items.push({
        kind: 'sub_clause',
        marker: `(${bnSubClause[1]})`,
        text: candidateRaw,
      });
      continue;
    }

    const romanSubClause = mLine.match(SUB_CLAUSE_ROMAN_REGEX);
    if (romanSubClause) {
      items.push({
        kind: 'sub_clause',
        marker: `(${romanSubClause[1]})`,
        text: candidateRaw,
      });
      continue;
    }

    const enClause = mLine.match(EN_CLAUSE_MARKER_REGEX);
    if (enClause) {
      items.push({
        kind: 'clause',
        marker: `(${enClause[1]})`,
        text: candidateRaw,
      });
    }
  }
  return items;
}

function formatRuleLabel(
  token: ParsedRuleToken,
  isEnglishDoc: boolean,
  explicitPrefix?: string
): string {
  if (explicitPrefix && /^Rule$/i.test(explicitPrefix)) {
    return `Rule ${token.raw}`;
  }
  if (explicitPrefix === 'বিধি') {
    return `বিধি ${token.raw}`;
  }
  if (isEnglishDoc && /^[0-9]+[A-Za-z]?$/.test(token.raw)) {
    return `Rule ${token.raw}`;
  }
  return `বিধি ${token.raw}`;
}

function hasHeadingLetters(heading: string): boolean {
  const mHeading = normalizeBengaliForMatching(heading);
  return /[\u0980-\u09FF]{2,}|[A-Za-z]{2,}/.test(mHeading);
}

function extractTargetRuleLabel(text: string): string | undefined {
  const mText = normalizeBengaliForMatching(text);
  const match = mText.match(TARGET_RULE_EXTRACT_REGEX);
  if (!match) return undefined;
  if (match[1] && match[2]) {
    const prefix = /^rule$/i.test(match[1]) ? 'Rule' : 'বিধি';
    return `${prefix} ${match[2]}`;
  }
  if (match[3] && match[4]) {
    const prefix = /^section$/i.test(match[3]) ? 'Section' : 'ধারা';
    return `${prefix} ${match[4]}`;
  }
  return undefined;
}

export function parseRulesOrAmendmentPages(
  pages: ExtractedPdfPage[],
  options?: RulesParserOptions
): RulesParseResult {
  const docType: RulesParserDocumentType =
    options?.documentType === 'Amendment' ? 'Amendment' : 'Rules';
  const maxRuleNumber =
    typeof options?.maxRuleNumber === 'number' && options.maxRuleNumber > 0
      ? Math.round(options.maxRuleNumber)
      : DEFAULT_MAX_RULE_NUMBER;
  const documentTitle = options?.fallbackTitle?.trim() || '';

  const safePages = Array.isArray(pages)
    ? [...pages]
        .filter((p) => p && typeof p.text === 'string')
        .sort((a, b) => (a.pageNumber || 1) - (b.pageNumber || 1))
    : [];

  const pageLookup = new Map<number, ExtractedPdfPage>();
  const preparedPages = safePages.map((p, idx) => {
    const pageNumber =
      typeof p.pageNumber === 'number' && p.pageNumber > 0
        ? Math.round(p.pageNumber)
        : idx + 1;
    pageLookup.set(pageNumber, p);
    const origLines = p.text.split(/\r?\n/);
    const matchLines = origLines.map((line) => normalizeBengaliForMatching(line));
    return {
      pageNumber,
      origLines,
      matchLines,
    };
  });

  const { skipLineIndexesByPage, strippedCount } =
    detectRepeatingHeaderFooterLines(preparedPages);

  const combinedMatchSample = preparedPages
    .slice(0, 3)
    .map((p) => p.matchLines.join('\n'))
    .join('\n');
  const isEnglishDominant =
    !/[\u0980-\u09FF]{3,}/.test(combinedMatchSample) &&
    /[A-Za-z]{4,}/.test(combinedMatchSample);

  const maxScheduleBlockPages =
    typeof options?.maxScheduleBlockPages === 'number' &&
    options.maxScheduleBlockPages > 0
      ? Math.round(options.maxScheduleBlockPages)
      : DEFAULT_MAX_SCHEDULE_BLOCK_PAGES;

  const blocks: RulesTypedBlock[] = [];
  const blockDocWarnings: string[] = [];
  const ruleLikeLinesInsideSchedule: RuleLikeLineInBlock[] = [];
  const unattachedNumberedLines: UnattachedNumberedLine[] = [];

  interface WorkingBlock {
    blockType: 'schedule' | 'form' | 'table';
    title: string;
    headerKey?: string;
    lines: string[];
    pages: Set<number>;
    pageStart: number;
    pageEnd: number;
    warnings: string[];
    pendingRuleLikeLines: Array<{
      pageNumber: number;
      rawLine: string;
      tokenRaw: string;
      tokenNormalized: string;
    }>;
  }

  const getBlockHeaderKey = (
    blockType: 'schedule' | 'form',
    mLine: string
  ): string => {
    const cleaned = bnToAsciiDigits(mLine).replace(/\s+/g, ' ').trim();
    if (blockType === 'form') {
      const m = cleaned.match(
        /^(?:ফরম|form)\s*[-–—:]?\s*([0-9IVXLCDM]+(?:[\u0995-\u09B9\u09DC-\u09DF]|[A-Za-z])?|[\u0995-\u09B9\u09DC-\u09DF]{1,2}|[A-Za-z]{1,2})/i
      );
      return m ? `form:${m[1].toLowerCase()}` : 'form:generic';
    }
    const m = cleaned.match(
      new RegExp(
        `^((?:${BN_ORDINAL_WORDS}|[0-9]+(?:ম|য়|য়|র্থ|ষ্ঠ|শ)?)\\s*[-–—]?\\s*তফসিল|তফসিল\\s*[-:—–]?\\s*[0-9IVXLCDM]+(?:[\\u0995-\\u09B9\\u09DC-\\u09DF]|[A-Za-z])?|(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|[IVXLCDM]+|[0-9]+(?:st|nd|rd|th)?)\\s+SCHEDULE|SCHEDULE\\s*[-:—–]?\\s*[0-9IVXLCDM]+[A-Za-z]?)`,
        'i'
      )
    );
    return m ? `schedule:${m[1].toLowerCase()}` : 'schedule:generic';
  };

  const isContinuationOfActiveBlock = (
    blockType: 'schedule' | 'form',
    mLine: string
  ): boolean => {
    if (!activeBlock || activeBlock.blockType !== blockType) return false;
    if (/চলমান|continued|\bcontd\.?\b/i.test(mLine)) return true;
    const key = getBlockHeaderKey(blockType, mLine);
    return (
      key !== `${blockType}:generic` &&
      activeBlock.headerKey !== undefined &&
      activeBlock.headerKey === key
    );
  };

  const detectRuleLikeLineInBlock = (
    origLine: string,
    mLine: string
  ): { tokenRaw: string; tokenNormalized: string } | null => {
    const prefixed = mLine.match(PREFIXED_RULE_HEADING_REGEX);
    if (prefixed) {
      const parsedTok = analyzeRuleToken(prefixed[2], maxRuleNumber);
      if (parsedTok) {
        return { tokenRaw: parsedTok.raw, tokenNormalized: parsedTok.normalized };
      }
    }
    const inlineDash = mLine.match(INLINE_DASH_RULE_HEADING_REGEX);
    if (inlineDash && hasHeadingLetters(inlineDash[2])) {
      const parsedTok = analyzeRuleToken(inlineDash[1], maxRuleNumber);
      if (parsedTok) {
        return { tokenRaw: parsedTok.raw, tokenNormalized: parsedTok.normalized };
      }
    }
    void origLine;
    return null;
  };

  let activeBlock: WorkingBlock | null = null;
  const flushBlock = () => {
    if (!activeBlock) return;
    const pagesArr = Array.from(activeBlock.pages).sort((a, b) => a - b);
    const rawText = activeBlock.lines.join('\n').trim();
    if (rawText.length > 0) {
      const blockId = `block-${blocks.length + 1}`;
      const blockWarnings = [...activeBlock.warnings];
      const pageSpan = Math.max(
        pagesArr.length,
        activeBlock.pageEnd - activeBlock.pageStart + 1
      );
      if (pageSpan > maxScheduleBlockPages) {
        const spanWarn = `${activeBlock.blockType.toUpperCase()} block "${activeBlock.title}" spans ${pageSpan} pages (exceeds max ${maxScheduleBlockPages} pages) — inspect for missing chapter or rule boundary.`;
        blockWarnings.push(spanWarn);
        blockDocWarnings.push(spanWarn);
      }

      const attachedRuleLikeLines: RuleLikeLineInBlock[] =
        activeBlock.pendingRuleLikeLines.map((item) => {
          const entry: RuleLikeLineInBlock = {
            id: `block-rulelike-${ruleLikeLinesInsideSchedule.length + 1}`,
            blockId,
            blockType: activeBlock!.blockType,
            blockTitle: activeBlock!.title,
            pageNumber: item.pageNumber,
            rawLine: item.rawLine,
            tokenRaw: item.tokenRaw,
            tokenNormalized: item.tokenNormalized,
          };
          ruleLikeLinesInsideSchedule.push(entry);
          return entry;
        });

      if (attachedRuleLikeLines.length > 0) {
        const ruleLikeWarn = `${activeBlock.blockType.toUpperCase()} block "${activeBlock.title}" contains ${attachedRuleLikeLines.length} rule-like heading line(s) inside ${activeBlock.blockType} (not parsed as rules; inspect "rule-like lines inside schedule").`;
        blockWarnings.push(ruleLikeWarn);
        blockDocWarnings.push(ruleLikeWarn);
      }

      blocks.push({
        id: blockId,
        blockType: activeBlock.blockType,
        title: activeBlock.title,
        rawText,
        pageStart: activeBlock.pageStart,
        pageEnd: activeBlock.pageEnd,
        sourcePageNumbers: pagesArr,
        sourcePagesApproved: computeSourcePagesApproved(pagesArr, pageLookup),
        warnings: blockWarnings,
        ...(attachedRuleLikeLines.length > 0
          ? { ruleLikeLines: attachedRuleLikeLines }
          : {}),
      });
    }
    activeBlock = null;
  };

  let currentChapterNumber = 'Chapter I';
  let currentChapterTitle = documentTitle || 'Document';
  let expectingChapterTitle = false;

  if (docType === 'Amendment') {
    interface WorkingAmendment {
      ruleNumberRaw: string;
      ruleNumberNormalized: string;
      numericValue: number | null;
      numberConfidence: ConfidenceLevel;
      chapterNumber: string;
      chapterTitle: string;
      lines: string[];
      pages: Set<number>;
      pageStart: number;
      pageEnd: number;
      warnings: string[];
    }

    const workingAmendments: WorkingAmendment[] = [];
    let currentSegment: WorkingAmendment | null = null;

    const flushAmendmentSegment = () => {
      if (!currentSegment) return;
      const joinedOriginal = currentSegment.lines.join('\n').trim();
      const joinedMatch = normalizeBengaliForMatching(joinedOriginal);
      if (joinedOriginal && AMENDMENT_KEYWORD_REGEX.test(joinedMatch)) {
        workingAmendments.push(currentSegment);
      }
      currentSegment = null;
    };

    for (const page of preparedPages) {
      const skipSet = skipLineIndexesByPage.get(page.pageNumber) ?? new Set<number>();

      for (let idx = 0; idx < page.origLines.length; idx += 1) {
        if (skipSet.has(idx)) continue;
        const origLine = page.origLines[idx];
        const mLine = page.matchLines[idx];
        if (!mLine) {
          if (currentSegment) {
            currentSegment.lines.push(origLine);
          } else if (activeBlock && activeBlock.blockType === 'table') {
            flushBlock();
          }
          continue;
        }

        // Handle schedule / form / table blocks identically in Amendment docs
        if (SCHEDULE_HEADER_REGEX.test(mLine)) {
          if (isContinuationOfActiveBlock('schedule', mLine)) {
            activeBlock!.lines.push(origLine);
            activeBlock!.pages.add(page.pageNumber);
            activeBlock!.pageEnd = page.pageNumber;
            continue;
          }
          flushAmendmentSegment();
          flushBlock();
          activeBlock = {
            blockType: 'schedule',
            title: origLine.trim().slice(0, 200),
            headerKey: getBlockHeaderKey('schedule', mLine),
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            warnings: [],
            pendingRuleLikeLines: [],
          };
          continue;
        }

        if (FORM_HEADER_REGEX.test(mLine)) {
          if (isContinuationOfActiveBlock('form', mLine)) {
            activeBlock!.lines.push(origLine);
            activeBlock!.pages.add(page.pageNumber);
            activeBlock!.pageEnd = page.pageNumber;
            continue;
          }
          flushAmendmentSegment();
          flushBlock();
          activeBlock = {
            blockType: 'form',
            title: origLine.trim().slice(0, 200),
            headerKey: getBlockHeaderKey('form', mLine),
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            warnings: [],
            pendingRuleLikeLines: [],
          };
          continue;
        }

        const bnChap = mLine.match(BN_CHAPTER_HEADER_REGEX);
        const enChap = !bnChap ? mLine.match(EN_CHAPTER_HEADER_REGEX) : null;
        if (bnChap || enChap) {
          flushAmendmentSegment();
          flushBlock();
          const match = (bnChap ?? enChap)!;
          currentChapterNumber = match[1].trim();
          if (match[2]?.trim()) {
            currentChapterTitle = match[2].trim().slice(0, 200);
            expectingChapterTitle = false;
          } else {
            currentChapterTitle = currentChapterNumber;
            expectingChapterTitle = true;
          }
          continue;
        }

        if (expectingChapterTitle) {
          expectingChapterTitle = false;
          if (!AMENDMENT_KEYWORD_REGEX.test(mLine) && mLine.length <= 180) {
            currentChapterTitle = origLine.trim().slice(0, 200);
            continue;
          }
        }

        const isChak = TABLE_CHAK_HEADER_REGEX.test(mLine);
        const isPipe = isPipeTableLine(mLine);

        if (activeBlock) {
          if (
            activeBlock.blockType === 'table' &&
            !isPipe &&
            !isChak
          ) {
            flushBlock();
          } else {
            activeBlock.lines.push(origLine);
            activeBlock.pages.add(page.pageNumber);
            activeBlock.pageEnd = page.pageNumber;
            const ruleLikeMatch = detectRuleLikeLineInBlock(origLine, mLine);
            if (ruleLikeMatch) {
              activeBlock.pendingRuleLikeLines.push({
                pageNumber: page.pageNumber,
                rawLine: origLine.trim(),
                tokenRaw: ruleLikeMatch.tokenRaw,
                tokenNormalized: ruleLikeMatch.tokenNormalized,
              });
            }
            continue;
          }
        }

        if (isChak || isPipe) {
          flushAmendmentSegment();
          activeBlock = {
            blockType: 'table',
            title: isChak
              ? origLine.trim().slice(0, 180)
              : `Table (Page ${page.pageNumber})`,
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            warnings: [],
            pendingRuleLikeLines: [],
          };
          continue;
        }

        // Segment amending instructions by numbered clause or prefixed section/rule
        const prefixedStart = mLine.match(
          /^(?:ধারা|Section|বিধি|Rule)\s+([^\s।॥.:—–-]+)\s*[।॥.:—–-]?\s*(.*)$/i
        );
        const dashStart = !prefixedStart
          ? mLine.match(INLINE_DASH_RULE_HEADING_REGEX)
          : null;
        const bareNumStart =
          !prefixedStart && !dashStart
            ? mLine.match(BARE_NUMBERED_LINE_REGEX)
            : null;

        const tokenCandidate = prefixedStart
          ? prefixedStart[1]
          : dashStart
          ? dashStart[1]
          : bareNumStart
          ? bareNumStart[1]
          : null;
        const parsedToken = tokenCandidate
          ? analyzeRuleToken(tokenCandidate, maxRuleNumber)
          : null;

        if (parsedToken && !parsedToken.outOfRange) {
          flushAmendmentSegment();
          currentSegment = {
            ruleNumberRaw: parsedToken.raw,
            ruleNumberNormalized: parsedToken.normalized,
            numericValue: parsedToken.numericValue,
            numberConfidence: parsedToken.numberConfidence,
            chapterNumber: currentChapterNumber,
            chapterTitle: currentChapterTitle,
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            warnings: [...parsedToken.warnings],
          };
          continue;
        }

        if (currentSegment) {
          currentSegment.lines.push(origLine);
          currentSegment.pages.add(page.pageNumber);
          currentSegment.pageEnd = page.pageNumber;
        } else if (AMENDMENT_KEYWORD_REGEX.test(mLine)) {
          currentSegment = {
            ruleNumberRaw: String(workingAmendments.length + 1),
            ruleNumberNormalized: String(workingAmendments.length + 1),
            numericValue: workingAmendments.length + 1,
            numberConfidence: 'medium',
            chapterNumber: currentChapterNumber,
            chapterTitle: currentChapterTitle,
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            warnings: [],
          };
        }
      }
    }

    flushAmendmentSegment();
    flushBlock();

    const candidates: RulesCandidate[] = workingAmendments.map((seg, idx) => {
      const text = seg.lines.join('\n').trim();
      const pagesArr = Array.from(seg.pages).sort((a, b) => a - b);
      const targetRule = extractTargetRuleLabel(text);
      const warnings = [...seg.warnings];
      if (!targetRule) {
        warnings.push(
          'Amending instruction detected without an explicit target বিধি/Rule reference — verify target manually.'
        );
      }
      return {
        id: `amendment-${idx + 1}`,
        type: 'amendment_instruction',
        ruleLabel: targetRule
          ? `Amendment → ${targetRule}`
          : `Amendment #${seg.ruleNumberRaw}`,
        ruleNumberRaw: seg.ruleNumberRaw,
        ruleNumberNormalized: seg.ruleNumberNormalized,
        numericValue: seg.numericValue,
        heading: targetRule
          ? `Amending instruction for ${targetRule}`
          : `Amending instruction (${seg.ruleNumberRaw})`,
        text,
        instructionText: text,
        targetRule,
        chapterNumber: seg.chapterNumber,
        chapterTitle: seg.chapterTitle,
        structureItems: extractRulesStructureItems(seg.lines),
        pageStart: seg.pageStart,
        pageEnd: seg.pageEnd,
        sourcePageNumbers: pagesArr,
        confidence:
          seg.numberConfidence === 'low'
            ? 'low'
            : targetRule
            ? 'medium'
            : 'low',
        numberConfidence: seg.numberConfidence,
        warnings,
        needsReview: true,
        sourcePagesApproved: computeSourcePagesApproved(pagesArr, pageLookup),
      };
    });

    const chapterMap = new Map<string, RulesChapterCount>();
    for (const c of candidates) {
      const key = `${c.chapterNumber}::${c.chapterTitle}`;
      const existing = chapterMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        chapterMap.set(key, {
          chapterNumber: c.chapterNumber,
          chapterTitle: c.chapterTitle,
          count: 1,
        });
      }
    }

    const docWarnings: string[] = [...blockDocWarnings];
    if (candidates.length === 0) {
      docWarnings.push('0 candidates: manual review required');
    }

    return {
      documentTitle,
      documentType: 'Amendment',
      totalCandidates: candidates.length,
      candidates,
      blocks,
      ruleLikeLinesInsideSchedule,
      unattachedNumberedLines,
      chapterCounts: Array.from(chapterMap.values()),
      sequenceSummary: { gaps: [], duplicates: [], outOfOrder: [] },
      warnings: docWarnings,
      emptyMessage:
        candidates.length === 0 ? '0 candidates: manual review required' : undefined,
      strippedHeaderFooterLinesCount: strippedCount,
    };
  }

  // RULES MODE
  interface WorkingRule {
    ruleLabel: string;
    ruleNumberRaw: string;
    ruleNumberNormalized: string;
    numericValue: number | null;
    suffix: string;
    heading: string;
    chapterNumber: string;
    chapterTitle: string;
    lines: string[];
    pages: Set<number>;
    pageStart: number;
    pageEnd: number;
    confidence: ConfidenceLevel;
    numberConfidence: ConfidenceLevel;
    warnings: string[];
  }

  const workingRules: WorkingRule[] = [];
  let activeRule: WorkingRule | null = null;
  const flushRule = () => {
    if (!activeRule) return;
    workingRules.push(activeRule);
    activeRule = null;
  };

  for (const page of preparedPages) {
    const skipSet = skipLineIndexesByPage.get(page.pageNumber) ?? new Set<number>();

    for (let idx = 0; idx < page.origLines.length; idx += 1) {
      if (skipSet.has(idx)) continue;
      const origLine = page.origLines[idx];
      const mLine = page.matchLines[idx];

      if (!mLine) {
        if (activeBlock && activeBlock.blockType === 'table') {
          flushBlock();
        }
        if (activeRule && activeRule.lines.length > 0) {
          activeRule.lines.push(origLine);
        }
        continue;
      }

      // 1. Schedule or Form boundaries (flush open rules/blocks and capture raw block; never parse internal numbers as rules)
      if (SCHEDULE_HEADER_REGEX.test(mLine)) {
        if (isContinuationOfActiveBlock('schedule', mLine)) {
          activeBlock!.lines.push(origLine);
          activeBlock!.pages.add(page.pageNumber);
          activeBlock!.pageEnd = page.pageNumber;
          continue;
        }
        flushRule();
        flushBlock();
        activeBlock = {
          blockType: 'schedule',
          title: origLine.trim().slice(0, 200),
          headerKey: getBlockHeaderKey('schedule', mLine),
          lines: [origLine],
          pages: new Set([page.pageNumber]),
          pageStart: page.pageNumber,
          pageEnd: page.pageNumber,
          warnings: [],
          pendingRuleLikeLines: [],
        };
        continue;
      }

      if (FORM_HEADER_REGEX.test(mLine)) {
        if (isContinuationOfActiveBlock('form', mLine)) {
          activeBlock!.lines.push(origLine);
          activeBlock!.pages.add(page.pageNumber);
          activeBlock!.pageEnd = page.pageNumber;
          continue;
        }
        flushRule();
        flushBlock();
        activeBlock = {
          blockType: 'form',
          title: origLine.trim().slice(0, 200),
          headerKey: getBlockHeaderKey('form', mLine),
          lines: [origLine],
          pages: new Set([page.pageNumber]),
          pageStart: page.pageNumber,
          pageEnd: page.pageNumber,
          warnings: [],
          pendingRuleLikeLines: [],
        };
        continue;
      }

      // 2. Chapter boundaries (অধ্যায়, পরিচ্ছেদ, ভাগ, CHAPTER, PART)
      const bnChap = mLine.match(BN_CHAPTER_HEADER_REGEX);
      const enChap = !bnChap ? mLine.match(EN_CHAPTER_HEADER_REGEX) : null;
      if (bnChap || enChap) {
        flushRule();
        flushBlock();
        const match = (bnChap ?? enChap)!;
        currentChapterNumber = match[1].replace(/\s+/g, ' ').trim();
        if (match[2]?.trim()) {
          currentChapterTitle = match[2].trim().slice(0, 200);
          expectingChapterTitle = false;
        } else {
          currentChapterTitle = currentChapterNumber;
          expectingChapterTitle = true;
        }
        continue;
      }

      // 3. Table / ছক handling
      const isChak = TABLE_CHAK_HEADER_REGEX.test(mLine);
      const isPipe = isPipeTableLine(mLine);

      if (activeBlock) {
        if (activeBlock.blockType === 'table' && !isPipe && !isChak) {
          flushBlock();
        } else {
          activeBlock.lines.push(origLine);
          activeBlock.pages.add(page.pageNumber);
          activeBlock.pageEnd = page.pageNumber;
          const ruleLikeMatch = detectRuleLikeLineInBlock(origLine, mLine);
          if (ruleLikeMatch) {
            activeBlock.pendingRuleLikeLines.push({
              pageNumber: page.pageNumber,
              rawLine: origLine.trim(),
              tokenRaw: ruleLikeMatch.tokenRaw,
              tokenNormalized: ruleLikeMatch.tokenNormalized,
            });
          }
          continue;
        }
      }

      if (isChak || isPipe) {
        // Table content becomes a separate typed block without parsing internal rows/numbers
        flushRule();
        activeBlock = {
          blockType: 'table',
          title: isChak
            ? origLine.trim().slice(0, 180)
            : `Table (Page ${page.pageNumber})`,
          lines: [origLine],
          pages: new Set([page.pageNumber]),
          pageStart: page.pageNumber,
          pageEnd: page.pageNumber,
          warnings: [],
          pendingRuleLikeLines: [],
        };
        continue;
      }

      // 4. Optional chapter title line right after a bare chapter header
      if (expectingChapterTitle) {
        const looksLikeRule =
          PREFIXED_RULE_HEADING_REGEX.test(mLine) ||
          INLINE_DASH_RULE_HEADING_REGEX.test(mLine) ||
          BARE_NUMBERED_LINE_REGEX.test(mLine);
        expectingChapterTitle = false;
        if (!looksLikeRule && mLine.length <= 200) {
          currentChapterTitle = origLine.trim().slice(0, 200);
          continue;
        }
      }

      // 5. Prefixed rule heading ("বিধি ৫। ..." or "Rule 5. ...")
      const prefixedMatch = mLine.match(PREFIXED_RULE_HEADING_REGEX);
      if (prefixedMatch) {
        const parsedToken = analyzeRuleToken(prefixedMatch[2], maxRuleNumber);
        if (parsedToken) {
          const origRest = origLine
            .replace(/^\s*(?:বিধি|Rule)\s+[^\s।॥.:—–-]+\s*[।॥.:—–-]?\s*/i, '')
            .trim();
          const split = splitHeadingAndInlineBodyFromPrefixed(origRest);
          const headingText = split.heading || origLine.trim();
          flushRule();
          activeRule = {
            ruleLabel: formatRuleLabel(
              parsedToken,
              isEnglishDominant,
              prefixedMatch[1]
            ),
            ruleNumberRaw: parsedToken.raw,
            ruleNumberNormalized: parsedToken.normalized,
            numericValue: parsedToken.numericValue,
            suffix: parsedToken.suffix,
            heading: headingText.slice(0, 300),
            chapterNumber: currentChapterNumber,
            chapterTitle: currentChapterTitle,
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            confidence: parsedToken.isCorrupted || parsedToken.outOfRange ? 'low' : 'high',
            numberConfidence: parsedToken.numberConfidence,
            warnings: [...parsedToken.warnings],
          };
          continue;
        }
      }

      // 6. Standard Gazette rule heading ("১। সংক্ষিপ্ত শিরোনাম।—" or "১২খ। শিরোনাম।-")
      const inlineDashMatch = mLine.match(INLINE_DASH_RULE_HEADING_REGEX);
      if (inlineDashMatch && hasHeadingLetters(inlineDashMatch[2])) {
        const parsedToken = analyzeRuleToken(inlineDashMatch[1], maxRuleNumber);
        if (parsedToken) {
          // Extract heading cleanly from original unmodified line where possible
          const origDashMatch = origLine.match(
            /^\s*[^\s।॥.:—–-]{1,14}\s*[।॥.]\s*(.+?)\s*(?:[।॥.]\s*[—–-]+|[—–-]+)\s*(.*)$/
          );
          const headingText = (origDashMatch?.[1] ?? inlineDashMatch[2]).trim();
          flushRule();
          activeRule = {
            ruleLabel: formatRuleLabel(parsedToken, isEnglishDominant),
            ruleNumberRaw: parsedToken.raw,
            ruleNumberNormalized: parsedToken.normalized,
            numericValue: parsedToken.numericValue,
            suffix: parsedToken.suffix,
            heading: headingText.slice(0, 300),
            chapterNumber: currentChapterNumber,
            chapterTitle: currentChapterTitle,
            lines: [origLine],
            pages: new Set([page.pageNumber]),
            pageStart: page.pageNumber,
            pageEnd: page.pageNumber,
            confidence: parsedToken.isCorrupted || parsedToken.outOfRange ? 'low' : 'high',
            numberConfidence: parsedToken.numberConfidence,
            warnings: [...parsedToken.warnings],
          };
          continue;
        }
      }

      // 7. Bare numbered line lacking "।—" / "।-" / "বিধি" pattern -> list in unattachedNumberedLines
      const bareMatch = mLine.match(BARE_NUMBERED_LINE_REGEX);
      if (bareMatch) {
        const parsedToken = analyzeRuleToken(bareMatch[1], maxRuleNumber);
        if (parsedToken && (!parsedToken.outOfRange || parsedToken.isCorrupted)) {
          unattachedNumberedLines.push({
            id: `unattached-${unattachedNumberedLines.length + 1}`,
            pageNumber: page.pageNumber,
            tokenRaw: parsedToken.raw,
            tokenNormalized: parsedToken.normalized,
            rawLine: origLine.trim(),
            numberConfidence: parsedToken.numberConfidence,
            reason: parsedToken.isCorrupted
              ? `OCR-corrupted numbered line "${parsedToken.raw}" without rule heading separator (।— / ।- / বিধি N).`
              : `Numbered line "${parsedToken.raw}" lacks standard rule heading separator (।— / ।- / বিধি N).`,
          });
        }
      }

      // 8. Continuation line of currently open rule (carried across page breaks cleanly)
      if (activeRule) {
        activeRule.lines.push(origLine);
        activeRule.pages.add(page.pageNumber);
        activeRule.pageEnd = page.pageNumber;
      }
    }
  }

  flushRule();
  flushBlock();

  // Sequence checks (gaps, duplicates, out-of-order) without inventing or dropping rules
  const gaps: SequenceGap[] = [];
  const duplicates: SequenceDuplicate[] = [];
  const outOfOrder: OutOfOrderItem[] = [];
  const seenNormalized = new Map<string, number[]>();
  const duplicateIndexSet = new Set<number>();

  for (let i = 0; i < workingRules.length; i += 1) {
    const rule = workingRules[i];
    if (rule.numericValue === null) continue;
    const normKey = rule.ruleNumberNormalized;
    const pagesList = seenNormalized.get(normKey);
    if (pagesList) {
      pagesList.push(rule.pageStart);
      duplicateIndexSet.add(i);
      rule.numberConfidence = 'low';
      if (rule.confidence === 'high') rule.confidence = 'medium';
      rule.warnings.push(
        `Duplicate rule number "${rule.ruleNumberNormalized}" (also seen on page ${pagesList[0]}).`
      );
    } else {
      seenNormalized.set(normKey, [rule.pageStart]);
    }
  }

  for (const [norm, pageNumbers] of seenNormalized.entries()) {
    if (pageNumbers.length > 1) {
      const firstRule = workingRules.find((r) => r.ruleNumberNormalized === norm);
      duplicates.push({
        ruleNumberNormalized: norm,
        numericValue: firstRule?.numericValue ?? 0,
        pageNumbers,
      });
    }
  }

  let prevNum: number | null = null;
  let prevRaw = '';
  for (let i = 0; i < workingRules.length; i += 1) {
    const rule = workingRules[i];
    const currNum = rule.numericValue;
    if (currNum === null) continue;

    if (prevNum !== null) {
      if (currNum === prevNum) {
        // Suffix rule such as 5 -> 5ক -> 5খ sits cleanly at same integer base
        if (!rule.suffix && !duplicateIndexSet.has(i)) {
          rule.warnings.push(
            `Repeated base rule number ${currNum} after ${prevRaw}.`
          );
        }
      } else if (currNum < prevNum) {
        outOfOrder.push({
          ruleNumberNormalized: rule.ruleNumberNormalized,
          numericValue: currNum,
          previousNumericValue: prevNum,
          pageNumber: rule.pageStart,
        });
        rule.numberConfidence = 'low';
        rule.confidence = 'low';
        rule.warnings.push(
          `Out-of-sequence rule number ${rule.ruleNumberNormalized} (follows ${prevRaw}).`
        );
      } else if (currNum > prevNum + 1) {
        gaps.push({
          afterRule: prevRaw,
          beforeRule: rule.ruleNumberNormalized,
          missingFrom: prevNum + 1,
          missingTo: currNum - 1,
        });
        const gapDesc =
          prevNum + 1 === currNum - 1
            ? `Missing rule ${prevNum + 1} between ${prevRaw} and ${rule.ruleNumberNormalized}.`
            : `Missing rules ${prevNum + 1}–${currNum - 1} between ${prevRaw} and ${rule.ruleNumberNormalized}.`;
        rule.warnings.push(gapDesc);
        if (rule.confidence === 'high') {
          rule.confidence = 'medium';
        }
      }
    }

    if (prevNum === null || currNum >= prevNum) {
      prevNum = currNum;
      prevRaw = rule.ruleNumberNormalized;
    }
  }

  const candidates: RulesCandidate[] = workingRules.map((rule, idx) => {
    const pagesArr = Array.from(rule.pages).sort((a, b) => a - b);
    const text = rule.lines.join('\n').trim();
    return {
      id: `rule-candidate-${idx + 1}`,
      type: 'rule',
      ruleLabel: rule.ruleLabel,
      ruleNumberRaw: rule.ruleNumberRaw,
      ruleNumberNormalized: rule.ruleNumberNormalized,
      numericValue: rule.numericValue,
      heading: rule.heading,
      text,
      chapterNumber: rule.chapterNumber,
      chapterTitle: rule.chapterTitle,
      structureItems: extractRulesStructureItems(rule.lines),
      pageStart: rule.pageStart,
      pageEnd: rule.pageEnd,
      sourcePageNumbers: pagesArr,
      confidence: rule.confidence,
      numberConfidence: rule.numberConfidence,
      warnings: Array.from(new Set(rule.warnings)),
      needsReview: true,
      sourcePagesApproved: computeSourcePagesApproved(pagesArr, pageLookup),
    };
  });

  const chapterMap = new Map<string, RulesChapterCount>();
  for (const c of candidates) {
    const key = `${c.chapterNumber}::${c.chapterTitle}`;
    const existing = chapterMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      chapterMap.set(key, {
        chapterNumber: c.chapterNumber,
        chapterTitle: c.chapterTitle,
        count: 1,
      });
    }
  }

  const docWarnings: string[] = [...blockDocWarnings];
  for (const g of gaps) {
    docWarnings.push(
      g.missingFrom === g.missingTo
        ? `Sequence gap: missing rule ${g.missingFrom} (between ${g.afterRule} and ${g.beforeRule}).`
        : `Sequence gap: missing rules ${g.missingFrom}–${g.missingTo} (between ${g.afterRule} and ${g.beforeRule}).`
    );
  }
  for (const d of duplicates) {
    docWarnings.push(
      `Duplicate rule number ${d.ruleNumberNormalized} on pages ${d.pageNumbers.join(', ')}.`
    );
  }
  for (const o of outOfOrder) {
    docWarnings.push(
      `Out-of-sequence rule ${o.ruleNumberNormalized} (follows ${o.previousNumericValue}) on page ${o.pageNumber}.`
    );
  }

  const emptyMessage =
    candidates.length === 0 ? '0 candidates: manual review required' : undefined;

  return {
    documentTitle,
    documentType: 'Rules',
    totalCandidates: candidates.length,
    candidates,
    blocks,
    ruleLikeLinesInsideSchedule,
    unattachedNumberedLines,
    chapterCounts: Array.from(chapterMap.values()),
    sequenceSummary: {
      gaps,
      duplicates,
      outOfOrder,
    },
    warnings: docWarnings,
    emptyMessage,
    strippedHeaderFooterLinesCount: strippedCount,
  };
}
