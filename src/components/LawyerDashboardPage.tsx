import { CheckCircle2, Flag, Lock, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getFirebaseIntegrationStatus } from '../services/firebaseReady';
import type { LawyerReviewItem, ReviewStatus } from '../types/legal';
import { computeReviewStats } from '../utils/legalSearch';
import { LegalDisclaimer } from './LegalDisclaimer';

interface LawyerDashboardPageProps {
  reviews: LawyerReviewItem[];
  isFirebaseAuthenticated: boolean;
  onUpdateReview: (
    id: string,
    status: ReviewStatus,
    reviewerNotes: string
  ) => Promise<void> | void;
  onExitRolePreview: () => void;
}

type StatusFilter = 'all' | ReviewStatus;

export function LawyerDashboardPage({
  reviews,
  isFirebaseAuthenticated,
  onUpdateReview,
  onExitRolePreview,
}: LawyerDashboardPageProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(reviews[0]?.id ?? '');
  const [notesDraft, setNotesDraft] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const stats = useMemo(() => computeReviewStats(reviews), [reviews]);
  const firebaseStatus = getFirebaseIntegrationStatus();

  const filteredReviews = useMemo(() => {
    if (statusFilter === 'all') return reviews;
    return reviews.filter((item) => item.status === statusFilter);
  }, [reviews, statusFilter]);

  const activeItem =
    filteredReviews.find((r) => r.id === selectedId) ??
    filteredReviews[0] ??
    null;

  const handleSelectItem = (item: LawyerReviewItem) => {
    setSelectedId(item.id);
    setNotesDraft(item.reviewerNotes ?? '');
    setValidationError(null);
  };

  const handleAction = async (nextStatus: 'validated' | 'flagged') => {
    if (!activeItem || isSaving) return;
    const trimmedNotes = notesDraft.trim();
    if (nextStatus === 'flagged' && !trimmedNotes) {
      setValidationError(
        'Please enter a brief review note explaining why this AI draft is flagged.'
      );
      return;
    }

    setValidationError(null);
    setIsSaving(true);
    try {
      await onUpdateReview(
        activeItem.id,
        nextStatus,
        trimmedNotes ||
          (nextStatus === 'validated'
            ? 'Reviewed against loaded Act text.'
            : '')
      );
    } catch (err) {
      setValidationError(
        err instanceof Error
          ? err.message
          : 'Failed to save validation decision to Firestore.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      {/* Header & Auth Readiness Strip */}
      <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">
            Legal Professional Validation Desk ·{' '}
            {isFirebaseAuthenticated ? 'Cloud Firestore Live' : 'UI Preview Only'}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            Lawyer Verification Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Review AI-generated legal drafts, inspect cited sections, and validate or flag outputs before public FAQ inclusion.
          </p>
        </div>

        <button
          type="button"
          onClick={onExitRolePreview}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
        >
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          {isFirebaseAuthenticated ? 'Sign Out' : 'Exit Advocate Preview'}
        </button>
      </div>

      {/* Firebase Auth & Firestore Status Notice */}
      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-semibold text-navy-900">
              Firebase Status:
            </span>{' '}
            {firebaseStatus.note}
          </p>
          <span className="font-mono text-slate-500 shrink-0">
            {isFirebaseAuthenticated ? 'Firestore Persisted' : 'UI Preview Only'}
          </span>
        </div>
      </div>

      {/* Overview KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Responses</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-navy-900">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-amber-700">Pending Review</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-navy-900">
            {stats.pending}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-emerald-700">Validated</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-navy-900">
            {stats.validated}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-red-700">Flagged</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-navy-900">
            {stats.flagged}
          </p>
        </div>
      </div>

      {/* Segmented Status Filter */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter responses by review status"
          className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1"
        >
          {(
            [
              { id: 'all', label: `All (${stats.total})` },
              { id: 'pending', label: `Pending (${stats.pending})` },
              { id: 'validated', label: `Validated (${stats.validated})` },
              { id: 'flagged', label: `Flagged (${stats.flagged})` },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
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
      </div>

      {/* Two-Column Review Workspace */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Queue List */}
        <div className="space-y-2.5 lg:col-span-5">
          {filteredReviews.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              No AI responses in this status category.
            </div>
          ) : (
            filteredReviews.map((item) => {
              const selected = item.id === activeItem?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    selected
                      ? 'border-blue-700 bg-navy-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-500">
                      {item.id} · {item.language.toUpperCase()}
                    </span>
                    <span
                      className={`font-semibold ${
                        item.status === 'validated'
                          ? 'text-emerald-700'
                          : item.status === 'flagged'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {item.status === 'validated'
                        ? 'Validated'
                        : item.status === 'flagged'
                        ? 'Flagged'
                        : 'Pending'}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-semibold text-navy-900">
                    {item.query}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {item.submittedBy} · {item.submittedAt}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Review Inspector */}
        <div className="lg:col-span-7">
          {activeItem ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <p className="text-xs font-medium text-slate-500">
                  Review Record {activeItem.id} · {activeItem.submittedAt} ·{' '}
                  {activeItem.isDemo ? 'Demo Record' : 'Firestore Record'}
                </p>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    activeItem.status === 'validated'
                      ? 'text-emerald-700'
                      : activeItem.status === 'flagged'
                      ? 'text-red-700'
                      : 'text-amber-700'
                  }`}
                >
                  {activeItem.status === 'validated' && (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {activeItem.status === 'flagged' && (
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {activeItem.status === 'pending' && (
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Status:{' '}
                  {activeItem.status.charAt(0).toUpperCase() +
                    activeItem.status.slice(1)}
                </span>
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold text-slate-500">
                  Research Query
                </p>
                <h2 className="mt-1 text-base font-semibold text-navy-900">
                  {activeItem.query}
                </h2>
              </div>

              <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-semibold text-slate-500">
                  AI Draft Output
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                  {activeItem.aiResponse}
                </p>
                <p className="mt-3 text-xs font-medium text-blue-700">
                  Cited Sections: {activeItem.citedSections.join(' · ')}
                </p>
              </div>

              <div className="mt-5">
                <label
                  htmlFor="lawyer-review-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Advocate Review Notes
                </label>
                <textarea
                  id="lawyer-review-notes"
                  rows={3}
                  value={notesDraft || activeItem.reviewerNotes || ''}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Document statutory verification notes, Gazette cross-references, or corrections required..."
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {validationError && (
                  <p className="mt-1.5 text-xs font-medium text-red-700">
                    {validationError}
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleAction('validated')}
                  className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {isSaving ? 'Saving...' : 'Validate Response'}
                </button>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleAction('flagged')}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                >
                  <Flag className="h-4 w-4" aria-hidden="true" />
                  Flag for Correction
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              Select an AI response from the left queue to inspect citations and record verification.
            </div>
          )}
        </div>
      </div>

      <LegalDisclaimer className="mt-8" />
    </section>
  );
}
