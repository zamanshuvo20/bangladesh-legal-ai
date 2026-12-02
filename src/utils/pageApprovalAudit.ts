import type {
  ExtractedPdfPage,
  OcrSuspiciousFlag,
  VisualVerificationState,
} from '../types/legal';
import {
  analyzePageEncodingQuality,
  hasCorruptedBanglaEncoding,
} from './legalDocumentParser';
import { detectSuspiciousOcrIssues } from './ocrCalibration';

export const HIGH_FLAG_REVIEW_ATTESTATION =
  'I checked each flagged line against the original page';

export interface VisualComparisonProofInput {
  hasLocalPdfForDoc: boolean;
  sha256MatchedStoredFingerprint: boolean;
  hasRenderedOriginalPageImage: boolean;
}

/**
 * Only returns 'directly_compared' when ALL THREE proofs exist in the current session:
 * 1) A local PDF binary is attached for this document
 * 2) Its SHA-256 matched the document's stored fileSha256 fingerprint
 * 3) The original PDF canvas image for THIS specific page was rendered in this session
 */
export function evaluateVisualComparisonProof(
  proof: VisualComparisonProofInput
): Extract<VisualVerificationState, 'directly_compared' | 'not_visually_reviewed'> {
  if (
    proof.hasLocalPdfForDoc &&
    proof.sha256MatchedStoredFingerprint &&
    proof.hasRenderedOriginalPageImage
  ) {
    return 'directly_compared';
  }
  return 'not_visually_reviewed';
}

export function countHighSeverityFlags(
  flags: ReadonlyArray<Pick<OcrSuspiciousFlag, 'severity'>>
): number {
  let count = 0;
  for (const f of flags) {
    if (f.severity === 'high') {
      count += 1;
    }
  }
  return count;
}

export interface PageManualApprovalInput {
  page: ExtractedPdfPage;
  adminUid: string;
  nowIso?: string;
  reviewNotes?: string;
  visualProof: VisualComparisonProofInput;
  highFlagChecked: boolean;
}

export type PageManualApprovalResult =
  | {
      ok: true;
      updatedPage: ExtractedPdfPage;
      flags: OcrSuspiciousFlag[];
      highFlagCount: number;
      visualVerificationState: Extract<
        VisualVerificationState,
        'directly_compared' | 'not_visually_reviewed'
      >;
    }
  | {
      ok: false;
      reason: 'bijoy_corrupted' | 'high_flags_unacknowledged';
      error: string;
      flags: OcrSuspiciousFlag[];
      highFlagCount: number;
    };

/**
 * Pure audit-hardened page approval helper:
 * - Preserves Bijoy corruption block
 * - Enforces HIGH flag acknowledgment checkbox when high-severity flags remain
 * - Preserves existing extractionMethod ('Manual Correction') and never modifies legal text
 * - Never advances verificationStatus
 */
export function applyPageManualApproval(
  input: PageManualApprovalInput
): PageManualApprovalResult {
  const { page, visualProof, highFlagChecked } = input;
  const pageNumber = page.pageNumber;
  const flags = detectSuspiciousOcrIssues({
    text: page.text,
    ocrMode: page.ocrMode,
    tableDetected: page.tableDetected,
  });
  const highFlagCount = countHighSeverityFlags(flags);

  if (hasCorruptedBanglaEncoding(page.text)) {
    return {
      ok: false,
      reason: 'bijoy_corrupted',
      error: `Page ${pageNumber} still contains corrupted Bijoy/glyph tokens. Correct the text in Bangla Unicode before approving.`,
      flags,
      highFlagCount,
    };
  }

  if (highFlagCount > 0 && !highFlagChecked) {
    return {
      ok: false,
      reason: 'high_flags_unacknowledged',
      error: `Page ${pageNumber} still has ${highFlagCount} HIGH-severity flag(s). Tick "${HIGH_FLAG_REVIEW_ATTESTATION}" before approving.`,
      flags,
      highFlagCount,
    };
  }

  const analysis = analyzePageEncodingQuality({
    pageNumber,
    text: page.text,
  });

  const visualVerificationState = evaluateVisualComparisonProof(visualProof);
  const safeUid = (input.adminUid || 'admin').trim().slice(0, 128) || 'admin';
  const safeIso = (input.nowIso || new Date().toISOString()).trim().slice(0, 59);
  const cleanNotes =
    typeof input.reviewNotes === 'string' && input.reviewNotes.trim().length > 0
      ? input.reviewNotes.trim().slice(0, 2000)
      : undefined;

  const updatedPage: ExtractedPdfPage = {
    ...page,
    extractionMethod: 'Manual Correction',
    hasCorruptedBangla: analysis.hasCorruptedBangla,
    needsOcrFallback: analysis.needsOcrFallback,
    corruptedReason: analysis.reason,
    suspiciousFlags: flags,
    uncertain: false,
    reviewedBy: safeUid,
    reviewedAt: safeIso,
    visualVerificationState,
    reviewNotes: cleanNotes,
  };

  return {
    ok: true,
    updatedPage,
    flags,
    highFlagCount,
    visualVerificationState,
  };
}

/**
 * Clears stale approval metadata when a page's text is edited after prior approval.
 * Keeps extractionMethod semantics ('Manual Correction') unchanged.
 */
export function resetPageApprovalOnTextEdit(
  page: ExtractedPdfPage
): ExtractedPdfPage {
  const next: ExtractedPdfPage = {
    ...page,
    visualVerificationState: 'not_visually_reviewed',
  };
  delete next.reviewedBy;
  delete next.reviewedAt;
  return next;
}

export function formatShortUid(uid?: string): string {
  const clean = (uid || '').trim();
  if (!clean) return 'unknown';
  if (clean.length <= 12) return clean;
  return `${clean.slice(0, 8)}...${clean.slice(-4)}`;
}

export function formatReviewedTimestamp(iso?: string): string {
  const clean = (iso || '').trim();
  if (!clean) return '';
  if (clean.length >= 16 && clean.includes('T')) {
    return `${clean.slice(0, 10)} ${clean.slice(11, 16)} UTC`;
  }
  return clean;
}

export function formatPageReviewedStatusLabel(page: Pick<
  ExtractedPdfPage,
  'reviewedBy' | 'reviewedAt' | 'visualVerificationState'
>): string | null {
  if (!page.reviewedBy || !page.reviewedAt) {
    return null;
  }
  const shortUid = formatShortUid(page.reviewedBy);
  const timeLabel = formatReviewedTimestamp(page.reviewedAt);
  const visualSuffix =
    page.visualVerificationState === 'directly_compared'
      ? 'Visually compared'
      : 'NOT visually compared';
  return `Reviewed by ${shortUid} at ${timeLabel} - ${visualSuffix}`;
}

/**
 * Formats System Activity target metadata for page approvals.
 * Intentionally excludes ALL legal text, excerpts, and review notes.
 */
export function formatPageApprovalActivityTarget(params: {
  adminUid: string;
  documentId: string;
  pageNumber: number;
  visualVerificationState: VisualVerificationState;
  highFlagCount: number;
}): string {
  const safeUid = (params.adminUid || 'unknown').trim().slice(0, 64);
  const safeDocId = (params.documentId || 'unknown').trim().slice(0, 64);
  const safePage = Math.max(1, Math.round(params.pageNumber || 1));
  const safeFlags = Math.max(0, Math.round(params.highFlagCount || 0));
  return [
    `uid=${safeUid}`,
    `doc=${safeDocId}`,
    'op=page_approve',
    `page=${safePage}`,
    `visual=${params.visualVerificationState}`,
    `high_flags=${safeFlags}`,
  ].join(' | ');
}
