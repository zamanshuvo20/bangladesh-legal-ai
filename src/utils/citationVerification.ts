import type {
  AiActionStep,
  AiStatutoryBasis,
} from '../types/legal';
import type { RetrievedVerifiedSource } from './firestoreRagRetrieval.ts';
import {
  normalizeDigitsToAscii,
  normalizeSectionKey,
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

function extractVerbatimSnippet(
  source: RetrievedVerifiedSource,
  preferredLang: 'en' | 'bn' | 'banglish'
): string {
  const preferBn = preferredLang === 'bn' || preferredLang === 'banglish';
  const raw = preferBn
    ? source.textBn || source.textEn
    : source.textEn || source.textBn;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 360) {
    return cleaned;
  }
  const sentenceCut = cleaned.slice(0, 360);
  const lastDelim = Math.max(
    sentenceCut.lastIndexOf('।'),
    sentenceCut.lastIndexOf('.')
  );
  if (lastDelim > 120) {
    return sentenceCut.slice(0, lastDelim + 1).trim();
  }
  return `${sentenceCut.trim()}...`;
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
        normalizeSectionKey(s.sectionNumber) === requestedKey
    );
    if (byDocAndNum) return byDocAndNum;
  }

  return retrievedSources.find(
    (s) => normalizeSectionKey(s.sectionNumber) === requestedKey
  );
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
        .filter((m) => !allowedKeys.has(m.canonicalKey))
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
  const useBn =
    params.uiLanguage === 'bn' || params.detectedInputScript !== 'en';

  return useBn
    ? 'এই প্রশ্নের জন্য নির্দিষ্ট আইনি ধারা নিশ্চিত করা যায়নি; নিচে বাস্তবসম্মত করণীয় দেওয়া হলো।'
    : 'No matching legal section could be confirmed for this question; practical next steps are listed below.';
}

/**
 * Deterministic post-generation citation integrity gate.
 * Ensures:
 * - Zero hallucinated section numbers (only retrievedSources can be cited)
 * - Authoritative metadata (actName, documentId, sectionId, chunkId, sourcePage) restored from Firestore
 * - Quotes strictly match verified statutory text (distorting/fabricated quotes replaced with verbatim snippet)
 * - Unsupported subsection claims flagged
 * - Unverified section citations stripped from free-text explanations and drafts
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
          params.detectedInputScript
        );
        if (rawQuote) {
          auditReport.replacedFabricatedQuotes.push(matchedSource.sectionNumber);
        }
      }

      const relevanceResult = sanitizeFreeTextUnverifiedCitations({
        text: (rawItem.relevanceNote ?? '').trim(),
        allowedKeys,
        uiLanguage: params.uiLanguage,
      });
      auditReport.strippedFreeTextCitations.push(...relevanceResult.stripped);

      verifiedBasis.push({
        sectionNumber: matchedSource.sectionNumber,
        chapterLabel: matchedSource.chapterLabel,
        actName: matchedSource.actName,
        ...(matchedSource.documentId
          ? { documentId: matchedSource.documentId }
          : {}),
        sectionId: matchedSource.sectionId,
        ...(matchedSource.chunkId ? { chunkId: matchedSource.chunkId } : {}),
        ...(typeof matchedSource.sourcePage === 'number'
          ? { sourcePage: matchedSource.sourcePage }
          : {}),
        ...(validatedSubsection ? { subsection: validatedSubsection } : {}),
        sourceType: 'verified_statute',
        quotedText: safeQuote,
        relevanceNote:
          relevanceResult.sanitized ||
          (params.uiLanguage === 'bn'
            ? 'এই যাচাইকৃত ধারার আলোকে আপনার পরিস্থিতি পর্যালোচনা করুন।'
            : 'Review this verified statutory provision in relation to your workplace facts.'),
      });
    }
  }

  // Sanitize free-text fields across Stage 1, 2, 3 so fabricated section citations cannot slip through
  const s1Result = sanitizeFreeTextUnverifiedCitations({
    text: params.issueSummary,
    allowedKeys,
    uiLanguage: params.uiLanguage,
  });
  const s2ExplainResult = sanitizeFreeTextUnverifiedCitations({
    text: params.stage2.plainExplanation ?? '',
    allowedKeys,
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
        text: step.title,
        allowedKeys,
        uiLanguage: params.uiLanguage,
      });
      const dRes = sanitizeFreeTextUnverifiedCitations({
        text: step.detail,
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

  const useBn =
    params.uiLanguage === 'bn' || params.detectedInputScript !== 'en';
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
      plainExplanation: s2ExplainResult.sanitized,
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
