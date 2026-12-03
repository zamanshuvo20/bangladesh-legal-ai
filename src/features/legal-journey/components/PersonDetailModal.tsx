import {
  CalendarCheck,
  ChevronRight,
  Edit3,
  Mail,
  MapPin,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  formatDisplayDate,
  formatDisplayTime,
  getVisitsForPerson,
  sanitizePhoneForHref,
} from '../journeyUtils';
import type { JourneyPerson, JourneyVisit } from '../types';
import { PersonRelationIcon } from './PeopleView';
import { getVisitOutcomeBadgeClasses } from './VisitHistoryView';

interface PersonDetailModalProps {
  person: JourneyPerson | null;
  visits: ReadonlyArray<JourneyVisit>;
  language: Language;
  mutating: boolean;
  onClose: () => void;
  onEdit: (person: JourneyPerson) => void;
  onDelete: (personId: string) => Promise<void>;
  onRecordVisitWithPerson: (person: JourneyPerson) => void;
  onSelectVisit: (visit: JourneyVisit) => void;
}

export function PersonDetailModal({
  person,
  visits,
  language,
  mutating,
  onClose,
  onEdit,
  onDelete,
  onRecordVisitWithPerson,
  onSelectVisit,
}: PersonDetailModalProps) {
  const copy = JOURNEY_COPY[language];
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingDelete(false);
    setActionError(null);
  }, [person?.id]);

  useEffect(() => {
    if (!person) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mutating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [person, mutating, onClose]);

  if (!person) return null;

  const meetingHistory = getVisitsForPerson(visits, person.id);

  const handleConfirmDelete = async () => {
    setActionError(null);
    try {
      await onDelete(person.id);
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
        aria-labelledby="journey-person-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
              <PersonRelationIcon
                relation={person.relation}
                className="h-5 w-5"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">
                {copy.personRelations[person.relation]}
                {person.role ? ` · ${person.role}` : ''} ·{' '}
                <span className="tabular-nums">
                  {meetingHistory.length} {copy.people.meetingsCountLabel}
                </span>
              </p>
              <h2
                id="journey-person-detail-title"
                className="mt-1 text-lg font-bold text-navy-900 sm:text-xl"
              >
                {person.name}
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
          {(person.phone || person.email || person.placeName) && (
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
              {person.phone && (
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.people.detailPhone}</span>
                  </p>
                  <a
                    href={`tel:${sanitizePhoneForHref(person.phone)}`}
                    className="mt-1 inline-flex min-h-[36px] items-center text-sm font-semibold text-blue-800 underline-offset-2 hover:underline tabular-nums"
                  >
                    {person.phone}
                  </a>
                </div>
              )}

              {person.email && (
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.people.detailEmail}</span>
                  </p>
                  <a
                    href={`mailto:${person.email}`}
                    className="mt-1 inline-flex min-h-[36px] items-center break-all text-sm font-semibold text-blue-800 underline-offset-2 hover:underline"
                  >
                    {person.email}
                  </a>
                </div>
              )}

              {person.placeName && (
                <div className="sm:col-span-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.people.detailLinkedPlace}</span>
                  </p>
                  <p className="mt-1 text-sm font-medium text-navy-900">
                    {person.placeName}
                  </p>
                </div>
              )}
            </div>
          )}

          {person.notes && (
            <div>
              <p className="text-xs font-semibold text-slate-600">
                {copy.people.detailNotes}
              </p>
              <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700">
                {person.notes}
              </p>
            </div>
          )}

          <div className="border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
                <CalendarCheck
                  className="h-4 w-4 text-navy-700"
                  aria-hidden="true"
                />
                <span>
                  {copy.people.detailMeetingsHeading} ({meetingHistory.length})
                </span>
              </h3>
              <button
                type="button"
                onClick={() => onRecordVisitWithPerson(person)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.people.recordVisitWithPerson}</span>
              </button>
            </div>

            {meetingHistory.length === 0 ? (
              <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-600">
                {copy.people.detailNoMeetings}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {meetingHistory.map((visit) => (
                  <button
                    key={visit.id}
                    type="button"
                    onClick={() => onSelectVisit(visit)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left hover:border-slate-300 hover:bg-slate-50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-navy-900 tabular-nums">
                          {formatDisplayDate(visit.visitDate, language)}
                          {visit.visitTime
                            ? ` · ${formatDisplayTime(visit.visitTime)}`
                            : ''}
                        </span>
                        <span className="text-slate-600">
                          · {visit.placeName}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getVisitOutcomeBadgeClasses(
                            visit.outcome
                          )}`}
                        >
                          {copy.visitOutcomes[visit.outcome]}
                        </span>
                      </div>
                      {(visit.discussion || visit.purpose) && (
                        <p className="mt-1 line-clamp-1 text-xs text-slate-600">
                          {visit.discussion || visit.purpose}
                        </p>
                      )}
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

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
              aria-labelledby="journey-person-delete-title"
              className="rounded-xl border border-red-300 bg-red-50 p-4"
            >
              <p
                id="journey-person-delete-title"
                className="text-sm font-bold text-red-900"
              >
                {copy.people.deleteConfirmTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-red-800">
                {copy.people.deleteConfirmBody}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {mutating ? copy.detail.deleting : copy.people.confirmDelete}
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
            onClick={() => onEdit(person)}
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
