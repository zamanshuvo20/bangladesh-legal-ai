import {
  CheckCircle2,
  Clock,
  FileCheck2,
  Inbox,
  Scale,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  LetterVerificationRequest,
  LetterVerificationStatus,
  UserRole,
} from '../../types/legal';
import {
  filterLawyerDeskQueue,
  validateLawyerReviewInput,
} from '../../utils/lawyerDesk';

interface LawyerDeskPageProps {
  requests: LetterVerificationRequest[];
  reviewerRole: UserRole;
  reviewerEmail?: string | null;
  onVerifyRequest: (params: {
    requestId: string;
    verifiedLetter: string;
    reviewComments?: string;
  }) => Promise<void>;
}

export function LawyerDeskPage({
  requests,
  reviewerRole,
  reviewerEmail,
  onVerifyRequest,
}: LawyerDeskPageProps) {
  const [filter, setFilter] = useState<'all' | LetterVerificationStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftVerifiedLetter, setDraftVerifiedLetter] = useState('');
  const [draftComments, setDraftComments] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const filteredRequests = useMemo(
    () => filterLawyerDeskQueue(requests, filter),
    [requests, filter]
  );

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'Pending').length,
    [requests]
  );
  const verifiedCount = useMemo(
    () => requests.filter((r) => r.status === 'Verified').length,
    [requests]
  );

  const selectedRequest = useMemo(() => {
    if (!selectedId) {
      return filteredRequests[0] ?? null;
    }
    return (
      requests.find((r) => r.id === selectedId) ?? filteredRequests[0] ?? null
    );
  }, [requests, filteredRequests, selectedId]);

  useEffect(() => {
    if (!selectedRequest) {
      setDraftVerifiedLetter('');
      setDraftComments('');
      return;
    }
    setDraftVerifiedLetter(
      selectedRequest.verifiedLetter ?? selectedRequest.originalLetter
    );
    setDraftComments(selectedRequest.reviewComments ?? '');
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [selectedRequest?.id]);

  const handleSelectRequest = (req: LetterVerificationRequest) => {
    setSelectedId(req.id);
    setDraftVerifiedLetter(req.verifiedLetter ?? req.originalLetter);
    setDraftComments(req.reviewComments ?? '');
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    const validation = validateLawyerReviewInput({
      verifiedLetter: draftVerifiedLetter,
      reviewComments: draftComments,
    });
    if (!validation.valid || !validation.sanitized) {
      setErrorMsg(validation.error ?? 'Please check the reviewed letter text.');
      return;
    }

    setSaving(true);
    try {
      await onVerifyRequest({
        requestId: selectedRequest.id,
        verifiedLetter: validation.sanitized.verifiedLetter,
        reviewComments: validation.sanitized.reviewComments,
      });
      setSuccessMsg(
        `Verification saved for "${selectedRequest.title}". Status is now Verified.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save verification right now.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            {reviewerRole === 'admin'
              ? 'Administrator & Legal Review Access'
              : 'Approved Lawyer Workspace'}
            {reviewerEmail ? ` · ${reviewerEmail}` : ''}
          </p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-navy-900">
            Lawyer Desk
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Shared verification queue for user-submitted complaint letters. Open a pending request to review, refine, add optional comments, and mark it Verified.
          </p>
        </div>

        {/* Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter verification queue"
          className="inline-flex self-start rounded-lg border border-slate-200 bg-slate-50 p-1"
        >
          {(
            [
              { key: 'all', label: `All (${requests.length})` },
              { key: 'Pending', label: `Pending (${pendingCount})` },
              { key: 'Verified', label: `Verified (${verifiedCount})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.key)}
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

      {/* Queue + Review Workspace */}
      {filteredRequests.length === 0 ? (
        <div className="mt-8 rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Inbox className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-navy-900">
            No {filter === 'all' ? '' : `${filter} `}Verification Requests
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Submitted complaint letters awaiting lawyer verification will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-12">
          {/* Left Column: Shared Queue List */}
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-navy-900">
                Submitted Letters ({filteredRequests.length})
              </h2>
            </div>

            <ul className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredRequests.map((req) => {
                const isSelected = selectedRequest?.id === req.id;
                const isVerified = req.status === 'Verified';
                return (
                  <li key={req.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectRequest(req)}
                      className={`w-full px-5 py-4 text-left transition-colors ${
                        isSelected
                          ? 'bg-blue-50/60 border-l-4 border-l-blue-700'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-semibold text-navy-900 line-clamp-2">
                          {req.title}
                        </p>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            isVerified
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          {isVerified ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          )}
                          {req.status}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span>{req.complaintType}</span>
                        {req.requesterName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{req.requesterName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{req.createdAt}</span>
                      </div>

                      <p className="mt-2 text-xs font-medium text-blue-700">
                        {isSelected
                          ? 'Currently Open'
                          : isVerified
                          ? 'Open Verified Letter'
                          : 'Open & Review'}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Column: Review & Verify Workspace */}
          {selectedRequest && (
            <form
              onSubmit={(e) => void handleSubmitReview(e)}
              className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-navy-900">
                      {selectedRequest.title}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                        selectedRequest.status === 'Verified'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {selectedRequest.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Type: {selectedRequest.complaintType} · Language:{' '}
                    {selectedRequest.outputLanguage === 'bn'
                      ? 'Bangla (বাংলা)'
                      : 'English'}{' '}
                    · Submitted:{' '}
                    <span className="tabular-nums">{selectedRequest.createdAt}</span>
                  </p>
                  {(selectedRequest.requesterName ||
                    selectedRequest.designation ||
                    selectedRequest.workplaceName) && (
                    <p className="mt-1 text-xs text-slate-500">
                      {[
                        selectedRequest.requesterName,
                        selectedRequest.designation,
                        selectedRequest.workplaceName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Original Letter (Read-only Reference) */}
              <div className="mt-5">
                <p className="text-xs font-semibold text-slate-700">
                  Original User-Submitted Letter (Read-Only Reference)
                </p>
                <div className="mt-1.5 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/80 p-4">
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                    {selectedRequest.originalLetter}
                  </pre>
                </div>
              </div>

              {/* Editable Verified Letter */}
              <div className="mt-5">
                <label
                  htmlFor="lawyer-verified-letter-editor"
                  className="block text-xs font-semibold text-navy-900"
                >
                  Reviewed / Verified Letter (Editable)
                </label>
                <textarea
                  id="lawyer-verified-letter-editor"
                  rows={14}
                  value={draftVerifiedLetter}
                  onChange={(e) => setDraftVerifiedLetter(e.target.value)}
                  lang={selectedRequest.outputLanguage === 'bn' ? 'bn' : 'en'}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white p-4 text-sm leading-7 text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              {/* Optional Review Comments */}
              <div className="mt-5">
                <label
                  htmlFor="lawyer-review-comments"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Review Comments for User (Optional)
                </label>
                <textarea
                  id="lawyer-review-comments"
                  rows={3}
                  value={draftComments}
                  onChange={(e) => setDraftComments(e.target.value)}
                  placeholder="Optional guidance or explanation of changes made (visible to the letter submitter)..."
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  {errorMsg}
                </p>
              )}

              {successMsg && (
                <p
                  role="status"
                  className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
                >
                  {successMsg}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">
                  {selectedRequest.verifiedAt
                    ? `Last verified on ${selectedRequest.verifiedAt}`
                    : 'Clicking Verify saves your reviewed version and marks this request Verified.'}
                </p>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-navy-900 px-5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-navy-800 disabled:opacity-60"
                >
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                  {saving
                    ? 'Saving Verification...'
                    : selectedRequest.status === 'Verified'
                    ? 'Update Verified Letter'
                    : 'Verify Letter'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
