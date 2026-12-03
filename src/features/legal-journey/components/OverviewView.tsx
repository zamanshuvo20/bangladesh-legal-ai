import {
  BarChart3,
  Calendar,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Language } from '../../../types/legal';
import { JOURNEY_COPY } from '../i18n';
import {
  computePeriodStats,
  formatPeriodLabel,
  formatShortDayLabel,
  getPeriodRange,
  shiftPeriodAnchor,
  type OverviewPeriodMode,
} from '../journeyStats';
import { formatDisplayDate, formatDisplayTime } from '../journeyUtils';
import type { JourneyActivity, JourneyPlace, JourneyVisit } from '../types';
import { getStatusBadgeClasses } from './JourneyTimeline';

interface OverviewViewProps {
  language: Language;
  loading: boolean;
  todayDate: string;
  activities: ReadonlyArray<JourneyActivity>;
  visits: ReadonlyArray<JourneyVisit>;
  places: ReadonlyArray<JourneyPlace>;
  onSelectActivity: (activity: JourneyActivity) => void;
  onSelectPlace: (place: JourneyPlace) => void;
  onAddActivity: () => void;
  onRecordVisit: () => void;
}

export function OverviewView({
  language,
  loading,
  todayDate,
  activities,
  visits,
  places,
  onSelectActivity,
  onSelectPlace,
  onAddActivity,
  onRecordVisit,
}: OverviewViewProps) {
  const copy = JOURNEY_COPY[language];
  const oCopy = copy.overview;

  const [mode, setMode] = useState<OverviewPeriodMode>('week');
  const [anchorDate, setAnchorDate] = useState<string>(todayDate);

  const range = useMemo(
    () => getPeriodRange(anchorDate, mode),
    [anchorDate, mode]
  );

  const periodLabel = useMemo(
    () => formatPeriodLabel(range, language),
    [range, language]
  );

  const stats = useMemo(
    () => computePeriodStats({ activities, visits, range, todayDate }),
    [activities, visits, range, todayDate]
  );

  const maxDailyTotal = useMemo(
    () =>
      Math.max(
        1,
        ...stats.dailyActivityCounts.map((point) => point.total)
      ),
    [stats.dailyActivityCounts]
  );

  const isCurrentPeriod =
    todayDate >= range.startDate && todayDate <= range.endDate;

  const hasPeriodData = stats.totalActivities > 0 || stats.visitsCount > 0;

  return (
    <div className="space-y-6">
      {/* Period Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-navy-900">
              {oCopy.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {oCopy.subtitle}
              {mode === 'week' && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{oCopy.weekStartsNote}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Week / Month Toggle */}
            <div
              role="group"
              aria-label={oCopy.title}
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                onClick={() => setMode('week')}
                aria-pressed={mode === 'week'}
                className={`min-h-[40px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'week'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {oCopy.thisWeek}
              </button>
              <button
                type="button"
                onClick={() => setMode('month')}
                aria-pressed={mode === 'month'}
                className={`min-h-[40px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'month'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {oCopy.thisMonth}
              </button>
            </div>

            {/* Prev / Label / Next / Today */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setAnchorDate((prev) => shiftPeriodAnchor(prev, mode, -1))
                }
                aria-label={oCopy.previousPeriod}
                title={oCopy.previousPeriod}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <span className="min-w-[128px] px-2 text-center text-sm font-semibold text-navy-900 tabular-nums">
                {periodLabel}
              </span>

              <button
                type="button"
                onClick={() =>
                  setAnchorDate((prev) => shiftPeriodAnchor(prev, mode, 1))
                }
                aria-label={oCopy.nextPeriod}
                title={oCopy.nextPeriod}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setAnchorDate(todayDate)}
                disabled={isCurrentPeriod}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:cursor-default disabled:opacity-50"
              >
                {oCopy.todayButton}
              </button>
            </div>
          </div>
        </div>
      </section>

      {loading && activities.length === 0 && visits.length === 0 ? (
        <div className="space-y-3" aria-label={copy.states.loading}>
          <p className="text-sm font-medium text-slate-500">
            {copy.states.loading}
          </p>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-28 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : !hasPeriodData ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900">
            <BarChart3 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-lg font-bold text-navy-900">
            {oCopy.emptyPeriodTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            {oCopy.emptyPeriodBody}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {!isCurrentPeriod && (
              <button
                type="button"
                onClick={() => setAnchorDate(todayDate)}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-slate-50"
              >
                {oCopy.todayButton}
              </button>
            )}
            <button
              type="button"
              onClick={onAddActivity}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{copy.addActivity}</span>
            </button>
            <button
              type="button"
              onClick={onRecordVisit}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-slate-50"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>{copy.visits.recordVisit}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Summary Stats Grid */}
          <section
            aria-label={oCopy.title}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
          >
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                {oCopy.summaryTotalActivities}
              </p>
              <p className="mt-1.5 text-2xl font-bold text-navy-900 tabular-nums">
                {stats.totalActivities}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {oCopy.summaryCompleted}: {stats.completed} ·{' '}
                {oCopy.summaryPending}: {stats.pending}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                {oCopy.summaryCompletionRate}
              </p>
              <p className="mt-1.5 text-2xl font-bold text-emerald-800 tabular-nums">
                {stats.completionRate}%
              </p>
              <div className="mt-2">
                <progress
                  value={stats.completionRate}
                  max={100}
                  aria-label={oCopy.completionProgressLabel}
                  className="sr-only"
                />
                <div
                  role="progressbar"
                  aria-valuenow={stats.completionRate}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={oCopy.completionProgressLabel}
                  className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{ width: `${stats.completionRate}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  {stats.completed} / {stats.totalActivities}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                {oCopy.summaryMissed} / {oCopy.summaryCancelled}
              </p>
              <p className="mt-1.5 text-2xl font-bold text-navy-900 tabular-nums">
                {stats.missed}{' '}
                <span className="text-base font-medium text-slate-400">/</span>{' '}
                {stats.cancelled}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {oCopy.summaryMissed} · {oCopy.summaryCancelled}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                {oCopy.summaryVisits}
              </p>
              <p className="mt-1.5 text-2xl font-bold text-navy-900 tabular-nums">
                {stats.visitsCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {oCopy.summaryDistinctPlaces}: {stats.distinctPlacesVisited}
              </p>
            </div>

            <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1">
              <p className="text-xs font-semibold text-slate-500">
                {oCopy.summaryPeopleMet}
              </p>
              <p className="mt-1.5 text-2xl font-bold text-navy-900 tabular-nums">
                {stats.distinctPeopleMet}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {oCopy.summaryDistinctPlaces}: {stats.distinctPlacesVisited}
              </p>
            </div>
          </section>

          {/* Daily Activities Chart (Lightweight SVG/CSS) */}
          <section
            aria-labelledby="overview-daily-chart"
            className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
          >
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3
                  id="overview-daily-chart"
                  className="text-base font-bold text-navy-900"
                >
                  {oCopy.dailyChartTitle}
                </h3>
                <p className="text-xs text-slate-500">
                  {oCopy.dailyChartSubtitle}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600"
                    aria-hidden="true"
                  />
                  <span>{oCopy.summaryCompleted}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm bg-navy-900"
                    aria-hidden="true"
                  />
                  <span>{oCopy.summaryTotalActivities}</span>
                </span>
              </div>
            </div>

            {mode === 'week' ? (
              <div
                className="mt-4 grid grid-cols-7 items-end gap-2 sm:gap-3"
                role="img"
                aria-label={oCopy.dailyChartTitle}
              >
                {stats.dailyActivityCounts.map((pt) => {
                  const totalPct = Math.round((pt.total / maxDailyTotal) * 100);
                  const donePct =
                    pt.total > 0
                      ? Math.round((pt.completed / pt.total) * 100)
                      : 0;
                  const isToday = pt.date === todayDate;
                  return (
                    <div
                      key={pt.date}
                      className="flex min-w-0 flex-col items-center gap-1.5"
                    >
                      <span className="text-xs font-semibold text-navy-900 tabular-nums">
                        {pt.total}
                      </span>
                      <div className="flex h-28 w-full max-w-[36px] items-end rounded-md bg-slate-100 p-0.5">
                        {pt.total > 0 && (
                          <div
                            className="relative flex w-full flex-col justify-end overflow-hidden rounded-sm bg-navy-900 transition-all"
                            style={{ height: `${Math.max(10, totalPct)}%` }}
                            title={`${pt.date}: ${pt.total} (${pt.completed} ${oCopy.summaryCompleted})`}
                          >
                            {donePct > 0 && (
                              <div
                                className="w-full bg-emerald-600"
                                style={{ height: `${donePct}%` }}
                              />
                            )}
                          </div>
                        )}
                      </div>
                      <span
                        className={`truncate text-[11px] tabular-nums ${
                          isToday
                            ? 'font-bold text-blue-700'
                            : 'font-medium text-slate-600'
                        }`}
                      >
                        {formatShortDayLabel(pt.date, language)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4">
                <svg
                  viewBox={`0 0 ${stats.dailyActivityCounts.length * 20} 110`}
                  className="h-36 w-full"
                  role="img"
                  aria-label={oCopy.dailyChartTitle}
                >
                  {stats.dailyActivityCounts.map((pt, idx) => {
                    const x = idx * 20 + 3;
                    const barHeight =
                      pt.total > 0
                        ? Math.max(8, Math.round((pt.total / maxDailyTotal) * 76))
                        : 2;
                    const doneHeight =
                      pt.total > 0
                        ? Math.round((pt.completed / pt.total) * barHeight)
                        : 0;
                    const y = 84 - barHeight;
                    const dayNum = Number(pt.date.slice(8, 10));
                    const showLabel =
                      dayNum === 1 ||
                      dayNum % 5 === 0 ||
                      idx === stats.dailyActivityCounts.length - 1;

                    return (
                      <g key={pt.date}>
                        <title>
                          {`${pt.date}: ${pt.total} (${pt.completed} ${oCopy.summaryCompleted})`}
                        </title>
                        <rect
                          x={x}
                          y={8}
                          width={14}
                          height={76}
                          rx={2}
                          fill="#f1f5f9"
                        />
                        <rect
                          x={x}
                          y={y}
                          width={14}
                          height={barHeight}
                          rx={2}
                          fill={pt.total > 0 ? '#0f172a' : '#cbd5e1'}
                        />
                        {doneHeight > 0 && (
                          <rect
                            x={x}
                            y={84 - doneHeight}
                            width={14}
                            height={doneHeight}
                            rx={2}
                            fill="#059669"
                          />
                        )}
                        {showLabel && (
                          <text
                            x={x + 7}
                            y={102}
                            textAnchor="middle"
                            fontSize="9"
                            fill={pt.date === todayDate ? '#1d4ed8' : '#64748b'}
                            fontWeight={pt.date === todayDate ? '700' : '500'}
                          >
                            {dayNum}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </section>

          {/* Breakdowns Grid: By Type, By Outcome, Top Places, Top People */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Activities by Type */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-navy-900">
                {oCopy.breakdownByType}
              </h3>
              {stats.activitiesByType.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {stats.activitiesByType.map((item) => (
                    <li
                      key={item.type}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <span className="font-medium text-slate-700">
                        {copy.types[item.type]}
                      </span>
                      <span className="font-bold text-navy-900 tabular-nums">
                        {item.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Visits by Outcome */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="border-b border-slate-100 pb-2.5 text-sm font-bold text-navy-900">
                {oCopy.breakdownByOutcome}
              </h3>
              {stats.visitsByOutcome.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {stats.visitsByOutcome.map((item) => (
                    <li
                      key={item.outcome}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <span className="font-medium text-slate-700">
                        {copy.visitOutcomes[item.outcome]}
                      </span>
                      <span className="font-bold text-navy-900 tabular-nums">
                        {item.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Most Visited Places (Top 5) */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-bold text-navy-900">
                <MapPin className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>{oCopy.topPlacesTitle}</span>
              </h3>
              {stats.topPlaces.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {stats.topPlaces.map((place) => (
                    <li
                      key={place.key}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {place.placeName}
                      </span>
                      <span className="shrink-0 font-bold text-navy-900 tabular-nums">
                        {place.count} {oCopy.visitsUnit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* People Met (Top 5) */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-sm font-bold text-navy-900">
                <Users className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>{oCopy.topPeopleTitle}</span>
              </h3>
              {stats.topPeople.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {stats.topPeople.map((person) => (
                    <li
                      key={person.key}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">
                          {person.name}
                        </p>
                        {person.role && (
                          <p className="truncate text-xs text-slate-500">
                            {person.role}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 font-bold text-navy-900 tabular-nums">
                        {person.count} {oCopy.visitsUnit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Period Activity & Location Lists */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Completed Activities */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-navy-900">
                  {oCopy.completedListTitle}
                </h3>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {stats.completedActivities.length}
                </span>
              </div>
              {stats.completedActivities.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100">
                  {stats.completedActivities.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onSelectActivity(act)}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900">
                          {act.title}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatDisplayDate(act.date, language)}
                          {act.locationName ? ` · ${act.locationName}` : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                          act.status
                        )}`}
                      >
                        {copy.statuses[act.status]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Still Pending Activities */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-navy-900">
                  {oCopy.pendingListTitle}
                </h3>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {stats.pendingActivities.length}
                </span>
              </div>
              {stats.pendingActivities.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100">
                  {stats.pendingActivities.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onSelectActivity(act)}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900">
                          {act.title}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatDisplayDate(act.date, language)}
                          {formatDisplayTime(act.time)
                            ? ` · ${formatDisplayTime(act.time)}`
                            : ''}
                          {act.locationName ? ` · ${act.locationName}` : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                          act.status
                        )}`}
                      >
                        {copy.statuses[act.status]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Upcoming Appointments */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
                  <Calendar
                    className="h-4 w-4 text-slate-500"
                    aria-hidden="true"
                  />
                  <span>{oCopy.upcomingListTitle}</span>
                </h3>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {stats.upcomingAppointments.length}
                </span>
              </div>
              {stats.upcomingAppointments.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100">
                  {stats.upcomingAppointments.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onSelectActivity(act)}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900">
                          {act.title}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatDisplayDate(act.date, language)}
                          {act.locationName ? ` · ${act.locationName}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-slate-600">
                        {copy.types[act.type]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Visited Locations */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-navy-900">
                  <MapPin
                    className="h-4 w-4 text-slate-500"
                    aria-hidden="true"
                  />
                  <span>{oCopy.visitedLocationsTitle}</span>
                </h3>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {stats.visitedLocations.length}
                </span>
              </div>
              {stats.visitedLocations.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  {oCopy.noItemsInList}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {stats.visitedLocations.map((loc) => {
                    const savedPlace = loc.placeId
                      ? places.find((p) => p.id === loc.placeId)
                      : undefined;
                    return (
                      <li key={loc.key} className="py-2.5">
                        {savedPlace ? (
                          <button
                            type="button"
                            onClick={() => onSelectPlace(savedPlace)}
                            className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left hover:text-blue-800"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-navy-900">
                                {loc.placeName}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {formatDisplayDate(loc.lastVisitDate, language)}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-bold text-navy-900 tabular-nums">
                              {loc.count} {oCopy.visitsUnit}
                            </span>
                          </button>
                        ) : (
                          <div className="flex min-h-[40px] items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-navy-900">
                                {loc.placeName}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {formatDisplayDate(loc.lastVisitDate, language)}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-bold text-navy-900 tabular-nums">
                              {loc.count} {oCopy.visitsUnit}
                            </span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
