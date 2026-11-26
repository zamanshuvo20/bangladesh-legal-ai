import {
  Database,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ActChapter,
  AuthorizedLawyer,
  FaqItem,
  LegalChunkItem,
  SystemActivityItem,
  UserProfile,
  UserRole,
} from '../types/legal';
import {
  FAQ_CATEGORIES,
  validateFaqInput,
  type FaqMutationInput,
} from '../utils/faqValidation';
import { LegalDisclaimer } from './LegalDisclaimer';

interface AdminDashboardPageProps {
  isFirebaseAuthenticated: boolean;
  faqs: FaqItem[];
  onAddFaq: (faq: FaqMutationInput) => Promise<void> | void;
  onUpdateFaq: (id: string, faq: FaqMutationInput) => Promise<void> | void;
  onToggleFaqPublished: (id: string, published: boolean) => Promise<void> | void;
  onDeleteFaq: (id: string) => Promise<void> | void;
  chapters: ActChapter[];
  legalChunks: LegalChunkItem[];
  onAddSection: (
    chapterId: string,
    sectionNumber: string,
    titleEn: string,
    bodyEn: string
  ) => Promise<void> | void;
  lawyers: AuthorizedLawyer[];
  users: UserProfile[];
  onUpdateUserRole: (uid: string, role: UserRole) => Promise<void> | void;
  onToggleLawyerStatus: (id: string) => Promise<void> | void;
  onAddLawyer: (
    lawyer: Omit<AuthorizedLawyer, 'id' | 'joinedAt' | 'isDemo'>
  ) => Promise<void> | void;
  onSeedFirestore: () => Promise<{ seededCount: number }>;
  activityLogs: SystemActivityItem[];
}

type AdminTab = 'faqs' | 'documents' | 'lawyers' | 'users' | 'activity';

export function AdminDashboardPage({
  isFirebaseAuthenticated,
  faqs,
  onAddFaq,
  onUpdateFaq,
  onToggleFaqPublished,
  onDeleteFaq,
  chapters,
  legalChunks,
  onAddSection,
  lawyers,
  users,
  onUpdateUserRole,
  onToggleLawyerStatus,
  onAddLawyer,
  onSeedFirestore,
  activityLogs,
}: AdminDashboardPageProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('faqs');
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  // Bilingual FAQ form state (no automatic placeholder generation)
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqCategory, setFaqCategory] = useState<FaqItem['category']>(
    'Employment & Contracts'
  );
  const [faqQuestionEn, setFaqQuestionEn] = useState('');
  const [faqQuestionBn, setFaqQuestionBn] = useState('');
  const [faqAnswerEn, setFaqAnswerEn] = useState('');
  const [faqAnswerBn, setFaqAnswerBn] = useState('');
  const [faqReference, setFaqReference] = useState('');
  const [faqPublished, setFaqPublished] = useState<boolean>(false);
  const [faqSaving, setFaqSaving] = useState(false);
  const [faqError, setFaqError] = useState<string | null>(null);
  const [faqSuccess, setFaqSuccess] = useState<string | null>(null);
  const [confirmDeleteFaqId, setConfirmDeleteFaqId] = useState<string | null>(
    null
  );

  // Legal section form state
  const [targetChapterId, setTargetChapterId] = useState(chapters[0]?.id ?? '');
  const [secNum, setSecNum] = useState('');
  const [secTitle, setSecTitle] = useState('');
  const [secBody, setSecBody] = useState('');
  const [secError, setSecError] = useState<string | null>(null);

  // Lawyer form state
  const [lawyerUid, setLawyerUid] = useState('');
  const [lawyerName, setLawyerName] = useState('');
  const [barId, setBarId] = useState('');
  const [organization, setOrganization] = useState('');
  const [lawyerEmail, setLawyerEmail] = useState('');
  const [lawyerError, setLawyerError] = useState<string | null>(null);

  const resetFaqForm = () => {
    setEditingFaqId(null);
    setFaqCategory('Employment & Contracts');
    setFaqQuestionEn('');
    setFaqQuestionBn('');
    setFaqAnswerEn('');
    setFaqAnswerBn('');
    setFaqReference('');
    setFaqPublished(false);
    setFaqError(null);
  };

  const startEditingFaq = (faq: FaqItem) => {
    setEditingFaqId(faq.id);
    setFaqCategory(faq.category);
    setFaqQuestionEn(faq.questionEn);
    setFaqQuestionBn(faq.questionBn);
    setFaqAnswerEn(faq.answerEn);
    setFaqAnswerBn(faq.answerBn);
    setFaqReference(faq.legalReference);
    setFaqPublished(Boolean(faq.published));
    setFaqError(null);
    setFaqSuccess(null);
  };

  const handleSeed = async () => {
    setSeedMessage(null);
    setIsSeeding(true);
    try {
      const result = await onSeedFirestore();
      setSeedMessage(
        result.seededCount > 0
          ? `Seeded ${result.seededCount} demonstration documents into Cloud Firestore.`
          : 'Cloud Firestore already contains FAQ records; skipping seed.'
      );
    } catch (err) {
      setSeedMessage(
        err instanceof Error ? err.message : 'Failed to seed Cloud Firestore.'
      );
    } finally {
      setIsSeeding(false);
    }
  };

  const handleFaqSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFaqError(null);
    setFaqSuccess(null);

    const payload: FaqMutationInput = {
      category: faqCategory,
      questionEn: faqQuestionEn,
      questionBn: faqQuestionBn,
      answerEn: faqAnswerEn,
      answerBn: faqAnswerBn,
      legalReference: faqReference,
      published: faqPublished,
    };

    const validation = validateFaqInput(payload);
    if (!validation.valid) {
      setFaqError(validation.error);
      return;
    }

    setFaqSaving(true);
    try {
      if (editingFaqId) {
        await onUpdateFaq(editingFaqId, validation.data);
        setFaqSuccess('FAQ updated successfully.');
      } else {
        await onAddFaq(validation.data);
        setFaqSuccess(
          validation.data.published
            ? 'FAQ created and published.'
            : 'FAQ saved as unpublished draft.'
        );
      }
      resetFaqForm();
    } catch (err) {
      setFaqError(err instanceof Error ? err.message : 'Failed to save FAQ.');
    } finally {
      setFaqSaving(false);
    }
  };

  const handleTogglePublished = async (faq: FaqItem) => {
    setFaqError(null);
    setFaqSuccess(null);
    const nextPublished = !(faq.published === true);
    try {
      await onToggleFaqPublished(faq.id, nextPublished);
      setFaqSuccess(
        nextPublished
          ? 'FAQ published to public FAQ Library.'
          : 'FAQ unpublished and hidden from public FAQ Library.'
      );
    } catch (err) {
      setFaqError(
        err instanceof Error ? err.message : 'Failed to update publish status.'
      );
    }
  };

  const handleConfirmedDeleteFaq = async (faqId: string) => {
    setFaqError(null);
    setFaqSuccess(null);
    try {
      await onDeleteFaq(faqId);
      setConfirmDeleteFaqId(null);
      if (editingFaqId === faqId) {
        resetFaqForm();
      }
      setFaqSuccess('FAQ deleted.');
    } catch (err) {
      setFaqError(err instanceof Error ? err.message : 'Failed to delete FAQ.');
    }
  };

  const handleSectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !targetChapterId ||
      !secNum.trim() ||
      !secTitle.trim() ||
      !secBody.trim()
    ) {
      setSecError(
        'Chapter, section number, title, and excerpt body are required.'
      );
      return;
    }
    try {
      await onAddSection(
        targetChapterId,
        secNum.trim(),
        secTitle.trim(),
        secBody.trim()
      );
      setSecNum('');
      setSecTitle('');
      setSecBody('');
      setSecError(null);
    } catch (err) {
      setSecError(
        err instanceof Error ? err.message : 'Failed to save Labour Act section.'
      );
    }
  };

  const handleLawyerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !lawyerName.trim() ||
      !barId.trim() ||
      !organization.trim() ||
      !lawyerEmail.trim()
    ) {
      setLawyerError('All advocate credential fields are required.');
      return;
    }
    try {
      await onAddLawyer({
        uid: lawyerUid.trim() || undefined,
        fullName: lawyerName.trim(),
        barCouncilId: barId.trim(),
        organization: organization.trim(),
        email: lawyerEmail.trim(),
        role: 'legal_professional',
        status: 'active',
      });
      setLawyerUid('');
      setLawyerName('');
      setBarId('');
      setOrganization('');
      setLawyerEmail('');
      setLawyerError(null);
    } catch (err) {
      setLawyerError(
        err instanceof Error ? err.message : 'Failed to save advocate record.'
      );
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">
            System Administration ·{' '}
            {isFirebaseAuthenticated
              ? 'Cloud Firestore Live'
              : 'UI Preview Only'}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            Admin Management Console
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Manage bilingual FAQ entries, legal document collections, vector-ready legal chunks, authorized Bar Council advocates, and server-enforced user roles.
          </p>
        </div>

        {isFirebaseAuthenticated && (
          <button
            type="button"
            disabled={isSeeding}
            onClick={() => void handleSeed()}
            className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 whitespace-nowrap hover:bg-slate-50 disabled:opacity-50"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            {isSeeding ? 'Seeding Firestore...' : 'Seed Demo Data to Firestore'}
          </button>
        )}
      </div>

      {seedMessage && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
          {seedMessage}
        </div>
      )}

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Admin management sections"
        className="mt-6 inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1"
      >
        {(
          [
            { id: 'faqs', label: `Manage FAQs (${faqs.length})` },
            { id: 'documents', label: `Legal Documents (${chapters.length})` },
            { id: 'lawyers', label: `Authorized Lawyers (${lawyers.length})` },
            { id: 'users', label: `User Roles (${users.length})` },
            { id: 'activity', label: `System Activity (${activityLogs.length})` },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Manage FAQs */}
      {activeTab === 'faqs' && (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleFaqSubmit(e)}
            className="h-fit rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-navy-900">
                {editingFaqId ? 'Edit FAQ Entry' : 'Add Bilingual FAQ Entry'}
              </h2>
              {editingFaqId && (
                <button
                  type="button"
                  onClick={resetFaqForm}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="admin-faq-category"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Category
                </label>
                <select
                  id="admin-faq-category"
                  value={faqCategory}
                  onChange={(e) =>
                    setFaqCategory(e.target.value as FaqItem['category'])
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {FAQ_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="admin-faq-question-en"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Question (English)
                </label>
                <input
                  id="admin-faq-question-en"
                  type="text"
                  value={faqQuestionEn}
                  onChange={(e) => setFaqQuestionEn(e.target.value)}
                  placeholder="Enter worker question in English..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-faq-question-bn"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Question (Bangla)
                </label>
                <input
                  id="admin-faq-question-bn"
                  type="text"
                  value={faqQuestionBn}
                  onChange={(e) => setFaqQuestionBn(e.target.value)}
                  placeholder="বাংলায় প্রশ্ন লিখুন..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-faq-answer-en"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Answer (English)
                </label>
                <textarea
                  id="admin-faq-answer-en"
                  rows={3}
                  value={faqAnswerEn}
                  onChange={(e) => setFaqAnswerEn(e.target.value)}
                  placeholder="Enter plain-language explanation in English..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-faq-answer-bn"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Answer (Bangla)
                </label>
                <textarea
                  id="admin-faq-answer-bn"
                  rows={3}
                  value={faqAnswerBn}
                  onChange={(e) => setFaqAnswerBn(e.target.value)}
                  placeholder="বাংলায় উত্তর লিখুন..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-faq-ref"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Legal Reference
                </label>
                <input
                  id="admin-faq-ref"
                  type="text"
                  value={faqReference}
                  onChange={(e) => setFaqReference(e.target.value)}
                  placeholder="e.g., Bangladesh Labour Act, 2006 · Chapter IX, Section 108"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-faq-published"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Published Status
                </label>
                <select
                  id="admin-faq-published"
                  value={faqPublished ? 'published' : 'draft'}
                  onChange={(e) =>
                    setFaqPublished(e.target.value === 'published')
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value="draft">
                    Unpublished Draft (Admin Only)
                  </option>
                  <option value="published">
                    Published (Visible in Public FAQ Library)
                  </option>
                </select>
              </div>

              {faqError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {faqError}
                </p>
              )}

              {faqSuccess && (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                  {faqSuccess}
                </p>
              )}

              <button
                type="submit"
                disabled={faqSaving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {faqSaving
                  ? 'Saving FAQ...'
                  : editingFaqId
                  ? isFirebaseAuthenticated
                    ? 'Update FAQ in Firestore'
                    : 'Update FAQ in Session'
                  : faqPublished
                  ? isFirebaseAuthenticated
                    ? 'Create & Publish FAQ to Firestore'
                    : 'Create & Publish FAQ (Session)'
                  : isFirebaseAuthenticated
                  ? 'Save Draft FAQ to Firestore'
                  : 'Save Draft FAQ (Session)'}
              </button>
            </div>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {faqs.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
                No FAQ entries are currently loaded in Cloud Firestore. Use the bilingual form to create a draft or published FAQ.
              </div>
            ) : (
              faqs.map((faq) => {
                const isPublished = faq.published === true;
                const isConfirmingDelete = confirmDeleteFaqId === faq.id;

                return (
                  <div
                    key={faq.id}
                    className="rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-medium text-slate-500">
                            {faq.category} · {faq.legalReference}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              isPublished
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {isPublished ? 'Published' : 'Unpublished Draft'}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                            {faq.isDemo ? 'Demo' : 'Production (isDemo: false)'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-navy-900">
                          {faq.questionEn}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {faq.questionBn}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditingFaq(faq)}
                          aria-label={`Edit FAQ ${faq.questionEn}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleTogglePublished(faq)}
                          aria-label={`${
                            isPublished ? 'Unpublish' : 'Publish'
                          } FAQ ${faq.questionEn}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {isPublished ? (
                            <>
                              <EyeOff
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Unpublish
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              Publish
                            </>
                          )}
                        </button>

                        {!isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFaqId(faq.id)}
                            aria-label={`Delete FAQ ${faq.questionEn}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Delete
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleConfirmedDeleteFaq(faq.id)
                              }
                              className="rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFaqId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Manage Legal Documents & Vector Chunks */}
      {activeTab === 'documents' && (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleSectionSubmit(e)}
            className="h-fit rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
          >
            <h2 className="text-base font-semibold text-navy-900">
              Add Labour Act Section &amp; Vector Chunk
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="admin-doc-chapter"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Target Chapter
                </label>
                <select
                  id="admin-doc-chapter"
                  value={targetChapterId}
                  onChange={(e) => setTargetChapterId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {chapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.chapterNumber}: {ch.titleEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="admin-sec-num"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Section Number
                </label>
                <input
                  id="admin-sec-num"
                  type="text"
                  value={secNum}
                  onChange={(e) => setSecNum(e.target.value)}
                  placeholder="e.g., Section 117"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-sec-title"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Section Title
                </label>
                <input
                  id="admin-sec-title"
                  type="text"
                  value={secTitle}
                  onChange={(e) => setSecTitle(e.target.value)}
                  placeholder="e.g., Annual Leave with Wages"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-sec-body"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Section Text
                </label>
                <textarea
                  id="admin-sec-body"
                  rows={3}
                  value={secBody}
                  onChange={(e) => setSecBody(e.target.value)}
                  placeholder="Paste verified Gazette clause or demonstration excerpt..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              {secError && (
                <p className="text-xs font-medium text-red-700">{secError}</p>
              )}

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Save Section &amp; Queue Vector Chunk
              </button>
            </div>
          </form>

          <div className="space-y-4 lg:col-span-7">
            {chapters.map((chapter) => (
              <div
                key={chapter.id}
                className="rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-medium text-blue-700">
                      {chapter.chapterNumber}
                    </p>
                    <h3 className="mt-0.5 text-base font-semibold text-navy-900">
                      {chapter.titleEn}
                    </h3>
                  </div>
                  <span className="text-xs font-medium tabular-nums text-slate-500">
                    {chapter.sections.length} sections
                  </span>
                </div>
                <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-xs text-slate-700">
                  {chapter.sections.map((sec) => (
                    <li
                      key={sec.id}
                      className="flex items-center justify-between py-2"
                    >
                      <span>
                        <span className="font-mono font-semibold text-navy-900">
                          {sec.sectionNumber}
                        </span>{' '}
                        · {sec.titleEn}
                      </span>
                      <span className="text-slate-500">
                        {sec.isDemo ? 'Demo' : 'Verified'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
              <p className="font-semibold text-navy-900">
                Firestore Vector Search Preparation (`legal_chunks`)
              </p>
              <p className="mt-1 tabular-nums">
                {legalChunks.length} chunk documents tracked in `legal_chunks` ready for embedding generation and Firestore vector index configuration.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Manage Authorized Lawyers */}
      {activeTab === 'lawyers' && (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleLawyerSubmit(e)}
            className="h-fit rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4"
          >
            <h2 className="text-base font-semibold text-navy-900">
              Register Legal Aid Advocate
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="admin-lawyer-uid"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Firebase Auth UID (Optional)
                </label>
                <input
                  id="admin-lawyer-uid"
                  type="text"
                  value={lawyerUid}
                  onChange={(e) => setLawyerUid(e.target.value)}
                  placeholder="Link user UID for direct Firestore RBAC"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-lawyer-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Full Name
                </label>
                <input
                  id="admin-lawyer-name"
                  type="text"
                  value={lawyerName}
                  onChange={(e) => setLawyerName(e.target.value)}
                  placeholder="Adv. Name"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-lawyer-bar"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Bar Council Enrollment ID
                </label>
                <input
                  id="admin-lawyer-bar"
                  type="text"
                  value={barId}
                  onChange={(e) => setBarId(e.target.value)}
                  placeholder="e.g., DBC-2021-8830"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-lawyer-org"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Legal Aid Organization
                </label>
                <input
                  id="admin-lawyer-org"
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Organization name"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-lawyer-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Official Email
                </label>
                <input
                  id="admin-lawyer-email"
                  type="email"
                  value={lawyerEmail}
                  onChange={(e) => setLawyerEmail(e.target.value)}
                  placeholder="advocate@example.org"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              {lawyerError && (
                <p className="text-xs font-medium text-red-700">
                  {lawyerError}
                </p>
              )}

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Advocate Record
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white lg:col-span-8">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Advocate</th>
                  <th className="px-4 py-3">Bar ID</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lawyers.map((lawyer) => (
                  <tr key={lawyer.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">
                        {lawyer.fullName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {lawyer.organization}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">
                      {lawyer.barCouncilId}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      <span
                        className={
                          lawyer.status === 'active'
                            ? 'text-emerald-700'
                            : lawyer.status === 'pending_verification'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }
                      >
                        {lawyer.status === 'active'
                          ? 'Active'
                          : lawyer.status === 'pending_verification'
                          ? 'Pending Verification'
                          : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void onToggleLawyerStatus(lawyer.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {lawyer.status === 'active' ? (
                          <>
                            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                            Suspend
                          </>
                        ) : (
                          <>
                            <UserCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Activate
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Admin-Controlled User Role Assignment */}
      {activeTab === 'users' && (
        <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">User Email &amp; UID</th>
                <th className="px-4 py-3">Current Role</th>
                <th className="px-4 py-3 text-right">Assign Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-4 py-8 text-center text-xs text-slate-500"
                  >
                    {isFirebaseAuthenticated
                      ? 'No registered user profiles found in Firestore yet.'
                      : 'Sign in with an Admin Firebase account to manage live user roles.'}
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy-900">{u.email}</p>
                      <p className="font-mono text-xs text-slate-500">{u.uid}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-navy-800">
                      {u.role}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <label htmlFor={`role-${u.uid}`} className="sr-only">
                        Assign role for {u.email}
                      </label>
                      <select
                        id={`role-${u.uid}`}
                        value={u.role}
                        onChange={(e) =>
                          void onUpdateUserRole(
                            u.uid,
                            e.target.value as UserRole
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
                      >
                        <option value="worker">worker</option>
                        <option value="legal_professional">
                          legal_professional
                        </option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 5: System Activity */}
      {activeTab === 'activity' && (
        <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activityLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                    {log.timestamp}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-navy-900">
                    {log.actor}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {log.target}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <LegalDisclaimer className="mt-8" />
    </section>
  );
}
