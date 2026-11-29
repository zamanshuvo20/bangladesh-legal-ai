import { DEMO_CHAPTERS } from '../data/demoData.ts';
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

export interface LegalRetrievalStats {
  publishedSectionsCount: number;
  verifiedChunksCount: number;
  rejectedChunksCount: number;
  pagesFetched: number;
}

export interface LegalRetrievalResult {
  contextText: string;
  fromFirestore: boolean;
  isUrgentSafetyQuery: boolean;
  detectedInputScript: 'en' | 'bn' | 'banglish';
  retrievalErrors: string[];
  stats: LegalRetrievalStats;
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

export function isRecordEligibleForWorkerRag(fields?: Record<string, FirestoreRestField>): boolean {
  if (!fields) return false;
  const isDemo = Boolean(fields.isDemo?.booleanValue);
  if (isDemo) return false;

  const verStatus = fields.verificationStatus?.stringValue ?? '';
  if (verStatus !== 'Published') return false;

  const status = (fields.status?.stringValue ?? '').toLowerCase();
  if (status === 'draft' || status === 'rejected' || status === 'demonstration') {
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
      // Fallback once without orderBy(__name__) if index precondition occurs on page 0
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

  return {
    id,
    sectionNumber: f.sectionNumber?.stringValue ?? 'Section',
    chapterLabel: `${f.chapterNumber?.stringValue ?? ''} ${
      f.chapterTitleEn?.stringValue ?? f.chapterTitle?.stringValue ?? ''
    }`.trim(),
    title:
      f.sectionTitle?.stringValue ??
      f.titleEn?.stringValue ??
      f.titleBn?.stringValue ??
      '',
    textEn: f.contentEnglish?.stringValue ?? f.bodyEn?.stringValue ?? '',
    textBn: f.contentBangla?.stringValue ?? f.bodyBn?.stringValue ?? '',
    keywords,
    sourcePage: f.sourcePage?.integerValue
      ? Number(f.sourcePage.integerValue)
      : undefined,
    verificationStatus: f.verificationStatus?.stringValue ?? '',
    status: f.status?.stringValue ?? '',
    isDemo: Boolean(f.isDemo?.booleanValue),
  };
}

export async function retrieveVerifiedLegalContextFromFirestore(params: {
  baseUrl: string;
  idToken: string;
  question: string;
  fetchImpl?: FetchLike;
  pageSize?: number;
  maxPages?: number;
}): Promise<LegalRetrievalResult> {
  const fetchImpl: FetchLike =
    params.fetchImpl ?? ((url, init) => fetch(url, init));
  const retrievalErrors: string[] = [];

  const publishedSectionsById = new Map<string, PublishedSectionRecord>();
  const parentVerificationCache = new Map<
    string,
    PublishedSectionRecord | null
  >();
  const candidates: RagCandidateItem[] = [];
  const sectionIdsWithVerifiedChunks = new Set<string>();

  let pagesFetched = 0;
  let rejectedChunksCount = 0;
  let verifiedChunksCount = 0;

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

      const content = (f.content?.stringValue ?? '').trim();
      const parentSectionId = (f.sectionId?.stringValue ?? '').trim();
      if (content.length < 5 || !parentSectionId) {
        rejectedChunksCount += 1;
        continue;
      }

      const parentSection = await verifyParentSection(parentSectionId);
      if (!parentSection) {
        // Parent missing, unpublished, pending verification, rejected, or demo -> reject chunk
        rejectedChunksCount += 1;
        continue;
      }

      const lang = f.language?.stringValue === 'bn' ? 'bn' : 'en';
      sectionIdsWithVerifiedChunks.add(parentSection.id);
      verifiedChunksCount += 1;

      candidates.push({
        id: extractDocIdFromResourceName(chunkDoc.name) || parentSection.id,
        sectionNumber:
          f.sectionNumber?.stringValue ?? parentSection.sectionNumber,
        chapterLabel:
          parentSection.chapterLabel || f.chapterNumber?.stringValue || '',
        title: parentSection.title,
        textEn: lang === 'en' ? content : '',
        textBn: lang === 'bn' ? content : '',
        keywords: parentSection.keywords,
        sourceType: 'verified_statute',
        sourcePage: parentSection.sourcePage,
      });
    }

    // Include Published sections that do not yet have verified chunks
    for (const sec of publishedSectionsById.values()) {
      if (!sectionIdsWithVerifiedChunks.has(sec.id)) {
        candidates.push({
          id: sec.id,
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
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Unexpected Firestore legal context retrieval error.';
    retrievalErrors.push(msg);
  }

  if (retrievalErrors.length > 0) {
    console.error('Firestore RAG retrieval errors:', retrievalErrors.join(' | '));
  }

  const { ranked, expanded, hasVerifiedStatutes } = rankLegalContextItems(
    params.question,
    candidates,
    8
  );

  const contextText =
    ranked.length > 0
      ? ranked
          .map((item) => {
            const pageInfo = item.sourcePage ? ` (Source Page ${item.sourcePage})` : '';
            return [
              `${item.chapterLabel} · ${item.sectionNumber}${pageInfo}`,
              '[SOURCE TYPE: verified_statute — Official Verified Statutory Text]',
              item.title ? `Title: ${item.title}` : '',
              item.textEn ? `English Text: ${item.textEn}` : '',
              item.textBn ? `Bangla Text: ${item.textBn}` : '',
            ]
              .filter(Boolean)
              .join('\n');
          })
          .join('\n\n---\n\n')
      : 'NOTICE: No Verified and Published statutory provisions are currently available in the database (all uploaded legal gazettes remain in Pending Verification).\nCRITICAL ANTI-HALLUCINATION RULE: Do NOT invent, fabricate, or cite any statutory sections, chapter numbers, or legal quotes. You MUST set statutoryBasis to an empty array [].\nIn uncertaintyAndGaps, state clearly and honestly that official statutory text from the Bangladesh Gazette is currently pending verification in the database.\nProvide general practical workplace advice without claiming verified statutory citations.';

  return {
    contextText,
    fromFirestore: hasVerifiedStatutes,
    isUrgentSafetyQuery: expanded.isUrgentSafetyQuery,
    detectedInputScript: expanded.detectedInputScript,
    retrievalErrors,
    stats: {
      publishedSectionsCount: publishedSectionsById.size,
      verifiedChunksCount,
      rejectedChunksCount,
      pagesFetched,
    },
  };
}
