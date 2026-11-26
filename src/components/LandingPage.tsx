import { ArrowRight, BookOpen, Scale, Search, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { AppPage, Language } from '../types/legal';
import { LegalDisclaimer } from './LegalDisclaimer';

interface LandingPageProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onNavigate: (page: AppPage) => void;
}

const HERO_IMAGE_SRC = '/src/assets/images/hero_legal_chambers_1795714546771.jpg';

export function LandingPage({
  language,
  onLanguageChange,
  onNavigate,
}: LandingPageProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-between lg:col-span-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs font-medium text-slate-500">
                    Bangladesh Labour Act, 2006 · Bilingual Legal Information Platform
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
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.12 }}
                >
                  {language === 'bn'
                    ? 'বাংলাদেশ শ্রম আইন ২০০৬-এর স্পষ্ট তথ্য ও গবেষণা সহায়তা'
                    : 'Clear Labour Law Access for Workers and Legal Aid Teams'}
                </h1>

                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                  {language === 'bn'
                    ? 'বাংলাদেশ লিগ্যাল এআই শ্রমিকদের জন্য সহজবোধ্য শ্রম আইন প্রশ্নোত্তর এবং অনুমোদিত আইনজীবীদের জন্য ধারা-ভিত্তিক এআই গবেষণা সুবিধা প্রদান করে।'
                    : 'Bangladesh Legal AI organizes the Bangladesh Labour Act, 2006 into a bilingual public FAQ library, a searchable statutory browser, and a citation-grounded AI research desk reviewed by legal aid advocates.'}
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-5 py-3 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {language === 'bn' ? 'প্রশ্নোত্তর লাইব্রেরি দেখুন' : 'Explore FAQ Library'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('act')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-navy-900 whitespace-nowrap transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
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
                    alt="Legal aid researcher reviewing statutory volumes in a daylight law library"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-gradient-to-br from-navy-50 to-slate-100 p-8 text-center">
                    <Scale className="h-10 w-10 text-navy-800" aria-hidden="true" />
                    <p className="mt-3 text-sm font-semibold text-navy-900">
                      Bangladesh Labour Act, 2006 Reference Chambers
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Structured statutory reference &amp; legal aid workspace
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-Column Platform Scope Strip */}
          <div className="mt-10 grid grid-cols-2 gap-6 border-t border-slate-200 pt-8 md:grid-cols-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Statutory Focus</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                Labour Act, 2006
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Language Support</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                English &amp; বাংলা
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Access Roles</p>
              <p className="mt-1 text-base font-semibold tabular-nums text-navy-900">
                3 Defined Tiers
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Current Build Data</p>
              <p className="mt-1 text-base font-semibold text-navy-900">
                Demonstration Set
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Features Section (Asymmetric 2-row architectural grid) */}
      <section className="bg-slate-50/60 py-14 sm:py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-blue-700">Platform Capabilities</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              Built for Public Clarity and Advocate Oversight
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Every module separates public worker education from internal legal research and lawyer validation workflows.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 md:col-span-2">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    01 · Public Access
                  </span>
                  <BookOpen className="h-5 w-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">
                  Bilingual FAQ Library &amp; Labour Act 2006 Browser
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Workers can search plain-language questions on wages, overtime, leave, maternity protection, and termination in both English and Bangla, or inspect chapter-by-chapter demonstration statutory sections with live keyword highlighting.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Open FAQ Library
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('act')}
                  className="text-navy-900 hover:text-blue-700 hover:underline underline-offset-4"
                >
                  Open Labour Act Browser
                </button>
              </div>
            </article>

            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    02 · Research Desk
                  </span>
                  <Search className="h-5 w-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">
                  Citation-Grounded AI Assistant
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Authorized legal aid professionals can query the loaded Act excerpts via server-side Gemini integration with structured section references and persistent draft disclaimers.
                </p>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('assistant')}
                  className="text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
                >
                  View AI Assistant
                </button>
              </div>
            </article>

            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    03 · Quality Control
                  </span>
                  <ShieldCheck className="h-5 w-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">
                  Advocate Validation Panel
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Enrolled legal professionals inspect pending AI responses, record verification notes, and flag inaccurate statutory interpretations before publication.
                </p>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('lawyer')}
                  className="text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Open Lawyer Dashboard
                </button>
              </div>
            </article>

            <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 md:col-span-2">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                    04 · Governance &amp; Readiness
                  </span>
                  <Scale className="h-5 w-5 text-navy-800" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-navy-900">
                  Role-Based Administration &amp; Cloud Firestore Architecture
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Administrators manage bilingual FAQ entries, statutory document collections, authorized Bar Council advocate rosters, and system activity trails—architected cleanly for Firebase Authentication and Cloud Firestore deployment.
                </p>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-4 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-blue-700 hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Open Admin Console
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="border-t border-slate-200 bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-blue-700">Workflow</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              How Bangladesh Legal AI Works
            </h2>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            <div className="border-t border-slate-200 pt-5">
              <p className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                Step 01
              </p>
              <h3 className="mt-2 text-base font-semibold text-navy-900">
                Workers Search FAQs &amp; Act Texts
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Workers access plain-language questions and browse chapter sections in English or Bangla without requiring an account.
              </p>
            </div>

            <div className="border-t border-slate-200 pt-5">
              <p className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                Step 02
              </p>
              <h3 className="mt-2 text-base font-semibold text-navy-900">
                Legal Aid Teams Research with AI
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Authorized legal aid researchers submit bilingual queries to the server-side Gemini assistant, receiving draft answers anchored to section citations.
              </p>
            </div>

            <div className="border-t border-slate-200 pt-5">
              <p className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                Step 03
              </p>
              <h3 className="mt-2 text-base font-semibold text-navy-900">
                Lawyers Validate Before Publication
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                AI drafts remain unverified until an enrolled lawyer validates or flags them in the Lawyer Dashboard.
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
