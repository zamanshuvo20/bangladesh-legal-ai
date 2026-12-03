import {
  AlarmClock,
  AlertTriangle,
  Bell,
  Building2,
  CalendarDays,
  ChevronRight,
  Clock,
  FileCheck2,
  MapPin,
  Plus,
  Repeat,
  Scale,
  Target,
  Users,
} from 'lucide-react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import { isEligibleReminderStatus } from '../journeyReminders';
import {
  formatDisplayDate,
  formatDisplayTime,
  groupActivitiesForTimeline,
  isActivityOverdue,
} from '../journeyUtils';
import type {
  JourneyActivity,
  JourneyActivityType,
  JourneyPriority,
  JourneyStatus,
  TimelineSectionKey,
} from '../types';

interface JourneyTimelineProps {
  language: Language;
  todayDate: string;
  totalActivitiesCount: number;
  filteredActivities: ReadonlyArray<JourneyActivity>;
  onSelectActivity: (activity: JourneyActivity) => void;
  onAddActivity: () => void;
  onResetFilters: () => void;
}

export function ActivityTypeIcon({
  type,
  className = 'h-4 w-4',
}: {
  type: JourneyActivityType;
  className?: string;
}) {
  switch (type) {
    case 'hearing':
      return <Scale className={className} aria-hidden="true" />;
    case 'office_visit':
      return <Building2 className={className} aria-hidden="true" />;
    case 'meeting':
      return <Users className={className} aria-hidden="true" />;
    case 'submission':
      return <FileCheck2 className={className} aria-hidden="true" />;
    case 'follow_up':
      return <Repeat className={className} aria-hidden="true" />;
    case 'deadline':
      return <AlarmClock className={className} aria-hidden="true" />;
    default:
      return <CalendarDays className={className} aria-hidden="true" />;
  }
}

export function getStatusBadgeClasses(status: JourneyStatus): string {
  switch (status) {
    case 'done':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'in_progress':
      return 'border-blue-200 bg-blue-50 text-blue-800';
    case 'missed':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'cancelled':
      return 'border-slate-200 bg-slate-100 text-slate-600';
    default:
      return 'border-slate-200 bg-slate-50 text-slate-700';
  }
}

export function getPriorityTextClasses(priority: JourneyPriority): string {
  switch (priority) {
    case 'high':
      return 'text-red-700 font-semibold';
    case 'medium':
      return 'text-amber-800 font-medium';
    default:
      return 'text-slate-500 font-medium';
  }
}

export function JourneyTimeline({
  language,
  todayDate,
  totalActivitiesCount,
  filteredActivities,
  onSelectActivity,
  onAddActivity,
  onResetFilters,
}: JourneyTimelineProps) {
  const copy = JOURNEY_COPY[language];

  if (totalActivitiesCount === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900">
          <CalendarDays className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-navy-900">
          {copy.empty.noActivitiesTitle}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
          {copy.empty.noActivitiesBody}
        </p>
        <button
          type="button"
          onClick={onAddActivity}
          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{copy.addFirstActivity}</span>
        </button>
      </div>
    );
  }

  if (filteredActivities.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center">
        <h2 className="text-base font-bold text-navy-900">
          {copy.empty.noMatchesTitle}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          {copy.empty.noMatchesBody}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-slate-50"
          >
            {copy.filters.clearFilters}
          </button>
          <button
            type="button"
            onClick={onAddActivity}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{copy.addActivity}</span>
          </button>
        </div>
      </div>
    );
  }

  const sections = groupActivitiesForTimeline(filteredActivities, todayDate);
  const orderedSections: Array<{
    key: TimelineSectionKey;
    groups: typeof sections.today;
  }> = [
    { key: 'past', groups: sections.past },
    { key: 'today', groups: sections.today },
    { key: 'upcoming', groups: sections.upcoming },
  ];

  return (
    <div className="space-y-8">
      {orderedSections.map(({ key, groups }) => {
        if (groups.length === 0) return null;
        const itemCount = groups.reduce(
          (sum, group) => sum + group.activities.length,
          0
        );

        return (
          <section key={key} aria-labelledby={`journey-section-${key}`}>
            <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
              <h2
                id={`journey-section-${key}`}
                className="text-base font-bold tracking-tight text-navy-900"
              >
                {copy.sections[key]}
              </h2>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {itemCount}
              </span>
            </div>

            <div className="space-y-5">
              {groups.map((group) => (
                <div key={group.date} className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <span className="tabular-nums">
                      {formatDisplayDate(group.date, language)}
                    </span>
                    {group.date === todayDate && (
                      <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-800">
                        {copy.sections.today}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {group.activities.map((activity) => {
                      const overdue = isActivityOverdue(activity, todayDate);
                      const timeDisplay = formatDisplayTime(activity.time);

                      return (
                        <button
                          key={activity.id}
                          type="button"
                          onClick={() => onSelectActivity(activity)}
                          className={`group flex min-h-[60px] w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:p-4 ${
                            overdue
                              ? 'border-red-300 bg-red-50/40 hover:bg-red-50/70'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <div
                              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                                overdue
                                  ? 'border-red-200 bg-white text-red-700'
                                  : 'border-slate-200 bg-navy-50 text-navy-900'
                              }`}
                            >
                              <ActivityTypeIcon type={activity.type} className="h-4 w-4" />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-sm font-semibold sm:text-base ${
                                    activity.status === 'cancelled'
                                      ? 'text-slate-500 line-through'
                                      : 'text-navy-900'
                                  }`}
                                >
                                  {activity.title}
                                </span>

                                {activity.isGoal && (
                                  <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                                    <Target className="h-3 w-3" aria-hidden="true" />
                                    <span>{copy.badges.goal}</span>
                                  </span>
                                )}

                                {overdue && (
                                  <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-800">
                                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                    <span>{copy.badges.overdue}</span>
                                  </span>
                                )}
                              </div>

                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                                <span>{copy.types[activity.type]}</span>

                                {timeDisplay && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                    <span>{timeDisplay}</span>
                                  </span>
                                )}

                                {activity.locationName && (
                                  <span className="inline-flex min-w-0 items-center gap-1">
                                    <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                                    <span className="truncate">{activity.locationName}</span>
                                  </span>
                                )}

                                <span className={getPriorityTextClasses(activity.priority)}>
                                  {copy.priorities[activity.priority]}
                                </span>

                                <span
                                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                                    activity.status
                                  )}`}
                                >
                                  {copy.statuses[activity.status]}
                                </span>

                                {activity.reminderOffset &&
                                  isEligibleReminderStatus(activity.status) && (
                                    <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                                      <Bell
                                        className="h-3 w-3 shrink-0"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        {
                                          copy.reminders.badgeLabels[
                                            activity.reminderOffset
                                          ]
                                        }
                                      </span>
                                    </span>
                                  )}
                              </div>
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
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
