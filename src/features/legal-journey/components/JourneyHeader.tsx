import { AlertTriangle, Calendar, CheckCircle2, Clock, Plus } from 'lucide-react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import type { JourneyDashboardCounts } from '../types';

interface JourneyHeaderProps {
  language: Language;
  counts: JourneyDashboardCounts;
  onLanguageChange: (lang: Language) => void;
  onAddActivity: () => void;
}

export function JourneyHeader({
  language,
  counts,
  onLanguageChange,
  onAddActivity,
}: JourneyHeaderProps) {
  const copy = JOURNEY_COPY[language];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {copy.pageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Language toggle"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          >
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              aria-pressed={language === 'en'}
              className={`min-h-[40px] rounded-md px-3 text-xs font-semibold transition-colors ${
                language === 'en'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('bn')}
              aria-pressed={language === 'bn'}
              className={`min-h-[40px] rounded-md px-3 text-xs font-semibold transition-colors ${
                language === 'bn'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              বাংলা
            </button>
          </div>

          <button
            type="button"
            onClick={onAddActivity}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{copy.addActivity}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">{copy.stats.today}</span>
            <Clock className="h-4 w-4 text-blue-700" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-navy-900 tabular-nums">
            {counts.today}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">{copy.stats.upcoming}</span>
            <Calendar className="h-4 w-4 text-navy-700" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-navy-900 tabular-nums">
            {counts.upcoming}
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            counts.overdue > 0
              ? 'border-red-300 bg-red-50/70'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div
            className={`flex items-center justify-between ${
              counts.overdue > 0 ? 'text-red-800' : 'text-slate-600'
            }`}
          >
            <span className="text-xs font-semibold">{copy.stats.overdue}</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                counts.overdue > 0 ? 'text-red-700' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
              counts.overdue > 0 ? 'text-red-900' : 'text-navy-900'
            }`}
          >
            {counts.overdue}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-semibold">{copy.stats.done}</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-navy-900 tabular-nums">
            {counts.done}
          </p>
        </div>
      </div>
    </div>
  );
}
