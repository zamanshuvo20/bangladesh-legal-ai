import {
  Briefcase,
  Building2,
  ChevronRight,
  Mail,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Scale,
  Search,
  User,
  Users,
} from 'lucide-react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import { getVisitsForPerson, sanitizePhoneForHref } from '../journeyUtils';
import {
  JOURNEY_PERSON_RELATIONS,
  type JourneyPerson,
  type JourneyPersonFilters,
  type JourneyPersonRelation,
  type JourneyVisit,
} from '../types';

interface PeopleViewProps {
  language: Language;
  loading: boolean;
  people: ReadonlyArray<JourneyPerson>;
  filteredPeople: ReadonlyArray<JourneyPerson>;
  visits: ReadonlyArray<JourneyVisit>;
  filters: JourneyPersonFilters;
  onFiltersChange: (next: JourneyPersonFilters) => void;
  onResetFilters: () => void;
  onAddPerson: () => void;
  onSelectPerson: (person: JourneyPerson) => void;
}

export function PersonRelationIcon({
  relation,
  className = 'h-4 w-4',
}: {
  relation: JourneyPersonRelation;
  className?: string;
}) {
  switch (relation) {
    case 'lawyer':
    case 'legal_aid':
      return <Scale className={className} aria-hidden="true" />;
    case 'official':
      return <Building2 className={className} aria-hidden="true" />;
    case 'employer_side':
      return <Briefcase className={className} aria-hidden="true" />;
    case 'colleague':
      return <Users className={className} aria-hidden="true" />;
    default:
      return <User className={className} aria-hidden="true" />;
  }
}

export function PeopleView({
  language,
  loading,
  people,
  filteredPeople,
  visits,
  filters,
  onFiltersChange,
  onResetFilters,
  onAddPerson,
  onSelectPerson,
}: PeopleViewProps) {
  const copy = JOURNEY_COPY[language];
  const hasActiveFilter =
    Boolean(filters.searchQuery.trim()) || filters.relation !== 'all';

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <label htmlFor="journey-people-search" className="sr-only">
              {copy.people.searchPlaceholder}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="journey-people-search"
                type="search"
                value={filters.searchQuery}
                onChange={(e) =>
                  onFiltersChange({ ...filters, searchQuery: e.target.value })
                }
                placeholder={copy.people.searchPlaceholder}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:col-span-5">
            <label htmlFor="journey-people-relation-filter" className="sr-only">
              {copy.people.relationLabel}
            </label>
            <select
              id="journey-people-relation-filter"
              aria-label={copy.people.relationLabel}
              value={filters.relation}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  relation: e.target.value as JourneyPersonRelation | 'all',
                })
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              <option value="all">{copy.people.allRelations}</option>
              {JOURNEY_PERSON_RELATIONS.map((rel) => (
                <option key={rel} value={rel}>
                  {copy.personRelations[rel]}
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

      {loading && people.length === 0 ? (
        <div className="space-y-3" aria-label={copy.people.loading}>
          <p className="text-sm font-medium text-slate-500">
            {copy.people.loading}
          </p>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-24 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : people.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-navy-900">
            {copy.people.emptyTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            {copy.people.emptyBody}
          </p>
          <button
            type="button"
            onClick={onAddPerson}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{copy.people.addFirstPerson}</span>
          </button>
        </div>
      ) : filteredPeople.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center">
          <h2 className="text-base font-bold text-navy-900">
            {copy.people.noMatchesTitle}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {copy.people.noMatchesBody}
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
          {filteredPeople.map((person) => {
            const meetingCount = getVisitsForPerson(visits, person.id).length;
            const hasQuickContacts = Boolean(person.phone || person.email);

            return (
              <article
                key={person.id}
                className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300"
              >
                <button
                  type="button"
                  onClick={() => onSelectPerson(person)}
                  className="group flex min-h-[72px] w-full items-start justify-between gap-3 p-4 text-left hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-700"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
                      <PersonRelationIcon
                        relation={person.relation}
                        className="h-4 w-4"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-navy-900 sm:text-base">
                        {person.name}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span>{copy.personRelations[person.relation]}</span>
                        {person.role && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-700">{person.role}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-navy-800 tabular-nums">
                          {meetingCount} {copy.people.meetingsCountLabel}
                        </span>
                      </p>
                      {person.placeName && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                          <span className="truncate">{person.placeName}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <ChevronRight
                    className="mt-2 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-900"
                    aria-hidden="true"
                  />
                </button>

                {hasQuickContacts && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2">
                    {person.phone && (
                      <a
                        href={`tel:${sanitizePhoneForHref(person.phone)}`}
                        aria-label={`${copy.people.callAction} ${person.name}: ${person.phone}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:border-blue-300 hover:bg-blue-50/50"
                      >
                        <Phone className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                        <span className="tabular-nums">{person.phone}</span>
                      </a>
                    )}
                    {person.email && (
                      <a
                        href={`mailto:${person.email}`}
                        aria-label={`${copy.people.emailAction} ${person.name}: ${person.email}`}
                        className="inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:border-blue-300 hover:bg-blue-50/50"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0 text-blue-700" aria-hidden="true" />
                        <span className="truncate">{person.email}</span>
                      </a>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
