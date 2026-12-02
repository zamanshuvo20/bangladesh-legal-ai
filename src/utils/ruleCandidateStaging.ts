import type {
  ExtractedPdfPage,
  RuleCandidateConflict,
  RuleCandidateRecord,
  RuleCandidateStatus,
} from '../types/legal';
import {
  computeSourcePagesApproved,
  type RulesCandidate,
  type RulesParseResult,
  type RulesParserDocumentType,
} from './rulesParser';

export const RULE_CANDIDATE_FIRESTORE_BATCH_SIZE = 450;
export const RULE_CANDIDATE_MAX_RECORD_BYTES = 900_000;

export const REQUIRED_CANDIDATE_ATTESTATIONS = [
  'I compared all source pages with the original Gazette',
  'rule number correct',
  'heading correct',
  'text complete including sub-rules and clauses, with no truncation at page breaks',
] as const;

export type CandidateAttestation =
  (typeof REQUIRED_CANDIDATE_ATTESTATIONS)[number];

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
];

function rotr(val: number, bits: number): number {
  return (val >>> bits) | (val << (32 - bits));
}

/**
 * Pure synchronous SHA-256 hex digest over UTF-8 input (works identically in browser & node:test).
 */
export function sha256Hex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = new Uint32Array(SHA256_INIT);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 =
        rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  let hex = '';
  for (let i = 0; i < hash.length; i += 1) {
    hex += hash[i].toString(16).padStart(8, '0');
  }
  return hex;
}

function encodeRuleNumberAsciiSafe(ruleNumberNormalized: string): string {
  const cleaned = ruleNumberNormalized.trim() || 'unnumbered';
  let out = '';
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (/^[a-zA-Z0-9_-]$/.test(ch)) {
      out += ch;
    } else {
      out += `_u${cleaned.codePointAt(i)!.toString(16).padStart(4, '0')}`;
    }
  }
  return out || 'unnumbered';
}

/**
 * Deterministic candidate document ID matching firestore.rules isValidId(): ^[a-zA-Z0-9_\-]+$, length 1..128.
 */
export function buildStableCandidateId(
  docId: string,
  ruleNumberNormalized: string,
  ordinal: number
): string {
  const safeDocId =
    docId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64) || 'doc';
  const safeRule = encodeRuleNumberAsciiSafe(ruleNumberNormalized);
  const safeOrdinal = Math.max(1, Math.round(ordinal || 1));
  const rawId = `${safeDocId}__${safeRule}__${safeOrdinal}`;
  if (rawId.length <= 128) {
    return rawId;
  }
  const digest = sha256Hex(`${docId}::${ruleNumberNormalized}::${safeOrdinal}`).slice(
    0,
    12
  );
  return `${safeDocId.slice(0, 48)}__${safeRule.slice(0, 52)}__${safeOrdinal}_${digest}`.slice(
    0,
    128
  );
}

export function computeSourcePageHashes(
  sourcePageNumbers: number[],
  pageLookup: Map<number, ExtractedPdfPage>
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pageNum of sourcePageNumbers) {
    const page = pageLookup.get(pageNum);
    result[String(pageNum)] = sha256Hex(page?.text ?? '');
  }
  return result;
}

export function estimateCandidateRecordBytes(
  record: Record<string, unknown>
): number {
  return new TextEncoder().encode(JSON.stringify(record)).length;
}

export type StagedCandidateDraft = Omit<
  RuleCandidateRecord,
  'createdBy' | 'createdAt' | 'updatedAt'
>;

export interface CandidateStagingOperation {
  kind: 'create' | 'update' | 'delete';
  candidateId: string;
  candidate?: StagedCandidateDraft;
}

export interface CandidateStagingPlan {
  collectionPath: string;
  totalIncoming: number;
  toCreate: StagedCandidateDraft[];
  toUpdate: StagedCandidateDraft[];
  toDeleteIds: string[];
  unchangedCount: number;
  conflicts: RuleCandidateConflict[];
  summaryLine: string;
  totalWriteOps: number;
  operations: CandidateStagingOperation[];
  batches: CandidateStagingOperation[][];
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameNumberArray(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameHashMap(
  a: Record<string, string>,
  b: Record<string, string>
): boolean {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (!sameStringArray(keysA, keysB)) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function isCandidateContentEqual(
  existing: RuleCandidateRecord,
  incoming: StagedCandidateDraft
): boolean {
  return (
    existing.contentHash === incoming.contentHash &&
    existing.type === incoming.type &&
    existing.ruleNumberRaw === incoming.ruleNumberRaw &&
    existing.ruleNumberNormalized === incoming.ruleNumberNormalized &&
    existing.ordinal === incoming.ordinal &&
    existing.heading === incoming.heading &&
    existing.pageStart === incoming.pageStart &&
    existing.pageEnd === incoming.pageEnd &&
    sameNumberArray(existing.sourcePageNumbers, incoming.sourcePageNumbers) &&
    existing.numberConfidence === incoming.numberConfidence &&
    sameStringArray(existing.warnings, incoming.warnings) &&
    existing.documentType === incoming.documentType &&
    existing.documentTitle === incoming.documentTitle &&
    (existing.targetRule ?? '') === (incoming.targetRule ?? '') &&
    existing.chapterNumber === incoming.chapterNumber &&
    existing.chapterTitle === incoming.chapterTitle &&
    sameHashMap(existing.sourcePageHashes, incoming.sourcePageHashes)
  );
}

function differsFromVerifiedCandidate(
  verified: RuleCandidateRecord,
  incoming: StagedCandidateDraft
): boolean {
  return (
    verified.contentHash !== incoming.contentHash ||
    verified.pageStart !== incoming.pageStart ||
    verified.pageEnd !== incoming.pageEnd ||
    !sameNumberArray(verified.sourcePageNumbers, incoming.sourcePageNumbers)
  );
}

function buildStagedDraft(params: {
  documentId: string;
  documentType: RulesParserDocumentType;
  documentTitle: string;
  candidate: RulesCandidate;
  ordinal: number;
  pageLookup: Map<number, ExtractedPdfPage>;
}): StagedCandidateDraft {
  const { candidate } = params;
  const id = buildStableCandidateId(
    params.documentId,
    candidate.ruleNumberNormalized,
    params.ordinal
  );
  const warnings = candidate.warnings
    .map((w) => String(w).slice(0, 300))
    .slice(0, 20);
  // Copy page text unmodified unless near Firestore 1 MiB limit
  let text = candidate.text;
  if (new TextEncoder().encode(text).length > 600_000) {
    text = text.slice(0, 200_000);
    warnings.push(
      'Candidate text truncated only to stay well below Firestore 1 MiB record limit — verify source pages manually.'
    );
  }
  const contentHash = sha256Hex(candidate.text);
  const sourcePageHashes = computeSourcePageHashes(
    candidate.sourcePageNumbers,
    params.pageLookup
  );

  return {
    id,
    documentId: params.documentId,
    type: candidate.type,
    ruleNumberRaw: candidate.ruleNumberRaw.slice(0, 64),
    ruleNumberNormalized: candidate.ruleNumberNormalized.slice(0, 64),
    ordinal: params.ordinal,
    heading: (candidate.heading || candidate.ruleLabel).slice(0, 300),
    text,
    ...(candidate.targetRule
      ? { targetRule: candidate.targetRule.slice(0, 120) }
      : {}),
    chapterNumber: candidate.chapterNumber.slice(0, 120),
    chapterTitle: candidate.chapterTitle.slice(0, 200),
    pageStart: candidate.pageStart,
    pageEnd: candidate.pageEnd,
    sourcePageNumbers: [...candidate.sourcePageNumbers].slice(0, 100),
    warnings: warnings.slice(0, 20),
    numberConfidence: candidate.numberConfidence,
    status: 'Pending Verification',
    documentType: params.documentType,
    documentTitle: params.documentTitle.slice(0, 200),
    contentHash,
    sourcePageHashes,
  };
}

export function chunkOperationsForFirestoreBatches<T>(
  operations: T[],
  batchSize = RULE_CANDIDATE_FIRESTORE_BATCH_SIZE
): T[][] {
  const safeLimit = Math.max(1, Math.min(499, Math.round(batchSize)));
  const batches: T[][] = [];
  for (let i = 0; i < operations.length; i += safeLimit) {
    batches.push(operations.slice(i, i + safeLimit));
  }
  return batches;
}

/**
 * Pure planner for idempotent Re-Detect candidate staging into /legal_documents/{docId}/rule_candidates.
 * Never overwrites or deletes 'Verified' candidates; lists differing verified numbers as conflicts.
 * Never stores sourcePagesApproved as persisted truth.
 */
export function planRuleCandidateStaging(params: {
  documentId: string;
  documentType: RulesParserDocumentType;
  documentTitle: string;
  parsedResult: RulesParseResult;
  pages: ExtractedPdfPage[];
  existingCandidates: RuleCandidateRecord[];
  batchSize?: number;
}): CandidateStagingPlan {
  const pageLookup = new Map<number, ExtractedPdfPage>(
    params.pages.map((p) => [p.pageNumber, p])
  );
  const ordinalCounter = new Map<string, number>();

  const drafts: StagedCandidateDraft[] = params.parsedResult.candidates.map(
    (cand) => {
      const normKey = cand.ruleNumberNormalized || 'unnumbered';
      const nextOrdinal = (ordinalCounter.get(normKey) ?? 0) + 1;
      ordinalCounter.set(normKey, nextOrdinal);
      return buildStagedDraft({
        documentId: params.documentId,
        documentType: params.documentType,
        documentTitle: params.documentTitle,
        candidate: cand,
        ordinal: nextOrdinal,
        pageLookup,
      });
    }
  );

  const existingById = new Map<string, RuleCandidateRecord>(
    params.existingCandidates.map((c) => [c.id, c])
  );
  const verifiedByRuleNorm = new Map<string, RuleCandidateRecord[]>();
  for (const existing of params.existingCandidates) {
    if (existing.status === 'Verified') {
      const list = verifiedByRuleNorm.get(existing.ruleNumberNormalized) ?? [];
      list.push(existing);
      verifiedByRuleNorm.set(existing.ruleNumberNormalized, list);
    }
  }

  const matchedExistingIds = new Set<string>();
  const toCreate: StagedCandidateDraft[] = [];
  const toUpdate: StagedCandidateDraft[] = [];
  const conflicts: RuleCandidateConflict[] = [];
  let unchangedCount = 0;

  for (const draft of drafts) {
    const existingExact = existingById.get(draft.id);
    if (existingExact) {
      matchedExistingIds.add(existingExact.id);
      if (existingExact.status === 'Verified') {
        if (differsFromVerifiedCandidate(existingExact, draft)) {
          conflicts.push({
            id: draft.id,
            ruleNumberNormalized: draft.ruleNumberNormalized,
            existingCandidate: existingExact,
            incomingCandidate: draft,
            reason: `Candidate "${draft.ruleNumberNormalized}" is already Verified; new detection has different text or page span (p.${draft.pageStart}–${draft.pageEnd} vs Verified p.${existingExact.pageStart}–${existingExact.pageEnd}). Verified record kept untouched.`,
          });
        } else {
          unchangedCount += 1;
        }
        continue;
      }

      if (isCandidateContentEqual(existingExact, draft)) {
        unchangedCount += 1;
      } else {
        toUpdate.push(draft);
      }
      continue;
    }

    // No exact ID match: check if there is a Verified candidate for the same rule number
    const verifiedSameNum =
      verifiedByRuleNorm.get(draft.ruleNumberNormalized) ?? [];
    const conflictingVerified = verifiedSameNum.find((v) =>
      differsFromVerifiedCandidate(v, draft)
    );
    if (conflictingVerified) {
      matchedExistingIds.add(conflictingVerified.id);
      conflicts.push({
        id: draft.id,
        ruleNumberNormalized: draft.ruleNumberNormalized,
        existingCandidate: conflictingVerified,
        incomingCandidate: draft,
        reason: `Candidate "${draft.ruleNumberNormalized}" has an existing Verified record (${conflictingVerified.id}) with different text or pages; refusing to overwrite or create a duplicate silently.`,
      });
      continue;
    }

    const matchingVerified = verifiedSameNum.find(
      (v) => !differsFromVerifiedCandidate(v, draft)
    );
    if (matchingVerified) {
      matchedExistingIds.add(matchingVerified.id);
      unchangedCount += 1;
      continue;
    }

    toCreate.push(draft);
  }

  // Only obsolete 'Pending Verification' records can be cleaned up; NEVER delete 'Verified'.
  const toDeleteIds: string[] = [];
  for (const existing of params.existingCandidates) {
    if (matchedExistingIds.has(existing.id)) continue;
    if (existing.status === 'Verified') continue;
    toDeleteIds.push(existing.id);
  }

  const operations: CandidateStagingOperation[] = [
    ...toCreate.map((candidate) => ({
      kind: 'create' as const,
      candidateId: candidate.id,
      candidate,
    })),
    ...toUpdate.map((candidate) => ({
      kind: 'update' as const,
      candidateId: candidate.id,
      candidate,
    })),
    ...toDeleteIds.map((candidateId) => ({
      kind: 'delete' as const,
      candidateId,
    })),
  ];

  const batches = chunkOperationsForFirestoreBatches(
    operations,
    params.batchSize ?? RULE_CANDIDATE_FIRESTORE_BATCH_SIZE
  );

  const collectionPath = `/legal_documents/${params.documentId}/rule_candidates`;
  const summaryLine = `${toCreate.length} new, ${toUpdate.length} changed, ${unchangedCount} unchanged, ${conflicts.length} conflicts`;

  return {
    collectionPath,
    totalIncoming: drafts.length,
    toCreate,
    toUpdate,
    toDeleteIds,
    unchangedCount,
    conflicts,
    summaryLine,
    totalWriteOps: operations.length,
    operations,
    batches,
  };
}

export interface CandidateVerificationEligibility {
  eligible: boolean;
  liveSourcePagesApproved: boolean;
  sourcePageStatuses: Array<{
    pageNumber: number;
    exists: boolean;
    extractionMethod?: string;
    uncertain: boolean;
    visualVerificationState?: string;
    reviewedBy?: string;
    approved: boolean;
  }>;
  missingAttestations: CandidateAttestation[];
  blockReason?: string;
}

export function evaluateCandidateVerificationEligibility(params: {
  candidate: Pick<
    RuleCandidateRecord,
    'status' | 'sourcePageNumbers'
  >;
  pageLookup: Map<number, ExtractedPdfPage>;
  attestationsChecked: ReadonlyArray<string>;
}): CandidateVerificationEligibility {
  const sourcePageStatuses = params.candidate.sourcePageNumbers.map(
    (pageNumber) => {
      const page = params.pageLookup.get(pageNumber);
      const hasReviewer = Boolean(
        page &&
          typeof page.reviewedBy === 'string' &&
          page.reviewedBy.trim().length > 0
      );
      const isDirectlyCompared = Boolean(
        page && page.visualVerificationState === 'directly_compared'
      );
      const approved = Boolean(
        page &&
          page.extractionMethod === 'Manual Correction' &&
          page.uncertain !== true &&
          (page.text ?? '').trim().length > 0 &&
          isDirectlyCompared &&
          hasReviewer
      );
      return {
        pageNumber,
        exists: Boolean(page),
        extractionMethod: page?.extractionMethod,
        uncertain: Boolean(page?.uncertain),
        visualVerificationState: page?.visualVerificationState,
        reviewedBy: page?.reviewedBy,
        approved,
      };
    }
  );

  const liveSourcePagesApproved =
    sourcePageStatuses.length > 0 &&
    sourcePageStatuses.every((s) => s.approved) &&
    computeSourcePagesApproved(
      params.candidate.sourcePageNumbers,
      params.pageLookup
    );

  const checkedSet = new Set(params.attestationsChecked);
  const missingAttestations = REQUIRED_CANDIDATE_ATTESTATIONS.filter(
    (att) => !checkedSet.has(att)
  );

  let blockReason: string | undefined;
  if (params.candidate.status === 'Verified') {
    blockReason = 'Candidate is already marked Verified.';
  } else if (!liveSourcePagesApproved) {
    const unapprovedStatuses = sourcePageStatuses.filter((s) => !s.approved);
    const unapprovedPages = unapprovedStatuses.map((s) => s.pageNumber);
    const notVisuallyComparedPages = unapprovedStatuses
      .filter(
        (s) =>
          s.exists &&
          s.extractionMethod === 'Manual Correction' &&
          !s.uncertain &&
          (s.visualVerificationState !== 'directly_compared' || !s.reviewedBy?.trim())
      )
      .map((s) => s.pageNumber);
    if (notVisuallyComparedPages.length > 0) {
      blockReason = `Cannot verify candidate until all source pages are visually compared against the matching local PDF (directly_compared with reviewer UID): page(s) ${notVisuallyComparedPages.join(', ')} missing visual comparison approval.`;
    } else {
      blockReason =
        unapprovedPages.length > 0
          ? `Cannot verify candidate until all source pages are approved as Manual Correction (not uncertain, visually compared with reviewer UID): pending page(s) ${unapprovedPages.join(', ')}.`
          : 'Cannot verify candidate without approved source pages.';
    }
  } else if (missingAttestations.length > 0) {
    blockReason = `Tick all ${REQUIRED_CANDIDATE_ATTESTATIONS.length} attestation checkboxes before verifying (${missingAttestations.length} remaining).`;
  }

  return {
    eligible:
      params.candidate.status !== 'Verified' &&
      liveSourcePagesApproved &&
      missingAttestations.length === 0,
    liveSourcePagesApproved,
    sourcePageStatuses,
    missingAttestations,
    blockReason,
  };
}

export interface CandidateSourceRevertInfo {
  candidate: RuleCandidateRecord;
  changedPages: number[];
  previousHashes: Record<string, string>;
  currentHashes: Record<string, string>;
  revertReason: string;
}

/**
 * Safety downgrade check ONLY: inspects 'Verified' candidates and detects if any source page text
 * changed (or returned to unapproved/uncertain/not_visually_reviewed) compared to verified sourcePageHashes.
 * Never upgrades 'Pending Verification' to 'Verified'.
 */
export function detectCandidatesNeedingSourceRevert(
  candidates: RuleCandidateRecord[],
  pages: ExtractedPdfPage[]
): CandidateSourceRevertInfo[] {
  const pageLookup = new Map<number, ExtractedPdfPage>(
    pages.map((p) => [p.pageNumber, p])
  );
  const reverts: CandidateSourceRevertInfo[] = [];

  for (const cand of candidates) {
    if (cand.status !== 'Verified') continue;

    const changedPages: number[] = [];
    const currentHashes: Record<string, string> = {};
    const reasons: string[] = [];

    for (const pageNum of cand.sourcePageNumbers) {
      const pageKey = String(pageNum);
      const page = pageLookup.get(pageNum);
      if (!page) {
        changedPages.push(pageNum);
        currentHashes[pageKey] = '';
        reasons.push(`Page ${pageNum} missing`);
        continue;
      }

      const currHash = sha256Hex(page.text ?? '');
      currentHashes[pageKey] = currHash;
      const expectedHash = cand.sourcePageHashes?.[pageKey];

      if (!expectedHash || currHash !== expectedHash) {
        changedPages.push(pageNum);
        reasons.push(`Page ${pageNum} text changed after verification`);
      } else if (page.uncertain === true) {
        changedPages.push(pageNum);
        reasons.push(`Page ${pageNum} is flagged uncertain`);
      } else if (page.extractionMethod !== 'Manual Correction') {
        changedPages.push(pageNum);
        reasons.push(
          `Page ${pageNum} extraction method is "${page.extractionMethod ?? 'unknown'}" (no longer Manual Correction)`
        );
      } else if (
        page.visualVerificationState !== 'directly_compared' ||
        !page.reviewedBy?.trim()
      ) {
        changedPages.push(pageNum);
        reasons.push(
          `Page ${pageNum} no longer has directly_compared visual approval with reviewer UID`
        );
      }
    }

    if (changedPages.length > 0) {
      reverts.push({
        candidate: cand,
        changedPages,
        previousHashes: { ...(cand.sourcePageHashes ?? {}) },
        currentHashes,
        revertReason: `Automatically reverted to Pending Verification: ${reasons.join('; ')}.`,
      });
    }
  }

  return reverts;
}

export function applyCandidateRevertsInMemory(
  candidates: RuleCandidateRecord[],
  reverts: CandidateSourceRevertInfo[],
  nowIso = new Date().toISOString()
): RuleCandidateRecord[] {
  if (reverts.length === 0) return candidates;
  const revertById = new Map(reverts.map((r) => [r.candidate.id, r]));
  return candidates.map((cand) => {
    const rev = revertById.get(cand.id);
    if (!rev || cand.status !== 'Verified') return cand;
    return {
      ...cand,
      status: 'Pending Verification' as RuleCandidateStatus,
      sourcePageHashes: rev.currentHashes,
      revertedAt: nowIso,
      revertReason: rev.revertReason,
      updatedAt: nowIso,
    };
  });
}

/**
 * Formats System Activity target metadata for candidate stage/verify/revert actions.
 * Strictly includes admin uid, candidate id(s), page numbers, and hashes — NEVER legal text.
 */
export function formatCandidateActivityTarget(params: {
  adminUid: string;
  documentId: string;
  actionType: 'stage' | 'verify' | 'revert';
  candidateIds: string[];
  pageNumbers: number[];
  hashes: string[];
}): string {
  const safeUid = (params.adminUid || 'unknown').slice(0, 64);
  const safeDoc = (params.documentId || 'doc').slice(0, 64);
  const candPreview =
    params.candidateIds.length <= 5
      ? params.candidateIds.join(',')
      : `${params.candidateIds.slice(0, 3).join(',')} (+${params.candidateIds.length - 3} more)`;
  const uniquePages = Array.from(new Set(params.pageNumbers)).sort(
    (a, b) => a - b
  );
  const pagePreview =
    uniquePages.length <= 12
      ? uniquePages.join(',')
      : `${uniquePages.slice(0, 8).join(',')}... (${uniquePages.length}p)`;
  const hashPreview = params.hashes
    .filter(Boolean)
    .slice(0, 4)
    .map((h) => h.slice(0, 12))
    .join(',');

  return `uid=${safeUid} | doc=${safeDoc} | op=${params.actionType} | candidates=[${candPreview}] | pages=[${pagePreview}] | hashes=[${hashPreview}]`;
}
