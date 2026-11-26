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

export function subscribePublicLabourSections(
  onData: (chapters: ActChapter[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, FIRESTORE_COLLECTIONS.labourSections),
    where('status', 'in', ['verified', 'demonstration'])
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const chapterMap = new Map<string, ActChapter>();

      for (const d of snapshot.docs) {
        const data = d.data();
        const chapterId = String(data.chapterId ?? 'ch-01');
        if (!chapterMap.has(chapterId)) {
          chapterMap.set(chapterId, {
            id: chapterId,
            chapterNumber: String(data.chapterNumber ?? ''),
            titleEn: String(data.chapterTitleEn ?? ''),
            titleBn: String(data.chapterTitleBn ?? ''),
            summaryEn: String(data.chapterSummaryEn ?? ''),
            summaryBn: String(data.chapterSummaryBn ?? ''),
            sections: [],
            isDemo: Boolean(data.isDemo ?? false),
          });
        }

        const section: ActSection = {
          id: d.id,
          chapterId,
          sectionNumber: String(data.sectionNumber ?? ''),
          titleEn: String(data.titleEn ?? ''),
          titleBn: String(data.titleBn ?? ''),
          bodyEn: String(data.bodyEn ?? ''),
          bodyBn: String(data.bodyBn ?? ''),
          keywords: Array.isArray(data.keywords)
            ? data.keywords.map(String).slice(0, 20)
            : [],
          status:
            data.status === 'verified' || data.status === 'demonstration'
              ? data.status
              : 'demonstration',
          isDemo: Boolean(data.isDemo ?? false),
        };

        chapterMap.get(chapterId)!.sections.push(section);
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
