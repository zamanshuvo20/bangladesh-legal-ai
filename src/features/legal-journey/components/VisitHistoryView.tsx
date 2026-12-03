import {
  Calendar,
  CalendarCheck,
  ChevronRight,
  Clock,
  FileText,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  User,
} from 'lucide-react';
import { useMemo } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  formatDisplayDate,
  formatDisplayTime,
  formatMonthYearLabel,
  groupVisitsByMonth,
} from '../journeyUtils';
import {
  JOURNEY_VISIT_OUTCOMES,
  type JourneyPlace,
  type JourneyVisit,
  type JourneyVisitFilters,
  type JourneyVisitOutcome,
} from '../types';

interface VisitHistoryViewProps {
  language: Language;
  loading: boolean;
  visits: ReadonlyArray<JourneyVisit>;
  filteredVisits: ReadonlyArray<JourneyVisit>;
  places: ReadonlyArray<JourneyPlace>;
  filters: JourneyVisitFilters;
  onFiltersChange: (next: JourneyVisitFilters) => void;
  onResetFilters: () => void;
  onRecordVisit: () => void;
  onSelectVisit: (visit: JourneyVisit) => void;
}

export function getVisitOutcomeBadgeClasses(
  outcome: JourneyVisitOutcome
): string {
  switch (outcome) {
    case 'completed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'partial':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'rescheduled':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    default:
      return 'border-red-200 bg-red-50 text-red-800';
  }
}

export function VisitHistoryView({
  language,
  loading,
  visits,
  filteredVisits,
  places,
  filters,
  onFiltersChange,
  onResetFilters,
  onRecordVisit,
  onSelectVisit,
}: VisitHistoryViewProps) {
  const copy = JOURNEY_COPY[language];

  const placeFilterOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];
    const coveredNames = new Set<string>();

    for (const p of places) {
      options.push({ value: `id:${p.id}`, label: p.name });
      coveredNames.add(p.name.trim().toLowerCase());
    }

    for (const v of visits) {
      if (v.placeId && places.some((p) => p.id === v.placeId)) continue;
      const key = v.placeName.trim().toLowerCase();
      if (!key || coveredNames.has(key)) continue;
      coveredNames.add(key);
      options.push({ value: `name:${v.placeName}`, label: v.placeName });
    }

    return options.sort((a, b) => a.label.localeCompare(b.label));
  }, [places, visits]);

  const monthGroups = useMemo(
    () => groupVisitsByMonth(filteredVisits),
    [filteredVisits]
  );

  const hasActiveFilter =
    Boolean(filters.searchQuery.trim()) ||
    filters.placeFilter !== 'all' ||
    filters.outcome !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label htmlFor="journey-visits-search" className="sr-only">
              {copy.visits.searchPlaceholder}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="journey-visits-search"
                type="search"
                value={filters.searchQuery}
                onChange={(e) =>
                  onFiltersChange({ ...filters, searchQuery: e.target.value })
                }
                placeholder={copy.visits.searchPlaceholder}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="journey-visits-place-filter" className="sr-only">
              {copy.visits.allPlaces}
            </label>
            <select
              id="journey-visits-place-filter"
              aria-label={copy.visits.allPlaces}
              value={filters.placeFilter}
              onChange={(e) =>
                onFiltersChange({ ...filters, placeFilter: e.target.value })
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="all">{copy.visits.allPlaces}</option>
              {placeFilterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="journey-visits-outcome-filter" className="sr-only">
              {copy.visits.outcomeLabel}
            </label>
            <select
              id="journey-visits-outcome-filter"
              aria-label={copy.visits.outcomeLabel}
              value={filters.outcome}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  outcome: e.target.value as JourneyVisitOutcome | 'all',
                })
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="all">{copy.visits.allOutcomes}</option>
              {JOURNEY_VISIT_OUTCOMES.map((outcome) => (
                <option key={outcome} value={outcome}>
                  {copy.visitOutcomes[outcome]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
            <div className="grid flex-1 grid-cols-2 gap-2">
              <input
                type="date"
                aria-label={copy.visits.dateFromLabel}
                title={copy.visits.dateFromLabel}
                value={filters.dateFrom}
                onChange={(e) =>
                  onFiltersChange({ ...filters, dateFrom: e.target.value })
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
              />
              <input
                type="date"
                aria-label={copy.visits.dateToLabel}
                title={copy.visits.dateToLabel}
                value={filters.dateTo}
                onChange={(e) =>
                  onFiltersChange({ ...filters, dateTo: e.target.value })
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={onResetFilters}
                title={copy.filters.clearFilters}
                aria-label={copy.filters.clearFilters}
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {loading && visits.length === 0 ? (
        <div className="space-y-3" aria-label={copy.visits.loading}>
          <p className="text-sm font-medium text-slate-500">
            {copy.visits.loading}
          </p>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-24 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900">
            <CalendarCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-navy-900">
            {copy.visits.emptyTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            {copy.visits.emptyBody}
          </p>
          <button
            type="button"
            onClick={onRecordVisit}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{copy.visits.recordFirstVisit}</span>
          </button>
        </div>
      ) : filteredVisits.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center">
          <h2 className="text-base font-bold text-navy-900">
            {copy.visits.noMatchesTitle}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {copy.visits.noMatchesBody}
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-5 min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-slate-50"
          >
            {copy.filters.clearFilters}
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {monthGroups.map((group) => (
            <section
              key={group.monthKey}
              aria-labelledby={`visit-month-${group.monthKey}`}
            >
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
                <h2
                  id={`visit-month-${group.monthKey}`}
                  className="text-base font-bold tracking-tight text-navy-900"
                >
                  {formatMonthYearLabel(group.monthKey, language)}
                </h2>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {group.visits.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {group.visits.map((visit) => {
                  const formattedDate = formatDisplayDate(
                    visit.visitDate,
                    language
                  );
                  const formattedTime = formatDisplayTime(visit.visitTime);
                  const docsTotal =
                    visit.documentsSubmitted.length +
                    visit.documentsReceived.length;

                  return (
                    <button
                      key={visit.id}
                      type="button"
                      onClick={() => onSelectVisit(visit)}
                      className="group flex min-h-[64px] w-full items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:p-4"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-navy-900 sm:text-base">
                              {visit.placeName}
                            </span>
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getVisitOutcomeBadgeClasses(
                                visit.outcome
                              )}`}
                            >
                              {copy.visitOutcomes[visit.outcome]}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar
                                className="h-3.5 w-3.5 text-slate-400"
                                aria-hidden="true"
                              />
                              <span>{formattedDate}</span>
                            </span>

                            {formattedTime && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock
                                  className="h-3.5 w-3.5 text-slate-400"
                                  aria-hidden="true"
                                />
                                <span>{formattedTime}</span>
                              </span>
                            )}

                            {visit.personMet && (
                              <span className="inline-flex items-center gap-1">
                                <User
                                  className="h-3.5 w-3.5 text-slate-400"
                                  aria-hidden="true"
                                />
                                <span>
                                  {visit.personMet}
                                  {visit.personRole
                                    ? ` (${visit.personRole})`
                                    : ''}
                                </span>
                              </span>
                            )}

                            {docsTotal > 0 && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <FileText
                                  className="h-3.5 w-3.5 text-slate-400"
                                  aria-hidden="true"
                                />
                                <span>{docsTotal}</span>
                              </span>
                            )}
                          </div>

                          {(visit.discussion || visit.purpose) && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {visit.discussion || visit.purpose}
                            </p>
                          )}
                        </div>
                      </div>

                      <ChevronRight
                        className="mt-2 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-900"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
