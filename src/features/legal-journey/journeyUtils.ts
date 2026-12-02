import type { Language } from '../../types/legal';
import {
  JOURNEY_ACTIVITY_TYPES,
  JOURNEY_PRIORITIES,
  JOURNEY_STATUSES,
  type CreateJourneyActivityInput,
  type JourneyActivity,
  type JourneyDashboardCounts,
  type JourneyDateGroup,
  type JourneyFilters,
  type JourneyTimelineSections,
} from './types';

export const TITLE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 2000;
export const LOCATION_NAME_MAX_LENGTH = 200;
export const LOCATION_ADDRESS_MAX_LENGTH = 400;
export const VISIT_PURPOSE_MAX_LENGTH = 300;
export const INSTRUCTIONS_MAX_LENGTH = 2000;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function getLocalTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoDateString(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isActivityOverdue(
  activity: Pick<JourneyActivity, 'date' | 'status'>,
  todayDate: string = getLocalTodayDateString()
): boolean {
  if (!activity.date || !isValidIsoDateString(activity.date)) return false;
  if (activity.status !== 'planned' && activity.status !== 'in_progress') {
    return false;
  }
  return activity.date < todayDate;
}

export function computeDashboardCounts(
  activities: ReadonlyArray<JourneyActivity>,
  todayDate: string = getLocalTodayDateString()
): JourneyDashboardCounts {
  let today = 0;
  let upcoming = 0;
  let overdue = 0;
  let done = 0;

  for (const act of activities) {
    if (act.status === 'done') {
      done += 1;
    }
    if (isActivityOverdue(act, todayDate)) {
      overdue += 1;
    }
    if (act.status !== 'cancelled') {
      if (act.date === todayDate) {
        today += 1;
      } else if (act.date > todayDate) {
        upcoming += 1;
      }
    }
  }

  return { today, upcoming, overdue, done };
}

export function filterActivities(
  activities: ReadonlyArray<JourneyActivity>,
  filters: JourneyFilters
): JourneyActivity[] {
  const queryText = filters.searchQuery.trim().toLowerCase();

  return activities.filter((act) => {
    if (filters.status !== 'all' && act.status !== filters.status) {
      return false;
    }
    if (filters.type !== 'all' && act.type !== filters.type) {
      return false;
    }
    if (filters.priority !== 'all' && act.priority !== filters.priority) {
      return false;
    }
    if (filters.goalsOnly && !act.isGoal) {
      return false;
    }
    if (queryText && !act.title.toLowerCase().includes(queryText)) {
      return false;
    }
    return true;
  });
}

function compareActivitiesChronological(
  a: JourneyActivity,
  b: JourneyActivity
): number {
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

function groupSortedByDate(
  sorted: ReadonlyArray<JourneyActivity>
): JourneyDateGroup[] {
  const groups: JourneyDateGroup[] = [];
  for (const act of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.date === act.date) {
      last.activities.push(act);
    } else {
      groups.push({ date: act.date, activities: [act] });
    }
  }
  return groups;
}

export function groupActivitiesForTimeline(
  activities: ReadonlyArray<JourneyActivity>,
  todayDate: string = getLocalTodayDateString()
): JourneyTimelineSections {
  const sorted = [...activities].sort(compareActivitiesChronological);

  const pastItems: JourneyActivity[] = [];
  const todayItems: JourneyActivity[] = [];
  const upcomingItems: JourneyActivity[] = [];

  for (const act of sorted) {
    if (act.date < todayDate) {
      pastItems.push(act);
    } else if (act.date === todayDate) {
      todayItems.push(act);
    } else {
      upcomingItems.push(act);
    }
  }

  return {
    past: groupSortedByDate(pastItems),
    today: groupSortedByDate(todayItems),
    upcoming: groupSortedByDate(upcomingItems),
  };
}

export interface ActivityValidationResult {
  valid: boolean;
  errors: {
    title?: string;
    date?: string;
    time?: string;
    type?: string;
    priority?: string;
    status?: string;
    description?: string;
  };
  normalized?: {
    title: string;
    description: string;
    type: CreateJourneyActivityInput['type'];
    isGoal: boolean;
    date: string;
    time?: string;
    locationName?: string;
    locationAddress?: string;
    visitPurpose?: string;
    instructions?: string;
    priority: CreateJourneyActivityInput['priority'];
    status: NonNullable<CreateJourneyActivityInput['status']>;
  };
}

export function validateActivityInput(
  input: CreateJourneyActivityInput,
  lang: Language = 'en'
): ActivityValidationResult {
  const errors: ActivityValidationResult['errors'] = {};

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    errors.title =
      lang === 'bn'
        ? 'শিরোনাম অবশ্যই লিখতে হবে।'
        : 'Title is required.';
  } else if (title.length > TITLE_MAX_LENGTH) {
    errors.title =
      lang === 'bn'
        ? `শিরোনাম ${TITLE_MAX_LENGTH} অক্ষরের মধ্যে হতে হবে।`
        : `Title must be ${TITLE_MAX_LENGTH} characters or fewer.`;
  }

  const date = typeof input.date === 'string' ? input.date.trim() : '';
  if (!date) {
    errors.date =
      lang === 'bn'
        ? 'তারিখ অবশ্যই নির্বাচন করতে হবে।'
        : 'Date is required.';
  } else if (!isValidIsoDateString(date)) {
    errors.date =
      lang === 'bn'
        ? 'সঠিক তারিখ (YYYY-MM-DD) দিন।'
        : 'Enter a valid date in YYYY-MM-DD format.';
  }

  const time = typeof input.time === 'string' ? input.time.trim() : '';
  if (time && !TIME_REGEX.test(time)) {
    errors.time =
      lang === 'bn'
        ? 'সময় HH:mm ফরম্যাটে হতে হবে।'
        : 'Time must be in HH:mm format.';
  }

  if (!JOURNEY_ACTIVITY_TYPES.includes(input.type)) {
    errors.type =
      lang === 'bn'
        ? 'সঠিক কার্যক্রমের ধরন নির্বাচন করুন।'
        : 'Select a valid activity type.';
  }

  if (!JOURNEY_PRIORITIES.includes(input.priority)) {
    errors.priority =
      lang === 'bn'
        ? 'সঠিক অগ্রাধিকার নির্বাচন করুন।'
        : 'Select a valid priority.';
  }

  const status = input.status ?? 'planned';
  if (!JOURNEY_STATUSES.includes(status)) {
    errors.status =
      lang === 'bn'
        ? 'সঠিক অবস্থা নির্বাচন করুন।'
        : 'Select a valid status.';
  }

  const description =
    typeof input.description === 'string'
      ? input.description.trim().slice(0, DESCRIPTION_MAX_LENGTH)
      : '';

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const trimOptional = (val: unknown, max: number): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const cleaned = val.trim();
    return cleaned ? cleaned.slice(0, max) : undefined;
  };

  return {
    valid: true,
    errors: {},
    normalized: {
      title: title.slice(0, TITLE_MAX_LENGTH),
      description,
      type: input.type,
      isGoal: Boolean(input.isGoal),
      date,
      ...(time ? { time } : {}),
      ...(trimOptional(input.locationName, LOCATION_NAME_MAX_LENGTH)
        ? { locationName: trimOptional(input.locationName, LOCATION_NAME_MAX_LENGTH) }
        : {}),
      ...(trimOptional(input.locationAddress, LOCATION_ADDRESS_MAX_LENGTH)
        ? {
            locationAddress: trimOptional(
              input.locationAddress,
              LOCATION_ADDRESS_MAX_LENGTH
            ),
          }
        : {}),
      ...(trimOptional(input.visitPurpose, VISIT_PURPOSE_MAX_LENGTH)
        ? { visitPurpose: trimOptional(input.visitPurpose, VISIT_PURPOSE_MAX_LENGTH) }
        : {}),
      ...(trimOptional(input.instructions, INSTRUCTIONS_MAX_LENGTH)
        ? { instructions: trimOptional(input.instructions, INSTRUCTIONS_MAX_LENGTH) }
        : {}),
      priority: input.priority,
      status,
    },
  };
}

export function formatDisplayDate(dateStr: string, lang: Language): string {
  if (!isValidIsoDateString(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

export function formatDisplayTime(timeStr?: string): string {
  if (!timeStr || !TIME_REGEX.test(timeStr)) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}
