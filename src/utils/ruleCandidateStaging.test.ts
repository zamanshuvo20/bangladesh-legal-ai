import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ExtractedPdfPage, RuleCandidateRecord } from '../types/legal';
import {
  parseRulesOrAmendmentPages,
  type RulesParseResult,
} from './rulesParser.ts';
import {
  applyCandidateRevertsInMemory,
  buildStableCandidateId,
  chunkOperationsForFirestoreBatches,
  computeSourcePageHashes,
  detectCandidatesNeedingSourceRevert,
  estimateCandidateRecordBytes,
  evaluateCandidateVerificationEligibility,
  formatCandidateActivityTarget,
  planRuleCandidateStaging,
  REQUIRED_CANDIDATE_ATTESTATIONS,
  sha256Hex,
} from './ruleCandidateStaging.ts';

test('sha256Hex matches Node crypto sha256 on ASCII and Bangla UTF-8 (including ZWJ/ZWNJ)', () => {
  const inputs = [
    '',
    'Hello Labour Rules 2015',
    '১। সংক্ষিপ্ত শিরোনাম ও প্রবর্তন।\u200Dমহিলা\u200Cশ্রমিক',
  ];
  for (const text of inputs) {
    const expected = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
    assert.equal(sha256Hex(text), expected);
  }
});

test('buildStableCandidateId produces deterministic Firestore-safe IDs <= 128 chars even with Bangla suffixes and long docIds', () => {
  const idA = buildStableCandidateId('doc-rules-2015', '5ক', 1);
  const idB = buildStableCandidateId('doc-rules-2015', '5ক', 1);
  assert.equal(idA, idB);
  assert.match(idA, /^[a-zA-Z0-9_-]{1,128}$/);

  const longId = buildStableCandidateId('doc_'.repeat(30), '123খগঘ', 12);
  assert.match(longId, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.ok(longId.length <= 128);
});

test('planRuleCandidateStaging creates Pending Verification drafts without persisting sourcePagesApproved and is idempotent on re-run', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'OCR',
      uncertain: true,
      text: [
        '১। সংক্ষিপ্ত শিরোনাম।— এই বিধিমালা প্রযোজ্য হইবে।',
        '২। সংজ্ঞা।— বিষয় বা প্রসঙ্গ অনুযায়ী অর্থ প্রযোজ্য হইবে।',
      ].join('\n'),
    },
  ];
  const parsed = parseRulesOrAmendmentPages(pages, {
    documentType: 'Rules',
    fallbackTitle: 'Synthetic Labour Rules',
  });

  const plan1 = planRuleCandidateStaging({
    documentId: 'doc-syn-1',
    documentType: 'Rules',
    documentTitle: 'Synthetic Labour Rules',
    parsedResult: parsed,
    pages,
    existingCandidates: [],
  });

  assert.equal(plan1.collectionPath, '/legal_documents/doc-syn-1/rule_candidates');
  assert.equal(plan1.toCreate.length, 2);
  assert.equal(plan1.toUpdate.length, 0);
  assert.equal(plan1.toDeleteIds.length, 0);
  assert.equal(plan1.conflicts.length, 0);
  assert.equal(plan1.summaryLine, '2 new, 0 changed, 0 unchanged, 0 conflicts');

  for (const draft of plan1.toCreate) {
    assert.equal(draft.status, 'Pending Verification');
    assert.equal('sourcePagesApproved' in draft, false);
    assert.ok(estimateCandidateRecordBytes(draft as unknown as Record<string, unknown>) < 1_000_000);
  }

  // Simulate persisted records and re-run identically
  const persisted: RuleCandidateRecord[] = plan1.toCreate.map((d) => ({
    ...d,
    createdBy: 'admin-uid-1',
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
  }));

  const plan2 = planRuleCandidateStaging({
    documentId: 'doc-syn-1',
    documentType: 'Rules',
    documentTitle: 'Synthetic Labour Rules',
    parsedResult: parsed,
    pages,
    existingCandidates: persisted,
  });

  assert.equal(plan2.toCreate.length, 0);
  assert.equal(plan2.toUpdate.length, 0);
  assert.equal(plan2.toDeleteIds.length, 0);
  assert.equal(plan2.unchangedCount, 2);
  assert.equal(plan2.totalWriteOps, 0);
  assert.equal(plan2.batches.length, 0);
  assert.equal(plan2.summaryLine, '0 new, 0 changed, 2 unchanged, 0 conflicts');
});

test('planRuleCandidateStaging NEVER overwrites or deletes Verified candidates and records conflict when differing', () => {
  const initialPages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'Manual Correction',
      uncertain: false,
      text: [
        '১। প্রথম বিধি।— মূল পাঠ্য।',
        '২। দ্বিতীয় বিধি।— পুরাতন খসড়া।',
        '৩। তৃতীয় বিধি।— মুছে ফেলা হইবে।',
      ].join('\n'),
    },
  ];
  const initialParsed = parseRulesOrAmendmentPages(initialPages, {
    documentType: 'Rules',
    fallbackTitle: 'Synthetic Rules',
  });
  const initPlan = planRuleCandidateStaging({
    documentId: 'doc-conflict',
    documentType: 'Rules',
    documentTitle: 'Synthetic Rules',
    parsedResult: initialParsed,
    pages: initialPages,
    existingCandidates: [],
  });

  const existing: RuleCandidateRecord[] = initPlan.toCreate.map((d) => ({
    ...d,
    // Mark Rule 1 Verified, Rule 2 Pending Verification, Rule 3 Verified (removed from new parse!)
    status:
      d.ruleNumberNormalized === '1' || d.ruleNumberNormalized === '3'
        ? 'Verified'
        : 'Pending Verification',
    createdBy: 'admin-1',
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
  }));

  // Re-run with edited Rule 1 text, Rule 2 kept, Rule 3 absent, and Rule 4 added
  const updatedPages: ExtractedPdfPage[] = [
    {
      pageNumber: 1,
      extractionMethod: 'Manual Correction',
      uncertain: false,
      text: [
        '১। প্রথম বিধি।— পরিবর্তিত নতুন পাঠ্য।',
        '২। দ্বিতীয় বিধি।— পুরাতন খসড়া।',
        '৪। চতুর্থ বিধি।— নতুন সংযোজন।',
      ].join('\n'),
    },
  ];
  const updatedParsed = parseRulesOrAmendmentPages(updatedPages, {
    documentType: 'Rules',
    fallbackTitle: 'Synthetic Rules',
  });

  const rerunPlan = planRuleCandidateStaging({
    documentId: 'doc-conflict',
    documentType: 'Rules',
    documentTitle: 'Synthetic Rules',
    parsedResult: updatedParsed,
    pages: updatedPages,
    existingCandidates: existing,
  });

  // Rule 1 -> conflict (NOT updated/overwritten), Rule 2 -> unchanged (or updated only if hash differs; sourcePage 1 changed hash!),
  // Rule 3 -> NOT deleted even though missing in new parse because it is Verified, Rule 4 -> toCreate
  assert.equal(rerunPlan.conflicts.length, 1);
  assert.equal(rerunPlan.conflicts[0].ruleNumberNormalized, '1');
  assert.equal(
    rerunPlan.toUpdate.some((c) => c.ruleNumberNormalized === '1'),
    false
  );
  assert.equal(
    rerunPlan.toDeleteIds.includes(
      existing.find((c) => c.ruleNumberNormalized === '3')!.id
    ),
    false
  );
  assert.equal(
    rerunPlan.toCreate.some((c) => c.ruleNumberNormalized === '4'),
    true
  );
});

test('batch chunking splits > 500 candidates into Firestore-safe batches strictly under 500 (max 450)', () => {
  const candidates = Array.from({ length: 1100 }, (_, i) => ({
    id: `c_${i + 1}`,
    type: 'rule' as const,
    ruleLabel: `Rule ${i + 1}`,
    ruleNumberRaw: String(i + 1),
    ruleNumberNormalized: String(i + 1),
    numericValue: i + 1,
    heading: `Rule ${i + 1} Heading`,
    text: `${i + 1}. Rule body text.`,
    chapterNumber: 'Chapter I',
    chapterTitle: 'General',
    structureItems: [],
    pageStart: 1,
    pageEnd: 1,
    sourcePageNumbers: [1],
    confidence: 'high' as const,
    numberConfidence: 'high' as const,
    warnings: [],
    needsReview: true as const,
    sourcePagesApproved: false,
  }));

  const fakeResult: RulesParseResult = {
    documentTitle: 'Large Synthetic Rules',
    documentType: 'Rules',
    totalCandidates: candidates.length,
    candidates,
    blocks: [],
    ruleLikeLinesInsideSchedule: [],
    unattachedNumberedLines: [],
    chapterCounts: [],
    sequenceSummary: { gaps: [], duplicates: [], outOfOrder: [] },
    warnings: [],
    strippedHeaderFooterLinesCount: 0,
  };

  const plan = planRuleCandidateStaging({
    documentId: 'doc-large',
    documentType: 'Rules',
    documentTitle: 'Large Synthetic Rules',
    parsedResult: fakeResult,
    pages: [{ pageNumber: 1, text: 'large doc', extractionMethod: 'OCR' }],
    existingCandidates: [],
  });

  assert.equal(plan.toCreate.length, 1100);
  assert.deepEqual(
    plan.batches.map((b) => b.length),
    [450, 450, 200]
  );
  assert.ok(plan.batches.every((b) => b.length < 500));

  const customSplit = chunkOperationsForFirestoreBatches([1, 2, 3, 4, 5], 600);
  assert.equal(customSplit.length, 1); // capped safely <= 499
});

test('evaluateCandidateVerificationEligibility enforces ALL source pages Manual Correction + not uncertain + directly_compared + reviewedBy + all 4 attestations', () => {
  const candidate = {
    status: 'Pending Verification' as const,
    sourcePageNumbers: [3, 4],
  };

  const mixedPages = new Map<number, ExtractedPdfPage>([
    [
      3,
      {
        pageNumber: 3,
        text: 'Page 3 text',
        extractionMethod: 'Manual Correction',
        uncertain: false,
        visualVerificationState: 'directly_compared',
        reviewedBy: 'admin-1',
        reviewedAt: '2026-12-02T09:00:00Z',
      },
    ],
    [4, { pageNumber: 4, text: 'Page 4 text', extractionMethod: 'OCR', uncertain: false }],
  ]);

  // Blocked while page 4 is OCR
  const blockedOcr = evaluateCandidateVerificationEligibility({
    candidate,
    pageLookup: mixedPages,
    attestationsChecked: [...REQUIRED_CANDIDATE_ATTESTATIONS],
  });
  assert.equal(blockedOcr.eligible, false);
  assert.equal(blockedOcr.liveSourcePagesApproved, false);

  // Blocked if page 4 is Native PDF Text (not Manual Correction yet)
  mixedPages.set(4, {
    pageNumber: 4,
    text: 'Page 4 text',
    extractionMethod: 'Native PDF Text',
    uncertain: false,
  });
  assert.equal(
    evaluateCandidateVerificationEligibility({
      candidate,
      pageLookup: mixedPages,
      attestationsChecked: [...REQUIRED_CANDIDATE_ATTESTATIONS],
    }).eligible,
    false
  );

  // Blocked if page 4 is Manual Correction but uncertain === true
  mixedPages.set(4, {
    pageNumber: 4,
    text: 'Page 4 text',
    extractionMethod: 'Manual Correction',
    uncertain: true,
    visualVerificationState: 'directly_compared',
    reviewedBy: 'admin-1',
  });
  assert.equal(
    evaluateCandidateVerificationEligibility({
      candidate,
      pageLookup: mixedPages,
      attestationsChecked: [...REQUIRED_CANDIDATE_ATTESTATIONS],
    }).eligible,
    false
  );

  // Blocked if page 4 is Manual Correction + !uncertain BUT visualVerificationState is 'not_visually_reviewed'
  mixedPages.set(4, {
    pageNumber: 4,
    text: 'Page 4 text',
    extractionMethod: 'Manual Correction',
    uncertain: false,
    visualVerificationState: 'not_visually_reviewed',
    reviewedBy: 'admin-1',
    reviewedAt: '2026-12-02T09:05:00Z',
  });
  const blockedNotVisuallyCompared = evaluateCandidateVerificationEligibility({
    candidate,
    pageLookup: mixedPages,
    attestationsChecked: [...REQUIRED_CANDIDATE_ATTESTATIONS],
  });
  assert.equal(blockedNotVisuallyCompared.eligible, false);
  assert.equal(blockedNotVisuallyCompared.liveSourcePagesApproved, false);
  assert.match(blockedNotVisuallyCompared.blockReason ?? '', /visually compared/i);

  // Blocked if page 4 is directly_compared BUT missing reviewedBy
  mixedPages.set(4, {
    pageNumber: 4,
    text: 'Page 4 text',
    extractionMethod: 'Manual Correction',
    uncertain: false,
    visualVerificationState: 'directly_compared',
  });
  assert.equal(
    evaluateCandidateVerificationEligibility({
      candidate,
      pageLookup: mixedPages,
      attestationsChecked: [...REQUIRED_CANDIDATE_ATTESTATIONS],
    }).eligible,
    false
  );

  // Blocked if missing 1 of 4 attestations even when all pages approved with directly_compared + reviewedBy
  mixedPages.set(4, {
    pageNumber: 4,
    text: 'Page 4 text',
    extractionMethod: 'Manual Correction',
    uncertain: false,
    visualVerificationState: 'directly_compared',
    reviewedBy: 'admin-1',
    reviewedAt: '2026-12-02T09:10:00Z',
  });
  const missingOne = evaluateCandidateVerificationEligibility({
    candidate,
    pageLookup: mixedPages,
    attestationsChecked: REQUIRED_CANDIDATE_ATTESTATIONS.slice(0, 3),
  });
  assert.equal(missingOne.eligible, false);
  assert.equal(missingOne.missingAttestations.length, 1);

  // Eligible ONLY when both source pages are Manual Correction & !uncertain & directly_compared & reviewedBy AND all 4 attestations checked
  const ready = evaluateCandidateVerificationEligibility({
    candidate,
    pageLookup: mixedPages,
    attestationsChecked: [...REQUIRED_CANDIDATE_ATTESTATIONS],
  });
  assert.equal(ready.eligible, true);
  assert.equal(ready.liveSourcePagesApproved, true);
  assert.equal(ready.missingAttestations.length, 0);
});

test('detectCandidatesNeedingSourceRevert & applyCandidateRevertsInMemory auto-revert Verified candidates on source edit/unapproval and NEVER auto-upgrade Pending', () => {
  const pages: ExtractedPdfPage[] = [
    {
      pageNumber: 10,
      text: 'Page 10 approved text',
      extractionMethod: 'Manual Correction',
      uncertain: false,
      visualVerificationState: 'directly_compared',
      reviewedBy: 'admin-1',
      reviewedAt: '2026-12-02T09:00:00Z',
    },
    {
      pageNumber: 11,
      text: 'Page 11 approved text',
      extractionMethod: 'Manual Correction',
      uncertain: false,
      visualVerificationState: 'directly_compared',
      reviewedBy: 'admin-1',
      reviewedAt: '2026-12-02T09:01:00Z',
    },
  ];
  const lookup = new Map(pages.map((p) => [p.pageNumber, p]));
  const hashes = computeSourcePageHashes([10, 11], lookup);

  const candidates: RuleCandidateRecord[] = [
    {
      id: 'doc__5__1',
      documentId: 'doc',
      type: 'rule',
      ruleNumberRaw: '5',
      ruleNumberNormalized: '5',
      ordinal: 1,
      heading: 'Rule 5',
      text: '৫। বিধি।',
      chapterNumber: 'Chapter II',
      chapterTitle: 'Title',
      pageStart: 10,
      pageEnd: 11,
      sourcePageNumbers: [10, 11],
      warnings: [],
      numberConfidence: 'high',
      status: 'Verified',
      documentType: 'Rules',
      documentTitle: 'Test Rules',
      contentHash: sha256Hex('৫। বিধি।'),
      sourcePageHashes: hashes,
      createdBy: 'admin',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
      verifiedBy: 'admin',
      verifiedAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'doc__6__1',
      documentId: 'doc',
      type: 'rule',
      ruleNumberRaw: '6',
      ruleNumberNormalized: '6',
      ordinal: 1,
      heading: 'Rule 6',
      text: '৬। বিধি।',
      chapterNumber: 'Chapter II',
      chapterTitle: 'Title',
      pageStart: 10,
      pageEnd: 10,
      sourcePageNumbers: [10],
      warnings: [],
      numberConfidence: 'high',
      status: 'Pending Verification',
      documentType: 'Rules',
      documentTitle: 'Test Rules',
      contentHash: sha256Hex('৬। বিধি।'),
      sourcePageHashes: { '10': hashes['10'] },
      createdBy: 'admin',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
  ];

  // Matching pages -> 0 reverts, Pending stays Pending (never auto-upgraded!)
  assert.equal(detectCandidatesNeedingSourceRevert(candidates, pages).length, 0);

  // Losing directly_compared / reviewedBy even with same hash -> triggers revert
  const unreviewedPages: ExtractedPdfPage[] = [
    pages[0],
    {
      ...pages[1],
      visualVerificationState: 'not_visually_reviewed',
      reviewedBy: undefined,
      reviewedAt: undefined,
    },
  ];
  const visualReverts = detectCandidatesNeedingSourceRevert(
    candidates,
    unreviewedPages
  );
  assert.equal(visualReverts.length, 1);
  assert.match(visualReverts[0].revertReason, /directly_compared/i);

  // Edit Page 11 text -> Rule 5 reverts to Pending Verification with revertReason
  const editedPages: ExtractedPdfPage[] = [
    pages[0],
    { ...pages[1], text: 'Page 11 text edited after verification' },
  ];
  const reverts = detectCandidatesNeedingSourceRevert(candidates, editedPages);
  assert.equal(reverts.length, 1);
  assert.equal(reverts[0].candidate.id, 'doc__5__1');
  assert.deepEqual(reverts[0].changedPages, [11]);
  assert.match(reverts[0].revertReason, /Page 11 text changed/i);

  const afterRevert = applyCandidateRevertsInMemory(candidates, reverts, '2026-12-01T12:00:00Z');
  assert.equal(afterRevert[0].status, 'Pending Verification');
  assert.ok(afterRevert[0].revertReason);
  assert.equal(afterRevert[1].status, 'Pending Verification');
});

test('formatCandidateActivityTarget logs uid, candidate IDs, pages, hashes and NEVER logs legal text', () => {
  const secretHeading = 'SPECIAL LEGAL HEADING TEXT XYZ';
  const target = formatCandidateActivityTarget({
    adminUid: 'admin-uid-99',
    documentId: 'doc-rules-2015',
    actionType: 'verify',
    candidateIds: ['doc-rules-2015__5_u0995__1'],
    pageNumbers: [12, 13],
    hashes: ['abcdef1234567890fedcba'],
  });

  assert.ok(target.includes('uid=admin-uid-99'));
  assert.ok(target.includes('doc=doc-rules-2015'));
  assert.ok(target.includes('op=verify'));
  assert.ok(target.includes('doc-rules-2015__5_u0995__1'));
  assert.ok(target.includes('pages=[12,13]'));
  assert.ok(target.includes('abcdef123456'));
  assert.equal(target.includes(secretHeading), false);
});

test('Phase 3 code-level safety checks: Rules/Amendment staging skips OCR gate without altering Act gate, no bulk approve/publish, and explicit firestore.rules error', () => {
  const managerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LegalDocumentManager.tsx'),
    'utf8'
  );
  const handleReParseMatch = managerSrc.match(
    /const handleReParseSections = \(\) => \{[\s\S]*?\n  \};/
  );
  assert.ok(handleReParseMatch, 'handleReParseSections must exist');
  const body = handleReParseMatch[0];
  const rulesBranchIdx = body.indexOf("effectiveDocType === 'Rules'");
  const ocrGateIdx = body.indexOf('hasUncertainOcrResults(pages)');
  assert.ok(rulesBranchIdx >= 0 && ocrGateIdx > rulesBranchIdx);
  assert.ok(body.slice(rulesBranchIdx, ocrGateIdx).includes('setPendingCandidateStagePlan'));

  // No bulk candidate approve button in candidate panel
  const candPanelIdx = managerSrc.indexOf('rule-candidate-verification-panel');
  assert.ok(candPanelIdx > 0);
  const candPanelSrc = managerSrc.slice(candPanelIdx);
  assert.equal(/Approve All|Verify All|Bulk Verify|Publish Candidate/i.test(candPanelSrc), false);

  // Explicit rules error with zero fallback to labour_sections
  const firestoreSvcSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.ok(firestoreSvcSrc.includes('candidate staging needs the updated Firestore rules'));
  assert.ok(firestoreSvcSrc.includes('RuleCandidatesRulesNotDeployedError'));
  assert.equal(
    /commitRuleCandidateStagingPlan[\s\S]*?labourSections/i.test(firestoreSvcSrc),
    false
  );
});
