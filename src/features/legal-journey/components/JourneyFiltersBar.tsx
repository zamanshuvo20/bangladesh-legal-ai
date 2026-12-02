import { RotateCcw, Search, Target } from 'lucide-react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  JOURNEY_ACTIVITY_TYPES,
  JOURNEY_PRIORITIES,
  JOURNEY_STATUSES,
  type JourneyActivityType,
  type JourneyFilters,
  type JourneyPriority,
  type JourneyStatus,
} from '../types';

interface JourneyFiltersBarProps {
  language: Language;
  filters: JourneyFilters;
  onChange: (next: JourneyFilters) => void;
  onReset: () => void;
}

export function JourneyFiltersBar({
  language,
  filters,
  onChange,
  onReset,
}: JourneyFiltersBarProps) {
  const copy = JOURNEY_COPY[language];

  const hasActiveFilter =
    Boolean(filters.searchQuery.trim()) ||
    filters.status !== 'all' ||
    filters.type !== 'all' ||
    filters.priority !== 'all' ||
    filters.goalsOnly;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <label htmlFor="journey-search-input" className="sr-only">
            {copy.filters.searchLabel}
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="journey-search-input"
              type="search"
              value={filters.searchQuery}
              onChange={(e) =>
                onChange({ ...filters, searchQuery: e.target.value })
              }
              placeholder={copy.filters.searchPlaceholder}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="journey-filter-status" className="sr-only">
            {copy.filters.statusLabel}
          </label>
          <select
            id="journey-filter-status"
            aria-label={copy.filters.statusLabel}
            value={filters.status}
            onChange={(e) =>
              onChange({
                ...filters,
                status: e.target.value as JourneyStatus | 'all',
              })
            }
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
          >
            <option value="all">{copy.filters.allStatuses}</option>
            {JOURNEY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {copy.statuses[status]}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="journey-filter-type" className="sr-only">
            {copy.filters.typeLabel}
          </label>
          <select
            id="journey-filter-type"
            aria-label={copy.filters.typeLabel}
            value={filters.type}
            onChange={(e) =>
              onChange({
                ...filters,
                type: e.target.value as JourneyActivityType | 'all',
              })
            }
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
          >
            <option value="all">{copy.filters.allTypes}</option>
            {JOURNEY_ACTIVITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {copy.types[type]}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="journey-filter-priority" className="sr-only">
            {copy.filters.priorityLabel}
          </label>
          <select
            id="journey-filter-priority"
            aria-label={copy.filters.priorityLabel}
            value={filters.priority}
            onChange={(e) =>
              onChange({
                ...filters,
                priority: e.target.value as JourneyPriority | 'all',
              })
            }
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
          >
            <option value="all">{copy.filters.allPriorities}</option>
            {JOURNEY_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {copy.priorities[priority]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
          <button
            type="button"
            aria-pressed={filters.goalsOnly}
            onClick={() =>
              onChange({ ...filters, goalsOnly: !filters.goalsOnly })
            }
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              filters.goalsOnly
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{copy.filters.goalsOnly}</span>
          </button>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onReset}
              title={copy.filters.clearFilters}
              aria-label={copy.filters.clearFilters}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-slate-700 transition-colors hover:bg-slate-100"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
