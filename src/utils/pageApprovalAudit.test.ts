import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { ExtractedPdfPage } from '../types/legal';
import {
  applyPageManualApproval,
  evaluateVisualComparisonProof,
  formatPageApprovalActivityTarget,
  formatPageReviewedStatusLabel,
  HIGH_FLAG_REVIEW_ATTESTATION,
  resetPageApprovalOnTextEdit,
} from './pageApprovalAudit.ts';

test('evaluateVisualComparisonProof & applyPageManualApproval: without local PDF / SHA match / rendered page -> not_visually_reviewed; ONLY all 3 -> directly_compared', () => {
  const basePage: ExtractedPdfPage = {
    pageNumber: 5,
    text: '৫। কর্মঘণ্টা।— শ্রমিকগণ দৈনিক আট ঘণ্টা কাজ করিবেন।',
    extractionMethod: 'OCR',
    ocrConfidence: 84,
    verificationStatus: 'Pending Verification',
    uncertain: true,
  };

  // 1. Approve without local PDF -> not_visually_reviewed
  const noPdf = applyPageManualApproval({
    page: basePage,
    adminUid: 'uid-admin-123456789',
    nowIso: '2026-12-02T10:15:30.123Z',
    visualProof: {
      hasLocalPdfForDoc: false,
      sha256MatchedStoredFingerprint: false,
      hasRenderedOriginalPageImage: false,
    },
    highFlagChecked: false,
  });
  assert.equal(noPdf.ok, true);
  if (!noPdf.ok) throw new Error('Expected ok');
  assert.equal(noPdf.visualVerificationState, 'not_visually_reviewed');
  assert.equal(noPdf.updatedPage.visualVerificationState, 'not_visually_reviewed');
  assert.equal(noPdf.updatedPage.reviewedBy, 'uid-admin-123456789');
  assert.equal(noPdf.updatedPage.reviewedAt, '2026-12-02T10:15:30.123Z');
  assert.ok(noPdf.updatedPage.reviewedAt!.length < 60);
  assert.equal(noPdf.updatedPage.verificationStatus, 'Pending Verification'); // Never auto-advances
  assert.equal(noPdf.updatedPage.text, basePage.text); // Never rewrites legal text

  // 2. Local PDF attached + rendered image, BUT SHA-256 did NOT match stored fileSha256 -> not_visually_reviewed
  assert.equal(
    evaluateVisualComparisonProof({
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: false,
      hasRenderedOriginalPageImage: true,
    }),
    'not_visually_reviewed'
  );

  // 3. Local PDF attached + SHA match, BUT THIS page image NOT rendered in current session -> not_visually_reviewed
  assert.equal(
    evaluateVisualComparisonProof({
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: true,
      hasRenderedOriginalPageImage: false,
    }),
    'not_visually_reviewed'
  );

  // 4. All 3 present -> directly_compared + reviewNotes preserved
  const withPdf = applyPageManualApproval({
    page: basePage,
    adminUid: 'uid-admin-123456789',
    nowIso: '2026-12-02T10:20:00.000Z',
    reviewNotes: '  Checked Bengali danda and digits against scanned Gazette p.5  ',
    visualProof: {
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: true,
      hasRenderedOriginalPageImage: true,
    },
    highFlagChecked: false,
  });
  assert.equal(withPdf.ok, true);
  if (!withPdf.ok) throw new Error('Expected ok');
  assert.equal(withPdf.visualVerificationState, 'directly_compared');
  assert.equal(withPdf.updatedPage.visualVerificationState, 'directly_compared');
  assert.equal(
    withPdf.updatedPage.reviewNotes,
    'Checked Bengali danda and digits against scanned Gazette p.5'
  );
  assert.equal(withPdf.updatedPage.verificationStatus, 'Pending Verification');
});

test('HIGH flags require explicit attestation checkbox and Bijoy corruption gate remains hard-blocked', () => {
  const highFlagPage: ExtractedPdfPage = {
    pageNumber: 14,
    text: '১4। শ্রমিকদের ছুটির হিসাব ও ধারা 700 অনুযায়ী বেতন।',
    extractionMethod: 'OCR',
    ocrConfidence: 76,
    verificationStatus: 'Pending Verification',
  };

  // Without checkbox -> blocked
  const blocked = applyPageManualApproval({
    page: highFlagPage,
    adminUid: 'admin-uid-1',
    nowIso: '2026-12-02T10:25:00Z',
    visualProof: {
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: true,
      hasRenderedOriginalPageImage: true,
    },
    highFlagChecked: false,
  });
  assert.equal(blocked.ok, false);
  if (blocked.ok) throw new Error('Expected blocked');
  assert.equal(blocked.reason, 'high_flags_unacknowledged');
  assert.ok(blocked.highFlagCount >= 1);
  assert.ok(blocked.error.includes(HIGH_FLAG_REVIEW_ATTESTATION));

  // With checkbox ticked -> succeeds
  const allowed = applyPageManualApproval({
    page: highFlagPage,
    adminUid: 'admin-uid-1',
    nowIso: '2026-12-02T10:26:00Z',
    visualProof: {
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: true,
      hasRenderedOriginalPageImage: true,
    },
    highFlagChecked: true,
  });
  assert.equal(allowed.ok, true);
  if (!allowed.ok) throw new Error('Expected allowed');
  assert.ok(allowed.highFlagCount >= 1);
  assert.equal(allowed.visualVerificationState, 'directly_compared');

  // Bijoy-corrupted page remains strictly blocked even when highFlagChecked=true and PDF attached
  const bijoyPage: ExtractedPdfPage = {
    pageNumber: 2,
    text: 'evsjv‡`k kªg AvBb, ২০০৬ cÖ_g Aa¨vq †M‡RU gš¿Yvjq aviv 10',
    extractionMethod: 'Native PDF Text',
    verificationStatus: 'Pending Verification',
  };
  const bijoyBlocked = applyPageManualApproval({
    page: bijoyPage,
    adminUid: 'admin-uid-1',
    nowIso: '2026-12-02T10:27:00Z',
    visualProof: {
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: true,
      hasRenderedOriginalPageImage: true,
    },
    highFlagChecked: true,
  });
  assert.equal(bijoyBlocked.ok, false);
  if (bijoyBlocked.ok) throw new Error('Expected bijoy block');
  assert.equal(bijoyBlocked.reason, 'bijoy_corrupted');
});

test('Editing page text after approval resets visualVerificationState to not_visually_reviewed and clears reviewedBy/reviewedAt', () => {
  const approvedRes = applyPageManualApproval({
    page: {
      pageNumber: 7,
      text: '৭। নিয়োগপত্র প্রদান।— প্রত্যেক শ্রমিককে নিয়োগপত্র দিতে হইবে।',
      extractionMethod: 'OCR',
      verificationStatus: 'Pending Verification',
    },
    adminUid: 'firebase-admin-uid-987654',
    nowIso: '2026-12-02T11:00:00.000Z',
    visualProof: {
      hasLocalPdfForDoc: true,
      sha256MatchedStoredFingerprint: true,
      hasRenderedOriginalPageImage: true,
    },
    highFlagChecked: false,
  });
  assert.equal(approvedRes.ok, true);
  if (!approvedRes.ok) throw new Error('Expected ok');

  const comparedLabel = formatPageReviewedStatusLabel(approvedRes.updatedPage);
  assert.ok(comparedLabel);
  assert.match(comparedLabel, /^Reviewed by firebase\.\.\.7654 at 2026-12-02 11:00 UTC - Visually compared$/);

  const editedAfterApproval = resetPageApprovalOnTextEdit({
    ...approvedRes.updatedPage,
    text: '৭। নিয়োগপত্র প্রদান।— সংশোধিত পাঠ্য।',
    extractionMethod: 'Manual Correction',
  });

  assert.equal(editedAfterApproval.visualVerificationState, 'not_visually_reviewed');
  assert.equal(editedAfterApproval.reviewedBy, undefined);
  assert.equal(editedAfterApproval.reviewedAt, undefined);
  assert.equal(editedAfterApproval.extractionMethod, 'Manual Correction');
  assert.equal(formatPageReviewedStatusLabel(editedAfterApproval), null);

  // If re-approved without PDF after edit -> label explicitly says NOT visually compared
  const reapprovedWithoutPdf = applyPageManualApproval({
    page: editedAfterApproval,
    adminUid: 'admin-short',
    nowIso: '2026-12-02T11:05:00.000Z',
    visualProof: {
      hasLocalPdfForDoc: false,
      sha256MatchedStoredFingerprint: false,
      hasRenderedOriginalPageImage: false,
    },
    highFlagChecked: false,
  });
  assert.equal(reapprovedWithoutPdf.ok, true);
  if (!reapprovedWithoutPdf.ok) throw new Error('Expected ok');
  const notComparedLabel = formatPageReviewedStatusLabel(
    reapprovedWithoutPdf.updatedPage
  );
  assert.equal(
    notComparedLabel,
    'Reviewed by admin-short at 2026-12-02 11:05 UTC - NOT visually compared'
  );
});

test('formatPageApprovalActivityTarget logs uid, documentId, pageNumber, visualVerificationState, highFlagCount and NEVER logs legal text', () => {
  const target = formatPageApprovalActivityTarget({
    adminUid: 'admin-uid-abc',
    documentId: 'doc-labour-rules-2015',
    pageNumber: 19,
    visualVerificationState: 'not_visually_reviewed',
    highFlagCount: 2,
  });

  assert.ok(target.includes('uid=admin-uid-abc'));
  assert.ok(target.includes('doc=doc-labour-rules-2015'));
  assert.ok(target.includes('op=page_approve'));
  assert.ok(target.includes('page=19'));
  assert.ok(target.includes('visual=not_visually_reviewed'));
  assert.ok(target.includes('high_flags=2'));
  assert.equal(target.includes('বিধি'), false);
  assert.equal(target.includes('ধারা'), false);
});

test('Phase 3.1 wiring invariants: edit handlers reset approval, System Activity logs approvals, in-memory reminder present, and firestore.rules allows /pages audit fields untouched', () => {
  const managerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LegalDocumentManager.tsx'),
    'utf8'
  );
  const rulesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8'
  );
  const firestoreServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );

  // Both page-by-page and full-text edit handlers invoke resetPageApprovalOnTextEdit
  const pageEditFn = managerSrc.match(
    /const handlePageTextChange = [\s\S]*?\n  \};/
  )?.[0];
  const fullEditFn = managerSrc.match(
    /const handleFullTextChange = [\s\S]*?\n  \};/
  )?.[0];
  assert.ok(pageEditFn && pageEditFn.includes('resetPageApprovalOnTextEdit'));
  assert.ok(fullEditFn && fullEditFn.includes('resetPageApprovalOnTextEdit'));

  // handleMarkPageReviewed calls applyPageManualApproval and logs System Activity
  const approveFn = managerSrc.match(
    /const handleMarkPageReviewed = [\s\S]*?\n  \};/
  )?.[0];
  assert.ok(approveFn && approveFn.includes('applyPageManualApproval'));
  assert.ok(approveFn && approveFn.includes('formatPageApprovalActivityTarget'));
  assert.ok(approveFn && approveFn.includes('onRecordDocumentActivity'));

  // In-memory reminder present in UI
  assert.ok(managerSrc.includes('Save Text Corrections'));
  assert.ok(managerSrc.includes('In-memory only'));

  // firestore.rules already supports reviewedBy, reviewedAt, visualVerificationState, reviewNotes on /pages
  const pageValidator = rulesSrc.match(
    /function isValidLegalDocumentPage\(data\) \{[\s\S]*?\n    \}/
  )?.[0];
  assert.ok(pageValidator);
  assert.ok(pageValidator.includes("'reviewedBy'"));
  assert.ok(pageValidator.includes("'reviewedAt'"));
  assert.ok(pageValidator.includes("'visualVerificationState'"));
  assert.ok(pageValidator.includes("'reviewNotes'"));

  // firestoreService deletes stale reviewedBy/reviewedAt on /pages update when cleared
  assert.ok(firestoreServiceSrc.includes('updatePayload.reviewedBy = deleteField()'));
  assert.ok(firestoreServiceSrc.includes('updatePayload.reviewedAt = deleteField()'));
});
