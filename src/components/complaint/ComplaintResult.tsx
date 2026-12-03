import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  RefreshCw,
  Scale,
} from 'lucide-react';
import { useState } from 'react';
import type { Language } from '../../types/legal';
import {
  copyComplaintLetter,
  downloadComplaintDocx,
  downloadComplaintPdf,
} from '../../utils/complaintExport';
import {
  getComplaintDisclaimer,
  type ComplaintLanguage,
} from '../../utils/complaintGenerator';

interface ComplaintResultProps {
  letterText: string;
  outputLanguage: ComplaintLanguage;
  uiLanguage: Language;
  employeeName: string;
  hasVerifiedStatutes: boolean;
  usedVerifiedSections: string[];
  isGenerating: boolean;
  isAuthenticated?: boolean;
  onLetterChange: (updated: string) => void;
  onRegenerate: () => void;
  onSubmitVerification?: () => Promise<string>;
  onRequireSignIn?: () => void;
}

export function ComplaintResult({
  letterText,
  outputLanguage,
  uiLanguage,
  employeeName,
  hasVerifiedStatutes,
  usedVerifiedSections,
  isGenerating,
  isAuthenticated = false,
  onLetterChange,
  onRegenerate,
  onSubmitVerification,
  onRequireSignIn,
}: ComplaintResultProps) {
  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(
    null
  );
  const [submittedRequestInfo, setSubmittedRequestInfo] = useState<{
    id: string;
    letterSnapshot: string;
  } | null>(null);
  const [signInPromptVisible, setSignInPromptVisible] = useState(false);

  const isBn = uiLanguage === 'bn';
  const disclaimerText = getComplaintDisclaimer(outputLanguage);

  const handleCopy = async () => {
    setExportError(null);
    try {
      await copyComplaintLetter(letterText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setExportError(
        isBn
          ? 'ক্লিপবোর্ডে কপি করা যায়নি। টেক্সট বক্স থেকে সরাসরি কপি করুন।'
          : 'Unable to copy automatically. Please select and copy from the letter editor.'
      );
    }
  };

  const handleDownloadPdf = async () => {
    setExportError(null);
    setExportingPdf(true);
    try {
      await downloadComplaintPdf({
        letterText,
        language: outputLanguage,
        employeeName,
      });
    } catch {
      setExportError(
        isBn
          ? 'PDF ডাউনলোড করতে সমস্যা হয়েছে। অনুগ্রহ করে Print বা DOCX ব্যবহার করুন।'
          : 'Unable to generate PDF in this browser. You can use Print Letter or Download DOCX.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadDocx = () => {
    setExportError(null);
    try {
      downloadComplaintDocx({
        letterText,
        language: outputLanguage,
        employeeName,
      });
    } catch {
      setExportError(
        isBn
          ? 'DOCX ডাউনলোড করতে সমস্যা হয়েছে।'
          : 'Unable to generate DOCX file right now.'
      );
    }
  };

  const handlePrint = () => {
    setExportError(null);
    document.body.classList.add('printing-complaint-letter');
    const cleanup = () => {
      document.body.classList.remove('printing-complaint-letter');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  const alreadySubmittedCurrentDraft = Boolean(
    submittedRequestInfo && submittedRequestInfo.letterSnapshot === letterText
  );

  const handleRequestVerification = async () => {
    setVerificationError(null);
    setSignInPromptVisible(false);

    if (!isAuthenticated) {
      setSignInPromptVisible(true);
      return;
    }

    if (!onSubmitVerification || alreadySubmittedCurrentDraft) {
      return;
    }

    setSubmittingVerification(true);
    try {
      const id = await onSubmitVerification();
      setSubmittedRequestInfo({ id, letterSnapshot: letterText });
    } catch (err) {
      setVerificationError(
        err instanceof Error
          ? err.message
          : isBn
          ? 'যাচাইকরণের অনুরোধ জমা দিতে সমস্যা হয়েছে। আপনি চাইলে চিঠিটি সরাসরি ডাউনলোড করতে পারেন।'
          : 'Unable to submit verification request right now. You can still download your letter immediately.'
      );
    } finally {
      setSubmittingVerification(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-navy-900">
              {isBn
                ? '২. তৈরি করা অভিযোগপত্র (সম্পাদনাযোগ্য)'
                : '2. Generated Complaint Letter (Editable)'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {isBn
                ? 'প্রয়োজন অনুযায়ী নিচের খসড়াটি সরাসরি সম্পাদনা করে কপি বা ডাউনলোড করুন।'
                : 'Review and edit any line directly before copying, downloading, or printing.'}
            </p>
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={onRegenerate}
            className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isBn ? 'পুনরায় তৈরি করুন' : 'Generate Again'}
          </button>
        </div>

        {/* Grounding metadata line (clean unboxed text, zero pills) */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>
            {outputLanguage === 'bn'
              ? isBn
                ? 'ভাষা: বাংলা'
                : 'Language: Bangla (বাংলা)'
              : isBn
              ? 'ভাষা: ইংরেজি'
              : 'Language: English'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {hasVerifiedStatutes && usedVerifiedSections.length > 0
              ? `${
                  isBn ? 'যাচাইকৃত ধারা:' : 'Verified references:'
                } ${usedVerifiedSections.join(', ')}`
              : isBn
              ? 'সাধারণ তথ্যগত খসড়া (অযাচাইকৃত ধারা ছাড়া)'
              : 'General workplace draft (unverified section numbers omitted)'}
          </span>
        </div>

        {/* Editable formal letter area */}
        <div className="mt-4">
          <label htmlFor="generated-complaint-editor" className="sr-only">
            {isBn
              ? 'তৈরি করা অভিযোগপত্র সম্পাদনা করুন'
              : 'Edit generated complaint letter'}
          </label>
          <textarea
            id="generated-complaint-editor"
            rows={18}
            value={letterText}
            onChange={(e) => onLetterChange(e.target.value)}
            lang={outputLanguage === 'bn' ? 'bn' : 'en'}
            className="block w-full rounded-lg border border-slate-300 bg-slate-50/40 p-5 text-sm leading-7 text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            style={{
              fontFamily:
                outputLanguage === 'bn'
                  ? '"Noto Sans Bengali", "Plus Jakarta Sans", sans-serif'
                  : '"Plus Jakarta Sans", "Noto Sans Bengali", sans-serif',
            }}
          />
        </div>

        {/* Export Action Toolbar */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-navy-800"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                {isBn ? 'কপি হয়েছে' : 'Copied'}
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                {isBn ? 'চিঠি কপি করুন' : 'Copy Letter'}
              </>
            )}
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportingPdf
              ? isBn
                ? 'PDF তৈরি হচ্ছে...'
                : 'Preparing PDF...'
              : isBn
              ? 'PDF ডাউনলোড'
              : 'Download PDF'}
          </button>

          <button
            type="button"
            onClick={handleDownloadDocx}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            {isBn ? 'DOCX ডাউনলোড' : 'Download DOCX'}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {isBn ? 'চিঠি প্রিন্ট করুন' : 'Print Letter'}
          </button>
        </div>

        {exportError && (
          <p
            role="alert"
            className="mt-3 text-xs font-medium text-rose-700"
          >
            {exportError}
          </p>
        )}

        {/* Optional Lawyer Verification Choice Card */}
        {onSubmitVerification && (
          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700">
                <Scale className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-navy-900">
                  {isBn
                    ? 'আপনি কি এই চিঠিটির জন্য আইনজীবীর যাচাইকরণ (Lawyer Verification) চাইবেন?'
                    : 'Would you like to request lawyer verification for this letter?'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {isBn
                    ? 'যাচাইকরণ সম্পূর্ণ ঐচ্ছিক। আপনি চাইলে এখনই মূল চিঠিটি ডাউনলোড করতে পারেন অথবা অনুমোদিত আইনজীবীর পর্যালোচনার জন্য Lawyer Desk-এ জমা দিতে পারেন।'
                    : 'Lawyer verification is completely optional. You can download your generated letter immediately, or submit it to Lawyer Desk for review by an approved lawyer.'}
                </p>

                <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBn ? 'চিঠি ডাউনলোড করুন' : 'Download Letter'}
                  </button>

                  <button
                    type="button"
                    disabled={
                      submittingVerification || alreadySubmittedCurrentDraft
                    }
                    onClick={() => void handleRequestVerification()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-800 disabled:opacity-60"
                  >
                    <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                    {submittingVerification
                      ? isBn
                        ? 'জমা দেওয়া হচ্ছে...'
                        : 'Submitting...'
                      : alreadySubmittedCurrentDraft
                      ? isBn
                        ? 'যাচাইয়ের জন্য জমা হয়েছে'
                        : 'Verification Requested'
                      : isBn
                      ? 'আইনজীবী যাচাইয়ের অনুরোধ করুন'
                      : 'Request Lawyer Verification'}
                  </button>
                </div>

                {signInPromptVisible && !isAuthenticated && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <p>
                      {isBn
                        ? 'আইনজীবীর যাচাইয়ের অনুরোধ পাঠাতে ও পরে যাচাইকৃত চিঠি ডাউনলোড করতে অনুগ্রহ করে আপনার অ্যাকাউন্টে সাইন ইন করুন।'
                        : 'Please sign in to submit this letter for lawyer verification and track your review status. Downloading your generated letter above remains free without signing in.'}
                    </p>
                    {onRequireSignIn && (
                      <button
                        type="button"
                        onClick={onRequireSignIn}
                        className="mt-2 rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-navy-900 hover:bg-amber-100/50"
                      >
                        {isBn ? 'সাইন ইন / নিবন্ধন করুন' : 'Sign In / Register'}
                      </button>
                    )}
                  </div>
                )}

                {verificationError && (
                  <p
                    role="alert"
                    className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
                  >
                    {verificationError}
                  </p>
                )}

                {submittedRequestInfo && (
                  <div
                    role="status"
                    className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
                  >
                    <p className="font-semibold">
                      {isBn
                        ? 'আপনার যাচাইকরণের অনুরোধ সফলভাবে Lawyer Desk-এ জমা হয়েছে।'
                        : 'Verification request submitted to Lawyer Desk (Status: Pending).'}
                    </p>
                    <p className="mt-1 text-emerald-800">
                      {isBn
                        ? 'নিচের তালিকা বা My Profile থেকে আপনার অনুরোধের অবস্থা দেখতে এবং যাচাইকৃত চিঠি ডাউনলোড করতে পারবেন।'
                        : 'You can track review comments and download both your original and lawyer-verified letter below or from My Account & Profile.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Required localized disclaimer */}
        <aside
          aria-label="Draft disclaimer"
          className="mt-6 rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs leading-relaxed text-slate-700"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-navy-800"
              aria-hidden="true"
            />
            <p>{disclaimerText}</p>
          </div>
        </aside>
      </div>

      {/* Clean A4 print-only representation synced with user's edits */}
      <article
        aria-hidden="true"
        className="complaint-print-sheet hidden bg-white text-slate-900"
        style={{
          fontFamily:
            outputLanguage === 'bn'
              ? '"Noto Sans Bengali", "Plus Jakarta Sans", sans-serif'
              : '"Plus Jakarta Sans", "Noto Sans Bengali", sans-serif',
        }}
      >
        <div className="whitespace-pre-wrap text-[11pt] leading-[1.65] text-slate-900">
          {letterText}
        </div>
        <div className="mt-8 border-t border-slate-300 pt-3 text-[9pt] italic text-slate-600">
          {disclaimerText}
        </div>
      </article>
    </div>
  );
}
