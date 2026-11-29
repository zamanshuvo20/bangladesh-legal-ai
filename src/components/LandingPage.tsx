import {
  ArrowRight,
  BookOpen,
  FileText,
  MessageSquare,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { AppPage, Language } from '../types/legal';
import { LegalDisclaimer } from './LegalDisclaimer';

interface LandingPageProps {
  language: Language;
  isAdmin: boolean;
  onLanguageChange: (lang: Language) => void;
  onNavigate: (page: AppPage) => void;
  onStartAiPrompt: (prompt: string) => void;
}

const HERO_IMAGE_SRC = '/src/assets/images/hero_legal_chambers_1795714546771.jpg';

const WORKPLACE_EXAMPLES: Array<{
  titleEn: string;
  titleBn: string;
  promptEn: string;
  promptBn: string;
}> = [
  {
    titleEn: 'Unpaid Overtime',
    titleBn: 'অতিরিক্ত কাজের (ওভারটাইম) টাকা না পাওয়া',
    promptEn:
      'I work 10 hours a day at a factory, but my employer pays no extra overtime rate. What are my rights?',
    promptBn:
      'আমি প্রতিদিন ১০ ঘণ্টা কাজ করি কিন্তু মালিক ওভারটাইম ভাতা দেয় না। শ্রম আইনে আমার কী অধিকার আছে?',
  },
  {
    titleEn: 'Sudden Termination',
    titleBn: 'হঠাৎ নোটিশ ছাড়া চাকরিচ্যুতি',
    promptEn:
      'My employer terminated me suddenly today without any written notice or compensation after 2 years of work.',
    promptBn:
      '২ বছর কাজ করার পর মালিক আমাকে কোনো লিখিত নোটিশ বা ক্ষতিপূরণ ছাড়াই হঠাৎ চাকরি থেকে বাদ দিয়েছে।',
  },
  {
    titleEn: 'Unpaid Monthly Salary',
    titleBn: 'মাসিক বেতন আটকে রাখা',
    promptEn:
      'amar last month er beton ekhono dicche na, manager ajke kal ke bolche. What can I do?',
    promptBn:
      'মাস শেষ হওয়ার পরও মালিক আমার গত মাসের বেতন আটকে রেখেছে। আমি কী পদক্ষেপ নিতে পারি?',
  },
  {
    titleEn: 'Denied Sick or Casual Leave',
    titleBn: 'অসুস্থতা বা নৈমিত্তিক ছুটি না দেওয়া',
    promptEn:
      'I am sick with a doctor prescription, but my supervisor refuses sick leave and threatens to cut my salary.',
    promptBn:
      'আমি অসুস্থ ও ডাক্তারের কাগজ আছে, তবুও সুপারভাইজার ছুটি না দিয়ে বেতন কেটে নেওয়ার ভয় দেখাচ্ছে।',
  },
  {
    titleEn: 'No Appointment Letter',
    titleBn: 'নিয়োগপত্র ও পরিচয়পত্র না থাকা',
    promptEn:
      'I have worked for 8 months without an appointment letter or ID card. Can I still claim my labour rights?',
    promptBn:
      'আমি ৮ মাস ধরে কাজ করছি কিন্তু কোনো নিয়োগপত্র বা আইডি কার্ড দেয়নি। আমি কি আইনি অধিকার পাব?',
  },
  {
    titleEn: 'Unsafe Workplace Hazard',
    titleBn: 'কর্মক্ষেত্রে ঝুঁকি বা নিরাপত্তা সংকট',
    promptEn:
      'Our factory floor has locked emergency exits and heavy chemical fumes causing workers to feel dizzy.',
    promptBn:
      'আমাদের কারখানার জরুরি বের হওয়ার গেট তালা দেওয়া থাকে এবং রাসায়নিক ধোঁয়ায় শ্বাসকষ্ট হচ্ছে।',
  },
];

export function LandingPage({
  language,
  isAdmin,
  onLanguageChange,
  onNavigate,
  onStartAiPrompt,
}: LandingPageProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div>
      {/* Top Promotional Banner Card for Complaint Letter Generator */}
      <section
        aria-label="Complaint Letter Generator promotion"
        className="border-b border-blue-200 bg-navy-50/70"
      >
        <div className="mx-auto max-w-[1200px] px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 rounded-xl border border-blue-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                    NEW
                  </span>
                  <h2 className="text-base font-bold text-navy-900">
                    {language === 'bn'
                      ? 'কর্মক্ষেত্রের অভিযোগপত্র জেনারেটর (বাংলা ও ইংরেজি)'
                      : 'Complaint Letter Generator (বাংলা & English)'}
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  {language === 'bn'
                    ? 'বকেয়া বেতন, ওভারটাইম, হঠাৎ চাকরিচ্যুতি বা ছুটি না পাওয়ার বিষয়ে HR-এর জন্য আনুষ্ঠানিক অভিযোগপত্র তৈরি করুন—PDF ও DOCX হিসেবে ডাউনলোডযোগ্য।'
                    : 'Draft a respectful, editable workplace complaint letter for unpaid salary, overtime, termination, or leave—ready to copy, print, or download as PDF & DOCX.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('complaint-letter')}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 self-start rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-navy-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:self-center"
            >
              {language === 'bn' ? 'অভিযোগপত্র তৈরি করুন' : 'Create Complaint Letter'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-between lg:col-span-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs font-medium text-slate-500">
                    Bangladesh Labour Act, 2006 · Worker Rights &amp; Legal Guidance
                  </p>
                  <div
                    role="group"
                    aria-label="Select display language"
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1"
                  >
                    <button
                      type="button"
                      onClick={() => onLanguageChange('en')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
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
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                        language === 'bn'
                          ? 'bg-white text-navy-900 shadow-xs'
                          : 'text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      বাংলা
                    </button>
                  </div>
                </div>

                <h1
                  className="mt-5 font-bold tracking-tight text-navy-900"
                  style={{
                    fontSize: 'clamp(2.25rem, 4vw, 3.35rem)',
                    lineHeight: 1.12,
                  }}
                >
                  {language === 'bn'
                    ? 'কর্মক্ষেত্রের অধিকার বুঝুন — সহজ ভাষায় ও সঠিক আইনি পথে'
                    : 'Understand Your Workplace Rights & Practical Next Steps'}
                </h1>

                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                  {language === 'bn'
                    ? 'বাংলাদেশ লিগ্যাল এআই শ্রমিক, কর্মচারী এবং সাধারণ মানুষের জন্য বাংলাদেশ শ্রম আইন, ২০০৬-এর ভিত্তিতে সহজ ভাষায় আইনি তথ্য ও করণীয় দিকনির্দেশনা প্রদান করে—বাংলা, ইংরেজি বা বাংলিশ ভাষায়।'
                    : 'Bangladesh Legal AI helps workers, employees, and everyday people understand their rights under the Bangladesh Labour Act, 2006 and take clear, practical steps—in English, বাংলা, or Banglish.'}
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('assistant')}
                  className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-5 py-3 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  {language === 'bn'
                    ? 'এআই আইনি সহায়তা নিন'
                    : 'Ask AI Assistant'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-navy-900 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {language === 'bn' ? 'প্রশ্নোত্তর লাইব্রেরি' : 'Explore FAQ Library'}
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('act')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {language === 'bn' ? 'শ্রম আইন ব্রাউজার' : 'Browse Labour Act'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-200 bg-navy-50">
                {!imageError ? (
                  <img
                    src={HERO_IMAGE_SRC}
                    alt="Legal reference library supporting workplace rights education in Bangladesh"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-gradient-to-br from-navy-50 to-slate-100 p-8 text-center">
                    <Scale className="h-10 w-10 text-navy-800" aria-hidden="true" />
                    <p className="mt-3 text-sm font-semibold text-navy-900">
                      Bangladesh Labour Act, 2006 Worker Guidance
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Plain-language rights explanations &amp; actionable next steps
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-Column Platform Scope Strip */}
          <div className="mt-10 grid grid-cols-2 gap-6 border-t border-slate-200 pt-8 md:grid-cols-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Primary Law</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                Labour Act, 2006
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Languages</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                English, বাংলা &amp; Banglish
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Built For</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                Workers &amp; Employees
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">AI Guidance</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                3-Stage Practical Support
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Common Workplace Problems Quick-Start */}
      <section className="border-b border-slate-200 bg-slate-50/70 py-12 sm:py-14">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-blue-700">
                {language === 'bn'
                  ? 'সাধারণ কর্মক্ষেত্রের সমস্যা'
                  : 'Common Workplace Situations'}
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-navy-900">
                {language === 'bn'
                  ? 'আপনার সমস্যার ধরন বেছে নিয়ে এআই সহায়তা শুরু করুন'
                  : 'Start with a Real Workplace Problem'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
            >
              {language === 'bn'
                ? 'নিজের ভাষায় প্রশ্ন লিখুন'
                : 'Describe your own situation'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WORKPLACE_EXAMPLES.map((item) => {
              const prompt = language === 'bn' ? item.promptBn : item.promptEn;
              return (
                <button
                  key={item.titleEn}
                  type="button"
                  onClick={() => onStartAiPrompt(prompt)}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-700 hover:bg-navy-50/30"
                >
                  <div>
                    <p className="text-sm font-semibold text-navy-900">
                      {language === 'bn' ? item.titleBn : item.titleEn}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      &ldquo;{prompt}&rdquo;
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 group-hover:text-navy-900">
                    {language === 'bn' ? 'এআই-কে জিজ্ঞাসা করুন' : 'Ask AI about this'}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Features Section */}
      <section className="bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-blue-700">Platform Capabilities</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              Clear Legal Guidance Without Legal Jargon
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Designed for workers, employees, and families seeking trustworthy information—backed by curated FAQs and verified Bangladesh Labour Act texts.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 md:col-span-2">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    01 · Worker AI Support
                  </span>
                  <MessageSquare className="h-5 w-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">
                  3-Stage AI Legal Assistant (English, বাংলা &amp; Banglish)
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Describe what happened at work in your own words. The assistant breaks down your situation into three clear parts: understanding your issue, explaining relevant Bangladesh Labour Act sections separately from plain guidance, and giving 2–3 practical next steps without overwhelming you.
                </p>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('assistant')}
                  className="text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Open AI Legal Assistant
                </button>
              </div>
            </article>

            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    02 · Public Resources
                  </span>
                  <BookOpen className="h-5 w-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">
                  Bilingual FAQ Library &amp; Act Browser
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Read verified plain-language answers on wages, overtime, leave, maternity benefits, and termination, or search statutory chapters directly—no sign-in needed.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
                >
                  FAQ Library
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('act')}
                  className="text-navy-900 hover:text-blue-700 hover:underline underline-offset-4"
                >
                  Labour Act Browser
                </button>
              </div>
            </article>

            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 md:col-span-3">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-3xl">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-navy-800" aria-hidden="true" />
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                      03 · Verified Legal Sources
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-semibold text-navy-900">
                    Admin-Verified Statutory Knowledge Base &amp; Privacy Controls
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Official legal documents and Bangla OCR pages go through manual admin verification before publication, and your saved AI conversations belong strictly to your account with one-click delete and clear controls.
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="shrink-0 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                  >
                    Open Admin Console
                  </button>
                )}
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="border-t border-slate-200 bg-slate-50/50 py-14 sm:py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-blue-700">3-Stage Support</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              How the AI Assistant Helps You Step by Step
            </h2>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            <div className="border-t border-slate-200 pt-5">
              <p className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                Stage 01 · Understand
              </p>
              <h3 className="mt-2 text-base font-semibold text-navy-900">
                Listen &amp; Clarify Your Situation
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Write in English, বাংলা, or Banglish. The assistant summarizes what happened and asks at most 2–3 focused questions if key facts are missing.
              </p>
            </div>

            <div className="border-t border-slate-200 pt-5">
              <p className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                Stage 02 · Analyze
              </p>
              <h3 className="mt-2 text-base font-semibold text-navy-900">
                Plain Explanation + Exact Law Quote
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                See what the Bangladesh Labour Act, 2006 says in simple everyday language, clearly separated from quoted statutory sections and honest uncertainty notes.
              </p>
            </div>

            <div className="border-t border-slate-200 pt-5">
              <p className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                Stage 03 · Act
              </p>
              <h3 className="mt-2 text-base font-semibold text-navy-900">
                2–3 Immediate Practical Next Steps
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Get prioritized safety advice when urgent, followed by 2–3 doable actions, plus expandable evidence checklists, DIFE/Legal Aid contacts, and message drafts.
              </p>
            </div>
          </div>

          <div className="mt-12">
            <LegalDisclaimer language={language} />
          </div>
        </div>
      </section>
    </div>
  );
}
