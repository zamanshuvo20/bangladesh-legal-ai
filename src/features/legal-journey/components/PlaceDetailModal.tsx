import {
  CalendarCheck,
  ChevronRight,
  ClipboardList,
  Edit3,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  formatDisplayDate,
  formatDisplayTime,
  getPeopleForPlace,
  getVisitsForPlace,
} from '../journeyUtils';
import type { JourneyPerson, JourneyPlace, JourneyVisit } from '../types';
import { PlaceTypeIcon } from './PlacesView';
import { getVisitOutcomeBadgeClasses } from './VisitHistoryView';

interface PlaceDetailModalProps {
  place: JourneyPlace | null;
  visits: ReadonlyArray<JourneyVisit>;
  people?: ReadonlyArray<JourneyPerson>;
  language: Language;
  mutating: boolean;
  onClose: () => void;
  onEdit: (place: JourneyPlace) => void;
  onDelete: (placeId: string) => Promise<void>;
  onRecordVisitHere: (place: JourneyPlace) => void;
  onSelectVisit: (visit: JourneyVisit) => void;
  onSelectPerson?: (person: JourneyPerson) => void;
}

export function PlaceDetailModal({
  place,
  visits,
  people = [],
  language,
  mutating,
  onClose,
  onEdit,
  onDelete,
  onRecordVisitHere,
  onSelectVisit,
  onSelectPerson,
}: PlaceDetailModalProps) {
  const copy = JOURNEY_COPY[language];
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmingDelete(false);
    setActionError(null);
  }, [place?.id]);

  useEffect(() => {
    if (!place) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mutating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [place, mutating, onClose]);

  if (!place) return null;

  const placeVisits = getVisitsForPlace(visits, place);
  const placePeople = getPeopleForPlace(people, place.id);

  const handleConfirmDelete = async () => {
    setActionError(null);
    try {
      await onDelete(place.id);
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
        aria-labelledby="journey-place-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
              <PlaceTypeIcon type={place.type} className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">
                {copy.placeTypes[place.type]} ·{' '}
                <span className="tabular-nums">
                  {placeVisits.length} {copy.places.visitsCountLabel}
                </span>
              </p>
              <h2
                id="journey-place-detail-title"
                className="mt-1 text-lg font-bold text-navy-900 sm:text-xl"
              >
                {place.name}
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
          {place.address && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.places.detailAddress}</span>
              </p>
              <p className="mt-1 text-sm text-navy-900">{place.address}</p>
            </div>
          )}

          {place.instructions && (
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.places.detailInstructions}</span>
              </p>
              <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800">
                {place.instructions}
              </p>
            </div>
          )}

          {place.notes && (
            <div>
              <p className="text-xs font-semibold text-slate-600">
                {copy.places.detailNotes}
              </p>
              <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-700">
                {place.notes}
              </p>
            </div>
          )}

          <div className="border-t border-slate-200 pt-4">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
              <Users className="h-4 w-4 text-navy-700" aria-hidden="true" />
              <span>
                {copy.people.placePeopleHeading} ({placePeople.length})
              </span>
            </h3>
            {placePeople.length === 0 ? (
              <p className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-600">
                {copy.people.placeNoPeople}
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {placePeople.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => onSelectPerson?.(person)}
                    className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-left hover:border-slate-300 hover:bg-slate-50"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {person.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {copy.personRelations[person.relation]}
                        {person.role ? ` · ${person.role}` : ''}
                      </p>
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

          <div className="border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
                <CalendarCheck className="h-4 w-4 text-navy-700" aria-hidden="true" />
                <span>
                  {copy.places.detailVisitsHeading} ({placeVisits.length})
                </span>
              </h3>
              <button
                type="button"
                onClick={() => onRecordVisitHere(place)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.places.recordVisitHere}</span>
              </button>
            </div>

            {placeVisits.length === 0 ? (
              <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-600">
                {copy.places.detailNoVisits}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {placeVisits.map((visit) => (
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
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getVisitOutcomeBadgeClasses(
                            visit.outcome
                          )}`}
                        >
                          {copy.visitOutcomes[visit.outcome]}
                        </span>
                      </div>
                      {(visit.personMet || visit.discussion) && (
                        <p className="mt-1 line-clamp-1 text-xs text-slate-600">
                          {visit.personMet ? `${visit.personMet}: ` : ''}
                          {visit.discussion || visit.purpose || ''}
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
              aria-labelledby="journey-place-delete-title"
              className="rounded-xl border border-red-300 bg-red-50 p-4"
            >
              <p
                id="journey-place-delete-title"
                className="text-sm font-bold text-red-900"
              >
                {copy.places.deleteConfirmTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-red-800">
                {copy.places.deleteConfirmBody}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {mutating ? copy.detail.deleting : copy.places.confirmDelete}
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
            onClick={() => onEdit(place)}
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
