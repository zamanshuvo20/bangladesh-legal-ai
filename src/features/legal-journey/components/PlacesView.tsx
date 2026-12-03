import {
  Building,
  Building2,
  ChevronRight,
  Landmark,
  MapPin,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Shield,
} from 'lucide-react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import { getVisitsForPlace } from '../journeyUtils';
import {
  JOURNEY_PLACE_TYPES,
  type JourneyPlace,
  type JourneyPlaceFilters,
  type JourneyPlaceType,
  type JourneyVisit,
} from '../types';

interface PlacesViewProps {
  language: Language;
  loading: boolean;
  places: ReadonlyArray<JourneyPlace>;
  filteredPlaces: ReadonlyArray<JourneyPlace>;
  visits: ReadonlyArray<JourneyVisit>;
  filters: JourneyPlaceFilters;
  onFiltersChange: (next: JourneyPlaceFilters) => void;
  onResetFilters: () => void;
  onAddPlace: () => void;
  onSelectPlace: (place: JourneyPlace) => void;
}

export function PlaceTypeIcon({
  type,
  className = 'h-4 w-4',
}: {
  type: JourneyPlaceType;
  className?: string;
}) {
  switch (type) {
    case 'court':
      return <Landmark className={className} aria-hidden="true" />;
    case 'labour_office':
      return <Building2 className={className} aria-hidden="true" />;
    case 'government_office':
      return <Building className={className} aria-hidden="true" />;
    case 'legal_aid':
      return <Scale className={className} aria-hidden="true" />;
    case 'police_station':
      return <Shield className={className} aria-hidden="true" />;
    default:
      return <MapPin className={className} aria-hidden="true" />;
  }
}

export function PlacesView({
  language,
  loading,
  places,
  filteredPlaces,
  visits,
  filters,
  onFiltersChange,
  onResetFilters,
  onAddPlace,
  onSelectPlace,
}: PlacesViewProps) {
  const copy = JOURNEY_COPY[language];
  const hasActiveFilter =
    Boolean(filters.searchQuery.trim()) || filters.type !== 'all';

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label htmlFor="journey-places-search" className="sr-only">
              {copy.places.searchPlaceholder}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="journey-places-search"
                type="search"
                value={filters.searchQuery}
                onChange={(e) =>
                  onFiltersChange({ ...filters, searchQuery: e.target.value })
                }
                placeholder={copy.places.searchPlaceholder}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:col-span-5">
            <label htmlFor="journey-places-type-filter" className="sr-only">
              {copy.places.typeLabel}
            </label>
            <select
              id="journey-places-type-filter"
              aria-label={copy.places.typeLabel}
              value={filters.type}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  type: e.target.value as JourneyPlaceType | 'all',
                })
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="all">{copy.places.allTypes}</option>
              {JOURNEY_PLACE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {copy.placeTypes[type]}
                </option>
              ))}
            </select>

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

      {loading && places.length === 0 ? (
        <div className="space-y-3" aria-label={copy.places.loading}>
          <p className="text-sm font-medium text-slate-500">
            {copy.places.loading}
          </p>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-24 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : places.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900">
            <MapPin className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-navy-900">
            {copy.places.emptyTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            {copy.places.emptyBody}
          </p>
          <button
            type="button"
            onClick={onAddPlace}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{copy.places.addFirstPlace}</span>
          </button>
        </div>
      ) : filteredPlaces.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center">
          <h2 className="text-base font-bold text-navy-900">
            {copy.places.noMatchesTitle}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {copy.places.noMatchesBody}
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
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredPlaces.map((place) => {
            const placeVisitCount = getVisitsForPlace(visits, place).length;
            return (
              <button
                key={place.id}
                type="button"
                onClick={() => onSelectPlace(place)}
                className="group flex min-h-[72px] w-full items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
                    <PlaceTypeIcon type={place.type} className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-navy-900 sm:text-base">
                      {place.name}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span>{copy.placeTypes[place.type]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-navy-800 tabular-nums">
                        {placeVisitCount} {copy.places.visitsCountLabel}
                      </span>
                    </p>
                    {place.address && (
                      <p className="mt-1.5 line-clamp-1 text-xs text-slate-600">
                        {place.address}
                      </p>
                    )}
                    {place.instructions && (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                        {place.instructions}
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
      )}
    </div>
  );
}
