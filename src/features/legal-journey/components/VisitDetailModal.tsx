import {
  ArrowRight,
  Calendar,
  Edit3,
  FileCheck2,
  FileInput,
  Link2,
  MapPin,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import { formatDisplayDate, formatDisplayTime } from '../journeyUtils';
import type { JourneyVisit } from '../types';
import { getVisitOutcomeBadgeClasses } from './VisitHistoryView';

interface VisitDetailModalProps {
  visit: JourneyVisit | null;
  language: Language;
  mutating: boolean;
  onClose: () => void;
  onEdit: (visit: JourneyVisit) => void;
  onDelete: (visitId: string) => Promise<void>;
  onCreateFollowUpFromVisit: (visit: JourneyVisit) => void;
}

export function VisitDetailModal({
  visit,
  language,
  mutating,
  onClose,
  onEdit,
  onDelete,
  onCreateFollowUpFromVisit,
}: VisitDetailModalProps) {
  const copy = JOURNEY_COPY[language];
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingDelete(false);
    setActionError(null);
  }, [visit?.id]);

  useEffect(() => {
    if (!visit) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mutating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visit, mutating, onClose]);

  if (!visit) return null;

  const formattedDate = formatDisplayDate(visit.visitDate, language);
  const formattedTime = formatDisplayTime(visit.visitTime);

  const handleConfirmDelete = async () => {
    setActionError(null);
    try {
      await onDelete(visit.id);
      onClose();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.states.errorTitle
      );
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
        aria-labelledby="journey-visit-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  {copy.visits.detailTitle}
                </span>
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getVisitOutcomeBadgeClasses(
                    visit.outcome
                  )}`}
                >
                  {copy.visitOutcomes[visit.outcome]}
                </span>
              </div>
              <h2
                id="journey-visit-detail-title"
                className="mt-1 text-lg font-bold text-navy-900 sm:text-xl"
              >
                {visit.placeName}
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={mutating}
            onClick={onClose}
            aria-label={copy.detail.close}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.detail.dateAndTime}</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-navy-900 tabular-nums">
                {formattedDate}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                {formattedTime || copy.detail.noTimeSet}
              </p>
            </div>

            {visit.personMet && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.visits.detailPersonMet}</span>
                </p>
                <p className="mt-1 text-sm font-semibold text-navy-900">
                  {visit.personMet}
                </p>
                {visit.personRole && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    {visit.personRole}
                  </p>
                )}
              </div>
            )}

            {visit.purpose && (
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-500">
                  {copy.visits.detailPurpose}
                </p>
                <p className="mt-1 text-sm text-slate-800">{visit.purpose}</p>
              </div>
            )}

            {visit.activityId && (
              <div className="sm:col-span-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800">
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.visits.detailLinkedActivity}</span>
                </p>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-600">
              {copy.visits.detailDiscussion}
            </p>
            <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700">
              {visit.discussion || copy.visits.detailNoDiscussion}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.visits.detailDocsSubmitted}</span>
              </p>
              {visit.documentsSubmitted.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  {copy.visits.detailNoDocs}
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {visit.documentsSubmitted.map((item, idx) => (
                    <li
                      key={`${item}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <FileInput className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.visits.detailDocsReceived}</span>
              </p>
              {visit.documentsReceived.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  {copy.visits.detailNoDocs}
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {visit.documentsReceived.map((item, idx) => (
                    <li
                      key={`${item}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {visit.nextAction && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
              <p className="text-xs font-semibold text-blue-900">
                {copy.visits.detailNextAction}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-navy-900">
                {visit.nextAction}
              </p>
              <button
                type="button"
                onClick={() => onCreateFollowUpFromVisit(visit)}
                className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50"
              >
                <span>{copy.visits.createFollowUp}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {actionError && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {actionError}
            </p>
          )}

          {confirmingDelete && (
            <div
              role="alertdialog"
              aria-labelledby="journey-visit-delete-title"
              className="rounded-xl border border-red-300 bg-red-50 p-4"
            >
              <p
                id="journey-visit-delete-title"
                className="text-sm font-bold text-red-900"
              >
                {copy.visits.deleteConfirmTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-red-800">
                {copy.visits.deleteConfirmBody}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {mutating ? copy.detail.deleting : copy.visits.confirmDelete}
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {copy.detail.cancelDelete}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            disabled={mutating || confirmingDelete}
            onClick={() => setConfirmingDelete(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{copy.detail.delete}</span>
          </button>

          <button
            type="button"
            disabled={mutating}
            onClick={() => onEdit(visit)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            <span>{copy.detail.edit}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
