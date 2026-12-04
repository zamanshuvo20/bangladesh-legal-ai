import {
  rankLegalContextItems,
  type RagCandidateItem,
} from './legalRag.ts';

export interface FirestoreRestField {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  arrayValue?: { values?: Array<{ stringValue?: string }> };
}

export interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestField>;
}

export interface FirestoreRunQueryRow {
  document?: FirestoreRestDocument;
  readTime?: string;
}

export interface PublishedSectionRecord {
  id: string;
  sourceDocumentId?: string;
  actName: string;
  sectionNumber: string;
  chapterLabel: string;
  title: string;
  textEn: string;
  textBn: string;
  keywords: string[];
  sourcePage?: number;
  verificationStatus: string;
  status: string;
  isDemo: boolean;
}

export interface RetrievedVerifiedSource {
  sectionId: string;
  documentId?: string;
  chunkId?: string;
  actName: string;
  sectionNumber: string;
  chapterLabel: string;
  title: string;
  textEn: string;
  textBn: string;
  sourcePage?: number;
}

export interface LegalRetrievalStats {
  publishedSectionsCount: number;
  verifiedChunksCount: number;
  rejectedChunksCount: number;
  pagesFetched: number;
}

export interface LegalRetrievalResult {
  contextText: string;
  fromFirestore: boolean;
  totalPublishedCorpusCount: number;
  retrievedSources: RetrievedVerifiedSource[];
  isUrgentSafetyQuery: boolean;
  detectedInputScript: 'en' | 'bn' | 'banglish';
  retrievalErrors: string[];
  stats: LegalRetrievalStats;
  allPublishedCandidates?: RagCandidateItem[];
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text?: () => Promise<string>;
}>;

export function extractDocIdFromResourceName(name?: string): string {
  if (!name) return '';
  const parts = name.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

export function isRecordEligibleForWorkerRag(
  fields?: Record<string, FirestoreRestField>
): boolean {
  if (!fields) return false;
  const isDemo = Boolean(fields.isDemo?.booleanValue);
  if (isDemo) return false;

  const verStatus = fields.verificationStatus?.stringValue ?? '';
  if (verStatus !== 'Published') return false;

  const status = (fields.status?.stringValue ?? '').toLowerCase();
  if (
    status === 'draft' ||
    status === 'rejected' ||
    status === 'demonstration' ||
    status === 'pending'
  ) {
    return false;
  }

  return true;
}

export function buildPublishedOnlyRunQueryPayload(params: {
  collectionId: 'labour_sections' | 'legal_chunks';
  limit: number;
  cursorDocName?: string;
  useOrderBy?: boolean;
}): Record<string, unknown> {
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: params.collectionId }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'verificationStatus' },
        op: 'EQUAL',
        value: { stringValue: 'Published' },
      },
    },
    limit: params.limit,
  };

  if (params.useOrderBy !== false) {
    structuredQuery.orderBy = [
      {
        field: { fieldPath: '__name__' },
        direction: 'ASCENDING',
      },
    ];
    if (params.cursorDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: params.cursorDocName }],
        before: false,
      };
    }
  }

  return { structuredQuery };
}

async function runPaginatedPublishedQuery(params: {
  baseUrl: string;
  idToken: string;
  collectionId: 'labour_sections' | 'legal_chunks';
  fetchImpl: FetchLike;
  pageSize?: number;
  maxPages?: number;
}): Promise<{
  documents: FirestoreRestDocument[];
  pagesFetched: number;
  error?: string;
}> {
  const pageSize = params.pageSize ?? 200;
  const maxPages = params.maxPages ?? 10;
  const runQueryUrl = `${params.baseUrl}:runQuery`;

  const documents: FirestoreRestDocument[] = [];
  let cursorDocName: string | undefined;
  let pagesFetched = 0;
  let useOrderBy = true;

  for (let page = 0; page < maxPages; page += 1) {
    const body = buildPublishedOnlyRunQueryPayload({
      collectionId: params.collectionId,
      limit: pageSize,
      cursorDocName,
      useOrderBy,
    });

    const resp = await params.fetchImpl(runQueryUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const errBodyText = resp.text ? await resp.text().catch(() => '') : '';
      if (
        page === 0 &&
        useOrderBy &&
        resp.status === 400 &&
        /index|FAILED_PRECONDITION/i.test(errBodyText)
      ) {
        useOrderBy = false;
        const fallbackResp = await params.fetchImpl(runQueryUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${params.idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(
            buildPublishedOnlyRunQueryPayload({
              collectionId: params.collectionId,
              limit: 1000,
              useOrderBy: false,
            })
          ),
        });
        pagesFetched += 1;
        if (!fallbackResp.ok) {
          const fbText = fallbackResp.text
            ? await fallbackResp.text().catch(() => '')
            : '';
          return {
            documents,
            pagesFetched,
            error: `Firestore ${params.collectionId} query failed (HTTP ${fallbackResp.status})${
              fbText ? `: ${fbText.slice(0, 240)}` : ''
            }`,
          };
        }
        const rows = (await fallbackResp.json()) as FirestoreRunQueryRow[];
        for (const row of Array.isArray(rows) ? rows : []) {
          if (row?.document) {
            documents.push(row.document);
          }
        }
        break;
      }

      return {
        documents,
        pagesFetched,
        error: `Firestore ${params.collectionId} query failed (HTTP ${resp.status})${
          errBodyText ? `: ${errBodyText.slice(0, 240)}` : ''
        }`,
      };
    }

    pagesFetched += 1;
    const rows = (await resp.json()) as FirestoreRunQueryRow[];
    const pageDocs = (Array.isArray(rows) ? rows : [])
      .map((r) => r?.document)
      .filter((d): d is FirestoreRestDocument => Boolean(d?.name && d?.fields));

    documents.push(...pageDocs);

    if (!useOrderBy || pageDocs.length < pageSize) {
      break;
    }

    const lastDocName = pageDocs[pageDocs.length - 1]?.name;
    if (!lastDocName || lastDocName === cursorDocName) {
      break;
    }
    cursorDocName = lastDocName;
  }

  return { documents, pagesFetched };
}

function extractNumericSectionOrder(rawSection: string): number | null {
  const cleaned = (rawSection || '')
    .normalize('NFC')
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const match = cleaned.match(/(\d{1,4})/);
  return match ? Number(match[1]) : null;
}

export function formatCleanChapterLabel(params: {
  chapterNumber?: string;
  chapterTitleEn?: string;
  chapterTitleBn?: string;
  chapterTitle?: string;
  actName?: string;
  sectionNumber?: string;
  hasBanglaText?: boolean;
}): string {
  const placeholderRegex = /^[-—–.\s]*$|^(?:unknown|none|n\/a|document)$/i;
  let num = (params.chapterNumber ?? '').normalize('NFC').trim();
  if (placeholderRegex.test(num)) num = '';

  const preferBn =
    Boolean(params.hasBanglaText) || /[\u0980-\u09FF]/.test(num);
  let title = (
    (preferBn
      ? params.chapterTitleBn || params.chapterTitle || params.chapterTitleEn
      : params.chapterTitleEn || params.chapterTitle || params.chapterTitleBn) ??
    ''
  )
    .normalize('NFC')
    .trim();

  if (placeholderRegex.test(title)) title = '';
  const actLower = (params.actName ?? '').normalize('NFC').trim().toLowerCase();
  if (title && actLower && title.toLowerCase() === actLower) {
    title = '';
  }
  if (title && num && title.toLowerCase() === num.toLowerCase()) {
    title = '';
  }

  // Strip bogus default 'Chapter I' when section is beyond Chapter I or lacks a real title on Bangla sections
  const secOrder = extractNumericSectionOrder(params.sectionNumber ?? '');
  if (/^chapter\s+i$/i.test(num)) {
    if (
      (secOrder !== null && secOrder > 10 && (!title || /^preliminary$/i.test(title))) ||
      (!title && Boolean(params.hasBanglaText))
    ) {
      return '';
    }
  }

  if (num && title) {
    if (/[\u0980-\u09FF]/.test(num) || /অধ্যায়/.test(num)) {
      const cleanNum = num.replace(/[:।.\u09F7]+$/g, '').trim();
      return `${cleanNum}: ${title}`;
    }
    return `${num} ${title}`;
  }
  return num || title || '';
}

function mapPublishedSectionDoc(
  docItem: FirestoreRestDocument
): PublishedSectionRecord | null {
  const f = docItem.fields;
  if (!isRecordEligibleForWorkerRag(f) || !f) {
    return null;
  }
  const id = extractDocIdFromResourceName(docItem.name);
  if (!id) return null;

  const keywords =
    f.keywords?.arrayValue?.values
      ?.map((v) => v.stringValue ?? '')
      .filter(Boolean) ?? [];

  const textEn = (
    f.contentEnglish?.stringValue ??
    f.bodyEn?.stringValue ??
    ''
  )
    .normalize('NFC')
    .trim();
  const textBn = (
    f.contentBangla?.stringValue ??
    f.bodyBn?.stringValue ??
    ''
  )
    .normalize('NFC')
    .trim();

  if (textEn.length < 5 && textBn.length < 5) {
    return null;
  }

  const actName =
    f.actName?.stringValue?.trim() || 'Bangladesh Labour Act, 2006';
  const sectionNumber = f.sectionNumber?.stringValue?.trim() || 'Section';
  const chapterLabel = formatCleanChapterLabel({
    chapterNumber: f.chapterNumber?.stringValue,
    chapterTitleEn: f.chapterTitleEn?.stringValue,
    chapterTitleBn: f.chapterTitleBn?.stringValue,
    chapterTitle: f.chapterTitle?.stringValue,
    actName,
    sectionNumber,
    hasBanglaText: textBn.length > 0 && textEn.length === 0,
  });

  return {
    id,
    sourceDocumentId: f.sourceDocumentId?.stringValue?.trim() || undefined,
    actName,
    sectionNumber,
    chapterLabel,
    title:
      f.sectionTitle?.stringValue ??
      f.titleEn?.stringValue ??
      f.titleBn?.stringValue ??
      '',
    textEn,
    textBn,
    keywords,
    sourcePage: f.sourcePage?.integerValue
      ? Number(f.sourcePage.integerValue)
      : undefined,
    verificationStatus: f.verificationStatus?.stringValue ?? '',
    status: f.status?.stringValue ?? '',
    isDemo: Boolean(f.isDemo?.booleanValue),
  };
}

function compactExcerptForPrompt(
  text: string,
  searchTokens: string[],
  maxChars = 1100
): string {
  const trimmed = (text || '').trim();
  if (!trimmed || trimmed.length <= maxChars) return trimmed;

  const lower = trimmed.toLowerCase();
  let bestIdx = -1;
  for (const token of searchTokens) {
    if (token.length < 3) continue;
    const idx = lower.indexOf(token.toLowerCase());
    if (idx !== -1) {
      bestIdx = idx;
      break;
    }
  }

  if (bestIdx <= 200) {
    return `${trimmed.slice(0, maxChars).trimEnd()}...`;
  }

  const start = Math.max(0, bestIdx - 180);
  const slice = trimmed.slice(start, start + maxChars).trim();
  return `${start > 0 ? '...' : ''}${slice}${
    start + maxChars < trimmed.length ? '...' : ''
  }`;
}

export async function retrieveVerifiedLegalContextFromFirestore(params: {
  baseUrl: string;
  idToken: string;
  question: string;
  fetchImpl?: FetchLike;
  pageSize?: number;
  maxPages?: number;
  maxResults?: number;
  preloadedCandidates?: RagCandidateItem[];
  preloadedStats?: LegalRetrievalStats;
}): Promise<LegalRetrievalResult> {
  const fetchImpl: FetchLike =
    params.fetchImpl ?? ((url, init) => fetch(url, init));
  const retrievalErrors: string[] = [];

  const publishedSectionsById = new Map<string, PublishedSectionRecord>();
  const parentVerificationCache = new Map<
    string,
    PublishedSectionRecord | null
  >();
  const chunkAccumulatorBySectionId = new Map<
    string,
    {
      parentSection: PublishedSectionRecord;
      chunkIds: string[];
      chunkTextEn: string[];
      chunkTextBn: string[];
    }
  >();
  const candidates: RagCandidateItem[] = Array.isArray(params.preloadedCandidates)
    ? [...params.preloadedCandidates]
    : [];

  let pagesFetched = params.preloadedStats?.pagesFetched ?? 0;
  let rejectedChunksCount = params.preloadedStats?.rejectedChunksCount ?? 0;
  let verifiedChunksCount = params.preloadedStats?.verifiedChunksCount ?? 0;
  let publishedSectionsCount = params.preloadedStats?.publishedSectionsCount ?? 0;

  if (!Array.isArray(params.preloadedCandidates)) {

  try {
    const [sectionsResult, chunksResult] = await Promise.all([
      runPaginatedPublishedQuery({
        baseUrl: params.baseUrl,
        idToken: params.idToken,
        collectionId: 'labour_sections',
        fetchImpl,
        pageSize: params.pageSize,
        maxPages: params.maxPages,
      }),
      runPaginatedPublishedQuery({
        baseUrl: params.baseUrl,
        idToken: params.idToken,
        collectionId: 'legal_chunks',
        fetchImpl,
        pageSize: params.pageSize,
        maxPages: params.maxPages,
      }),
    ]);

    pagesFetched = sectionsResult.pagesFetched + chunksResult.pagesFetched;

    if (sectionsResult.error) {
      retrievalErrors.push(sectionsResult.error);
    }
    if (chunksResult.error) {
      retrievalErrors.push(chunksResult.error);
    }

    for (const docItem of sectionsResult.documents) {
      const mapped = mapPublishedSectionDoc(docItem);
      if (!mapped) continue;
      publishedSectionsById.set(mapped.id, mapped);
      parentVerificationCache.set(mapped.id, mapped);
    }

    const verifyParentSection = async (
      sectionId: string
    ): Promise<PublishedSectionRecord | null> => {
      if (!sectionId) return null;
      if (parentVerificationCache.has(sectionId)) {
        return parentVerificationCache.get(sectionId) ?? null;
      }

      const parentUrl = `${params.baseUrl}/labour_sections/${encodeURIComponent(
        sectionId
      )}`;
      try {
        const resp = await fetchImpl(parentUrl, {
          headers: { Authorization: `Bearer ${params.idToken}` },
        });
        if (!resp.ok) {
          parentVerificationCache.set(sectionId, null);
          return null;
        }
        const parentDoc = (await resp.json()) as FirestoreRestDocument;
        const mapped = mapPublishedSectionDoc(parentDoc);
        parentVerificationCache.set(sectionId, mapped);
        return mapped;
      } catch {
        parentVerificationCache.set(sectionId, null);
        return null;
      }
    };

    for (const chunkDoc of chunksResult.documents) {
      const f = chunkDoc.fields;
      if (!isRecordEligibleForWorkerRag(f) || !f) {
        rejectedChunksCount += 1;
        continue;
      }

      const content = (f.content?.stringValue ?? '').normalize('NFC').trim();
      const parentSectionId = (f.sectionId?.stringValue ?? '').trim();
      if (content.length < 5 || !parentSectionId) {
        rejectedChunksCount += 1;
        continue;
      }

      const parentSection = await verifyParentSection(parentSectionId);
      if (!parentSection) {
        rejectedChunksCount += 1;
        continue;
      }

      const lang = f.language?.stringValue === 'bn' ? 'bn' : 'en';
      const chunkId = extractDocIdFromResourceName(chunkDoc.name);
      verifiedChunksCount += 1;

      const existing = chunkAccumulatorBySectionId.get(parentSection.id) ?? {
        parentSection,
        chunkIds: [],
        chunkTextEn: [],
        chunkTextBn: [],
      };
      if (chunkId) {
        existing.chunkIds.push(chunkId);
      }
      if (lang === 'bn') {
        existing.chunkTextBn.push(content);
      } else {
        existing.chunkTextEn.push(content);
      }
      chunkAccumulatorBySectionId.set(parentSection.id, existing);
    }

    // Build consolidated bilingual candidates preserving full parent section text (never lost at 4000-char chunk cap)
    // and authoritative parent metadata (actName, sourceDocumentId, sectionId, sourcePage).
    for (const [secId, entry] of chunkAccumulatorBySectionId.entries()) {
      const p = entry.parentSection;
      const joinedChunkEn = entry.chunkTextEn.join('\n').trim();
      const joinedChunkBn = entry.chunkTextBn.join('\n').trim();
      candidates.push({
        id: secId,
        sectionId: secId,
        sourceDocumentId: p.sourceDocumentId,
        actName: p.actName,
        chunkId: entry.chunkIds[0],
        sectionNumber: p.sectionNumber,
        chapterLabel: p.chapterLabel,
        title: p.title,
        textEn:
          p.textEn.length >= joinedChunkEn.length ? p.textEn : joinedChunkEn,
        textBn:
          p.textBn.length >= joinedChunkBn.length ? p.textBn : joinedChunkBn,
        keywords: p.keywords,
        sourceType: 'verified_statute',
        sourcePage: p.sourcePage,
      });
    }

      for (const sec of publishedSectionsById.values()) {
        if (!chunkAccumulatorBySectionId.has(sec.id)) {
          candidates.push({
            id: sec.id,
            sectionId: sec.id,
            sourceDocumentId: sec.sourceDocumentId,
            actName: sec.actName,
            sectionNumber: sec.sectionNumber,
            chapterLabel: sec.chapterLabel,
            title: sec.title,
            textEn: sec.textEn,
            textBn: sec.textBn,
            keywords: sec.keywords,
            sourceType: 'verified_statute',
            sourcePage: sec.sourcePage,
          });
        }
      }
      publishedSectionsCount = publishedSectionsById.size;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unexpected Firestore legal context retrieval error.';
      retrievalErrors.push(msg);
    }
  }

  if (retrievalErrors.length > 0) {
    console.error('Firestore RAG retrieval errors:', retrievalErrors.join(' | '));
  }

  const requestedLimit = Math.max(3, Math.min(5, params.maxResults ?? 5));
  const totalPublishedCorpusCount = candidates.length;
  const { ranked, expanded, hasVerifiedStatutes } = rankLegalContextItems(
    params.question,
    candidates,
    requestedLimit
  );

  const retrievedSources: RetrievedVerifiedSource[] = ranked.map((item) => ({
    sectionId: item.sectionId || item.id,
    documentId: item.sourceDocumentId,
    chunkId: item.chunkId,
    actName: item.actName || 'Bangladesh Labour Act, 2006',
    sectionNumber: item.sectionNumber,
    chapterLabel: item.chapterLabel,
    title: item.title,
    textEn: item.textEn,
    textBn: item.textBn,
    sourcePage: item.sourcePage,
  }));

  let contextText: string;
  if (ranked.length > 0) {
    contextText = ranked
      .map((item) => {
        const metaLine = [
          item.sourceDocumentId ? `[DOC_ID: ${item.sourceDocumentId}]` : '',
          `[SECTION_ID: ${item.sectionId || item.id}]`,
          `[ACT: ${item.actName || 'Bangladesh Labour Act, 2006'}]`,
          item.sourcePage ? `[PAGE: ${item.sourcePage}]` : '',
          item.chunkId ? `[CHUNK_ID: ${item.chunkId}]` : '',
        ]
          .filter(Boolean)
          .join(' ');
        const pageInfo = item.sourcePage
          ? ` (Source Page ${item.sourcePage})`
          : '';
        const compactEn = compactExcerptForPrompt(
          item.textEn,
          expanded.searchTokens
        );
        const compactBn = compactExcerptForPrompt(
          item.textBn,
          expanded.searchTokens
        );
        const headingLine = [item.chapterLabel, item.sectionNumber]
          .filter(Boolean)
          .join(' · ');
        return [
          metaLine,
          `${headingLine}${pageInfo}`,
          '[SOURCE TYPE: verified_statute — Official Verified Statutory Text]',
          item.title ? `Title: ${item.title}` : '',
          compactEn ? `Verified English Text: ${compactEn}` : '',
          compactBn ? `Verified Bangla Text: ${compactBn}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n\n---\n\n');
  } else if (totalPublishedCorpusCount === 0) {
    contextText =
      'NOTICE: No Verified and Published statutory provisions are currently available.\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, fabricate, or cite any statutory section or rule numbers anywhere in your answer. Set statutoryBasis to empty. Do NOT mention "Gazette", "database", or "pending verification" to the user. Give calm, plain-language guidance and practical steps: contact employer/HR in writing, preserve evidence, and reach DIFE (16357), Labour Court, or National Legal Aid (16430).';
  } else {
    contextText =
      'NOTICE: Verified and Published statutory sections exist, but NONE of them match or support this specific question.\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, guess, or force-fit unrelated section or rule numbers anywhere in your answer. Set statutoryBasis to empty. Do NOT mention "Gazette", "database", or "pending verification" to the user. Give calm, plain-language guidance and practical steps: contact employer/HR in writing, preserve evidence, and reach DIFE (16357), Labour Court, or National Legal Aid (16430).';
  }

  return {
    contextText,
    fromFirestore: hasVerifiedStatutes,
    totalPublishedCorpusCount,
    retrievedSources,
    isUrgentSafetyQuery: expanded.isUrgentSafetyQuery,
    detectedInputScript: expanded.detectedInputScript,
    retrievalErrors,
    stats: {
      publishedSectionsCount,
      verifiedChunksCount,
      rejectedChunksCount,
      pagesFetched,
    },
    allPublishedCandidates: candidates,
  };
}
