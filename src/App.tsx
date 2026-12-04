import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { AdminDashboardPage } from './components/AdminDashboardPage';
import { AiAssistantPage } from './components/AiAssistantPage';
import { FaqLibraryPage } from './components/FaqLibraryPage';
import { Footer } from './components/Footer';
import { LabourActBrowserPage } from './components/LabourActBrowserPage';
import { LandingPage } from './components/LandingPage';
import { Navbar } from './components/Navbar';
import { RoleAccessGate } from './components/RoleAccessGate';
import { UserProfilePage } from './components/UserProfilePage';
import { LawyerDeskPage } from './components/lawyer/LawyerDeskPage';
import { ComplaintLetter } from './pages/ComplaintLetter';
import { LegalJourneyPage } from './features/legal-journey/components/LegalJourneyPage';
import {
  DEMO_ACTIVITY_LOGS,
  DEMO_CHAPTERS,
  DEMO_CHAT_SESSIONS,
  DEMO_FAQS,
  DEMO_LEGAL_DOCUMENTS,
} from './data/demoData';
import { signOutFirebase } from './services/authService';
import { auth } from './services/firebase';
import {
  clearAllUserConversationsInFirestore,
  commitRuleCandidateStagingPlan,
  createFaqInFirestore,
  createLabourSectionInFirestore,
  createLegalDocumentRecord,
  deleteAiConversationInFirestore,
  deleteFaqInFirestore,
  deleteLegalDocumentRecord,
  deleteLegalSectionInFirestore,
  ensureUserProfile,
  fetchAllLegalDocumentPagesInChunks,
  fetchConversationMessages,
  fetchRuleCandidatesForDocument,
  revertVerifiedRuleCandidatesInFirestore,
  saveAiTurnToFirestore,
  saveLegalDocumentPagesToFirestore,
  saveLegalSectionsFromDocument,
  seedDemoContentToFirestore,
  setFaqPublishedInFirestore,
  setLegalSectionVerificationStatus,
  submitLetterVerificationRequest,
  subscribeAllFaqsForAdmin,
  subscribeAllLabourSectionsForAdmin,
  subscribeAllUsers,
  subscribeLawyerDeskQueue,
  subscribeLegalChunks,
  subscribeLegalDocumentsForAdmin,
  subscribePublicLabourSections,
  subscribePublishedFaqs,
  subscribeUserConversations,
  subscribeUserLetterVerifications,
  updateFaqInFirestore,
  updateLegalDocumentRecord,
  updateLegalSectionInFirestore,
  updateOwnUserProfile,
  updateUserRoleAsAdmin,
  verifyLetterRequestAsLawyer,
  verifyRuleCandidateInFirestore,
} from './services/firestoreService';
import {
  filterPublicFaqs,
  validateFaqInput,
  type FaqMutationInput,
} from './utils/faqValidation';
import type { LegalSectionSaveInput } from './utils/legalDocumentParser';
import {
  applyCandidateRevertsInMemory,
  type CandidateSourceRevertInfo,
  type CandidateStagingPlan,
} from './utils/ruleCandidateStaging';
import type {
  ActChapter,
  ActSection,
  AppPage,
  ChatSessionSummary,
  ExtractedPdfPage,
  FaqItem,
  FaqLoadStatus,
  Language,
  LegalChunkItem,
  LegalDocumentRecord,
  LegalDocumentType,
  LegalVerificationStatus,
  LetterVerificationRequest,
  PageExtractionSummary,
  PageReviewAuditEntry,
  RuleCandidateRecord,
  SystemActivityItem,
  UserProfile,
  UserRole,
} from './types/legal';
import {
  canAccessPage,
  resolveFaqViewState,
  resolveLabourActViewState,
} from './utils/legalSearch';
import { resolveEffectiveUserRole } from './utils/adminAuth';
import { waitForActiveRegistration } from './utils/userProfileSync';

function resolveInitialPageFromUrl(): AppPage {
  if (typeof window === 'undefined') return 'landing';
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/complaint-letter') {
    return 'complaint-letter';
  }
  if (pathname === '/legal-journey') {
    return 'legal-journey';
  }
  if (pathname === '/lawyer-desk') {
    return 'lawyer-desk';
  }
  return 'landing';
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>(resolveInitialPageFromUrl);
  const [language, setLanguage] = useState<Language>('en');

  // Real Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Strictly separated UI Demonstration Preview controls (never grants real Firebase/Gemini access)
  const [demoPreviewRole, setDemoPreviewRole] = useState<UserRole>('user');
  const [demoAssistantUnlocked, setDemoAssistantUnlocked] = useState(false);

  // Explicit FAQ data source management
  const [firestoreFaqs, setFirestoreFaqs] = useState<FaqItem[]>([]);
  const [adminFirestoreFaqs, setAdminFirestoreFaqs] = useState<FaqItem[]>([]);
  const [faqStatus, setFaqStatus] = useState<FaqLoadStatus>('loading');
  const [faqError, setFaqError] = useState<string | null>(null);
  const [faqDemoMode, setFaqDemoMode] = useState<boolean>(false);
  const [faqRetryCount, setFaqRetryCount] = useState<number>(0);
  const [sessionDemoFaqs, setSessionDemoFaqs] = useState<FaqItem[]>(
    DEMO_FAQS.map((item) => ({ ...item, published: true }))
  );

  // Legal Act & Document Management state
  const [firestoreLabourChapters, setFirestoreLabourChapters] = useState<
    ActChapter[]
  >([]);
  const [sessionDemoChapters, setSessionDemoChapters] =
    useState<ActChapter[]>(DEMO_CHAPTERS);
  const [adminLegalDocuments, setAdminLegalDocuments] = useState<
    LegalDocumentRecord[]
  >([]);
  const [sessionDemoLegalDocuments, setSessionDemoLegalDocuments] = useState<
    LegalDocumentRecord[]
  >(DEMO_LEGAL_DOCUMENTS);
  const [adminLabourSections, setAdminLabourSections] = useState<ActSection[]>(
    []
  );
  // Demo Preview-only in-memory staged candidates (never writes to live Firestore)
  const [sessionRuleCandidatesByDoc, setSessionRuleCandidatesByDoc] = useState<
    Record<string, RuleCandidateRecord[]>
  >({});

  // Conversation state (Firestore-backed for signed-in users, sample guide for UI preview)
  const [demoChatSessions, setDemoChatSessions] =
    useState<ChatSessionSummary[]>(DEMO_CHAT_SESSIONS);
  const [userConversations, setUserConversations] = useState<
    ChatSessionSummary[]
  >([]);
  const [activeConversationId, setActiveConversationId] = useState<string>(
    DEMO_CHAT_SESSIONS[0]?.id ?? ''
  );
  const [prefilledPrompt, setPrefilledPrompt] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [legalChunks, setLegalChunks] = useState<LegalChunkItem[]>([]);
  const [userLetterVerifications, setUserLetterVerifications] = useState<
    LetterVerificationRequest[]
  >([]);
  const [lawyerDeskQueue, setLawyerDeskQueue] = useState<
    LetterVerificationRequest[]
  >([]);
  const [activityLogs, setActivityLogs] =
    useState<SystemActivityItem[]>(DEMO_ACTIVITY_LOGS);

  const faqView = resolveFaqViewState({
    status: faqStatus,
    firestoreFaqs,
    demoFaqs: filterPublicFaqs(sessionDemoFaqs),
    demoModeEnabled: faqDemoMode,
  });

  const labourActView = resolveLabourActViewState({
    firestoreChapters: firestoreLabourChapters,
    demoChapters: sessionDemoChapters,
  });

  const isFirebaseAuthenticated = Boolean(firebaseUser && userProfile);
  const effectiveRole: UserRole =
    firebaseUser && userProfile
      ? resolveEffectiveUserRole({
          email: firebaseUser.email,
          emailVerified: firebaseUser.emailVerified,
          storedRole: userProfile.role,
        })
      : demoPreviewRole;

  const isAdmin = effectiveRole === 'admin';
  const canAccessLawyerDesk = canAccessPage(
    effectiveRole,
    'lawyer-desk',
    isFirebaseAuthenticated
  );
  const activeSessions = isFirebaseAuthenticated
    ? userConversations
    : demoChatSessions;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await waitForActiveRegistration(user.email);
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
        } catch (err) {
          console.error('Failed to resolve user profile:', err);
          setUserProfile({
            uid: user.uid,
            email: user.email ?? '',
            displayName: user.displayName ?? undefined,
            role: 'user',
          });
        }
      } else {
        setUserProfile(null);
        setUsers([]);
        setLegalChunks([]);
        setUserConversations([]);
        setAdminFirestoreFaqs([]);
        setAdminLegalDocuments([]);
        setAdminLabourSections([]);
        setUserLetterVerifications([]);
        setLawyerDeskQueue([]);
        setActiveConversationId(DEMO_CHAT_SESSIONS[0]?.id ?? '');
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const next = resolveInitialPageFromUrl();
      setActivePage(next);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Public Firestore FAQ subscription
  useEffect(() => {
    setFaqStatus('loading');
    setFaqError(null);

    const unsubFaqs = subscribePublishedFaqs(
      (liveFaqs) => {
        setFirestoreFaqs(liveFaqs);
        setFaqError(null);
        setFaqStatus(liveFaqs.length > 0 ? 'firestore' : 'empty');
      },
      (err) => {
        console.warn('Firestore FAQs subscription error:', err.message);
        setFirestoreFaqs([]);
        setFaqError(
          err.message || 'Unable to load published FAQs from Cloud Firestore.'
        );
        setFaqStatus('error');
      }
    );

    return () => {
      unsubFaqs();
    };
  }, [faqRetryCount]);

  // Public Firestore Labour Act sections subscription
  useEffect(() => {
    const unsubSections = subscribePublicLabourSections(
      (liveChapters) => {
        setFirestoreLabourChapters(liveChapters);
      },
      (err) => {
        console.warn('Firestore sections subscription notice:', err.message);
      }
    );

    return () => {
      unsubSections();
    };
  }, []);

  // Authenticated user & Admin Firestore subscriptions
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) {
      return;
    }

    const unsubs: Array<() => void> = [];

    // Authenticated users read their own saved AI conversations
    unsubs.push(
      subscribeUserConversations(
        firebaseUser.uid,
        (liveConvs) => {
          setUserConversations((prev) => {
            const prevById = new Map(prev.map((c) => [c.id, c]));
            const localUnsaved = prev.filter(
              (c) => !c.isPersisted && !liveConvs.some((lc) => lc.id === c.id)
            );
            const mergedPersisted = liveConvs.map((lc) => {
              const existing = prevById.get(lc.id);
              return existing && existing.messages.length > 0
                ? { ...lc, messages: existing.messages }
                : lc;
            });
            return [...localUnsaved, ...mergedPersisted];
          });
        },
        (err) =>
          console.warn('ai_conversations listener notice:', err.message)
      )
    );

    // Authenticated users read their own letter verification requests
    unsubs.push(
      subscribeUserLetterVerifications(
        firebaseUser.uid,
        (requests) => setUserLetterVerifications(requests),
        (err) =>
          console.warn('letter_verifications user listener notice:', err.message)
      )
    );

    const resolvedListenerRole = resolveEffectiveUserRole({
      email: firebaseUser.email,
      emailVerified: firebaseUser.emailVerified,
      storedRole: userProfile.role,
    });
    const effectiveAdmin = resolvedListenerRole === 'admin';
    const effectiveReviewer =
      resolvedListenerRole === 'lawyer' || resolvedListenerRole === 'admin';

    if (effectiveReviewer && firebaseUser.emailVerified) {
      unsubs.push(
        subscribeLawyerDeskQueue(
          (queue) => setLawyerDeskQueue(queue),
          (err) =>
            console.warn('lawyer_desk queue listener notice:', err.message)
        )
      );
    }

    if (effectiveAdmin && firebaseUser.emailVerified) {
      unsubs.push(
        subscribeLegalChunks(
          (chunks) => setLegalChunks(chunks),
          (err) => console.warn('legal_chunks listener notice:', err.message)
        )
      );

      unsubs.push(
        subscribeAllUsers(
          (liveUsers) => setUsers(liveUsers),
          (err) => console.warn('users listener notice:', err.message)
        )
      );

      unsubs.push(
        subscribeAllFaqsForAdmin(
          (allFaqs) => setAdminFirestoreFaqs(allFaqs),
          (err) => console.warn('admin faqs listener notice:', err.message)
        )
      );

      unsubs.push(
        subscribeLegalDocumentsForAdmin(
          (docs) => setAdminLegalDocuments(docs),
          (err) =>
            console.warn('admin legal_documents listener notice:', err.message)
        )
      );

      unsubs.push(
        subscribeAllLabourSectionsForAdmin(
          (sections) => setAdminLabourSections(sections),
          (err) =>
            console.warn('admin labour_sections listener notice:', err.message)
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, userProfile]);

  const handleSelectConversation = async (conversationId: string) => {
    setActiveConversationId(conversationId);
    if (!firebaseUser) {
      return;
    }
    const target = userConversations.find((c) => c.id === conversationId);
    if (target && target.isPersisted && target.messages.length === 0) {
      try {
        const msgs = await fetchConversationMessages(
          firebaseUser.uid,
          conversationId
        );
        setUserConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId ? { ...c, messages: msgs } : c
          )
        );
      } catch (err) {
        console.warn('Failed to load conversation messages:', err);
      }
    }
  };

  const handleCreateNewConversation = (): string => {
    const newId = `conv-${Date.now()}`;
    const blank: ChatSessionSummary = {
      id: newId,
      ownerId: firebaseUser?.uid,
      title:
        language === 'bn'
          ? 'নতুন কর্মক্ষেত্রের প্রশ্ন'
          : 'New Workplace Rights Conversation',
      language,
      updatedAt: 'Just now',
      messageCount: 0,
      messages: [],
      isPersisted: false,
    };
    if (isFirebaseAuthenticated) {
      setUserConversations((prev) => [blank, ...prev]);
    } else {
      setDemoChatSessions((prev) => [blank, ...prev]);
    }
    setActiveConversationId(newId);
    return newId;
  };

  const handleDeleteConversation = async (conversationId: string) => {
    if (isFirebaseAuthenticated) {
      const target = userConversations.find((c) => c.id === conversationId);
      if (target?.isPersisted) {
        await deleteAiConversationInFirestore(conversationId);
      }
      setUserConversations((prev) =>
        prev.filter((c) => c.id !== conversationId)
      );
    } else {
      setDemoChatSessions((prev) =>
        prev.filter((c) => c.id !== conversationId)
      );
    }
    if (activeConversationId === conversationId) {
      setActiveConversationId('');
    }
  };

  const handleClearAllConversations = async () => {
    if (isFirebaseAuthenticated) {
      await clearAllUserConversationsInFirestore();
      setUserConversations([]);
    } else {
      setDemoChatSessions([]);
    }
    setActiveConversationId('');
  };

  const handleSaveUserProfile = async (updates: {
    displayName?: string;
    occupation?: string;
  }) => {
    await updateOwnUserProfile(updates);
    setUserProfile((prev) =>
      prev
        ? {
            ...prev,
            ...(updates.displayName ? { displayName: updates.displayName } : {}),
            occupation: updates.occupation ?? prev.occupation,
          }
        : prev
    );
  };

  const recordActivity = (
    action: string,
    target: string,
    category: SystemActivityItem['category'] = 'assistant'
  ) => {
    const now = new Date();
    const timestamp = `${now.toISOString().slice(0, 10)} ${now
      .toTimeString()
      .slice(0, 5)}`;

    const entry: SystemActivityItem = {
      id: `act-${Date.now()}`,
      actor:
        userProfile?.displayName ||
        userProfile?.email ||
        (effectiveRole === 'admin'
          ? 'Admin (UI Preview)'
          : 'Worker Visitor'),
      actorRole: effectiveRole,
      action,
      target,
      timestamp,
      category,
      isDemo: !isFirebaseAuthenticated,
    };

    setActivityLogs((prev) => [entry, ...prev]);
  };

  const handleNavigate = (page: AppPage) => {
    setActivePage(page);
    if (typeof window !== 'undefined') {
      const targetPath =
        page === 'complaint-letter'
          ? '/complaint-letter'
          : page === 'legal-journey'
          ? '/legal-journey'
          : page === 'lawyer-desk'
          ? '/lawyer-desk'
          : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ page }, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartAiPrompt = (prompt: string) => {
    setPrefilledPrompt(prompt);
    handleNavigate('assistant');
  };

  const handleAddFaq = async (newFaq: FaqMutationInput) => {
    const validation = validateFaqInput(newFaq);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    if (isFirebaseAuthenticated) {
      await createFaqInFirestore(newFaq);
    } else {
      const created: FaqItem = {
        ...validation.data,
        id: `faq-${Date.now()}`,
        updatedAt: new Date().toISOString().slice(0, 10),
        isDemo: true,
      };
      setSessionDemoFaqs((prev) => [created, ...prev]);
    }
    recordActivity(
      validation.data.published ? 'Published FAQ entry' : 'Saved FAQ draft',
      validation.data.questionEn.slice(0, 40),
      'faq'
    );
  };

  const handleUpdateFaq = async (id: string, updatedFaq: FaqMutationInput) => {
    const validation = validateFaqInput(updatedFaq);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    if (isFirebaseAuthenticated) {
      await updateFaqInFirestore(id, updatedFaq);
    } else {
      setSessionDemoFaqs((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                category: validation.data.category,
                questionEn: validation.data.questionEn,
                questionBn: validation.data.questionBn,
                answerEn: validation.data.answerEn,
                answerBn: validation.data.answerBn,
                legalReference: validation.data.legalReference,
                published: validation.data.published,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : item
        )
      );
    }
    recordActivity(
      'Updated FAQ entry',
      validation.data.questionEn.slice(0, 40),
      'faq'
    );
  };

  const handleToggleFaqPublished = async (id: string, published: boolean) => {
    const sourceList = isFirebaseAuthenticated
      ? adminFirestoreFaqs
      : sessionDemoFaqs;
    const target = sourceList.find((f) => f.id === id);

    if (isFirebaseAuthenticated) {
      await setFaqPublishedInFirestore(id, published);
    } else {
      setSessionDemoFaqs((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                published,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : item
        )
      );
    }
    recordActivity(
      published ? 'Published FAQ entry' : 'Unpublished FAQ entry',
      target?.questionEn.slice(0, 40) ?? id,
      'faq'
    );
  };

  const handleDeleteFaq = async (id: string) => {
    const sourceList = isFirebaseAuthenticated
      ? adminFirestoreFaqs
      : sessionDemoFaqs;
    const target = sourceList.find((f) => f.id === id);
    if (isFirebaseAuthenticated) {
      await deleteFaqInFirestore(id);
    } else {
      setSessionDemoFaqs((prev) => prev.filter((f) => f.id !== id));
    }
    recordActivity(
      'Removed FAQ entry',
      target?.questionEn.slice(0, 40) ?? id,
      'faq'
    );
  };

  const handleAddSection = async (
    chapterId: string,
    sectionNumber: string,
    titleEn: string,
    bodyEn: string
  ) => {
    const targetChapter =
      labourActView.activeChapters.find((c) => c.id === chapterId) ??
      labourActView.activeChapters[0];
    if (isFirebaseAuthenticated && targetChapter) {
      await createLabourSectionInFirestore({
        chapter: targetChapter,
        sectionNumber,
        titleEn,
        bodyEn,
      });
    } else {
      const newSecId = `sec-${Date.now()}`;
      setSessionDemoChapters((prev) =>
        prev.map((ch) =>
          ch.id === chapterId
            ? {
                ...ch,
                sections: [
                  ...ch.sections,
                  {
                    id: newSecId,
                    chapterId,
                    sectionNumber,
                    titleEn: `${titleEn} (Demonstration Excerpt)`,
                    titleBn: `${titleEn} (নমুনা পাঠ্য)`,
                    bodyEn: `[DEMONSTRATION EXCERPT — NOT OFFICIAL GAZETTE TEXT] ${bodyEn}`,
                    bodyBn: `[নমুনা পাঠ্য — সরকারি গেজেট নয়] ${bodyEn}`,
                    keywords: [sectionNumber, titleEn],
                    isDemo: true,
                  },
                ],
              }
            : ch
        )
      );
    }
    recordActivity(
      'Added Labour Act demonstration excerpt',
      `${sectionNumber} · ${titleEn}`,
      'document'
    );
  };

  const handleCreateDocumentRecord = async (
    params: {
      documentId: string;
      actName: string;
      documentType?: LegalDocumentType;
      fileName: string;
      fileSizeBytes: number;
      fileSha256?: string;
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
  ) => {
    let docId = params.documentId;
    let rulesFallbackTriggered = false;
    if (isFirebaseAuthenticated) {
      docId = await createLegalDocumentRecord(params, {
        onDocumentTypeRulesFallback: (warning) => {
          rulesFallbackTriggered = true;
          options?.onDocumentTypeRulesFallback?.(warning);
        },
      });
    }
    const newDoc: LegalDocumentRecord = {
      id: docId,
      actName: params.actName,
      ...(!rulesFallbackTriggered && params.documentType
        ? { documentType: params.documentType }
        : {}),
      fileName: params.fileName,
      fileSizeBytes: params.fileSizeBytes,
      mimeType: 'application/pdf',
      storageMode: 'firestore_only',
      pageStorageMode:
        params.pages && params.pages.length > 0
          ? 'subcollection_pages'
          : 'inline_preview',
      persistedPageCount: params.pages?.length ?? 0,
      fileSha256: params.fileSha256,
      pageCount: params.pageCount,
      extractedText: params.extractedText,
      sourceLanguage: params.sourceLanguage,
      detectedSectionCount: params.detectedSectionCount,
      pageExtractions: params.pageExtractions,
      auditTrail: params.auditTrail,
      verificationStatus: params.verificationStatus,
      uploadedBy: userProfile?.uid || 'admin-system',
      createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
    setSessionDemoLegalDocuments((prev) => [
      newDoc,
      ...prev.filter((d) => d.id !== docId),
    ]);
    recordActivity(
      'Extracted & saved legal PDF metadata',
      `${params.actName} (${params.fileName})`,
      'document'
    );
    return docId;
  };

  const handleUpdateDocumentRecord = async (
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
  ) => {
    let rulesFallbackTriggered = false;
    if (isFirebaseAuthenticated) {
      await updateLegalDocumentRecord(documentId, updates, {
        onDocumentTypeRulesFallback: (warning) => {
          rulesFallbackTriggered = true;
          options?.onDocumentTypeRulesFallback?.(warning);
        },
      });
    }
    const effectiveUpdates = rulesFallbackTriggered
      ? (() => {
          const copy = { ...updates };
          delete copy.documentType;
          return copy;
        })()
      : updates;
    setSessionDemoLegalDocuments((prev) =>
      prev.map((d) =>
        d.id === documentId
          ? {
              ...d,
              ...effectiveUpdates,
              pageStorageMode:
                effectiveUpdates.pages && effectiveUpdates.pages.length > 0
                  ? 'subcollection_pages'
                  : d.pageStorageMode,
              persistedPageCount:
                effectiveUpdates.pages && effectiveUpdates.pages.length > 0
                  ? effectiveUpdates.pages.length
                  : d.persistedPageCount,
              pageExtractions:
                effectiveUpdates.pageExtractions ?? d.pageExtractions,
              auditTrail: effectiveUpdates.auditTrail ?? d.auditTrail,
              updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
            }
          : d
      )
    );
    recordActivity(
      'Updated legal document record',
      updates.verificationStatus
        ? `${documentId} (${updates.verificationStatus})`
        : documentId,
      'document'
    );
  };

  const handleDeleteDocumentRecord = async (documentId: string) => {
    if (isFirebaseAuthenticated) {
      await deleteLegalDocumentRecord(documentId);
    }
    setSessionDemoLegalDocuments((prev) =>
      prev.filter((d) => d.id !== documentId)
    );
    setSessionRuleCandidatesByDoc((prev) => {
      if (!(documentId in prev)) return prev;
      const copy = { ...prev };
      delete copy[documentId];
      return copy;
    });
    recordActivity('Deleted legal document record', documentId, 'document');
  };

  const adminActorUid =
    firebaseUser?.uid || userProfile?.uid || 'demo-admin-preview';

  const handleFetchRuleCandidates = async (
    documentId: string
  ): Promise<RuleCandidateRecord[]> => {
    if (isFirebaseAuthenticated) {
      return fetchRuleCandidatesForDocument(documentId);
    }
    return sessionRuleCandidatesByDoc[documentId] ?? [];
  };

  const handleCommitRuleCandidateStaging = async (
    documentId: string,
    plan: CandidateStagingPlan
  ): Promise<RuleCandidateRecord[]> => {
    if (isFirebaseAuthenticated) {
      await commitRuleCandidateStagingPlan({ documentId, plan });
      return fetchRuleCandidatesForDocument(documentId);
    }
    const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const current = sessionRuleCandidatesByDoc[documentId] ?? [];
    const deleteSet = new Set(plan.toDeleteIds);
    const byId = new Map<string, RuleCandidateRecord>();
    for (const c of current) {
      if (deleteSet.has(c.id) && c.status !== 'Verified') continue;
      byId.set(c.id, c);
    }
    for (const draft of plan.toCreate) {
      byId.set(draft.id, {
        ...draft,
        createdBy: adminActorUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    for (const draft of plan.toUpdate) {
      const prev = byId.get(draft.id);
      if (prev?.status === 'Verified') continue;
      byId.set(draft.id, {
        ...draft,
        createdBy: prev?.createdBy ?? adminActorUid,
        createdAt: prev?.createdAt ?? nowIso,
        updatedAt: nowIso,
      });
    }
    const updated = Array.from(byId.values()).sort((a, b) => {
      if (a.pageStart !== b.pageStart) return a.pageStart - b.pageStart;
      if (a.ordinal !== b.ordinal) return a.ordinal - b.ordinal;
      return a.ruleNumberNormalized.localeCompare(b.ruleNumberNormalized);
    });
    setSessionRuleCandidatesByDoc((prev) => ({
      ...prev,
      [documentId]: updated,
    }));
    return updated;
  };

  const handleVerifyRuleCandidate = async (params: {
    documentId: string;
    candidateId: string;
    sourcePageHashes: Record<string, string>;
    attestations: string[];
  }): Promise<{ verifiedBy: string; verifiedAt: string }> => {
    if (isFirebaseAuthenticated) {
      return verifyRuleCandidateInFirestore(params);
    }
    const verifiedAt = new Date().toISOString();
    setSessionRuleCandidatesByDoc((prev) => {
      const existingList = prev[params.documentId] ?? [];
      return {
        ...prev,
        [params.documentId]: existingList.map((cand) => {
          if (cand.id !== params.candidateId) return cand;
          const next = {
            ...cand,
            status: 'Verified' as const,
            sourcePageHashes: params.sourcePageHashes,
            verifiedBy: adminActorUid,
            verifiedAt,
            verificationAttestations: params.attestations,
            updatedAt: verifiedAt,
          };
          delete next.revertedAt;
          delete next.revertReason;
          return next;
        }),
      };
    });
    return { verifiedBy: adminActorUid, verifiedAt };
  };

  const handleRevertRuleCandidates = async (
    documentId: string,
    reverts: CandidateSourceRevertInfo[]
  ): Promise<void> => {
    if (reverts.length === 0) return;
    if (isFirebaseAuthenticated) {
      await revertVerifiedRuleCandidatesInFirestore({ documentId, reverts });
      return;
    }
    const nowIso = new Date().toISOString();
    setSessionRuleCandidatesByDoc((prev) => ({
      ...prev,
      [documentId]: applyCandidateRevertsInMemory(
        prev[documentId] ?? [],
        reverts,
        nowIso
      ),
    }));
  };

  const handleSaveExtractedSections = async (
    sections: LegalSectionSaveInput[]
  ) => {
    const ids = await saveLegalSectionsFromDocument(sections);
    recordActivity(
      'Saved extracted legal sections',
      `${ids.length} sections (Pending Verification)`,
      'document'
    );
    return ids;
  };

  const handleUpdateLabourSection = async (
    sectionId: string,
    input: LegalSectionSaveInput
  ) => {
    await updateLegalSectionInFirestore(sectionId, input);
    recordActivity(
      'Edited legal section',
      `${input.sectionNumber} · ${input.verificationStatus}`,
      'document'
    );
  };

  const handleSetSectionVerificationStatus = async (
    sectionId: string,
    status: LegalVerificationStatus
  ) => {
    await setLegalSectionVerificationStatus(sectionId, status);
    recordActivity(
      `Marked legal section ${status}`,
      sectionId,
      'document'
    );
  };

  const handleDeleteLabourSection = async (sectionId: string) => {
    await deleteLegalSectionInFirestore(sectionId);
    recordActivity('Deleted legal section', sectionId, 'document');
  };

  const handleUpdateUserRole = async (uid: string, role: UserRole) => {
    await updateUserRoleAsAdmin(uid, role);
    recordActivity('Updated user role', `${uid} -> ${role}`, 'user');
  };

  const renderPage = () => {
    if (activePage === 'complaint-letter') {
      return (
        <ComplaintLetter
          language={language}
          onLanguageChange={setLanguage}
          isAuthenticated={isFirebaseAuthenticated}
          userDisplayName={userProfile?.displayName}
          verificationRequests={userLetterVerifications}
          onSubmitVerification={async (input) => {
            const id = await submitLetterVerificationRequest(input);
            recordActivity(
              'Requested lawyer verification',
              input.complaintType || 'Complaint Letter',
              'document'
            );
            return id;
          }}
          onRequireSignIn={() => handleNavigate('profile')}
        />
      );
    }

    if (activePage === 'legal-journey') {
      return (
        <LegalJourneyPage
          language={language}
          onLanguageChange={setLanguage}
          isAuthenticated={isFirebaseAuthenticated}
          uid={firebaseUser?.uid ?? null}
        />
      );
    }

    if (activePage === 'landing') {
      return (
        <LandingPage
          language={language}
          isAdmin={isAdmin}
          onLanguageChange={setLanguage}
          onNavigate={handleNavigate}
          onStartAiPrompt={handleStartAiPrompt}
        />
      );
    }

    if (activePage === 'faq') {
      return (
        <FaqLibraryPage
          faqs={faqView.activeFaqs}
          faqStatus={faqStatus}
          faqError={faqError}
          isDemoMode={faqView.isDemoMode}
          onEnableDemoMode={() => setFaqDemoMode(true)}
          onExitDemoMode={() => setFaqDemoMode(false)}
          onRetryFirestore={() => {
            setFaqStatus('loading');
            setFaqError(null);
            setFaqRetryCount((c) => c + 1);
          }}
          language={language}
          onLanguageChange={setLanguage}
        />
      );
    }

    if (activePage === 'act') {
      return (
        <LabourActBrowserPage
          chapters={labourActView.activeChapters}
          usingAuthenticContent={labourActView.usingAuthenticContent}
          language={language}
          onLanguageChange={setLanguage}
        />
      );
    }

    if (activePage === 'assistant') {
      const canEnterAssistant =
        canAccessPage(effectiveRole, 'assistant', isFirebaseAuthenticated) ||
        demoAssistantUnlocked;

      if (!canEnterAssistant) {
        return (
          <RoleAccessGate
            targetPage="assistant"
            requiredRole="user"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={() => {
              setDemoAssistantUnlocked(true);
            }}
            onReturnHome={() => handleNavigate('faq')}
          />
        );
      }

      return (
        <AiAssistantPage
          sessions={activeSessions}
          activeSessionId={activeConversationId}
          onSelectSession={(id) => void handleSelectConversation(id)}
          onCreateNewSession={handleCreateNewConversation}
          onUpdateSessions={
            isFirebaseAuthenticated ? setUserConversations : setDemoChatSessions
          }
          onSaveTurn={isFirebaseAuthenticated ? saveAiTurnToFirestore : undefined}
          onDeleteSession={handleDeleteConversation}
          onClearAllSessions={handleClearAllConversations}
          language={language}
          onLanguageChange={setLanguage}
          occupation={userProfile?.occupation}
          isFirebaseAuthenticated={isFirebaseAuthenticated}
          isAdmin={isAdmin}
          userLabel={
            userProfile?.displayName ||
            userProfile?.email ||
            'Guest Preview'
          }
          prefilledPrompt={prefilledPrompt}
          onConsumePrefilledPrompt={() => setPrefilledPrompt(null)}
          onRecordActivity={(action, target) =>
            recordActivity(action, target, 'assistant')
          }
        />
      );
    }

    if (activePage === 'lawyer-desk') {
      if (!canAccessLawyerDesk) {
        return (
          <RoleAccessGate
            targetPage="lawyer-desk"
            requiredRole="lawyer"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={() => undefined}
            onReturnHome={() => handleNavigate('faq')}
          />
        );
      }

      return (
        <LawyerDeskPage
          requests={lawyerDeskQueue}
          reviewerRole={effectiveRole}
          reviewerEmail={firebaseUser?.email}
          onVerifyRequest={async (params) => {
            await verifyLetterRequestAsLawyer(params);
            recordActivity(
              'Verified complaint letter',
              params.requestId,
              'document'
            );
          }}
        />
      );
    }

    if (activePage === 'profile') {
      if (!canAccessPage(effectiveRole, 'profile', isFirebaseAuthenticated)) {
        return (
          <RoleAccessGate
            targetPage="profile"
            requiredRole="user"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={() => {
              setDemoAssistantUnlocked(true);
              handleNavigate('assistant');
            }}
            onReturnHome={() => handleNavigate('faq')}
          />
        );
      }

      return (
        <UserProfilePage
          firebaseUser={firebaseUser}
          userProfile={userProfile}
          conversationCount={userConversations.length}
          verificationRequests={userLetterVerifications}
          onSaveProfile={handleSaveUserProfile}
          onClearAllConversations={handleClearAllConversations}
          onNavigate={handleNavigate}
        />
      );
    }

    if (activePage === 'admin') {
      if (!canAccessPage(effectiveRole, 'admin', isFirebaseAuthenticated)) {
        return (
          <RoleAccessGate
            targetPage="admin"
            requiredRole="admin"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={(role) => setDemoPreviewRole(role)}
            onReturnHome={() => handleNavigate('faq')}
          />
        );
      }
      return (
        <AdminDashboardPage
          isFirebaseAuthenticated={isFirebaseAuthenticated}
          faqs={isFirebaseAuthenticated ? adminFirestoreFaqs : sessionDemoFaqs}
          onAddFaq={handleAddFaq}
          onUpdateFaq={handleUpdateFaq}
          onToggleFaqPublished={handleToggleFaqPublished}
          onDeleteFaq={handleDeleteFaq}
          chapters={labourActView.activeChapters}
          legalChunks={legalChunks}
          legalDocuments={
            adminLegalDocuments.length > 0
              ? adminLegalDocuments
              : sessionDemoLegalDocuments
          }
          adminSections={adminLabourSections}
          onCreateDocumentRecord={handleCreateDocumentRecord}
          onUpdateDocumentRecord={handleUpdateDocumentRecord}
          onDeleteDocumentRecord={handleDeleteDocumentRecord}
          onFetchDocumentPages={async (docId) =>
            isFirebaseAuthenticated
              ? fetchAllLegalDocumentPagesInChunks(docId)
              : { pages: [], chunkCount: 0 }
          }
          onBackfillMissingPages={async (docId, missingPages) => {
            const result = isFirebaseAuthenticated
              ? await saveLegalDocumentPagesToFirestore({
                  documentId: docId,
                  pages: missingPages,
                  defaultVerificationStatus: 'Pending Verification',
                  preserveExistingOriginalOcr: true,
                  overwriteOnlyEmptyPages: true,
                  updateParentStorageMeta: true,
                })
              : {
                  createdCount: missingPages.length,
                  updatedCount: 0,
                  skippedCount: 0,
                  totalPersistedPages: missingPages.length,
                };
            recordActivity(
              'Backfilled missing PDF pages to subcollection',
              `${docId} (${result.createdCount} created, ${result.skippedCount} preserved)`,
              'document'
            );
            return result;
          }}
          onSaveExtractedSections={handleSaveExtractedSections}
          onUpdateLabourSection={handleUpdateLabourSection}
          onSetSectionVerificationStatus={handleSetSectionVerificationStatus}
          onDeleteLabourSection={handleDeleteLabourSection}
          onAddSection={handleAddSection}
          adminUid={adminActorUid}
          onFetchRuleCandidates={handleFetchRuleCandidates}
          onCommitRuleCandidateStaging={handleCommitRuleCandidateStaging}
          onVerifyRuleCandidate={handleVerifyRuleCandidate}
          onRevertRuleCandidates={handleRevertRuleCandidates}
          onRecordDocumentActivity={(action, target) =>
            recordActivity(action, target, 'document')
          }
          users={users}
          onUpdateUserRole={handleUpdateUserRole}
          onSeedFirestore={seedDemoContentToFirestore}
          activityLogs={activityLogs}
        />
      );
    }

    return null;
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <Navbar
        activePage={activePage}
        isAdmin={isAdmin}
        canAccessLawyerDesk={canAccessLawyerDesk}
        onNavigate={handleNavigate}
      />

      {/* Workspace Auth & Account Status Bar */}
      <div className="border-b border-slate-200 bg-slate-50/70">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6 lg:px-8">
          {isFirebaseAuthenticated && firebaseUser && userProfile ? (
            <div className="flex flex-wrap items-center gap-3 text-slate-700">
              <span>
                <span className="font-semibold text-navy-900">Signed In:</span>{' '}
                {userProfile.displayName || firebaseUser.email}
                {userProfile.occupation ? ` (${userProfile.occupation})` : ''} ·
                Role:{' '}
                <span className="font-mono font-semibold text-blue-700">
                  {effectiveRole}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleNavigate('profile')}
                className="rounded border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                My Profile
              </button>
              <button
                type="button"
                onClick={() => void signOutFirebase()}
                className="rounded border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <span>
                <span className="font-semibold text-navy-900">
                  Public Access Active
                </span>{' '}
                · Sign in for personal AI guidance &amp; saved history
              </span>
              <button
                type="button"
                onClick={() => {
                  setDemoAssistantUnlocked(false);
                  handleNavigate('assistant');
                }}
                className="rounded border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                Sign In / Register
              </button>
            </div>
          )}

          {!isFirebaseAuthenticated && (
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Demo Preview Role:</span>
              <div
                role="group"
                aria-label="Preview user role"
                className="inline-flex rounded-md border border-slate-200 bg-white p-0.5"
              >
                {(
                  [
                    { id: 'user', label: 'User' },
                    { id: 'admin', label: 'Admin' },
                  ] as const
                ).map((roleOption) => {
                  const active = demoPreviewRole === roleOption.id;
                  return (
                    <button
                      key={roleOption.id}
                      type="button"
                      onClick={() => setDemoPreviewRole(roleOption.id)}
                      className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-navy-900 text-white'
                          : 'text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      {roleOption.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <main className="flex-1">{renderPage()}</main>

      <Footer
        isAdmin={isAdmin}
        canAccessLawyerDesk={canAccessLawyerDesk}
        onNavigate={handleNavigate}
      />
    </div>
  );
}
