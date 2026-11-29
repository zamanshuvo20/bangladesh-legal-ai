import { Loader2, Send } from 'lucide-react';
import type { FormEvent } from 'react';
import type { Language } from '../../types/legal';
import {
  COMPLAINT_FIELD_LIMITS,
  COMPLAINT_TYPES,
  type ComplaintFieldKey,
  type ComplaintFormErrors,
  type ComplaintFormInput,
  type ComplaintLanguage,
  type ComplaintType,
} from '../../utils/complaintGenerator';

interface ComplaintFormProps {
  values: ComplaintFormInput;
  errors: ComplaintFormErrors;
  uiLanguage: Language;
  isGenerating: boolean;
  onChange: <K extends ComplaintFieldKey>(
    field: K,
    value: ComplaintFormInput[K]
  ) => void;
  onSubmit: () => void;
}

export function ComplaintForm({
  values,
  errors,
  uiLanguage,
  isGenerating,
  onChange,
  onSubmit,
}: ComplaintFormProps) {
  const isBn = uiLanguage === 'bn';

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isGenerating) return;
    onSubmit();
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
      aria-label={
        isBn ? 'অভিযোগপত্র তৈরির ফর্ম' : 'Complaint letter generation form'
      }
    >
      <div className="border-b border-slate-100 pb-5">
        <h2 className="text-lg font-semibold text-navy-900">
          {isBn
            ? '১. কর্মস্থল ও ঘটনার তথ্য দিন'
            : '1. Enter Workplace & Incident Details'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {isBn
            ? 'সবগুলো ঘর পূরণ করুন। আপনার দেওয়া তথ্যের বাইরে কোনো তারিখ, অঙ্ক বা তথ্য কল্পনা করা হবে না।'
            : 'Complete all required fields. Only the facts you provide will be used—no dates, amounts, or claims will be invented.'}
        </p>
      </div>

      <div className="mt-6 space-y-5">
        {/* 1. Workplace Name */}
        <div>
          <label
            htmlFor="complaint-workplace-name"
            className="block text-sm font-medium text-navy-900"
          >
            {isBn ? 'কর্মস্থল বা প্রতিষ্ঠানের নাম' : 'Workplace Name'}{' '}
            <span className="text-rose-700" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="complaint-workplace-name"
            name="workplaceName"
            type="text"
            required
            disabled={isGenerating}
            maxLength={COMPLAINT_FIELD_LIMITS.workplaceNameMax}
            value={values.workplaceName}
            onChange={(e) => onChange('workplaceName', e.target.value)}
            placeholder={
              isBn
                ? 'যেমন: পদ্মা টেক্সটাইল মিলস লিমিটেড'
                : 'e.g., Padma Textile Mills Ltd.'
            }
            aria-invalid={Boolean(errors.workplaceName)}
            aria-describedby={
              errors.workplaceName ? 'error-workplace-name' : undefined
            }
            className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500 ${
              errors.workplaceName
                ? 'border-rose-500 focus:border-rose-600'
                : 'border-slate-300 focus:border-blue-700'
            }`}
          />
          {errors.workplaceName && (
            <p
              id="error-workplace-name"
              role="alert"
              className="mt-1.5 text-xs font-medium text-rose-700"
            >
              {errors.workplaceName}
            </p>
          )}
        </div>

        {/* 2 & 3. Employee Name & Designation */}
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="complaint-employee-name"
              className="block text-sm font-medium text-navy-900"
            >
              {isBn ? 'কর্মচারীর পূর্ণ নাম' : 'Employee Name'}{' '}
              <span className="text-rose-700" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="complaint-employee-name"
              name="employeeName"
              type="text"
              required
              disabled={isGenerating}
              maxLength={COMPLAINT_FIELD_LIMITS.employeeNameMax}
              value={values.employeeName}
              onChange={(e) => onChange('employeeName', e.target.value)}
              placeholder={isBn ? 'যেমন: রহিম উদ্দিন' : 'e.g., Rahim Uddin'}
              aria-invalid={Boolean(errors.employeeName)}
              aria-describedby={
                errors.employeeName ? 'error-employee-name' : undefined
              }
              className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500 ${
                errors.employeeName
                  ? 'border-rose-500 focus:border-rose-600'
                  : 'border-slate-300 focus:border-blue-700'
              }`}
            />
            {errors.employeeName && (
              <p
                id="error-employee-name"
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-700"
              >
                {errors.employeeName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="complaint-designation"
              className="block text-sm font-medium text-navy-900"
            >
              {isBn ? 'পদবি' : 'Designation'}{' '}
              <span className="text-rose-700" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="complaint-designation"
              name="designation"
              type="text"
              required
              disabled={isGenerating}
              maxLength={COMPLAINT_FIELD_LIMITS.designationMax}
              value={values.designation}
              onChange={(e) => onChange('designation', e.target.value)}
              placeholder={
                isBn ? 'যেমন: মেশিন অপারেটর' : 'e.g., Machine Operator'
              }
              aria-invalid={Boolean(errors.designation)}
              aria-describedby={
                errors.designation ? 'error-designation' : undefined
              }
              className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500 ${
                errors.designation
                  ? 'border-rose-500 focus:border-rose-600'
                  : 'border-slate-300 focus:border-blue-700'
              }`}
            />
            {errors.designation && (
              <p
                id="error-designation"
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-700"
              >
                {errors.designation}
              </p>
            )}
          </div>
        </div>

        {/* 4 & 6. Complaint Type & Output Language */}
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="complaint-type"
              className="block text-sm font-medium text-navy-900"
            >
              {isBn ? 'অভিযোগের ধরন' : 'Complaint Type'}{' '}
              <span className="text-rose-700" aria-hidden="true">
                *
              </span>
            </label>
            <select
              id="complaint-type"
              name="complaintType"
              required
              disabled={isGenerating}
              value={values.complaintType}
              onChange={(e) =>
                onChange('complaintType', e.target.value as ComplaintType | '')
              }
              aria-invalid={Boolean(errors.complaintType)}
              aria-describedby={
                errors.complaintType ? 'error-complaint-type' : undefined
              }
              className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500 ${
                errors.complaintType
                  ? 'border-rose-500 focus:border-rose-600'
                  : 'border-slate-300 focus:border-blue-700'
              }`}
            >
              <option value="">
                {isBn ? 'অভিযোগের ধরন বেছে নিন...' : 'Select complaint type...'}
              </option>
              {COMPLAINT_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {isBn ? option.labelBn : option.labelEn}
                </option>
              ))}
            </select>
            {errors.complaintType && (
              <p
                id="error-complaint-type"
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-700"
              >
                {errors.complaintType}
              </p>
            )}
          </div>

          <div>
            <span className="block text-sm font-medium text-navy-900">
              {isBn ? 'চিঠির ভাষা' : 'Output Language'}{' '}
              <span className="text-rose-700" aria-hidden="true">
                *
              </span>
            </span>
            <div
              role="group"
              aria-label={isBn ? 'চিঠির ভাষা নির্বাচন করুন' : 'Output Language'}
              className="mt-1.5 grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-1"
            >
              {(
                [
                  { value: 'bn', label: 'বাংলা (Bangla)' },
                  { value: 'en', label: 'English' },
                ] as Array<{ value: ComplaintLanguage; label: string }>
              ).map((langOpt) => {
                const selected = values.outputLanguage === langOpt.value;
                return (
                  <button
                    key={langOpt.value}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onChange('outputLanguage', langOpt.value)}
                    aria-pressed={selected}
                    className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      selected
                        ? 'bg-navy-900 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white hover:text-navy-900'
                    }`}
                  >
                    {langOpt.label}
                  </button>
                );
              })}
            </div>
            {errors.outputLanguage && (
              <p
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-700"
              >
                {errors.outputLanguage}
              </p>
            )}
          </div>
        </div>

        {/* 5. Incident Description */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="complaint-incident-description"
              className="block text-sm font-medium text-navy-900"
            >
              {isBn ? 'ঘটনার বিস্তারিত বিবরণ' : 'Incident Description'}{' '}
              <span className="text-rose-700" aria-hidden="true">
                *
              </span>
            </label>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {values.incidentDescription.length}/
              {COMPLAINT_FIELD_LIMITS.incidentDescriptionMax}
            </span>
          </div>
          <textarea
            id="complaint-incident-description"
            name="incidentDescription"
            rows={7}
            required
            disabled={isGenerating}
            maxLength={COMPLAINT_FIELD_LIMITS.incidentDescriptionMax}
            value={values.incidentDescription}
            onChange={(e) => onChange('incidentDescription', e.target.value)}
            placeholder={
              isBn
                ? 'কী ঘটেছে তা সহজভাবে লিখুন (যেমন: কত মাসের বেতন বাকি, কবে থেকে সমস্যা শুরু হয়েছে, কর্তৃপক্ষকে জানিয়েছিলেন কি না এবং কী সমাধান চান)...'
                : 'Describe clearly what happened, when it occurred (if known), any prior communication with HR/management, and the resolution you are requesting...'
            }
            aria-invalid={Boolean(errors.incidentDescription)}
            aria-describedby={
              errors.incidentDescription
                ? 'error-incident-description'
                : 'hint-incident-description'
            }
            className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50 disabled:text-slate-500 ${
              errors.incidentDescription
                ? 'border-rose-500 focus:border-rose-600'
                : 'border-slate-300 focus:border-blue-700'
            }`}
          />
          <p
            id="hint-incident-description"
            className="mt-1.5 text-xs text-slate-500"
          >
            {isBn
              ? 'শুধুমাত্র নিশ্চিত ও সত্য তথ্য লিখুন (কমপক্ষে ২০ অক্ষর)।'
              : 'Include only accurate facts you want stated in your letter (minimum 20 characters).'}
          </p>
          {errors.incidentDescription && (
            <p
              id="error-incident-description"
              role="alert"
              className="mt-1.5 text-xs font-medium text-rose-700"
            >
              {errors.incidentDescription}
            </p>
          )}
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isGenerating}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-navy-900 px-5 py-3 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:w-auto"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {isBn
                  ? 'অভিযোগপত্র তৈরি হচ্ছে...'
                  : 'Generating Complaint Letter...'}
              </>
            ) : (
              <>
                <Send className="h-4 w-4" aria-hidden="true" />
                {isBn ? 'অভিযোগপত্র তৈরি করুন' : 'Generate Complaint Letter'}
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
