import { BookOpen, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ActChapter, Language } from '../types/legal';
import { highlightTextSegments, searchActSections } from '../utils/legalSearch';
import { LegalDisclaimer } from './LegalDisclaimer';

interface LabourActBrowserPageProps {
  chapters: ActChapter[];
  usingAuthenticContent?: boolean;
  language: Language;
  onLanguageChange: (lang: Language) => void;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = highlightTextSegments(text, query);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <mark
            key={idx}
            className="rounded-xs bg-blue-100 px-0.5 font-semibold text-navy-900"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </>
  );
}

export function LabourActBrowserPage({
  chapters,
  usingAuthenticContent = false,
  language,
  onLanguageChange,
}: LabourActBrowserPageProps) {
  const [keyword, setKeyword] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    chapters[0]?.id ?? ''
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    chapters[0]?.sections[0]?.id ?? ''
  );

  const searchHits = useMemo(
    () => searchActSections(chapters, keyword),
    [chapters, keyword]
  );

  const isSearching = keyword.trim().length > 0;

  const activeChapter =
    chapters.find((c) => c.id === selectedChapterId) ?? chapters[0];

  const activeSection = useMemo(() => {
    if (isSearching) {
      return (
        searchHits.find((hit) => hit.section.id === selectedSectionId)?.section ??
        searchHits[0]?.section ??
        null
      );
    }
    return (
      activeChapter?.sections.find((s) => s.id === selectedSectionId) ??
      activeChapter?.sections[0] ??
      null
    );
  }, [isSearching, searchHits, selectedSectionId, activeChapter]);

  const activeSectionChapter = useMemo(() => {
    if (!activeSection) return activeChapter;
    return (
      chapters.find((c) => c.id === activeSection.chapterId) ?? activeChapter
    );
  }, [activeSection, chapters, activeChapter]);

  const handleSelectChapter = (chapter: ActChapter) => {
    setSelectedChapterId(chapter.id);
    if (chapter.sections[0]) {
      setSelectedSectionId(chapter.sections[0].id);
    }
  };

  const englishText =
    activeSection?.contentEnglish?.trim() || activeSection?.bodyEn?.trim() || '';
  const banglaText =
    activeSection?.contentBangla?.trim() || activeSection?.bodyBn?.trim() || '';

  const primaryText =
    language === 'bn'
      ? banglaText || englishText
      : englishText || banglaText;

  const secondaryText =
    language === 'bn'
      ? banglaText && englishText
        ? englishText
        : ''
      : englishText && banglaText
      ? banglaText
      : '';

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-6 border-b border-slate-200 pb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-700">
            {usingAuthenticContent
              ? 'Statutory Structure · Verified Published Legal Content'
              : 'Statutory Structure · Demonstration Excerpts Only'}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            Bangladesh Labour Act, 2006 Browser
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            {usingAuthenticContent
              ? 'Navigate verified, published statutory chapters and sections or search keywords in English and Bangla Unicode.'
              : 'Navigate chapters and sections or search keywords in English and Bangla. Displayed clauses are clearly marked demonstration excerpts pending verified Bangladesh Gazette import.'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Act viewer language"
          className="inline-flex self-start rounded-lg border border-slate-200 bg-slate-50 p-1"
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

      {/* Keyword Search Bar */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-xl">
          <label htmlFor="act-keyword-search" className="sr-only">
            Search Labour Act chapters and sections by keyword
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="act-keyword-search"
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Highlight keywords across sections (e.g., overtime, wages, মজুরি)..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="Clear Act search keyword"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <p className="text-xs font-medium tabular-nums text-slate-500">
          {isSearching
            ? `${searchHits.length} matching sections found`
            : usingAuthenticContent
            ? `${chapters.length} published chapters loaded`
            : `${chapters.length} demonstration chapters loaded`}
        </p>
      </div>

      {/* Browser Layout: Chapters + Sections + Legal Text Viewer */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Column 1: Chapters or Search Hits */}
        <aside className="space-y-6 lg:col-span-4">
          {!isSearching ? (
            <>
              <div>
                <h2 className="text-xs font-semibold tracking-wide text-slate-500">
                  Chapters
                </h2>
                <div className="mt-2.5 space-y-1.5" role="list">
                  {chapters.map((chapter) => {
                    const selected = chapter.id === activeChapter?.id;
                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        onClick={() => handleSelectChapter(chapter)}
                        className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                          selected
                            ? 'border-blue-700 bg-navy-50 text-navy-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <p className="font-mono text-xs font-medium text-blue-700">
                          {chapter.chapterNumber}
                        </p>
                        <p className="mt-1 text-sm font-semibold">
                          {language === 'bn'
                            ? chapter.titleBn || chapter.titleEn
                            : chapter.titleEn || chapter.titleBn}
                        </p>
                        <p className="mt-1 text-xs tabular-nums text-slate-500">
                          {chapter.sections.length}{' '}
                          {usingAuthenticContent
                            ? chapter.sections.length === 1
                              ? 'published section'
                              : 'published sections'
                            : chapter.sections.length === 1
                            ? 'demonstration section'
                            : 'demonstration sections'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeChapter && (
                <div>
                  <h2 className="text-xs font-semibold tracking-wide text-slate-500">
                    Sections in {activeChapter.chapterNumber}
                  </h2>
                  <div className="mt-2.5 space-y-1.5">
                    {activeChapter.sections.map((section) => {
                      const selected = section.id === activeSection?.id;
                      const sectionHeading =
                        language === 'bn'
                          ? section.titleBn || section.sectionTitle || section.titleEn
                          : section.titleEn || section.sectionTitle || section.titleBn;
                      return (
                        <button
                          key={section.id}
                          type="button"
                          onClick={() => setSelectedSectionId(section.id)}
                          className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                            selected
                              ? 'border-navy-900 bg-navy-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <p
                            className={`font-mono text-xs ${
                              selected ? 'text-blue-200' : 'text-slate-500'
                            }`}
                          >
                            {section.sectionNumber}
                          </p>
                          <p className="mt-0.5 text-sm font-medium">
                            {sectionHeading}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div>
              <h2 className="text-xs font-semibold tracking-wide text-slate-500">
                Matching Sections
              </h2>
              {searchHits.length === 0 ? (
                <div className="mt-3 rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
                  No {usingAuthenticContent ? 'published' : 'demonstration'} sections matched &ldquo;{keyword}&rdquo;.
                </div>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {searchHits.map(({ chapter, section }) => {
                    const selected = section.id === activeSection?.id;
                    const sectionHeading =
                      language === 'bn'
                        ? section.titleBn || section.sectionTitle || section.titleEn
                        : section.titleEn || section.sectionTitle || section.titleBn;
                    return (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => {
                          setSelectedChapterId(chapter.id);
                          setSelectedSectionId(section.id);
                        }}
                        className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                          selected
                            ? 'border-blue-700 bg-navy-50 text-navy-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <p className="font-mono text-xs text-blue-700">
                          {chapter.chapterNumber} · {section.sectionNumber}
                        </p>
                        <p className="mt-1 text-sm font-semibold">
                          <HighlightedText
                            text={sectionHeading}
                            query={keyword}
                          />
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Column 2: Full Legal Text Viewer */}
        <div role="region" aria-label="Statutory legal text viewer" className="lg:col-span-8">
          {activeSection && activeSectionChapter ? (
            <article className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <p className="text-xs font-medium text-slate-500">
                  {activeSection.actName ? `${activeSection.actName} · ` : ''}
                  {activeSectionChapter.chapterNumber} · {activeSection.sectionNumber} ·{' '}
                  {activeSection.isDemo
                    ? 'Demonstration Text Only'
                    : `Published Verified Statutory Text${
                        activeSection.sourcePage
                          ? ` · Page ${activeSection.sourcePage}`
                          : ''
                      }`}
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-navy-800">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Statutory Viewer
                </span>
              </div>

              <h2 className="mt-5 text-2xl font-bold tracking-tight text-navy-900">
                <HighlightedText
                  text={
                    language === 'bn'
                      ? activeSection.titleBn ||
                        activeSection.sectionTitle ||
                        activeSection.titleEn
                      : activeSection.titleEn ||
                        activeSection.sectionTitle ||
                        activeSection.titleBn
                  }
                  query={keyword}
                />
              </h2>

              <p className="mt-2 text-xs text-slate-500">
                Chapter Context:{' '}
                {language === 'bn'
                  ? activeSectionChapter.summaryBn || activeSectionChapter.titleBn
                  : activeSectionChapter.summaryEn || activeSectionChapter.titleEn}
              </p>

              <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/50 p-5 sm:p-6">
                <p className="whitespace-pre-wrap font-serif text-base leading-8 text-slate-800">
                  <HighlightedText text={primaryText} query={keyword} />
                </p>
              </div>

              {/* Companion translation preview when both languages exist */}
              {secondaryText && (
                <div className="mt-6 border-t border-slate-100 pt-5">
                  <p className="text-xs font-semibold text-slate-500">
                    {language === 'bn'
                      ? 'English Reference Text'
                      : 'বাংলা পাঠ্য (Bangla Reference)'}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap font-serif text-sm leading-relaxed text-slate-600">
                    <HighlightedText text={secondaryText} query={keyword} />
                  </p>
                </div>
              )}

              {activeSection.keywords.length > 0 && (
                <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
                  Indexed keywords: {activeSection.keywords.join(' · ')}
                </div>
              )}
            </article>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
              <p className="text-base font-semibold text-navy-900">
                Select a chapter and section to view legal text
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Clear the search filter or choose a section from the left navigation panel.
              </p>
            </div>
          )}

          <LegalDisclaimer language={language} className="mt-6" />
        </div>
      </div>
    </section>
  );
}
