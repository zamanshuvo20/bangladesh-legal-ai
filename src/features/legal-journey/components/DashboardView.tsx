import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronRight,
  Clock,
  ListChecks,
  MapPin,
  MapPinPlus,
  Plus,
  Scale,
  User,
  UserPlus,
} from 'lucide-react';
import { useMemo } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  formatCountdownLabel,
  getNextCriticalActivity,
  getNextDays,
  getOverdue,
  getPendingNextActions,
  getRecentVisits,
  getToday,
} from '../journeyStats';
import { formatDisplayDate, formatDisplayTime } from '../journeyUtils';
import type {
  JourneyActivity,
  JourneyPerson,
  JourneyPlace,
  JourneyVisit,
} from '../types';
import { ActivityTypeIcon, getStatusBadgeClasses } from './JourneyTimeline';
import { ReminderBanner } from './ReminderBanner';
import { getVisitOutcomeBadgeClasses } from './VisitHistoryView';

interface DashboardViewProps {
  uid: string;
  language: Language;
  loading: boolean;
  mutating: boolean;
  todayDate: string;
  activities: ReadonlyArray<JourneyActivity>;
  places: ReadonlyArray<JourneyPlace>;
  visits: ReadonlyArray<JourneyVisit>;
  people: ReadonlyArray<JourneyPerson>;
  onAddActivity: () => void;
  onRecordVisit: () => void;
  onAddPlace: () => void;
  onAddPerson: () => void;
  onSelectActivity: (activity: JourneyActivity) => void;
  onMarkActivityDone: (activityId: string) => Promise<void>;
  onSelectVisit: (visit: JourneyVisit) => void;
  onOpenVisitsTab: () => void;
  onCreateFollowUpFromVisit: (
    visit: Pick<JourneyVisit, 'placeName' | 'nextAction' | 'visitDate'>
  ) => void;
}

export function DashboardView({
  uid,
  language,
  loading,
  mutating,
  todayDate,
  activities,
  places,
  visits,
  people,
  onAddActivity,
  onRecordVisit,
  onAddPlace,
  onAddPerson,
  onSelectActivity,
  onMarkActivityDone,
  onSelectVisit,
  onOpenVisitsTab,
  onCreateFollowUpFromVisit,
}: DashboardViewProps) {
  const copy = JOURNEY_COPY[language];
  const dCopy = copy.dashboard;

  const overdueActivities = useMemo(
    () => getOverdue(activities, todayDate),
    [activities, todayDate]
  );
  const todayActivities = useMemo(
    () => getToday(activities, todayDate),
    [activities, todayDate]
  );
  const next7DaysGroups = useMemo(
    () => getNextDays(activities, todayDate, 7),
    [activities, todayDate]
  );
  const nextCritical = useMemo(
    () => getNextCriticalActivity(activities, todayDate),
    [activities, todayDate]
  );
  const recentVisits = useMemo(() => getRecentVisits(visits, 3), [visits]);
  const pendingNextActions = useMemo(
    () => getPendingNextActions(visits, activities),
    [visits, activities]
  );

  const isBrandNewUser =
    !loading &&
    activities.length === 0 &&
    visits.length === 0 &&
    places.length === 0 &&
    people.length === 0;

  return (
    <div className="space-y-6">
      <ReminderBanner
        uid={uid}
        activities={activities}
        language={language}
        mutating={mutating}
        onMarkDone={onMarkActivityDone}
        onOpenActivity={onSelectActivity}
      />

      {/* Greeting + Quick Actions */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-navy-900 sm:text-xl">
              {dCopy.greeting}
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <span>
                {dCopy.todayDatePrefix}:{' '}
                <strong className="font-semibold text-navy-900 tabular-nums">
                  {formatDisplayDate(todayDate, language)}
                </strong>
              </span>
            </p>
          </div>

          <div
            aria-label={dCopy.quickActionsLabel}
            className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
          >
            <button
              type="button"
              onClick={onAddActivity}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800 whitespace-nowrap sm:text-sm"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{copy.addActivity}</span>
            </button>

            <button
              type="button"
              onClick={onRecordVisit}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-slate-50 whitespace-nowrap sm:text-sm"
            >
              <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{copy.visits.recordVisit}</span>
            </button>

            <button
              type="button"
              onClick={onAddPlace}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-slate-50 whitespace-nowrap sm:text-sm"
            >
              <MapPinPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{copy.places.addPlace}</span>
            </button>

            <button
              type="button"
              onClick={onAddPerson}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-slate-50 whitespace-nowrap sm:text-sm"
            >
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{copy.people.addPerson}</span>
            </button>
          </div>
        </div>
      </section>

      {loading && activities.length === 0 && visits.length === 0 ? (
        <div className="space-y-3" aria-label={copy.states.loading}>
          <p className="text-sm font-medium text-slate-500">
            {copy.states.loading}
          </p>
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-24 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : isBrandNewUser ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900">
            <Scale className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-navy-900">
            {dCopy.startJourneyTitle}
          </h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
            {dCopy.startJourneyBody}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onAddActivity}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{copy.addFirstActivity}</span>
            </button>
            <button
              type="button"
              onClick={onRecordVisit}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-navy-900 hover:bg-slate-50"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>{copy.visits.recordFirstVisit}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Next Hearing / Deadline Highlight */}
          <section
            aria-labelledby="dashboard-next-critical"
            className={`rounded-xl border p-4 sm:p-5 ${
              nextCritical
                ? 'border-navy-900/20 bg-navy-50/50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="dashboard-next-critical"
                className="text-sm font-bold text-navy-900"
              >
                {dCopy.nextCriticalTitle}
              </h3>
              {nextCritical && (
                <span
                  className={`text-xs font-bold tabular-nums ${
                    nextCritical.daysLeft === 0
                      ? 'text-red-700'
                      : nextCritical.daysLeft <= 2
                      ? 'text-amber-800'
                      : 'text-navy-900'
                  }`}
                >
                  {formatCountdownLabel(nextCritical.daysLeft, language)}
                </span>
              )}
            </div>

            {nextCritical ? (
              <button
                type="button"
                onClick={() => onSelectActivity(nextCritical.activity)}
                className="mt-3 flex min-h-[56px] w-full items-center justify-between gap-3 rounded-lg bg-white p-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-navy-50 text-navy-900">
                    <ActivityTypeIcon
                      type={nextCritical.activity.type}
                      className="h-4 w-4"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-navy-900 sm:text-base">
                      {nextCritical.activity.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span>{copy.types[nextCritical.activity.type]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatDisplayDate(
                          nextCritical.activity.date,
                          language
                        )}
                      </span>
                      {formatDisplayTime(nextCritical.activity.time) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatDisplayTime(nextCritical.activity.time)}
                          </span>
                        </>
                      )}
                      {nextCritical.activity.locationName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">
                            {nextCritical.activity.locationName}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                {dCopy.nextCriticalEmpty}
              </p>
            )}
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Primary Column: Needs Attention + Today + Next 7 Days */}
            <div className="space-y-5 lg:col-span-7">
              {/* Needs Attention */}
              <section
                aria-labelledby="dashboard-needs-attention"
                className={`rounded-xl border p-4 sm:p-5 ${
                  overdueActivities.length > 0
                    ? 'border-red-300 bg-red-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3
                      id="dashboard-needs-attention"
                      className={`flex items-center gap-2 text-base font-bold ${
                        overdueActivities.length > 0
                          ? 'text-red-900'
                          : 'text-navy-900'
                      }`}
                    >
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 ${
                          overdueActivities.length > 0
                            ? 'text-red-700'
                            : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{dCopy.needsAttentionTitle}</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {dCopy.needsAttentionSubtitle}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-slate-700 tabular-nums">
                    {overdueActivities.length}
                  </span>
                </div>

                {overdueActivities.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    {dCopy.allCaughtUp}
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-red-200/70 rounded-lg border border-red-200 bg-white">
                    {overdueActivities.map((act) => (
                      <li
                        key={act.id}
                        className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-navy-900">
                            {act.title}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                            <span>{copy.types[act.type]}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-red-700 tabular-nums">
                              {formatDisplayDate(act.date, language)}
                            </span>
                            {act.locationName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">
                                  {act.locationName}
                                </span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() => void onMarkActivityDone(act.id)}
                            aria-label={`${dCopy.markDoneAction}: ${act.title}`}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{dCopy.markDoneAction}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectActivity(act)}
                            aria-label={`${dCopy.openAction}: ${act.title}`}
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                          >
                            <span>{dCopy.openAction}</span>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Today Card */}
              <section
                aria-labelledby="dashboard-today"
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h3
                    id="dashboard-today"
                    className="flex items-center gap-2 text-base font-bold text-navy-900"
                  >
                    <Clock
                      className="h-4 w-4 text-blue-700"
                      aria-hidden="true"
                    />
                    <span>{dCopy.todayTitle}</span>
                  </h3>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {todayActivities.length}
                  </span>
                </div>

                {todayActivities.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    {dCopy.todayEmpty}
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100">
                    {todayActivities.map((act) => {
                      const timeStr = formatDisplayTime(act.time);
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onClick={() => onSelectActivity(act)}
                          className="group flex min-h-[56px] w-full items-center justify-between gap-3 py-3 text-left hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-blue-700"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="mt-0.5 w-16 shrink-0 text-xs font-semibold text-slate-600 tabular-nums">
                              {timeStr || copy.detail.noTimeSet.split('/')[0].trim()}
                            </span>
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-semibold ${
                                  act.status === 'cancelled'
                                    ? 'text-slate-500 line-through'
                                    : 'text-navy-900'
                                }`}
                              >
                                {act.title}
                              </p>
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                                <span>{copy.types[act.type]}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                                    act.status
                                  )}`}
                                >
                                  {copy.statuses[act.status]}
                                </span>
                                {act.locationName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">
                                      {act.locationName}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                          <ChevronRight
                            className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-900"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Next 7 Days Card */}
              <section
                aria-labelledby="dashboard-next-7-days"
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h3
                    id="dashboard-next-7-days"
                    className="flex items-center gap-2 text-base font-bold text-navy-900"
                  >
                    <Calendar
                      className="h-4 w-4 text-navy-700"
                      aria-hidden="true"
                    />
                    <span>{dCopy.next7DaysTitle}</span>
                  </h3>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {next7DaysGroups.reduce(
                      (sum, grp) => sum + grp.activities.length,
                      0
                    )}
                  </span>
                </div>

                {next7DaysGroups.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    {dCopy.next7DaysEmpty}
                  </p>
                ) : (
                  <div className="mt-3 space-y-4">
                    {next7DaysGroups.map((group) => (
                      <div key={group.date}>
                        <p className="text-xs font-semibold text-slate-500 tabular-nums">
                          {formatDisplayDate(group.date, language)}
                        </p>
                        <div className="mt-1 divide-y divide-slate-100">
                          {group.activities.map((act) => {
                            const timeStr = formatDisplayTime(act.time);
                            return (
                              <button
                                key={act.id}
                                type="button"
                                onClick={() => onSelectActivity(act)}
                                className="group flex min-h-[52px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-blue-700"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold text-navy-900">
                                    {act.title}
                                  </p>
                                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                                    <span>{copy.types[act.type]}</span>
                                    {timeStr && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="tabular-nums">
                                          {timeStr}
                                        </span>
                                      </>
                                    )}
                                    {act.locationName && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="inline-flex items-center gap-1">
                                          <MapPin
                                            className="h-3 w-3 text-slate-400"
                                            aria-hidden="true"
                                          />
                                          <span className="truncate">
                                            {act.locationName}
                                          </span>
                                        </span>
                                      </>
                                    )}
                                  </p>
                                </div>
                                <ChevronRight
                                  className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-900"
                                  aria-hidden="true"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right Secondary Column: Recent Visits + Pending Next Actions */}
            <div className="space-y-5 lg:col-span-5">
              {/* Recent Visits */}
              <section
                aria-labelledby="dashboard-recent-visits"
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h3
                    id="dashboard-recent-visits"
                    className="flex items-center gap-2 text-base font-bold text-navy-900"
                  >
                    <CalendarCheck
                      className="h-4 w-4 text-navy-700"
                      aria-hidden="true"
                    />
                    <span>{dCopy.recentVisitsTitle}</span>
                  </h3>
                  {visits.length > 0 && (
                    <button
                      type="button"
                      onClick={onOpenVisitsTab}
                      className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                    >
                      <span>{dCopy.viewVisitHistory}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {recentVisits.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    {dCopy.recentVisitsEmpty}
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100">
                    {recentVisits.map((visit) => (
                      <button
                        key={visit.id}
                        type="button"
                        onClick={() => onSelectVisit(visit)}
                        className="group flex min-h-[60px] w-full items-start justify-between gap-3 py-3 text-left hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-blue-700"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-navy-900">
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
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span className="tabular-nums">
                              {formatDisplayDate(visit.visitDate, language)}
                            </span>
                            {visit.personMet && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <User
                                    className="h-3 w-3 text-slate-400"
                                    aria-hidden="true"
                                  />
                                  <span>{visit.personMet}</span>
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                        <ChevronRight
                          className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-900"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Pending Next Actions */}
              <section
                aria-labelledby="dashboard-pending-next-actions"
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h3
                    id="dashboard-pending-next-actions"
                    className="flex items-center gap-2 text-base font-bold text-navy-900"
                  >
                    <ListChecks
                      className="h-4 w-4 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>{dCopy.pendingNextActionsTitle}</span>
                  </h3>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {pendingNextActions.length}
                  </span>
                </div>

                {pendingNextActions.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    {dCopy.pendingNextActionsEmpty}
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {pendingNextActions.map(({ visit, nextAction }) => (
                      <li key={visit.id} className="space-y-2.5 py-3">
                        <div>
                          <p className="text-sm font-semibold text-navy-900">
                            {nextAction}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span>{visit.placeName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {dCopy.fromVisitOn}{' '}
                              {formatDisplayDate(visit.visitDate, language)}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCreateFollowUpFromVisit(visit)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-navy-900/20 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-100"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{dCopy.createFollowUpAction}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
