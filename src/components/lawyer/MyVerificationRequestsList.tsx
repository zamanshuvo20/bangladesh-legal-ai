import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileCheck2,
  FileText,
  MessageSquareText,
} from 'lucide-react';
import { useState } from 'react';
import type { Language, LetterVerificationRequest } from '../../types/legal';
import {
  downloadComplaintDocx,
  downloadComplaintPdf,
} from '../../utils/complaintExport';

interface MyVerificationRequestsListProps {
  requests: LetterVerificationRequest[];
  language?: Language;
  heading?: string;
  emptyMessage?: string;
}

export function MyVerificationRequestsList({
  requests,
  language = 'en',
  heading,
  emptyMessage,
}: MyVerificationRequestsListProps) {
  const isBn = language === 'bn';
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleDownloadPdf = async (
    req: LetterVerificationRequest,
    variant: 'original' | 'verified'
  ) => {
    const text =
      variant === 'verified' ? req.verifiedLetter : req.originalLetter;
    if (!text) return;
    const key = `${req.id}-${variant}-pdf`;
    setExportError(null);
    setDownloadingKey(key);
    try {
      await downloadComplaintPdf({
        letterText: text,
        language: req.outputLanguage,
        employeeName: req.requesterName || variant,
      });
    } catch {
      setExportError(
        isBn
          ? 'PDF ডাউনলোড করা যায়নি। অনুগ্রহ করে DOCX ব্যবহার করুন।'
          : 'Unable to export PDF in this browser. Please try DOCX instead.'
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadDocx = (
    req: LetterVerificationRequest,
    variant: 'original' | 'verified'
  ) => {
    const text =
      variant === 'verified' ? req.verifiedLetter : req.originalLetter;
    if (!text) return;
    setExportError(null);
    try {
      downloadComplaintDocx({
        letterText: text,
        language: req.outputLanguage,
        employeeName: req.requesterName || variant,
      });
    } catch {
      setExportError(
        isBn
          ? 'DOCX ডাউনলোড করতে সমস্যা হয়েছে।'
          : 'Unable to download DOCX file right now.'
      );
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-navy-900">
            {heading ??
              (isBn
                ? 'আমার আইনজীবী যাচাইকরণ অনুরোধসমূহ'
                : 'My Lawyer Verification Requests')}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {isBn
              ? 'আপনার জমা দেওয়া অভিযোগপত্রগুলোর বর্তমান অবস্থা এবং যাচাইকৃত সংস্করণ এখান থেকে ডাউনলোড করুন।'
              : 'Track the status of your submitted letters and download either your original draft or the lawyer-verified letter.'}
          </p>
        </div>
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-500">
          {requests.length} {isBn ? 'টি অনুরোধ' : requests.length === 1 ? 'request' : 'requests'}
        </span>
      </div>

      {exportError && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          {exportError}
        </p>
      )}

      {requests.length === 0 ? (
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          {emptyMessage ??
            (isBn
              ? 'এখনো কোনো অভিযোগপত্র যাচাইয়ের জন্য পাঠানো হয়নি।'
              : 'You have not submitted any complaint letters for lawyer verification yet.')}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {requests.map((req) => {
            const isVerified = req.status === 'Verified' && Boolean(req.verifiedLetter);
            const isExpanded = expandedId === req.id;

            return (
              <li key={req.id} className="py-4 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-navy-900">
                        {req.title}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          isVerified
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {isVerified ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Clock className="h-3 w-3" aria-hidden="true" />
                        )}
                        {isVerified
                          ? isBn
                            ? 'যাচাইকৃত (Verified)'
                            : 'Verified'
                          : isBn
                          ? 'অপেক্ষমাণ (Pending)'
                          : 'Pending'}
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-slate-500">
                      {req.complaintType}
                      {req.workplaceName ? ` · ${req.workplaceName}` : ''} ·{' '}
                      <span className="tabular-nums">
                        {isBn ? 'জমা:' : 'Submitted:'} {req.createdAt}
                      </span>
                      {req.verifiedAt ? (
                        <span className="tabular-nums">
                          {' '}
                          · {isBn ? 'যাচাই:' : 'Verified:'} {req.verifiedAt}
                        </span>
                      ) : null}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId((prev) => (prev === req.id ? null : req.id))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        {isBn ? 'লুকান' : 'Hide Letter'}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        {isBn ? 'চিঠি দেখুন' : 'View Letter'}
                      </>
                    )}
                  </button>
                </div>

                {req.reviewComments && (
                  <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-xs text-slate-700">
                    <p className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                      <MessageSquareText className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                      {isBn ? 'আইনজীবীর মন্তব্য:' : 'Lawyer Review Comments:'}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                      {req.reviewComments}
                    </p>
                  </div>
                )}

                {/* Download actions */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingKey === `${req.id}-original-pdf`}
                    onClick={() => void handleDownloadPdf(req, 'original')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBn ? 'মূল চিঠি (PDF)' : 'Original Letter (PDF)'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadDocx(req, 'original')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBn ? 'মূল চিঠি (DOCX)' : 'Original (DOCX)'}
                  </button>

                  {isVerified && (
                    <>
                      <button
                        type="button"
                        disabled={downloadingKey === `${req.id}-verified-pdf`}
                        onClick={() => void handleDownloadPdf(req, 'verified')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isBn ? 'যাচাইকৃত চিঠি (PDF)' : 'Verified Letter (PDF)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadDocx(req, 'verified')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/70"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        {isBn ? 'যাচাইকৃত (DOCX)' : 'Verified (DOCX)'}
                      </button>
                    </>
                  )}
                </div>

                {isExpanded && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        {isBn ? 'মূল চিঠি' : 'Original Submitted Letter'}
                      </p>
                      <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                        {req.originalLetter}
                      </pre>
                    </div>

                    {isVerified && req.verifiedLetter && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                          {isBn ? 'আইনজীবী যাচাইকৃত চিঠি' : 'Lawyer Verified Letter'}
                        </p>
                        <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-900">
                          {req.verifiedLetter}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
