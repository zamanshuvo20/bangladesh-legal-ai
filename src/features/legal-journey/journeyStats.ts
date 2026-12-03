import type { Language } from '../../types/legal';
import { JOURNEY_COPY } from './i18n';
import { isActivityOverdue, isValidIsoDateString } from './journeyUtils';
import type {
  JourneyActivity,
  JourneyActivityType,
  JourneyDateGroup,
  JourneyVisit,
  JourneyVisitOutcome,
} from './types';

/**
 * Bangladesh week starts on Saturday (0 = Sunday, 1 = Monday, ..., 6 = Saturday).
 * Change this constant to adjust the weekly overview start day everywhere.
 */
export const OVERVIEW_WEEK_START_DAY = 6;

export type OverviewPeriodMode = 'week' | 'month';

export interface OverviewPeriodRange {
  mode: OverviewPeriodMode;
  startDate: string; // YYYY-MM-DD (local date string)
  endDate: string; // YYYY-MM-DD (local date string)
  dates: string[];
}

export interface CriticalActivityHighlight {
  activity: JourneyActivity;
  daysLeft: number; // 0 = today, 1 = tomorrow, n = in n days
}

export interface PendingNextActionItem {
  visit: JourneyVisit;
  nextAction: string;
}

export interface ActivityTypeBreakdownItem {
  type: JourneyActivityType;
  count: number;
}

export interface VisitOutcomeBreakdownItem {
  outcome: JourneyVisitOutcome;
  count: number;
}

export interface TopPlaceStat {
  key: string;
  placeId?: string;
  placeName: string;
  count: number;
  lastVisitDate: string;
}

export interface TopPersonStat {
  key: string;
  personId?: string;
  name: string;
  role?: string;
  count: number;
}

export interface DailyActivityPoint {
  date: string;
  total: number;
  completed: number;
  pending: number;
}

export interface OverviewPeriodStats {
  totalActivities: number;
  completed: number;
  pending: number;
  missed: number;
  cancelled: number;
  completionRate: number;
  visitsCount: number;
  distinctPlacesVisited: number;
  distinctPeopleMet: number;
  activitiesByType: ActivityTypeBreakdownItem[];
  visitsByOutcome: VisitOutcomeBreakdownItem[];
  topPlaces: TopPlaceStat[];
  topPeople: TopPersonStat[];
  completedActivities: JourneyActivity[];
  pendingActivities: JourneyActivity[];
  upcomingAppointments: JourneyActivity[];
  visitedLocations: TopPlaceStat[];
  dailyActivityCounts: DailyActivityPoint[];
}

function parseIsoDateParts(
  isoDate: string
): { year: number; month: number; day: number } | null {
  if (!isValidIsoDateString(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return { year: y, month: m, day: d };
}

function formatUtcDateParts(dt: Date): string {
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds calendar days to a YYYY-MM-DD local date string without timezone shifts.
 */
export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return formatUtcDateParts(dt);
}

/**
 * Returns whole calendar day difference (toIso - fromIso).
 */
export function diffIsoDatesInDays(fromIso: string, toIso: string): number {
  const a = parseIsoDateParts(fromIso);
  const b = parseIsoDateParts(toIso);
  if (!a || !b) return 0;
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

function compareActivitiesAsc(a: JourneyActivity, b: JourneyActivity): number {
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  const timeA = a.time?.trim() || '99:99';
  const timeB = b.time?.trim() || '99:99';
  if (timeA !== timeB) {
    return timeA < timeB ? -1 : 1;
  }
  return a.title.localeCompare(b.title);
}

function compareVisitsDesc(a: JourneyVisit, b: JourneyVisit): number {
  if (a.visitDate !== b.visitDate) {
    return a.visitDate > b.visitDate ? -1 : 1;
  }
  const timeA = a.visitTime?.trim() || '00:00';
  const timeB = b.visitTime?.trim() || '00:00';
  if (timeA !== timeB) {
    return timeA > timeB ? -1 : 1;
  }
  return a.placeName.localeCompare(b.placeName);
}

/**
 * Overdue activities: status is planned or in_progress with date strictly before todayDate.
 */
export function getOverdue(
  activities: ReadonlyArray<JourneyActivity>,
  todayDate: string
): JourneyActivity[] {
  return activities
    .filter((act) => isActivityOverdue(act, todayDate))
    .sort(compareActivitiesAsc);
}

/**
 * Today's activities sorted by time (timed before untimed).
 */
export function getToday(
  activities: ReadonlyArray<JourneyActivity>,
  todayDate: string
): JourneyActivity[] {
  return activities
    .filter((act) => act.date === todayDate)
    .sort(compareActivitiesAsc);
}

/**
 * Upcoming non-cancelled activities in the next `days` days after todayDate, grouped by day.
 */
export function getNextDays(
  activities: ReadonlyArray<JourneyActivity>,
  todayDate: string,
  days: number = 7
): JourneyDateGroup[] {
  if (!isValidIsoDateString(todayDate) || days <= 0) return [];
  const endDate = addDaysToIsoDate(todayDate, days);

  const upcoming = activities
    .filter(
      (act) =>
        act.status !== 'cancelled' &&
        act.date > todayDate &&
        act.date <= endDate
    )
    .sort(compareActivitiesAsc);

  const groups: JourneyDateGroup[] = [];
  for (const act of upcoming) {
    const last = groups[groups.length - 1];
    if (last && last.date === act.date) {
      last.activities.push(act);
    } else {
      groups.push({ date: act.date, activities: [act] });
    }
  }
  return groups;
}

/**
 * Nearest active hearing or deadline from todayDate onwards, with daysLeft countdown.
 */
export function getNextCriticalActivity(
  activities: ReadonlyArray<JourneyActivity>,
  todayDate: string
): CriticalActivityHighlight | null {
  if (!isValidIsoDateString(todayDate)) return null;

  const candidates = activities
    .filter(
      (act) =>
        (act.type === 'hearing' || act.type === 'deadline') &&
        (act.status === 'planned' || act.status === 'in_progress') &&
        act.date >= todayDate
    )
    .sort(compareActivitiesAsc);

  if (candidates.length === 0) return null;
  const nearest = candidates[0];
  return {
    activity: nearest,
    daysLeft: Math.max(0, diffIsoDatesInDays(todayDate, nearest.date)),
  };
}

export function formatCountdownLabel(daysLeft: number, lang: Language): string {
  const copy = JOURNEY_COPY[lang].dashboard;
  if (daysLeft <= 0) return copy.countdownToday;
  if (daysLeft === 1) return copy.countdownTomorrow;
  if (lang === 'bn') {
    return `${daysLeft} ${copy.countdownInDaysSuffix}`;
  }
  return `${copy.countdownInDaysPrefix} ${daysLeft} ${copy.countdownInDaysSuffix}`;
}

export function getRecentVisits(
  visits: ReadonlyArray<JourneyVisit>,
  limit: number = 3
): JourneyVisit[] {
  if (limit <= 0) return [];
  return [...visits].sort(compareVisitsDesc).slice(0, limit);
}

/**
 * Visits that declare a nextAction and have no later (or same-day) non-cancelled
 * follow-up activity already created for them.
 */
export function getPendingNextActions(
  visits: ReadonlyArray<JourneyVisit>,
  activities: ReadonlyArray<JourneyActivity>
): PendingNextActionItem[] {
  const activeFollowUps = activities.filter(
    (act) => act.type === 'follow_up' && act.status !== 'cancelled'
  );

  const results: PendingNextActionItem[] = [];
  const sortedVisits = [...visits].sort(compareVisitsDesc);

  for (const visit of sortedVisits) {
    const nextAction = (visit.nextAction ?? '').trim();
    if (!nextAction) continue;

    const normAction = nextAction.toLowerCase();
    const normPlace = visit.placeName.trim().toLowerCase();

    const hasFollowUp = activeFollowUps.some((act) => {
      if (visit.activityId && act.id === visit.activityId) {
        return false;
      }
      if (!act.date || act.date < visit.visitDate) {
        return false;
      }
      const normTitle = act.title.trim().toLowerCase();
      const normPurpose = (act.visitPurpose ?? '').trim().toLowerCase();
      const normDesc = act.description.trim().toLowerCase();

      const textMatches =
        normTitle === normAction ||
        normTitle.includes(normAction) ||
        normPurpose.includes(normAction) ||
        normDesc.includes(normAction);

      if (textMatches) return true;

      const actPlace = (act.locationName ?? '').trim().toLowerCase();
      return Boolean(
        act.date > visit.visitDate && normPlace && actPlace === normPlace
      );
    });

    if (!hasFollowUp) {
      results.push({ visit, nextAction });
    }
  }

  return results;
}

/**
 * Returns local-date start/end bounds and all calendar dates in the requested period.
 * Weeks start on `weekStartDay` (defaults to OVERVIEW_WEEK_START_DAY = 6, Saturday).
 */
export function getPeriodRange(
  anchorDate: string,
  mode: OverviewPeriodMode,
  weekStartDay: number = OVERVIEW_WEEK_START_DAY
): OverviewPeriodRange {
  const parts = parseIsoDateParts(anchorDate);
  if (!parts) {
    return { mode, startDate: anchorDate, endDate: anchorDate, dates: [anchorDate] };
  }

  if (mode === 'week') {
    const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
    const dow = dt.getUTCDay();
    const offset = (dow - weekStartDay + 7) % 7;
    const startDate = addDaysToIsoDate(anchorDate, -offset);
    const dates = Array.from({ length: 7 }, (_, i) =>
      addDaysToIsoDate(startDate, i)
    );
    return {
      mode,
      startDate,
      endDate: dates[6],
      dates,
    };
  }

  const daysInMonth = new Date(
    Date.UTC(parts.year, parts.month, 0)
  ).getUTCDate();
  const mm = String(parts.month).padStart(2, '0');
  const startDate = `${parts.year}-${mm}-01`;
  const dates = Array.from({ length: daysInMonth }, (_, i) => {
    const dd = String(i + 1).padStart(2, '0');
    return `${parts.year}-${mm}-${dd}`;
  });

  return {
    mode,
    startDate,
    endDate: dates[dates.length - 1],
    dates,
  };
}

export function shiftPeriodAnchor(
  anchorDate: string,
  mode: OverviewPeriodMode,
  delta: -1 | 1
): string {
  const parts = parseIsoDateParts(anchorDate);
  if (!parts) return anchorDate;

  if (mode === 'week') {
    return addDaysToIsoDate(anchorDate, delta * 7);
  }

  const target = new Date(Date.UTC(parts.year, parts.month - 1 + delta, 1));
  return formatUtcDateParts(target);
}

export function formatPeriodLabel(
  range: OverviewPeriodRange,
  lang: Language
): string {
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  const startParts = parseIsoDateParts(range.startDate);
  const endParts = parseIsoDateParts(range.endDate);
  if (!startParts || !endParts) return `${range.startDate} – ${range.endDate}`;

  if (range.mode === 'month') {
    const dt = new Date(Date.UTC(startParts.year, startParts.month - 1, 1));
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(dt);
    } catch {
      return range.startDate.slice(0, 7);
    }
  }

  const startDt = new Date(
    Date.UTC(startParts.year, startParts.month - 1, startParts.day)
  );
  const endDt = new Date(
    Date.UTC(endParts.year, endParts.month - 1, endParts.day)
  );
  try {
    const fmt = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: startParts.year !== endParts.year ? 'numeric' : undefined,
      timeZone: 'UTC',
    });
    const endFmt = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return `${fmt.format(startDt)} – ${endFmt.format(endDt)}`;
  } catch {
    return `${range.startDate} – ${range.endDate}`;
  }
}

export function formatShortDayLabel(dateStr: string, lang: Language): string {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return dateStr;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      weekday: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return dateStr.slice(8);
  }
}

/**
 * Computes all Overview metrics, breakdowns, lists, and daily chart series on the client.
 */
export function computePeriodStats(params: {
  activities: ReadonlyArray<JourneyActivity>;
  visits: ReadonlyArray<JourneyVisit>;
  range: OverviewPeriodRange;
  todayDate: string;
}): OverviewPeriodStats {
  const { activities, visits, range, todayDate } = params;

  const periodActivities = activities
    .filter(
      (act) => act.date >= range.startDate && act.date <= range.endDate
    )
    .sort(compareActivitiesAsc);

  const periodVisits = visits
    .filter(
      (v) => v.visitDate >= range.startDate && v.visitDate <= range.endDate
    )
    .sort(compareVisitsDesc);

  let completed = 0;
  let pending = 0;
  let missed = 0;
  let cancelled = 0;

  const typeCounts = new Map<JourneyActivityType, number>();
  const completedActivities: JourneyActivity[] = [];
  const pendingActivities: JourneyActivity[] = [];
  const upcomingAppointments: JourneyActivity[] = [];
  const dailyMap = new Map<string, DailyActivityPoint>();

  for (const d of range.dates) {
    dailyMap.set(d, { date: d, total: 0, completed: 0, pending: 0 });
  }

  for (const act of periodActivities) {
    typeCounts.set(act.type, (typeCounts.get(act.type) ?? 0) + 1);

    const point = dailyMap.get(act.date);
    if (point) {
      point.total += 1;
    }

    if (act.status === 'done') {
      completed += 1;
      completedActivities.push(act);
      if (point) point.completed += 1;
    } else if (act.status === 'planned' || act.status === 'in_progress') {
      pending += 1;
      pendingActivities.push(act);
      if (point) point.pending += 1;
      if (act.date >= todayDate) {
        upcomingAppointments.push(act);
      }
    } else if (act.status === 'missed') {
      missed += 1;
    } else if (act.status === 'cancelled') {
      cancelled += 1;
    }
  }

  const totalActivities = periodActivities.length;
  const completionRate =
    totalActivities === 0 ? 0 : Math.round((completed / totalActivities) * 100);

  const outcomeCounts = new Map<JourneyVisitOutcome, number>();
  const placeMap = new Map<string, TopPlaceStat>();
  const peopleMap = new Map<string, TopPersonStat>();

  for (const visit of periodVisits) {
    outcomeCounts.set(
      visit.outcome,
      (outcomeCounts.get(visit.outcome) ?? 0) + 1
    );

    const placeName = visit.placeName.trim();
    if (placeName) {
      const placeKey = visit.placeId
        ? `id:${visit.placeId}`
        : `name:${placeName.toLowerCase()}`;
      const existingPlace = placeMap.get(placeKey);
      if (existingPlace) {
        existingPlace.count += 1;
        if (visit.visitDate > existingPlace.lastVisitDate) {
          existingPlace.lastVisitDate = visit.visitDate;
        }
      } else {
        placeMap.set(placeKey, {
          key: placeKey,
          ...(visit.placeId ? { placeId: visit.placeId } : {}),
          placeName,
          count: 1,
          lastVisitDate: visit.visitDate,
        });
      }
    }

    const personName = (visit.personMet ?? '').trim();
    if (personName || visit.personId) {
      const personKey = visit.personId
        ? `id:${visit.personId}`
        : `name:${personName.toLowerCase()}`;
      const existingPerson = peopleMap.get(personKey);
      if (existingPerson) {
        existingPerson.count += 1;
      } else {
        peopleMap.set(personKey, {
          key: personKey,
          ...(visit.personId ? { personId: visit.personId } : {}),
          name: personName || visit.personId || '',
          ...(visit.personRole?.trim() ? { role: visit.personRole.trim() } : {}),
          count: 1,
        });
      }
    }
  }

  const activitiesByType: ActivityTypeBreakdownItem[] = Array.from(
    typeCounts.entries()
  )
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));

  const visitsByOutcome: VisitOutcomeBreakdownItem[] = Array.from(
    outcomeCounts.entries()
  )
    .map(([outcome, count]) => ({ outcome, count }))
    .sort((a, b) => b.count - a.count || a.outcome.localeCompare(b.outcome));

  const visitedLocations = Array.from(placeMap.values()).sort(
    (a, b) =>
      b.count - a.count ||
      b.lastVisitDate.localeCompare(a.lastVisitDate) ||
      a.placeName.localeCompare(b.placeName)
  );

  const topPlaces = visitedLocations.slice(0, 5);

  const topPeople = Array.from(peopleMap.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 5);

  return {
    totalActivities,
    completed,
    pending,
    missed,
    cancelled,
    completionRate,
    visitsCount: periodVisits.length,
    distinctPlacesVisited: visitedLocations.length,
    distinctPeopleMet: peopleMap.size,
    activitiesByType,
    visitsByOutcome,
    topPlaces,
    topPeople,
    completedActivities,
    pendingActivities,
    upcomingAppointments,
    visitedLocations,
    dailyActivityCounts: range.dates.map(
      (d) => dailyMap.get(d) ?? { date: d, total: 0, completed: 0, pending: 0 }
    ),
  };
}
