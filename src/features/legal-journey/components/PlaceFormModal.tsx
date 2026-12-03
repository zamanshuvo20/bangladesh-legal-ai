import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  PLACE_ADDRESS_MAX_LENGTH,
  PLACE_INSTRUCTIONS_MAX_LENGTH,
  PLACE_NAME_MAX_LENGTH,
  PLACE_NOTES_MAX_LENGTH,
  validatePlaceInput,
  type PlaceValidationResult,
} from '../journeyUtils';
import {
  JOURNEY_PLACE_TYPES,
  type CreateJourneyPlaceInput,
  type JourneyPlace,
  type JourneyPlaceType,
} from '../types';

interface PlaceFormModalProps {
  open: boolean;
  language: Language;
  initialPlace: JourneyPlace | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (input: CreateJourneyPlaceInput) => Promise<void>;
}

export function PlaceFormModal({
  open,
  language,
  initialPlace,
  submitting,
  onClose,
  onSubmit,
}: PlaceFormModalProps) {
  const copy = JOURNEY_COPY[language];
  const isEditing = Boolean(initialPlace);

  const [name, setName] = useState('');
  const [type, setType] = useState<JourneyPlaceType>('court');
  const [address, setAddress] = useState('');
  const [instructions, setInstructions] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<PlaceValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialPlace) {
      setName(initialPlace.name);
      setType(initialPlace.type);
      setAddress(initialPlace.address ?? '');
      setInstructions(initialPlace.instructions ?? '');
      setNotes(initialPlace.notes ?? '');
    } else {
      setName('');
      setType('court');
      setAddress('');
      setInstructions('');
      setNotes('');
    }
    setErrors({});
    setSubmitError(null);
  }, [open, initialPlace]);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const candidate: CreateJourneyPlaceInput = {
      name,
      type,
      address,
      instructions,
      notes,
    };

    const validation = validatePlaceInput(candidate, language);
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
        aria-labelledby="journey-place-form-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2
            id="journey-place-form-title"
            className="text-lg font-bold text-navy-900"
          >
            {isEditing ? copy.places.formEditTitle : copy.places.formCreateTitle}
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
                htmlFor="journey-place-name"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.places.nameLabel} <span className="text-red-600">*</span>
              </label>
              <input
                id="journey-place-name"
                type="text"
                maxLength={PLACE_NAME_MAX_LENGTH}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) {
                    setErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder={copy.places.namePlaceholder}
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

            <div>
              <label
                htmlFor="journey-place-type"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.places.typeLabel}
              </label>
              <select
                id="journey-place-type"
                value={type}
                onChange={(e) => setType(e.target.value as JourneyPlaceType)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {JOURNEY_PLACE_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {copy.placeTypes[item]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="journey-place-address"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.places.addressLabel}
              </label>
              <input
                id="journey-place-address"
                type="text"
                maxLength={PLACE_ADDRESS_MAX_LENGTH}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={copy.places.addressPlaceholder}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="journey-place-instructions"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.places.instructionsLabel}
              </label>
              <textarea
                id="journey-place-instructions"
                rows={3}
                maxLength={PLACE_INSTRUCTIONS_MAX_LENGTH}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={copy.places.instructionsPlaceholder}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="journey-place-notes"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.places.notesLabel}
              </label>
              <textarea
                id="journey-place-notes"
                rows={2}
                maxLength={PLACE_NOTES_MAX_LENGTH}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={copy.places.notesPlaceholder}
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
                ? copy.places.saveEdit
                : copy.places.saveCreate}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
