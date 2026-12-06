import {
  AlertTriangle,
  FileEdit,
  Loader2,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ComplaintForm } from '../components/complaint/ComplaintForm';
import { ComplaintResult } from '../components/complaint/ComplaintResult';
import { MyVerificationRequestsList } from '../components/lawyer/MyVerificationRequestsList';
import type { Language, LetterVerificationRequest } from '../types/legal';
import { generateComplaintLetter } from '../utils/complaintApi';
import {
  COMPLAINT_PROGRESS_TEXT_DELAY_MS,
  getComplaintDisclaimer,
  validateComplaintForm,
  type ComplaintFieldKey,
  type ComplaintFormErrors,
  type ComplaintFormInput,
  type ComplaintLanguage,
} from '../utils/complaintGenerator';
import { AssistantApiError } from '../utils/geminiReliability';
import type { SubmitLetterVerificationInput } from '../utils/lawyerDesk';

interface ComplaintLetterPageProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  isAuthenticated?: boolean;
  userDisplayName?: string;
  verificationRequests?: LetterVerificationRequest[];
  onSubmitVerification?: (
    input: SubmitLetterVerificationInput
  ) => Promise<string>;
  onRequireSignIn?: () => void;
}

export function ComplaintLetter({
  language,
  onLanguageChange,
  isAuthenticated = false,
  userDisplayName,
  verificationRequests = [],
  onSubmitVerification,
  onRequireSignIn,
}: ComplaintLetterPageProps) {
  const isBn = language === 'bn';

  const [formValues, setFormValues] = useState<ComplaintFormInput>({
    workplaceName: '',
    employeeName: '',
    designation: '',
    complaintType: '',
    incidentDescription: '',
    outputLanguage: language,
  });
  const [fieldErrors, setFieldErrors] = useState<ComplaintFormErrors>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [generatedLetter, setGeneratedLetter] = useState<string>('');
  const [generatedLanguage, setGeneratedLanguage] =
    useState<ComplaintLanguage>(language);
  const [hasVerifiedStatutes, setHasVerifiedStatutes] = useState(false);
  const [usedVerifiedSections, setUsedVerifiedSections] = useState<string[]>(
    []
  );
  const [showDelayedProgress, setShowDelayedProgress] = useState(false);

  const inFlightRef = useRef(false);
  const lastSuccessRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const resultSectionRef = useRef<HTMLDivElement | null>(null);

  // Sync default outputLanguage with UI language before user generates a letter
  useEffect(() => {
    if (!generatedLetter && !isGenerating) {
      setFormValues((prev) => ({ ...prev, outputLanguage: language }));
    }
  }, [language, generatedLetter, isGenerating]);

  // Show delayed progress text after 5s of active letter generation
  useEffect(() => {
    if (!isGenerating) {
      setShowDelayedProgress(false);
      return;
    }
    const timer = setTimeout(() => {
      setShowDelayedProgress(true);
    }, COMPLAINT_PROGRESS_TEXT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isGenerating]);

  const handleFieldChange = <K extends ComplaintFieldKey>(
    field: K,
    value: ComplaintFormInput[K]
  ) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (apiError) {
      setApiError(null);
    }
  };

  const runGeneration = async (options?: { bypassCooldown?: boolean }) => {
    if (inFlightRef.current) {
      return;
    }

    const validation = validateComplaintForm(formValues, language);
    if (!validation.valid || !validation.sanitized) {
      setFieldErrors(validation.errors);
      return;
    }

    const sanitized = validation.sanitized;
    const dedupKey = JSON.stringify(sanitized);
    const now = Date.now();
    if (
      !options?.bypassCooldown &&
      dedupKey === lastSuccessRef.current.key &&
      now - lastSuccessRef.current.at < 800
    ) {
      return;
    }

    inFlightRef.current = true;
    setFieldErrors({});
    setApiError(null);
    setIsGenerating(true);

    try {
      const response = await generateComplaintLetter(sanitized, language);
      lastSuccessRef.current = { key: dedupKey, at: Date.now() };
      setGeneratedLetter(response.letterText);
      setGeneratedLanguage(response.outputLanguage);
      setHasVerifiedStatutes(Boolean(response.hasVerifiedStatutes));
      setUsedVerifiedSections(
        Array.isArray(response.usedVerifiedSections)
          ? response.usedVerifiedSections
          : []
      );
      setTimeout(() => {
        resultSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    } catch (err) {
      const fallbackMsg = isBn
        ? 'অভিযোগপত্র তৈরি করতে সমস্যা হয়েছে। আপনার তথ্য সুরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
        : 'Unable to generate the complaint letter right now. Your form details are preserved — please click Retry.';
      if (err instanceof AssistantApiError) {
        setApiError(err.message);
      } else if (err instanceof Error && err.message.trim()) {
        setApiError(err.message);
      } else {
        setApiError(fallbackMsg);
      }
    } finally {
      inFlightRef.current = false;
      setIsGenerating(false);
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="no-print flex flex-col gap-6 border-b border-slate-200 pb-8 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-700">
            {isBn
              ? 'স্বতন্ত্র কর্মী সহায়তা টুল · কোনো তথ্য সংরক্ষণ করা হয় না'
              : 'Independent Worker Tool · Temporary Processing Only'}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            {isBn
              ? 'কর্মক্ষেত্রের অভিযোগপত্র জেনারেটর'
              : 'Complaint Letter Generator'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {isBn
              ? 'বকেয়া বেতন, ওভারটাইম, হঠাৎ চাকরিচ্যুতি, ছুটি বা কর্মক্ষেত্রের নিরাপত্তা বিষয়ে HR বা ব্যবস্থাপনা কর্তৃপক্ষের কাছে দেওয়ার জন্য মার্জিত ও আনুষ্ঠানিক অভিযোগপত্র তৈরি করুন।'
              : 'Create a polite, structured workplace complaint letter in বাংলা or English for unpaid salary, overtime, sudden termination, denied leave, harassment, or safety concerns.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <div
            role="group"
            aria-label="Select display language"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1"
          >
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                language === 'en'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('bn')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                language === 'bn'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>
      </div>

      {/* Privacy Notice Banner */}
      <div className="no-print mt-6 flex items-start gap-3 rounded-xl border border-slate-200 bg-navy-50/50 px-4 py-3 text-xs leading-relaxed text-slate-700">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-navy-800" aria-hidden="true" />
        <p>
          {isBn
            ? 'গোপনীয়তা সুরক্ষা: আপনার কর্মস্থলের নাম, ব্যক্তিগত তথ্য, ঘটনার বিবরণ বা তৈরি করা চিঠি কোনো ডাটাবেস বা ফায়ারস্টোরে সংরক্ষণ করা হয় না।'
            : 'Privacy Guarantee: Your workplace details, personal name, incident description, and generated letter are processed temporarily and never saved to Firestore or any database.'}
        </p>
      </div>

      {/* Main Responsive Layout */}
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-12">
        <div className="no-print lg:col-span-6">
          <ComplaintForm
            values={formValues}
            errors={fieldErrors}
            uiLanguage={language}
            isGenerating={isGenerating}
            onChange={handleFieldChange}
            onSubmit={() => void runGeneration()}
          />
        </div>

        <div ref={resultSectionRef} className="lg:col-span-6">
          {/* Loading state */}
          {isGenerating && (
            <div
              role="status"
              aria-live="polite"
              className="no-print rounded-xl border border-slate-200 bg-white p-8 text-center"
            >
              <Loader2
                className="mx-auto h-8 w-8 animate-spin text-navy-900"
                aria-hidden="true"
              />
              <h2 className="mt-4 text-base font-semibold text-navy-900">
                {isBn
                  ? 'আপনার আনুষ্ঠানিক অভিযোগপত্র প্রস্তুত করা হচ্ছে...'
                  : 'Drafting Your Formal Complaint Letter...'}
              </h2>
              {showDelayedProgress && (
                <p
                  data-testid="complaint-progress-text"
                  className="mt-2 text-sm font-medium text-navy-800"
                >
                  {isBn ? 'চিঠি তৈরি হচ্ছে...' : 'Generating letter...'}
                </p>
              )}
              <p className="mt-2 text-sm text-slate-600">
                {isBn
                  ? 'সর্বোচ্চ ৫৫ সেকেন্ডের মধ্যে আপনার চিঠিটি তৈরি হয়ে যাবে। অনুগ্রহ করে অপেক্ষা করুন।'
                  : 'Structuring your submitted facts respectfully with a 55-second timeout safeguard.'}
              </p>
            </div>
          )}

          {/* Friendly Error State with Retry */}
          {!isGenerating && apiError && (
            <div
              role="alert"
              className="no-print rounded-xl border border-rose-200 bg-rose-50/70 p-6"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-rose-700"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <h2 className="text-sm font-semibold text-rose-900">
                    {isBn
                      ? 'চিঠি তৈরি করা সম্ভব হয়নি'
                      : 'Could Not Generate Letter'}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-rose-800">
                    {apiError}
                  </p>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => void runGeneration({ bypassCooldown: true })}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-navy-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {isBn ? 'আবার চেষ্টা করুন (Retry)' : 'Retry'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Generated Letter Result */}
          {!isGenerating && generatedLetter && (
            <ComplaintResult
              letterText={generatedLetter}
              outputLanguage={generatedLanguage}
              uiLanguage={language}
              employeeName={formValues.employeeName}
              hasVerifiedStatutes={hasVerifiedStatutes}
              usedVerifiedSections={usedVerifiedSections}
              isGenerating={isGenerating}
              isAuthenticated={isAuthenticated}
              onLetterChange={setGeneratedLetter}
              onRegenerate={() => void runGeneration({ bypassCooldown: true })}
              onRequireSignIn={onRequireSignIn}
              onSubmitVerification={
                onSubmitVerification
                  ? () =>
                      onSubmitVerification({
                        complaintType: formValues.complaintType,
                        outputLanguage: generatedLanguage,
                        originalLetter: generatedLetter,
                        requesterName:
                          formValues.employeeName.trim() ||
                          userDisplayName?.trim() ||
                          undefined,
                        workplaceName:
                          formValues.workplaceName.trim() || undefined,
                        designation: formValues.designation.trim() || undefined,
                      })
                  : undefined
              }
            />
          )}

          {/* Empty State before first generation */}
          {!isGenerating && !apiError && !generatedLetter && (
            <div className="no-print rounded-xl border border-slate-200 bg-slate-50/60 p-6 sm:p-8">
              <div className="flex items-center gap-2.5 text-navy-900">
                <FileEdit className="h-5 w-5" aria-hidden="true" />
                <h2 className="text-base font-semibold">
                  {isBn
                    ? 'চিঠির খসড়া এখানে দেখা যাবে'
                    : 'Your Formatted Letter Will Appear Here'}
                </h2>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {isBn
                  ? 'বাম পাশের ফর্মটি পূরণ করে "অভিযোগপত্র তৈরি করুন" বাটনে চাপ দিলে সম্পূর্ণ ১০টি অংশসহ একটি সম্পাদনাযোগ্য চিঠি তৈরি হবে:'
                  : 'Fill out the form and submit to generate an editable formal letter containing all standard sections:'}
              </p>
              <ol className="mt-4 grid gap-2 text-xs text-slate-700 sm:grid-cols-2">
                {(isBn
                  ? [
                      '১. তারিখ',
                      '২. প্রাপক (HR / কর্তৃপক্ষ)',
                      '৩. বিষয়',
                      '৪. আনুষ্ঠানিক সম্ভাষণ',
                      '৫. কর্মচারী ও কর্মস্থলের তথ্য',
                      '৬. অভিযোগ ও ঘটনার বিবরণ',
                      '৭. প্রযোজ্য শ্রম আইনের প্রসঙ্গ',
                      '৮. প্রত্যাশিত প্রতিকার / সমাধান',
                      '৯. আনুষ্ঠানিক সমাপ্তি',
                      '১০. স্বাক্ষরের অংশ',
                    ]
                  : [
                      '1. Date',
                      '2. Recipient (HR / Management)',
                      '3. Subject line',
                      '4. Formal opening',
                      '5. Employee & workplace details',
                      '6. Clear facts of the complaint',
                      '7. Applicable Labour Act context',
                      '8. Requested remedy',
                      '9. Formal closing',
                      '10. Employee signature block',
                    ]
                ).map((item) => (
                  <li key={item} className="py-0.5">
                    {item}
                  </li>
                ))}
              </ol>

              <p className="mt-6 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
                {getComplaintDisclaimer(language)}
              </p>
            </div>
          )}
        </div>
      </div>

      {isAuthenticated && verificationRequests.length > 0 && (
        <div className="no-print mt-10">
          <MyVerificationRequestsList
            requests={verificationRequests}
            language={language}
          />
        </div>
      )}
    </section>
  );
}
