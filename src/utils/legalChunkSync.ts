import type { Language, LegalVerificationStatus } from '../types/legal';

export interface DesiredLegalChunkSpec {
  id: string;
  sectionId: string;
  chapterNumber: string;
  sectionNumber: string;
  language: Language;
  content: string;
  verificationStatus: LegalVerificationStatus;
  embeddingStatus: 'pending_vector_index';
  isDemo: boolean;
}

export interface ExistingLegalChunkSnapshot {
  id: string;
  sectionId: string;
  chapterNumber?: string;
  sectionNumber?: string;
  language?: Language;
  content?: string;
  verificationStatus?: string;
  isDemo?: boolean;
}

export interface ChunkSyncPlan {
  toCreate: DesiredLegalChunkSpec[];
  toUpdate: Array<{
    id: string;
    patch: {
      sectionId: string;
      chapterNumber: string;
      sectionNumber: string;
      language: Language;
      content: string;
      verificationStatus: LegalVerificationStatus;
      embeddingStatus: 'pending_vector_index';
      isDemo: boolean;
    };
  }>;
  toDeleteIds: string[];
}

export function sanitizeChunkId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `chunk-${Date.now()}`;
}

/**
 * Ensures demo sections/chunks can NEVER carry 'Published' status.
 */
export function resolveSafeChunkVerificationStatus(
  requestedStatus: LegalVerificationStatus | undefined,
  isDemo: boolean
): LegalVerificationStatus {
  if (isDemo) {
    return 'Pending Verification';
  }
  return requestedStatus ?? 'Pending Verification';
}

export function buildDesiredChunksForSection(params: {
  sectionId: string;
  chapterNumber: string;
  sectionNumber: string;
  bodyEn: string;
  bodyBn: string;
  verificationStatus?: LegalVerificationStatus;
  isDemo: boolean;
}): DesiredLegalChunkSpec[] {
  const safeSectionId = sanitizeChunkId(params.sectionId);
  const safeChapter = (params.chapterNumber || 'Chapter I').trim().slice(0, 64);
  const safeSectionNum = (params.sectionNumber || 'Section').trim().slice(0, 64);
  const safeVerificationStatus = resolveSafeChunkVerificationStatus(
    params.verificationStatus,
    params.isDemo
  );

  const chunks: DesiredLegalChunkSpec[] = [];
  const bnText = (params.bodyBn ?? '').trim().slice(0, 4000);
  const enText = (params.bodyEn ?? '').trim().slice(0, 4000);

  if (bnText.length >= 5) {
    chunks.push({
      id: sanitizeChunkId(`chunk-${safeSectionId}-bn`),
      sectionId: safeSectionId,
      chapterNumber: safeChapter,
      sectionNumber: safeSectionNum,
      language: 'bn',
      content: bnText,
      verificationStatus: safeVerificationStatus,
      embeddingStatus: 'pending_vector_index',
      isDemo: params.isDemo,
    });
  }

  if (enText.length >= 5) {
    chunks.push({
      id: sanitizeChunkId(`chunk-${safeSectionId}-en`),
      sectionId: safeSectionId,
      chapterNumber: safeChapter,
      sectionNumber: safeSectionNum,
      language: 'en',
      content: enText,
      verificationStatus: safeVerificationStatus,
      embeddingStatus: 'pending_vector_index',
      isDemo: params.isDemo,
    });
  }

  return chunks;
}

/**
 * Plans exact create/update/delete operations so legal_chunks stay strictly
 * synchronized with their parent labour_sections document without orphans.
 */
export function planChunkSyncOperations(params: {
  existingChunks: ExistingLegalChunkSnapshot[];
  desiredChunks: DesiredLegalChunkSpec[];
  sectionDeleted?: boolean;
}): ChunkSyncPlan {
  if (params.sectionDeleted) {
    return {
      toCreate: [],
      toUpdate: [],
      toDeleteIds: Array.from(
        new Set(params.existingChunks.map((c) => c.id))
      ),
    };
  }

  const existingById = new Map(
    params.existingChunks.map((chunk) => [chunk.id, chunk])
  );
  const desiredIds = new Set(params.desiredChunks.map((chunk) => chunk.id));

  const toCreate: DesiredLegalChunkSpec[] = [];
  const toUpdate: ChunkSyncPlan['toUpdate'] = [];

  for (const desired of params.desiredChunks) {
    if (existingById.has(desired.id)) {
      toUpdate.push({
        id: desired.id,
        patch: {
          sectionId: desired.sectionId,
          chapterNumber: desired.chapterNumber,
          sectionNumber: desired.sectionNumber,
          language: desired.language,
          content: desired.content,
          verificationStatus: desired.verificationStatus,
          embeddingStatus: desired.embeddingStatus,
          isDemo: desired.isDemo,
        },
      });
    } else {
      toCreate.push(desired);
    }
  }

  const toDeleteIds = params.existingChunks
    .filter((existing) => !desiredIds.has(existing.id))
    .map((existing) => existing.id);

  return {
    toCreate,
    toUpdate,
    toDeleteIds: Array.from(new Set(toDeleteIds)),
  };
}
