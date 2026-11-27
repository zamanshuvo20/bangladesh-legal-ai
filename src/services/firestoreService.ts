import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEMO_CHAPTERS,
  DEMO_FAQS,
  DEMO_LAWYER_REVIEWS,
  DEMO_LAWYERS,
} from '../data/demoData';
import type {
  ActChapter,
  ActSection,
  AuthorizedLawyer,
  FaqItem,
  Language,
  LawyerReviewItem,
  LegalChunkItem,
  LegalDocumentRecord,
  LegalVerificationStatus,
  OcrProcessingMode,
  PageExtractionMethod,
  PageExtractionSummary,
  ReviewStatus,
  UserProfile,
  UserRole,
  ValidationFeedbackItem,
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
  hasCorruptedBanglaEncoding,
  validateLegalSectionSaveInput,
  type LegalSectionSaveInput,
} from '../utils/legalDocumentParser';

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

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const path = `${FIRESTORE_COLLECTIONS.users}/${firebaseUser.uid}`;
  const userRef = doc(db, FIRESTORE_COLLECTIONS.users, firebaseUser.uid);

  try {
    const isDesignatedAdmin = isVerifiedDesignatedAdmin(
      firebaseUser.email,
      firebaseUser.emailVerified
    );
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      const storedRole =
        data.role === 'admin' || data.role === 'legal_professional'
          ? data.role
          : 'worker';

      if (isDesignatedAdmin && storedRole !== 'admin') {
        await updateDoc(userRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
      }

      const resolvedRole = resolveEffectiveUserRole({
        email: firebaseUser.email,
        emailVerified: firebaseUser.emailVerified,
        storedRole,
      });

      return {
        uid: String(data.uid ?? firebaseUser.uid),
        email: String(data.email ?? firebaseUser.email ?? ''),
        displayName: data.displayName ? String(data.displayName) : undefined,
        role: resolvedRole,
        createdAt: formatTimestamp(data.createdAt),
        updatedAt: formatTimestamp(data.updatedAt),
      };
    }

    // Bootstrapped admin email only when verified; all other registrations start strictly as 'worker'
    const initialRole: UserRole = isDesignatedAdmin ? 'admin' : 'worker';

    const payload: Record<string, unknown> = {
      uid: firebaseUser.uid,
      email: (firebaseUser.email ?? 'unknown@example.com').slice(0, 254),
      role: initialRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (firebaseUser.displayName?.trim()) {
      payload.displayName = firebaseUser.displayName.trim().slice(0, 120);
    }

    await setDoc(userRef, payload);

    return {
      uid: firebaseUser.uid,
      email: String(payload.email),
      displayName: payload.displayName ? String(payload.displayName) : undefined,
      role: initialRole,
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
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
                visualVerificationState:
                  a.visualVerificationState === 'directly_compared' ||
                  a.visualVerificationState === 'persisted_metadata_only'
                    ? a.visualVerificationState
                    : ('not_visually_reviewed' as const),
                originalOcrText: String(a.originalOcrText || ''),
                editedText: String(a.editedText || ''),
                reviewNotes: a.reviewNotes ? String(a.reviewNotes) : undefined,
                timestamp: String(a.timestamp || ''),
              }))
          : undefined;

        return {
          id: d.id,
          actName: String(data.actName ?? ''),
          fileName: String(data.fileName ?? ''),
          fileSizeBytes: Number(data.fileSizeBytes ?? 0),
          mimeType: 'application/pdf',
          storageMode: 'firestore_only',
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

export function subscribeAiResponses(
  onData: (items: LawyerReviewItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.aiResponses),
    (snapshot) => {
      const items: LawyerReviewItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          authorId: data.authorId ? String(data.authorId) : undefined,
          query: String(data.query ?? ''),
          language: data.language === 'bn' ? 'bn' : 'en',
          aiResponse: String(data.aiResponse ?? ''),
          citedSections: Array.isArray(data.citedSections)
            ? data.citedSections.map(String)
            : [],
          status:
            data.status === 'validated' || data.status === 'flagged'
              ? data.status
              : 'pending',
          submittedBy: String(data.authorLabel ?? 'Legal Researcher'),
          submittedAt: formatDateTime(data.createdAt),
          reviewerName: data.reviewerName ? String(data.reviewerName) : undefined,
          reviewerNotes: data.reviewerNotes
            ? String(data.reviewerNotes)
            : undefined,
          reviewedAt: data.updatedAt ? formatTimestamp(data.updatedAt) : undefined,
          isDemo: Boolean(data.isDemo ?? false),
        };
      });
      items.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.aiResponses
        );
      }
    }
  );
}

export function subscribeValidationFeedback(
  onData: (items: ValidationFeedbackItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.validationFeedback),
    (snapshot) => {
      const items: ValidationFeedbackItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          responseId: String(data.responseId ?? ''),
          reviewerId: String(data.reviewerId ?? ''),
          reviewerName: String(data.reviewerName ?? ''),
          decision: data.decision === 'flagged' ? 'flagged' : 'validated',
          notes: String(data.notes ?? ''),
          createdAt: formatDateTime(data.createdAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(
          error,
          OperationType.LIST,
          FIRESTORE_COLLECTIONS.validationFeedback
        );
      }
    }
  );
}

export function subscribeAuthorizedLawyers(
  onData: (items: AuthorizedLawyer[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, FIRESTORE_COLLECTIONS.authorizedLawyers),
    (snapshot) => {
      const items: AuthorizedLawyer[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          uid: String(data.uid ?? d.id),
          fullName: String(data.fullName ?? ''),
          barCouncilId: String(data.barCouncilId ?? ''),
          organization: String(data.organization ?? ''),
          email: String(data.email ?? ''),
          role: data.role === 'admin' ? 'admin' : 'legal_professional',
          status:
            data.status === 'active' || data.status === 'suspended'
              ? data.status
              : 'pending_verification',
          joinedAt: formatTimestamp(data.createdAt),
          isDemo: Boolean(data.isDemo ?? false),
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
          FIRESTORE_COLLECTIONS.authorizedLawyers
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
          role:
            data.role === 'admin' || data.role === 'legal_professional'
              ? data.role
              : 'worker',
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
        return {
          id: d.id,
          sectionId: String(data.sectionId ?? ''),
          chapterNumber: String(data.chapterNumber ?? ''),
          sectionNumber: String(data.sectionNumber ?? ''),
          language: data.language === 'bn' ? 'bn' : 'en',
          content: String(data.content ?? ''),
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

export async function saveAiResponseToFirestore(params: {
  query: string;
  language: Language;
  aiResponse: string;
  citedSections: string[];
  authorLabel: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required to save AI research draft.');
  }

  const responseId = sanitizeId(`resp-${Date.now()}`);
  const path = `${FIRESTORE_COLLECTIONS.aiResponses}/${responseId}`;

  try {
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.aiResponses, responseId), {
      authorId: uid,
      authorLabel: params.authorLabel.slice(0, 120),
      query: params.query.slice(0, 1500),
      language: params.language,
      aiResponse: params.aiResponse.slice(0, 8000),
      citedSections: params.citedSections.slice(0, 15),
      status: 'pending',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return responseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitValidationDecisionInFirestore(params: {
  responseId: string;
  decision: 'validated' | 'flagged';
  notes: string;
  reviewerName: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required to submit validation review.');
  }

  const feedbackId = sanitizeId(`fb-${Date.now()}`);
  const batch = writeBatch(db);

  const responseRef = doc(
    db,
    FIRESTORE_COLLECTIONS.aiResponses,
    params.responseId
  );
  const feedbackRef = doc(
    db,
    FIRESTORE_COLLECTIONS.validationFeedback,
    feedbackId
  );

  batch.update(responseRef, {
    status: params.decision,
    reviewerNotes: params.notes.slice(0, 2000),
    reviewerName: params.reviewerName.slice(0, 120),
    updatedAt: serverTimestamp(),
  });

  batch.set(feedbackRef, {
    responseId: params.responseId,
    reviewerId: uid,
    reviewerName: params.reviewerName.slice(0, 120),
    decision: params.decision,
    notes: params.notes.slice(0, 2000),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${FIRESTORE_COLLECTIONS.aiResponses}/${params.responseId}`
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

export async function createLegalDocumentRecord(params: {
  documentId?: string;
  actName: string;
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
  auditTrail?: PageReviewAuditEntry[];
  verificationStatus: LegalVerificationStatus;
}): Promise<string> {
  const uid = await requireVerifiedAdminUid();
  const documentId = sanitizeId(params.documentId || `doc-${Date.now()}`);
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${documentId}`;

  const safeActName = (params.actName ?? '').trim().slice(0, 200) || 'Bangladesh Labour Act, 2006';
  const safeFileName = (params.fileName ?? '').trim().slice(0, 240) || 'document.pdf';
  const safeExtractedText = typeof params.extractedText === 'string' ? params.extractedText : '';

  const payload: Record<string, unknown> = {
    actName: safeActName,
    fileName: safeFileName,
    fileSizeBytes: Math.max(1, Math.min(15728640, Math.round(params.fileSizeBytes || 1))),
    mimeType: 'application/pdf',
    storageMode: 'firestore_only',
    pageCount: Math.max(1, Math.min(2000, Math.round(params.pageCount || 1))),
    extractedText: safeExtractedText.slice(0, 400000),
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

  try {
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.legalDocuments, documentId), payload);
    return documentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLegalDocumentRecord(
  documentId: string,
  updates: {
    actName?: string;
    pageCount?: number;
    extractedText?: string;
    sourceLanguage?: 'en' | 'bn' | 'bilingual';
    detectedSectionCount?: number;
    pageExtractions?: PageExtractionSummary[];
    auditTrail?: PageReviewAuditEntry[];
    verificationStatus?: LegalVerificationStatus;
  }
): Promise<void> {
  const uid = await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${documentId}`;

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.actName === 'string') {
    payload.actName = updates.actName.trim().slice(0, 200);
  }
  if (typeof updates.pageCount === 'number') {
    payload.pageCount = Math.max(1, Math.min(2000, Math.round(updates.pageCount)));
  }
  if (typeof updates.extractedText === 'string') {
    payload.extractedText = updates.extractedText.slice(0, 400000);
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

  try {
    await updateDoc(
      doc(db, FIRESTORE_COLLECTIONS.legalDocuments, documentId),
      payload
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLegalDocumentRecord(
  documentId: string
): Promise<void> {
  await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.legalDocuments}/${documentId}`;
  try {
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.legalDocuments, documentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
    chunkId: string | null;
    chunkPayload: Record<string, unknown> | null;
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
    const chapterSlug = sanitizeId(
      `ch-${item.chapterNumber.toLowerCase().replace(/\s+/g, '-')}`
    ).slice(0, 64);
    const sectionId = sanitizeId(`lsec-${baseTs}-${i}`);
    createdIds.push(sectionId);

    const bodyEn = item.contentEnglish.slice(0, 16000);
    const bodyBn = item.contentBangla.slice(0, 16000);

    const docPayload: Record<string, unknown> = {
      actName: item.actName.slice(0, 200),
      chapterId: chapterSlug,
      chapterNumber: item.chapterNumber.slice(0, 64),
      chapterTitle: item.chapterTitle.slice(0, 200),
      chapterTitleEn: item.chapterTitle.slice(0, 200),
      chapterTitleBn: item.chapterTitle.slice(0, 200),
      chapterSummaryEn: `${item.actName} · ${item.chapterNumber}`.slice(0, 600),
      chapterSummaryBn: `${item.actName} · ${item.chapterNumber}`.slice(0, 600),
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

    const chunkText = (bodyBn || bodyEn).slice(0, 4000);
    const chunkId = chunkText.length >= 5 ? sanitizeId(`chunk-${sectionId}`) : null;
    const chunkPayload =
      chunkId !== null
        ? {
            sectionId,
            chapterNumber: item.chapterNumber.slice(0, 64),
            sectionNumber: item.sectionNumber.slice(0, 64),
            language: bodyBn.length >= bodyEn.length ? 'bn' : 'en',
            content: chunkText,
            embeddingStatus: 'pending_vector_index',
            isDemo: false,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        : null;

    preparedItems.push({ sectionId, docPayload, chunkId, chunkPayload });
  }

  // Commit in chunks of <= 200 sections (<= 400 Firestore ops per batch, well under 500 limit)
  const CHUNK_SIZE = 200;
  try {
    for (let offset = 0; offset < preparedItems.length; offset += CHUNK_SIZE) {
      const slice = preparedItems.slice(offset, offset + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const entry of slice) {
        batch.set(
          doc(db, FIRESTORE_COLLECTIONS.labourSections, entry.sectionId),
          entry.docPayload
        );
        if (entry.chunkId && entry.chunkPayload) {
          batch.set(
            doc(db, FIRESTORE_COLLECTIONS.legalChunks, entry.chunkId),
            entry.chunkPayload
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
  await requireVerifiedAdminUid();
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
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId), {
      actName: item.actName.slice(0, 200),
      chapterNumber: item.chapterNumber.slice(0, 64),
      chapterTitle: item.chapterTitle.slice(0, 200),
      chapterTitleEn: item.chapterTitle.slice(0, 200),
      chapterTitleBn: item.chapterTitle.slice(0, 200),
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setLegalSectionVerificationStatus(
  sectionId: string,
  verificationStatus: LegalVerificationStatus
): Promise<void> {
  await requireVerifiedAdminUid();
  const path = `${FIRESTORE_COLLECTIONS.labourSections}/${sectionId}`;
  const docRef = doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId);

  if (verificationStatus === 'Verified' || verificationStatus === 'Published') {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      const combined = [
        String(data.sectionTitle ?? data.titleEn ?? ''),
        String(data.contentBangla ?? data.bodyBn ?? ''),
        String(data.contentEnglish ?? data.bodyEn ?? ''),
      ].join('\n');
      if (hasCorruptedBanglaEncoding(combined)) {
        throw new Error(
          'Cannot verify or publish this section while it contains suspected corrupted Bangla / legacy Bijoy encoding. Edit the section with clean Bangla Unicode first.'
        );
      }
    }
  }

  const status = verificationStatus === 'Published' ? 'published' : 'draft';

  try {
    await updateDoc(docRef, {
      verificationStatus,
      status,
      updatedAt: serverTimestamp(),
    });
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
    await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.labourSections, sectionId));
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

export async function createAuthorizedLawyerInFirestore(
  lawyer: Omit<AuthorizedLawyer, 'id' | 'joinedAt' | 'isDemo'>
): Promise<void> {
  await requireVerifiedAdminUid();
  const lawyerId = sanitizeId(lawyer.uid || `law-${Date.now()}`);
  const path = `${FIRESTORE_COLLECTIONS.authorizedLawyers}/${lawyerId}`;

  try {
    await setDoc(doc(db, FIRESTORE_COLLECTIONS.authorizedLawyers, lawyerId), {
      uid: lawyerId,
      fullName: lawyer.fullName.slice(0, 120),
      barCouncilId: lawyer.barCouncilId.slice(0, 64),
      organization: lawyer.organization.slice(0, 160),
      email: lawyer.email.slice(0, 254),
      role: lawyer.role,
      status: lawyer.status,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleLawyerStatusInFirestore(
  lawyerId: string,
  currentStatus: AuthorizedLawyer['status']
): Promise<void> {
  await requireVerifiedAdminUid();
  const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
  const path = `${FIRESTORE_COLLECTIONS.authorizedLawyers}/${lawyerId}`;

  try {
    await updateDoc(doc(db, FIRESTORE_COLLECTIONS.authorizedLawyers, lawyerId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRoleAsAdmin(
  targetUid: string,
  role: UserRole
): Promise<void> {
  await requireVerifiedAdminUid();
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
        embeddingStatus: 'pending_vector_index',
        isDemo: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count += 1;
    }
  }

  for (const lawyer of DEMO_LAWYERS) {
    const lId = sanitizeId(lawyer.id);
    batch.set(doc(db, FIRESTORE_COLLECTIONS.authorizedLawyers, lId), {
      uid: lId,
      fullName: lawyer.fullName,
      barCouncilId: lawyer.barCouncilId,
      organization: lawyer.organization,
      email: lawyer.email,
      role: lawyer.role,
      status: lawyer.status,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }

  for (const rev of DEMO_LAWYER_REVIEWS) {
    const rId = sanitizeId(rev.id);
    batch.set(doc(db, FIRESTORE_COLLECTIONS.aiResponses, rId), {
      authorId: uid,
      authorLabel: rev.submittedBy,
      query: rev.query,
      language: rev.language,
      aiResponse: rev.aiResponse,
      citedSections: rev.citedSections.slice(0, 15),
      status: rev.status,
      ...(rev.reviewerNotes ? { reviewerNotes: rev.reviewerNotes } : {}),
      ...(rev.reviewerName ? { reviewerName: rev.reviewerName } : {}),
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }

  try {
    await batch.commit();
    return { seededCount: count };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
  }
}
