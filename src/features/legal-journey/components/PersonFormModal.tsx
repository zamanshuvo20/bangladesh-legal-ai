import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  PERSON_EMAIL_MAX_LENGTH,
  PERSON_NAME_MAX_LENGTH,
  PERSON_NOTES_MAX_LENGTH,
  PERSON_PHONE_MAX_LENGTH,
  PERSON_PLACE_NAME_MAX_LENGTH,
  PERSON_ROLE_MAX_LENGTH,
  validatePersonInput,
  type PersonValidationResult,
} from '../journeyUtils';
import {
  JOURNEY_PERSON_RELATIONS,
  type CreateJourneyPersonInput,
  type JourneyPerson,
  type JourneyPersonRelation,
  type JourneyPlace,
} from '../types';

export interface PersonPrefillDraft {
  name?: string;
  role?: string;
  relation?: JourneyPersonRelation;
  placeId?: string;
  placeName?: string;
}

interface PersonFormModalProps {
  open: boolean;
  language: Language;
  places: ReadonlyArray<JourneyPlace>;
  initialPerson: JourneyPerson | null;
  prefillDraft?: PersonPrefillDraft | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (input: CreateJourneyPersonInput) => Promise<void>;
}

const CUSTOM_PLACE_OPTION = '__custom__';

export function PersonFormModal({
  open,
  language,
  places,
  initialPerson,
  prefillDraft,
  submitting,
  onClose,
  onSubmit,
}: PersonFormModalProps) {
  const copy = JOURNEY_COPY[language];
  const isEditing = Boolean(initialPerson);

  const [name, setName] = useState('');
  const [relation, setRelation] = useState<JourneyPersonRelation>('official');
  const [role, setRole] = useState('');
  const [selectedPlaceOption, setSelectedPlaceOption] =
    useState<string>(CUSTOM_PLACE_OPTION);
  const [placeName, setPlaceName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<PersonValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    if (initialPerson) {
      setName(initialPerson.name);
      setRelation(initialPerson.relation);
      setRole(initialPerson.role ?? '');
      const matched = initialPerson.placeId
        ? places.find((p) => p.id === initialPerson.placeId)
        : undefined;
      setSelectedPlaceOption(matched ? matched.id : CUSTOM_PLACE_OPTION);
      setPlaceName(initialPerson.placeName ?? matched?.name ?? '');
      setPhone(initialPerson.phone ?? '');
      setEmail(initialPerson.email ?? '');
      setNotes(initialPerson.notes ?? '');
    } else if (prefillDraft) {
      setName(prefillDraft.name ?? '');
      setRelation(prefillDraft.relation ?? 'official');
      setRole(prefillDraft.role ?? '');
      const matched = prefillDraft.placeId
        ? places.find((p) => p.id === prefillDraft.placeId)
        : prefillDraft.placeName
        ? places.find(
            (p) =>
              p.name.trim().toLowerCase() ===
              prefillDraft.placeName!.trim().toLowerCase()
          )
        : undefined;
      setSelectedPlaceOption(matched ? matched.id : CUSTOM_PLACE_OPTION);
      setPlaceName(matched ? matched.name : prefillDraft.placeName ?? '');
      setPhone('');
      setEmail('');
      setNotes('');
    } else {
      setName('');
      setRelation('official');
      setRole('');
      setSelectedPlaceOption(CUSTOM_PLACE_OPTION);
      setPlaceName('');
      setPhone('');
      setEmail('');
      setNotes('');
    }

    setErrors({});
    setSubmitError(null);
  }, [open, initialPerson, prefillDraft, places]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handlePlacePickerChange = (val: string) => {
    setSelectedPlaceOption(val);
    if (val === CUSTOM_PLACE_OPTION) {
      return;
    }
    const chosen = places.find((p) => p.id === val);
    if (chosen) {
      setPlaceName(chosen.name);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const candidate: CreateJourneyPersonInput = {
      name,
      role,
      relation,
      placeId:
        selectedPlaceOption !== CUSTOM_PLACE_OPTION ? selectedPlaceOption : '',
      placeName,
      phone,
      email,
      notes,
    };

    const validation = validatePersonInput(candidate, language);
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
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="journey-person-form-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2
            id="journey-person-form-title"
            className="text-lg font-bold text-navy-900"
          >
            {isEditing
              ? copy.people.formEditTitle
              : copy.people.formCreateTitle}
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
            <div>
              <label
                htmlFor="journey-person-name"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.people.nameLabel}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                id="journey-person-name"
                type="text"
                maxLength={PERSON_NAME_MAX_LENGTH}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) {
                    setErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder={copy.people.namePlaceholder}
                aria-invalid={Boolean(errors.name)}
                className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                  errors.name
                    ? 'border-red-500 focus:border-red-600'
                    : 'border-slate-300 focus:border-blue-700'
                }`}
              />
              {errors.name && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {errors.name}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-person-relation"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.relationLabel}
                </label>
                <select
                  id="journey-person-relation"
                  value={relation}
                  onChange={(e) =>
                    setRelation(e.target.value as JourneyPersonRelation)
                  }
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {JOURNEY_PERSON_RELATIONS.map((item) => (
                    <option key={item} value={item}>
                      {copy.personRelations[item]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="journey-person-role"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.roleLabel}
                </label>
                <input
                  id="journey-person-role"
                  type="text"
                  maxLength={PERSON_ROLE_MAX_LENGTH}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder={copy.people.rolePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-person-place-picker"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.placePickerLabel}
                </label>
                <select
                  id="journey-person-place-picker"
                  value={selectedPlaceOption}
                  onChange={(e) => handlePlacePickerChange(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value={CUSTOM_PLACE_OPTION}>
                    {copy.people.noLinkedPlaceOption}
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
                  htmlFor="journey-person-place-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.customPlaceNameLabel}
                </label>
                <input
                  id="journey-person-place-name"
                  type="text"
                  maxLength={PERSON_PLACE_NAME_MAX_LENGTH}
                  value={placeName}
                  onChange={(e) => {
                    setPlaceName(e.target.value);
                    if (selectedPlaceOption !== CUSTOM_PLACE_OPTION) {
                      const chosen = places.find(
                        (p) => p.id === selectedPlaceOption
                      );
                      if (chosen && chosen.name !== e.target.value) {
                        setSelectedPlaceOption(CUSTOM_PLACE_OPTION);
                      }
                    }
                  }}
                  placeholder={copy.people.customPlaceNamePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-person-phone"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.phoneLabel}
                </label>
                <input
                  id="journey-person-phone"
                  type="tel"
                  maxLength={PERSON_PHONE_MAX_LENGTH}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={copy.people.phonePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="journey-person-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.people.emailLabel}
                </label>
                <input
                  id="journey-person-email"
                  type="email"
                  maxLength={PERSON_EMAIL_MAX_LENGTH}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) {
                      setErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder={copy.people.emailPlaceholder}
                  aria-invalid={Boolean(errors.email)}
                  className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm text-slate-900 focus:outline-none ${
                    errors.email
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.email && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.email}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="journey-person-notes"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.people.notesLabel}
              </label>
              <textarea
                id="journey-person-notes"
                rows={3}
                maxLength={PERSON_NOTES_MAX_LENGTH}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={copy.people.notesPlaceholder}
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
                ? copy.people.saveEdit
                : copy.people.saveCreate}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
