import type {
  AiActionStep,
  AiStatutoryBasis,
} from '../types/legal';
import type { RetrievedVerifiedSource } from './firestoreRagRetrieval.ts';
import {
  normalizeDigitsToAscii,
  normalizeSectionKey,
  sectionKeysMatch,
} from './legalRag.ts';

export interface RawAssistantStage2 {
  plainExplanation?: string;
  statutoryBasis?: Array<{
    sectionNumber?: string;
    chapterLabel?: string;
    actName?: string;
    documentId?: string;
    sectionId?: string;
    chunkId?: string;
    sourcePage?: number;
    subsection?: string;
    sourceType?: 'verified_statute' | 'demonstration_excerpt';
    quotedText?: string;
    relevanceNote?: string;
  }>;
  uncertaintyAndGaps?: string;
}

export interface CitationAuditReport {
  droppedHallucinatedCitations: string[];
  strippedFreeTextCitations: string[];
  replacedFabricatedQuotes: string[];
  invalidSubsectionFlags: string[];
  addedNoEvidenceNotice: boolean;
}

export interface VerifiedAssistantOutput {
  stage1IssueSummary: string;
  stage2Analyze: {
    plainExplanation: string;
    statutoryBasis: AiStatutoryBasis[];
    uncertaintyAndGaps: string;
  };
  stage3Act: {
    initialActions: AiActionStep[];
    evidenceToPreserve: string[];
    contactsAndAuthorities: string[];
    communicationDraft: string;
    furtherGuidanceTopics: string[];
  };
  auditReport: CitationAuditReport;
}

const ASCII_TO_BANGLA_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

const ASCII_TO_BANGLA_SUFFIX: Record<string, string> = {
  a: 'ক',
  b: 'খ',
  c: 'গ',
  d: 'ঘ',
  e: 'ঙ',
  f: 'চ',
  g: 'ছ',
  h: 'জ',
};

export function toBanglaDigits(input: string): string {
  return (input || '').replace(/[0-9]/g, (d) => ASCII_TO_BANGLA_DIGITS[d] ?? d);
}

/**
 * Formats document title for user-facing Statutory Basis cards.
 * Never exposes raw upload filenames for Bangladesh Labour Act, 2006.
 */
export function formatStatuteDocumentDisplayName(
  actName?: string,
  responseLanguage: 'en' | 'bn' = 'bn'
): string {
  const raw = (actName || '').trim();
  if (
    !raw ||
    /bangladesh\s+labou?r\s+act|বাংলাদেশ\s+শ্রম\s+আইন|gazette|compressed|merged|ocr|\.pdf|upload/i.test(
      raw
    )
  ) {
    return responseLanguage === 'en'
      ? 'Bangladesh Labour Act, 2006'
      : 'বাংলাদেশ শ্রম আইন, ২০০৬';
  }
  return raw;
}

/**
 * Formats section + chapter heading cleanly for Statutory Basis cards:
 * e.g. "ধারা ১২৩ · দশম অধ্যায়: মজুরী ও উহার পরিশোধ" or "ধারা ১২৩" when chapter is unknown.
 * Never emits bogus "Chapter I" or "-" placeholders.
 */
export function formatStatuteSectionHeading(
  basis: Pick<AiStatutoryBasis, 'sectionNumber' | 'chapterLabel' | 'subsection'>,
  responseLanguage: 'en' | 'bn' = 'bn'
): string {
  const canonicalKey = normalizeSectionKey(basis.sectionNumber || '');
  let sectionDisplay = (basis.sectionNumber || '').trim();
  if (responseLanguage === 'en') {
    if (canonicalKey.startsWith('rule:')) {
      sectionDisplay = `Rule ${canonicalKey.slice(5).toUpperCase()}`;
    } else if (canonicalKey) {
      const asciiKey = normalizeDigitsToAscii(canonicalKey).replace(
        /[ক-হ]$/,
        (ch) => {
          const entry = Object.entries(ASCII_TO_BANGLA_SUFFIX).find(
            ([, bn]) => bn === ch
          );
          return entry ? entry[0].toUpperCase() : ch;
        }
      );
      sectionDisplay = `Section ${asciiKey}`;
    }
  } else if (canonicalKey.startsWith('rule:')) {
    const numPart = canonicalKey.slice(5);
    const bnNum = toBanglaDigits(numPart).replace(
      /[a-h]$/i,
      (ch) => ASCII_TO_BANGLA_SUFFIX[ch.toLowerCase()] ?? ch
    );
    sectionDisplay = `বিধি ${bnNum}`;
  } else if (canonicalKey) {
    const bnNum = toBanglaDigits(canonicalKey).replace(
      /[a-h]$/i,
      (ch) => ASCII_TO_BANGLA_SUFFIX[ch.toLowerCase()] ?? ch
    );
    sectionDisplay = `ধারা ${bnNum}`;
  }

  const subPart = (basis.subsection || '').trim();
  const sectionWithSub = subPart ? `${sectionDisplay} ${subPart}` : sectionDisplay;

  let chapter = (basis.chapterLabel || '').normalize('NFC').trim();
  const secIntMatch = normalizeDigitsToAscii(canonicalKey).match(/(\d+)/);
  const secInt = secIntMatch ? Number(secIntMatch[1]) : null;
  if (
    !chapter ||
    /^[-—–.\s]+$/.test(chapter) ||
    /^(?:unknown|none|n\/a|document)$/i.test(chapter) ||
    (/^chapter\s+i(?:\s+preliminary)?$/i.test(chapter) &&
      (secInt === null || secInt > 10))
  ) {
    chapter = '';
  }

  if (chapter) {
    return `${sectionWithSub} · ${chapter}`;
  }
  return sectionWithSub;
}

/**
 * Ensures assistant prose addresses the user directly as "আপনি" / "আপনার"
 * (or "you" / "your" in English), never referring to the user in third person
 * as "শ্রমিক" or "the worker". Never call this on quoted statute text.
 */
export function normalizeAssistantUserAddressing(text: string): string {
  if (!text) return '';
  return text
    .replace(/শ্রমিক\s+জানতে\s+চেয়েছেন/g, 'আপনি জানতে চেয়েছেন')
    .replace(/শ্রমিক\s+জানতে\s+চেয়েছেন/g, 'আপনি জানতে চেয়েছেন')
    .replace(/শ্রমিক\s+জানিয়েছেন/g, 'আপনি জানিয়েছেন')
    .replace(/শ্রমিক\s+জানিয়েছেন/g, 'আপনি জানিয়েছেন')
    .replace(/শ্রমিক\s+বলেছেন/g, 'আপনি বলেছেন')
    .replace(/শ্রমিক\s+উল্লেখ\s+করেছেন/g, 'আপনি উল্লেখ করেছেন')
    .replace(/শ্রমিক\s+অভিযোগ\s+করেছেন/g, 'আপনি জানিয়েছেন')
    .replace(/(?:একজন\s+)?শ্রমিক\s+হিসেবে/g, 'আপনার ক্ষেত্রে')
    .replace(/(?:সংশ্লিষ্ট|উক্ত|অভিযোগকারী)\s+শ্রমিক(?:ের)?/g, 'আপনার')
    .replace(/শ্রমিকের\s+(বেতন|মজুরি|মজুরী|চাকরি|ছুটি|অধিকার|বকেয়া|বকেয়া|সমস্যা|ক্ষেত্রে|পাওনা|কাজ)/g, 'আপনার $1')
    .replace(/শ্রমিককে(?=$|[\s.,;:!?()[\]।|—–\-/'"])/g, 'আপনাকে')
    .replace(/শ্রমিকের(?=$|[\s.,;:!?()[\]।|—–\-/'"])/g, 'আপনার')
    .replace(/(^|[।\n.!?]\s*)শ্রমিক\s+/g, '$1আপনি ')
    .replace(/\b[Tt]he worker is asking\b/g, 'You are asking')
    .replace(/\b[Tt]he worker asks\b/g, 'You ask')
    .replace(/\b[Tt]he worker says\b/g, 'You say')
    .replace(/\b[Tt]he worker states\b/g, 'You state')
    .replace(/\bthe worker's\b/g, 'your')
    .replace(/\bThe worker's\b/g, 'Your')
    .replace(/\bfor the worker\b/g, 'for you')
    .replace(/\bthe worker\b/g, 'you')
    .replace(/\bThe worker\b/g, 'You');
}

const WORD_NUMBER_MAP: Array<{ pattern: RegExp; num: string }> = [
  { pattern: /\b(one|first)\b|এক(?:টি|বার)?(?=\s)/gi, num: '1' },
  { pattern: /\b(two|twice|double)\b|দুই|দ্বিগুণ/gi, num: '2' },
  { pattern: /\bthree\b|তিন/gi, num: '3' },
  { pattern: /\bfour\b|চার/gi, num: '4' },
  { pattern: /\bfive\b|পাঁচ/gi, num: '5' },
  { pattern: /\bsix\b|ছয়|ছয়/gi, num: '6' },
  { pattern: /\b(seven|seventh)\b|সাত|সপ্তম/gi, num: '7' },
  { pattern: /\beight\b|আট/gi, num: '8' },
  { pattern: /\bten\b|দশ/gi, num: '10' },
  { pattern: /\btwelve\b|বারো|বার/gi, num: '12' },
  { pattern: /\bfourteen\b|চৌদ্দ/gi, num: '14' },
  { pattern: /\bsixteen\b|ষোল/gi, num: '16' },
  { pattern: /\bthirty\b|ত্রিশ/gi, num: '30' },
  { pattern: /\bsixty\b|ষাট/gi, num: '60' },
  { pattern: /\bone hundred(?: and)? twenty\b|একশত\s*বিশ/gi, num: '120' },
];

function extractAllowedNumbersFromSources(
  retrievedSources: RetrievedVerifiedSource[]
): Set<string> {
  const allowed = new Set<string>(['2006', '999', '16357', '16430']);
  const corpus = retrievedSources
    .map((s) => `${s.sectionNumber} ${s.title} ${s.textEn} ${s.textBn}`)
    .join(' ');
  const asciiCorpus = normalizeDigitsToAscii(corpus.normalize('NFC'));
  for (const m of asciiCorpus.matchAll(/\b\d+\b/g)) {
    allowed.add(m[0]);
  }
  for (const entry of WORD_NUMBER_MAP) {
    if (entry.pattern.test(corpus)) {
      allowed.add(entry.num);
    }
    entry.pattern.lastIndex = 0;
  }
  return allowed;
}

/**
 * Strips unsupported legal duration/deadline/amount numbers and sweeping
 * unsupported judgments ("সম্পূর্ণ অন্যায়", "সম্পূর্ণ বেআইনি") from Stage 2 explanation
 * unless explicitly supported by retrievedSources.
 */
export function stripUnsupportedClaimsAndNumbers(params: {
  text: string;
  retrievedSources: RetrievedVerifiedSource[];
  uiLanguage: 'en' | 'bn';
}): string {
  const raw = (params.text || '').normalize('NFC');
  if (!raw.trim()) return '';

  const corpusCombined = params.retrievedSources
    .map((s) => `${s.textEn}\n${s.textBn}`)
    .join('\n')
    .normalize('NFC');

  let updated = raw;

  // Remove sweeping unsupported judgment labels unless verbatim in retrieved text
  const judgmentChecks: Array<{ regex: RegExp; literal: string; fallback: string }> = [
    {
      regex: /সম্পূর্ণ\s*(?:অন্যায়|অন্যায়|বেআইনি|বেআইনী|অবৈধ)/g,
      literal: 'সম্পূর্ণ অন্যায়',
      fallback: 'আইনগতভাবে পর্যালোচনাযোগ্য',
    },
    {
      regex: /\b(?:completely|totally|100%)\s+(?:illegal|unlawful|unfair)\b/gi,
      literal: 'completely illegal',
      fallback: 'subject to labour law review',
    },
  ];
  for (const jc of judgmentChecks) {
    if (!corpusCombined.toLowerCase().includes(jc.literal.toLowerCase())) {
      updated = updated.replace(jc.regex, jc.fallback);
    }
  }

  const allowedNumbers = extractAllowedNumbersFromSources(params.retrievedSources);
  const replacementPeriod =
    params.uiLanguage === 'bn'
      ? 'নির্ধারিত সময়সীমা'
      : 'the applicable statutory period';

  // Scrub numeric duration / amount claims not backed by retrieved verified sections
  const durationRegex =
    /([0-9০-৯]+)\s*(?:টি|টা|দিন(?:ের|ে)?|কর্মদিবস(?:ের|ে)?|সপ্তাহ(?:ের|ে)?|মাস(?:ের|ে)?|বছর(?:ের|ে)?|বৎসর(?:ের|ে)?|ঘণ্টা(?:র|য়|য়)?|টাকা(?:র|য়|য়)?|%|working\s+days?|days?|weeks?|months?|years?|hours?|taka|percent)(?=$|[\s.,;:!?()[\]।|—–\-/'"])/gi;

  updated = updated.replace(durationRegex, (fullMatch, numRaw: string) => {
    const asciiNum = normalizeDigitsToAscii(numRaw);
    if (params.retrievedSources.length === 0) {
      return replacementPeriod;
    }
    if (allowedNumbers.has(asciiNum)) {
      return fullMatch;
    }
    return replacementPeriod;
  });

  // Also strip Bangla/English written-word duration claims when no verified section backs them
  const wordDurationRegex =
    /(?:^|[\s(])((?:এক|দুই|তিন|চার|পাঁচ|ছয়|ছয়|সাত|আট|দশ|বারো|চৌদ্দ|ষোল|ত্রিশ|ষাট|eight|ten|twelve|fourteen|sixteen|thirty|sixty|seven)\s+(?:দিন(?:ের|ে)?|কর্মদিবস(?:ের|ে)?|সপ্তাহ(?:ের|ে)?|মাস(?:ের|ে)?|বছর(?:ের|ে)?|বৎসর(?:ের|ে)?|days?|working\s+days?|weeks?|months?|years?))(?=$|[\s.,;:!?()[\]।|—–\-/'"])/gi;

  updated = updated.replace(wordDurationRegex, (fullMatch, phrase: string) => {
    if (params.retrievedSources.length === 0) {
      return fullMatch.replace(phrase, replacementPeriod);
    }
    for (const entry of WORD_NUMBER_MAP) {
      entry.pattern.lastIndex = 0;
      if (entry.pattern.test(phrase)) {
        entry.pattern.lastIndex = 0;
        if (allowedNumbers.has(entry.num)) {
          return fullMatch;
        }
        return fullMatch.replace(phrase, replacementPeriod);
      }
    }
    return fullMatch;
  });

  return updated.replace(/\s{2,}/g, ' ').trim();
}

function normalizeForMatch(text: string): string {
  return normalizeDigitsToAscii((text || '').normalize('NFC'))
    .toLowerCase()
    .replace(/['"“”‘’`.,;:!?()[\]{}—–\-।|/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts explicit section keys cited inside free text, ignoring years (2006)
 * and helplines (999, 16357, 16430).
 */
export function extractSectionCitationsFromText(
  text: string
): Array<{ rawMatch: string; canonicalKey: string }> {
  const results: Array<{ rawMatch: string; canonicalKey: string }> = [];
  if (!text) return results;

  const normalized = text.normalize('NFC');
  const enRegex =
    /\b(?:Section|Sec\.?|Sections)\s+([0-9০-৯]{1,3}[A-Za-zক-হ]?(?:\([0-9০-৯A-Za-zক-হ]+\))*)/gi;
  for (const m of normalized.matchAll(enRegex)) {
    const rawNum = m[1]?.split('(')[0] ?? '';
    const key = normalizeSectionKey(rawNum);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }

  const enRuleRegex =
    /\b(?:Rule|Rules)\s+([0-9০-৯]{1,3}[A-Za-zক-হ]?(?:\([0-9০-৯A-Za-zক-হ]+\))*)/gi;
  for (const m of normalized.matchAll(enRuleRegex)) {
    const rawNum = m[1]?.split('(')[0] ?? '';
    const key = normalizeSectionKey(`Rule ${rawNum}`);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }

  const bnRegex =
    /ধারা\s+([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)/g;
  for (const m of normalized.matchAll(bnRegex)) {
    const rawNum = m[1]?.split('(')[0] ?? '';
    const key = normalizeSectionKey(rawNum);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }

  const bnReverseRegex =
    /([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)\s*(?:নং\s*)?ধারা(?:য়|য়|র|তে|টি)?/g;
  for (const m of normalized.matchAll(bnReverseRegex)) {
    const rawNum = m[1]?.split('(')[0] ?? '';
    const key = normalizeSectionKey(rawNum);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }

  const bnRuleRegex =
    /(?:বিধি|উপ-?বিধি)\s+([০-৯0-9]{1,3}[ক-হA-Za-z]?(?:\([০-৯0-9ক-হA-Za-z]+\))*)/g;
  for (const m of normalized.matchAll(bnRuleRegex)) {
    const rawNum = m[1]?.split('(')[0] ?? '';
    const key = normalizeSectionKey(`বিধি ${rawNum}`);
    if (key) {
      results.push({ rawMatch: m[0], canonicalKey: key });
    }
  }

  return results;
}

/**
 * Extracts subsection markers like (1), (2A), (১), (ক) normalized to ASCII digits.
 */
export function extractNormalizedSubsections(text: string): string[] {
  if (!text) return [];
  const ascii = normalizeDigitsToAscii(text.normalize('NFC'));
  const markers = new Set<string>();
  const regex = /\(([0-9]{1,3}[a-zA-Zক-হ]?|[ক-হ]{1,2}|[a-z]{1,2})\)/g;
  for (const m of ascii.matchAll(regex)) {
    if (m[1]) {
      markers.add(`(${m[1].toLowerCase()})`);
    }
  }
  return Array.from(markers);
}

function sourceContainsSubsection(
  source: RetrievedVerifiedSource,
  subsectionRaw: string
): boolean {
  const requested = extractNormalizedSubsections(subsectionRaw);
  if (requested.length === 0) return true;
  const combinedSourceText = `${source.textEn}\n${source.textBn}`;
  const availableMarkers = new Set(
    extractNormalizedSubsections(combinedSourceText)
  );
  return requested.every((req) => availableMarkers.has(req));
}

function cleanStatutoryText(text: string): string {
  if (!text) return '';
  return text
    .replace(/--- Page \d+ ---/g, '')
    .replace(/https?:\/\/[^\s]+/g, '')
    .replace(/\b(doc|section|chunk)-[a-zA-Z0-9_-]+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractVerbatimSnippet(
  source: RetrievedVerifiedSource,
  preferredLang: 'en' | 'bn' | 'banglish'
): string {
  const preferBn = preferredLang === 'bn' || preferredLang === 'banglish';
  const raw = preferBn
    ? source.textBn || source.textEn
    : source.textEn || source.textBn;
  return cleanStatutoryText(raw);
}

/**
 * Verifies whether AI-provided quotedText faithfully matches the verified source text.
 */
export function isQuoteFaithfulToSource(
  quotedText: string,
  source: RetrievedVerifiedSource
): boolean {
  const normQuote = normalizeForMatch(quotedText);
  if (!normQuote || normQuote.length < 10) return false;

  const normEn = normalizeForMatch(source.textEn);
  const normBn = normalizeForMatch(source.textBn);
  const combined = `${normEn} ${normBn}`.trim();

  if (normEn.includes(normQuote) || normBn.includes(normQuote)) {
    return true;
  }

  // Strip ellipsis if AI omitted middle clauses ("..."), check each segment >= 12 chars
  const segments = quotedText
    .split(/\.\.\.|…/)
    .map((s) => normalizeForMatch(s))
    .filter((s) => s.length >= 12);
  if (
    segments.length > 0 &&
    segments.every((seg) => normEn.includes(seg) || normBn.includes(seg))
  ) {
    return true;
  }

  // Fallback token overlap check: require >= 75% of meaningful quote tokens in source
  // AND any digits inside quote must exist in source (prevents changing numbers/days/rates!)
  const quoteNumbers = normQuote.match(/\b\d+\b/g) ?? [];
  const sourceNumbers = new Set(combined.match(/\b\d+\b/g) ?? []);
  for (const num of quoteNumbers) {
    if (!sourceNumbers.has(num)) {
      return false;
    }
  }

  const quoteTokens = normQuote.split(' ').filter((t) => t.length >= 2);
  if (quoteTokens.length < 3) return false;

  const sourceTokenSet = new Set(combined.split(' ').filter(Boolean));
  let matched = 0;
  for (const tok of quoteTokens) {
    if (sourceTokenSet.has(tok)) {
      matched += 1;
    }
  }
  return matched / quoteTokens.length >= 0.78;
}

function findMatchingRetrievedSource(
  basis: NonNullable<RawAssistantStage2['statutoryBasis']>[number],
  retrievedSources: RetrievedVerifiedSource[]
): RetrievedVerifiedSource | undefined {
  if (basis.sectionId) {
    const byId = retrievedSources.find(
      (s) => s.sectionId === basis.sectionId?.trim()
    );
    if (byId) return byId;
  }

  const requestedKey = normalizeSectionKey(basis.sectionNumber ?? '');
  if (!requestedKey) return undefined;

  if (basis.documentId) {
    const byDocAndNum = retrievedSources.find(
      (s) =>
        s.documentId === basis.documentId?.trim() &&
        sectionKeysMatch(normalizeSectionKey(s.sectionNumber), requestedKey)
    );
    if (byDocAndNum) return byDocAndNum;
  }

  return retrievedSources.find((s) =>
    sectionKeysMatch(normalizeSectionKey(s.sectionNumber), requestedKey)
  );
}

function isKeyInAllowedSet(key: string, allowedKeys: Set<string>): boolean {
  if (allowedKeys.has(key)) return true;
  for (const allowed of allowedKeys) {
    if (sectionKeysMatch(key, allowed)) return true;
  }
  return false;
}

export function sanitizeFreeTextUnverifiedCitations(params: {
  text: string;
  allowedKeys: Set<string>;
  uiLanguage: 'en' | 'bn';
}): { sanitized: string; stripped: string[] } {
  const { text, allowedKeys, uiLanguage } = params;
  if (!text) return { sanitized: '', stripped: [] };

  const stripped: string[] = [];
  let updated = text;

  const replacementLabel =
    uiLanguage === 'bn'
      ? 'শ্রম আইনের প্রাসঙ্গিক নীতিমালা'
      : 'relevant labour law principles';

  const matches = extractSectionCitationsFromText(text);
  // Replace longest matches first to avoid partial overlaps
  const uniqueRawMatches = Array.from(
    new Set(
      matches
        .filter((m) => !isKeyInAllowedSet(m.canonicalKey, allowedKeys))
        .map((m) => m.rawMatch)
    )
  ).sort((a, b) => b.length - a.length);

  for (const rawMatch of uniqueRawMatches) {
    stripped.push(rawMatch);
    updated = updated.split(rawMatch).join(replacementLabel);
  }

  return { sanitized: updated, stripped };
}

export function buildCannotVerifyNotice(params: {
  totalPublishedCorpusCount: number;
  uiLanguage: 'en' | 'bn';
  detectedInputScript: 'en' | 'bn' | 'banglish';
}): string {
  const useBn = params.uiLanguage === 'bn';

  return useBn
    ? 'এই প্রশ্নের জন্য নির্দিষ্ট আইনি ধারা নিশ্চিত করা যায়নি; নিচে বাস্তবসম্মত করণীয় দেওয়া হলো।'
    : 'No matching legal section could be confirmed for this question; practical next steps are listed below.';
}

function buildBasisEntryFromSource(params: {
  source: RetrievedVerifiedSource;
  relevanceNote?: string;
  quotedText?: string;
  subsection?: string;
  detectedInputScript: 'en' | 'bn' | 'banglish';
  uiLanguage: 'en' | 'bn';
}): AiStatutoryBasis {
  const { source, uiLanguage } = params;
  const fallbackNote =
    uiLanguage === 'bn'
      ? 'এই যাচাইকৃত ধারার আলোকে আপনার পরিস্থিতি পর্যালোচনা করুন।'
      : 'Review this verified statutory provision in relation to your workplace facts.';

  return {
    sectionNumber: source.sectionNumber,
    chapterLabel: source.chapterLabel,
    actName: source.actName,
    ...(source.documentId ? { documentId: source.documentId } : {}),
    sectionId: source.sectionId,
    ...(source.chunkId ? { chunkId: source.chunkId } : {}),
    ...(typeof source.sourcePage === 'number'
      ? { sourcePage: source.sourcePage }
      : {}),
    ...(params.subsection ? { subsection: params.subsection } : {}),
    sourceType: 'verified_statute',
    quotedText:
      params.quotedText || extractVerbatimSnippet(source, uiLanguage),
    englishTranslation:
      source.textEn &&
      source.textEn.trim() &&
      source.textEn !== source.textBn &&
      !/^https?:\/\//i.test(source.textEn.trim()) &&
      !source.textEn.includes('storagePath')
        ? cleanStatutoryText(source.textEn)
        : undefined,
    relevanceNote: params.relevanceNote || fallbackNote,
  };
}

/**
 * Deterministic post-generation citation integrity gate.
 * Ensures:
 * - Zero hallucinated section numbers (only retrievedSources can be cited)
 * - Authoritative metadata (actName, documentId, sectionId, chunkId, sourcePage) restored from Firestore
 * - Quotes strictly match verified statutory text (distorting/fabricated quotes replaced with verbatim snippet)
 * - Unsupported subsection claims flagged
 * - Unverified section citations and unsupported numbers/judgments stripped from explanations
 * - User addressed directly as "আপনি"/"you", never third-person "শ্রমিক"/"worker"
 * - Explicit "cannot verify applicable provision" notice when supporting evidence is absent
 */
export function verifyAndSanitizeAssistantResponse(params: {
  issueSummary: string;
  stage2: RawAssistantStage2;
  stage3: {
    initialActions: AiActionStep[];
    evidenceToPreserve: string[];
    contactsAndAuthorities: string[];
    communicationDraft: string;
    furtherGuidanceTopics: string[];
  };
  retrievedSources: RetrievedVerifiedSource[];
  totalPublishedCorpusCount: number;
  retrievalErrors: string[];
  uiLanguage: 'en' | 'bn';
  detectedInputScript: 'en' | 'bn' | 'banglish';
}): VerifiedAssistantOutput {
  const allowedKeys = new Set(
    params.retrievedSources
      .map((s) => normalizeSectionKey(s.sectionNumber))
      .filter(Boolean)
  );

  const auditReport: CitationAuditReport = {
    droppedHallucinatedCitations: [],
    strippedFreeTextCitations: [],
    replacedFabricatedQuotes: [],
    invalidSubsectionFlags: [],
    addedNoEvidenceNotice: false,
  };

  const verifiedBasis: AiStatutoryBasis[] = [];
  const seenSectionIds = new Set<string>();
  const includedSourceIds = new Set<string>();

  if (params.retrievedSources.length > 0) {
    for (const rawItem of params.stage2.statutoryBasis ?? []) {
      if (rawItem.sourceType && rawItem.sourceType !== 'verified_statute') {
        auditReport.droppedHallucinatedCitations.push(
          rawItem.sectionNumber || 'non_verified_source'
        );
        continue;
      }

      const matchedSource = findMatchingRetrievedSource(
        rawItem,
        params.retrievedSources
      );

      if (!matchedSource) {
        auditReport.droppedHallucinatedCitations.push(
          rawItem.sectionNumber || 'unknown_section'
        );
        continue;
      }

      const dedupeKey = `${matchedSource.sectionId}::${normalizeDigitsToAscii(
        rawItem.subsection ?? ''
      )}`;
      if (seenSectionIds.has(dedupeKey)) {
        continue;
      }
      seenSectionIds.add(dedupeKey);
      includedSourceIds.add(matchedSource.sectionId);

      // Verify subsection marker if explicitly cited in subsection or sectionNumber
      const citedSubsections = extractNormalizedSubsections(
        `${rawItem.subsection ?? ''} ${rawItem.sectionNumber ?? ''}`
      );
      let validatedSubsection: string | undefined;
      if (citedSubsections.length > 0) {
        const allSubsectionsValid = citedSubsections.every((sub) =>
          sourceContainsSubsection(matchedSource, sub)
        );
        if (allSubsectionsValid) {
          validatedSubsection = citedSubsections.join(', ');
        } else {
          auditReport.invalidSubsectionFlags.push(
            `${matchedSource.sectionNumber} ${citedSubsections.join(', ')}`
          );
        }
      }

      // Verify verbatim quotedText against retrieved text; replace if fabricated/distorted
      const rawQuote = (rawItem.quotedText ?? '').trim();
      let safeQuote: string;
      if (isQuoteFaithfulToSource(rawQuote, matchedSource)) {
        safeQuote = rawQuote;
      } else {
        safeQuote = extractVerbatimSnippet(
          matchedSource,
          params.uiLanguage
        );
        if (rawQuote) {
          auditReport.replacedFabricatedQuotes.push(matchedSource.sectionNumber);
        }
      }

      const relevanceResult = sanitizeFreeTextUnverifiedCitations({
        text: normalizeAssistantUserAddressing(
          (rawItem.relevanceNote ?? '').trim()
        ),
        allowedKeys,
        uiLanguage: params.uiLanguage,
      });
      auditReport.strippedFreeTextCitations.push(...relevanceResult.stripped);

      verifiedBasis.push(
        buildBasisEntryFromSource({
          source: matchedSource,
          quotedText: safeQuote,
          relevanceNote: relevanceResult.sanitized,
          subsection: validatedSubsection,
          detectedInputScript: params.detectedInputScript,
          uiLanguage: params.uiLanguage,
        })
      );
    }

    // If Gemini failed to list any retrieved verified section, attach top retrieved verified sources
    if (verifiedBasis.length === 0) {
      for (const src of params.retrievedSources.slice(0, 3)) {
        if (!includedSourceIds.has(src.sectionId)) {
          includedSourceIds.add(src.sectionId);
          verifiedBasis.push(
            buildBasisEntryFromSource({
              source: src,
              detectedInputScript: params.detectedInputScript,
              uiLanguage: params.uiLanguage,
            })
          );
        }
      }
    } else {
      // Ensure mandatory retrieved wage-dispute sections (123, 132, 124ক) are never omitted by LLM
      const mandatoryWageKeys = ['123', '132', '124ক'];
      for (const src of params.retrievedSources) {
        if (includedSourceIds.has(src.sectionId)) continue;
        const srcKey = normalizeSectionKey(src.sectionNumber);
        if (mandatoryWageKeys.some((mk) => sectionKeysMatch(srcKey, mk))) {
          includedSourceIds.add(src.sectionId);
          verifiedBasis.push(
            buildBasisEntryFromSource({
              source: src,
              detectedInputScript: params.detectedInputScript,
              uiLanguage: params.uiLanguage,
            })
          );
        }
      }
    }
  }

  // Sanitize free-text fields across Stage 1, 2, 3 so fabricated citations,
  // unsupported day/amount claims, and third-person "শ্রমিক" phrasing cannot slip through
  const s1Result = sanitizeFreeTextUnverifiedCitations({
    text: normalizeAssistantUserAddressing(params.issueSummary),
    allowedKeys,
    uiLanguage: params.uiLanguage,
  });
  const s2ExplainRaw = normalizeAssistantUserAddressing(
    params.stage2.plainExplanation ?? ''
  );
  const s2ExplainResult = sanitizeFreeTextUnverifiedCitations({
    text: s2ExplainRaw,
    allowedKeys,
    uiLanguage: params.uiLanguage,
  });
  const s2HardenedExplanation = stripUnsupportedClaimsAndNumbers({
    text: s2ExplainResult.sanitized,
    retrievedSources: params.retrievedSources,
    uiLanguage: params.uiLanguage,
  });

  const s3DraftResult = sanitizeFreeTextUnverifiedCitations({
    text: params.stage3.communicationDraft ?? '',
    allowedKeys,
    uiLanguage: params.uiLanguage,
  });

  const sanitizedActions: AiActionStep[] = params.stage3.initialActions.map(
    (step) => {
      const tRes = sanitizeFreeTextUnverifiedCitations({
        text: normalizeAssistantUserAddressing(step.title),
        allowedKeys,
        uiLanguage: params.uiLanguage,
      });
      const dRes = sanitizeFreeTextUnverifiedCitations({
        text: normalizeAssistantUserAddressing(step.detail),
        allowedKeys,
        uiLanguage: params.uiLanguage,
      });
      auditReport.strippedFreeTextCitations.push(...tRes.stripped, ...dRes.stripped);
      return {
        ...step,
        title: tRes.sanitized,
        detail: dRes.sanitized,
      };
    }
  );

  auditReport.strippedFreeTextCitations.push(
    ...s1Result.stripped,
    ...s2ExplainResult.stripped,
    ...s3DraftResult.stripped
  );
  auditReport.strippedFreeTextCitations = Array.from(
    new Set(auditReport.strippedFreeTextCitations)
  );

  const defaultPracticalSteps = (
    useBn: boolean
  ): AiActionStep[] =>
    useBn
      ? [
          {
            title: 'নিয়োগকর্তা বা এইচআর-কে লিখিতভাবে জানান',
            detail:
              'আপনার বেতন, ছুটি বা চাকরি-সংক্রান্ত দাবিটি স্পষ্টভাবে লিখে ইমেইল, চিঠি বা মেসেজের মাধ্যমে HR/ম্যানেজমেন্টের কাছে জমা দিন এবং তার কপি সংরক্ষণ করুন।',
            priority: 'immediate',
          },
          {
            title: 'প্রয়োজনীয় প্রমাণপত্র সংরক্ষণ করুন',
            detail:
              'নিয়োগপত্র, বেতন স্লিপ, হাজিরা রেকর্ড, আইডি কার্ড এবং ম্যানেজারের সাথে কথোপকথনের স্ক্রিনশট বা তারিখ লিখে নিরাপদে রাখুন।',
            priority: 'immediate',
          },
          {
            title: 'DIFE (১৬৩৫৭), শ্রম আদালত বা জাতীয় আইনগত সহায়তায় (১৬৪৩০) যোগাযোগ করুন',
            detail:
              'সমাধান না হলে কলকারখানা ও প্রতিষ্ঠান পরিদর্শন অধিদপ্তর (DIFE হেল্পলাইন ১৬৩৫৭), শ্রম আদালতে অভিযোগ দায়ের বা বিনামূল্যে আইনি সহায়তার জন্য ১৬৪৩০ নম্বরে কল করুন।',
            priority: 'next',
          },
        ]
      : [
          {
            title: 'Write to your employer or HR',
            detail:
              'Send a polite, clear written message or email to HR/management stating the issue and requested resolution, and keep a dated copy.',
            priority: 'immediate',
          },
          {
            title: 'Keep supporting evidence safe',
            detail:
              'Preserve your appointment letter, payslips, attendance logs, workplace ID card, and screenshots or notes of supervisor messages.',
            priority: 'immediate',
          },
          {
            title: 'Escalate to DIFE (16357), Labour Court, or National Legal Aid (16430)',
            detail:
              'If unresolved, file a complaint with the Department of Inspection for Factories and Establishments (DIFE helpline 16357), seek help at the Labour Court, or call National Legal Aid 16430 for free legal support.',
            priority: 'next',
          },
        ];

  const useBn = params.uiLanguage === 'bn';
  const finalActions =
    sanitizedActions.length >= 2
      ? sanitizedActions
      : defaultPracticalSteps(useBn);

  let uncertaintyAndGaps = '';

  if (verifiedBasis.length === 0) {
    uncertaintyAndGaps = buildCannotVerifyNotice({
      totalPublishedCorpusCount: params.totalPublishedCorpusCount,
      uiLanguage: params.uiLanguage,
      detectedInputScript: params.detectedInputScript,
    });
    auditReport.addedNoEvidenceNotice = true;
  }

  return {
    stage1IssueSummary: s1Result.sanitized,
    stage2Analyze: {
      plainExplanation: s2HardenedExplanation,
      statutoryBasis: verifiedBasis,
      uncertaintyAndGaps,
    },
    stage3Act: {
      ...params.stage3,
      initialActions: finalActions,
      communicationDraft: s3DraftResult.sanitized,
    },
    auditReport,
  };
}
