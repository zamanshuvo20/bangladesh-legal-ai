import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  INSTRUCTIONS_MAX_LENGTH,
  LOCATION_ADDRESS_MAX_LENGTH,
  LOCATION_NAME_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  VISIT_PURPOSE_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  getLocalTodayDateString,
  validateActivityInput,
  type ActivityValidationResult,
} from '../journeyUtils';
import {
  JOURNEY_ACTIVITY_TYPES,
  JOURNEY_PRIORITIES,
  JOURNEY_REMINDER_OFFSETS,
  JOURNEY_STATUSES,
  type CreateJourneyActivityInput,
  type JourneyActivity,
  type JourneyActivityType,
  type JourneyPlace,
  type JourneyPriority,
  type JourneyStatus,
  type ReminderOffset,
  type UpdateJourneyActivityInput,
} from '../types';

interface ActivityFormModalProps {
  open: boolean;
  language: Language;
  initialActivity: JourneyActivity | null;
  prefillDraft?: CreateJourneyActivityInput | null;
  places?: ReadonlyArray<JourneyPlace>;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (
    input: CreateJourneyActivityInput | UpdateJourneyActivityInput
  ) => Promise<void>;
}

const MANUAL_PLACE_OPTION = '__manual__';

export function ActivityFormModal({
  open,
  language,
  initialActivity,
  prefillDraft,
  places = [],
  submitting,
  onClose,
  onSubmit,
}: ActivityFormModalProps) {
  const copy = JOURNEY_COPY[language];
  const isEditing = Boolean(initialActivity);

  const [title, setTitle] = useState('');
  const [isGoal, setIsGoal] = useState(false);
  const [type, setType] = useState<JourneyActivityType>('hearing');
  const [date, setDate] = useState(getLocalTodayDateString());
  const [time, setTime] = useState('');
  const [priority, setPriority] = useState<JourneyPriority>('medium');
  const [status, setStatus] = useState<JourneyStatus>('planned');
  const [reminderOffset, setReminderOffset] = useState<ReminderOffset | ''>('');
  const [selectedPlaceId, setSelectedPlaceId] = useState(MANUAL_PLACE_OPTION);
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [visitPurpose, setVisitPurpose] = useState('');
  const [instructions, setInstructions] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<ActivityValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialActivity) {
      setTitle(initialActivity.title);
      setIsGoal(initialActivity.isGoal);
      setType(initialActivity.type);
      setDate(initialActivity.date);
      setTime(initialActivity.time ?? '');
      setPriority(initialActivity.priority);
      setStatus(initialActivity.status);
      setReminderOffset(initialActivity.reminderOffset ?? '');
      setLocationName(initialActivity.locationName ?? '');
      setLocationAddress(initialActivity.locationAddress ?? '');
      setVisitPurpose(initialActivity.visitPurpose ?? '');
      setInstructions(initialActivity.instructions ?? '');
      setDescription(initialActivity.description ?? '');
      const matched = initialActivity.locationName
        ? places.find(
            (p) =>
              p.name.trim().toLowerCase() ===
              initialActivity.locationName!.trim().toLowerCase()
          )
        : undefined;
      setSelectedPlaceId(matched ? matched.id : MANUAL_PLACE_OPTION);
    } else if (prefillDraft) {
      setTitle(prefillDraft.title ?? '');
      setIsGoal(Boolean(prefillDraft.isGoal));
      setType(prefillDraft.type ?? 'hearing');
      setDate(prefillDraft.date || getLocalTodayDateString());
      setTime(prefillDraft.time ?? '');
      setPriority(prefillDraft.priority ?? 'medium');
      setStatus(prefillDraft.status ?? 'planned');
      setReminderOffset(prefillDraft.reminderOffset ?? '');
      const matched = prefillDraft.locationName
        ? places.find(
            (p) =>
              p.name.trim().toLowerCase() ===
              prefillDraft.locationName!.trim().toLowerCase()
          )
        : undefined;
      setSelectedPlaceId(matched ? matched.id : MANUAL_PLACE_OPTION);
      setLocationName(prefillDraft.locationName ?? '');
      setLocationAddress(
        prefillDraft.locationAddress ?? matched?.address ?? ''
      );
      setVisitPurpose(prefillDraft.visitPurpose ?? '');
      setInstructions(
        prefillDraft.instructions ?? matched?.instructions ?? ''
      );
      setDescription(prefillDraft.description ?? '');
    } else {
      setTitle('');
      setIsGoal(false);
      setType('hearing');
      setDate(getLocalTodayDateString());
      setTime('');
      setPriority('medium');
      setStatus('planned');
      setReminderOffset('');
      setSelectedPlaceId(MANUAL_PLACE_OPTION);
      setLocationName('');
      setLocationAddress('');
      setVisitPurpose('');
      setInstructions('');
      setDescription('');
    }
    setErrors({});
    setSubmitError(null);
  }, [open, initialActivity, prefillDraft, places]);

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

    const candidate: CreateJourneyActivityInput = {
      title,
      description,
      type,
      isGoal,
      date,
      time,
      locationName,
      locationAddress,
      visitPurpose,
      instructions,
      priority,
      status,
      ...(reminderOffset ? { reminderOffset } : {}),
    };

    const validation = validateActivityInput(candidate, language);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const payload: CreateJourneyActivityInput | UpdateJourneyActivityInput =
      isEditing && !reminderOffset && initialActivity?.reminderOffset
        ? { ...candidate, reminderOffset: null }
        : candidate;

    try {
      await onSubmit(payload);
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
        aria-labelledby="journey-form-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2
            id="journey-form-modal-title"
            className="text-lg font-bold text-navy-900"
          >
            {isEditing ? copy.form.editTitle : copy.form.createTitle}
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
                htmlFor="journey-form-title"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.form.titleLabel}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                id="journey-form-title"
                type="text"
                maxLength={TITLE_MAX_LENGTH}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder={copy.form.titlePlaceholder}
                aria-invalid={Boolean(errors.title)}
                className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                  errors.title
                    ? 'border-red-500 focus:border-red-600'
                    : 'border-slate-300 focus:border-blue-700'
                }`}
              />
              {errors.title && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {errors.title}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">
                {copy.form.kindLabel}
              </span>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={!isGoal}
                  onClick={() => setIsGoal(false)}
                  className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    !isGoal
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {copy.form.kindActivity}
                </button>
                <button
                  type="button"
                  aria-pressed={isGoal}
                  onClick={() => setIsGoal(true)}
                  className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    isGoal
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {copy.form.kindGoal}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-form-type"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.typeLabel}
                </label>
                <select
                  id="journey-form-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as JourneyActivityType)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {JOURNEY_ACTIVITY_TYPES.map((item) => (
                    <option key={item} value={item}>
                      {copy.types[item]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="journey-form-priority"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.priorityLabel}
                </label>
                <select
                  id="journey-form-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as JourneyPriority)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {JOURNEY_PRIORITIES.map((item) => (
                    <option key={item} value={item}>
                      {copy.priorities[item]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="journey-form-date"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.dateLabel}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="journey-form-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
                  }}
                  aria-invalid={Boolean(errors.date)}
                  className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm text-slate-900 focus:outline-none ${
                    errors.date
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.date && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.date}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="journey-form-time"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.timeLabel}
                </label>
                <input
                  id="journey-form-time"
                  type="time"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value);
                    if (errors.time) setErrors((prev) => ({ ...prev, time: undefined }));
                  }}
                  aria-invalid={Boolean(errors.time)}
                  className={`mt-1 min-h-[44px] w-full rounded-lg border px-3 text-sm text-slate-900 focus:outline-none ${
                    errors.time
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.time && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {errors.time}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="journey-form-status"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.statusLabel}
                </label>
                <select
                  id="journey-form-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as JourneyStatus)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {JOURNEY_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {copy.statuses[item]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="journey-form-reminder"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.reminders.fieldLabel}
              </label>
              <select
                id="journey-form-reminder"
                value={reminderOffset}
                onChange={(e) =>
                  setReminderOffset(e.target.value as ReminderOffset | '')
                }
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="">{copy.reminders.noReminderOption}</option>
                {JOURNEY_REMINDER_OFFSETS.map((offset) => (
                  <option key={offset} value={offset}>
                    {copy.reminders.options[offset]}
                  </option>
                ))}
              </select>
              {!time.trim() && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {copy.reminders.defaultTimeHelper}
                </p>
              )}
            </div>

            {places.length > 0 && (
              <div>
                <label
                  htmlFor="journey-form-saved-place"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.places.savedPlacePickerLabel}
                </label>
                <select
                  id="journey-form-saved-place"
                  value={selectedPlaceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedPlaceId(nextId);
                    if (nextId === MANUAL_PLACE_OPTION) return;
                    const chosen = places.find((p) => p.id === nextId);
                    if (chosen) {
                      setLocationName(chosen.name);
                      setLocationAddress(chosen.address ?? '');
                      if (!instructions.trim() && chosen.instructions) {
                        setInstructions(chosen.instructions);
                      }
                    }
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value={MANUAL_PLACE_OPTION}>
                    {copy.places.manualLocationOption}
                  </option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  {copy.places.savedPlaceHint}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="journey-form-location-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.locationNameLabel}
                </label>
                <input
                  id="journey-form-location-name"
                  type="text"
                  maxLength={LOCATION_NAME_MAX_LENGTH}
                  value={locationName}
                  onChange={(e) => {
                    setLocationName(e.target.value);
                    if (selectedPlaceId !== MANUAL_PLACE_OPTION) {
                      const chosen = places.find(
                        (p) => p.id === selectedPlaceId
                      );
                      if (chosen && chosen.name !== e.target.value) {
                        setSelectedPlaceId(MANUAL_PLACE_OPTION);
                      }
                    }
                  }}
                  placeholder={copy.form.locationNamePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="journey-form-location-address"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {copy.form.locationAddressLabel}
                </label>
                <input
                  id="journey-form-location-address"
                  type="text"
                  maxLength={LOCATION_ADDRESS_MAX_LENGTH}
                  value={locationAddress}
                  onChange={(e) => setLocationAddress(e.target.value)}
                  placeholder={copy.form.locationAddressPlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="journey-form-purpose"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.form.visitPurposeLabel}
              </label>
              <input
                id="journey-form-purpose"
                type="text"
                maxLength={VISIT_PURPOSE_MAX_LENGTH}
                value={visitPurpose}
                onChange={(e) => setVisitPurpose(e.target.value)}
                placeholder={copy.form.visitPurposePlaceholder}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="journey-form-instructions"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.form.instructionsLabel}
              </label>
              <textarea
                id="journey-form-instructions"
                rows={2}
                maxLength={INSTRUCTIONS_MAX_LENGTH}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={copy.form.instructionsPlaceholder}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="journey-form-description"
                className="block text-xs font-semibold text-slate-700"
              >
                {copy.form.descriptionLabel}
              </label>
              <textarea
                id="journey-form-description"
                rows={3}
                maxLength={DESCRIPTION_MAX_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={copy.form.descriptionPlaceholder}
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
                ? copy.form.saveEdit
                : copy.form.saveCreate}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
