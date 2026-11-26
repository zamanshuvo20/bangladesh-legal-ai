import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { AdminDashboardPage } from './components/AdminDashboardPage';
import { AiAssistantPage } from './components/AiAssistantPage';
import { FaqLibraryPage } from './components/FaqLibraryPage';
import { Footer } from './components/Footer';
import { LabourActBrowserPage } from './components/LabourActBrowserPage';
import { LandingPage } from './components/LandingPage';
import { LawyerDashboardPage } from './components/LawyerDashboardPage';
import { Navbar } from './components/Navbar';
import { RoleAccessGate } from './components/RoleAccessGate';
import {
  DEMO_ACTIVITY_LOGS,
  DEMO_CHAPTERS,
  DEMO_CHAT_SESSIONS,
  DEMO_FAQS,
  DEMO_LAWYER_REVIEWS,
  DEMO_LAWYERS,
} from './data/demoData';
import { signOutFirebase } from './services/authService';
import { auth } from './services/firebase';
import {
  createAuthorizedLawyerInFirestore,
  createFaqInFirestore,
  createLabourSectionInFirestore,
  deleteFaqInFirestore,
  ensureUserProfile,
  seedDemoContentToFirestore,
  setFaqPublishedInFirestore,
  submitValidationDecisionInFirestore,
  subscribeAiResponses,
  subscribeAllFaqsForAdmin,
  subscribeAllUsers,
  subscribeAuthorizedLawyers,
  subscribeLegalChunks,
  subscribePublicLabourSections,
  subscribePublishedFaqs,
  subscribeValidationFeedback,
  toggleLawyerStatusInFirestore,
  updateFaqInFirestore,
  updateUserRoleAsAdmin,
} from './services/firestoreService';
import {
  filterPublicFaqs,
  validateFaqInput,
  type FaqMutationInput,
} from './utils/faqValidation';
import type {
  ActChapter,
  AppPage,
  AuthorizedLawyer,
  ChatSessionSummary,
  FaqItem,
  FaqLoadStatus,
  Language,
  LawyerReviewItem,
  LegalChunkItem,
  ReviewStatus,
  SystemActivityItem,
  UserProfile,
  UserRole,
} from './types/legal';
import { canAccessPage, resolveFaqViewState } from './utils/legalSearch';
import { resolveEffectiveUserRole } from './utils/adminAuth';

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('landing');
  const [language, setLanguage] = useState<Language>('en');

  // Real Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Strictly separated UI Demonstration Preview Role (never grants real Firebase/Gemini access)
  const [demoPreviewRole, setDemoPreviewRole] = useState<UserRole>('worker');

  // Explicit FAQ data source management (never silently fall back to DEMO_FAQS)
  const [firestoreFaqs, setFirestoreFaqs] = useState<FaqItem[]>([]);
  const [adminFirestoreFaqs, setAdminFirestoreFaqs] = useState<FaqItem[]>([]);
  const [faqStatus, setFaqStatus] = useState<FaqLoadStatus>('loading');
  const [faqError, setFaqError] = useState<string | null>(null);
  const [faqDemoMode, setFaqDemoMode] = useState<boolean>(false);
  const [faqRetryCount, setFaqRetryCount] = useState<number>(0);
  const [sessionDemoFaqs, setSessionDemoFaqs] = useState<FaqItem[]>(
    DEMO_FAQS.map((item) => ({ ...item, published: true }))
  );

  // Other workspace collections
  const [chapters, setChapters] = useState<ActChapter[]>(DEMO_CHAPTERS);
  const [chatSessions, setChatSessions] =
    useState<ChatSessionSummary[]>(DEMO_CHAT_SESSIONS);
  const [reviews, setReviews] =
    useState<LawyerReviewItem[]>(DEMO_LAWYER_REVIEWS);
  const [lawyers, setLawyers] = useState<AuthorizedLawyer[]>(DEMO_LAWYERS);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [legalChunks, setLegalChunks] = useState<LegalChunkItem[]>([]);
  const [activityLogs, setActivityLogs] =
    useState<SystemActivityItem[]>(DEMO_ACTIVITY_LOGS);

  const faqView = resolveFaqViewState({
    status: faqStatus,
    firestoreFaqs,
    demoFaqs: filterPublicFaqs(sessionDemoFaqs),
    demoModeEnabled: faqDemoMode,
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

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
        } catch (err) {
          console.error('Failed to resolve user profile:', err);
          setUserProfile({
            uid: user.uid,
            email: user.email ?? '',
            displayName: user.displayName ?? undefined,
            role: 'worker',
          });
        }
      } else {
        setUserProfile(null);
        setUsers([]);
        setAdminFirestoreFaqs([]);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // Public Firestore FAQ subscription (explicit loading/firestore/empty/error states)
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
        if (liveChapters.length > 0) {
          setChapters(liveChapters);
        }
      },
      (err) => {
        console.warn('Firestore sections subscription notice:', err.message);
      }
    );

    return () => {
      unsubSections();
    };
  }, []);

  // Role-gated Firestore subscriptions (only when authenticated & verified)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) {
      return;
    }

    const unsubs: Array<() => void> = [];

    if (
      firebaseUser.emailVerified &&
      (userProfile.role === 'legal_professional' ||
        userProfile.role === 'admin')
    ) {
      unsubs.push(
        subscribeAiResponses(
          (liveReviews) => {
            if (liveReviews.length > 0) {
              setReviews(liveReviews);
            }
          },
          (err) => console.warn('ai_responses listener notice:', err.message)
        )
      );

      unsubs.push(
        subscribeValidationFeedback(
          (feedbackItems) => {
            if (feedbackItems.length > 0) {
              setActivityLogs((prev) => {
                const mapped: SystemActivityItem[] = feedbackItems.map((f) => ({
                  id: f.id,
                  actor: f.reviewerName,
                  actorRole: 'legal_professional',
                  action:
                    f.decision === 'validated'
                      ? 'Validated AI response'
                      : 'Flagged AI response',
                  target: `Review #${f.responseId}`,
                  timestamp: f.createdAt,
                  category: 'review',
                  isDemo: false,
                }));
                return [...mapped, ...prev.filter((p) => p.isDemo)];
              });
            }
          },
          (err) =>
            console.warn('validation_feedback listener notice:', err.message)
        )
      );

      unsubs.push(
        subscribeLegalChunks(
          (chunks) => setLegalChunks(chunks),
          (err) => console.warn('legal_chunks listener notice:', err.message)
        )
      );
    }

    if (firebaseUser.emailVerified && userProfile.role === 'admin') {
      unsubs.push(
        subscribeAuthorizedLawyers(
          (liveLawyers) => {
            if (liveLawyers.length > 0) {
              setLawyers(liveLawyers);
            }
          },
          (err) =>
            console.warn('authorized_lawyers listener notice:', err.message)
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
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, userProfile]);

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
          : effectiveRole === 'legal_professional'
          ? 'Legal Professional (UI Preview)'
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateReview = async (
    id: string,
    status: ReviewStatus,
    reviewerNotes: string
  ) => {
    const reviewerName =
      userProfile?.displayName ||
      userProfile?.email ||
      'Advocate Reviewer (UI Preview)';

    if (isFirebaseAuthenticated && (status === 'validated' || status === 'flagged')) {
      await submitValidationDecisionInFirestore({
        responseId: id,
        decision: status,
        notes: reviewerNotes,
        reviewerName,
      });
    } else {
      const now = new Date().toISOString().slice(0, 10);
      setReviews((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status,
                reviewerName,
                reviewerNotes,
                reviewedAt: now,
              }
            : item
        )
      );
    }

    recordActivity(
      status === 'validated'
        ? 'Validated AI draft response'
        : 'Flagged AI draft response',
      `Review #${id}`,
      'review'
    );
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
    const targetChapter = chapters.find((c) => c.id === chapterId) ?? chapters[0];
    if (isFirebaseAuthenticated && targetChapter) {
      await createLabourSectionInFirestore({
        chapter: targetChapter,
        sectionNumber,
        titleEn,
        bodyEn,
      });
    } else {
      const newSecId = `sec-${Date.now()}`;
      setChapters((prev) =>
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
      'Added Labour Act section',
      `${sectionNumber} · ${titleEn}`,
      'document'
    );
  };

  const handleToggleLawyerStatus = async (id: string) => {
    const target = lawyers.find((l) => l.id === id);
    if (isFirebaseAuthenticated && target) {
      await toggleLawyerStatusInFirestore(id, target.status);
    } else {
      setLawyers((prev) =>
        prev.map((lawyer) =>
          lawyer.id === id
            ? {
                ...lawyer,
                status: lawyer.status === 'active' ? 'suspended' : 'active',
              }
            : lawyer
        )
      );
    }
    recordActivity(
      target?.status === 'active'
        ? 'Suspended advocate access'
        : 'Activated advocate access',
      target?.fullName ?? id,
      'lawyer'
    );
  };

  const handleAddLawyer = async (
    lawyer: Omit<AuthorizedLawyer, 'id' | 'joinedAt' | 'isDemo'>
  ) => {
    if (isFirebaseAuthenticated) {
      await createAuthorizedLawyerInFirestore(lawyer);
    } else {
      const created: AuthorizedLawyer = {
        ...lawyer,
        id: `law-${Date.now()}`,
        joinedAt: new Date().toISOString().slice(0, 10),
        isDemo: true,
      };
      setLawyers((prev) => [created, ...prev]);
    }
    recordActivity('Registered advocate record', lawyer.fullName, 'lawyer');
  };

  const handleUpdateUserRole = async (uid: string, role: UserRole) => {
    await updateUserRoleAsAdmin(uid, role);
    recordActivity('Updated user role', `${uid} -> ${role}`, 'lawyer');
  };

  const renderPage = () => {
    if (activePage === 'landing') {
      return (
        <LandingPage
          language={language}
          onLanguageChange={setLanguage}
          onNavigate={handleNavigate}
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
          chapters={chapters}
          language={language}
          onLanguageChange={setLanguage}
        />
      );
    }

    if (activePage === 'assistant') {
      if (!canAccessPage(effectiveRole, 'assistant')) {
        return (
          <RoleAccessGate
            targetPage="assistant"
            requiredRole="legal_professional"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={(role) => setDemoPreviewRole(role)}
            onReturnToWorker={() => handleNavigate('faq')}
          />
        );
      }
      return (
        <AiAssistantPage
          sessions={chatSessions}
          onUpdateSessions={setChatSessions}
          language={language}
          onLanguageChange={setLanguage}
          userRole={effectiveRole}
          isFirebaseAuthenticated={isFirebaseAuthenticated}
          userLabel={
            userProfile?.displayName ||
            userProfile?.email ||
            'Legal Aid Researcher'
          }
          onRecordActivity={(action, target) =>
            recordActivity(action, target, 'assistant')
          }
        />
      );
    }

    if (activePage === 'lawyer') {
      if (!canAccessPage(effectiveRole, 'lawyer')) {
        return (
          <RoleAccessGate
            targetPage="lawyer"
            requiredRole="legal_professional"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={(role) => setDemoPreviewRole(role)}
            onReturnToWorker={() => handleNavigate('faq')}
          />
        );
      }
      return (
        <LawyerDashboardPage
          reviews={reviews}
          isFirebaseAuthenticated={isFirebaseAuthenticated}
          onUpdateReview={handleUpdateReview}
          onExitRolePreview={() => {
            if (isFirebaseAuthenticated) {
              void signOutFirebase();
            } else {
              setDemoPreviewRole('worker');
            }
          }}
        />
      );
    }

    if (activePage === 'admin') {
      if (!canAccessPage(effectiveRole, 'admin')) {
        return (
          <RoleAccessGate
            targetPage="admin"
            requiredRole="admin"
            currentRole={effectiveRole}
            firebaseUser={firebaseUser}
            onActivateDemoRole={(role) => setDemoPreviewRole(role)}
            onReturnToWorker={() => handleNavigate('faq')}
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
          chapters={chapters}
          legalChunks={legalChunks}
          onAddSection={handleAddSection}
          lawyers={lawyers}
          users={users}
          onUpdateUserRole={handleUpdateUserRole}
          onToggleLawyerStatus={handleToggleLawyerStatus}
          onAddLawyer={handleAddLawyer}
          onSeedFirestore={seedDemoContentToFirestore}
          activityLogs={activityLogs}
        />
      );
    }

    return null;
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <Navbar activePage={activePage} onNavigate={handleNavigate} />

      {/* Workspace Auth & Demonstration Role Bar (strictly below the Top Bar) */}
      <div className="border-b border-slate-200 bg-slate-50/70">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6 lg:px-8">
          {isFirebaseAuthenticated && firebaseUser && userProfile ? (
            <div className="flex flex-wrap items-center gap-3 text-slate-700">
              <span>
                <span className="font-semibold text-navy-900">
                  Firebase Signed In:
                </span>{' '}
                {firebaseUser.email} · Server Role:{' '}
                <span className="font-mono font-semibold text-blue-700">
                  {userProfile.role}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void signOutFirebase()}
                className="rounded border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <p className="text-slate-600">
              <span className="font-semibold text-navy-900">
                Firebase Connected (Not Signed In):
              </span>{' '}
              Public library active · UI Preview Role does not grant real auth
            </p>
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
                    { id: 'worker', label: 'Worker' },
                    { id: 'legal_professional', label: 'Legal Professional' },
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

      <Footer onNavigate={handleNavigate} />
    </div>
  );
}
