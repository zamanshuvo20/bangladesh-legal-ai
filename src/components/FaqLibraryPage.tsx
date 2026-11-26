import {
  AlertCircle,
  ChevronDown,
  Database,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FaqItem, FaqLoadStatus, Language } from '../types/legal';
import { filterFaqs, getDefaultExpandedFaqId } from '../utils/legalSearch';
import { LegalDisclaimer } from './LegalDisclaimer';

interface FaqLibraryPageProps {
  faqs: FaqItem[];
  faqStatus: FaqLoadStatus;
  faqError: string | null;
  isDemoMode: boolean;
  onEnableDemoMode: () => void;
  onExitDemoMode: () => void;
  onRetryFirestore: () => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
}

const CATEGORIES = [
  'All',
  'Employment & Contracts',
  'Wages & Overtime',
  'Leave & Holidays',
  'Maternity & Welfare',
  'Termination & Gratuity',
  'Workplace Safety',
] as const;

export function FaqLibraryPage({
  faqs,
  faqStatus,
  faqError,
  isDemoMode,
  onEnableDemoMode,
  onExitDemoMode,
  onRetryFirestore,
  language,
  onLanguageChange,
}: FaqLibraryPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (faqs.length === 0) {
      return;
    }
    setExpandedIds((prev) => {
      const hasKnownId = faqs.some((item) => item.id in prev);
      if (hasKnownId) {
        return prev;
      }
      const firstId = getDefaultExpandedFaqId(faqs);
      return firstId ? { ...prev, [firstId]: true } : prev;
    });
  }, [faqs]);

  const filteredFaqs = useMemo(
    () => filterFaqs(faqs, searchQuery, selectedCategory, language),
    [faqs, searchQuery, selectedCategory, language]
  );

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const sourceSubtitle = isDemoMode
    ? language === 'bn'
      ? 'কর্মী প্রবেশাধিকার · অনুশীলন ও প্রদর্শনী মোড (স্থানীয় নমুনা ডেটা)'
      : 'Worker Access · Demonstration Mode (Local Demo Data)'
    : faqStatus === 'firestore'
    ? language === 'bn'
      ? 'কর্মী প্রবেশাধিকার · লাইভ ক্লাউড ফায়ারস্টোর'
      : 'Worker Access · Live Cloud Firestore'
    : faqStatus === 'loading'
    ? language === 'bn'
      ? 'কর্মী প্রবেশাধিকার · ক্লাউড ফায়ারস্টোরে সংযোগ হচ্ছে'
      : 'Worker Access · Connecting to Cloud Firestore'
    : faqStatus === 'error'
    ? language === 'bn'
      ? 'কর্মী প্রবেশাধিকার · ফায়ারস্টোর সংযোগ ত্রুটি'
      : 'Worker Access · Cloud Firestore Connection Error'
    : language === 'bn'
    ? 'কর্মী প্রবেশাধিকার · ক্লাউড ফায়ারস্টোর সংযুক্ত (০টি প্রকাশিত এন্ট্রি)'
    : 'Worker Access · Cloud Firestore Connected (0 Published Entries)';

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-6 border-b border-slate-200 pb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700" data-testid="faq-source-label">
            {sourceSubtitle}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            {language === 'bn'
              ? 'শ্রম আইন প্রশ্নোত্তর লাইব্রেরি'
              : 'Bangladesh Labour Law FAQ Library'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            {language === 'bn'
              ? 'নিয়োগপত্র, মজুরি, ওভারটাইম, ছুটি, প্রসূতি কল্যাণ ও কর্মক্ষেত্রের নিরাপত্তা বিষয়ে সাধারণ প্রশ্নোত্তর অনুসন্ধান করুন।'
              : 'Search plain-language questions covering employment contracts, wages, overtime, leave entitlements, maternity protection, and workplace safety.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          {isDemoMode && (
            <button
              type="button"
              onClick={onExitDemoMode}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              {language === 'bn'
                ? 'লাইভ ফায়ারস্টোরে ফিরুন'
                : 'Return to Live Firestore'}
            </button>
          )}

          <div
            role="group"
            aria-label="FAQ display language"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1"
          >
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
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
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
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

      {isDemoMode && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span>
            {language === 'bn'
              ? 'নমুনা মোড সক্রিয়: প্রদর্শিত প্রশ্নোত্তরগুলো শুধুমাত্র স্থানীয় নমুনা (DEMO_FAQS) এবং ক্লাউড ফায়ারস্টোরের প্রোডাকশন তথ্যের সাথে মিশ্রিত নয়।'
              : 'Demonstration Mode Active: Displaying local demonstration FAQs (DEMO_FAQS). Demo records are kept strictly separate from Cloud Firestore production data.'}
          </span>
        </div>
      )}

      {/* Search and Category Controls */}
      <div className="mt-8 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-xl">
            <label htmlFor="faq-search" className="sr-only">
              Search FAQ questions and legal references
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="faq-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'প্রশ্ন, ধারা বা বিষয় লিখুন (যেমন: মজুরি, ছুটি)...'
                  : 'Search questions, topics, or sections (e.g., overtime, maternity)...'
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <p className="text-xs font-medium tabular-nums text-slate-500">
            Showing {filteredFaqs.length} of {faqs.length} entries
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter FAQs by legal category"
          className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1.5"
        >
          {CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      {/* State-aware FAQ List */}
      <div className="mt-8 space-y-3" data-testid="faq-list">
        {!isDemoMode && faqStatus === 'loading' ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <Loader2
              className="mx-auto h-6 w-6 animate-spin text-blue-700"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-semibold text-navy-900">
              {language === 'bn'
                ? 'ক্লাউড ফায়ারস্টোর থেকে প্রশ্নোত্তর লোড হচ্ছে...'
                : 'Loading published FAQs from Cloud Firestore...'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {language === 'bn'
                ? 'অনুগ্রহ করে অপেক্ষা করুন।'
                : 'Connecting to the published FAQ collection.'}
            </p>
          </div>
        ) : !isDemoMode && faqStatus === 'error' ? (
          <div className="rounded-xl border border-red-200 bg-red-50/40 p-8 text-center">
            <AlertCircle
              className="mx-auto h-6 w-6 text-red-700"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-semibold text-navy-900">
              {language === 'bn'
                ? 'ক্লাউড ফায়ারস্টোর থেকে প্রশ্নোত্তর লোড করা যায়নি'
                : 'Unable to load FAQs from Cloud Firestore'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {faqError ||
                'Check your network connection or Firestore security rules and try again.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onRetryFirestore}
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {language === 'bn' ? 'পুনরায় চেষ্টা করুন' : 'Retry Firestore'}
              </button>
              <button
                type="button"
                onClick={onEnableDemoMode}
                className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                {language === 'bn'
                  ? 'নমুনা প্রশ্নোত্তর দেখুন (ডেমো)'
                  : 'Load Demonstration FAQs (Preview)'}
              </button>
            </div>
          </div>
        ) : !isDemoMode && faqStatus === 'empty' ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <Database
              className="mx-auto h-6 w-6 text-slate-400"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-semibold text-navy-900">
              {language === 'bn'
                ? 'ক্লাউড ফায়ারস্টোরে এখনো কোনো প্রকাশিত প্রশ্নোত্তর নেই'
                : 'No published FAQs in Cloud Firestore yet'}
            </p>
            <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600">
              {language === 'bn'
                ? 'ফায়ারস্টোর সংযোগ সফল হয়েছে, তবে "faqs" কালেকশনে এখনো কোনো প্রকাশিত নথি নেই। প্রশাসক প্যানেল থেকে যাচাইকৃত প্রশ্নোত্তর যোগ না হওয়া পর্যন্ত আপনি চাইলে অনুশীলনের জন্য নমুনা মোড চালু করতে পারেন।'
                : 'Cloud Firestore is connected, and the "faqs" collection currently has 0 published documents. Until an administrator publishes statutory FAQs, you can optionally switch to Demonstration Mode to preview sample entries.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onEnableDemoMode}
                className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                {language === 'bn'
                  ? 'নমুনা প্রশ্নোত্তর দেখুন (ডেমো)'
                  : 'Load Demonstration FAQs (Preview)'}
              </button>
            </div>
          </div>
        ) : filteredFaqs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-base font-semibold text-navy-900">
              {language === 'bn'
                ? 'কোনো মিল থাকা প্রশ্নোত্তর পাওয়া যায়নি'
                : 'No matching FAQ entries found'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {language === 'bn'
                ? 'ইংরেজি বা বাংলায় অন্য কীওয়ার্ড দিয়ে চেষ্টা করুন অথবা ক্যাটাগরি ফিল্টার রিসেট করুন।'
                : 'Try a broader keyword in English or Bangla, or reset the category filter.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
              }}
              className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              {language === 'bn' ? 'ফিল্টার রিসেট করুন' : 'Reset Filters'}
            </button>
          </div>
        ) : (
          filteredFaqs.map((item) => {
            const isExpanded = Boolean(expandedIds[item.id]);
            const question = language === 'bn' ? item.questionBn : item.questionEn;
            const answer = language === 'bn' ? item.answerBn : item.answerEn;
            const recordBadge = item.isDemo
              ? language === 'bn'
                ? 'নমুনা তথ্য (Demonstration Data)'
                : 'Demonstration Data'
              : language === 'bn'
              ? 'প্রকাশিত এন্ট্রি'
              : 'Published FAQ';

            return (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleItem(item.id)}
                  className="flex w-full items-start justify-between gap-4 p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-700"
                >
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {item.category} · Updated {item.updatedAt} · {recordBadge}
                    </p>
                    <h2 className="mt-1.5 text-base font-semibold leading-snug text-navy-900">
                      {question}
                    </h2>
                  </div>
                  <ChevronDown
                    className={`mt-1 h-5 w-5 shrink-0 text-slate-500 transition-transform duration-150 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-100 px-5 pb-5 pt-4">
                    <p className="text-sm leading-relaxed text-slate-700">
                      {answer}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <span className="font-medium text-navy-800">
                        Reference: {item.legalReference}
                      </span>
                      <span>Not formal legal advice</span>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      <LegalDisclaimer language={language} className="mt-10" />
    </section>
  );
}
