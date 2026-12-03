import { Plus, Trash2, UserPlus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  VISIT_DISCUSSION_MAX_LENGTH,
  VISIT_DOC_ITEM_MAX_LENGTH,
  VISIT_DOC_LIST_MAX_ITEMS,
  VISIT_NEXT_ACTION_MAX_LENGTH,
  VISIT_PERSON_NAME_MAX_LENGTH,
  VISIT_PERSON_ROLE_MAX_LENGTH,
  VISIT_PLACE_NAME_MAX_LENGTH,
  VISIT_PURPOSE_MAX_LENGTH,
  getLocalTodayDateString,
  isPersonNameAlreadySaved,
  validateVisitInput,
  type VisitValidationResult,
} from '../journeyUtils';
import {
  JOURNEY_VISIT_OUTCOMES,
  type CreateJourneyVisitInput,
  type JourneyPerson,
  type JourneyPlace,
  type JourneyVisit,
  type JourneyVisitOutcome,
} from '../types';

export interface VisitPrefillDraft {
  placeId?: string;
  placeName?: string;
  activityId?: string;
  visitDate?: string;
  purpose?: string;
  personId?: string;
  personMet?: string;
  personRole?: string;
}

export interface SavePersonFromVisitDraft {
  name: string;
  role?: string;
  placeId?: string;
  placeName?: string;
}

interface VisitFormModalProps {
  open: boolean;
  language: Language;
  places: ReadonlyArray<JourneyPlace>;
  people?: ReadonlyArray<JourneyPerson>;
  initialVisit: JourneyVisit | null;
  prefillDraft?: VisitPrefillDraft | null;
  linkedPersonOverride?: {
    personId: string;
    name: string;
    role?: string;
  } | null;
  pauseEscape?: boolean;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (input: CreateJourneyVisitInput) => Promise<void>;
  onSavePersonFromVisit?: (draft: SavePersonFromVisitDraft) => void;
}

const CUSTOM_PLACE_VALUE = '__custom__';
const CUSTOM_PERSON_VALUE = '__custom_person__';

export function VisitFormModal({
  open,
  language,
  places,
  people = [],
  initialVisit,
  prefillDraft,
  linkedPersonOverride,
  pauseEscape = false,
  submitting,
  onClose,
  onSubmit,
  onSavePersonFromVisit,
}: VisitFormModalProps) {
  const copy = JOURNEY_COPY[language];
  const isEditing = Boolean(initialVisit);

  const [selectedPlaceOption, setSelectedPlaceOption] =
    useState<string>(CUSTOM_PLACE_VALUE);
  const [placeName, setPlaceName] = useState('');
  const [activityId, setActivityId] = useState('');
  const [visitDate, setVisitDate] = useState(getLocalTodayDateString());
  const [visitTime, setVisitTime] = useState('');
  const [outcome, setOutcome] = useState<JourneyVisitOutcome>('completed');
  const [selectedPersonOption, setSelectedPersonOption] =
    useState<string>(CUSTOM_PERSON_VALUE);
  const [personMet, setPersonMet] = useState('');
  const [personRole, setPersonRole] = useState('');
  const [purpose, setPurpose] = useState('');
  const [discussion, setDiscussion] = useState('');
  const [documentsSubmitted, setDocumentsSubmitted] = useState<string[]>([]);
  const [submittedDraft, setSubmittedDraft] = useState('');
  const [documentsReceived, setDocumentsReceived] = useState<string[]>([]);
  const [receivedDraft, setReceivedDraft] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [errors, setErrors] = useState<VisitValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    if (initialVisit) {
      const matchedPlace = initialVisit.placeId
        ? places.find((p) => p.id === initialVisit.placeId)
        : undefined;
      setSelectedPlaceOption(
        matchedPlace ? matchedPlace.id : CUSTOM_PLACE_VALUE
      );
      setPlaceName(initialVisit.placeName);
      setActivityId(initialVisit.activityId ?? '');
      setVisitDate(initialVisit.visitDate);
      setVisitTime(initialVisit.visitTime ?? '');
      setOutcome(initialVisit.outcome);
      const matchedPerson = initialVisit.personId
        ? people.find((p) => p.id === initialVisit.personId)
        : undefined;
      setSelectedPersonOption(
        matchedPerson ? matchedPerson.id : CUSTOM_PERSON_VALUE
      );
      setPersonMet(initialVisit.personMet ?? '');
      setPersonRole(initialVisit.personRole ?? '');
      setPurpose(initialVisit.purpose ?? '');
      setDiscussion(initialVisit.discussion ?? '');
      setDocumentsSubmitted(initialVisit.documentsSubmitted ?? []);
      setDocumentsReceived(initialVisit.documentsReceived ?? []);
      setNextAction(initialVisit.nextAction ?? '');
    } else {
      const draftPlaceId = prefillDraft?.placeId ?? '';
      const draftPlaceName = prefillDraft?.placeName ?? '';
      const matchedPlace = draftPlaceId
        ? places.find((p) => p.id === draftPlaceId)
        : draftPlaceName
        ? places.find(
            (p) =>
              p.name.trim().toLowerCase() ===
              draftPlaceName.trim().toLowerCase()
          )
        : undefined;

      setSelectedPlaceOption(
        matchedPlace ? matchedPlace.id : CUSTOM_PLACE_VALUE
      );
      setPlaceName(matchedPlace ? matchedPlace.name : draftPlaceName);
      setActivityId(prefillDraft?.activityId ?? '');
      setVisitDate(prefillDraft?.visitDate || getLocalTodayDateString());
      setVisitTime('');
      setOutcome('completed');

      const draftPersonId = prefillDraft?.personId ?? '';
      const matchedPerson = draftPersonId
        ? people.find((p) => p.id === draftPersonId)
        : undefined;
      setSelectedPersonOption(
        matchedPerson ? matchedPerson.id : CUSTOM_PERSON_VALUE
      );
      setPersonMet(matchedPerson?.name ?? prefillDraft?.personMet ?? '');
      setPersonRole(matchedPerson?.role ?? prefillDraft?.personRole ?? '');
      setPurpose(prefillDraft?.purpose ?? '');
      setDiscussion('');
      setDocumentsSubmitted([]);
      setDocumentsReceived([]);
      setNextAction('');
    }

    setSubmittedDraft('');
    setReceivedDraft('');
    setErrors({});
    setSubmitError(null);
  }, [open, initialVisit, prefillDraft]);

  useEffect(() => {
    if (!open || !linkedPersonOverride) return;
    setSelectedPersonOption(linkedPersonOverride.personId);
    setPersonMet(linkedPersonOverride.name);
    if (linkedPersonOverride.role) {
      setPersonRole(linkedPersonOverride.role);
    }
  }, [open, linkedPersonOverride]);

  useEffect(() => {
    if (!open || pauseEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, pauseEscape, submitting, onClose]);

  if (!open) return null;

  const handlePlacePickerChange = (val: string) => {
    setSelectedPlaceOption(val);
    if (errors.placeName) {
      setErrors((prev) => ({ ...prev, placeName: undefined }));
    }
    if (val === CUSTOM_PLACE_VALUE) {
      return;
    }
    const chosen = places.find((p) => p.id === val);
    if (chosen) {
      setPlaceName(chosen.name);
    }
  };

  const handlePersonPickerChange = (val: string) => {
    setSelectedPersonOption(val);
    if (val === CUSTOM_PERSON_VALUE) {
      return;
    }
    const chosen = people.find((p) => p.id === val);
    if (chosen) {
      setPersonMet(chosen.name);
      setPersonRole(chosen.role ?? '');
    }
  };

  const handleAddDoc = (kind: 'submitted' | 'received') => {
    if (kind === 'submitted') {
      const clean = submittedDraft.trim().slice(0, VISIT_DOC_ITEM_MAX_LENGTH);
      if (!clean || documentsSubmitted.length >= VISIT_DOC_LIST_MAX_ITEMS) return;
      setDocumentsSubmitted((prev) => [...prev, clean]);
      setSubmittedDraft('');
    } else {
      const clean = receivedDraft.trim().slice(0, VISIT_DOC_ITEM_MAX_LENGTH);
      if (!clean || documentsReceived.length >= VISIT_DOC_LIST_MAX_ITEMS) return;
      setDocumentsReceived((prev) => [...prev, clean]);
      setReceivedDraft('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const pendingSubmitted = submittedDraft
      .trim()
      .slice(0, VISIT_DOC_ITEM_MAX_LENGTH);
    const pendingReceived = receivedDraft
      .trim()
      .slice(0, VISIT_DOC_ITEM_MAX_LENGTH);

    const finalSubmitted =
      pendingSubmitted && documentsSubmitted.length < VISIT_DOC_LIST_MAX_ITEMS
        ? [...documentsSubmitted, pendingSubmitted]
        : documentsSubmitted;
    const finalReceived =
      pendingReceived && documentsReceived.length < VISIT_DOC_LIST_MAX_ITEMS
        ? [...documentsReceived, pendingReceived]
        : documentsReceived;

    const candidate: CreateJourneyVisitInput = {
      placeId:
        selectedPlaceOption !== CUSTOM_PLACE_VALUE
          ? selectedPlaceOption
          : '',
      placeName,
      activityId,
      visitDate,
      visitTime,
      personId:
        selectedPersonOption !== CUSTOM_PERSON_VALUE
          ? selectedPersonOption
          : '',
      personMet,
      personRole,
      purpose,
      discussion,
      documentsSubmitted: finalSubmitted,
      documentsReceived: finalReceived,
      nextAction,
      outcome,
    };

    const validation = validateVisitInput(candidate, language);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    try {
      await onSubmit(candidate);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : copy.states.errorTitle
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="journey-visit-form-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2
            id="journey-visit-form-title"
            className="text-lg font-bold text-navy-900"
          >
            {isEditing ? copy.visits.formEditTitle : copy.visits.formCreateTitle}
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={copy.form.cancel}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-visit-place-picker"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.placePickerLabel}
                </label>
                <select
                  id="journey-visit-place-picker"
                  value={selectedPlaceOption}
                  onChange={(e) => handlePlacePickerChange(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value={CUSTOM_PLACE_VALUE}>
                    {copy.visits.useNewPlaceOption}
                  </option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="journey-visit-place-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.placeNameLabel}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="journey-visit-place-name"
                  type="text"
                  maxLength={VISIT_PLACE_NAME_MAX_LENGTH}
                  value={placeName}
                  onChange={(e) => {
                    setPlaceName(e.target.value);
                    if (selectedPlaceOption !== CUSTOM_PLACE_VALUE) {
                      const chosen = places.find(
                        (p) => p.id === selectedPlaceOption
                      );
                      if (chosen && chosen.name !== e.target.value) {
                        setSelectedPlaceOption(CUSTOM_PLACE_VALUE);
                      }
                    }
                    if (errors.placeName) {
                      setErrors((prev) => ({ ...prev, placeName: undefined }));
                    }
                  }}
                  placeholder={copy.visits.placeNamePlaceholder}
                  aria-invalid={Boolean(errors.placeName)}
                  className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                    errors.placeName
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.placeName && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.placeName}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="journey-visit-date"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.visitDateLabel}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="journey-visit-date"
                  type="date"
                  value={visitDate}
                  onChange={(e) => {
                    setVisitDate(e.target.value);
                    if (errors.visitDate) {
                      setErrors((prev) => ({ ...prev, visitDate: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(errors.visitDate)}
                  className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm text-slate-900 focus:outline-none ${
                    errors.visitDate
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.visitDate && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.visitDate}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="journey-visit-time"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.visitTimeLabel}
                </label>
                <input
                  id="journey-visit-time"
                  type="time"
                  value={visitTime}
                  onChange={(e) => {
                    setVisitTime(e.target.value);
                    if (errors.visitTime) {
                      setErrors((prev) => ({ ...prev, visitTime: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(errors.visitTime)}
                  className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm text-slate-900 focus:outline-none ${
                    errors.visitTime
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.visitTime && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.visitTime}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="journey-visit-outcome"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.outcomeLabel}
                </label>
                <select
                  id="journey-visit-outcome"
                  value={outcome}
                  onChange={(e) =>
                    setOutcome(e.target.value as JourneyVisitOutcome)
                  }
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {JOURNEY_VISIT_OUTCOMES.map((item) => (
                    <option key={item} value={item}>
                      {copy.visitOutcomes[item]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
              <div>
                <label
                  htmlFor="journey-visit-person-picker"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.visitPersonPickerLabel}
                </label>
                <select
                  id="journey-visit-person-picker"
                  value={selectedPersonOption}
                  onChange={(e) => handlePersonPickerChange(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value={CUSTOM_PERSON_VALUE}>
                    {copy.people.visitTypeNameOption}
                  </option>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                      {person.role ? ` — ${person.role}` : ''}
                    </option>
                  ))}
                </select>
                {people.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {copy.people.savedPersonLinkedHint}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="journey-visit-person"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {copy.visits.personMetLabel}
                  </label>
                  <input
                    id="journey-visit-person"
                    type="text"
                    maxLength={VISIT_PERSON_NAME_MAX_LENGTH}
                    value={personMet}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setPersonMet(nextName);
                      if (selectedPersonOption !== CUSTOM_PERSON_VALUE) {
                        const chosen = people.find(
                          (p) => p.id === selectedPersonOption
                        );
                        if (chosen && chosen.name !== nextName) {
                          setSelectedPersonOption(CUSTOM_PERSON_VALUE);
                        }
                      }
                    }}
                    placeholder={copy.visits.personMetPlaceholder}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="journey-visit-person-role"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {copy.visits.personRoleLabel}
                  </label>
                  <input
                    id="journey-visit-person-role"
                    type="text"
                    maxLength={VISIT_PERSON_ROLE_MAX_LENGTH}
                    value={personRole}
                    onChange={(e) => setPersonRole(e.target.value)}
                    placeholder={copy.visits.personRolePlaceholder}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              {onSavePersonFromVisit &&
                selectedPersonOption === CUSTOM_PERSON_VALUE &&
                personMet.trim().length > 0 &&
                !isPersonNameAlreadySaved(people, personMet) && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        onSavePersonFromVisit({
                          name: personMet.trim(),
                          role: personRole.trim() || undefined,
                          placeId:
                            selectedPlaceOption !== CUSTOM_PLACE_VALUE
                              ? selectedPlaceOption
                              : undefined,
                          placeName: placeName.trim() || undefined,
                        })
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copy.people.savePersonToContacts}</span>
                    </button>
                  </div>
                )}
            </div>

            <div>
              <label
                htmlFor="journey-visit-purpose"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.visits.purposeLabel}
              </label>
              <input
                id="journey-visit-purpose"
                type="text"
                maxLength={VISIT_PURPOSE_MAX_LENGTH}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder={copy.visits.purposePlaceholder}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="journey-visit-discussion"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.visits.discussionLabel}
              </label>
              <textarea
                id="journey-visit-discussion"
                rows={3}
                maxLength={VISIT_DISCUSSION_MAX_LENGTH}
                value={discussion}
                onChange={(e) => setDiscussion(e.target.value)}
                placeholder={copy.visits.discussionPlaceholder}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-visit-docs-submitted"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.docsSubmittedLabel}
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="journey-visit-docs-submitted"
                    type="text"
                    maxLength={VISIT_DOC_ITEM_MAX_LENGTH}
                    value={submittedDraft}
                    onChange={(e) => setSubmittedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDoc('submitted');
                      }
                    }}
                    placeholder={copy.visits.docsSubmittedPlaceholder}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={
                      !submittedDraft.trim() ||
                      documentsSubmitted.length >= VISIT_DOC_LIST_MAX_ITEMS
                    }
                    onClick={() => handleAddDoc('submitted')}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.visits.addDocItem}</span>
                  </button>
                </div>
                {documentsSubmitted.length >= VISIT_DOC_LIST_MAX_ITEMS && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    {copy.visits.docMaxLimitReached}
                  </p>
                )}
                {documentsSubmitted.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {documentsSubmitted.map((docItem, index) => (
                      <li
                        key={`${docItem}-${index}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
                      >
                        <span className="min-w-0 truncate">{docItem}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDocumentsSubmitted((prev) =>
                              prev.filter((_, i) => i !== index)
                            )
                          }
                          aria-label={`${copy.visits.removeDocItem} ${docItem}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label
                  htmlFor="journey-visit-docs-received"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.visits.docsReceivedLabel}
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="journey-visit-docs-received"
                    type="text"
                    maxLength={VISIT_DOC_ITEM_MAX_LENGTH}
                    value={receivedDraft}
                    onChange={(e) => setReceivedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDoc('received');
                      }
                    }}
                    placeholder={copy.visits.docsReceivedPlaceholder}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={
                      !receivedDraft.trim() ||
                      documentsReceived.length >= VISIT_DOC_LIST_MAX_ITEMS
                    }
                    onClick={() => handleAddDoc('received')}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.visits.addDocItem}</span>
                  </button>
                </div>
                {documentsReceived.length >= VISIT_DOC_LIST_MAX_ITEMS && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    {copy.visits.docMaxLimitReached}
                  </p>
                )}
                {documentsReceived.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {documentsReceived.map((docItem, index) => (
                      <li
                        key={`${docItem}-${index}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
                      >
                        <span className="min-w-0 truncate">{docItem}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDocumentsReceived((prev) =>
                              prev.filter((_, i) => i !== index)
                            )
                          }
                          aria-label={`${copy.visits.removeDocItem} ${docItem}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="journey-visit-next-action"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.visits.nextActionLabel}
              </label>
              <textarea
                id="journey-visit-next-action"
                rows={2}
                maxLength={VISIT_NEXT_ACTION_MAX_LENGTH}
                value={nextAction}
                onChange={(e) => setNextAction(e.target.value)}
                placeholder={copy.visits.nextActionPlaceholder}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {submitError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
              >
                {submitError}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {copy.form.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-lg bg-navy-900 px-5 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              {submitting
                ? copy.form.saving
                : isEditing
                ? copy.visits.saveEdit
                : copy.visits.saveCreate}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
