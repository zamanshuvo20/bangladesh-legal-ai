import test from 'node:test';
import assert from 'node:assert/strict';
import {
  retrieveVerifiedLegalContextFromFirestore,
  type FetchLike,
  type FirestoreRestDocument,
} from './firestoreRagRetrieval';

const BASE_URL =
  'https://firestore.googleapis.com/v1/projects/bangladesh-legal-ai/databases/test-db/documents';

function makeRestDoc(
  collection: string,
  id: string,
  fields: Record<string, unknown>
): FirestoreRestDocument {
  const restFields: FirestoreRestDocument['fields'] = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'string') {
      restFields[k] = { stringValue: v };
    } else if (typeof v === 'boolean') {
      restFields[k] = { booleanValue: v };
    } else if (typeof v === 'number') {
      restFields[k] = { integerValue: String(v) };
    } else if (Array.isArray(v)) {
      restFields[k] = {
        arrayValue: {
          values: v.map((item) => ({ stringValue: String(item) })),
        },
      };
    }
  }
  return {
    name: `projects/bangladesh-legal-ai/databases/test-db/documents/${collection}/${id}`,
    fields: restFields,
  };
}

/**
 * Simulates Firestore Security Rules + REST :runQuery behavior for worker vs admin tokens.
 * Critically, rejects unfiltered collection list queries or non-Published list queries for workers with 403.
 */
function createSimulatedFirestoreFetch(params: {
  sections: Array<{ id: string; data: Record<string, unknown> }>;
  chunks: Array<{ id: string; data: Record<string, unknown> }>;
  role: 'user' | 'admin';
}): FetchLike {
  return async (url, init) => {
    if (url.endsWith(':runQuery')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        structuredQuery?: {
          from?: Array<{ collectionId?: string }>;
          where?: {
            fieldFilter?: {
              field?: { fieldPath?: string };
              op?: string;
              value?: { stringValue?: string };
            };
          };
          startAt?: { values?: Array<{ referenceValue?: string }> };
          limit?: number;
        };
      };

      const col = body.structuredQuery?.from?.[0]?.collectionId;
      const filterField = body.structuredQuery?.where?.fieldFilter?.field?.fieldPath;
      const filterVal = body.structuredQuery?.where?.fieldFilter?.value?.stringValue;

      // Enforce Firestore Rules: workers MUST filter by verificationStatus == 'Published'
      if (
        params.role !== 'admin' &&
        (filterField !== 'verificationStatus' || filterVal !== 'Published')
      ) {
        return {
          ok: false,
          status: 403,
          json: async () => ({ error: { message: 'Missing or insufficient permissions.' } }),
          text: async () => 'Missing or insufficient permissions.',
        };
      }

      const source = col === 'labour_sections' ? params.sections : params.chunks;
      let filtered = source
        .filter((item) => {
          if (filterField && filterVal !== undefined) {
            return item.data[filterField] === filterVal;
          }
          return true;
        })
        .map((item) => makeRestDoc(col ?? 'unknown', item.id, item.data))
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

      const cursor = body.structuredQuery?.startAt?.values?.[0]?.referenceValue;
      if (cursor) {
        filtered = filtered.filter((d) => (d.name ?? '') > cursor);
      }

      const limit = body.structuredQuery?.limit ?? 200;
      const page = filtered.slice(0, limit);
      return {
        ok: true,
        status: 200,
        json: async () => page.map((document) => ({ document })),
      };
    }

    // Single-document GET (for parent labour_sections verification)
    const match = url.match(/\/labour_sections\/([^/?]+)$/);
    if (match) {
      const docId = decodeURIComponent(match[1]);
      const found = params.sections.find((s) => s.id === docId);
      if (!found) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: { status: 'NOT_FOUND' } }),
          text: async () => 'NOT_FOUND',
        };
      }
      const isPub =
        found.data.verificationStatus === 'Published' &&
        found.data.isDemo === false;
      if (params.role !== 'admin' && !isPub) {
        return {
          ok: false,
          status: 403,
          json: async () => ({ error: { status: 'PERMISSION_DENIED' } }),
          text: async () => 'PERMISSION_DENIED',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => makeRestDoc('labour_sections', found.id, found.data),
      };
    }

    return {
      ok: false,
      status: 400,
      json: async () => ({}),
      text: async () => 'Unsupported endpoint',
    };
  };
}

test('Tests A & B: Standard worker retrieves Published sections without 403 and never receives Pending/Rejected/Draft sections', async () => {
  const fetchImpl = createSimulatedFirestoreFetch({
    role: 'user',
    sections: [
      {
        id: 'sec-pub-123',
        data: {
          sectionNumber: 'Section 123',
          chapterNumber: 'Chapter X',
          chapterTitleEn: 'Payment of Wages',
          sectionTitle: 'Time of payment of wages',
          contentEnglish: 'Wages must be paid before expiry of the seventh working day.',
          contentBangla: 'সপ্তম কর্মদিবসের মধ্যে মজুরি পরিশোধ করিতে হইবে।',
          verificationStatus: 'Published',
          status: 'published',
          isDemo: false,
        },
      },
      {
        id: 'sec-pending-999',
        data: {
          sectionNumber: 'Section 999',
          chapterNumber: 'Chapter XI',
          sectionTitle: 'Pending Secret Draft',
          contentEnglish: 'Unverified pending draft text should never leak to worker RAG.',
          verificationStatus: 'Pending Verification',
          status: 'draft',
          isDemo: false,
        },
      },
      {
        id: 'sec-rejected-888',
        data: {
          sectionNumber: 'Section 888',
          chapterNumber: 'Chapter XI',
          sectionTitle: 'Rejected OCR Text',
          contentEnglish: 'Rejected OCR text should never leak.',
          verificationStatus: 'Rejected',
          status: 'rejected',
          isDemo: false,
        },
      },
    ],
    chunks: [],
  });

  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'When must wages be paid?',
    fetchImpl,
  });

  assert.equal(result.retrievalErrors.length, 0);
  assert.equal(result.fromFirestore, true);
  assert.equal(result.stats.publishedSectionsCount, 1);
  assert.ok(result.contextText.includes('Section 123'));
  assert.ok(result.contextText.includes('[SOURCE TYPE: verified_statute'));
  assert.equal(result.contextText.includes('Pending Secret Draft'), false);
  assert.equal(result.contextText.includes('Rejected OCR Text'), false);
});

test('Test C & F: Orphaned or Pending-parent chunks cannot be surfaced as verified statutory sources', async () => {
  const fetchImpl = createSimulatedFirestoreFetch({
    role: 'user',
    sections: [
      {
        id: 'sec-demoted-20',
        data: {
          sectionNumber: 'Section 20',
          chapterNumber: 'Chapter II',
          sectionTitle: 'Retrenchment',
          contentEnglish: 'Demoted back to Pending Verification.',
          verificationStatus: 'Pending Verification',
          status: 'draft',
          isDemo: false,
        },
      },
    ],
    chunks: [
      {
        // Stale chunk falsely marked Published even though parent section was demoted to Pending Verification
        id: 'chunk-stale-20',
        data: {
          sectionId: 'sec-demoted-20',
          chapterNumber: 'Chapter II',
          sectionNumber: 'Section 20',
          language: 'en',
          content: 'Stale retrenchment chunk that must be blocked by parent check.',
          verificationStatus: 'Published',
          isDemo: false,
        },
      },
      {
        // Orphan chunk whose parent section was deleted
        id: 'chunk-orphan-55',
        data: {
          sectionId: 'sec-deleted-55',
          chapterNumber: 'Chapter V',
          sectionNumber: 'Section 55',
          language: 'en',
          content: 'Orphaned chunk whose parent section no longer exists.',
          verificationStatus: 'Published',
          isDemo: false,
        },
      },
      {
        // Demo chunk that should never appear as verified_statute
        id: 'chunk-demo-5',
        data: {
          sectionId: 'sec-5',
          chapterNumber: 'Chapter II',
          sectionNumber: 'Section 5',
          language: 'en',
          content: 'Demo chunk content.',
          verificationStatus: 'Pending Verification',
          isDemo: true,
        },
      },
    ],
  });

  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'retrenchment rules',
    fetchImpl,
  });

  assert.equal(result.fromFirestore, false);
  assert.equal(result.stats.verifiedChunksCount, 0);
  assert.equal(result.stats.rejectedChunksCount, 2);
  assert.equal(result.contextText.includes('Stale retrenchment chunk'), false);
  assert.equal(result.contextText.includes('Orphaned chunk'), false);
  assert.equal(result.contextText.includes('[SOURCE TYPE: demonstration_excerpt'), false);
  assert.ok(result.contextText.includes('No Verified and Published statutory provisions are currently available'));
});

test('Pagination retrieves Published sections across multiple pages and reports retrieval errors clearly', async () => {
  const manySections = Array.from({ length: 5 }, (_, idx) => ({
    id: `sec-00${idx + 1}`,
    data: {
      sectionNumber: `Section ${idx + 1}`,
      chapterNumber: 'Chapter I',
      sectionTitle: `Clause ${idx + 1}`,
      contentEnglish: `Statutory provision number ${idx + 1} for Bangladesh workers.`,
      verificationStatus: 'Published',
      status: 'published',
      isDemo: false,
    },
  }));

  const paginatedFetch = createSimulatedFirestoreFetch({
    role: 'user',
    sections: manySections,
    chunks: [],
  });

  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'Clause 5 statutory provision',
    fetchImpl: paginatedFetch,
    pageSize: 2,
    maxPages: 10,
  });

  assert.equal(result.stats.publishedSectionsCount, 5);
  assert.equal(result.stats.pagesFetched, 4); // 3 pages for sections (2+2+1) + 1 page for chunks (0)
  assert.ok(result.contextText.includes('Section 5'));

  const errorFetch: FetchLike = async () => ({
    ok: false,
    status: 500,
    json: async () => ({}),
    text: async () => 'Backend unavailable',
  });

  const errResult = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'wages',
    fetchImpl: errorFetch,
  });

  assert.equal(errResult.fromFirestore, false);
  assert.equal(errResult.retrievalErrors.length, 2);
  assert.ok(errResult.retrievalErrors[0].includes('HTTP 500'));
});

test('Standard worker retrieves synchronized Published bilingual chunks verified against Published parent section', async () => {
  const fetchImpl = createSimulatedFirestoreFetch({
    role: 'user',
    sections: [
      {
        id: 'lsec-108',
        data: {
          sectionNumber: 'Section 108',
          chapterNumber: 'Chapter IX',
          chapterTitleEn: 'Working Hours and Leave',
          sectionTitle: 'Extra-allowance for overtime',
          contentEnglish: 'Overtime work shall be paid at twice the ordinary rate of basic wage.',
          contentBangla: 'অতিরিক্ত কাজের জন্য সাধারণ হারের দ্বিগুণ হারে ওভারটাইম ভাতা প্রদেয়।',
          keywords: ['overtime', 'wages'],
          verificationStatus: 'Published',
          status: 'published',
          isDemo: false,
        },
      },
    ],
    chunks: [
      {
        id: 'chunk-lsec-108-en',
        data: {
          sectionId: 'lsec-108',
          chapterNumber: 'Chapter IX',
          sectionNumber: 'Section 108',
          language: 'en',
          content: 'Overtime work shall be paid at twice the ordinary rate of basic wage.',
          verificationStatus: 'Published',
          isDemo: false,
        },
      },
      {
        id: 'chunk-lsec-108-bn',
        data: {
          sectionId: 'lsec-108',
          chapterNumber: 'Chapter IX',
          sectionNumber: 'Section 108',
          language: 'bn',
          content: 'অতিরিক্ত কাজের জন্য সাধারণ হারের দ্বিগুণ হারে ওভারটাইম ভাতা প্রদেয়।',
          verificationStatus: 'Published',
          isDemo: false,
        },
      },
    ],
  });

  const result = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'overtime rate',
    fetchImpl,
  });

  assert.equal(result.retrievalErrors.length, 0);
  assert.equal(result.fromFirestore, true);
  assert.equal(result.stats.publishedSectionsCount, 1);
  assert.equal(result.stats.verifiedChunksCount, 2);
  assert.equal(result.stats.rejectedChunksCount, 0);
  assert.equal(result.retrievedSources.length, 1);
  assert.equal(result.retrievedSources[0].sectionId, 'lsec-108');
  assert.ok(result.retrievedSources[0].textEn.includes('twice the ordinary rate'));
  assert.ok(result.retrievedSources[0].textBn.includes('দ্বিগুণ হারে'));
  assert.ok(result.contextText.includes('Section 108'));
  assert.ok(result.contextText.includes('[SECTION_ID: lsec-108]'));
  assert.ok(result.contextText.includes('[SOURCE TYPE: verified_statute'));
});

test('Preserves actName/documentId/sourcePage metadata, retains full >4000-char parent text, and blocks unrelated fallback when no Published section matches', async () => {
  const longTailClause = '(5) Late subsections beyond 4000 characters must still be retrievable for accurate verification.';
  const longBodyEn = `${'Statutory rule body text. '.repeat(210)}\n${longTailClause}`;

  const fetchImpl = createSimulatedFirestoreFetch({
    role: 'user',
    sections: [
      {
        id: 'lsec-long-123',
        data: {
          actName: 'Bangladesh Labour Act, 2006 (Amended 2018)',
          sourceDocumentId: 'doc-bla-2018-gazette',
          sourcePage: 78,
          sectionNumber: 'Section 123',
          chapterNumber: 'Chapter X',
          chapterTitleEn: 'Payment of Wages',
          sectionTitle: 'Time of payment of wages',
          contentEnglish: longBodyEn,
          contentBangla: 'মজুরি সপ্তম কর্মদিবসের মধ্যে পরিশোধ করিতে হইবে।',
          keywords: ['wages', 'payment'],
          verificationStatus: 'Published',
          status: 'published',
          isDemo: false,
        },
      },
    ],
    chunks: [
      {
        id: 'chunk-lsec-long-123-en',
        data: {
          sectionId: 'lsec-long-123',
          chapterNumber: 'Chapter X',
          sectionNumber: 'Section 123',
          language: 'en',
          content: longBodyEn.slice(0, 4000),
          verificationStatus: 'Published',
          isDemo: false,
        },
      },
    ],
  });

  const matched = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'What does subsection (5) say about wages payment?',
    fetchImpl,
  });

  assert.equal(matched.fromFirestore, true);
  assert.equal(matched.retrievedSources.length, 1);
  assert.equal(matched.retrievedSources[0].documentId, 'doc-bla-2018-gazette');
  assert.equal(matched.retrievedSources[0].actName, 'Bangladesh Labour Act, 2006 (Amended 2018)');
  assert.equal(matched.retrievedSources[0].sourcePage, 78);
  assert.ok(matched.retrievedSources[0].textEn.includes(longTailClause));
  assert.ok(matched.contextText.includes('[DOC_ID: doc-bla-2018-gazette]'));
  assert.ok(matched.contextText.includes('[PAGE: 78]'));

  // Query on an unrelated topic must NOT force-return Section 123
  const unrelated = await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'My landlord refuses to return my residential house security deposit',
    fetchImpl,
  });
  assert.equal(unrelated.fromFirestore, false);
  assert.equal(unrelated.totalPublishedCorpusCount, 1);
  assert.equal(unrelated.retrievedSources.length, 0);
  assert.ok(unrelated.contextText.includes('NONE of them match or support this specific question'));
});

test('Phase 3 isolation: RAG retrieval NEVER queries rule_candidates or legal_documents', async () => {
  const requestedUrls: string[] = [];
  const requestedCollections: string[] = [];

  const innerFetch = createSimulatedFirestoreFetch({
    role: 'user',
    sections: [
      {
        id: 'sec-pub-1',
        data: {
          sectionNumber: 'Section 1',
          chapterNumber: 'Chapter I',
          sectionTitle: 'Title',
          contentEnglish: 'Statutory Act provision.',
          verificationStatus: 'Published',
          status: 'published',
          isDemo: false,
        },
      },
    ],
    chunks: [],
  });

  const spyingFetch: FetchLike = async (url, init) => {
    requestedUrls.push(url);
    if (init?.body) {
      const parsed = JSON.parse(String(init.body)) as {
        structuredQuery?: { from?: Array<{ collectionId?: string }> };
      };
      const col = parsed.structuredQuery?.from?.[0]?.collectionId;
      if (col) requestedCollections.push(col);
    }
    return innerFetch(url, init);
  };

  await retrieveVerifiedLegalContextFromFirestore({
    baseUrl: BASE_URL,
    idToken: 'worker-token',
    question: 'What are the staged rule candidates?',
    fetchImpl: spyingFetch,
  });

  assert.equal(
    requestedUrls.some((u) => /rule_candidates|legal_documents/i.test(u)),
    false
  );
  assert.equal(
    requestedCollections.some((c) => /rule_candidates|legal_documents/i.test(c)),
    false
  );
  assert.deepEqual(
    Array.from(new Set(requestedCollections)).sort(),
    ['labour_sections', 'legal_chunks']
  );

  // Also check static source of firestoreRagRetrieval.ts
  const fs = await import('node:fs');
  const path = await import('node:path');
  const ragSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/firestoreRagRetrieval.ts'),
    'utf8'
  );
  assert.equal(/rule_candidates|legal_documents/i.test(ragSource), false);
});


