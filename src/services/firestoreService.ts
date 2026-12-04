import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEMO_CHAPTERS,
  DEMO_FAQS,
} from '../data/demoData';
import type {
  ActChapter,
  ActSection,
  ChatMessage,
  ChatSessionSummary,
  ExtractedPdfPage,
  FaqItem,
  Language,
  LegalChunkItem,
  LegalDocumentPageRecord,
  LegalDocumentRecord,
  LegalDocumentType,
  LegalVerificationStatus,
  LetterVerificationRequest,
  LetterVerificationStatus,
  OcrProcessingMode,
  PageExtractionMethod,
  PageExtractionSummary,
  PageReviewAuditEntry,
  RuleCandidateRecord,
  RuleCandidateStatus,
  ThreeStageAiResponse,
  UserProfile,
  UserRole,
  VisualVerificationState,
} from '../types/legal';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { FIRESTORE_COLLECTIONS } from './firebaseReady';
import {
  validateFaqInput,
  type FaqMutationInput,
} from '../utils/faqValidation';
import {
  isVerifiedDesignatedAdmin,
  resolveEffectiveUserRole,
} from '../utils/adminAuth';
import {
  executeWithDocumentTypeRulesTolerance,
  FIRESTORE_PAGE_TEXT_CHAR_LIMIT,
  hasCorruptedBanglaEncoding,
  isFirestorePermissionDeniedError,
  isValidLegalDocumentType,
  truncateTextSafelyForFirestoreParent,
  validateLegalSectionSaveInput,
  type LegalSectionSaveInput,
} from '../utils/legalDocumentParser';
import {
  buildInitialUserProfilePayload,
  computeMissingProfileBackfill,
  mergeProfileWithBackfill,
  peekPendingRegistration,
} from '../utils/userProfileSync';
import {
  buildDesiredChunksForSection,
  planChunkSyncOperations,
  resolveSafeChunkVerificationStatus,
  type ExistingLegalChunkSnapshot,
} from '../utils/legalChunkSync';
import { resolveCanonicalChapterMetadata } from '../utils/chapterMetadata';
import {
  chunkOperationsForFirestoreBatches,
  estimateCandidateRecordBytes,
  RULE_CANDIDATE_FIRESTORE_BATCH_SIZE,
  RULE_CANDIDATE_MAX_RECORD_BYTES,
  type CandidateSourceRevertInfo,
  type CandidateStagingPlan,
  type StagedCandidateDraft,
} from '../utils/ruleCandidateStaging';
import {
  normalizeStoredUserRole,
  sortLawyerDeskQueue,
  sortLetterVerificationsForUser,
  validateLawyerReviewInput,
  validateLetterVerificationInput,
  type SubmitLetterVerificationInput,
} from '../utils/lawyerDesk';

function formatTimestamp(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString().slice(0, 10);
  }
  if (typeof ts === 'string') {
    return ts.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function formatDateTime(ts: unknown): string {
  if (ts instanceof Timestamp) {
    const d = ts.toDate();
    return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
  }
  if (typeof ts === 'string') {
    return ts;
  }
  return new Date().toISOString().slice(0, 16).replace('T', ' ');
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

const profileLockByUid = new Map<string, Promise<UserProfile>>();

async function ensureUserProfileInternal(
  firebaseUser: User,
  options?: { displayName?: string; occupation?: string }
): Promise<UserProfile> {
  const path = `${FIRESTORE_COLLECTIONS.users}/${firebaseUser.uid}`;
  const userRef = doc(db, FIRESTORE_COLLECTIONS.users, firebaseUser.uid);
  const pending = peekPendingRegistration(firebaseUser.email);

  try {
    const isDesignatedAdmin = isVerifiedDesignatedAdmin(
      firebaseUser.email,
      firebaseUser.emailVerified
    );
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      const storedRole = normalizeStoredUserRole(data.role);

      const backfill = computeMissingProfileBackfill({
        existingData: data,
        incomingDisplayName:
          options?.displayName ??
          firebaseUser.displayName ??
          pending?.displayName,
        incomingOccupation: options?.occupation ?? pending?.occupation,
      });

      const updateFields: Record<string, unknown> = {};
      if (isDesignatedAdmin && data.role !== 'admin') {
        updateFields.role = 'admin';
      }
      if (backfill.displayName) {
        updateFields.displayName = backfill.displayName;
      }
      if (backfill.occupation) {
        updateFields.occupation = backfill.occupation;
      }

      if (Object.keys(updateFields).length > 0) {
        updateFields.updatedAt = serverTimestamp();
        await updateDoc(userRef, updateFields);
      }

      const resolvedRole = resolveEffectiveUserRole({
        email: firebaseUser.email,
        emailVerified: firebaseUser.emailVerified,
        storedRole:
          updateFields.role === 'admin' ? 'admin' : storedRole,
      });

      const baseProfile: UserProfile = {
        uid: String(data.uid ?? firebaseUser.uid),
        email: String(data.email ?? firebaseUser.email ?? ''),
        displayName: data.displayName ? String(data.displayName) : undefined,
        occupation: data.occupation ? String(data.occupation) : undefined,
        role: resolvedRole,
        createdAt: formatTimestamp(data.createdAt),
        updatedAt: formatTimestamp(data.updatedAt),
      };

      return mergeProfileWithBackfill(baseProfile, backfill);
    }

    const initialPayload = buildInitialUserProfilePayload({
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      authDisplayName: firebaseUser.displayName,
      optionDisplayName: options?.displayName,
      optionOccupation: options?.occupation,
      pendingData: pending,
      isDesignatedAdmin,
    });

    await setDoc(userRef, {
      ...initialPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: initialPayload.uid,
      email: initialPayload.email,
      displayName: initialPayload.displayName,
      occupation: initialPayload.occupation,
      role: initialPayload.role,
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureUserProfile(
  firebaseUser: User,
  options?: { displayName?: string; occupation?: string }
): Promise<UserProfile> {
  const prev = profileLockByUid.get(firebaseUser.uid);
  const nextPromise = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(
    () => ensureUserProfileInternal(firebaseUser, options)
  );
  profileLockByUid.set(firebaseUser.uid, nextPromise);
  try {
    return await nextPromise;
  } finally {
    if (profileLockByUid.get(firebaseUser.uid) === nextPromise) {
      profileLockByUid.delete(firebaseUser.uid);
    }
  }
}

export async function updateOwnUserProfile(params: {
  displayName?: string;
  occupation?: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in required to update your profile.');
  }

  const path = `${FIRESTORE_COLLECTIONS.users}/${currentUser.uid}`;
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof params.displayName === 'string') {
    const trimmed = params.displayName.trim().slice(0, 120);
    if (trimmed) {
      updates.displayName = trimmed;
    }
  }
  if (typeof params.occupation === 'string') {
    updates.occupation = params.occupation.trim().slice(0, 100);
  }

  try {
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.users, currentUser.uid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapFaqDoc(
  id: string,
  data: Record<string, unknown>
): FaqItem {
  return {
    id,
    category: data.category as FaqItem['category'],
    questionEn: String(data.questionEn ?? ''),
    questionBn: String(data.questionBn ?? ''),
    answerEn: String(data.answerEn ?? ''),
    answerBn: String(data.answerBn ?? ''),
    legalReference: String(data.legalReference ?? ''),
    published: Boolean(data.published ?? false),
    createdBy: data.createdBy ? String(data.createdBy) : undefined,
    updatedAt: formatTimestamp(data.updatedAt),
    isDemo: Boolean(data.isDemo ?? false),
  };
}

export function subscribePublishedFaqs(
  onData: (faqs: FaqItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.faqs),
    where('published', '==', true)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapFaqDoc(d.id, d.data()));
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, FIRESTORE_COLLECTIONS.faqs);
      }
    }
  );
}

export function subscribeAllFaqsForAdmin(
  onData: (faqs: FaqItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.faqs),
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapFaqDoc(d.id, d.data()));
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, FIRESTORE_COLLECTIONS.faqs);
      }
    }
  );
}

function mapLabourSectionDoc(
  id: string,
  data: Record<string, unknown>
): ActSection {
  const chapterId = String(data.chapterId ?? 'ch-01');
  const rawStatus = data.status;
  const status: ActSection['status'] =
    rawStatus === 'published' ||
    rawStatus === 'verified' ||
    rawStatus === 'demonstration' ||
    rawStatus === 'draft'
      ? rawStatus
      : 'demonstration';

  const rawVerStatus = data.verificationStatus;
  const verificationStatus: LegalVerificationStatus | undefined =
    rawVerStatus === 'Uploaded' ||
    rawVerStatus === 'Text Extracted' ||
    rawVerStatus === 'Pending Verification' ||
    rawVerStatus === 'Verified' ||
    rawVerStatus === 'Published'
      ? rawVerStatus
      : undefined;

  const contentEnglish =
    typeof data.contentEnglish === 'string'
      ? data.contentEnglish
      : String(data.bodyEn ?? '');
  const contentBangla =
    typeof data.contentBangla === 'string'
      ? data.contentBangla
      : String(data.bodyBn ?? '');

  return {
    id,
    chapterId,
    actName: data.actName ? String(data.actName) : undefined,
    chapterNumber: data.chapterNumber ? String(data.chapterNumber) : undefined,
    chapterTitle: data.chapterTitle ? String(data.chapterTitle) : undefined,
    sectionNumber: String(data.sectionNumber ?? ''),
    sectionTitle: data.sectionTitle ? String(data.sectionTitle) : undefined,
    titleEn: String(data.titleEn ?? data.sectionTitle ?? ''),
    titleBn: String(data.titleBn ?? data.sectionTitle ?? ''),
    bodyEn: String(data.bodyEn ?? contentEnglish),
    bodyBn: String(data.bodyBn ?? contentBangla),
    contentEnglish,
    contentBangla,
    keywords: Array.isArray(data.keywords)
      ? data.keywords.map(String).slice(0, 20)
      : [],
    sourceDocumentId: data.sourceDocumentId
      ? String(data.sourceDocumentId)
      : undefined,
    sourcePage:
      typeof data.sourcePage === 'number' ? data.sourcePage : undefined,
    verificationStatus,
    status,
    isDemo: Boolean(data.isDemo ?? false),
  };
}

export function subscribePublicLabourSections(
  onData: (chapters: ActChapter[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.labourSections),
    where('verificationStatus', '==', 'Published')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const chapterMap = new Map<string, ActChapter>();

      for (const d of snapshot.docs) {
        const data = d.data();
        const section = mapLabourSectionDoc(d.id, data);
        if (section.verificationStatus !== 'Published') {
          continue;
        }
        const chapterId = section.chapterId;

        if (!chapterMap.has(chapterId)) {
          chapterMap.set(chapterId, {
            id: chapterId,
            actName: data.actName ? String(data.actName) : undefined,
            chapterNumber: String(data.chapterNumber ?? ''),
            titleEn: String(data.chapterTitleEn ?? data.chapterTitle ?? ''),
            titleBn: String(data.chapterTitleBn ?? data.chapterTitle ?? ''),
            summaryEn: String(data.chapterSummaryEn ?? ''),
            summaryBn: String(data.chapterSummaryBn ?? ''),
            sections: [],
            isDemo: section.isDemo,
          });
        }

        const existingChapter = chapterMap.get(chapterId)!;
        existingChapter.sections.push(section);
        if (!section.isDemo) {
          existingChapter.isDemo = false;
        }
      }

      const chapters = Array.from(chapterMap.values()).sort((a, b) =>
        a.id.localeCompare(b.id)
      );
      onData(chapters);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.labourSections
        );
      }
    }
  );
}

export function subscribeLegalDocumentsForAdmin(
  onData: (docs: LegalDocumentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.legalDocuments),
    (snapshot) => {
      const items: LegalDocumentRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ver = data.verificationStatus;
        const verificationStatus: LegalVerificationStatus =
          ver === 'Uploaded' ||
          ver === 'Text Extracted' ||
          ver === 'Pending Verification' ||
          ver === 'Verified' ||
          ver === 'Published'
            ? ver
            : 'Uploaded';

        const rawPageExtractions = Array.isArray(data.pageExtractions)
          ? data.pageExtractions
          : [];
        const pageExtractions: PageExtractionSummary[] | undefined =
          rawPageExtractions.length > 0
            ? rawPageExtractions
                .filter(
                  (entry): entry is Record<string, unknown> =>
                    Boolean(entry) && typeof entry === 'object'
                )
                .map((entry, idx) => {
                  const method: PageExtractionMethod =
                    entry.extractionMethod === 'OCR' ||
                    entry.extractionMethod === 'Manual Correction'
                      ? entry.extractionMethod
                      : 'Native PDF Text';
                  const summary: PageExtractionSummary = {
                    pageNumber:
                      typeof entry.pageNumber === 'number' && entry.pageNumber > 0
                        ? Math.round(entry.pageNumber)
                        : idx + 1,
                    extractionMethod: method,
                  };
                  if (typeof entry.ocrConfidence === 'number') {
                    summary.ocrConfidence = Math.max(
                      0,
                      Math.min(100, Math.round(entry.ocrConfidence))
                    );
                  }
                  if (typeof entry.rawOcrConfidence === 'number') {
                    summary.rawOcrConfidence = Math.max(
                      0,
                      Math.min(100, Math.round(entry.rawOcrConfidence))
                    );
                  }
                  if (
                    entry.ocrMode === 'ben_first' ||
                    entry.ocrMode === 'ben_eng' ||
                    entry.ocrMode === 'table_aware'
                  ) {
                    summary.ocrMode = entry.ocrMode as OcrProcessingMode;
                  }
                  if (typeof entry.dpi === 'number' && entry.dpi >= 72) {
                    summary.dpi = Math.round(entry.dpi);
                  }
                  if (typeof entry.hadCorruptedNativeText === 'boolean') {
                    summary.hadCorruptedNativeText =
                      entry.hadCorruptedNativeText;
                  }
                  if (typeof entry.uncertain === 'boolean') {
                    summary.uncertain = entry.uncertain;
                  }
                  if (typeof entry.suspiciousFlagCount === 'number') {
                    summary.suspiciousFlagCount = Math.max(
                      0,
                      Math.round(entry.suspiciousFlagCount)
                    );
                  }
                  if (typeof entry.uncertainReason === 'string' && entry.uncertainReason) {
                    summary.uncertainReason = entry.uncertainReason.slice(0, 300);
                  }
                  if (typeof entry.completenessWarning === 'string' && entry.completenessWarning) {
                    summary.completenessWarning = entry.completenessWarning.slice(0, 500);
                  }
                  if (typeof entry.textCoverageRatio === 'number') {
                    summary.textCoverageRatio = entry.textCoverageRatio;
                  }
                  if (
                    entry.verificationStatus === 'Verified' ||
                    entry.verificationStatus === 'Pending Verification'
                  ) {
                    summary.verificationStatus = entry.verificationStatus;
                  }
                  if (typeof entry.reviewedBy === 'string' && entry.reviewedBy) {
                    summary.reviewedBy = entry.reviewedBy.slice(0, 128);
                  }
                  if (typeof entry.reviewedAt === 'string' && entry.reviewedAt) {
                    summary.reviewedAt = entry.reviewedAt.slice(0, 60);
                  }
                  if (typeof entry.originalOcrText === 'string') {
                    summary.originalOcrText = entry.originalOcrText.slice(0, 16000);
                  }
                  if (typeof entry.editedText === 'string') {
                    summary.editedText = entry.editedText.slice(0, 16000);
                  }
                  if (
                    entry.visualVerificationState === 'directly_compared' ||
                    entry.visualVerificationState === 'persisted_metadata_only' ||
                    entry.visualVerificationState === 'not_visually_reviewed'
                  ) {
                    summary.visualVerificationState = entry.visualVerificationState;
                  }
                  if (typeof entry.reviewNotes === 'string') {
                    summary.reviewNotes = entry.reviewNotes.slice(0, 2000);
                  }
                  if (typeof entry.isMandatoryReview === 'boolean') {
                    summary.isMandatoryReview = entry.isMandatoryReview;
                  }
                  return summary;
                })
            : undefined;

        const rawAuditTrail = Array.isArray(data.auditTrail) ? data.auditTrail : [];
        const auditTrail = rawAuditTrail.length > 0
          ? rawAuditTrail
              .filter(
                (a): a is Record<string, unknown> =>
                  Boolean(a) && typeof a === 'object'
              )
              .map((a, aIdx) => ({
                id: String(a.id || `audit-${aIdx}`),
                documentId: String(a.documentId || d.id),
                pageNumber: Number(a.pageNumber) || 1,
                reviewerId: String(a.reviewerId || ''),
                reviewerEmail: String(a.reviewerEmail || ''),
                verificationStatus:
                  a.verificationStatus === 'Verified'
                    ? ('Verified' as LegalVerificationStatus)
                    : ('Pending Verification' as LegalVerificationStatus),
                visualVerificationState: (
                  a.visualVerificationState === 'directly_compared' ||
                  a.visualVerificationState === 'persisted_metadata_only'
                    ? a.visualVerificationState
                    : 'not_visually_reviewed'
                ) as VisualVerificationState,
                originalOcrText: String(a.originalOcrText || ''),
                editedText: String(a.editedText || ''),
                reviewNotes: a.reviewNotes ? String(a.reviewNotes) : undefined,
                timestamp: String(a.timestamp || ''),
              }))
          : undefined;

        const documentType = isValidLegalDocumentType(data.documentType)
          ? data.documentType
          : undefined;

        return {
          id: d.id,
          actName: String(data.actName ?? ''),
          ...(documentType ? { documentType } : {}),
          fileName: String(data.fileName ?? ''),
          fileSizeBytes: Number(data.fileSizeBytes ?? 0),
          mimeType: 'application/pdf',
          storageMode: 'firestore_only',
          pageStorageMode:
            data.pageStorageMode === 'subcollection_pages'
              ? 'subcollection_pages'
              : data.pageStorageMode === 'inline_preview'
              ? 'inline_preview'
              : undefined,
          persistedPageCount:
            typeof data.persistedPageCount === 'number'
              ? data.persistedPageCount
              : undefined,
          fileSha256: data.fileSha256 ? String(data.fileSha256) : undefined,
          storagePath: data.storagePath ? String(data.storagePath) : undefined,
          downloadUrl: data.downloadUrl ? String(data.downloadUrl) : undefined,
          pageCount: Number(data.pageCount ?? 1),
          extractedText: String(data.extractedText ?? ''),
          sourceLanguage:
            data.sourceLanguage === 'bn' || data.sourceLanguage === 'bilingual'
              ? data.sourceLanguage
              : 'en',
          detectedSectionCount: Number(data.detectedSectionCount ?? 0),
          ...(pageExtractions ? { pageExtractions } : {}),
          ...(auditTrail ? { auditTrail } : {}),
          verificationStatus,
          uploadedBy: String(data.uploadedBy ?? ''),
          verifiedBy: data.verifiedBy ? String(data.verifiedBy) : undefined,
          createdAt: formatDateTime(data.createdAt),
          updatedAt: formatDateTime(data.updatedAt),
        };
      });
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.legalDocuments
        );
      }
    }
  );
}

export function subscribeAllLabourSectionsForAdmin(
  onData: (sections: ActSection[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.labourSections),
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapLabourSectionDoc(d.id, d.data())
      );
      items.sort((a, b) => {
        const pDiff = (a.sourcePage ?? 0) - (b.sourcePage ?? 0);
        if (pDiff !== 0) return pDiff;
        return a.sectionNumber.localeCompare(b.sectionNumber);
      });
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.labourSections
        );
      }
    }
  );
}

export function subscribeAllUsers(
  onData: (items: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.users),
    (snapshot) => {
      const items: UserProfile[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          email: String(data.email ?? ''),
          displayName: data.displayName ? String(data.displayName) : undefined,
          occupation: data.occupation ? String(data.occupation) : undefined,
          role: normalizeStoredUserRole(data.role),
          createdAt: formatTimestamp(data.createdAt),
          updatedAt: formatTimestamp(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.users
        );
      }
    }
  );
}

export function subscribeLegalChunks(
  onData: (items: LegalChunkItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.legalChunks),
    (snapshot) => {
      const items: LegalChunkItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawVer = data.verificationStatus;
        const verificationStatus: LegalVerificationStatus | undefined =
          rawVer === 'Uploaded' ||
          rawVer === 'Text Extracted' ||
          rawVer === 'Pending Verification' ||
          rawVer === 'Verified' ||
          rawVer === 'Published'
            ? rawVer
            : undefined;
        return {
          id: d.id,
          sectionId: String(data.sectionId ?? ''),
          chapterNumber: String(data.chapterNumber ?? ''),
          sectionNumber: String(data.sectionNumber ?? ''),
          language: data.language === 'bn' ? 'bn' : 'en',
          content: String(data.content ?? ''),
          verificationStatus,
          embeddingStatus:
            data.embeddingStatus === 'indexed'
              ? 'indexed'
              : 'pending_vector_index',
          isDemo: Boolean(data.isDemo ?? false),
          createdAt: formatTimestamp(data.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.legalChunks
        );
      }
    }
  );
}

export function subscribeUserConversations(
  uid: string,
  onData: (items: ChatSessionSummary[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.aiConversations),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ChatSessionSummary[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          title: String(data.title ?? 'Workplace Rights Conversation'),
          language: data.language === 'bn' ? 'bn' : 'en',
          updatedAt: formatDateTime(data.updatedAt),
          messageCount: Number(data.messageCount ?? 0),
          messages: [],
          isPersisted: true,
        };
      });
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.aiConversations
        );
      }
    }
  );
}

export async function fetchConversationMessages(
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.aiMessages),
    where('ownerId', '==', uid),
    where('conversationId', '==', conversationId)
  );

  try {
    const snap = await getDocs(q);
    const mapped: Array<ChatMessage & { sortOrder: number }> = snap.docs.map(
      (d) => {
        const data = d.data();
        let structured: ThreeStageAiResponse | undefined;
        if (typeof data.structuredJson === 'string' && data.structuredJson) {
          try {
            structured = JSON.parse(
              data.structuredJson
            ) as ThreeStageAiResponse;
          } catch {
            structured = undefined;
          }
        }
        return {
          id: d.id,
          conversationId,
          role: data.role === 'assistant' ? 'assistant' : 'user',
          text: String(data.text ?? ''),
          language: data.language === 'bn' ? 'bn' : 'en',
          timestamp: formatDateTime(data.createdAt),
          structured,
          disclaimer: data.disclaimer ? String(data.disclaimer) : undefined,
          sortOrder:
            typeof data.sequence === 'number'
              ? data.sequence
              : data.createdAt instanceof Timestamp
              ? data.createdAt.toMillis()
              : 0,
        };
      }
    );
    mapped.sort((a, b) => a.sortOrder - b.sortOrder);
    return mapped.map(({ sortOrder: _s, ...msg }) => msg);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      FIRESTORE_COLLECTIONS.aiMessages
    );
  }
}

export async function saveAiTurnToFirestore(params: {
  conversationId: string;
  title: string;
  language: Language;
  previousMessageCount: number;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in required to save conversation history.');
  }

  const convId = sanitizeId(params.conversationId);
  const convRef = doc(db, FIRESTORE_COLLECTIONS.aiConversations, convId);
  const userMsgId = sanitizeId(params.userMessage.id || `msg-${Date.now()}-u`);
  const asstMsgId = sanitizeId(
    params.assistantMessage.id || `msg-${Date.now() + 1}-a`
  );

  const batch = writeBatch(db);
  if (params.previousMessageCount === 0) {
    batch.set(convRef, {
      ownerId: uid,
      title: params.title.trim().slice(0, 140) || 'Workplace Rights Conversation',
      language: params.language,
      messageCount: 2,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(convRef, {
      title: params.title.trim().slice(0, 140) || 'Workplace Rights Conversation',
      language: params.language,
      messageCount: params.previousMessageCount + 2,
      updatedAt: serverTimestamp(),
    });
  }

  const baseSeq = Date.now();
  batch.set(doc(db, FIRESTORE_COLLECTIONS.aiMessages, userMsgId), {
    ownerId: uid,
    conversationId: convId,
    role: 'user',
    language: params.language,
    text: params.userMessage.text.slice(0, 4000),
    sequence: baseSeq,
    createdAt: serverTimestamp(),
  });

  const rawStructured = params.assistantMessage.structured
    ? JSON.stringify(params.assistantMessage.structured)
    : '';
  const structuredJson =
    rawStructured && rawStructured.length >= 2
      ? rawStructured.slice(0, 32000)
      : undefined;

  const asstPayload: Record<string, unknown> = {
    ownerId: uid,
    conversationId: convId,
    role: 'assistant',
    language: params.language,
    text: params.assistantMessage.text.slice(0, 12000),
    sequence: baseSeq + 1,
    createdAt: serverTimestamp(),
  };

  if (structuredJson) {
    asstPayload.structuredJson = structuredJson;
  }
  if (params.assistantMessage.disclaimer?.trim()) {
    asstPayload.disclaimer = params.assistantMessage.disclaimer.trim().slice(0, 1200);
  }

  batch.set(doc(db, FIRESTORE_COLLECTIONS.aiMessages, asstMsgId), asstPayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${FIRESTORE_COLLECTIONS.aiConversations}/${convId}`
    );
  }
}

export async function deleteAiConversationInFirestore(
  conversationId: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in required to delete conversation history.');
  }

  const convId = sanitizeId(conversationId);
  const msgQuery = query(
    collection(db, FIRESTORE_COLLECTIONS.aiMessages),
    where('ownerId', '==', uid),
    where('conversationId', '==', convId)
  );

  try {
    const snap = await getDocs(msgQuery);
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, FIRESTORE_COLLECTIONS.aiConversations, convId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${FIRESTORE_COLLECTIONS.aiConversations}/${convId}`
    );
  }
}

export async function clearAllUserConversationsInFirestore(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in required to clear conversation history.');
  }

  try {
    const [convSnap, msgSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, FIRESTORE_COLLECTIONS.aiConversations),
          where('ownerId', '==', uid)
        )
      ),
      getDocs(
        query(
          collection(db, FIRESTORE_COLLECTIONS.aiMessages),
          where('ownerId', '==', uid)
        )
      ),
    ]);

    const allRefs = [...msgSnap.docs.map((d) => d.ref), ...convSnap.docs.map((d) => d.ref)];
    for (let i = 0; i < allRefs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of allRefs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      FIRESTORE_COLLECTIONS.aiConversations
    );
  }
}

async function requireVerifiedAdminUid(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required. Please sign in as an Administrator.');
  }
  if (!currentUser.emailVerified) {
    throw new Error(
      'Email verification is required before performing Administrator FAQ actions.'
    );
  }

  // Refresh token and verify admin authorization from verified email or Firestore user record
  await currentUser.getIdToken();

  if (
    isVerifiedDesignatedAdmin(currentUser.email, currentUser.emailVerified)
  ) {
    return currentUser.uid;
  }

  const userSnap = await getDoc(
    doc(db, FIRESTORE_COLLECTIONS.users, currentUser.uid)
  );
  if (!userSnap.exists() || userSnap.data()?.role !== 'admin') {
    throw new Error(
      'Authorization denied: Only verified Administrators can manage Firestore records.'
    );
  }

  return currentUser.uid;
}

export async function createFaqInFirestore(
  faq: FaqMutationInput
): Promise<string> {
  const uid = await requireVerifiedAdminUid();
  const validation = validateFaqInput(faq);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const faqId = sanitizeId(`faq-${Date.now()}`);
  const path = `${FIRESTORE_COLLECTIONS.faqs}/${faqId}`;

  try {
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.faqs, faqId), {
      category: validation.data.category,
      questionEn: validation.data.questionEn,
      questionBn: validation.data.questionBn,
      answerEn: validation.data.answerEn,
      answerBn: validation.data.answerBn,
      legalReference: validation.data.legalReference,
      published: validation.data.published,
      isDemo: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return faqId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFaqInFirestore(
  faqId: string,
  faq: FaqMutationInput
): Promise<void> {
  await requireVerifiedAdminUid();
  const validation = validateFaqInput(faq);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = `${FIRESTORE_COLLECTIONS.faqs}/${faqId}`;
  try {
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.faqs, faqId), {
      category: validation.data.category,
      questionEn: validation.data.questionEn,
      questionBn: validation.data.questionBn,
      answerEn: validation.data.answerEn,
      answerBn: validation.data.answerBn,
      legalReference: validation.data.legalReference,
      published: validation.data.published,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setFaqPublishedInFirestore(
  faqId: string,
  published: boolean
): Promise<void> {
  await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.faqs}/${faqId}`;
  try {
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.faqs, faqId), {
      published: Boolean(published),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFaqInFirestore(faqId: string): Promise<void> {
  await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.faqs}/${faqId}`;
  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.faqs, faqId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeAuditTrailForFirestore(
  items?: PageReviewAuditEntry[]
): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(items) || items.length === 0) {
    return undefined;
  }
  return items.slice(0, 500).map((entry, idx) => ({
    id: String(entry.id || `audit-${Date.now()}-${idx}`).slice(0, 128),
    documentId: String(entry.documentId || '').slice(0, 128),
    pageNumber: Math.max(1, Math.round(Number(entry.pageNumber) || 1)),
    reviewerId: String(entry.reviewerId || '').slice(0, 128),
    reviewerEmail: String(entry.reviewerEmail || '').slice(0, 254),
    verificationStatus:
      entry.verificationStatus === 'Verified'
        ? 'Verified'
        : 'Pending Verification',
    visualVerificationState:
      entry.visualVerificationState === 'directly_compared' ||
      entry.visualVerificationState === 'persisted_metadata_only'
        ? entry.visualVerificationState
        : 'not_visually_reviewed',
    originalOcrText: String(entry.originalOcrText || '').slice(0, 16000),
    editedText: String(entry.editedText || '').slice(0, 16000),
    ...(entry.reviewNotes ? { reviewNotes: String(entry.reviewNotes).slice(0, 2000) } : {}),
    timestamp: String(entry.timestamp || new Date().toISOString()).slice(0, 60),
  }));
}

function sanitizePageExtractionsForFirestore(
  items?: PageExtractionSummary[]
): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(items) || items.length === 0) {
    return undefined;
  }
  return items.slice(0, 500).map((entry, idx) => {
    const clean: Record<string, unknown> = {
      pageNumber:
        typeof entry.pageNumber === 'number' && entry.pageNumber > 0
          ? Math.round(entry.pageNumber)
          : idx + 1,
      extractionMethod:
        entry.extractionMethod === 'OCR' ||
        entry.extractionMethod === 'Manual Correction'
          ? entry.extractionMethod
          : 'Native PDF Text',
    };
    if (
      typeof entry.ocrConfidence === 'number' &&
      Number.isFinite(entry.ocrConfidence)
    ) {
      clean.ocrConfidence = Math.max(
        0,
        Math.min(100, Math.round(entry.ocrConfidence))
      );
    }
    if (
      typeof entry.rawOcrConfidence === 'number' &&
      Number.isFinite(entry.rawOcrConfidence)
    ) {
      clean.rawOcrConfidence = Math.max(
        0,
        Math.min(100, Math.round(entry.rawOcrConfidence))
      );
    }
    if (
      entry.ocrMode === 'ben_first' ||
      entry.ocrMode === 'ben_eng' ||
      entry.ocrMode === 'table_aware'
    ) {
      clean.ocrMode = entry.ocrMode;
    }
    if (
      typeof entry.dpi === 'number' &&
      Number.isFinite(entry.dpi) &&
      entry.dpi >= 72 &&
      entry.dpi <= 600
    ) {
      clean.dpi = Math.round(entry.dpi);
    }
    if (typeof entry.hadCorruptedNativeText === 'boolean') {
      clean.hadCorruptedNativeText = entry.hadCorruptedNativeText;
    }
    if (typeof entry.uncertain === 'boolean') {
      clean.uncertain = entry.uncertain;
    }
    if (
      typeof entry.suspiciousFlagCount === 'number' &&
      Number.isFinite(entry.suspiciousFlagCount)
    ) {
      clean.suspiciousFlagCount = Math.max(
        0,
        Math.min(50, Math.round(entry.suspiciousFlagCount))
      );
    }
    if (
      typeof entry.uncertainReason === 'string' &&
      entry.uncertainReason.trim()
    ) {
      clean.uncertainReason = entry.uncertainReason.trim().slice(0, 300);
    }
    if (
      typeof entry.completenessWarning === 'string' &&
      entry.completenessWarning.trim()
    ) {
      clean.completenessWarning = entry.completenessWarning.trim().slice(0, 500);
    }
    if (
      typeof entry.textCoverageRatio === 'number' &&
      Number.isFinite(entry.textCoverageRatio)
    ) {
      clean.textCoverageRatio = Number(entry.textCoverageRatio.toFixed(3));
    }
    if (
      entry.verificationStatus === 'Verified' ||
      entry.verificationStatus === 'Pending Verification'
    ) {
      clean.verificationStatus = entry.verificationStatus;
    }
    if (typeof entry.reviewedBy === 'string' && entry.reviewedBy.trim()) {
      clean.reviewedBy = entry.reviewedBy.trim().slice(0, 128);
    }
    if (typeof entry.reviewedAt === 'string' && entry.reviewedAt.trim()) {
      clean.reviewedAt = entry.reviewedAt.trim().slice(0, 60);
    }
    if (typeof entry.originalOcrText === 'string') {
      clean.originalOcrText = entry.originalOcrText.slice(0, 16000);
    }
    if (typeof entry.editedText === 'string') {
      clean.editedText = entry.editedText.slice(0, 16000);
    }
    if (
      entry.visualVerificationState === 'directly_compared' ||
      entry.visualVerificationState === 'persisted_metadata_only' ||
      entry.visualVerificationState === 'not_visually_reviewed'
    ) {
      clean.visualVerificationState = entry.visualVerificationState;
    }
    if (typeof entry.reviewNotes === 'string' && entry.reviewNotes.trim()) {
      clean.reviewNotes = entry.reviewNotes.trim().slice(0, 2000);
    }
    if (typeof entry.isMandatoryReview === 'boolean') {
      clean.isMandatoryReview = entry.isMandatoryReview;
    }
    return clean;
  });
}

function buildSanitizedSubcollectionPageFields(params: {
  documentId: string;
  page: ExtractedPdfPage;
  defaultVerificationStatus: LegalVerificationStatus;
  preservedOriginalOcrText?: string;
}): Record<string, unknown> {
  const pageNumber = Math.max(1, Math.min(2000, Math.round(params.page.pageNumber || 1)));
  const method: PageExtractionMethod =
    params.page.extractionMethod === 'OCR' ||
    params.page.extractionMethod === 'Manual Correction'
      ? params.page.extractionMethod
      : 'Native PDF Text';

  const verificationStatus: LegalVerificationStatus =
    params.page.verificationStatus === 'Uploaded' ||
    params.page.verificationStatus === 'Text Extracted' ||
    params.page.verificationStatus === 'Pending Verification' ||
    params.page.verificationStatus === 'Verified' ||
    params.page.verificationStatus === 'Published'
      ? params.page.verificationStatus
      : params.defaultVerificationStatus;

  const fields: Record<string, unknown> = {
    documentId: params.documentId,
    pageNumber,
    text: String(params.page.text ?? '').slice(0, FIRESTORE_PAGE_TEXT_CHAR_LIMIT),
    extractionMethod: method,
    verificationStatus,
  };

  if (
    typeof params.page.ocrConfidence === 'number' &&
    Number.isFinite(params.page.ocrConfidence)
  ) {
    fields.ocrConfidence = Math.max(0, Math.min(100, Math.round(params.page.ocrConfidence)));
  }
  if (
    typeof params.page.rawOcrConfidence === 'number' &&
    Number.isFinite(params.page.rawOcrConfidence)
  ) {
    fields.rawOcrConfidence = Math.max(0, Math.min(100, Math.round(params.page.rawOcrConfidence)));
  }
  if (
    params.page.ocrMode === 'ben_first' ||
    params.page.ocrMode === 'ben_eng' ||
    params.page.ocrMode === 'table_aware'
  ) {
    fields.ocrMode = params.page.ocrMode;
  }
  if (
    typeof params.page.dpi === 'number' &&
    Number.isFinite(params.page.dpi) &&
    params.page.dpi >= 72 &&
    params.page.dpi <= 600
  ) {
    fields.dpi = Math.round(params.page.dpi);
  }
  if (typeof params.page.hadCorruptedNativeText === 'boolean') {
    fields.hadCorruptedNativeText = params.page.hadCorruptedNativeText;
  }
  if (typeof params.page.uncertain === 'boolean') {
    fields.uncertain = params.page.uncertain;
  }
  if (Array.isArray(params.page.suspiciousFlags) && params.page.suspiciousFlags.length > 0) {
    fields.suspiciousFlagCount = Math.max(0, Math.min(50, params.page.suspiciousFlags.length));
  }
  if (typeof params.page.uncertainReason === 'string' && params.page.uncertainReason.trim()) {
    fields.uncertainReason = params.page.uncertainReason.trim().slice(0, 300);
  }
  if (
    typeof params.page.completenessWarning === 'string' &&
    params.page.completenessWarning.trim()
  ) {
    fields.completenessWarning = params.page.completenessWarning.trim().slice(0, 500);
  }
  if (
    typeof params.page.textCoverageRatio === 'number' &&
    Number.isFinite(params.page.textCoverageRatio)
  ) {
    fields.textCoverageRatio = Number(params.page.textCoverageRatio.toFixed(3));
  }
  if (typeof params.page.reviewedBy === 'string' && params.page.reviewedBy.trim()) {
    fields.reviewedBy = params.page.reviewedBy.trim().slice(0, 128);
  }
  if (typeof params.page.reviewedAt === 'string' && params.page.reviewedAt.trim()) {
    fields.reviewedAt = params.page.reviewedAt.trim().slice(0, 60);
  }
  const origOcr =
    params.preservedOriginalOcrText !== undefined
      ? params.preservedOriginalOcrText
      : params.page.originalOcrText;
  if (typeof origOcr === 'string') {
    fields.originalOcrText = origOcr.slice(0, FIRESTORE_PAGE_TEXT_CHAR_LIMIT);
  }
  if (typeof params.page.editedText === 'string') {
    fields.editedText = params.page.editedText.slice(0, FIRESTORE_PAGE_TEXT_CHAR_LIMIT);
  }
  if (
    params.page.visualVerificationState === 'directly_compared' ||
    params.page.visualVerificationState === 'persisted_metadata_only' ||
    params.page.visualVerificationState === 'not_visually_reviewed'
  ) {
    fields.visualVerificationState = params.page.visualVerificationState;
  }
  if (typeof params.page.reviewNotes === 'string' && params.page.reviewNotes.trim()) {
    fields.reviewNotes = params.page.reviewNotes.trim().slice(0, 2000);
  }
  if (typeof params.page.isMandatoryReview === 'boolean') {
    fields.isMandatoryReview = params.page.isMandatoryReview;
  }
  return fields;
}

export async function saveLegalDocumentPagesToFirestore(params: {
  documentId: string;
  pages: ExtractedPdfPage[];
  defaultVerificationStatus?: LegalVerificationStatus;
  preserveExistingOriginalOcr?: boolean;
  overwriteOnlyEmptyPages?: boolean;
  updateParentStorageMeta?: boolean;
}): Promise<{
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  totalPersistedPages: number;
}> {
  const uid = await requireVerifiedAdminUid();
  const safeDocId = sanitizeId(params.documentId);
  const pagesColRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'pages'
  );
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}/pages`;
  const defaultStatus = params.defaultVerificationStatus ?? 'Pending Verification';
  const preserveOrig = params.preserveExistingOriginalOcr !== false;
  const overwriteOnlyEmpty = params.overwriteOnlyEmptyPages === true;

  try {
    const existingSnap = await getDocs(pagesColRef);
    const existingById = new Map<string, Record<string, unknown>>();
    for (const d of existingSnap.docs) {
      existingById.set(d.id, d.data());
    }

    const operations: Array<{
      kind: 'create' | 'update';
      pageId: string;
      payload: Record<string, unknown>;
    }> = [];
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const persistedPageIds = new Set<string>(existingById.keys());

    for (const page of params.pages) {
      if (!page || typeof page.pageNumber !== 'number' || page.pageNumber < 1) {
        continue;
      }
      const pageNum = Math.min(2000, Math.round(page.pageNumber));
      const pageId = sanitizeId(`page-${pageNum}`);
      const existingData = existingById.get(pageId);

      if (existingData) {
        if (
          overwriteOnlyEmpty &&
          typeof existingData.text === 'string' &&
          existingData.text.trim().length > 0
        ) {
          skippedCount += 1;
          continue;
        }
        const preservedOrigText =
          preserveOrig &&
          typeof existingData.originalOcrText === 'string' &&
          existingData.originalOcrText.length > 0
            ? existingData.originalOcrText
            : undefined;

        const fields = buildSanitizedSubcollectionPageFields({
          documentId: safeDocId,
          page,
          defaultVerificationStatus: defaultStatus,
          preservedOriginalOcrText: preservedOrigText,
        });

        const updatePayload: Record<string, unknown> = {
          ...fields,
          documentId: existingData.documentId ?? safeDocId,
          createdBy: existingData.createdBy ?? uid,
          createdAt: existingData.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if ('reviewedBy' in existingData && !fields.reviewedBy) {
          updatePayload.reviewedBy = deleteField();
        }
        if ('reviewedAt' in existingData && !fields.reviewedAt) {
          updatePayload.reviewedAt = deleteField();
        }
        if ('reviewNotes' in existingData && !fields.reviewNotes) {
          updatePayload.reviewNotes = deleteField();
        }

        operations.push({
          kind: 'update',
          pageId,
          payload: updatePayload,
        });
        updatedCount += 1;
        persistedPageIds.add(pageId);
      } else {
        const fields = buildSanitizedSubcollectionPageFields({
          documentId: safeDocId,
          page,
          defaultVerificationStatus: defaultStatus,
        });
        operations.push({
          kind: 'create',
          pageId,
          payload: {
            ...fields,
            documentId: safeDocId,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        createdCount += 1;
        persistedPageIds.add(pageId);
      }
    }

    const BATCH_LIMIT = 300;
    for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
      const slice = operations.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const op of slice) {
        const pageRef = doc(pagesColRef, op.pageId);
        if (op.kind === 'create') {
          batch.set(pageRef, op.payload);
        } else {
          batch.update(pageRef, op.payload);
        }
      }
      await batch.commit();
    }

    const totalPersistedPages = persistedPageIds.size;
    if (params.updateParentStorageMeta) {
      await updateDoc(doc(db, FIRESTORE_COLLECTIONS.legalDocuments, safeDocId), {
        pageStorageMode: 'subcollection_pages',
        persistedPageCount: Math.min(2000, totalPersistedPages),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      createdCount,
      updatedCount,
      skippedCount,
      totalPersistedPages,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapSubcollectionPageDoc(
  id: string,
  data: Record<string, unknown>
): LegalDocumentPageRecord {
  const method: PageExtractionMethod =
    data.extractionMethod === 'OCR' ||
    data.extractionMethod === 'Manual Correction'
      ? data.extractionMethod
      : 'Native PDF Text';
  const ver = data.verificationStatus;
  const verificationStatus: LegalVerificationStatus =
    ver === 'Uploaded' ||
    ver === 'Text Extracted' ||
    ver === 'Pending Verification' ||
    ver === 'Verified' ||
    ver === 'Published'
      ? ver
      : 'Pending Verification';

  return {
    id,
    documentId: String(data.documentId ?? ''),
    pageNumber: Number(data.pageNumber ?? 1),
    text: String(data.text ?? ''),
    extractionMethod: method,
    ocrConfidence:
      typeof data.ocrConfidence === 'number' ? data.ocrConfidence : undefined,
    rawOcrConfidence:
      typeof data.rawOcrConfidence === 'number'
        ? data.rawOcrConfidence
        : undefined,
    ocrMode:
      data.ocrMode === 'ben_first' ||
      data.ocrMode === 'ben_eng' ||
      data.ocrMode === 'table_aware'
        ? (data.ocrMode as OcrProcessingMode)
        : undefined,
    dpi: typeof data.dpi === 'number' ? data.dpi : undefined,
    hadCorruptedNativeText:
      typeof data.hadCorruptedNativeText === 'boolean'
        ? data.hadCorruptedNativeText
        : undefined,
    uncertain:
      typeof data.uncertain === 'boolean' ? data.uncertain : undefined,
    suspiciousFlagCount:
      typeof data.suspiciousFlagCount === 'number'
        ? data.suspiciousFlagCount
        : undefined,
    uncertainReason: data.uncertainReason
      ? String(data.uncertainReason)
      : undefined,
    completenessWarning: data.completenessWarning
      ? String(data.completenessWarning)
      : undefined,
    textCoverageRatio:
      typeof data.textCoverageRatio === 'number'
        ? data.textCoverageRatio
        : undefined,
    verificationStatus,
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
    reviewedAt: data.reviewedAt ? String(data.reviewedAt) : undefined,
    originalOcrText:
      typeof data.originalOcrText === 'string' ? data.originalOcrText : undefined,
    editedText:
      typeof data.editedText === 'string' ? data.editedText : undefined,
    visualVerificationState:
      data.visualVerificationState === 'directly_compared' ||
      data.visualVerificationState === 'persisted_metadata_only' ||
      data.visualVerificationState === 'not_visually_reviewed'
        ? (data.visualVerificationState as VisualVerificationState)
        : undefined,
    reviewNotes: data.reviewNotes ? String(data.reviewNotes) : undefined,
    isMandatoryReview:
      typeof data.isMandatoryReview === 'boolean'
        ? data.isMandatoryReview
        : undefined,
    createdBy: String(data.createdBy ?? ''),
    createdAt: formatDateTime(data.createdAt),
    updatedAt: formatDateTime(data.updatedAt),
  };
}

export async function fetchLegalDocumentPagesPaginated(params: {
  documentId: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot;
}): Promise<{
  pages: LegalDocumentPageRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const safeDocId = sanitizeId(params.documentId);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 50));
  const pagesColRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'pages'
  );
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}/pages`;

  try {
    const q = params.cursor
      ? query(
          pagesColRef,
          orderBy('pageNumber', 'asc'),
          startAfter(params.cursor),
          limit(pageSize)
        )
      : query(pagesColRef, orderBy('pageNumber', 'asc'), limit(pageSize));

    const snap = await getDocs(q);
    const pages = snap.docs.map((d) => mapSubcollectionPageDoc(d.id, d.data()));
    const lastDoc =
      snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      pages,
      lastDoc,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllLegalDocumentPagesInChunks(
  documentId: string,
  pageSize = 50
): Promise<{ pages: ExtractedPdfPage[]; chunkCount: number }> {
  const collected: ExtractedPdfPage[] = [];
  let cursor: QueryDocumentSnapshot | undefined;
  let chunkCount = 0;

  while (chunkCount < 50) {
    const res = await fetchLegalDocumentPagesPaginated({
      documentId,
      pageSize,
      cursor,
    });
    chunkCount += 1;
    for (const p of res.pages) {
      collected.push({
        pageNumber: p.pageNumber,
        text: p.text,
        extractionMethod: p.extractionMethod,
        ocrConfidence: p.ocrConfidence,
        rawOcrConfidence: p.rawOcrConfidence,
        ocrMode: p.ocrMode,
        dpi: p.dpi,
        hadCorruptedNativeText: p.hadCorruptedNativeText,
        uncertain: p.uncertain,
        uncertainReason: p.uncertainReason,
        completenessWarning: p.completenessWarning,
        textCoverageRatio: p.textCoverageRatio,
        verificationStatus: p.verificationStatus,
        reviewedBy: p.reviewedBy,
        reviewedAt: p.reviewedAt,
        originalOcrText: p.originalOcrText,
        editedText: p.editedText,
        visualVerificationState: p.visualVerificationState,
        reviewNotes: p.reviewNotes,
        isMandatoryReview: p.isMandatoryReview,
      });
    }
    if (!res.hasMore || !res.lastDoc) {
      break;
    }
    cursor = res.lastDoc;
  }

  return { pages: collected, chunkCount };
}

export async function createLegalDocumentRecord(
  params: {
    documentId?: string;
    actName: string;
    documentType?: LegalDocumentType;
    fileName: string;
    fileSizeBytes: number;
    fileSha256?: string;
    storagePath?: string;
    downloadUrl?: string;
    pageCount: number;
    extractedText: string;
    sourceLanguage: 'en' | 'bn' | 'bilingual';
    detectedSectionCount: number;
    pageExtractions?: PageExtractionSummary[];
    pages?: ExtractedPdfPage[];
    auditTrail?: PageReviewAuditEntry[];
    verificationStatus: LegalVerificationStatus;
  },
  options?: {
    onDocumentTypeRulesFallback?: (warning: string) => void;
  }
): Promise<string> {
  const uid = await requireVerifiedAdminUid();
  const documentId = sanitizeId(params.documentId || `doc-${Date.now()}`);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${documentId}`;

  const safeActName = (params.actName ?? '').trim().slice(0, 200);
  if (safeActName.length < 2) {
    throw new Error('Document title must be 2–200 characters.');
  }
  const safeFileName = (params.fileName ?? '').trim().slice(0, 240) || 'document.pdf';
  const safeExtractedText = typeof params.extractedText === 'string' ? params.extractedText : '';
  const truncatedParent = truncateTextSafelyForFirestoreParent(safeExtractedText);
  const subcollectionPages = Array.isArray(params.pages)
    ? params.pages.filter((p) => p && typeof p.pageNumber === 'number' && p.pageNumber >= 1)
    : [];

  const payload: Record<string, unknown> = {
    actName: safeActName,
    ...(isValidLegalDocumentType(params.documentType)
      ? { documentType: params.documentType }
      : {}),
    fileName: safeFileName,
    fileSizeBytes: Math.max(1, Math.min(15728640, Math.round(params.fileSizeBytes || 1))),
    mimeType: 'application/pdf',
    storageMode: 'firestore_only',
    pageStorageMode:
      subcollectionPages.length > 0 ? 'subcollection_pages' : 'inline_preview',
    persistedPageCount:
      subcollectionPages.length > 0 ? subcollectionPages.length : 0,
    pageCount: Math.max(1, Math.min(2000, Math.round(params.pageCount || 1))),
    extractedText: truncatedParent.previewText,
    sourceLanguage: params.sourceLanguage,
    detectedSectionCount: Math.max(0, Math.min(500, Math.round(params.detectedSectionCount || 0))),
    verificationStatus: params.verificationStatus,
    uploadedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const sanitizedPages = sanitizePageExtractionsForFirestore(
    params.pageExtractions
  );
  if (sanitizedPages) {
    payload.pageExtractions = sanitizedPages;
  }

  const sanitizedAudit = sanitizeAuditTrailForFirestore(params.auditTrail);
  if (sanitizedAudit) {
    payload.auditTrail = sanitizedAudit;
  }

  if (params.fileSha256 && /^[a-f0-9]{64}$/i.test(params.fileSha256.trim())) {
    payload.fileSha256 = params.fileSha256.trim().toLowerCase();
  }
  if (params.storagePath?.trim()) {
    payload.storagePath = params.storagePath.trim().slice(0, 500);
  }
  if (params.downloadUrl?.trim()) {
    payload.downloadUrl = params.downloadUrl.trim().slice(0, 2000);
  }

  const parentRef = doc(db, FIRESTORE_COLLECTIONS.legalDocuments, documentId);
  const pagesColRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    documentId,
    'pages'
  );

  try {
    if (subcollectionPages.length === 0) {
      const { documentTypeFallbackUsed } =
        await executeWithDocumentTypeRulesTolerance({
          payload,
          writeFn: (effectivePayload) => setDoc(parentRef, effectivePayload),
        });
      if (documentTypeFallbackUsed) {
        options?.onDocumentTypeRulesFallback?.(
          'Document title and extracted text were saved to Firestore, but documentType could not be persisted because the updated firestore.rules are not yet deployed.'
        );
      }
      return documentId;
    }

    // Batch 0 commits parent doc + first up to 250 subcollection pages atomically
    // so existsAfter(/legal_documents/{documentId}) passes in firestore.rules
    const firstSlice = subcollectionPages.slice(0, 250);
    const { documentTypeFallbackUsed } =
      await executeWithDocumentTypeRulesTolerance({
        payload,
        writeFn: (effectivePayload) => {
          const batch0 = writeBatch(db);
          batch0.set(parentRef, effectivePayload);
          for (const page of firstSlice) {
            const pageNum = Math.min(2000, Math.round(page.pageNumber));
            const pageId = sanitizeId(`page-${pageNum}`);
            const fields = buildSanitizedSubcollectionPageFields({
              documentId,
              page,
              defaultVerificationStatus: params.verificationStatus,
            });
            batch0.set(doc(pagesColRef, pageId), {
              ...fields,
              documentId,
              createdBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          return batch0.commit();
        },
      });
    if (documentTypeFallbackUsed) {
      options?.onDocumentTypeRulesFallback?.(
        'Document title and pages were saved to Firestore, but documentType could not be persisted because the updated firestore.rules are not yet deployed.'
      );
    }

    // Remaining pages committed in <= 300-op batches
    const BATCH_LIMIT = 300;
    for (let i = 250; i < subcollectionPages.length; i += BATCH_LIMIT) {
      const slice = subcollectionPages.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const page of slice) {
        const pageNum = Math.min(2000, Math.round(page.pageNumber));
        const pageId = sanitizeId(`page-${pageNum}`);
        const fields = buildSanitizedSubcollectionPageFields({
          documentId,
          page,
          defaultVerificationStatus: params.verificationStatus,
        });
        batch.set(doc(pagesColRef, pageId), {
          ...fields,
          documentId,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    return documentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLegalDocumentRecord(
  documentId: string,
  updates: {
    actName?: string;
    documentType?: LegalDocumentType;
    pageCount?: number;
    extractedText?: string;
    sourceLanguage?: 'en' | 'bn' | 'bilingual';
    detectedSectionCount?: number;
    pageExtractions?: PageExtractionSummary[];
    pages?: ExtractedPdfPage[];
    auditTrail?: PageReviewAuditEntry[];
    verificationStatus?: LegalVerificationStatus;
  },
  options?: {
    onDocumentTypeRulesFallback?: (warning: string) => void;
  }
): Promise<void> {
  const uid = await requireVerifiedAdminUid();
  const safeDocId = sanitizeId(documentId);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}`;

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.actName === 'string') {
    const trimmed = updates.actName.trim().slice(0, 200);
    if (trimmed.length < 2) {
      throw new Error('Document title must be 2–200 characters.');
    }
    payload.actName = trimmed;
  }
  if (isValidLegalDocumentType(updates.documentType)) {
    payload.documentType = updates.documentType;
  }
  if (typeof updates.pageCount === 'number') {
    payload.pageCount = Math.max(1, Math.min(2000, Math.round(updates.pageCount)));
  }
  if (typeof updates.extractedText === 'string') {
    const truncated = truncateTextSafelyForFirestoreParent(updates.extractedText);
    payload.extractedText = truncated.previewText;
  }
  if (updates.sourceLanguage) {
    payload.sourceLanguage = updates.sourceLanguage;
  }
  if (typeof updates.detectedSectionCount === 'number') {
    payload.detectedSectionCount = Math.max(
      0,
      Math.min(500, Math.round(updates.detectedSectionCount))
    );
  }
  const sanitizedPages = sanitizePageExtractionsForFirestore(
    updates.pageExtractions
  );
  if (sanitizedPages) {
    payload.pageExtractions = sanitizedPages;
  }
  const sanitizedAudit = sanitizeAuditTrailForFirestore(updates.auditTrail);
  if (sanitizedAudit) {
    payload.auditTrail = sanitizedAudit;
  }
  if (updates.verificationStatus) {
    payload.verificationStatus = updates.verificationStatus;
    if (
      updates.verificationStatus === 'Verified' ||
      updates.verificationStatus === 'Published'
    ) {
      payload.verifiedBy = uid;
    }
  }
  if (Array.isArray(updates.pages) && updates.pages.length > 0) {
    payload.pageStorageMode = 'subcollection_pages';
    payload.persistedPageCount = Math.min(2000, updates.pages.length);
  }

  try {
    const { documentTypeFallbackUsed } =
      await executeWithDocumentTypeRulesTolerance({
        payload,
        writeFn: (effectivePayload) =>
          updateDoc(
            doc(db, FIRESTORE_COLLECTIONS.legalDocuments, safeDocId),
            effectivePayload
          ),
      });
    if (documentTypeFallbackUsed) {
      options?.onDocumentTypeRulesFallback?.(
        'Document title was saved to Firestore, but documentType could not be persisted because the updated firestore.rules are not yet deployed.'
      );
    }

    if (Array.isArray(updates.pages) && updates.pages.length > 0) {
      await saveLegalDocumentPagesToFirestore({
        documentId: safeDocId,
        pages: updates.pages,
        defaultVerificationStatus:
          updates.verificationStatus ?? 'Pending Verification',
        preserveExistingOriginalOcr: true,
        overwriteOnlyEmptyPages: false,
        updateParentStorageMeta: false,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLegalDocumentRecord(
  documentId: string
): Promise<void> {
  await requireVerifiedAdminUid();
  const safeDocId = sanitizeId(documentId);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}`;
  const pagesColRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'pages'
  );
  const candidatesColRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'rule_candidates'
  );

  try {
    // Delete parent first so rule_candidates delete rule allows removing any Verified candidates belonging to the deleted doc
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.legalDocuments, safeDocId));

    const [pagesSnap, candidatesSnap] = await Promise.all([
      getDocs(pagesColRef),
      getDocs(candidatesColRef).catch(() => null),
    ]);
    const allRefs = [
      ...pagesSnap.docs.map((d) => d.ref),
      ...(candidatesSnap ? candidatesSnap.docs.map((d) => d.ref) : []),
    ];
    const BATCH_LIMIT = 300;
    for (let i = 0; i < allRefs.length; i += BATCH_LIMIT) {
      const slice = allRefs.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const ref of slice) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function fetchExistingChunksForSection(
  sectionId: string
): Promise<ExistingLegalChunkSnapshot[]> {
  const safeSecId = sanitizeId(sectionId);
  const byId = new Map<string, ExistingLegalChunkSnapshot>();

  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.legalChunks),
    where('sectionId', '==', sectionId)
  );
  const snap = await getDocs(q);
  for (const d of snap.docs) {
    const data = d.data();
    byId.set(d.id, {
      id: d.id,
      sectionId: String(data.sectionId ?? sectionId),
      chapterNumber: data.chapterNumber ? String(data.chapterNumber) : undefined,
      sectionNumber: data.sectionNumber ? String(data.sectionNumber) : undefined,
      language: data.language === 'bn' ? 'bn' : 'en',
      content: data.content ? String(data.content) : undefined,
      verificationStatus: data.verificationStatus
        ? String(data.verificationStatus)
        : undefined,
      isDemo: Boolean(data.isDemo ?? false),
    });
  }

  // Also check deterministic legacy/bilingual IDs in case any doc lacks query index alignment
  const candidateIds = [
    sanitizeId(`chunk-${safeSecId}`),
    sanitizeId(`chunk-${safeSecId}-bn`),
    sanitizeId(`chunk-${safeSecId}-en`),
  ];
  for (const candId of candidateIds) {
    if (byId.has(candId)) continue;
    const candSnap = await getDoc(doc(db, FIRESTORE_COLLECTIONS.legalChunks, candId));
    if (candSnap.exists()) {
      const data = candSnap.data();
      if (!data.sectionId || data.sectionId === sectionId || data.sectionId === safeSecId) {
        byId.set(candSnap.id, {
          id: candSnap.id,
          sectionId: String(data.sectionId ?? sectionId),
          chapterNumber: data.chapterNumber ? String(data.chapterNumber) : undefined,
          sectionNumber: data.sectionNumber ? String(data.sectionNumber) : undefined,
          language: data.language === 'bn' ? 'bn' : 'en',
          content: data.content ? String(data.content) : undefined,
          verificationStatus: data.verificationStatus
            ? String(data.verificationStatus)
            : undefined,
          isDemo: Boolean(data.isDemo ?? false),
        });
      }
    }
  }

  return Array.from(byId.values());
}

export async function saveLegalSectionsFromDocument(
  sections: LegalSectionSaveInput[]
): Promise<string[]> {
  const uid = await requireVerifiedAdminUid();
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new Error('At least one legal section is required to save.');
  }

  const preparedItems: Array<{
    sectionId: string;
    docPayload: Record<string, unknown>;
    chunks: Array<{ id: string; payload: Record<string, unknown> }>;
  }> = [];
  const createdIds: string[] = [];
  const baseTs = Date.now();

  for (let i = 0; i < sections.length; i += 1) {
    // Never auto-publish extracted sections on initial save; also downgrade Verified if text has corrupted Bangla encoding
    const rawText = [
      sections[i]?.sectionTitle ?? '',
      sections[i]?.contentBangla ?? '',
      sections[i]?.contentEnglish ?? '',
    ].join('\n');
    const requestedStatus: LegalVerificationStatus =
      sections[i].verificationStatus === 'Verified' &&
      !hasCorruptedBanglaEncoding(rawText)
        ? 'Verified'
        : 'Pending Verification';

    const validated = validateLegalSectionSaveInput({
      ...sections[i],
      verificationStatus: requestedStatus,
    });
    if (!validated.valid) {
      throw new Error(validated.error);
    }
    const item = validated.data;
    const canonical = resolveCanonicalChapterMetadata({
      chapterInput: item.chapterNumber,
      sectionNumber: item.sectionNumber,
    });
    const chapterSlug = canonical.slug;
    const effChapterNumber = canonical.canonicalFound
      ? canonical.chapterNumber
      : item.chapterNumber.slice(0, 64);
    const effChapterTitleEn = canonical.canonicalFound
      ? canonical.chapterTitleEn
      : item.chapterTitle.slice(0, 200);
    const effChapterTitleBn = canonical.canonicalFound
      ? canonical.chapterTitleBn
      : item.chapterTitle.slice(0, 200);
    const sectionId = sanitizeId(`lsec-${baseTs}-${i}`);
    createdIds.push(sectionId);

    const bodyEn = item.contentEnglish.slice(0, 16000);
    const bodyBn = item.contentBangla.slice(0, 16000);

    const docPayload: Record<string, unknown> = {
      actName: item.actName.slice(0, 200),
      chapterId: chapterSlug,
      chapterNumber: effChapterNumber,
      chapterTitle: effChapterTitleBn,
      chapterTitleEn: effChapterTitleEn,
      chapterTitleBn: effChapterTitleBn,
      chapterSummaryEn: canonical.chapterSummaryEn.slice(0, 600),
      chapterSummaryBn: canonical.chapterSummaryBn.slice(0, 600),
      sectionNumber: item.sectionNumber.slice(0, 64),
      sectionTitle: item.sectionTitle.slice(0, 300),
      titleEn: item.sectionTitle.slice(0, 300),
      titleBn: item.sectionTitle.slice(0, 300),
      contentEnglish: bodyEn,
      contentBangla: bodyBn,
      bodyEn,
      bodyBn,
      keywords: [
        item.sectionNumber.slice(0, 40),
        item.sectionTitle.slice(0, 40),
        item.chapterNumber.slice(0, 40),
      ].filter(Boolean),
      sourcePage: item.sourcePage,
      verificationStatus: item.verificationStatus,
      status: 'draft',
      isDemo: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (item.sourceDocumentId) {
      docPayload.sourceDocumentId = sanitizeId(item.sourceDocumentId);
    }

    const desiredChunks = buildDesiredChunksForSection({
      sectionId,
      chapterNumber: item.chapterNumber,
      sectionNumber: item.sectionNumber,
      bodyEn,
      bodyBn,
      verificationStatus: item.verificationStatus,
      isDemo: false,
    });

    preparedItems.push({
      sectionId,
      docPayload,
      chunks: desiredChunks.map((c) => ({
        id: c.id,
        payload: {
          sectionId: c.sectionId,
          chapterNumber: c.chapterNumber,
          sectionNumber: c.sectionNumber,
          language: c.language,
          content: c.content,
          verificationStatus: c.verificationStatus,
          embeddingStatus: c.embeddingStatus,
          isDemo: c.isDemo,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      })),
    });
  }

  // Commit in slices of <= 150 sections (<= 450 Firestore writes per batch, under 500 limit)
  const CHUNK_SIZE = 150;
  try {
    for (let offset = 0; offset < preparedItems.length; offset += CHUNK_SIZE) {
      const slice = preparedItems.slice(offset, offset + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const entry of slice) {
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.labourSections, entry.sectionId),
          entry.docPayload
        );
        for (const chunkEntry of entry.chunks) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.legalChunks, chunkEntry.id),
            chunkEntry.payload
          );
        }
      }
      await batch.commit();
    }
    return createdIds;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      FIRESTORE_COLLECTIONS.labourSections
    );
  }
}

export async function updateLegalSectionInFirestore(
  sectionId: string,
  input: LegalSectionSaveInput
): Promise<void> {
  const uid = await requireVerifiedAdminUid();
  const validated = validateLegalSectionSaveInput(input);
  if (!validated.valid) {
    throw new Error(validated.error);
  }
  const item = validated.data;
  if (
    (item.verificationStatus === 'Verified' ||
      item.verificationStatus === 'Published') &&
    hasCorruptedBanglaEncoding(
      [item.sectionTitle, item.contentBangla, item.contentEnglish].join('\n')
    )
  ) {
    throw new Error(
      'Cannot verify or publish legal text containing suspected corrupted Bangla / legacy Bijoy encoding. Replace it with clean Bangla Unicode or English text first.'
    );
  }
  const path = `${FIRESTORE_COLLECTIONS.labourSections}/${sectionId}`;
  const bodyEn = item.contentEnglish.slice(0, 16000);
  const bodyBn = item.contentBangla.slice(0, 16000);
  const status =
    item.verificationStatus === 'Published' ? 'published' : 'draft';

  try {
    const existingChunks = await fetchExistingChunksForSection(sectionId);
    const desiredChunks = buildDesiredChunksForSection({
      sectionId,
      chapterNumber: item.chapterNumber,
      sectionNumber: item.sectionNumber,
      bodyEn,
      bodyBn,
      verificationStatus: item.verificationStatus,
      isDemo: false,
    });
    const syncPlan = planChunkSyncOperations({
      existingChunks,
      desiredChunks,
    });

    const canonical = resolveCanonicalChapterMetadata({
      chapterInput: item.chapterNumber,
      sectionNumber: item.sectionNumber,
    });
    const effChapterNumber = canonical.canonicalFound
      ? canonical.chapterNumber
      : item.chapterNumber.slice(0, 64);
    const effChapterTitleEn = canonical.canonicalFound
      ? canonical.chapterTitleEn
      : item.chapterTitle.slice(0, 200);
    const effChapterTitleBn = canonical.canonicalFound
      ? canonical.chapterTitleBn
      : item.chapterTitle.slice(0, 200);

    const batch = writeBatch(db);
    batch.update(doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId), {
      actName: item.actName.slice(0, 200),
      chapterId: canonical.slug,
      chapterNumber: effChapterNumber,
      chapterTitle: effChapterTitleBn,
      chapterTitleEn: effChapterTitleEn,
      chapterTitleBn: effChapterTitleBn,
      chapterSummaryEn: canonical.chapterSummaryEn.slice(0, 600),
      chapterSummaryBn: canonical.chapterSummaryBn.slice(0, 600),
      sectionNumber: item.sectionNumber.slice(0, 64),
      sectionTitle: item.sectionTitle.slice(0, 300),
      titleEn: item.sectionTitle.slice(0, 300),
      titleBn: item.sectionTitle.slice(0, 300),
      contentEnglish: bodyEn,
      contentBangla: bodyBn,
      bodyEn,
      bodyBn,
      sourcePage: item.sourcePage,
      verificationStatus: item.verificationStatus,
      status,
      isDemo: false,
      updatedAt: serverTimestamp(),
    });

    for (const chunkToCreate of syncPlan.toCreate) {
      batch.set(doc(db, FIRESTORE_COLLECTIONS.legalChunks, chunkToCreate.id), {
        sectionId: chunkToCreate.sectionId,
        chapterNumber: chunkToCreate.chapterNumber,
        sectionNumber: chunkToCreate.sectionNumber,
        language: chunkToCreate.language,
        content: chunkToCreate.content,
        verificationStatus: chunkToCreate.verificationStatus,
        embeddingStatus: chunkToCreate.embeddingStatus,
        isDemo: chunkToCreate.isDemo,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const chunkToUpdate of syncPlan.toUpdate) {
      batch.update(doc(db, FIRESTORE_COLLECTIONS.legalChunks, chunkToUpdate.id), {
        ...chunkToUpdate.patch,
        updatedAt: serverTimestamp(),
      });
    }

    for (const deleteId of syncPlan.toDeleteIds) {
      batch.delete(doc(db, FIRESTORE_COLLECTIONS.legalChunks, deleteId));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setLegalSectionVerificationStatus(
  sectionId: string,
  verificationStatus: LegalVerificationStatus
): Promise<void> {
  const uid = await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.labourSections}/${sectionId}`;
  const docRef = doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId);

  const snap = await getDoc(docRef);
  const parentData = snap.exists() ? snap.data() : undefined;

  if (
    parentData &&
    (verificationStatus === 'Verified' || verificationStatus === 'Published')
  ) {
    const combined = [
      String(parentData.sectionTitle ?? parentData.titleEn ?? ''),
      String(parentData.contentBangla ?? parentData.bodyBn ?? ''),
      String(parentData.contentEnglish ?? parentData.bodyEn ?? ''),
    ].join('\n');
    if (hasCorruptedBanglaEncoding(combined)) {
      throw new Error(
        'Cannot verify or publish this section while it contains suspected corrupted Bangla / legacy Bijoy encoding. Edit the section with clean Bangla Unicode first.'
      );
    }
  }

  const isParentDemo = Boolean(parentData?.isDemo ?? false);
  const effectiveVerificationStatus =
    isParentDemo && verificationStatus === 'Published'
      ? 'Pending Verification'
      : verificationStatus;
  const status =
    effectiveVerificationStatus === 'Published'
      ? 'published'
      : isParentDemo
      ? 'demonstration'
      : 'draft';

  try {
    const existingChunks = await fetchExistingChunksForSection(sectionId);
    const safeChunkStatus = resolveSafeChunkVerificationStatus(
      effectiveVerificationStatus,
      isParentDemo
    );

    const batch = writeBatch(db);
    batch.update(docRef, {
      verificationStatus: effectiveVerificationStatus,
      status,
      updatedAt: serverTimestamp(),
    });

    if (existingChunks.length > 0) {
      for (const existing of existingChunks) {
        batch.update(doc(db, FIRESTORE_COLLECTIONS.legalChunks, existing.id), {
          verificationStatus: safeChunkStatus,
          isDemo: isParentDemo,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (
      parentData &&
      !isParentDemo &&
      effectiveVerificationStatus === 'Published'
    ) {
      const desiredChunks = buildDesiredChunksForSection({
        sectionId,
        chapterNumber: String(parentData.chapterNumber ?? 'Chapter I'),
        sectionNumber: String(parentData.sectionNumber ?? 'Section'),
        bodyEn: String(parentData.contentEnglish ?? parentData.bodyEn ?? ''),
        bodyBn: String(parentData.contentBangla ?? parentData.bodyBn ?? ''),
        verificationStatus: safeChunkStatus,
        isDemo: false,
      });
      for (const c of desiredChunks) {
        batch.set(doc(db, FIRESTORE_COLLECTIONS.legalChunks, c.id), {
          sectionId: c.sectionId,
          chapterNumber: c.chapterNumber,
          sectionNumber: c.sectionNumber,
          language: c.language,
          content: c.content,
          verificationStatus: c.verificationStatus,
          embeddingStatus: c.embeddingStatus,
          isDemo: c.isDemo,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLegalSectionInFirestore(
  sectionId: string
): Promise<void> {
  await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.labourSections}/${sectionId}`;
  try {
    const existingChunks = await fetchExistingChunksForSection(sectionId);
    const syncPlan = planChunkSyncOperations({
      existingChunks,
      desiredChunks: [],
      sectionDeleted: true,
    });

    const batch = writeBatch(db);
    batch.delete(doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId));
    for (const chunkId of syncPlan.toDeleteIds) {
      batch.delete(doc(db, FIRESTORE_COLLECTIONS.legalChunks, chunkId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createLabourSectionInFirestore(params: {
  chapter: ActChapter;
  sectionNumber: string;
  titleEn: string;
  bodyEn: string;
}): Promise<void> {
  const uid = await requireVerifiedAdminUid();

  const sectionId = sanitizeId(`sec-${Date.now()}`);
  const chunkId = sanitizeId(`chunk-${sectionId}-en`);
  const batch = writeBatch(db);

  batch.set(doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId), {
    chapterId: sanitizeId(params.chapter.id),
    chapterNumber: params.chapter.chapterNumber.slice(0, 64),
    chapterTitleEn: params.chapter.titleEn.slice(0, 200),
    chapterTitleBn: params.chapter.titleBn.slice(0, 200),
    chapterSummaryEn: params.chapter.summaryEn.slice(0, 600),
    chapterSummaryBn: params.chapter.summaryBn.slice(0, 600),
    sectionNumber: params.sectionNumber.slice(0, 64),
    titleEn: `${params.titleEn} (Demonstration Excerpt)`.slice(0, 300),
    titleBn: `${params.titleEn} (নমুনা পাঠ্য)`.slice(0, 300),
    bodyEn: `[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] ${params.bodyEn}`.slice(
      0,
      8000
    ),
    bodyBn: `[নমুনা পাঠ্য — সরকারি গেজেট নয়] ${params.bodyEn}`.slice(0, 8000),
    keywords: [params.sectionNumber.slice(0, 40), params.titleEn.slice(0, 40)],
    status: 'demonstration',
    isDemo: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, FIRESTORE_COLLECTIONS.legalChunks, chunkId), {
    sectionId,
    chapterNumber: params.chapter.chapterNumber.slice(0, 64),
    sectionNumber: params.sectionNumber.slice(0, 64),
    language: 'en',
    content: params.bodyEn.slice(0, 4000),
    verificationStatus: 'Pending Verification',
    embeddingStatus: 'pending_vector_index',
    isDemo: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${FIRESTORE_COLLECTIONS.labourSections}/${sectionId}`
    );
  }
}



export async function updateUserRoleAsAdmin(
  targetUid: string,
  role: UserRole
): Promise<void> {
  await requireVerifiedAdminUid();
  if (role !== 'user' && role !== 'lawyer' && role !== 'admin') {
    throw new Error('Invalid role specified.');
  }
  const path = `${FIRESTORE_COLLECTIONS.users}/${targetUid}`;
  try {
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.users, targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedDemoContentToFirestore(): Promise<{
  seededCount: number;
}> {
  const uid = await requireVerifiedAdminUid();

  const existingFaqs = await getDocs(
    query(collection(db, FIRESTORE_COLLECTIONS.faqs))
  );
  if (!existingFaqs.empty) {
    return { seededCount: 0 };
  }

  const batch = writeBatch(db);
  let count = 0;

  for (const faq of DEMO_FAQS) {
    batch.set(doc(db, FIRESTORE_COLLECTIONS.faqs, sanitizeId(faq.id)), {
      category: faq.category,
      questionEn: faq.questionEn,
      questionBn: faq.questionBn,
      answerEn: faq.answerEn,
      answerBn: faq.answerBn,
      legalReference: faq.legalReference,
      published: true,
      isDemo: true,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }

  for (const chapter of DEMO_CHAPTERS) {
    for (const sec of chapter.sections) {
      const secId = sanitizeId(sec.id);
      batch.set(doc(db, FIRESTORE_COLLECTIONS.labourSections, secId), {
        chapterId: sanitizeId(chapter.id),
        chapterNumber: chapter.chapterNumber,
        chapterTitleEn: chapter.titleEn,
        chapterTitleBn: chapter.titleBn,
        chapterSummaryEn: chapter.summaryEn,
        chapterSummaryBn: chapter.summaryBn,
        sectionNumber: sec.sectionNumber,
        titleEn: sec.titleEn,
        titleBn: sec.titleBn,
        bodyEn: sec.bodyEn,
        bodyBn: sec.bodyBn,
        keywords: sec.keywords.slice(0, 20),
        status: 'demonstration',
        isDemo: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count += 1;

      const chunkId = sanitizeId(`chunk-${secId}-en`);
      batch.set(doc(db, FIRESTORE_COLLECTIONS.legalChunks, chunkId), {
        sectionId: secId,
        chapterNumber: chapter.chapterNumber,
        sectionNumber: sec.sectionNumber,
        language: 'en',
        content: sec.bodyEn.slice(0, 4000),
        verificationStatus: 'Pending Verification',
        embeddingStatus: 'pending_vector_index',
        isDemo: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count += 1;
    }
  }



  try {
    await batch.commit();
    return { seededCount: count };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
  }
}

export class RuleCandidatesRulesNotDeployedError extends Error {
  constructor(path: string) {
    super(
      `candidate staging needs the updated Firestore rules (permission denied on ${path}). Deploy firestore.rules before staging or verifying rule candidates; no fallback write was performed.`
    );
    this.name = 'RuleCandidatesRulesNotDeployedError';
  }
}

function mapRuleCandidateDoc(
  id: string,
  data: Record<string, unknown>
): RuleCandidateRecord {
  const status: RuleCandidateStatus =
    data.status === 'Verified' ? 'Verified' : 'Pending Verification';
  const docType = data.documentType === 'Amendment' ? 'Amendment' : 'Rules';
  const type =
    data.type === 'amendment_instruction' ? 'amendment_instruction' : 'rule';
  const numberConfidence =
    data.numberConfidence === 'high' || data.numberConfidence === 'medium'
      ? data.numberConfidence
      : 'low';

  const sourcePageHashesRaw =
    data.sourcePageHashes && typeof data.sourcePageHashes === 'object'
      ? (data.sourcePageHashes as Record<string, unknown>)
      : {};
  const sourcePageHashes: Record<string, string> = {};
  for (const [k, v] of Object.entries(sourcePageHashesRaw)) {
    if (typeof v === 'string') {
      sourcePageHashes[k] = v;
    }
  }

  return {
    id,
    documentId: String(data.documentId ?? ''),
    type,
    ruleNumberRaw: String(data.ruleNumberRaw ?? ''),
    ruleNumberNormalized: String(data.ruleNumberNormalized ?? ''),
    ordinal:
      typeof data.ordinal === 'number' && data.ordinal >= 1
        ? Math.round(data.ordinal)
        : 1,
    heading: String(data.heading ?? ''),
    text: String(data.text ?? ''),
    ...(data.targetRule ? { targetRule: String(data.targetRule) } : {}),
    chapterNumber: String(data.chapterNumber ?? ''),
    chapterTitle: String(data.chapterTitle ?? ''),
    pageStart: Number(data.pageStart ?? 1),
    pageEnd: Number(data.pageEnd ?? 1),
    sourcePageNumbers: Array.isArray(data.sourcePageNumbers)
      ? data.sourcePageNumbers.map((n) => Number(n)).filter((n) => n >= 1)
      : [1],
    warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : [],
    numberConfidence,
    status,
    documentType: docType,
    documentTitle: String(data.documentTitle ?? ''),
    contentHash: String(data.contentHash ?? ''),
    sourcePageHashes,
    createdBy: String(data.createdBy ?? ''),
    createdAt: formatDateTime(data.createdAt),
    updatedAt: formatDateTime(data.updatedAt),
    ...(data.verifiedBy ? { verifiedBy: String(data.verifiedBy) } : {}),
    ...(data.verifiedAt ? { verifiedAt: String(data.verifiedAt) } : {}),
    ...(Array.isArray(data.verificationAttestations)
      ? { verificationAttestations: data.verificationAttestations.map(String) }
      : {}),
    ...(data.revertedAt ? { revertedAt: String(data.revertedAt) } : {}),
    ...(data.revertReason ? { revertReason: String(data.revertReason) } : {}),
  };
}

function sanitizeSourcePageHashesForFirestore(
  hashes: Record<string, string>
): Record<string, string> {
  const clean: Record<string, string> = {};
  const entries = Object.entries(hashes).slice(0, 100);
  for (const [k, v] of entries) {
    clean[String(k).slice(0, 16)] = String(v).slice(0, 128);
  }
  return clean;
}

function buildRuleCandidateFirestoreWritePayload(
  candidate: StagedCandidateDraft,
  safeDocId: string
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: sanitizeId(candidate.id),
    documentId: safeDocId,
    type: candidate.type,
    ruleNumberRaw: candidate.ruleNumberRaw.slice(0, 64),
    ruleNumberNormalized: candidate.ruleNumberNormalized.slice(0, 64),
    ordinal: Math.max(1, Math.min(500, Math.round(candidate.ordinal || 1))),
    heading: candidate.heading.slice(0, 300),
    text: candidate.text.slice(0, 400000),
    ...(candidate.targetRule
      ? { targetRule: candidate.targetRule.slice(0, 120) }
      : {}),
    chapterNumber: candidate.chapterNumber.slice(0, 120),
    chapterTitle: candidate.chapterTitle.slice(0, 200),
    pageStart: Math.max(1, Math.min(2000, Math.round(candidate.pageStart))),
    pageEnd: Math.max(
      Math.max(1, Math.min(2000, Math.round(candidate.pageStart))),
      Math.min(2000, Math.round(candidate.pageEnd))
    ),
    sourcePageNumbers: candidate.sourcePageNumbers.slice(0, 100),
    warnings: candidate.warnings.map((w) => String(w).slice(0, 300)).slice(0, 20),
    numberConfidence: candidate.numberConfidence,
    status: 'Pending Verification',
    documentType: candidate.documentType,
    documentTitle: candidate.documentTitle.slice(0, 200),
    contentHash: candidate.contentHash.slice(0, 64),
    sourcePageHashes: sanitizeSourcePageHashesForFirestore(
      candidate.sourcePageHashes
    ),
  };

  if (estimateCandidateRecordBytes(payload) > RULE_CANDIDATE_MAX_RECORD_BYTES) {
    throw new Error(
      `Candidate "${candidate.ruleNumberNormalized}" exceeds safe Firestore document size limit.`
    );
  }
  return payload;
}

export async function fetchRuleCandidatesForDocument(
  documentId: string
): Promise<RuleCandidateRecord[]> {
  await requireVerifiedAdminUid();
  const safeDocId = sanitizeId(documentId);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}/rule_candidates`;
  const colRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'rule_candidates'
  );

  try {
    const collected: RuleCandidateRecord[] = [];
    let cursor: QueryDocumentSnapshot | undefined;
    for (let pageIdx = 0; pageIdx < 20; pageIdx += 1) {
      const q = cursor
        ? query(colRef, orderBy('pageStart', 'asc'), startAfter(cursor), limit(500))
        : query(colRef, orderBy('pageStart', 'asc'), limit(500));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        collected.push(mapRuleCandidateDoc(d.id, d.data()));
      }
      if (snap.docs.length < 500) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    collected.sort((a, b) => {
      if (a.pageStart !== b.pageStart) return a.pageStart - b.pageStart;
      if (a.ordinal !== b.ordinal) return a.ordinal - b.ordinal;
      return a.ruleNumberNormalized.localeCompare(b.ruleNumberNormalized);
    });
    return collected;
  } catch (error) {
    if (isFirestorePermissionDeniedError(error)) {
      throw new RuleCandidatesRulesNotDeployedError(path);
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function commitRuleCandidateStagingPlan(params: {
  documentId: string;
  plan: CandidateStagingPlan;
}): Promise<{ writtenCount: number; batchCount: number }> {
  const uid = await requireVerifiedAdminUid();
  const safeDocId = sanitizeId(params.documentId);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}/rule_candidates`;
  const colRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'rule_candidates'
  );

  if (params.plan.batches.length === 0) {
    return { writtenCount: 0, batchCount: 0 };
  }

  try {
    let writtenCount = 0;
    for (const opSlice of params.plan.batches) {
      const batch = writeBatch(db);
      for (const op of opSlice) {
        const ref = doc(colRef, sanitizeId(op.candidateId));
        if (op.kind === 'create' && op.candidate) {
          const payload = buildRuleCandidateFirestoreWritePayload(
            op.candidate,
            safeDocId
          );
          batch.set(ref, {
            ...payload,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          writtenCount += 1;
        } else if (op.kind === 'update' && op.candidate) {
          const payload = buildRuleCandidateFirestoreWritePayload(
            op.candidate,
            safeDocId
          );
          batch.update(ref, {
            ...payload,
            updatedAt: serverTimestamp(),
          });
          writtenCount += 1;
        } else if (op.kind === 'delete') {
          batch.delete(ref);
          writtenCount += 1;
        }
      }
      await batch.commit();
    }
    return { writtenCount, batchCount: params.plan.batches.length };
  } catch (error) {
    if (isFirestorePermissionDeniedError(error)) {
      throw new RuleCandidatesRulesNotDeployedError(path);
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function verifyRuleCandidateInFirestore(params: {
  documentId: string;
  candidateId: string;
  sourcePageHashes: Record<string, string>;
  attestations: string[];
}): Promise<{ verifiedBy: string; verifiedAt: string }> {
  const uid = await requireVerifiedAdminUid();
  if (!Array.isArray(params.attestations) || params.attestations.length < 4) {
    throw new Error('All verification attestations are required.');
  }
  const safeDocId = sanitizeId(params.documentId);
  const safeCandId = sanitizeId(params.candidateId);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}/rule_candidates/${safeCandId}`;
  const ref = doc(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'rule_candidates',
    safeCandId
  );
  const verifiedAt = new Date().toISOString().slice(0, 60);

  try {
    await updateDoc(ref, {
      status: 'Verified',
      sourcePageHashes: sanitizeSourcePageHashesForFirestore(
        params.sourcePageHashes
      ),
      verifiedBy: uid,
      verifiedAt,
      verificationAttestations: params.attestations
        .map((a) => String(a).slice(0, 200))
        .slice(0, 10),
      revertedAt: deleteField(),
      revertReason: deleteField(),
      updatedAt: serverTimestamp(),
    });
    return { verifiedBy: uid, verifiedAt };
  } catch (error) {
    if (isFirestorePermissionDeniedError(error)) {
      throw new RuleCandidatesRulesNotDeployedError(path);
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revertVerifiedRuleCandidatesInFirestore(params: {
  documentId: string;
  reverts: CandidateSourceRevertInfo[];
}): Promise<number> {
  if (params.reverts.length === 0) return 0;
  await requireVerifiedAdminUid();
  const safeDocId = sanitizeId(params.documentId);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${safeDocId}/rule_candidates`;
  const colRef = collection(
    db,
    FIRESTORE_COLLECTIONS.legalDocuments,
    safeDocId,
    'rule_candidates'
  );
  const nowIso = new Date().toISOString().slice(0, 60);
  const batches = chunkOperationsForFirestoreBatches(
    params.reverts,
    RULE_CANDIDATE_FIRESTORE_BATCH_SIZE
  );

  try {
    for (const slice of batches) {
      const batch = writeBatch(db);
      for (const rev of slice) {
        batch.update(doc(colRef, sanitizeId(rev.candidate.id)), {
          status: 'Pending Verification',
          sourcePageHashes: sanitizeSourcePageHashesForFirestore(
            rev.currentHashes
          ),
          revertedAt: nowIso,
          revertReason: rev.revertReason.slice(0, 500),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return params.reverts.length;
  } catch (error) {
    if (isFirestorePermissionDeniedError(error)) {
      throw new RuleCandidatesRulesNotDeployedError(path);
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapLetterVerificationDoc(
  d: QueryDocumentSnapshot
): LetterVerificationRequest {
  const data = d.data();
  const rawStatus = data.status;
  const status: LetterVerificationStatus =
    rawStatus === 'Verified' ? 'Verified' : 'Pending';
  const createdAtMs =
    data.createdAt instanceof Timestamp
      ? data.createdAt.toMillis()
      : undefined;

  return {
    id: d.id,
    ownerId: String(data.ownerId ?? ''),
    title: String(data.title ?? ''),
    complaintType: String(data.complaintType ?? ''),
    outputLanguage: data.outputLanguage === 'bn' ? 'bn' : 'en',
    requesterName: data.requesterName ? String(data.requesterName) : undefined,
    workplaceName: data.workplaceName ? String(data.workplaceName) : undefined,
    designation: data.designation ? String(data.designation) : undefined,
    originalLetter: String(data.originalLetter ?? ''),
    verifiedLetter: data.verifiedLetter ? String(data.verifiedLetter) : undefined,
    reviewComments:
      typeof data.reviewComments === 'string' && data.reviewComments.trim()
        ? data.reviewComments
        : undefined,
    status,
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
    createdAt: formatDateTime(data.createdAt),
    updatedAt: formatDateTime(data.updatedAt),
    verifiedAt: data.verifiedAt ? formatDateTime(data.verifiedAt) : undefined,
    createdAtMs,
  };
}

async function requireVerifiedLawyerOrAdminUid(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      'Authentication required. Please sign in to access Lawyer Desk.'
    );
  }
  if (!currentUser.emailVerified) {
    throw new Error(
      'Email verification is required before reviewing or verifying letters.'
    );
  }

  await currentUser.getIdToken();

  if (
    isVerifiedDesignatedAdmin(currentUser.email, currentUser.emailVerified)
  ) {
    return currentUser.uid;
  }

  const userSnap = await getDoc(
    doc(db, FIRESTORE_COLLECTIONS.users, currentUser.uid)
  );
  const storedRole = userSnap.exists()
    ? normalizeStoredUserRole(userSnap.data()?.role)
    : 'user';

  if (storedRole !== 'lawyer' && storedRole !== 'admin') {
    throw new Error(
      'Authorization denied: Only approved Lawyers or Administrators can review verification requests.'
    );
  }

  return currentUser.uid;
}

export async function submitLetterVerificationRequest(
  input: SubmitLetterVerificationInput
): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to submit a letter for lawyer verification.');
  }

  const validation = validateLetterVerificationInput(input);
  if (!validation.valid || !validation.sanitized) {
    throw new Error(
      validation.error ?? 'Invalid letter verification submission.'
    );
  }

  const requestId = sanitizeId(
    `lv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const path = `${FIRESTORE_COLLECTIONS.letterVerifications}/${requestId}`;
  const s = validation.sanitized;

  const payload: Record<string, unknown> = {
    ownerId: currentUser.uid,
    title: s.title,
    complaintType: s.complaintType,
    outputLanguage: s.outputLanguage,
    originalLetter: s.originalLetter,
    status: 'Pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (s.requesterName) payload.requesterName = s.requesterName;
  if (s.workplaceName) payload.workplaceName = s.workplaceName;
  if (s.designation) payload.designation = s.designation;

  try {
    await setDoc(
      doc(db, FIRESTORE_COLLECTIONS.letterVerifications, requestId),
      payload
    );
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserLetterVerifications(
  uid: string,
  onData: (items: LetterVerificationRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.letterVerifications),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const mapped = snapshot.docs.map(mapLetterVerificationDoc);
      onData(sortLetterVerificationsForUser(mapped));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.letterVerifications
        );
      }
    }
  );
}

export function subscribeLawyerDeskQueue(
  onData: (items: LetterVerificationRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.letterVerifications),
    (snapshot) => {
      const mapped = snapshot.docs.map(mapLetterVerificationDoc);
      onData(sortLawyerDeskQueue(mapped));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.letterVerifications
        );
      }
    }
  );
}

export async function verifyLetterRequestAsLawyer(params: {
  requestId: string;
  verifiedLetter: string;
  reviewComments?: string;
}): Promise<void> {
  const reviewerUid = await requireVerifiedLawyerOrAdminUid();
  const safeId = sanitizeId(params.requestId);
  const path = `${FIRESTORE_COLLECTIONS.letterVerifications}/${safeId}`;

  const validation = validateLawyerReviewInput({
    verifiedLetter: params.verifiedLetter,
    reviewComments: params.reviewComments,
  });
  if (!validation.valid || !validation.sanitized) {
    throw new Error(validation.error ?? 'Invalid review input.');
  }

  try {
    await updateDoc(
      doc(db, FIRESTORE_COLLECTIONS.letterVerifications, safeId),
      {
        verifiedLetter: validation.sanitized.verifiedLetter,
        reviewComments: validation.sanitized.reviewComments ?? deleteField(),
        status: 'Verified',
        reviewedBy: reviewerUid,
        verifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

