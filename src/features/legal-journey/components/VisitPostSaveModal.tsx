import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import { useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import type { JourneyVisit } from '../types';

export interface PostSavePromptState {
  visit: Pick<JourneyVisit, 'placeName' | 'nextAction' | 'visitDate'>;
  activityId?: string;
  activityTitle?: string;
  activityAlreadyDone?: boolean;
}

interface VisitPostSaveModalProps {
  state: PostSavePromptState | null;
  language: Language;
  mutating: boolean;
  onClose: () => void;
  onMarkActivityDone: (activityId: string) => Promise<void>;
  onCreateFollowUp: (
    visit: Pick<JourneyVisit, 'placeName' | 'nextAction' | 'visitDate'>
  ) => void;
}

export function VisitPostSaveModal({
  state,
  language,
  mutating,
  onClose,
  onMarkActivityDone,
  onCreateFollowUp,
}: VisitPostSaveModalProps) {
  const copy = JOURNEY_COPY[language];
  const [activityMarkedDone, setActivityMarkedDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!state) return null;

  const showMarkDoneOption =
    Boolean(state.activityId) && !state.activityAlreadyDone;
  const showFollowUpOption = Boolean(state.visit.nextAction?.trim());

  if (!showMarkDoneOption && !showFollowUpOption) return null;

  const handleMarkDone = async () => {
    if (!state.activityId) return;
    setError(null);
    try {
      await onMarkActivityDone(state.activityId);
      setActivityMarkedDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.states.errorTitle);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      onClick={() => {
        if (!mutating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="journey-post-save-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2
              id="journey-post-save-title"
              className="text-base font-bold text-navy-900"
            >
              {copy.visits.postSaveTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={mutating}
            onClick={onClose}
            aria-label={copy.visits.postSaveClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="text-xs font-medium text-slate-600">
            {copy.visits.postSaveSubtitle}
          </p>

          {showMarkDoneOption && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-navy-900">
                {copy.visits.markActivityDoneQuestion}
              </p>
              {state.activityTitle && (
                <p className="mt-1 text-xs text-slate-600">
                  {state.activityTitle}
                </p>
              )}
              <div className="mt-3">
                {activityMarkedDone ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.visits.markActivityDoneDoneLabel}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void handleMarkDone()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.visits.markActivityDoneYes}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {showFollowUpOption && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
              <p className="text-xs font-semibold text-blue-900">
                {copy.visits.detailNextAction}
              </p>
              <p className="mt-1 text-sm text-navy-900">
                {state.visit.nextAction}
              </p>
              <button
                type="button"
                disabled={mutating}
                onClick={() => onCreateFollowUp(state.visit)}
                className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-4 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
              >
                <span>{copy.visits.createFollowUpFromNextAction}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            disabled={mutating}
            onClick={onClose}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copy.visits.postSaveClose}
          </button>
        </div>
      </div>
    </div>
  );
}
